import { assistedLift, canonical, exerciseKey, exerciseNames, guideFor } from "./exercises"
import { kilograms, numbers } from "./numerals"
import { dayKey, pretty, shift } from "./date"
import { makeWorkout, type SetInput, type Workout } from "./model"

export type SpeechResult = { date: string; items: SetInput[]; review: string }
const loadPattern = /(\d+(?:\.\d+)?)\s*(公斤|千克|kg[s]?|kilograms?|kilos?|磅|lbs?|pounds?|斤)/gi
const countPattern = /(\d+)\s*(个|下|次|遍|发|rep(?:etition)?s?|秒钟?|分钟?|seconds?|mins?|minutes?)/gi
const setPattern = /(\d+)\s*(?:组|組|sets?)/gi
const separator = /(?:[、,，;；。!]|然后|接着|之后|再做|还有|加上|换成|接下来|and then)/i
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
export function groupSets(workouts: Workout[]) {
  const groups = new Map<string, { name: string; sets: number; max: number | null; entries: Workout[] }>()
  for (const w of workouts) {
    const name = canonical(w.name)
    const key = exerciseKey(name)
    const g = groups.get(key) || { name, sets: 0, max: null, entries: [] as Workout[] }
    g.sets += w.sets
    if (!w.warmup && w.unit === "次" && w.kg !== null) {
      const assisted = assistedLift(name)
      if (g.max === null || g.max === 0) g.max = w.kg
      else if (w.kg > 0) g.max = assisted ? Math.min(g.max, w.kg) : Math.max(g.max, w.kg)
    }
    g.entries.push(w)
    groups.set(key, g)
  }
  return [...groups.values()]
}

// IndexedDB orders equal timestamps by UUID. Break ties so "再来一组"
// refers to the final set spoken, including when several were logged together.
export function workoutsFromSpeech(parsed: SpeechResult, now = Date.now()) {
  return parsed.items.map((item, index) => ({
    ...makeWorkout(item, parsed.date),
    created: now - (parsed.items.length - 1 - index),
  }))
}

function spokenNumbers(s: string) {
  return numbers(s)
    .toLowerCase()
    .replace(/(?:组间|休息|间歇|rest)\s*(?:休息)?\s*\d+\s*分(?:钟)?\s*(?:半(?:钟)?|\d+\s*秒钟?)/gi, " ")
    .replace(
      /(?:组间|休息|间歇|rest)\s*(?:休息)?\s*\d+(?:\.\d+)?\s*(?:秒钟?|分钟?|seconds?|mins?|minutes?)/gi,
      " ",
    )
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
    .replace(/(?<=\d)[,，](?=\d{3}(?:\D|$))/g, "")
    .replace(/(?<=\d)\s*(乘以|乘|×|✕|\*|✖|叉|by|x)\s*(?=\d)/gi, "x")
    .replace(/(公斤|千克|kg|磅|lb|斤|组|次|个|下)\s*(乘以|乘|×|✕|\*|✖|by|x)\s*(?=\d)/gi, "$1 ")
    .replace(/(做|来|完成|练|推|拉)了?/g, " ")
    .replace(/(每组|1组)\s*(?:是|为)?\s*(?=\d+(?:个|次|下|秒|遍))/, (m) => (m.includes("每") ? " " : m))
    .replace(/(?:第|最后|最后第|下|接下来)\s*\d+\s*组/g, "，")
    .replace(/(\d+)\s*(?:公金|公斤重|k g|公斤的)/g, "$1kg")
    .replace(/(\d+)\s*(?:一组|1组)\s*(?:共|总共|一共|1共)?\s*(\d+)\s*组/g, "$2组 $1次")
    .trim()
}
type Segment = { set: SetInput; reason: string }
function parseSegment(name: string, raw: string, inherited: number | null): Segment {
  let text = raw
  let reason = ""
  if (
    /(?:不要|别记|删除|取消|没做|取消|大约|或者|可能|目标|计划|预计|明天|[?？]|(?:\d)\s*[-~到至]\s*\d)/.test(
      text,
    )
  )
    reason = "听到了范围或不确定的说法，请核对数字"
  const loads = [...text.matchAll(loadPattern)]
  let kg: number | null = loads.length ? kilograms(+loads[0][1], loads[0][2]) : null
  if (loads.length > 1) reason = "有多个重量，请确认每组"
  if (/(?:两边|2边|每边|单边|每侧|单侧|加片|每只|单手|每手|每一侧)/.test(text))
    reason = "请确认记录的是单侧还是总重量"
  text = text.replace(loadPattern, " ").replace(/(^|\s|[^\d])1共/g, "$1共")
  const x = text.match(/(\d+(?:\.\d+)?)x(\d+)(?:x(\d+))?\s*(个|下|次|秒|分钟|rep[s]?)?/)
  let unit: SetInput["unit"] = "次",
    sets = 1,
    reps: number | null = null
  if (x) {
    if (x[3]) {
      if (kg !== null) reason = "请确认重量和组数"
      else kg = Number(x[1])
      sets = Number(x[2])
      reps = Number(x[3])
    } else {
      sets = Number(x[1])
      reps = Number(x[2])
      if (kg === null && (sets > 20 || !Number.isInteger(sets)) && !guideFor(name)?.body) {
        kg = sets
        sets = 1
        reason = "已按重量 × 次数填写，请确认"
      }
    }
    unit = unitOf(x[4] || "")
    text = text.replace(x[0], " ")
  }
  const setMarks = [...text.matchAll(setPattern)]
  if (setMarks.length) {
    if (x || setMarks.length > 1) reason = "听到多处组数，请核对"
    sets = +setMarks[0][1]
  }
  text = text.replace(setPattern, " ")
  const counts = [...text.matchAll(countPattern)]
  if (counts.length) {
    if (reps !== null || counts.length > 1) reason = "有多个次数，请核对"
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
    reps = loose.shift()!
    if (loose.length && setMarks.length === 0) {
      sets = loose.shift()!
      reason = "没有听清组数与次数的顺序，请核对"
    }
  }
  if (loose.length) reason = "还有未识别的数字，请核对"
  if (kg === null && reps === null) reason = "还需要重量或每组次数"
  if (kg === null && !body && reps !== null) reason = "未听到重量，请确认或补上重量"
  if (
    sets > 100 ||
    sets < 1 ||
    !Number.isInteger(sets) ||
    (kg !== null && kg > 2000) ||
    (reps !== null && (!Number.isInteger(reps) || reps > 86400 || reps < 1))
  )
    reason = "数字超出可记录范围，请检查"
  else if ((kg !== null && kg > 500) || sets > 20 || (reps !== null && reps > 150 && unit === "次"))
    reason = "数字较大，请确认一下"
  if (kg === 0 && reps === null) reason = "请补上每组次数或时长"
  if (unit === "次" && name === "平板支撑" && !counts.length) unit = "秒"
  return { set: { name, kg, sets, reps, unit }, reason }
}
function splitLoads(text: string) {
  const starts = [...text.matchAll(loadPattern)].map((m) => m.index!)
  if (starts.length > 1) return starts.map((start, i) => text.slice(i === 0 ? 0 : start, starts[i + 1]))
  const fragments = text
    .split(separator)
    .map((s) => s.trim())
    .filter(Boolean)
  if (
    fragments.length > 1 &&
    fragments.filter((f) => f.match(countPattern) || f.match(/\d+x\d+/)).length > 1
  ) {
    const rows: string[] = []
    let prefix = ""
    for (const fragment of fragments) {
      prefix += " " + fragment
      if (fragment.match(countPattern) || fragment.match(/\d+x\d+/)) {
        rows.push(prefix)
        prefix = ""
      }
    }
    if (rows.length && prefix) rows[rows.length - 1] += prefix
    return rows
  }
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
  raw: string,
  chosen = dayKey(),
  last?: SetInput,
  now = dayKey(),
  personal: string[] = [],
): SpeechResult {
  const input = raw
    .normalize("NFKC")
    .trim()
    .replace(/組/g, "组")
    .replace(/臥推/g, "卧推")
    .replace(/啞鈴/g, "哑铃")
    .replace(/槓鈴/g, "杠铃")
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
  if (!stripped.trim())
    return { date, items: [], review: "说出动作和重量，例如「卧推 80 公斤，3 组，每组 8 次」" }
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
  if (matches.length) {
    matches.forEach((match, i) => {
      const prefix = i === 0 ? stripped.slice(0, match.index) : ""
      const suffix = stripped.slice(match.index! + match[0].length, matches[i + 1]?.index)
      const extra = cleanPrefix(prefix)
      let name = canonical(match[0])
      if (
        extra &&
        /^(?:史密斯|器械|上斜|下斜|宽握|窄握|宽距|窄距|单臂|哑铃|杠铃|跪姿|坐姿|站姿|辅助|弹力带|反手|正手|暂停|负重|固定器械|绳索|地板)$/.test(
          extra,
        )
      )
        name = canonical(extra + match[0])
      parts.push({ name, content: prefix + " " + suffix })
    })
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
    } else return { date, items: [], review: "没听清动作名称，可以改文字或手动填写" }
  }
  const items: SetInput[] = []
  for (const part of parts) {
    let inherited: number | null = null
    const content = spokenNumbers(part.content)
    const lines = splitLoads(content)
    const group: SetInput[] = []
    for (const line of lines) {
      const result = parseSegment(part.name, line, inherited)
      inherited = result.set.kg
      group.push(result.set)
      review = review || result.reason
    }
    if (group.length > 1) {
      const rawNumbers = numbers(part.content)
      const first = group[0]
      const totalBeforeLoad = /\d+\s*组/.test(content.slice(0, content.search(loadPattern)))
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
  if (items.length > 20) review = "这段内容较长，建议拆开记录"
  return { date, items, review }
}
