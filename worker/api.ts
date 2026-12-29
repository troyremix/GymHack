import { importBenchmarks } from "./benchmarks"
import { manageShortcut, submitShortcut } from "./shortcut"
import { readLimited } from "./request"
import { accountFor } from "../lib/account"
import { appVersion } from "../lib/version"
import {
  type Change,
  type Row,
  changeBatch,
  changeSchema,
  maxChangeBytes,
  maxImageBytes,
  sizeBytes,
} from "../lib/model"

type Services = Pick<Cloudflare.Env, "DB" | "BUCKET"> & { GYMHACK_RECORD_IMPORT?: string }
type Stored = { seq: number; id: string; rev: string; payload: string }
const headers = { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff", Vary: "Cookie" }
const reply = (body: unknown, status = 200) => Response.json(body, { status, headers })
const bad = (status = 400) => reply({ error: status }, status)
const decode = (row: Stored): Row => ({
  seq: row.seq,
  id: row.id,
  rev: row.rev,
  data: JSON.parse(row.payload),
})
const columns = "seq, id, rev, payload"
const pageSize = 100
const sizeLimit = 1024 * 1024
const readRow = (db: D1Database, owner: string, id: string) =>
  db.prepare(`SELECT ${columns} FROM entries WHERE owner=? AND id=?`).bind(owner, id).first<Stored>()

// Replace only an older revision. AUTOINCREMENT gives each change, including a
// deletion, a fresh cursor. Retrying a request cannot double-count training.
function put(db: D1Database, owner: string, changes: Change[]) {
  const placeholders = changes.map(() => "(?,?,?)").join(",")
  return db
    .prepare(
      `WITH incoming(id,rev,payload) AS (VALUES ${placeholders})
       INSERT OR REPLACE INTO entries(owner,id,rev,payload)
       SELECT ?,i.id,i.rev,i.payload FROM incoming i
       WHERE NOT EXISTS (
         SELECT 1 FROM entries old WHERE old.owner=? AND old.id=i.id AND old.rev>=i.rev
       )`,
    )
    .bind(...changes.flatMap((c) => [c.id, c.rev, JSON.stringify(c.data)]), owner, owner)
}

async function page(db: D1Database, owner: string, url: URL) {
  const after = Number(url.searchParams.get("after") || 0)
  if (!Number.isSafeInteger(after) || after < 0) return bad()
  const { results } = await db
    .prepare(`SELECT ${columns} FROM entries WHERE owner=? AND seq>? ORDER BY seq LIMIT ?`)
    .bind(owner, after, pageSize + 1)
    .all<Stored>()
  const changes: Row[] = []
  let bytes = 0
  for (const row of results) {
    bytes += sizeBytes(row.payload)
    if (changes.length >= pageSize || bytes > sizeLimit) break
    changes.push(decode(row))
  }
  return reply({ changes, more: results.length > changes.length })
}
async function write(request: Request, db: D1Database, owner: string) {
  if (!request.headers.get("Content-Type")?.startsWith("application/json")) return bad(415)
  const bytes = await readLimited(request, sizeLimit)
  if (!bytes) return bad(413)
  const text = new TextDecoder().decode(bytes)
  const parsed = changeBatch.safeParse(JSON.parse(text))
  if (!parsed.success) return bad(422)
  const changes = parsed.data
  if (
    changes.some(
      (c) =>
        c.id === "benchmarks" || c.data?.kind === "photo" || sizeBytes(JSON.stringify(c)) > maxChangeBytes,
    )
  )
    return bad(422)
  if (new Set(changes.map((c) => c.id)).size !== changes.length) return bad(422)
  const args = changes.map(() => "?").join(",")
  const lookup = () =>
    db
      .prepare(`SELECT ${columns} FROM entries WHERE owner=? AND id IN (${args})`)
      .bind(owner, ...changes.map((c) => c.id))
  // Photo removals go through the photo route to remove the bytes as well.
  const existing = (await lookup().all<Stored>()).results
  if (existing.some((row) => decode(row).data?.kind === "photo")) return bad(409)
  // Three parameters per incoming record and two for its owner. Keep
  // each statement below 100 parameters and the batch atomic on D1.
  const statements: D1PreparedStatement[] = []
  for (let i = 0; i < changes.length; i += 30) statements.push(put(db, owner, changes.slice(i, i + 30)))
  await db.batch(statements)
  const written = (await lookup().all<Stored>()).results
  return reply({ confirmed: written.map(decode) })
}

async function photo(request: Request, { DB: db, BUCKET: bucket }: Services, owner: string, id: string) {
  const path = owner + "/" + id + ".jpg"
  const stored = await readRow(db, owner, id)
  const current = stored && decode(stored)
  if (current?.data && current.data.kind !== "photo") return bad(404)
  if (request.method === "GET") {
    if (!current?.data) return bad(404)
    const object = await bucket.get(path)
    if (!object) return bad(404)
    return new Response(object.body as unknown as BodyInit, {
      headers: {
        ...headers,
        "Content-Type": "image/jpeg",
        "Content-Length": String(object.size),
        "Cross-Origin-Resource-Policy": "same-origin",
      },
    })
  }
  if (!["PUT", "DELETE"].includes(request.method)) return bad(405)
  const raw = request.headers.get("X-GymHack-Meta")
  if (!raw || raw.length > 4096) return bad(400)
  const result = changeSchema.safeParse(JSON.parse(decodeURIComponent(raw)))
  if (!result.success || result.data.id !== id) return bad(422)
  const change = result.data
  const deleting = request.method === "DELETE"
  if (deleting ? change.data !== null : change.data?.kind !== "photo") return bad(422)
  if (current && (current.rev >= change.rev || current.data === null)) {
    // Photos have immutable UUIDs, and a deletion is final even if a stale
    // device tries uploading it again. Retry failed bucket cleanup too.
    if (!current.data) await bucket.delete(path)
    return reply({ confirmed: [current] })
  }
  if (!deleting) {
    if (request.headers.get("Content-Type") !== "image/jpeg") return bad(415)
    const u8 = await readLimited(request, maxImageBytes)
    if (!u8) return bad(413)
    if (u8[0] !== 255 || u8[1] !== 216 || u8[2] !== 255 || u8.at(-2) !== 255 || u8.at(-1) !== 217)
      return bad(422)
    await bucket.put(path, u8.buffer, { httpMetadata: { contentType: "image/jpeg" } })
  }
  await put(db, owner, [change]).run()
  const saved = await readRow(db, owner, id)
  if (!saved) return bad(500)
  const authoritative = decode(saved)
  if (!authoritative.data) await bucket.delete(path)
  return reply({ confirmed: [authoritative] })
}

export async function api(request: Request, services: Services, development = false): Promise<Response> {
  try {
    const url = new URL(request.url)
    if (url.pathname === "/api/benchmarks/import") {
      const result = await importBenchmarks(request, services.DB, services.GYMHACK_RECORD_IMPORT)
      return "verified" in result ? reply({ verified: result.verified }) : bad(result.status)
    }
    // Sites service requests have no visitor. This isolated writer authorizes
    // only via a paired phone key and never returns any journal data.
    if (url.pathname === "/api/shortcut/submit") return await submitShortcut(request, services.DB)
    const owner = await accountFor(request.headers, development)
    if (!owner) return bad(401)
    // Prevent an open tab from syncing into a different account after sign-out.
    const photoId = url.pathname.match(/^\/api\/photos\/([a-f0-9-]{36})$/i)?.[1]
    if (request.headers.get("X-GymHack-Account") !== owner) return bad(403)
    if (
      request.method !== "GET" &&
      request.headers.get("Sec-Fetch-Site") &&
      request.headers.get("Sec-Fetch-Site") !== "same-origin"
    )
      return bad(403)
    if (url.pathname === "/api/version")
      return request.method === "GET" ? reply({ version: appVersion }) : bad(405)
    if (url.pathname === "/api/shortcut") return await manageShortcut(request, services.DB, owner)
    if (photoId) return await photo(request, services, owner, photoId)
    if (url.pathname !== "/api/entries") return bad(404)
    if (request.method === "GET") return await page(services.DB, owner, url)
    if (request.method === "POST") return await write(request, services.DB, owner)
    return bad(405)
  } catch (e) {
    if (e instanceof SyntaxError || e instanceof URIError) return bad()
    // Avoid logging request bodies, album locations and health data.
    return bad(500)
  }
}
