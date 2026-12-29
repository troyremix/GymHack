import "fake-indexeddb/auto"
import test from "node:test"
import assert from "node:assert/strict"
import { DatabaseSync } from "node:sqlite"
import { readFileSync } from "node:fs"
import { api } from "../worker/api"
import { accountFor } from "../lib/account"
import {
  base,
  makeWorkout,
  newRevision,
  type Photo,
  type Entry,
  type Change,
  type RemotePage,
} from "../lib/model"
import { Journal, initialState } from "../lib/journal"

function memory() {
  const sql = new DatabaseSync(":memory:")
  sql.exec(readFileSync(new URL("../drizzle/0000_keen_speedball.sql", import.meta.url), "utf8"))
  const bucket = new Map<string, ArrayBuffer>()
  const env = {
    DB: {
      prepare(text: string) {
        const statement = sql.prepare(text)
        return {
          bind(...args: (number | string)[]) {
            return {
              first: async () => statement.get(...args),
              run: async () => statement.run(...args),
              all: async () => ({ results: statement.all(...args) }),
            }
          },
        }
      },
      async batch(stmts: { run: () => Promise<unknown> }[]) {
        for (const s of stmts) await s.run()
      },
    },
    BUCKET: {
      get: async (k: string) =>
        bucket.has(k) ? { body: bucket.get(k), size: bucket.get(k)?.byteLength } : null,
      put: async (k: string, body: ArrayBuffer) => bucket.set(k, body),
      delete: async (k: string) => bucket.delete(k),
    },
  } as unknown as Cloudflare.Env
  const send =
    (user: string | null) =>
    async (path: string, init: RequestInit = {}) => {
      const req = new Request("https://gym.example" + path, init)
      if (user) req.headers.set("oai-authenticated-user-id", user)
      if (req.body && req.method === "PUT")
        req.headers.set("Content-Length", String((await req.clone().arrayBuffer()).byteLength))
      return api(req, env)
    }
  return { bucket, sql, send }
}
const account = async (user: string) =>
  (await accountFor(new Headers({ "oai-authenticated-user-id": user })))!
const workout = () => makeWorkout({ name: "卧推", kg: 80, sets: 3, reps: 8, unit: "次" }, "2026-02-14")
const makeChange = (data: Entry): Change => ({ id: data.id, rev: newRevision(), data })

test("API enforces account, origin, shape, freshness and cursor ordering", async () => {
  const { send, sql } = memory()
  const path = "/api/entries"
  const id = await account("one")
  const headers = { "X-GymHack-Account": id, "Content-Type": "application/json" }
  assert.equal((await send(null)(path, { headers })).status, 401)
  assert.equal((await send("two")(path, { headers })).status, 403)
  const entry = workout(),
    c = makeChange(entry)
  const post = (body: unknown, extra = {}) =>
    send("one")(path, { method: "POST", headers: { ...headers, ...extra }, body: JSON.stringify(body) })
  assert.equal((await post([c], { "Sec-Fetch-Site": "cross-site" })).status, 403)
  assert.equal((await post([{ ...c, data: { ...entry, sets: 0 } }])).status, 422)
  assert.equal((await post([{ ...c, data: { ...entry, date: "2025-02-29" } }])).status, 422)
  assert.equal((await post([c, c])).status, 422)
  assert.equal((await post([c])).status, 200)
  await post([c])
  const page = async (n = 0) =>
    (await send("one")(path + "?after=" + n, { headers })).json() as Promise<RemotePage>
  const initial = await page()
  assert.equal(initial.changes.length, 1)
  assert.equal(initial.changes[0].seq, 1)
  const second = makeChange(workout())
  const removal = { id: c.id, rev: newRevision(c.rev), data: null }
  await post([second, removal])
  await post([c])
  const rows = await page(1)
  assert.equal(rows.changes.length, 2)
  assert.equal(rows.changes[1].data, null)
  const other = await send("two")(path, { headers: { "X-GymHack-Account": await account("two") } })
  assert.deepEqual(((await other.json()) as RemotePage).changes, [])
  sql.close()
})

test("offline save, retry, multi-device merge, edit, delete and a fresh browser", async (t) => {
  const { send, sql } = memory()
  let online = false
  const owner = await account("one")
  const client = (name: string) => {
    let state = initialState
    const journal = new Journal(
      owner,
      (s) => {
        state = s
      },
      async (url, opts) => {
        if (!online) throw new Error("offline")
        return send("one")(url, opts)
      },
      name,
    )
    t.after(() => journal.close())
    return { journal, state: () => state }
  }
  const manual = client("device-a")
  await manual.journal.start()
  const entry = workout()
  await manual.journal.save([{ entry }])
  await manual.journal.sync()
  assert.equal(manual.state().count, 1)
  assert.equal(manual.state().sync, "offline")
  manual.journal.close()
  online = true
  const a = client("device-a"),
    b = client("device-b")
  await a.journal.start()
  await b.journal.start()
  assert.equal(a.state().count, 0)
  assert.equal(b.state().entries[0].id, entry.id)
  assert.equal(a.state().sync, "synced")
  const many = Array.from({ length: 211 }, () => ({ entry: workout() }))
  await Promise.all([b.journal.save(many), a.journal.save([{ entry: { ...entry, kg: 100 } }])])
  await Promise.all([a.journal.sync(), b.journal.sync()])
  await a.journal.sync()
  assert.equal(a.state().entries.length, 212)
  assert.deepEqual(
    a.state().entries.find((e) => e.id === entry.id),
    { ...entry, kg: 100 },
  )
  await b.journal.save([{ entry, remove: true }])
  await b.journal.sync()
  await a.journal.sync()
  assert.equal(a.state().entries.length, 211)
  assert.equal(
    a.state().entries.some((e) => e.id === entry.id),
    false,
  )
  const fresh = client("new-device")
  await fresh.journal.start()
  assert.equal(fresh.state().entries.length, 211)
  sql.close()
})
test("photo uploads are isolated, private, retryable, and deleted with metadata", async (t) => {
  const { bucket, send, sql } = memory()
  const entry: Photo = { ...base(), kind: "photo", angle: "侧面", note: "训练后" }
  const bytes = new Uint8Array([255, 216, 255, 219, 0, 255, 217])
  const blob = new Blob([bytes], { type: "image/jpeg" })
  const client = new Journal(await account("one"), () => {}, send("one"), "album")
  t.after(() => client.close())
  await client.start()
  await client.save([{ entry, blob }])
  await client.sync()
  assert.equal(bucket.size, 1)
  const image = await client.photo(entry.id)
  assert.equal(image.size, bytes.length)
  const path = "/api/photos/" + entry.id
  assert.equal(
    (await send("two")(path, { headers: { "X-GymHack-Account": await account("two") } })).status,
    404,
  )
  const res = await send("one")(path, { headers: { "X-GymHack-Account": await account("one") } })
  assert.match(res.headers.get("Cache-Control") || "", /no-store/)
  await client.save([{ entry, remove: true }])
  await client.sync()
  assert.equal(bucket.size, 0)
  await assert.rejects(() => client.photo(entry.id))
  sql.close()
})
test("photo bytes survive a failed sync and an IndexedDB reopen before first upload", async (t) => {
  const { send, sql } = memory()
  const owner = await account("pictures")
  const database = "offline-album"
  const makePhoto = (): Photo => ({ ...base(), kind: "photo", angle: "正面", note: "" })
  const a = makePhoto(),
    b = makePhoto()
  const blob = new Blob([new Uint8Array([255, 216, 255, 224, 0, 0, 255, 217])], { type: "image/jpeg" })
  const first = new Journal(
    owner,
    () => {},
    async () => {
      throw new Error("not connected")
    },
    database,
  )
  await first.start()
  await first.save([
    { entry: a, blob },
    { entry: b, blob },
  ])
  await first.sync()
  const pending = await first.photo(b.id)
  assert.equal(pending.type, "image/jpeg")
  assert.deepEqual(await pending.arrayBuffer(), await blob.arrayBuffer())
  first.close()
  let state = initialState
  const second = new Journal(
    owner,
    (s) => {
      state = s
    },
    send("pictures"),
    database,
  )
  t.after(() => second.close())
  await second.start()
  assert.equal(state.sync, "synced")
  assert.equal(state.count, 0)
  assert.equal(state.entries.length, 2)
  assert.deepEqual(await (await second.photo(a.id)).arrayBuffer(), await blob.arrayBuffer())
  assert.deepEqual(await (await second.photo(b.id)).arrayBuffer(), await blob.arrayBuffer())
  sql.close()
})
test("invalid values abort the entire local import, including earlier chunks", async (t) => {
  const owner = await account("no-partial-import")
  let state = initialState
  const client = new Journal(
    owner,
    (s) => {
      state = s
    },
    async () => {
      throw new Error("offline")
    },
    "atomic",
  )
  t.after(() => client.close())
  await client.start()
  const valid = Array.from({ length: 65 }, () => ({ entry: workout() }))
  const bad = { entry: { ...workout(), sets: 0 } }
  await assert.rejects(client.save([...valid, bad]), /请检查/)
  await client.save([{ entry: workout() }])
  assert.equal(state.entries.length, 1)
  assert.equal(state.count, 1)
})

test("profile, targets, historic goals and macros survive account sync, including profile removal", async (t) => {
  const { send, sql } = memory()
  const owner = await account("nutrition")
  const { defaultPrefs, byKind } = await import("../lib/model")
  const { estimateTargets, previousGoals, goalsForDay } = await import("../lib/targets")
  const { parseFood, calculate } = await import("../lib/nutrition")
  function device(name: string) {
    let state = initialState
    const journal = new Journal(
      owner,
      (next) => {
        state = next
      },
      send("nutrition"),
      name,
    )
    t.after(() => journal.close())
    return { journal, items: () => state.entries }
  }
  const a = device("nutrition-phone"),
    b = device("nutrition-fresh")
  const result = estimateTargets({
    age: 30,
    sex: "male",
    weight: 80,
    height: 180,
    goal: "maintain",
    activity: "moderate",
  })
  assert.ok(result.ok)
  const date = "2026-12-22"
  const prefs = {
    ...defaultPrefs,
    ...base(date, "preferences"),
    ...result.goals,
    goalMode: "auto" as const,
    goalHistory: previousGoals(defaultPrefs, result.goals, date),
    profile: result.profile,
    doses: { ...defaultPrefs.doses, fish: "1 粒" },
  }
  const meal = {
    ...base(date),
    kind: "food" as const,
    meal: "午餐" as const,
    ...calculate(parseFood("一碗米饭").items[0]),
  }
  await a.journal.start()
  await a.journal.save([{ entry: prefs }, { entry: meal }])
  await a.journal.sync()
  await b.journal.start()
  const restored = byKind(b.items(), "preferences")[0]
  assert.deepEqual(restored, prefs)
  assert.equal(goalsForDay(restored, "2026-12-21").kcal, 2200)
  assert.equal(goalsForDay(restored, date).kcal, 2760)
  assert.equal(byKind(b.items(), "food")[0].carbs, 42.3)
  const other = await send("nutrition-other")("/api/entries", {
    headers: { "X-GymHack-Account": await account("nutrition-other") },
  })
  assert.deepEqual(((await other.json()) as RemotePage).changes, [])
  await b.journal.save([{ entry: { ...restored, profile: undefined, goalMode: "manual" } }])
  await b.journal.sync()
  await a.journal.sync()
  const cleared = byKind(a.items(), "preferences")[0]
  assert.equal(cleared.profile, undefined)
  assert.equal(cleared.doses.fish, "1 粒")
  assert.equal(cleared.kcal, 2760)
  assert.equal(cleared.goalMode, "manual")
  sql.close()
})

test("a stale undo cannot overwrite another edit or partially restore a split set", async (t) => {
  const journal = new Journal(
    "receipt",
    () => {},
    async () => {
      throw new Error("offline")
    },
    "receipt-conflict",
  )
  t.after(() => journal.close())
  await journal.start()
  const original = workout()
  const group = { ...original, sets: 2 }
  const last = { ...workout(), sets: 1, reps: 7 }
  await journal.save([{ entry: original }])
  await journal.save([{ entry: group, expectedWorkout: original }, { entry: last }])
  const updated = { ...last, reserve: true }
  await journal.save([{ entry: updated }])
  await assert.rejects(
    journal.save([
      { entry: original, expectedWorkout: group },
      { entry: last, remove: true, expectedWorkout: last },
    ]),
    /已变更/,
  )
  // If either half was applied, these preconditions no longer hold.
  await journal.save([
    { entry: original, expectedWorkout: group },
    { entry: updated, remove: true, expectedWorkout: updated },
  ])
  await assert.rejects(journal.save([{ entry: last, expectedWorkout: updated }]), /已变更/)
})

test("quick deletion and undo reject a changed workout including a concurrent restoration", async (t) => {
  const { send, sql } = memory()
  let state = initialState
  const journal = new Journal(
    await account("delete"),
    (s) => {
      state = s
    },
    send("delete"),
    "undo-delete",
  )
  t.after(() => {
    journal.close()
    sql.close()
  })
  await journal.start()
  const row = workout()
  const changed = { ...row, sets: 2 }
  await journal.save([{ entry: row }])
  await journal.save([{ entry: changed, expectedWorkout: row }])
  await assert.rejects(journal.save([{ entry: row, remove: true, expectedWorkout: row }]), /已变更/)
  await journal.save([{ entry: changed, remove: true, expectedWorkout: changed }])
  await journal.save([{ entry: row, expectedWorkout: null }])
  await assert.rejects(journal.save([{ entry: changed, expectedWorkout: null }]), /已变更/)
  await journal.sync()
  assert.deepEqual(state.entries, [row])
})

test("offline best corrections sync independently, reject stale saves and restore without changing training", async (t) => {
  const { makeBestRevision, personalBests } = await import("../lib/bests")
  const { send, sql } = memory()
  const owner = await account("best")
  let online = false
  const device = (name: string) => {
    let state = initialState
    const journal = new Journal(
      owner,
      (s) => {
        state = s
      },
      async (url, init) => {
        if (!online) throw new Error("offline")
        return send("best")(url, init)
      },
      name,
    )
    t.after(() => journal.close())
    return { journal, items: () => state.entries }
  }
  const a = device("best-phone"),
    b = device("best-desktop")
  const row = workout()
  const date = "2026-02-15"
  const revision = await makeBestRevision({ name: row.name, date, kg: 75, reps: null }, Date.now(), date)
  await a.journal.start()
  await a.journal.save([{ entry: row }, { entry: revision, expectedBest: null }])
  await a.journal.sync()
  assert.equal(personalBests(a.items(), date)[0].peak.kg, 75)
  online = true
  await a.journal.sync()
  await b.journal.start()
  assert.equal(personalBests(b.items(), date)[0].peak.kg, 75)
  const edit = { ...revision, kg: 77.5, created: revision.created + 1 }
  await b.journal.save([{ entry: edit, expectedBest: revision }])
  await b.journal.sync()
  await a.journal.sync()
  await assert.rejects(a.journal.save([{ entry: revision, expectedBest: null }]), /已变更/)
  await assert.rejects(a.journal.save([{ entry: revision, remove: true, expectedBest: revision }]), /已变更/)
  await a.journal.save([{ entry: edit, remove: true, expectedBest: edit }])
  await a.journal.sync()
  await b.journal.sync()
  assert.deepEqual(b.items(), [row])
  assert.equal(personalBests(b.items(), date)[0].peak.kg, 80)
  sql.close()
})
