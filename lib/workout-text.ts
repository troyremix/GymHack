import { assistedLift, exerciseKey, exerciseLabel, exerciseNames, guideFor } from "./exercises"
import { kilograms, numbers } from "./numerals"
import { dayKey, pretty, shift } from "./date"
import { makeWorkout, type SetInput, type Workout } from "./model"
import { restSeconds } from "./training"

export type WorkoutTextResult = { date: string; items: SetInput[]; review: string }
export const orderReview = "已按重量、组数、次数填写，请核对顺序"
const loadPattern = /(\d+(?:\.\d+)?)\s*(公斤|千克|kg[s]?|kilograms?|kilos?|磅|lbs?|pounds?|斤)/gi
const countPattern = /(\d+)\s*(个|下|次|遍|发|rep(?:etition)?s?|秒钟?|分钟?|seconds?|mins?|minutes?)/gi
const setPattern = /(\d+)\s*(?:组|組|sets?)/gi
export const relativeLoad = /(加|减|降)(?:了|上|少|低)?\s*(\d+(?:\.\d+)?)\s*(公斤|千克|kg|斤|磅|lbs?)/i
const separator = /(?:[、,，;；。!+\n]|然后|接着|之后|再做|还有|加上|换成|接下来|and then)/i
const unitOf = (value: string): SetInput["unit"] =>
  /秒|second/i.test(value) ? "秒" : /分|min/i.test(value) ? "分钟" : "次"
export function formatSet(w: SetInput) {
  const values = [
    w.kg === 0 ? "自重" : w.kg !== null ? pretty(w.kg, 2) + " kg" : "",
    w.sets + " 组",
    w.reps === null ? "" : w.reps + " " + w.unit,
  ]
  return values.filter(Boolean).join(" × ")
}
export function groupSets(workouts: Workout[], references: readonly { name: string }[] = []) {
  const groups = new Map<string, { name: string; sets: number; max: number | null; entries: Workout[] }>()
  for (const w of workouts) {
    const key = exerciseKey(w.name)
    const g = groups.get(key) || {
      name: exerciseLabel(w.name, workouts, references),
      sets: 0,
      max: null,
      entries: [] as Workout[],
    }
    g.sets += w.sets
    if (!w.warmup && w.unit === "次" && w.kg !== null) {
      const assisted = assistedLift(w.name)
      if (g.max === null || g.max === 0) g.max = w.kg
      else if (w.kg > 0) g.max = assisted ? Math.min(g.max, w.kg) : Math.max(g.max, w.kg)
    }
    g.entries.push(w)
    groups.set(key, g)
  }
  return [...groups.values()]
}

// IndexedDB orders equal timestamps by UUID. Break ties so "再来一组"
// refers to the final set entered, including when several were logged together.
export function workoutsFromText(parsed: WorkoutTextResult, now = Date.now()) {
  return parsed.items.map((item, index) => ({
    ...makeWorkout(item, parsed.date),
    created: now - (parsed.items.length - 1 - index),
  }))
}

// Keep exercise names intact (e.g. 三头下压). Remove timer and effort numbers
// before parsing the set, including short entries such as "七个，歇两分钟".
const restCue =
  /(?:组间(?:休息)?|休息|歇(?:息|一下)?|间歇|rest)\s*[:为约]*\s*([0-9.点零〇一幺二两兩三四五六七八九十百半]+\s*(?:分钟?(?:\s*(?:半|[0-9零一二两三四五六七八九十]+\s*秒钟?))?|秒钟?|seconds?|secs?|s|minutes?|mins?|m|\s*:\s*\d{2}))/gi
const effortNote =
  /(?:感觉)?(?:还(?:可以|能)(?:再)?(?:做|推|来|拉|举)?\s*[0-9零一二两三四五六七八九十]+\s*(?:次|个|下)|(?:没(?:有)?|还?有|留了?|保留了?)(?:\s*[0-9零一二两三四五六七八九十]+\s*(?:次|个|下))?余力|(?:余力|RIR)\s*[:=]?\s*[0-9零一二两三四五六七八九十]+\s*(?:次|个|下)?)了?[\s,。!、]*$/i
export function prepareWorkoutText(raw: string) {
  let text = raw
    .normalize("NFKC")
    .trim()
    .replace(/[^\S\r\n]+/g, " ")
    .replace(/組/g, "组")
    .replace(/引体(?:向上)?[\s,]*(?:辅助|助力)(?!引体)/g, "辅助引体")
  let blocked = ""
  if (/撤销|撤回|删除|取消|算了|不算|(?:不[要想]?|别)(?:再)?(?:记|录)/.test(text))
    blocked = "这次没有新增训练记录"
  else if (
    /没(?:有)?(?:能)?(?:做|练|推|完成|过|拉|举|成|起|蹲|上|顶)|未(?:能)?(?:完成|成功)|失败|(?:推|顶|举|拉|蹲)不(?:起|动|上)|上不[去来]|起不来|差一?点/.test(
      text,
    )
  )
    blocked = "这次尝试未计入。请只填写实际完成的组数和次数"
  else if (/打算|准备|待会|等会|想试|试试|明天|目标|计划/.test(text)) blocked = "请在完成后记录实际重量和次数"
  else if (/不是|借力|(?:有人|别人|教练|搭档)(?:帮|扶|保护)/.test(text))
    blocked = "请核对实际完成的次数，纠错时可输入「上一组改成七次」"
  let rest: number | undefined
  text = text
    .replace(restCue, (_, duration: string) => {
      const seconds = restSeconds("休息" + duration)
      if (!seconds || rest !== undefined) blocked = "请填写一个休息时间，范围是 5 至 900 秒"
      rest = seconds
      return " "
    })
    .trim()
  if (rest && /(?:到|至|或|或者|[-–~])\s*\d+\s*(?:分|秒)/.test(numbers(text)))
    blocked = "请填写一个明确的休息时间"
  text = text.replace(effortNote, "").replace(/[\s,。!、]+$/, "")
  if (
    /(?:[0-9零一二两三四五六七八九十百]|公斤|千克|kg|斤|磅|lbs?|组)\s*[×✕✖*x](?!\s*[0-9零一二两三四五六七八九十百])/i.test(
      text,
    )
  )
    blocked ||= "请补全乘号后的数字"
  if (/余力|还能(?:再)?(?:做|推|来|拉|举)|(?:休息|歇|间歇)\s*[0-9一二两三四五六七八九十百半]/.test(text))
    blocked ||= "请将实际次数与休息时间分开填写"
  const days = [/前天/, /昨天|昨日|yesterday/i, /今天|今日|today/i]
  if (days.filter((day) => day.test(text)).length > 1) blocked ||= "不同日期的训练请分开记录"
  const quantities = numbers(text)
  if (/\d\s*(?:公斤|kg|磅|lbs?|斤|组|次|下|个|秒|分钟)?\s*(?:[-~–—～至到]|或(?:者)?)\s*\d/i.test(quantities))
    blocked ||= "请把范围改成实际完成的数值"
  if (/[-−]\s*\d/.test(quantities)) blocked ||= "请填写实际使用的重量和次数，不要带负号"
  if (/(?:^|[^\d])\.\d|\d\.(?!\d)/.test(quantities)) blocked ||= "请补全小数点前后的数字"
  if (/\d+\.\d+\s*(?:组|个|下|次|遍|发|reps?|sets?|秒)|[×✕✖*x]\s*\d+\.\d+(?!\d|\s*分)/i.test(quantities))
    blocked ||= "组数和次数请填整数"
  return { text, blocked, rest }
}
function normalizeSetNumbers(s: string) {
  return (
    numbers(s)
      .toLowerCase()
      .replace(/[\r\n]+/g, ",")
      .replace(
        /(\d+)\s*分钟?\s*(半|(\d+)\s*秒钟?)/g,
        (_, mins, tail, secs) => Number(mins) * 60 + (tail === "半" ? 30 : Number(secs)) + "秒",
      )
      .replace(/(\d+\.\d+)\s*分钟?/g, (_, mins) => Math.round(Number(mins) * 60) + "秒")
      .replace(
        /1组\s*(?:做了?|是|有)?\s*(\d+\s*(?:个|下|次))\s*[,，]?\s*(?:共|总共|做了?|共做了?|总共做了?)?\s*(?=\d+\s*组)/g,
        "$1 ",
      )
      .replace(
        /(\d+)\s*(?:个|次|下)(?:为|算)?\s*1组(?:\s*[,，]?\s*(?:共|总共|做了?|做)?\s*)?(?=\d+组)/g,
        "$1次 ",
      )
      .replace(
        /(\d+)\s*(?:组|sets?)\s*(?:每组|一组|每组做|of|乘以|乘|×|✕|\*|✖|by|x)?\s*(\d+)(?![\d.]|[ \t]*(?:公斤|千克|kg|斤|磅|lb|秒|分|个|次|下|rep|组|second|min))/gi,
        "$1组 $2次 ",
      )
      // Only a thousands separator in a labelled load can be elided. The
      // comma in "60×8,100×5" separates two complete sets.
      .replace(/^\s*([12]),(?=\d{3}\s*(?:kg|公斤|斤|磅|lbs?))/g, "$1")
      .replace(/(次|个|下)\s*(?:乘以|乘|×|✕|\*|✖|by|x)\s*(\d+)(?=\s*(?:[,、;。!]|$))/g, "$1 $2组")
      .replace(/(?<=\d)\s*(乘以|乘|×|✕|\*|✖|叉|by|x)\s*(?=\d)/gi, "x")
      .replace(/(公斤|kg|磅|lbs?|斤)\s*(?:乘以|乘|×|✕|\*|✖|by|x)\s*(?=\d)/g, "$1x")
      .replace(
        /(x\d+(?:次|个|下)?)(?:\s*[+和/]\s*|\s+)(?=\d+(?:\.\d+)?\s*(?:公斤|kg|斤|磅|lbs?)?x\d)/g,
        "$1,",
      )
      .replace(/(?<=\d)x(?=\d+\s*组)/g, " ")
      .replace(/(公斤|千克|kg|磅|lbs?|斤|组|次|个|下)\s*(乘以|乘|×|✕|\*|✖|by|x)\s*(?=\d)/gi, "$1 ")
      .replace(/(做|来|完成|练|推|拉)了?/g, " ")
      .replace(/^\s*(?:我|请|补记|补录|记录了?|的)\s*(?=\d|热身|暖身|正式组|工作组|自重|徒手|负重)/, "")
      .replace(/(每组|1组)\s*(?:是|为)?\s*(?=\d+(?:个|次|下|秒|遍))/, (m) => (m.includes("每") ? " " : m))
      .replace(/(?:第|最后|最后第|下|接下来)\s*\d+\s*组/g, "，")
      .replace(/(\d+)\s*(?:公金|公斤重|k g|公斤的)/g, "$1kg")
      .replace(/(\d+)\s*(?:一组|1组)\s*(?:共|总共|一共|1共)?\s*(\d+)\s*组/g, "$2组 $1次")
      .trim()
      .replace(/(?:[,、;。!+\s和]|然后|接着|之后|还有|换成|接下来|and then)+$/i, "")
  )
}
type Segment = { set: SetInput; reason: string } | { error: string }

// Explicit units take precedence. Two unlabeled values mean weight × reps
// for loaded exercises, but sets × reps for bodyweight exercises.
const compactSet =
  /^(\d+(?:\.\d+)?)\s*(公斤|kg|斤|磅|lbs?)?(x|\s+)(\d+)(?:(x|\s+)(\d+))?\s*(次|个|下|秒|分钟)?$/i
function expandCompact(text: string, name: string) {
  const expression = text.trim().replace(/^[,、;:\s]+|[,、;。\s]+$/g, "")
  const mode = expression.match(/^(自重|徒手|负重)\s*/)?.[0]
  // "12.5×8 3组" labels the last number as sets even at light loads.
  const labelled = expression.match(/^(\d+(?:\.\d+)?)x(\d+)(?:\s*(?:次|个|下)\s*|\s+)(\d+)\s*组$/)
  if (labelled && !guideFor(name)?.body)
    return { text: labelled[1] + "kg" + labelled[3] + "组" + labelled[2] + "次", reason: "" }
  const match = compactSet.exec(expression.slice(mode?.length ?? 0))
  if (!match) return { text, reason: "" }
  const [, first, weightUnit, separator, second, between, third, unit] = match
  const countUnit = unit || (name === "平板支撑" ? "秒" : "次")
  if (!third && !weightUnit && !mode?.startsWith("负重") && (mode || guideFor(name)?.body))
    return { text: "自重" + first + "组" + second + countUnit, reason: "" }
  const ambiguous = third && !separator.trim() && !between.trim() && +second > +third
  return {
    text: first + (weightUnit || "kg") + (third ? second + "组" : "") + (third || second) + countUnit,
    reason: ambiguous ? orderReview : "",
  }
}
function parseSegment(name: string, raw: string, inherited: number | null): Segment {
  let { text, reason } = expandCompact(raw, name)
  if (
    /(?:不要|别记|删除|取消|没做|取消|大约|或者|可能|目标|计划|预计|明天|[?？]|(?:\d)\s*[-~到至]\s*\d)/.test(
      text,
    )
  )
    reason = "输入包含范围或不确定的表述，请核对数字"
  const loads = [...text.matchAll(loadPattern)]
  let kg: number | null = loads.length ? kilograms(+loads[0][1], loads[0][2]) : null
  if (loads.length > 1) return { error: "有多个重量，请用逗号分开每组" }
  if (/(?:两边|2边|每边|单边|每侧|单侧|加片|每只|单手|每手|每一侧)/.test(text))
    reason = "请确认记录的是单侧还是总重量"
  text = text.replace(loadPattern, " ").replace(/(^|\s|[^\d])1共/g, "$1共")
  const x = text.match(/(\d+(?:\.\d+)?)x(\d+)(?:x(\d+))?\s*(个|下|次|秒|分钟|rep[s]?)?/)
  let unit: SetInput["unit"] = "次",
    sets = 1,
    reps: number | null = null
  if (x) {
    if (x[3]) {
      if (kg !== null) return { error: "请确认重量和组数" }
      kg = Number(x[1])
      sets = Number(x[2])
      reps = Number(x[3])
    } else {
      sets = Number(x[1])
      reps = Number(x[2])
      if (kg !== null && sets > 20 && (separator.test(raw) || raw.indexOf(x[0]) < loads[0].index!))
        return { error: "请把每组重量和次数写在一起，例如「60×8，65×7」" }
      if (kg === null && !guideFor(name)?.body && !/自重|徒手|\d/.test(text.replace(x[0], ""))) {
        kg = sets
        sets = 1
        reason ||= "已按重量 × 次数填写，请确认"
      }
    }
    unit = unitOf(x[4] || "")
    text = text.replace(x[0], " ")
  }
  const setMarks = [...text.matchAll(setPattern)]
  if (setMarks.length) {
    if (x || setMarks.length > 1) return { error: "输入了多处组数，请核对" }
    sets = +setMarks[0][1]
  }
  text = text.replace(setPattern, " ")
  const counts = [...text.matchAll(countPattern)]
  if (counts.length) {
    if (reps !== null || counts.length > 1) return { error: "有多个次数，请用逗号分开每组" }
    reps = +counts[0][1]
    unit = unitOf(counts[0][2])
  }
  text = text.replace(countPattern, " ")
  const loose = [...text.matchAll(/\d+(?:\.\d+)?/g)].map((m) => Number(m[0]))
  const body = guideFor(name)?.body || /自重|徒手/.test(text)
  if (kg === null && loose.length && !body) kg = loose.shift()!
  if (kg === null && inherited !== null) kg = inherited
  if (kg === null && body) kg = 0
  if (reps === null && loose.length) {
    // Incidental notes must not reverse the weight, sets, reps convention.
    if (loose.length > 1 && setMarks.length === 0) {
      if (separator.test(text)) return { error: "请写清每组次数，例如「60kg 8次，7次」" }
      sets = loose.shift()!
      reason ||= orderReview
    }
    reps = loose.shift()!
  }
  if (loose.length) return { error: "还有未识别的数字，请用逗号分开每组" }
  if (kg === null && reps === null) reason = "还需要重量或每组次数"
  if (kg === null && !body && reps !== null) reason = "未填写重量，请确认或补上重量"
  if (
    sets > 100 ||
    sets < 1 ||
    !Number.isInteger(sets) ||
    (kg !== null && kg > 2000) ||
    (reps !== null && (!Number.isInteger(reps) || reps > 86400 || reps < 1))
  )
    return { error: "请检查重量，组数和次数应为正整数" }
  if ((kg !== null && kg > 500) || sets > 20 || (reps !== null && reps > 150 && unit === "次"))
    reason = "数字较大，请确认一下"
  if (kg === 0 && reps === null) reason = "请补上每组次数或时长"
  if (unit === "次" && name === "平板支撑" && !counts.length) unit = "秒"
  return { set: { name, kg, sets, reps, unit }, reason }
}
const phaseMarker = /(?:热身组?|暖身组?|正式组|工作组)\s*$/
const phaseLabel = /热身组?|暖身组?|正式组|工作组/g
const movementModifier =
  /^(?:史密斯|器械|上斜|下斜|宽握|窄握|宽距|窄距|单臂|哑铃|杠铃|跪姿|坐姿|站姿|辅助|弹力带|反手|正手|暂停|固定器械|绳索|地板)$/

// A list with one load and different counts, e.g. "60kg 8/8/7".
// A lone slash such as 8/10 could also mean a target.
function repSequence(text: string, name: string) {
  const list = text.match(
    /^((?:(?:热身组?|暖身组?|正式组|工作组)\s*)?\d+(?:\.\d+)?\s*(?:公斤|kg|斤|磅|lbs?|x))\s*[,、]?\s*(?:(?:总?共)?\s*(\d+)\s*组\s*[,、]?\s*(?:分别[是为]?)?)?(.+)$/,
  )
  if (!list) return
  const counts = list[3].split(/[/,、]/).map((s) => s.trim())
  if (counts.length < 2 || !counts.every((s) => /^\d+\s*(?:次|下|个)?$/.test(s))) return
  if (list[1].endsWith("x") && guideFor(name)?.body)
    return { error: "自重动作请分别写出每组次数，例如「8次，8次，7次」" }
  if (list[2] && +list[2] !== counts.length) return { error: "组数和列出的次数不一致，请核对" }
  if (counts.length === 2 && !list[2] && (text.includes("/") || !/[次下个]$/.test(counts[1])))
    return { error: "请写清每组次数，例如「60kg 8次，7次」" }
  const reps = counts.map((s) => s.replace(/\s*[次下个]$/, "") + "次")
  reps[0] = list[1] + reps[0]
  return { rows: reps }
}

// Context can supply the name, but never missing numbers or a second action.
function continuesExercise(content: string, name: string) {
  if (compactSet.test(content) || repSequence(content, name)) return true
  const rows = content.split(separator)
  return rows.length > 1 && rows.every((s) => compactSet.test(s.trim()))
}

function splitLoads(text: string): string[] | undefined {
  const fragments = text
    .split(separator)
    .map((s) => s.trim())
    .filter(Boolean)
  if (fragments.length > 1) {
    const rows: string[] = []
    let prefix = ""
    for (const fragment of fragments) {
      const work = fragment.replace(phaseLabel, "").trim()
      prefix = (prefix + " " + fragment).trim()
      if (compactSet.test(work) || work.match(countPattern) || /\d+x\d+/.test(work)) {
        rows.push(prefix)
        prefix = ""
      }
    }
    // Explicitly delimited sets take priority over splitting at kg marks.
    // A load may be labelled on only one side of the delimiter.
    if (rows.length > 1) {
      if (/^\d+(?:\.\d+)?$/.test(prefix)) return
      if (prefix) rows[rows.length - 1] += " " + prefix
      return rows
    }
  }
  // A phase label immediately preceding a new load belongs to that load.
  const starts = [...text.matchAll(loadPattern)].map((m) => {
    const phase = phaseMarker.exec(text.slice(0, m.index))
    return phase?.index ?? m.index
  })
  if (starts.length > 1) return starts.map((start, i) => text.slice(i === 0 ? 0 : start, starts[i + 1]))
  return [text]
}
function cleanPrefix(s: string) {
  return s
    .replace(
      /(?:帮我|请|刚刚|刚才|我|刚|完成了?|记录了?|记下|记一下|做了?|今天|练了?|训练|来个?|最大重量|重量是?|又|再|加了?|负重|自重|徒手|的|了|一下|一共|这次)/g,
      "",
    )
    .replace(/^[\s:，。、,]+|[\s:，。、,]+$/g, "")
    .trim()
}
export function parseWorkout(
  raw: string | ReturnType<typeof prepareWorkoutText>,
  chosen = dayKey(),
  last?: SetInput,
  now = dayKey(),
  personal: string[] = [],
): WorkoutTextResult {
  const inputText = typeof raw === "string" ? prepareWorkoutText(raw) : raw
  if (inputText.blocked) return { date: chosen, items: [], review: inputText.blocked }
  if (relativeLoad.test(numbers(inputText.text)))
    return { date: chosen, items: [], review: "请确认调整后的总重量" }
  const input = inputText.text.replace(/臥推/g, "卧推").replace(/啞鈴/g, "哑铃").replace(/槓鈴/g, "杠铃")
  const date = /前天/.test(input)
    ? shift(now, -2)
    : /昨天|昨日|yesterday/i.test(input)
      ? shift(now, -1)
      : /今天|今日|today/i.test(input)
        ? now
        : chosen
  const stripped = input.replace(
    /前天|昨天|昨日|今天|今日|yesterday|today|刚才|刚刚|一共|记一下|记录一下|帮我记一下|帮我记录一下|记一笔|这是一次/gi,
    " ",
  )
  if (!stripped.trim()) return { date, items: [], review: "输入动作和重量，例如「高位下拉 52.5×10」" }
  const repeat = numbers(stripped.trim()).match(
    /^(?:再来|再做了?|又做了?|继续|再加|加|再记|同样的?)\s*(\d+)\s*组[。!！. ]*$/,
  )
  if (last && repeat && +repeat[1] > 0 && +repeat[1] <= 10 && chosen === date) {
    return {
      date,
      items: [
        {
          name: last.name,
          sets: Number(repeat[1]),
          kg: last.kg,
          reps: last.reps,
          unit: last.unit,
          planItem: last.planItem,
        },
      ],
      review: "",
    }
  }
  let review =
    /(?:不要|别记|删除|取消|没(?:有)?(?:做|练|推|完成|过|拉|举|成功|起来|蹲)|未(?:完成|成功)|失败|不算|不对|不是|说错|改成|不记|目标|计划|明天|打算|上周|上星期|(?:星期|礼拜|周)[一二三四五六日天]|\d+月\d+日|[?？]|(?:跑步|慢跑).*(?:公里|km)|\d+\s*[-至~到]\s*\d+)/i.test(
      input,
    )
      ? "请先核对动作、日期和重量"
      : ""
  const matches = [...stripped.matchAll(exerciseNames(personal))]
  const parts: { name: string; content: string }[] = []
  const continuation =
    !matches.length && last && chosen === date && continuesExercise(normalizeSetNumbers(stripped), last.name)
  if (matches.length) {
    let nextPrefix = ""
    matches.forEach((match, i) => {
      let prefix = i === 0 ? stripped.slice(0, match.index) : nextPrefix
      let suffix = stripped.slice(match.index! + match[0].length, matches[i + 1]?.index)
      const phase = matches[i + 1] && phaseMarker.exec(suffix)
      nextPrefix = phase?.[0] || ""
      if (phase) suffix = suffix.slice(0, phase.index)
      else if (matches[i + 1]) {
        const tail = suffix.split(separator).at(-1)!.trim()
        if (tail && movementModifier.test(tail.replace(phaseLabel, "").trim())) {
          nextPrefix = tail
          suffix = suffix.slice(0, suffix.lastIndexOf(tail))
        }
      }
      const extra = cleanPrefix(prefix.replace(phaseLabel, "").replace(/补记|补录/g, ""))
      let name = exerciseLabel(match[0])
      if (movementModifier.test(extra)) {
        name = exerciseLabel(extra + match[0])
        // Once consumed by the movement name, a modifier isn't a set note.
        prefix = prefix.replace(extra, "")
      }
      parts.push({ name, content: prefix + " " + suffix })
    })
  } else if (continuation && last) {
    parts.push({ name: last.name, content: stripped })
  } else {
    const prefix = stripped.match(
      /^([^\d〇零一幺二两三四五六七八九十百千万.，,:]+?)(?=[\d〇零一幺二两三四五六七八九十百千万])/,
    )
    const candidate = cleanPrefix(prefix?.[1] || "")
    if (
      candidate &&
      candidate.length <= 40 &&
      !/^(动作|公斤|重量|千克|磅|共|KG|kg|组|最大)$/.test(candidate)
    ) {
      parts.push({ name: candidate, content: stripped.slice(prefix![1].length) })
      review = "这是新动作，请确认名称"
    } else if (last && /^(?:再|又|加|换|减|第|继续|还是|同样)/.test(stripped.trim())) {
      parts.push({ name: last.name, content: stripped })
      review = "沿用上一个动作，请确认"
    } else return { date, items: [], review: "请补充动作名称，或改用手动填写" }
  }
  const items: SetInput[] = []
  for (const part of parts) {
    let inherited: number | null = null
    const content = normalizeSetNumbers(part.content)
    const group: SetInput[] = []
    let warmup = false
    const sequence = repSequence(content, part.name)
    if (sequence?.error) return { date, items: [], review: sequence.error }
    if (!sequence && content.includes("/"))
      return { date, items: [], review: "请写清每组次数，例如「60kg 8次，7次」" }
    const segments = sequence?.rows ?? splitLoads(content)
    if (!segments) return { date, items: [], review: "请补上最后一个数字的单位" }
    for (const line of segments) {
      if (/热身|暖身/.test(line)) {
        warmup = true
        if (/工作组|正式组/.test(line)) review ||= "请将热身组和正式组分开填写"
      } else if (/工作组|正式组/.test(line)) {
        if (warmup) inherited = null
        warmup = false
      }
      const result = parseSegment(part.name, line.replace(phaseLabel, ""), inherited)
      if ("error" in result) return { date, items: [], review: result.error }
      if (warmup) result.set.warmup = true
      if (continuation && last?.planItem) result.set.planItem = last.planItem
      inherited = result.set.kg
      group.push(result.set)
      review = review || result.reason
    }
    if (group.length > 1 && !sequence) {
      const rawNumbers = numbers(part.content)
      const first = group[0]
      const firstLoad = content.search(loadPattern)
      const totalBeforeLoad = firstLoad >= 0 && /\d+\s*组/.test(content.slice(0, firstLoad))
      if (/最后\s*1\s*组/.test(rawNumbers) && group.length === 2 && first.sets > 1 && group[1].sets === 1) {
        first.sets--
      } else if (
        totalBeforeLoad &&
        /分别/.test(rawNumbers) &&
        first.sets === group.length &&
        group.slice(1).every((w) => w.sets === 1)
      ) {
        first.sets = 1
        if (/每组/.test(rawNumbers)) for (const w of group) w.reps ??= first.reps
      } else if (
        (totalBeforeLoad && first.sets > 1) ||
        /分别|共\s*\d+\s*组|最后\s*\d+\s*组/.test(rawNumbers)
      ) {
        review = review || "这里可能包含总组数，请核对每个重量的组数"
      }
    }
    items.push(...group)
  }
  if (items.length > 1 && items.some((w) => w.kg === null && w.reps === null))
    return { date, items: [], review: "请为每个动作填写重量或次数" }
  if (!items.length) review ||= "请填写实际完成的重量或次数"
  if (items.length > 20) review = "这段内容较长，建议拆开记录"
  return { date, items, review }
}
