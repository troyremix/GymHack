import { entrySchema, newRevision, type Health, type Preferences } from "../lib/model"
import { keepIncoming, localClock, parseShortcut, type ShortcutBatch } from "../lib/shortcut"
import { followWeight, newestWeight } from "../lib/weight-goals"
import { readLimited } from "./request"

const privateHeaders = {
  "Cache-Control": "private, no-store",
  "X-Content-Type-Options": "nosniff",
  Vary: "Cookie",
}
const answer = (body: unknown, status = 200) => Response.json(body, { status, headers: privateHeaders })
// The receiver checks this marker instead of passing on login pages, redirects,
// private headers or upstream error messages to the caller.
const receipt = (status: number) =>
  Response.json(
    { ok: status === 200 },
    {
      status,
      headers: { ...privateHeaders, "X-GymHack-Writer": "v1" },
    },
  )
const hex = (bytes: Uint8Array) => Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("")
const digest = async (key: string) =>
  hex(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(key))))
const isJson = (request: Request) =>
  request.headers.get("Content-Type")?.split(";")[0].trim().toLowerCase() === "application/json"

export async function manageShortcut(request: Request, db: D1Database, owner: string) {
  if (new URL(request.url).search) return answer({ error: 400 }, 400)
  if (request.method === "GET") {
    const row = await db
      .prepare(
        `SELECT timezone,linked,last,imported,skipped,invalid,weight_status AS weightStatus,diagnostics
      FROM health_shortcuts WHERE owner=?`,
      )
      .bind(owner)
      .first()
    return answer(row ? { paired: true, ...row } : { paired: false })
  }
  if (request.method === "DELETE") {
    await db.prepare("DELETE FROM health_shortcuts WHERE owner=?").bind(owner).run()
    return answer({ paired: false })
  }
  if (request.method !== "POST") return answer({ error: 405 }, 405)
  if (!isJson(request)) return answer({ error: 415 }, 415)
  const bytes = await readLimited(request, 512)
  if (!bytes) return answer({ error: 413 }, 413)
  const config = JSON.parse(new TextDecoder().decode(bytes))
  const timezone = config?.timezone
  if (typeof timezone !== "string" || !timezone || timezone.length > 80 || Object.keys(config).length !== 1)
    return answer({ error: 422 }, 422)
  try {
    localClock(timezone)
  } catch {
    return answer({ error: 422 }, 422)
  }
  const key = hex(crypto.getRandomValues(new Uint8Array(32)))
  const linked = Date.now()
  // Only this reply contains the key. Replacing the row invalidates the
  // previous key and erases its diagnostics in one statement.
  await db
    .prepare("INSERT OR REPLACE INTO health_shortcuts (owner,digest,timezone,linked) VALUES (?,?,?,?)")
    .bind(owner, await digest(key), timezone, linked)
    .run()
  return answer({ paired: true, timezone, linked, key })
}

type Stored = { id: string; rev: string; payload: string }
type Pair = { owner: string; timezone: string }
async function applySubmission(
  db: D1Database,
  owner: string,
  hash: string,
  today: string,
  batch: ShortcutBatch,
) {
  const ids = ["preferences", ...batch.rows.map((h) => h.id)]
  const cursor = "SELECT COALESCE(MAX(seq),0) AS cursor FROM entries WHERE owner=?"
  const [head, found] = await db.batch([
    db.prepare(cursor).bind(owner),
    db
      .prepare(
        `SELECT id,rev,payload FROM entries WHERE owner=? AND (
      id IN (${ids.map(() => "?").join(",")}) OR
      id=(SELECT id FROM entries WHERE owner=? AND id GLOB 'health:????-??-??:bodyMass'
          AND id<=? AND payload<>'null' ORDER BY id DESC LIMIT 1))`,
      )
      .bind(owner, ...ids, owner, "health:" + today + ":bodyMass"),
  ])
  const current = new Map(
    (found.results as Stored[]).map((r) => [
      r.id,
      { rev: r.rev, entry: JSON.parse(r.payload) as Preferences | Health | null },
    ]),
  )
  const prefs = current.get("preferences")?.entry
  const previous = newestWeight(
    Array.from(current.values()).flatMap(({ entry }) => (entry?.kind === "health" ? [entry] : [])),
    today,
  )
  const accepted = batch.rows.filter((row) => {
    const entry = current.get(row.id)?.entry
    return keepIncoming(row, entry?.kind === "preferences" ? null : entry)
  })
  const weight = followWeight(prefs?.kind === "preferences" ? prefs : undefined, accepted, today, previous)
  const changes = weight.entry ? [...accepted, weight.entry] : accepted
  // D1 batches are transactional. Claim this exact snapshot only if the phone
  // is still paired and no journal writes (including manual edits) intervened.
  // A fresh receipt prevents a failed claim from writing any data at all.
  const nonce = crypto.randomUUID()
  const written = await db.batch([
    db
      .prepare(
        `UPDATE health_shortcuts SET receipt=?,last=?,imported=?,skipped=?,invalid=?,weight_status=?,diagnostics=?
        WHERE digest=? AND owner=? AND (${cursor})=?`,
      )
      .bind(
        nonce,
        Date.now(),
        accepted.length,
        batch.rows.length - accepted.length,
        batch.invalid,
        weight.action,
        batch.diagnostics ?? null,
        hash,
        owner,
        owner,
        (head.results[0] as { cursor: number }).cursor,
      ),
    ...changes.map((row) =>
      db
        .prepare(
          `INSERT OR REPLACE INTO entries(owner,id,rev,payload)
      SELECT ?,?,?,? WHERE EXISTS (SELECT 1 FROM health_shortcuts WHERE owner=? AND digest=? AND receipt=?)`,
        )
        .bind(
          owner,
          row.id,
          newRevision(current.get(row.id)?.rev),
          JSON.stringify(entrySchema.parse(row)),
          owner,
          hash,
          nonce,
        ),
    ),
  ])
  return written[0].meta.changes === 1
}

export async function submitShortcut(request: Request, db: D1Database) {
  if (request.method !== "POST") return receipt(405)
  if (new URL(request.url).search) return receipt(400)
  const key = request.headers.get("X-GymHack-Key") ?? ""
  if (!/^[a-f0-9]{64}$/.test(key)) return receipt(401)
  if (!isJson(request)) return receipt(415)
  const bytes = await readLimited(request, 8192)
  if (!bytes) return receipt(413)
  const hash = await digest(key)
  for (let attempt = 0; attempt < 3; attempt++) {
    const phone = await db
      .prepare("SELECT owner,timezone FROM health_shortcuts WHERE digest=?")
      .bind(hash)
      .first<Pair>()
    if (!phone) return receipt(401)
    const when = localClock(phone.timezone)
    let body: unknown
    try {
      body = JSON.parse(new TextDecoder().decode(bytes))
    } catch {
      return receipt(400)
    }
    const batch = parseShortcut(body, when, phone.timezone)
    if (!batch) return receipt(422)
    if (await applySubmission(db, phone.owner, hash, when.today, batch)) {
      return receipt(batch.rows.length ? 200 : 422)
    }
  }
  return receipt(409)
}
