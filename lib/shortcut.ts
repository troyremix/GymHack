import { round, validDay } from "./date"
import { type Health, type Metric, metricKeys, metrics } from "./model"
import { makeHealth } from "./health"

export const shortcutURL = "https://gymhack-health-in.vernalbarge4.chatgpt.site/sync"

export function localClock(zone: string, now = new Date()) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: zone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  }).formatToParts(now)
  const part = (type: string) => parts.find((p) => p.type === type)?.value
  return {
    today: part("year") + "-" + part("month") + "-" + part("day"),
    time: part("hour") + ":" + part("minute") + ":" + part("second"),
  }
}

export function sampleStamp(raw: string, zone?: string) {
  // Shortcuts also offers ISO 8601 in the date variable's format menu.
  // An explicit offset denotes an instant, converted to the journal's zone.
  const iso = raw
    .normalize("NFKC")
    .trim()
    .match(
      /^(\d{4}-\d\d-\d\d)T((?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d)(?:\.\d{1,9})?(Z|[+-](?:[01]\d|2[0-3]):?[0-5]\d)$/i,
    )
  if (iso) {
    if (!zone || !validDay(iso[1])) return
    const moment = new Date(iso[1] + "T" + iso[2] + iso[3].toUpperCase())
    if (!Number.isFinite(moment.getTime())) return
    const { today: date, time } = localClock(zone, moment)
    if (date < "2000-01-01") return
    return { date, time }
  }
  const m = raw
    .normalize("NFKC")
    .trim()
    .match(/^(\d{4})-?(\d\d)-?(\d\d)(?:[ T]?(\d\d):?(\d\d):?(\d\d))?$/)
  if (!m) return
  const date = m.slice(1, 4).join("-")
  if (!validDay(date) || date < "2000-01-01") return
  if (!m[4]) return { date }
  const time = m.slice(4, 7).join(":")
  if (!/^([01]\d|2[0-3]):[0-5]\d:[0-5]\d$/.test(time)) return
  return { date, time }
}

function factor(metric: Metric, unit: string): number | undefined {
  const u = unit
    .normalize("NFKC")
    .trim()
    .toLowerCase()
    .replace(/[\s.()·⋅×*]/g, "")
  if (!u) return 1
  switch (metric) {
    case "bodyMass":
      if (/^(kg|kilos?|kilograms?|公斤|千克)$/.test(u)) return 1
      if (/^(lb[s]?|pounds?|磅|磅重)$/.test(u)) return 0.45359237
      if (/^(斤|市斤)$/.test(u)) return 0.5
      if (/^(g|grams?|克)$/.test(u)) return 0.001
      break
    case "rhr":
      if (
        /^(bpm|次[／/]分(?:钟)?|次每分钟|每分钟心跳次数|count\/min|beats?\/min|1\/min|心跳次数\/分钟)$/.test(
          u,
        )
      )
        return 1
      break
    case "vo2":
      if (
        /^(ml\/(?:kg\/?min|min\/?kg)|毫升\/(?:千克|公斤)\/?分钟|毫升\/分钟\/?(?:千克|公斤)|毫升每(?:公斤|千克)每分钟)$/.test(
          u,
        )
      )
        return 1
      break
    case "hrv":
      if (/^(ms|毫秒|milliseconds?)$/.test(u)) return 1
      if (/^(s|sec|秒|seconds?)$/.test(u)) return 1000
      break
    case "bodyFat":
      if (/^(%|percent|百分比)$/.test(u)) return 1
  }
}

function sampleValue(metric: Metric, raw: string, unit: string) {
  const m = raw
    .normalize("NFKC")
    .trim()
    .match(/^(\d+(?:[.,]\d+)?)\s*(.*)$/)
  if (!m) return
  const attached = factor(metric, m[2])
  const supplied = factor(metric, unit)
  if (attached === undefined || supplied === undefined || (m[2] && unit && attached !== supplied)) return
  const value = round(Number(m[1].replace(",", ".")) * (m[2] ? attached : supplied), 2)
  const [lo, hi] = metrics[metric].range
  if (!Number.isFinite(value) || value < lo || value > hi || value === 0) return
  return value
}

const keys = new Set([...metricKeys, "weight"].flatMap((k) => [k, k + "Unit", k + "Date"]))
const scalar = (v: unknown) => (typeof v === "number" || typeof v === "string" ? String(v).trim() : "")
export type ShortcutBatch = { rows: Health[]; invalid: number }
// A daily sample is never dated using the arrival time. VO2 max in particular
// may have been measured days or weeks earlier than the other two values.
export function parseShortcut(
  body: unknown,
  when: ReturnType<typeof localClock>,
  zone?: string,
): ShortcutBatch | null {
  if (!body || typeof body !== "object" || Array.isArray(body)) return null
  const obj = body as Record<string, unknown>
  if (
    Object.entries(obj).some(
      ([k, v]) =>
        !keys.has(k) || (v !== null && !["string", "number"].includes(typeof v)) || scalar(v).length > 160,
    )
  )
    return null
  if ("weight" in obj && "bodyMass" in obj) return null
  const rows: Health[] = []
  let invalid = 0
  for (const metric of metricKeys) {
    const k = metric === "bodyMass" && "weight" in obj ? "weight" : metric
    const raw = scalar(obj[k])
    if (!raw) continue
    const parts = raw.split("|")
    const grouped = parts.length === 3
    if ((parts.length !== 1 && !grouped) || (grouped && (k + "Date" in obj || k + "Unit" in obj))) {
      invalid++
      continue
    }
    const unit = grouped ? parts[1].trim() : scalar(obj[k + "Unit"])
    const value = sampleValue(metric, parts[0], unit)
    const stamp = sampleStamp(grouped ? parts[2] : scalar(obj[k + "Date"]), zone)
    if (
      value === undefined ||
      !stamp ||
      stamp.date > when.today ||
      (stamp.date === when.today && stamp.time && stamp.time > when.time)
    ) {
      invalid++
      continue
    }
    rows.push({
      ...makeHealth(stamp.date, metric, value, "自动同步"),
      ...(stamp.time ? { sampleTime: stamp.time } : {}),
    })
  }
  return { rows, invalid }
}

export function keepIncoming(row: Health, existing: Health | null | undefined) {
  // A missing row can be created. A deletion tombstone, a manual value or a
  // confirmed file import takes precedence over any unattended request.
  if (existing === undefined) return true
  if (!existing || existing.source !== "自动同步" || !row.sampleTime) return false
  return row.sampleTime > (existing.sampleTime ?? "")
}
