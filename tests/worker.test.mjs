// Offline integration check of the actual packaged Worker, its production
// authentication path and the generated D1 migrations. Run after build.
import { test } from "node:test"
import assert from "node:assert/strict"
import { Miniflare } from "miniflare"
import { readFileSync, readdirSync } from "node:fs"
import { join, resolve } from "node:path"
import { createHash, randomUUID } from "node:crypto"
const root=resolve("dist/server")
function esm(dir){
  return readdirSync(dir,{withFileTypes:true}).flatMap(e=>{
    const path=join(dir,e.name)
    if(e.isDirectory())return esm(path)
    if(!e.name.endsWith(".js"))return []
    return [{type:"ESModule",path}]
  })
}
test("production artifact authenticates, serves and persists an isolated journal",async(t)=>{
  const files=esm(root).sort((a,b)=>a.path===join(root,"index.js")?-1:b.path===join(root,"index.js")?1:0)
  const mf=new Miniflare({
    modules:files,modulesRoot:root,compatibilityDate:"2026-05-01",compatibilityFlags:["nodejs_compat"],
    d1Databases:["DB"],r2Buckets:["BUCKET"],cf:false,verbose:false,
  })
  t.after(()=>mf.dispose())
  const db=await mf.getD1Database("DB")
  for(const file of readdirSync("drizzle").filter(x=>x.endsWith(".sql")).sort()){
    const sql=readFileSync("drizzle/"+file,"utf8")
    for(const statement of sql.split("--> statement-breakpoint")){
      if(statement.trim())await db.prepare(statement.trim()).run()
    }
  }
  const id="fixture-site-owner"
  const key=createHash("sha256").update("gymhack:"+id).digest("hex")
  const rootUrl="https://fitness-test.example"
  const headers={"oai-authenticated-user-id":id,"X-GymHack-Account":key}
  const request=(path,init={})=>mf.dispatchFetch(rootUrl+path,{headers,...init})
  const publicApi=await request("/api/entries",{headers:{"X-GymHack-Account":"local-development"}})
  assert.equal(publicApi.status,401)
  const signedOut=await request("/",{headers:{}})
  assert.match(await signedOut.text(),/登录后继续/)
  const page=await request("/")
  const html=await page.text()
  assert.equal(page.status,200)
  assert.ok(html.includes(key),html.slice(0,360))
  assert.match(html,/viewport-fit=cover/)
  assert.ok(html.includes("manifest.webmanifest"))
  for(const match of html.matchAll(/(?:src|href)="(\/[^"]+\.(?:js|css|png|woff2|webmanifest))"/g)){
    assert.ok(readFileSync("dist/client"+match[1]).length,match[1])
  }
  const entries=await request("/api/entries?after=0")
  assert.equal(entries.status,200)
  assert.deepEqual(await entries.json(),{more:false,changes:[]})
  const record={kind:"workout",id:randomUUID(),date:"2026-12-29",created:Date.now(),name:"测试动作",sets:1,reps:8,kg:65,unit:"次"}
  const change={id:record.id,data:record,rev:Date.now()+"-"+randomUUID()}
  const response=await request("/api/entries",{method:"POST",headers:{...headers,"Content-Type":"application/json"},body:JSON.stringify([change])})
  assert.equal(response.status,200)
  assert.equal((await response.json()).confirmed[0].data.kg,65)
  const other=await request("/api/entries",{headers:{...headers,"oai-authenticated-user-id":"different-user"}})
  assert.equal(other.status,403)
  const photo={kind:"photo",id:randomUUID(),date:"2026-12-29",created:Date.now(),note:"",angle:"正面"}
  const meta={id:photo.id,data:photo,rev:Date.now()+"-"+randomUUID()}
  const url="/api/photos/"+photo.id
  const {default:sharp}=await import("sharp")
  const testJPEG=await sharp({create:{width:10,height:10,channels:3,background:"#123456"}}).jpeg().toBuffer()
  const up=await request(url,{method:"PUT",headers:{...headers,"Content-Type":"image/jpeg","X-GymHack-Meta":encodeURIComponent(JSON.stringify(meta))},body:testJPEG})
  assert.equal(up.status,200)
  const received=await request(url)
  assert.equal(received.status,200)
  assert.deepEqual(Buffer.from(await received.arrayBuffer()),testJPEG)
  const del={id:photo.id,data:null,rev:(Date.now()+100)+"-"+randomUUID()}
  const deletion=await request(url,{method:"DELETE",headers:{...headers,"X-GymHack-Meta":encodeURIComponent(JSON.stringify(del))}})
  assert.equal(deletion.status,200)
  assert.equal((await request(url)).status,404)
})
