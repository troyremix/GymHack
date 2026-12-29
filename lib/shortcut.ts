import { pad, round, validDay } from "./date"
import { type Health, type Metric, metricKeys, metrics } from "./model"
import { makeHealth } from "./health"
import healthTypes from "../integrations/iphone/health-types.json"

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

function clean(text: string) {
  return text
    .normalize("NFKC")
    .replace(/[\u061c\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff]/g, "")
    .replace(/[⁄∕]/g, "/")
    .replace(/[‐‑‒–−]/g, "-")
    .replace(/[∣│]/g, "|")
    .replace(/\s+/g, " ")
    .trim()
}

const englishMonths = [
  "january",
  "february",
  "march",
  "april",
  "may",
  "june",
  "july",
  "august",
  "september",
  "october",
  "november",
  "december",
]

// The signed Shortcut formats each sample's Start Date. iOS can localize a
// formatted variable again when interpolating it into the final Text action.
function calendar(raw: string) {
  const compact = raw.match(/^(\d{4})-?(\d\d)-?(\d\d)(?:[ T]?(\d\d:?\d\d:?\d\d))?$/)
  if (compact) return [compact[1], compact[2], compact[3], compact[4] ?? ""]
  const ymd = raw.match(/^(\d{4})([-/.])(\d{1,2})\2(\d{1,2})(?=$|[ T,上下早凌晚中])(.*)$/i)
  if (ymd) return [ymd[1], ymd[3], ymd[4], ymd[5]]
  const cn = raw.match(/^(\d{4})年\s*(\d{1,2})月\s*(\d{1,2})日(.*)$/)
  if (cn) return cn.slice(1)
  // English Shortcuts can put the day on either side of a spelled month.
  const named = raw.match(/^(?:([a-z]+)\.? (\d{1,2})|(\d{1,2}) ([a-z]+)\.?),? (\d{4})(?=$|[ ,])(.*)$/i)
  if (named) {
    const name = (named[1] || named[4]).toLowerCase().replace(/^sept$/, "sep")
    const index = englishMonths.findIndex((m) => m === name || m.slice(0, 3) === name)
    if (index >= 0) return [named[5], String(index + 1), named[2] || named[3], named[6]]
  }
  const short = raw.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4}|\d{2})(?=$|[ ,])(.*)$/)
  if (!short) return
  const [first, second] = [Number(short[1]), Number(short[2])]
  // Never guess whether 2/3 was February 3 or March 2.
  if (first <= 12 && second <= 12 && first !== second) return
  const year = short[3].length === 2 ? "20" + short[3] : short[3]
  return first > 12 ? [year, short[2], short[1], short[4]] : [year, short[1], short[2], short[4]]
}

export function sampleStamp(raw: string, zone?: string) {
  const parts = calendar(clean(raw))
  if (!parts) return
  const date = parts[0] + "-" + pad(Number(parts[1])) + "-" + pad(Number(parts[2]))
  if (date < "2000-01-01" || !validDay(date)) return
  if (!parts[3]) return { date }
  const clock = parts[3]
    .trim()
    .replace(/^(?:T|,|at )\s*/i, "")
    .replace(/^(上午|早上|凌晨)/, "AM")
    .replace(/^(下午|晚上|中午)/, "PM")
    .replace(/([ap])\.m\.$/i, "$1M")
    .replace(/^(\d{2})(\d{2})(\d{2})$/, "$1:$2:$3")
  const match = clock.match(
    /^(AM|PM)?\s*(\d{1,2}):([0-5]\d)(?::([0-5]\d)(?:\.\d{1,9})?)?\s*(AM|PM)?\s*(Z|(?:GMT|UTC)?[+-](?:[01]\d|2[0-3]):?[0-5]\d|GMT|UTC)?$/i,
  )
  if (!match || (match[1] && match[5])) return
  let hour = Number(match[2])
  const period = (match[1] || match[5])?.toUpperCase()
  if (period) {
    if (hour < 1 || hour > 12) return
    hour = (hour % 12) + (period === "PM" ? 12 : 0)
  } else if (hour > 23) return
  const time = pad(hour) + ":" + match[3] + ":" + (match[4] ?? "00")
  if (!match[6]) return { date, time }
  if (!zone) return
  const offset = match[6].toUpperCase().replace(/^(GMT|UTC)/, "") || "Z"
  const moment = new Date(date + "T" + time + offset)
  if (!Number.isFinite(moment.getTime())) return
  const local = localClock(zone, moment)
  if (local.today >= "2000-01-01") return { date: local.today, time: local.time }
}

function factor(metric: Metric, unit: string): number | undefined {
  if (!unit) return 1
  const u = unit.toLowerCase().replace(/[\s.()·⋅∙•×*・]/g, "")
  switch (metric) {
    case "bodyMass":
      if (/^(kg|kilos?|kilograms?|公斤|千克)$/.test(u)) return 1
      if (/^(lbs?|pounds?|磅|磅重)$/.test(u)) return 0.45359237
      if (/^(斤|市斤)$/.test(u)) return 0.5
      if (/^(g|grams?|克)$/.test(u)) return 0.001
      break
    case "rhr":
      if (
        /^(bpm|(?:次|心跳次数|心跳|下|counts?|beats?|1)(?:\/|每|per)(?:分(?:钟|鐘)?|min(?:ute)?s?)|每分钟心跳次数|每分鐘心跳次數)$/.test(
          u,
        )
      )
        return 1
      break
    case "vo2": {
      const oxygen = u
        .replace(/毫升|millilit(?:er|re)s?/g, "ml")
        .replace(/千克|公斤|kilograms?/g, "kg")
        .replace(/分[钟鐘]?|minutes?/g, "min")
        .replace(/每|per/g, "/")
      if (/^ml(?:\/(?:kg\/?min|min\/?kg)|kg-1min-1|min-1kg-1)$/.test(oxygen)) return 1
      break
    }
    case "hrv":
      if (/^(ms|毫秒|milliseconds?)$/.test(u)) return 1
      if (/^(s|sec|秒|seconds?)$/.test(u)) return 1000
      break
    case "bodyFat":
      if (/^(%|percent|百分比)$/.test(u)) return 1
  }
}

// Keep only coarse token classes for troubleshooting localized formats. No
// original characters, digits, dates, magnitudes or strings are interpolated.
function pattern(text: string) {
  return text
    .replace(/[0-9]+|[a-zA-Z]+|[\u3400-\u9fff]+|./gu, (token) => {
      if (/^\d/.test(token)) return "N"
      if (/^[a-z]/i.test(token)) return "A"
      if (/^[\u3400-\u9fff]/.test(token)) return "H"
      return /^[ .:/+|-]$/.test(token) ? token : "X"
    })
    .slice(0, 40)
}

function sampleValue(metric: Metric, raw: string, unit: string) {
  const m = raw.match(/^(\d+(?:[.,]\d+)?)\s*(.*)$/)
  if (!m) return { error: raw ? "number:" + pattern(raw) : "missingValue" }
  const attached = factor(metric, m[2])
  const supplied = factor(metric, unit)
  if (attached === undefined || supplied === undefined)
    return { error: "unit:" + pattern(attached === undefined ? m[2] : unit) }
  if (m[2] && unit && attached !== supplied) return { error: "conflict" }
  const value = round(Number(m[1].replace(",", ".")) * (m[2] ? attached : supplied), 2)
  const [lo, hi] = metrics[metric].range
  if (!Number.isFinite(value) || value < lo || value > hi || value === 0) return { error: "range" }
  return { value }
}

const keys = new Set([...metricKeys, "weight"].flatMap((k) => [k, k + "Unit", k + "Date"]))
const expectedTypes = new Map(
  Object.entries(healthTypes).map(([key, spec]) => [key, new RegExp("^" + spec.pattern + "$", "i")] as const),
)
const scalar = (v: unknown) => (typeof v === "number" || typeof v === "string" ? clean(String(v)) : "")
export type ShortcutBatch = { rows: Health[]; invalid: number; diagnostics?: string }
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
        !keys.has(k) || (v !== null && !["string", "number"].includes(typeof v)) || String(v).length > 160,
    )
  )
    return null
  if ("weight" in obj && "bodyMass" in obj) return null
  const rows: Health[] = []
  const errors: string[] = []
  for (const metric of metricKeys) {
    const k = metric === "bodyMass" && "weight" in obj ? "weight" : metric
    const raw = scalar(obj[k])
    if (!raw) continue
    const parts = raw.split("|").map((s) => s.trim())
    // The second signed release checks Type on the phone before reading a
    // value. Re-check it here. A mismatched query sends only a fixed marker.
    const typed = parts.length === 4
    const grouped = parts.length === 3 || typed
    if ((parts.length !== 1 && !grouped) || (grouped && (k + "Date" in obj || k + "Unit" in obj))) {
      errors.push(metric + ":fields:" + pattern(raw))
      continue
    }
    const unit = grouped ? parts[1] : scalar(obj[k + "Unit"])
    const date = grouped ? parts[2] : scalar(obj[k + "Date"])
    if (raw === "!type" || (typed && !expectedTypes.get(metric)?.test(parts[3]))) {
      errors.push(metric + ":typeMismatch")
      continue
    }
    // A bare count is not a heart rate. In particular, older shortcuts
    // can accidentally return a Steps query for all three measurements.
    if (/^(?:counts?|steps?|步数|步數|步)$/i.test(unit)) {
      errors.push(metric + ":count")
      continue
    }
    if (typed && !unit) {
      errors.push(metric + ":missingUnit")
      continue
    }
    const { value, error } = sampleValue(metric, parts[0], unit)
    const stamp = sampleStamp(date, zone)
    if (value === undefined || !stamp) {
      const issues = [error, !stamp && (date ? "date:" + pattern(date) : "missingDate")]
      errors.push(metric + ":" + issues.filter(Boolean).join(","))
      continue
    }
    if (stamp.date > when.today || (stamp.date === when.today && stamp.time && stamp.time > when.time)) {
      errors.push(metric + ":future")
      continue
    }
    rows.push({
      ...makeHealth(stamp.date, metric, value, "自动同步"),
      ...(stamp.time ? { sampleTime: stamp.time } : {}),
    })
  }
  return { rows, invalid: errors.length, ...(errors.length ? { diagnostics: errors.join(";") } : {}) }
}

export function keepIncoming(row: Health, existing: Health | null | undefined) {
  // A missing row can be created. A deletion tombstone, a manual value or a
  // confirmed file import takes precedence over any unattended request.
  if (existing === undefined) return true
  if (!existing || existing.source !== "自动同步" || !row.sampleTime) return false
  return row.sampleTime > (existing.sampleTime ?? "")
}
