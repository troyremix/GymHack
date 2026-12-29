import { Miniflare, convertV4MiniflareOptions } from "miniflare"
import { readFileSync, readdirSync } from "node:fs"
import { join, resolve } from "node:path"
const root = resolve("dist/server")
function esm(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const path = join(dir, e.name)
    if (e.isDirectory()) return esm(path)
    if (!e.name.endsWith(".js")) return []
    return [{ type: "ESModule", path }]
  })
}
export async function createWorker(bindings = {}) {
  const files = esm(root).sort((a, b) =>
    a.path === join(root, "index.js") ? -1 : b.path === join(root, "index.js") ? 1 : 0,
  )
  const mf = new Miniflare(
    convertV4MiniflareOptions({
      modules: files,
      modulesRoot: root,
      compatibilityDate: "2026-05-01",
      compatibilityFlags: ["nodejs_compat"],
      bindings,
      d1Databases: ["DB"],
      r2Buckets: ["BUCKET"],
      cf: false,
      verbose: false,
    }),
  )

  const db = await mf.getD1Database("DB")
  for (const file of readdirSync("drizzle")
    .filter((x) => x.endsWith(".sql"))
    .sort()) {
    const sql = readFileSync("drizzle/" + file, "utf8")
    for (const statement of sql.split("--> statement-breakpoint")) {
      if (statement.trim()) await db.prepare(statement.trim()).run()
    }
  }
  return mf
}
