import type { WeightAction } from "../lib/weight-goals"

export type Status = {
  paired: boolean
  timezone?: string
  linked?: number
  last?: number | null
  imported?: number | null
  skipped?: number | null
  invalid?: number | null
  diagnostics?: string | null
  weightStatus?: WeightAction | null
}

export const label = "GymHack 健康同步"
export const runURL = "shortcuts://run-shortcut?name=" + encodeURIComponent(label)

export async function requestShortcut(
  account: string,
  signal: AbortSignal,
  method: "GET" | "POST" | "DELETE" = "GET",
  timezone?: string,
) {
  const response = await fetch("/api/shortcut", {
    method,
    headers: { "X-GymHack-Account": account, "Content-Type": "application/json" },
    body: method === "POST" ? JSON.stringify({ timezone }) : undefined,
    cache: "no-store",
    redirect: "error",
    signal,
  })
  if (!response.ok || !response.headers.get("Content-Type")?.startsWith("application/json")) throw Error()
  const { key, ...status } = (await response.json()) as Status & { key?: string }
  if (typeof status.paired !== "boolean" || (method === "POST" && !key)) throw Error()
  return { status, key }
}

// The sheet and the page are siblings. Share only the public part of the
// response, never the one-time key or a cached copy of another account's data.
export const shortcutListeners = new Set<(account: string, status: Status) => void>()

export function received(status?: Status) {
  return !!status?.last && ((status.imported ?? 0) > 0 || (status.skipped ?? 0) > 0)
}

export function receiptResult(before: Status, after: Status) {
  if (!after.paired || after.linked !== before.linked) return "changed"
  if (!after.last || after.last <= (before.last ?? 0)) return "waiting"
  if (!received(after)) return "empty"
  if (after.invalid) return "partial"
  return after.imported ? "updated" : "unchanged"
}
