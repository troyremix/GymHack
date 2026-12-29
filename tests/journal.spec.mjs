import "../scripts/sites-env.mjs"
import { test,expect } from "@playwright/test"
import { readFile, mkdir } from "node:fs/promises"
import { resolve, extname, sep } from "node:path"
import sharp from "sharp"
import { createWorker } from "./production.mjs"

// Use an isolated in-memory Worker and synthetic test data. The tests do not
// contact the live Site, use login credentials or require a web server.
const origin="https://gymhack.example"
const assets=resolve("dist/client")
const mime={".js":"text/javascript",".css":"text/css",".woff2":"font/woff2",".jpg":"image/jpeg",".webp":"image/webp",".png":"image/png",".webmanifest":"application/manifest+json"}
const button=(page,name)=>page.getByRole("button",{name,exact:true})
const dialog=page=>page.getByRole("dialog")
async function frame(page,info,name){
  await page.evaluate(()=>document.fonts.ready)
  await mkdir("outputs/ui",{recursive:true})
  await page.screenshot({path:"outputs/ui/"+info.project.name+"-"+name+".png",animations:"disabled"})
  const overflow=await page.evaluate(()=>{
    const root=document.documentElement
    return {page:Math.max(0,root.scrollWidth-root.clientWidth),panel:[...document.querySelectorAll("dialog[open] .panel-body")].map(x=>x.scrollWidth-x.clientWidth)}
  })
  expect(overflow.page).toBeLessThanOrEqual(1)
  expect(overflow.panel.every(n=>n<=1)).toBe(true)
}
const openTab=async(page,name)=>{
  await page.getByRole("navigation").getByRole("button",{name,exact:true}).click()
  await expect(page.getByRole("heading",{level:1})).toBeVisible()
}
test.beforeEach(async({page})=>{
  const worker=await createWorker()
  page.once("close",()=>{void worker.dispose()})
  const errors=[]
  page.on("pageerror",e=>errors.push(e.message.slice(0,220)))
  page.on("console",m=>{if(m.type()==="error")console.warn(m.text().slice(0,220))})
  // WebKit also routes blob: resource requests, which must be decoded
  // by the browser itself. Intercept only network requests.
  await page.route(/^https?:\/\//,async r=>{
    const req=r.request(),url=new URL(req.url())
    if(url.origin!==origin)return r.abort()
    if(url.pathname==="/"||url.pathname.startsWith("/api/")){
      const headers={...req.headers(),"oai-authenticated-user-id":"synthetic-owner"}
      delete headers["accept-encoding"]
      const res=await worker.dispatchFetch(url.href,{method:req.method(),headers,body:req.postDataBuffer()||undefined})
      const out=Object.fromEntries(res.headers.entries())
      delete out["content-encoding"]
      delete out["content-length"]
      return r.fulfill({status:res.status,headers:out,body:Buffer.from(await res.arrayBuffer())})
    }
    const path=resolve(assets,"."+url.pathname)
    if(!path.startsWith(assets+sep))return r.abort()
    const body=await readFile(path).catch(()=>null)
    if(!body)console.warn("Missing test asset",url.pathname.slice(0,100))
    return body?r.fulfill({body,contentType:mime[extname(path)]||"application/octet-stream"}):r.fulfill({status:404})
  })
  await page.goto(origin)
  await expect(page.getByText("已同步",{exact:true})).toBeAttached({timeout:15000})
  expect(errors).toEqual([])
})
test("personal training, speech, meals and progress",async({page},info)=>{
  await frame(page,info,"today")
  await button(page,"手动记录").click()
  await expect(dialog(page)).toBeVisible()
  await frame(page,info,"workout")
  await button(page,"关闭").click()
  await page.evaluate(()=>{
    window.SpeechRecognition=class {
      start(){
        const result={0:{transcript:"卧推八十公斤三组八次",confidence:.98},isFinal:true}
        setTimeout(()=>this.onresult({results:[result]}),25)
      }
      stop(){this.onend()}
      abort(){}
    }
  })
  await button(page,"语音记录").click()
  await expect(dialog(page)).toHaveCount(0)
  await expect(page.getByText("已练 3 组")).toBeVisible()
  await button(page,"撤销").click()
  await expect(page.getByText("今天练什么？")).toBeVisible()
  await button(page,"语音记录").click()
  await expect(page.getByText("已练 3 组")).toBeVisible()
  await button(page,"记饮食").click()
  const food=dialog(page).getByRole("textbox").first()
  await food.fill("2个鸡蛋，150克鸡胸肉，一碗米饭，半根香蕉")
  await expect(dialog(page).getByLabel("熟鸡胸肉克数")).toHaveValue("150")
  await frame(page,info,"food-panel")
  await button(dialog(page),"保存记录").click()
  await expect(dialog(page)).toHaveCount(0)
  await button(page,"打卡肌酸").click()
  await expect(button(page,"取消打卡肌酸")).toBeVisible()
  await button(page,"收起提示").click()
  await page.evaluate(()=>window.scrollTo(0,0))
  await frame(page,info,"recorded")
  await page.reload()
  await expect(page.getByText("已练 3 组")).toBeVisible()
  await expect(button(page,"取消打卡肌酸")).toBeAttached()
  await openTab(page,"计划")
  await frame(page,info,"plan-empty")
  await button(page,"粘贴计划").click()
  await page.getByLabel("训练计划文本").fill("Day 1 - 上肢训练\n卧推 4组×8次\n哑铃划船 3×10\nDay 2 - 腿部\n深蹲 4×6")
  await dialog(page).getByRole("button",{name:/保存训练计划/}).click()
  await expect(page.getByText("3 / 7 组")).toBeVisible()
  await button(page,"收起提示").click()
  await frame(page,info,"plan")
  await button(page,"卧推 记一组").click()
  await expect(page.getByLabel("重量",{exact:true})).toHaveValue("80")
  await button(page,"保存训练").click()
  await expect(page.getByText("4 / 7 组")).toBeVisible()
  await button(page,"收起提示").click()
  await openTab(page,"饮食")
  await frame(page,info,"nutrition")
  await openTab(page,"健康")
  await frame(page,info,"health-empty")
  await button(page,"导入数据").click()
  await button(page,"快捷指令").click()
  await page.getByLabel("粘贴健康数据").fill("2026-04-01 静息心率 62 VO2 Max 42.3\n2026-04-02 静息心率 57 VO2 Max 42.6\n2026-04-03 静息心率 60 VO2 Max 42.4")
  await dialog(page).getByRole("button",{name:/确认导入 6 条/}).click()
  await expect(page.getByText("42.4",{exact:true}).first()).toBeVisible()
  await button(page,"收起提示").click()
  await frame(page,info,"health")
  await openTab(page,"相册")
  await frame(page,info,"album")
  await button(page,"记照片").click()
  const jpeg=await sharp({create:{width:96,height:160,channels:3,background:"#51554e"}}).jpeg().toBuffer()
  const files=["a","b"].map(s=>({name:s+".jpg",mimeType:"image/jpeg",buffer:jpeg}))
  await page.getByLabel("选取相册图片").setInputFiles(files)
  await expect(dialog(page).locator(".photo-previews img")).toHaveCount(2)
  await frame(page,info,"previews")
  await dialog(page).getByRole("button",{name:/保存照片/}).click()
  await expect(page.getByText("已同步",{exact:true})).toBeAttached()
  await button(page,"照片对比").click()
  await button(page,"滑动").click()
  await expect(page.getByRole("slider")).toBeVisible()
  await expect(dialog(page).locator("img")).toHaveCount(2)
  await expect.poll(()=>dialog(page).locator("img").evaluateAll(list=>list.every(el=>el.naturalWidth===96))).toBe(true)
  await frame(page,info,"comparison")
})
test("failed speech recognition always offers a correction path",async({page},info)=>{
  await page.evaluate(()=>{window.SpeechRecognition=class{start(){this.onerror({error:"not-allowed"})}abort(){}}})
  await button(page,"语音记录").click()
  await page.getByRole("textbox",{name:"训练口述"}).fill("硬拉一百公斤五次，120公斤3次")
  await frame(page,info,"dictation")
  await button(page,"确认记录").click()
  await expect(page.getByText("已练 2 组")).toBeVisible()
  await expect(page.locator(".row-amount")).toContainText("120")
  await button(page,"目标与提醒设置").click()
  await button(page,"提醒设置").click()
  await frame(page,info,"reminders")
})
