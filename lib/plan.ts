import { chineseDays, pretty, uid, weekday } from "./date"
import { guideFor, similar } from "./exercises"
import type { Exercise, PlanDay, Workout } from "./model"
import { kilograms, numbers } from "./numerals"

export const samplePlan = `周一 · 推
杠铃卧推 4×6-8，组间休息 90 秒
上斜哑铃卧推 3组，每组10次
侧平举 3×12-15
绳索下压 3×12
周三 · 拉
引体向上 3×6-8
坐姿划船 4×10
面拉 3×12
哑铃弯举 3×10
周五 · 腿
深蹲 4×6
罗马尼亚硬拉 3×8
腿举 3×12
平板支撑 3×45秒`
const dayPattern =
  /^(?:(?:周|星期|礼拜)\s*([一二三四五六日天1-7])|((?:mon|tue|wed|thu|fri|sat|sun)(?:day|sday|nesday|rsday|urday)?)\b|(?:day\s*|D\s*|第\s*)[0-9一二三四五六七八九十]+\s*(?:天|日|训练日)?|训练日\s*[A-Z0-9一二三四五六七八九十]+|[A-Z]\s*(?:日|组|计划)|[A-D](?=\s*[:：·-]))\s*[·:：\-.、)]*\s*/i
const simpleTitle =
  /^(?:[上下](?:半?身|肢)|全身|核心|有氧|力量|(?:胸|背|肩|腿|臀|腹|二头|三头|手臂)(?:\s*[+&、和及/]*\s*(?:胸|背|肩|腿|臀|腹|二头|三头|手臂)){0,4}|推|拉|推拉腿|push|pull|legs?|upper|lower|full body|rest|休息)(?:日|天|训练|日训练|训练日|部训练|部|部日|课)?(?:\s*[-·:：/（(].{0,45})?$/i
const englishDays = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"]
const load = /(\d+(?:\.\d+)?)\s*(公斤|千克|kg[s]?|磅|lbs?|斤)/i
const rep = String.raw`(?:\d+(?:\s*[-~至到]\s*\d+)?\s*(?:次|个|下|秒钟?|分钟?|reps?|secs?|mins?|s\b)?|力竭|尽量多|amrap|failure)`
const leading = String.raw`(?:每组|每侧|每边|单侧|左右各|各|per side|of)?`
const both = new RegExp(
  String.raw`(\d{1,2})\s*(?:组|sets?)?\s*[,，:\/]?\s*[xX×✕*乘]\s*(?:以)?\s*${leading}\s*(${rep})`,
  "i",
)
const explicit = new RegExp(String.raw`(\d{1,2})\s*(?:组|sets?)\s*[,，:\/]?\s*${leading}\s*(${rep})?`, "i")
const reversed = new RegExp(String.raw`(${rep})\s*[xX×✕*乘]\s*(\d{1,2})\s*组(?!间)`, "i")
const single = /(\d+(?:\s*[-~至到]\s*\d+)?\s*(?:次|个|下|秒钟?|分钟?|reps?|secs?|mins?|s\b))/i
const strip = (s: string) =>
  s
    .normalize("NFKC")
    .replace(/[\u200b\ufe0f]/g, "")
    .replace(/[*_]{2,}|\x60/g, "")
    .replace(/^[\s>#•●\-–—▪︎·◆→+*]+/, "")
    .replace(/^[\p{Extended_Pictographic}\s]+/u, "")
    .replace(/^(?:\d+[.)、]\s*(?!\d)|\(\d+\)\s*|[一二三四五六七八九十]+、)/, "")
    .replace(/[–—−]/g, "-")
    .trim()
const trim = (s: string) => s.replace(/^[\s,，。:·/|;-]+|[\s,，。:·/|;-]+$/g, "").trim()
function identify(s: string) {
  const m = s.match(dayPattern)
  if (!m) return null
  let day: number | null = null
  if (m[1]) day = /[1-7]/.test(m[1]) ? Number(m[1]) - 1 : chineseDays.indexOf(m[1].replace("天", "日"))
  else if (m[2]) day = englishDays.indexOf(m[2].slice(0, 3).toLowerCase())
  return { prefix: trim(m[0]), rest: trim(s.slice(m[0].length)), weekday: day }
}
export function cleanReps(reps: string) {
  return reps
    .replace(/\s/g, "")
    .replace(/至|到|~/g, "-")
    .replace(/reps?|个|下/gi, "次")
    .replace(/秒钟?|seconds?|secs?|s$/gi, "秒")
    .replace(/分钟?|mins?/gi, "分钟")
    .replace(/amrap|failure|尽量多/i, "力竭")
}
export function repCount(reps: string) {
  const value = Number(reps.match(/\d+/)?.[0]) || null
  const unit = /分/.test(reps) ? "分钟" : /秒/.test(reps) ? "秒" : "次"
  return { value, unit } as const
}
export function exerciseLine(s: string): Exercise | null {
  s = strip(s)
  if (
    !s ||
    /^(?:热身建议|组间|间歇|提示|说明|休息|注意|动作要点|建议|要点|动作提示|备注|组数|时间|rest\b)/i.test(s)
  )
    return null
  // Translate only numerals before the prescription. Preserve names like 三头下压.
  let text = s.replace(
    /[零一二三四五六七八九十百两点]+(?=\s*(?:组|次|下|个|秒|分钟|公斤|千克|斤|乘|[xX×*]))/g,
    (n) => numbers(n),
  )
  text = text.replace(/([0-9])\s*乘以/g, "$1×")
  const weight = text.match(load)
  const kg = weight ? kilograms(+weight[1], weight[2]) : null
  const perHand = !!weight && /(?:\/\s*(?:手|侧|每手|只)|每手|单手|每只)/.test(text)
  if (weight)
    text = text.replace(
      /(?:@\s*|(?:重量|负重)\s*:?\s*)?(\d+(?:\.\d+)?)\s*(公斤|千克|kg[s]?|磅|lbs?|斤)(?:\s*\/\s*(?:手|侧|每手|只))?/i,
      " ",
    )
  const rev = text.match(reversed)
  const match = rev || text.match(both) || text.match(explicit) || text.match(single)
  if (!match || !match.index) return null
  const name = trim(
    text
      .slice(0, match.index)
      .replace(/[（(\[\]【】)]/g, "")
      .replace(/(?:负重|重量|每侧|每边|每组|单侧|各|目标|做|×|[xX*])\s*$/, ""),
  )
  if (!name || name.length > 80 || /^[\d.\s]+$/.test(name)) return null
  const sets = rev ? Number(rev[2]) : match.length === 2 ? 1 : Number(match[1])
  const reps = cleanReps(rev ? rev[1] : match.length === 2 ? match[1] : match[2] || "")
  if (!(sets >= 1 && sets <= 100) || (kg !== null && kg > 2000) || reps.length > 36) return null
  const note = trim(text.slice(match.index + match[0].length))
    .replace(/^\((.*)\)$/, "$1")
    .trim()
  const side = /每侧|每边|单侧|左右各/.test(text.slice(0, match.index + match[0].length)) ? "每侧完成" : ""
  return {
    id: uid(),
    name,
    sets,
    reps,
    load: kg,
    note: [side, perHand && !note.includes("单手重量") ? "单手重量" : "", note]
      .filter(Boolean)
      .join(" · ")
      .slice(0, 600),
  }
}
const tableRow = (s: string) =>
  s
    .replace(/^\||\|$/g, "")
    .split("|")
    .map((s) => strip(s))
function tableToLine(cells: string[], cols: string[]) {
  const out: string[] = []
  let day = ""
  for (let i = 0; i < cells.length; i++) {
    const col = cols[i] || ""
    const value = cells[i]
    if (!value || /^[-/]+$/.test(value)) continue
    if (/^(日期|星期|天|训练日|日程|时间|day$)/i.test(col) && identify(value)) day = value
    else if (/^(序号|no\.?|#)$/i.test(col)) continue
    else if (/组数|sets/i.test(col) && /^\d+$/.test(value)) out.push(value + "组")
    else if (/次数|reps/i.test(col) && /^[\d~至到 -]+$/.test(value)) out.push(value + "次")
    else if (/重量|负重|kg|lbs?|weight/i.test(col) && /^[\d.]+$/.test(value))
      out.push(value + (/磅|lbs?/i.test(col) ? "磅" : "kg"))
    else if (/休息|组间|rest/i.test(col)) out.push("休息 " + value + (/^\d+$/.test(value) ? " 秒" : ""))
    else out.push(value)
  }
  const line = out.join(" ")
  return { day, line }
}
export function parsePlan(input: string) {
  const days: PlanDay[] = []
  const skipped: string[] = []
  let current: PlanDay | undefined
  const start = (title: string, weekday: number | null) => {
    const next = {
      id: uid(),
      title: (title || "训练日 " + (days.length + 1)).slice(0, 80),
      weekday,
      exercises: [] as Exercise[],
      note: "",
    }
    days.push(next)
    current = next
    return next
  }
  function addLine(s: string, heading = false) {
    s = strip(s)
    if (
      !s ||
      /^([|:\s-]+|训练计划|一周训练计划|动作|动作名称|热身|正式组|主训练|训练内容|训练动作|拉伸)[:：]?$/.test(
        s,
      )
    )
      return
    const day = identify(s)
    if (day) {
      const split = day.rest.split(/[:：]/)
      if (split.length > 1 && exerciseLine(split.slice(1).join(":"))) {
        start(trim(day.prefix + " · " + split[0]), day.weekday)
        addLine(split.slice(1).join(":"))
        return
      }
      const ex = exerciseLine(day.rest)
      if (ex) {
        start(day.prefix, day.weekday).exercises.push(ex)
        return
      }
      start(trim(day.prefix + (day.rest ? " · " + day.rest : "")), day.weekday)
      return
    }
    if (simpleTitle.test(s) || (heading && s.length <= 80 && !/\d+\s*(?:组|×|x|次|分钟)/i.test(s))) {
      if (!/计划|安排|提示|注意/.test(s)) start(trim(s), null)
      return
    }
    const ex = exerciseLine(s)
    if (ex) {
      if (!current) start("训练日 1", null)
      current!.exercises.push(ex)
      return
    }
    if (current && /^(?:要点|提示|休息|组间|注意|动作提示|动作要点|指导|备注|[（(]|rest\b)/i.test(s)) {
      const target = current.exercises.at(-1) ?? current
      target.note = [target.note, s].filter(Boolean).join(" · ").slice(0, 600)
    } else if (current && guideFor(s)) {
      current.exercises.push({
        id: uid(),
        name: s,
        sets: 1,
        reps: "",
        load: null,
        note: "未提供组次，请按实际情况调整",
      })
    } else skipped.push(s)
  }
  let columns: string[] = []
  for (const raw of input.split(/\r?\n/)) {
    const clean = strip(raw)
    if (!clean || /^[|:\s-]+$/.test(clean)) continue
    if (clean.includes("|")) {
      const cells = tableRow(clean)
      if (cells.some((c) => /^(动作|项目|训练动作|练习|exercise|movement)/i.test(c))) {
        columns = cells
        continue
      }
      const mapped = tableToLine(cells, columns)
      if (mapped.day) {
        const parsed = identify(mapped.day)
        const key = parsed ? trim(parsed.prefix + (parsed.rest ? " · " + parsed.rest : "")) : mapped.day
        if (current?.title !== key) addLine(mapped.day)
      }
      addLine(mapped.line)
      continue
    }
    columns = []
    for (const piece of clean.split(
      /[;；]|[,，](?=\s*(?!组间|间歇|休息|每组|每侧|再做|各|共|注意|rest)[\p{L} ]{2,25}\s*\d+\s*(?:组|[xX×*]))/u,
    )) {
      addLine(piece, /^\s*#+/.test(raw))
    }
  }
  const filtered = days.filter((d) => d.exercises.length > 0 || /休息|恢复|rest\b/i.test(d.title))
  return {
    days: filtered,
    skipped: [...skipped, ...days.filter((d) => !filtered.includes(d)).map((d) => d.title)],
  }
}
// Edits of the same plan preserve the per-day selection and completed sets.
// Match duplicated exercises in order rather than reusing a single identifier.
export function reusePlanIds(next: PlanDay[], previous: PlanDay[]) {
  const oldDays = [...previous]
  return next.map((day) => {
    const i = oldDays.findIndex((d) => d.title === day.title && d.weekday === day.weekday)
    if (i < 0) return day
    const old = oldDays.splice(i, 1)[0]
    const exercises = [...old.exercises]
    return {
      ...day,
      id: old.id,
      exercises: day.exercises.map((x) => {
        const j = exercises.findIndex((e) => similar(e.name, x.name))
        return j === -1 ? x : { ...x, id: exercises.splice(j, 1)[0].id }
      }),
    }
  })
}
export function planText(days: PlanDay[]) {
  return days
    .map((d) =>
      [
        "## " + d.title,
        d.note,
        ...d.exercises.map(
          (x) =>
            `${x.name} ${x.load !== null ? x.load + "kg " : ""}${x.sets}组${x.reps ? " × " + x.reps : ""}${x.note ? "，" + x.note : ""}`,
        ),
      ]
        .filter(Boolean)
        .join("\n"),
    )
    .join("\n\n")
}
export function prescription(ex: Exercise) {
  const times = ex.reps ? ex.reps + (/\d$/.test(ex.reps) ? "次" : "") : ""
  return [ex.load === 0 ? "自重" : ex.load !== null ? pretty(ex.load, 2) + " kg" : "", ex.sets + "组", times]
    .filter(Boolean)
    .join(" × ")
}
export function dayForDate(days: PlanDay[], date: string, session?: string) {
  return days.find((d) => d.id === session) ?? days.find((d) => d.weekday === weekday(date))
}
export function progress(day: PlanDay, rows: Workout[]) {
  const workouts = rows.filter((w) => !w.warmup)
  const counts = new Map<string, number>()
  const matching = workouts.filter((w) => !w.planItem)
  for (const ex of day.exercises) {
    counts.set(
      ex.id,
      workouts.filter((w) => w.planItem === ex.id).reduce((n, w) => n + w.sets, 0),
    )
  }
  for (const w of matching) {
    let left = w.sets
    for (const ex of day.exercises) {
      if (
        !similar(w.name, ex.name) &&
        !("original" in ex && typeof ex.original === "string" && similar(w.name, ex.original))
      )
        continue
      const existing = counts.get(ex.id) || 0
      const toAdd = Math.max(0, Math.min(ex.sets - existing, left))
      counts.set(ex.id, existing + toAdd)
      left -= toAdd
    }
  }
  const total = day.exercises.reduce((a, e) => a + e.sets, 0)
  const done = day.exercises.reduce((a, e) => a + Math.min(counts.get(e.id) || 0, e.sets), 0)
  return { counts, total, done }
}
