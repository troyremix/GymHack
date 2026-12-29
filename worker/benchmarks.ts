import { z } from "zod"
import { assistedLift, exerciseKey } from "../lib/exercises"
import { base, benchmarkSchema, entrySchema, newRevision, type Of } from "../lib/model"
import { readLimited } from "./request"

const hex = z.string().regex(/^[a-f0-9]{64}$/)
const grant = z.object({ owner: hex, digest: hex, expires: z.number().int().positive() }).strict()
const snapshot = z.object({ nonce: hex, items: z.array(benchmarkSchema).min(1).max(200) }).strict()
function decode(text: string) {
  try {
    return JSON.parse(text)
  } catch {
    return null
  }
}

// A private Site service request has no visitor identity. A short-lived
// server-side grant pins BOTH the existing owner and the exact, randomized
// request body. No caller can pick a journal, read data or replace its import.
export async function importBenchmarks(request: Request, db: D1Database, secret?: string) {
  const disabled = { status: 404 }
  if (
    !secret ||
    request.method !== "POST" ||
    new URL(request.url).search ||
    request.headers.has("oai-authenticated-user-id") ||
    request.headers.has("origin") ||
    request.headers.get("content-type")?.split(";")[0] !== "application/json"
  )
    return disabled
  const parsed = grant.safeParse(decode(secret))
  if (!parsed.success || parsed.data.expires <= Date.now()) return disabled
  const { owner, digest, expires } = parsed.data
  const bytes = await readLimited(request, 64 * 1024)
  if (!bytes) return { status: 413 }
  const hash = await crypto.subtle.digest("SHA-256", bytes)
  const actual = Array.from(new Uint8Array(hash), (b) => b.toString(16).padStart(2, "0")).join("")
  if (actual !== digest || Date.now() >= expires) return { status: 403 }
  const body = snapshot.safeParse(decode(new TextDecoder().decode(bytes)))
  if (!body.success) return { status: 422 }
  const { items } = body.data
  const latest = new Date(Date.now() + 14 * 3600000).toISOString().slice(0, 10)
  const keys = items.map((b) => exerciseKey(b.name))
  if (
    keys.includes("") ||
    new Set(keys).size !== keys.length ||
    items.some((b) => b.date > latest || !!b.assisted !== assistedLift(b.name) || (b.assisted && b.perHand))
  )
    return { status: 422 }

  const entry: Of<"benchmarks"> = {
    ...base(
      items
        .map((b) => b.date)
        .sort()
        .at(-1),
      "benchmarks",
    ),
    kind: "benchmarks",
    source: "Dot",
    items,
  }
  // Fail closed on an empty or multi-account database. Retried requests
  // cannot overwrite even a tombstone, and do not advance the sync cursor.
  await db
    .prepare(
      "INSERT OR IGNORE INTO entries(owner,id,rev,payload) SELECT ?,?,?,? WHERE EXISTS(SELECT 1 FROM entries WHERE owner=?) AND NOT EXISTS(SELECT 1 FROM entries WHERE owner<>?)",
    )
    .bind(owner, entry.id, newRevision(), JSON.stringify(entry), owner, owner)
    .run()
  const saved = await db
    .prepare("SELECT payload FROM entries WHERE owner=? AND id=?")
    .bind(owner, entry.id)
    .first<{ payload: string }>()
  const check = entrySchema.safeParse(saved && decode(saved.payload))
  if (
    !check.success ||
    check.data.kind !== "benchmarks" ||
    JSON.stringify(check.data.items) !== JSON.stringify(items)
  )
    return { status: 409 }
  return { status: 200, verified: items.length }
}
