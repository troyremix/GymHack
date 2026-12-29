import { dayKey, rangeDays, round, shift, validDay } from "./date"
import { base, metricKeys, metrics, type Health, type Metric } from "./model"

const info: Record<Metric, string> = {
  vo2: "Apple Watch 的心肺适能是估算值。可在适宜的户外步行、跑步或徒步后查看，相似条件下比较更有意义。",
  rhr: "可以结合近期睡眠、压力和训练量观察。在安静且清醒的状态下测量，尽量固定时段。",
  hrv: "不同设备和算法不可直接比较。更适合看同一设备、相近时段的长期水平。",
  bodyMass: "尽量在晨起、进食前用同一台秤测量。短期波动也会受水分和饮食影响。",
  bodyFat: "家用体脂秤易受水分影响，可以在相似条件下测量，结合较长时间的趋势观察。",
}
const apple: Record<string, Metric> = {
  VO2Max: "vo2",
  RestingHeartRate: "rhr",
  HeartRateVariabilitySDNN: "hrv",
  BodyMass: "bodyMass",
  BodyFatPercentage: "bodyFat",
}
const fields: Record<Metric, string> = {
  vo2: "vo[₂2](?:\\s*max)?|心肺适能|最大摄氧量|有氧适能",
  rhr: "resting[ _]?heart[ _]?rate|rhr|静息心率|静止心率|静息心跳",
  hrv: "heart[ _]?rate[ _]?variability(?:sdnn)?|hrv|sdnn|心率变异性",
  bodyMass: "body[ _]?mass|weight|体重",
  bodyFat: "body[ _]?fat(?:[ _]?percentage)?|体脂率|体脂百分比|体脂",
}
export const metricLabel = (m: Metric) => (m === "vo2" ? "VO₂ max" : metrics[m].name)
export const healthId = (date: string, metric: Metric) => "health:" + date + ":" + metric
export function makeHealth(date: string, metric: Metric, value: number, source: Health["source"]): Health {
  return { ...base(date, healthId(date, metric)), kind: "health", metric, value, source }
}
const isMetric = (field: string) =>
  metricKeys.find((k) => new RegExp("^(?:" + fields[k] + ")", "i").test(field.trim()))
type Series = { rows: Health[]; invalid: number }
class Collector {
  values = new Map<string, { stamp: string; entry: Health }>()
  invalid = 0
  add(metric: Metric, raw: string | number, stamp: string, source: Health["source"], unit = "") {
    const date = stamp.slice(0, 10)
    let value = typeof raw === "number" ? raw : Number(raw.trim().replace(",", "."))
    if (metric === "bodyMass" && /pound|lb|磅/i.test(unit)) value *= 0.45359237
    if (metric === "bodyMass" && unit === "斤") value /= 2
    if (metric === "hrv" && /^(s|sec|秒)$/i.test(unit)) value *= 1000
    if (metric === "bodyFat" && value > 0 && value <= 1 && source === "Apple 健康") value *= 100
    const [low, high] = metrics[metric].range
    if (!String(raw).trim() || !validDay(date) || value < low || value > high || !Number.isFinite(value)) {
      this.invalid++
      return
    }
    const key = healthId(date, metric)
    const existing = this.values.get(key)
    if (existing && existing.stamp > stamp) return
    this.values.set(key, { stamp, entry: makeHealth(date, metric, round(value, 2), source) })
  }
  result(): Series {
    return {
      rows: [...this.values.values()].map((r) => r.entry).sort((a, b) => b.date.localeCompare(a.date)),
      invalid: this.invalid,
    }
  }
}
const simpleDate = (s: string) =>
  s
    .match(/\d{4}[-/.年]\d{1,2}[-/.月]\d{1,2}日?/)?.[0]
    .replace(/^(\d{4})\D(\d{1,2})\D(\d{1,2})日?$/, (_, y, m, d) =>
      [y, m.padStart(2, "0"), d.padStart(2, "0")].join("-"),
    )
export function parseHealthText(
  text: string,
  fallback = dayKey(),
  source: Health["source"] = "快捷指令",
): Series {
  const bag = new Collector()
  const lines = text
    .trim()
    .normalize("NFKC")
    .split(/[\n\r]+/)
    .map((l) => l.trim())
    .filter(Boolean)
  if (!lines.length) return bag.result()
  if (/^[\[{]/.test(text.trim())) {
    try {
      const json = JSON.parse(text)
      for (const obj of Array.isArray(json) ? json : [json]) {
        if (!obj || typeof obj !== "object") {
          bag.invalid++
          continue
        }
        const date = obj.date ?? obj.日期 ?? fallback
        for (const [name, v] of Object.entries(obj)) {
          const metric = isMetric(name)
          if (metric && typeof v !== "object") bag.add(metric, String(v), String(date), source)
        }
      }
    } catch {
      bag.invalid++
    }
    return bag.result()
  }
  const split = (s: string) => s.split(/[,;\t|]/g).map((x) => x.trim().replace(/^"|"$/g, ""))
  const header = split(lines[0])
  const dateCol = header.findIndex((s) => /^(时间|日期|date|day|startdate)/i.test(s))
  const cols = header.map(isMetric)
  if (dateCol >= 0 && cols.some(Boolean) && !simpleDate(lines[0])) {
    for (const line of lines.slice(1)) {
      const values = split(line)
      const date = simpleDate(values[dateCol] || "") || ""
      cols.forEach((m, i) => {
        if (!m || !values[i]) return
        const v = values[i].match(/^[+-]?\d+(?:\.\d+)?/)
        if (!v) {
          bag.invalid++
          return
        }
        bag.add(m, v[0], date, source, header[i] + " " + values[i].slice(v[0].length))
      })
    }
  } else {
    let date = fallback
    for (const line of lines) {
      const explicit = simpleDate(line)
      if (explicit) date = explicit
      const body = line.replace(/\d{4}[-/.年]\d{1,2}[-/.月]\d{1,2}日?/g, "")
      let found = false
      for (const m of metricKeys) {
        const match = body.match(
          new RegExp(
            "(?:" +
              fields[m] +
              ")\\s*(?:为|是|[:=,])?\\s*(-?\\d+(?:[.,]\\d+)?)(?:\\s*(kg|lbs?|磅|斤|ms|s|秒|%))?",
            "i",
          ),
        )
        if (match) {
          bag.add(m, match[1], date, source, match[2] || "")
          found = true
        }
      }
      if (!found && !explicit) bag.invalid++
    }
  }
  return bag.result()
}

// Only a URL fragment is used, so the raw shortcut values are not sent with
// the page request. An explicit review is required before writing anything.
export function shortcutRows(fragment: string, fallback = dayKey()): Series {
  const bag = new Collector()
  const q = new URLSearchParams(fragment.replace(/^#health-import\??/, ""))
  if (q.get("text")) return parseHealthText(q.get("text")!, fallback)
  for (const m of metricKeys) {
    const raw = q.get(m)?.trim()
    if (!raw) continue
    const val = raw.match(/^[+-]?\d+(?:[.,]\d+)?/)?.[0] || ""
    const date = q.get(m + "Date") || q.get("date") || fallback
    bag.add(m, val, date, "快捷指令", raw.slice(val.length))
  }
  return bag.result()
}
export function xmlReader() {
  const bag = new Collector()
  const decoder = new TextDecoder()
  let carry = ""
  const attr = (s: string, key: string) =>
    s.match(new RegExp("\\s" + key + "\\s*=\\s*[\"']([^\"']*)[\"']"))?.[1] || ""
  const re =
    /<Record\s[^>]*?\btype\s*=\s*["']HKQuantityTypeIdentifier(VO2Max|RestingHeartRate|HeartRateVariabilitySDNN|BodyMass|BodyFatPercentage)["'][^>]*>/g
  // Never build a DOM or evaluate the Apple export's DTD. Retain a partial
  // start tag across chunks to handle UTF-8 boundaries and large archives.
  return {
    push(data: Uint8Array, final = false) {
      const s = carry + decoder.decode(data, { stream: !final })
      const start = s.lastIndexOf("<")
      carry = start >= 0 && start > s.lastIndexOf(">") ? s.slice(Math.max(start, s.length - 32768)) : ""
      for (const match of s.matchAll(re)) {
        const r = match[0]
        bag.add(
          apple[match[1]],
          attr(r, "value"),
          attr(r, "startDate") || attr(r, "endDate"),
          "Apple 健康",
          attr(r, "unit"),
        )
      }
    },
    result: () => bag.result(),
  }
}
export async function parseHealthFile(
  file: File,
  percent: (x: number) => void,
  signal?: AbortSignal,
): Promise<Series> {
  const name = file.name.toLowerCase()
  if (!/\.(xml|zip)$/.test(name)) {
    if (file.size > 16 * 1024 * 1024) throw new Error("文本文件过大，请选择原始 ZIP 或 XML")
    return parseHealthText(await file.text(), dayKey(), "文件")
  }
  const reader = xmlReader()
  let stream: { push: (bytes: Uint8Array, final: boolean) => void } = reader
  let unpackError: Error | undefined
  let matched = false
  let done = false
  let bytes = 0
  if (name.endsWith(".zip")) {
    const { Unzip, UnzipInflate } = await import("fflate")
    const archive = new Unzip((f) => {
      const path = f.name.toLowerCase()
      if (
        matched ||
        !path.endsWith(".xml") ||
        path.includes("__macosx") ||
        path.includes("cda") ||
        path.includes("healthrecords/") ||
        path.split("/").length > 3
      )
        return
      matched = true
      f.ondata = (err, part, final) => {
        if (err) {
          unpackError = err
          return
        }
        bytes += part.length
        if (bytes > 4 * 1024 ** 3) throw new Error("健康文件超过 4 GB，请改用快捷指令或分段导入")
        reader.push(part, final)
        done = final
      }
      f.start()
    })
    archive.register(UnzipInflate)
    stream = archive
  }
  const chunk = name.endsWith(".zip") ? 65536 : 512 * 1024
  let progress = -1
  for (let p = 0; p < file.size && !done; p += chunk) {
    if (signal?.aborted) throw new Error("已停止读取")
    const data = await file.slice(p, p + chunk).arrayBuffer()
    stream.push(new Uint8Array(data), p + chunk >= file.size)
    if (unpackError) throw unpackError
    const n = Math.min(100, Math.floor(((p + chunk) * 100) / file.size))
    if (progress !== n) {
      progress = n
      percent(n)
    }
  }
  if (name.endsWith(".zip") && (!matched || !done))
    throw new Error("在压缩包里找不到完整的健康数据 XML，请选苹果导出的原始文件")
  percent(100)
  return reader.result()
}
export function seriesFor(rows: Health[], m: Metric) {
  return rows.filter((h) => h.metric === m).sort((a, b) => a.date.localeCompare(b.date))
}
export function healthNotes(rows: Health[], m: Metric, today = dayKey()) {
  const data = seriesFor(rows, m)
  const last = data.at(-1)
  if (!last) return { description: info[m], trend: "", concern: false }
  const stale = rangeDays(last.date, today)
  const week1 = data.filter((x) => x.date >= shift(last.date, -6))
  const week2 = data.filter((x) => x.date >= shift(last.date, -13) && x.date < shift(last.date, -6))
  const average = (xs: Health[]) => xs.reduce((t, x) => t + x.value, 0) / xs.length
  const enough = week1.length >= 3 && week2.length >= 3
  const compare = enough
    ? round(average(week1) - average(week2))
    : data.length > 1
      ? round(last.value - data.at(-2)!.value)
      : null
  const prefix = enough ? "近 7 天均值比前 7 天" : "与上次相比"
  const trend =
    compare === null
      ? "再记录一次即可比较"
      : prefix +
        (compare === 0
          ? "持平"
          : (compare > 0 ? "增加 " : "减少 ") + Math.abs(compare) + " " + metrics[m].unit)
  let description = info[m]
  let concern = false
  if (enough && compare !== null) {
    if (m === "rhr" && compare >= 5) {
      concern = true
      description =
        "本周静息心率较个人基线升高。可以减少高强度训练，关注睡眠和恢复。若持续异常或伴不适，请咨询医生。"
    }
    if (m === "hrv" && average(week2) > 0 && compare / average(week2) < -0.15) {
      concern = true
      description = "近期 HRV 均值有所下降。可以优先安排睡眠和恢复，结合主观感受调整训练强度。"
    }
    if (m === "vo2" && compare <= -1) {
      concern = true
      description = "心肺适能估算值有所回落。可先核对测量条件，再根据体感逐步安排轻至中等强度的有氧训练。"
    }
  }
  if (stale > 14) {
    description = "最近一条已是 " + stale + " 天前的记录。建议更新后再判断当前状态。"
    concern = false
  }
  return { description, trend, concern }
}
