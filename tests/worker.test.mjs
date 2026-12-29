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
  const version = await request("/api/version")
  assert.equal(version.status, 200)
  assert.match(version.headers.get("Cache-Control"), /no-store/)
  const build = await version.json()
  assert.deepEqual(Object.keys(build), ["version"])
  const pkg = JSON.parse(readFileSync("package.json", "utf8"))
  assert.ok(build.version.startsWith("v" + pkg.version + " ("))
  assert.match(build.version, /\(\d+\)$/)
  if (process.env.GITHUB_RUN_NUMBER)
    assert.equal(build.version, `v${pkg.version} (${process.env.GITHUB_RUN_NUMBER})`)
  assert.equal((await request("/api/version", { headers: {} })).status, 401)
  assert.equal((await request("/api/version", { headers: { "oai-authenticated-user-id": id } })).status, 403)
  assert.equal((await request("/api/version", { method: "POST" })).status, 405)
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

  const label = { name: "测试饮品", portion: "400ml", kcal: 184, protein: 8, fiber: 1, custom: true }
  const meal = {
    ...label,
    kind: "food",
    id: randomUUID(),
    meal: "加餐",
    created: Date.now(),
    date: "2026-12-29",
    portion: "200ml",
    kcal: 92,
    protein: 4,
    fiber: 0.5,
    aliases: ["测试半杯", "备用简称"],
    labelBasis: label,
  }
  const commitFood = (data) => postBatch([{ id: meal.id, data, rev: Date.now() + "-" + randomUUID() }])
  assert.equal((await commitFood(meal)).status, 200)
  const restored = await (await request("/api/entries?after=" + afterFirst)).json()
  assert.deepEqual(restored.changes.find((c) => c.id === meal.id)?.data, meal)
  assert.equal((await commitFood({ ...meal, aliases: Array(6).fill("超限") })).status, 422)
  const privateFood = await request("/api/entries?after=" + afterFirst, {
    headers: { ...headers, "oai-authenticated-user-id": "different-user" },
  })
  assert.equal(privateFood.status, 403)
  assert.ok(!(await privateFood.text()).includes("备用简称"))
})

import { relay } from "../integrations/iphone/receiver.mjs"
const endpoint = "https://gymhack-health-in.vernalbarge4.chatgpt.site/sync"
const service = { JOURNAL_SERVICE_TOKEN: "offline-service-placeholder" }
const json = { "Content-Type": "application/json" }
const writeRequest = (key, data, url = endpoint) =>
  new Request(url, {
    method: "POST",
    headers: {
      ...json,
      "X-GymHack-Key": key,
      Cookie: "must-stay-local",
      Authorization: "Bearer never-forward",
      "oai-authenticated-user-id": "untrusted",
      "X-GymHack-Account": "untrusted",
    },
    body: JSON.stringify(data),
  })
test("the stateless receiver is write-only and never leaks or forwards arbitrary data from the private response", async () => {
  const key = "f".repeat(64)
  const never = () => assert.fail("should not reach upstream")
  for (const [request, status] of [
    [new Request(endpoint), 405],
    [new Request(endpoint.replace("/sync", "/api/entries")), 404],
    [writeRequest(key, {}, endpoint + "?url=https://example.org"), 404],
    [writeRequest("bad", {}), 401],
    [writeRequest(key, { vo2: "x".repeat(8192) }), 413],
    [new Request(endpoint, { method: "POST", headers: { "X-GymHack-Key": key }, body: "{}" }), 415],
  ]) {
    const r = await relay(request, service, never)
    assert.equal(r.status, status)
    assert.equal(r.headers.get("Access-Control-Allow-Origin"), null)
  }
  assert.equal((await relay(writeRequest(key, {}), {}, never)).status, 503)
  for (const fake of [
    new Response("please log in", { status: 200, headers: { "Content-Type": "text/html" } }),
    Response.json({ ok: true, private: true }),
    Response.redirect("https://example.org/login"),
  ]) {
    const r = await relay(writeRequest(key, {}), service, async () => fake)
    assert.equal(r.status, 503)
  }
  let checked = false
  const r = await relay(writeRequest(key, {}), service, async (url, init) => {
    assert.equal(url, "https://gymhack-journal.vernalbarge4.chatgpt.site/api/shortcut/submit")
    assert.deepEqual(init.headers, {
      ...json,
      "X-GymHack-Key": key,
      "OAI-Sites-Authorization": "Bearer " + service.JOURNAL_SERVICE_TOKEN,
    })
    assert.equal(init.redirect, "error")
    assert.equal(init.method, "POST")
    checked = true
    return Response.json(
      { private: "sensitive" },
      { headers: { "X-GymHack-Writer": "v1", "Set-Cookie": "private=hidden" } },
    )
  })
  assert.ok(checked)
  assert.equal(r.status, 200)
  assert.equal(r.headers.get("Set-Cookie"), null)
  assert.doesNotMatch(await r.text(), /private|sensitive|offline-service/)
})

test("paired phone → relay → private production writer recalculates once, protects edits and revokes keys", async (t) => {
  const mf = await createWorker()
  t.after(() => mf.dispose())
  const root = "https://gymhack-test.example"
  const owner = "shortcut-owner-fixture"
  const headersFor = (id) => ({
    ...json,
    "oai-authenticated-user-id": id,
    "X-GymHack-Account": createHash("sha256")
      .update("gymhack:" + id)
      .digest("hex"),
  })
  const headers = headersFor(owner)
  const api = (path, method = "GET", body, h = headers) =>
    mf.dispatchFetch(root + "/api/" + path, { method, headers: h, body: body && JSON.stringify(body) })
  const status = async () => (await api("shortcut")).json()
  const pair = async () => {
    const r = await api("shortcut", "POST", { timezone: "UTC" })
    assert.equal(r.status, 200)
    assert.match(r.headers.get("cache-control"), /no-store/)
    const cfg = await r.json()
    assert.match(cfg.key, /^[0-9a-f]{64}$/)
    return cfg.key
  }
  const send = (key, samples) =>
    relay(writeRequest(key, samples), service, async (url, init) => {
      // The hosted gateway consumes its own service header. There is no signed-in visitor.
      const h = new Headers(init.headers)
      h.delete("OAI-Sites-Authorization")
      return mf.dispatchFetch(root + new URL(url).pathname, {
        method: init.method,
        headers: h,
        body: init.body,
      })
    })
  assert.deepEqual(await status(), { paired: false })
  assert.equal((await api("shortcut", "GET", null, {})).status, 401)
  assert.equal(
    (await api("shortcut", "POST", { timezone: "UTC" }, { ...headers, "Sec-Fetch-Site": "cross-site" }))
      .status,
    403,
  )
  assert.equal((await api("shortcut", "POST", { timezone: "not-valid" })).status, 422)
  assert.equal((await api("shortcut", "POST", { timezone: "UTC", owner: "another" })).status, 422)
  assert.equal((await api("shortcut/submit", "GET")).status, 405)
  const key = await pair()
  const info = await status()
  assert.equal(info.paired, true)
  assert.equal(info.timezone, "UTC")
  assert.ok(!("digest" in info || "key" in info || "owner" in info || "receipt" in info))
  const db = await mf.getD1Database("DB")
  const pairRecord = await db.prepare("SELECT * FROM health_shortcuts").first()
  assert.equal(JSON.stringify(pairRecord).includes(key), false)
  assert.deepEqual(await (await api("shortcut", "GET", null, headersFor("other"))).json(), { paired: false })
  assert.equal((await send("1".repeat(64), {})).status, 401)
  assert.equal((await send(key, { preferences: {} })).status, 422)
  assert.equal((await send(key, { bodyMass: "bad" })).status, 422)
  const date = (daysAgo) => new Date(Date.now() - daysAgo * 86400000).toISOString().slice(0, 10)
  const today = date(0),
    day = date(1),
    old = date(9)
  const profile = { age: 30, height: 180, weight: 80, goal: "maintain", sex: "male", activity: "moderate" }
  const prefs = {
    id: "preferences",
    kind: "preferences",
    created: Date.now(),
    date: date(10),
    profile,
    goalMode: "auto",
    kcal: 2760,
    protein: 128,
    carbs: 389,
    fat: 77,
    fiber: 39,
    times: { protein: "20:00", creatine: "09:00", fish: "12:30", vitamin: "09:00" },
    doses: { creatine: "", fish: "", vitamin: "" },
  }
  const commit = async (data, id = data.id) => {
    const result = await api("entries", "POST", [{ id, rev: Date.now() + 1000 + "-" + randomUUID(), data }])
    assert.equal(result.status, 200)
  }
  const entries = async () => (await (await api("entries")).json()).changes
  const preferences = async () => (await entries()).find((e) => e.id === "preferences").data
  await commit(prefs)
  // Reproduce an authenticated 3/3 failure and retry with the original key.
  const rejected = await send(key, {
    bodyMass: "82|kg|unreadable-234567",
    vo2: "43.4|badunit|" + old,
    rhr: "58|bpm|" + date(-1),
  })
  assert.equal(rejected.status, 422)
  assert.doesNotMatch(await rejected.text(), /unreadable|234567|badunit|bodyMass|diagnostics|future|rhr|vo2/)
  const failed = await status()
  assert.equal(failed.invalid, 3)
  assert.equal(failed.imported, 0)
  assert.equal(failed.diagnostics, "vo2:unit:A;rhr:future;bodyMass:date:A-N")
  assert.deepEqual(await (await api("shortcut", "GET", null, headersFor("other"))).json(), { paired: false })
  assert.equal((await entries()).length, 1)
  assert.deepEqual(await preferences(), prefs)
  const steps = "123|count|" + day + " 07:30:00"
  for (const marker of [steps, "!type"]) {
    const rejected = await send(key, { vo2: marker, bodyMass: marker, rhr: marker })
    assert.equal(rejected.status, 422)
    assert.equal((await status()).invalid, 3)
    assert.equal((await entries()).length, 1)
    assert.deepEqual(await preferences(), prefs)
  }
  const samples = {
    bodyMass: "82｜公斤｜" + day.replaceAll("-", "/") + " 上午8:11 +0000|体重",
    vo2: "43.4|mL/(kg•min)|" + old + " 3:00:00 PM +0000|VO2 Max",
    rhr: "58|beats/minute|" + day + " 09:12:34 +0000|Resting Heart Rate",
  }
  const received = await send(key, samples)
  assert.equal(received.status, 200)
  const text = await received.text()
  assert.doesNotMatch(text, /weight|imported|digest|kcal|profile|43\.4|82|bodyMass|preferences/)
  const recorded = await entries()
  assert.equal(recorded.length, 4)
  const goals = await preferences()
  assert.equal(goals.profile.weight, 82)
  assert.equal(goals.kcal, 2790)
  assert.equal(goals.protein, 131)
  assert.equal(goals.goalHistory[0].before, today)
  assert.equal(goals.goalHistory[0].kcal, 2760)
  assert.equal(goals.weightDate, day)
  assert.equal((await status()).imported, 3)
  assert.equal((await status()).diagnostics, null)
  assert.equal((await status()).linked, info.linked)
  assert.equal((await status()).weightStatus, "updated")
  assert.equal(recorded.find((e) => e.data.metric === "vo2").data.date, old)
  assert.equal((await send(key, samples)).status, 200)
  assert.deepEqual(await entries(), recorded)
  assert.equal((await status()).skipped, 3)
  const before = await send(key, { bodyMass: "79|kg|" + old, rhr: "invalid" })
  assert.equal(before.status, 200)
  assert.equal((await status()).invalid, 1)
  assert.equal((await status()).weightStatus, "older")
  assert.deepEqual(await preferences(), goals)
  const later = await send(key, { bodyMass: "83|kg|" + day + " 10:12:00" })
  assert.equal(later.status, 200)
  assert.equal((await preferences()).profile.weight, 83)
  const manualId = "health:" + day + ":rhr"
  await commit({
    id: manualId,
    kind: "health",
    metric: "rhr",
    source: "手动",
    date: day,
    created: Date.now(),
    value: 55,
  })
  const vo2Id = "health:" + old + ":vo2"
  await commit(null, vo2Id)
  assert.equal(
    (
      await send(key, {
        rhr: "57|bpm|" + day + " 18:00:00",
        vo2: "45|mL/kg/min|" + old + " 19:00:00",
        bodyMass: "183|kg|" + day + " 19:00:01",
      })
    ).status,
    200,
  )
  assert.equal((await status()).skipped, 2)
  assert.equal((await status()).weightStatus, "review")
  assert.equal((await preferences()).profile.weight, 83)
  assert.equal((await entries()).find((e) => e.id === manualId).data.value, 55)
  assert.equal((await entries()).find((e) => e.id === vo2Id).data, null)
  const newKey = await pair()
  assert.notEqual(key, newKey)
  assert.equal((await send(key, samples)).status, 401)
  assert.equal((await send(newKey, samples)).status, 200)
  assert.equal((await api("shortcut", "DELETE")).status, 200)
  assert.deepEqual(await status(), { paired: false })
  const after = await entries()
  assert.equal((await send(newKey, { bodyMass: 85, bodyMassDate: today })).status, 401)
  assert.deepEqual(await entries(), after)
})

test("private snapshot import is body-bound, owner-bound and immutable across retries", async (t) => {
  const user = "sample-visitor"
  const hash = (s) => createHash("sha256").update(s).digest("hex")
  const owner = hash("gymhack:" + user)
  const items = [
    { name: "辅助引体", kg: 47, date: "2024-06-11", assisted: true },
    { name: "测试哑铃", kg: 9.25, date: "2024-06-12", perHand: true },
  ]
  const body = JSON.stringify({ nonce: "a".repeat(64), items })
  const grant = { owner, digest: hash(body), expires: Date.now() + 600000 }
  const mf = await createWorker({ GYMHACK_RECORD_IMPORT: JSON.stringify(grant) })
  t.after(() => mf.dispose())
  const origin = "https://fitness-test.example"
  const post = (text = body, headers = {}) =>
    mf.dispatchFetch(origin + "/api/benchmarks/import", {
      headers: { "Content-Type": "application/json", ...headers },
      method: "POST",
      body: text,
    })
  const journal = (name = user, changes, after = 0) =>
    mf.dispatchFetch(origin + "/api/entries?after=" + after, {
      headers: {
        "oai-authenticated-user-id": name,
        "X-GymHack-Account": hash("gymhack:" + name),
        "Content-Type": "application/json",
      },
      method: changes ? "POST" : "GET",
      body: changes ? JSON.stringify(changes) : undefined,
    })
  const rev = () => Date.now() + "-" + randomUUID()
  assert.equal((await post()).status, 409)
  const record = {
    id: randomUUID(),
    kind: "workout",
    created: Date.now(),
    date: "2024-06-10",
    name: "测试训练",
    kg: 14,
    sets: 2,
    reps: 6,
    unit: "次",
  }
  const seed = await journal(user, [{ id: record.id, rev: rev(), data: record }])
  const cursor = (await seed.json()).confirmed[0].seq
  assert.equal((await post(body + " ")).status, 403)
  assert.equal((await post(body, { "oai-authenticated-user-id": user })).status, 404)
  assert.equal((await post(body, { origin })).status, 404)
  assert.equal((await post("z".repeat(66000))).status, 413)
  assert.equal((await post(body, { "Content-Type": "text/plain" })).status, 404)
  assert.equal((await mf.dispatchFetch(origin + "/api/benchmarks/import")).status, 404)
  assert.deepEqual((await (await journal(user, undefined, cursor)).json()).changes, [])
  for (const result of await Promise.all([post(), post()])) {
    assert.equal(result.status, 200)
    assert.match(result.headers.get("Cache-Control"), /no-store/)
    assert.deepEqual(await result.json(), { verified: 2 })
  }
  const { changes } = await (await journal(user, undefined, cursor)).json()
  assert.equal(changes.length, 1)
  const imported = changes[0]
  assert.equal(imported.id, "benchmarks")
  assert.equal(imported.data.source, "Dot")
  assert.deepEqual(imported.data.items, items)
  assert.ok(!JSON.stringify(imported).includes("nonce"))
  assert.deepEqual((await (await journal("second-visitor")).json()).changes, [])
  assert.equal((await post()).status, 200)
  for (const data of [null, { ...imported.data, items: items.slice(0, 1) }]) {
    assert.equal((await journal(user, [{ id: "benchmarks", rev: rev(), data }])).status, 422)
  }
  assert.deepEqual((await (await journal(user, undefined, imported.seq)).json()).changes, [])
  assert.equal((await (await journal()).json()).changes.length, 2)
})
test("snapshot import stays disabled without its grant and rejects unsafe or duplicate entries", async () => {
  const hash = (s) => createHash("sha256").update(s).digest("hex")
  const sample = { name: "卧推", kg: 20, date: "2024-03-13" }
  for (const [mode, items, status] of [
    ["disabled", [sample], 404],
    ["expired", [sample], 404],
    ["aliases", [sample, { ...sample, name: "杠铃卧推" }], 422],
    ["future", [{ ...sample, date: "2999-01-01" }], 422],
    ["direction", [{ ...sample, assisted: true }], 422],
    ["mixed", [sample], 409],
    ["existing", [sample], 409],
  ]) {
    const body = JSON.stringify({ nonce: "0".repeat(64), items })
    const owner = hash("sample-owner")
    const secret = JSON.stringify({
      owner,
      expires: Date.now() + (mode === "expired" ? -1000 : 600000),
      digest: hash(body),
    })
    const mf = await createWorker(mode === "disabled" ? {} : { GYMHACK_RECORD_IMPORT: secret })
    try {
      const db = await mf.getD1Database("DB")
      const add = (key, id) =>
        db
          .prepare("INSERT INTO entries(owner,id,rev,payload) VALUES(?,?,?,?)")
          .bind(key, id, Date.now() + "-" + randomUUID(), "null")
          .run()
      await add(owner, mode === "existing" ? "benchmarks" : "test")
      if (mode === "mixed") await add(hash("other"), "test")
      const result = await mf.dispatchFetch("https://fitness-test.example/api/benchmarks/import", {
        headers: { "Content-Type": "application/json" },
        method: "POST",
        body,
      })
      assert.equal(result.status, status, mode)
      assert.equal((await db.prepare("SELECT COUNT(*) AS n FROM entries WHERE payload<>'null'").first()).n, 0)
    } finally {
      await mf.dispose()
    }
  }
})
