// The Sites gateway authenticates each request. Never derive an owner from a client parameter.
export async function accountFor(headers: Pick<Headers, "get">, development = false) {
  const user = headers.get("oai-authenticated-user-id")
  if (!user) return development ? "local-development" : null
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode("gymhack:" + user))
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("")
}
