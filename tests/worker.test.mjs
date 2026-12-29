// Offline integration check of the actual packaged Worker, its production
// authentication path and the generated D1 migrations. Run after build.
import { test } from "node:test"
import assert from "node:assert/strict"
import { createWorker } from "./production.mjs"
import { createHash, randomUUID } from "node:crypto"
import { readFileSync } from "node:fs"
test("production artifact authenticates, serves and persists an isolated journal", async (t) => {
  const mf = await createWorker()
  t.after(() => mf.dispose())
  const id = "fixture-site-owner"
  const key = createHash("sha256")
    .update("gymhack:" + id)
    .digest("hex")
  const rootUrl = "https://fitness-test.example"
  const headers = { "oai-authenticated-user-id": id, "X-GymHack-Account": key }
  const request = (path, init = {}) => mf.dispatchFetch(rootUrl + path, { headers, ...init })
  const publicApi = await request("/api/entries", { headers: { "X-GymHack-Account": "local-development" } })
  assert.equal(publicApi.status, 401)
  const signedOut = await request("/", { headers: {} })
  assert.match(await signedOut.text(), /登录后继续/)
  const page = await request("/")
  const html = await page.text()
  assert.equal(page.status, 200)
  assert.ok(html.includes(key), html.slice(0, 360))
  assert.match(html, /viewport-fit=cover/)
  assert.ok(html.includes("manifest.webmanifest"))
  for (const match of html.matchAll(/(?:src|href)="(\/[^"]+\.(?:js|css|png|woff2|webmanifest))"/g)) {
    assert.ok(readFileSync("dist/client" + match[1]).length, match[1])
  }
  const entries = await request("/api/entries?after=0")
  assert.equal(entries.status, 200)
  assert.deepEqual(await entries.json(), { more: false, changes: [] })
  const record = {
    kind: "workout",
    id: randomUUID(),
    date: "2026-12-29",
    created: Date.now(),
    name: "测试动作",
    sets: 1,
    reps: 8,
    kg: 65,
    unit: "次",
  }
  const change = { id: record.id, data: record, rev: Date.now() + "-" + randomUUID() }
  const response = await request("/api/entries", {
    method: "POST",
    headers: { ...headers, "Content-Type": "application/json" },
    body: JSON.stringify([change]),
  })
  assert.equal(response.status, 200)
  assert.equal((await response.json()).confirmed[0].data.kg, 65)
  const other = await request("/api/entries", {
    headers: { ...headers, "oai-authenticated-user-id": "different-user" },
  })
  assert.equal(other.status, 403)
  const batch = Array.from({ length: 80 }, (_, i) => {
    const date = new Date(Date.UTC(2026, 0, i + 1)).toISOString().slice(0, 10)
    const id = "health:" + date + ":rhr"
    return {
      id,
      rev: Date.now() + "-" + randomUUID(),
      data: {
        id,
        date,
        kind: "health",
        created: Date.now(),
        source: "Apple 健康",
        metric: "rhr",
        value: 55 + (i % 10),
      },
    }
  })
  const postBatch = async (changes) =>
    request("/api/entries", {
      method: "POST",
      headers: { ...headers, "Content-Type": "application/json" },
      body: JSON.stringify(changes),
    })
  const firstBatch = await postBatch(batch)
  assert.equal(firstBatch.status, 200)
  const { confirmed } = await firstBatch.json()
  assert.equal(confirmed.length, 80)
  const afterFirst = Math.max(...confirmed.map((r) => r.seq))
  const retryBatch = await postBatch(batch)
  assert.equal(retryBatch.status, 200)
  assert.equal(Math.max(...(await retryBatch.json()).confirmed.map((r) => r.seq)), afterFirst)
  const [changed] = batch
  const updated = {
    ...changed,
    rev: Date.now() + 100 + "-" + randomUUID(),
    data: { ...changed.data, value: 61 },
  }
  const nextResult = await postBatch([updated, ...batch.slice(1)])
  assert.equal(nextResult.status, 200)
  const pageAfter = await request("/api/entries?after=" + afterFirst)
  const following = await pageAfter.json()
  assert.equal(following.changes.length, 1)
  assert.equal(following.changes[0].data.value, 61)
  const photo = {
    kind: "photo",
    id: randomUUID(),
    date: "2026-12-29",
    created: Date.now(),
    note: "",
    angle: "正面",
  }
  const meta = { id: photo.id, data: photo, rev: Date.now() + "-" + randomUUID() }
  const url = "/api/photos/" + photo.id
  const { default: sharp } = await import("sharp")
  const testJPEG = await sharp({ create: { width: 10, height: 10, channels: 3, background: "#123456" } })
    .jpeg()
    .toBuffer()
  const up = await request(url, {
    method: "PUT",
    headers: {
      ...headers,
      "Content-Type": "image/jpeg",
      "X-GymHack-Meta": encodeURIComponent(JSON.stringify(meta)),
    },
    body: testJPEG,
  })
  assert.equal(up.status, 200)
  const received = await request(url)
  assert.equal(received.status, 200)
  assert.deepEqual(Buffer.from(await received.arrayBuffer()), testJPEG)
  const del = { id: photo.id, data: null, rev: Date.now() + 100 + "-" + randomUUID() }
  const deletion = await request(url, {
    method: "DELETE",
    headers: { ...headers, "X-GymHack-Meta": encodeURIComponent(JSON.stringify(del)) },
  })
  assert.equal(deletion.status, 200)
  assert.equal((await request(url)).status, 404)
})
