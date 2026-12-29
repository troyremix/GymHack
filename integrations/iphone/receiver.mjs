// Deployed as a separate stateless Sites Worker. It has no database, bucket,
// browser session, or generic proxy route. Only the fixed writer receives the
// Sites service credential. No response headers or private bodies are relayed.
const destination = "https://gymhack-journal.vernalbarge4.chatgpt.site/api/shortcut/submit"
const maxBytes = 8192
function respond(status, code, message) {
  return Response.json(
    { ok: status === 200, code, message },
    {
      status,
      headers: {
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
        "Referrer-Policy": "no-referrer",
        "Content-Security-Policy": "default-src 'none'; frame-ancestors 'none'",
      },
    },
  )
}
const denied = () => respond(401, "unpaired", "请在 GymHack 健康页检查配对密钥。")
const unavailable = () => respond(503, "unavailable", "暂时无法连接 GymHack，请稍后再试。")
const invalid = () => respond(422, "invalid_samples", "未收到有效样本，请检查健康权限、单位和测量时间。")
async function readBody(request) {
  if (!request.body || Number(request.headers.get("Content-Length")) > maxBytes) return null
  const reader = request.body.getReader()
  const buffer = new Uint8Array(maxBytes)
  let used = 0
  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      if (used + value.byteLength > maxBytes) {
        await reader.cancel().catch(() => {})
        return null
      }
      buffer.set(value, used)
      used += value.byteLength
    }
  } finally {
    reader.releaseLock()
  }
  return buffer.slice(0, used)
}

export async function relay(request, env, send = fetch) {
  const url = new URL(request.url)
  if (url.pathname !== "/sync" || url.search) return respond(404, "not_found", "未找到该地址。")
  if (request.method !== "POST") return respond(405, "post_only", "仅接受 POST 写入。")
  const key = request.headers.get("X-GymHack-Key") ?? ""
  if (!/^[a-f0-9]{64}$/.test(key)) return denied()
  if (request.headers.get("Content-Type")?.split(";")[0].trim().toLowerCase() !== "application/json")
    return respond(415, "json_only", "请使用 JSON。")
  if (!env.JOURNAL_SERVICE_TOKEN) return unavailable()
  try {
    const body = await readBody(request)
    if (!body) return respond(413, "size", "请只发送最新样本。")
    const response = await send(destination, {
      method: "POST",
      redirect: "error",
      headers: {
        "Content-Type": "application/json",
        "X-GymHack-Key": key,
        "OAI-Sites-Authorization": "Bearer " + env.JOURNAL_SERVICE_TOKEN,
      },
      body,
      signal: AbortSignal.timeout(15000),
    })
    // Discard upstream bodies even on errors. Only the private writer can
    // acknowledge a write. A gateway sign-in page is never success.
    await response.body?.cancel().catch(() => {})
    if (
      response.headers.get("X-GymHack-Writer") !== "v1" ||
      response.headers.get("Content-Type")?.split(";")[0] !== "application/json"
    )
      return unavailable()
    if (response.status === 401) return denied()
    if ([400, 422].includes(response.status)) return invalid()
    if (response.status === 200)
      return respond(200, "accepted", "GymHack 已接收，请在「健康 → 每日同步」查看结果。")
    return unavailable()
  } catch {
    return unavailable()
  }
}
export default {
  fetch(request, env) {
    return relay(request, env)
  },
}
