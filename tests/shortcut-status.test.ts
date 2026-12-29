import { test } from "node:test"
import assert from "node:assert/strict"
import { receiptResult, received, requestShortcut, runURL } from "../app/shortcut-status"

const before = { paired: true, linked: 100, last: 150, imported: 3 }
const current = { ...before, last: 200 }

test("one-tap sync needs a newer receipt from the same pairing", () => {
  assert.equal(receiptResult(before, before), "waiting")
  assert.equal(receiptResult(before, { ...before, last: 130 }), "waiting")
  assert.equal(receiptResult(before, { ...before, last: null }), "waiting")
  assert.equal(receiptResult(before, { paired: false }), "changed")
  assert.equal(receiptResult(before, { ...current, linked: 180 }), "changed")
  assert.equal(receiptResult({ ...before, last: null }, current), "updated")
})

test("repeated samples, partial writes and empty requests are distinct", () => {
  assert.equal(received({ ...current, imported: 0, invalid: 3 }), false)
  assert.equal(receiptResult(before, { ...current, imported: 0, invalid: 3 }), "empty")
  assert.equal(receiptResult(before, { ...current, imported: 0 }), "empty")
  assert.equal(receiptResult(before, { ...current, imported: 0, skipped: 3 }), "unchanged")
  assert.equal(receiptResult(before, { ...current, imported: 1, invalid: 2 }), "partial")
  assert.equal(receiptResult(before, { ...current, imported: 0, skipped: 1, invalid: 2 }), "partial")
  assert.equal(receiptResult(before, current), "updated")
})

test("the iPhone link carries only the shortcut name, and status requests use the private API", async (t) => {
  assert.equal(runURL, "shortcuts://run-shortcut?name=" + encodeURIComponent("GymHack 健康同步"))
  const { signal } = new AbortController()
  t.mock.method(globalThis, "fetch", async (path: string, init: RequestInit) => {
    assert.equal(path, "/api/shortcut")
    assert.equal(init.method, "GET")
    assert.equal(init.cache, "no-store")
    assert.equal(init.redirect, "error")
    assert.equal(init.body, undefined)
    assert.equal(init.signal, signal)
    assert.equal(new Headers(init.headers).get("X-GymHack-Account"), "fixture")
    return Response.json(current)
  })
  const { status } = await requestShortcut("fixture", signal)
  assert.deepEqual(status, current)
})

test("a sign-in page, unauthorized or malformed response cannot confirm a sync", async (t) => {
  const request = () => requestShortcut("fixture", new AbortController().signal)
  const replies = [new Response("login"), Response.json(current, { status: 403 }), Response.json({})]
  t.mock.method(globalThis, "fetch", async () => replies.shift())
  for (let i = 0; i < 3; i++) await assert.rejects(request)
})
