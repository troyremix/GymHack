import { assistedLift, canonical, guideFor, similar } from "./exercises"
import {
  base,
  type Benchmark,
  type BestRevision,
  type Workout,
  type Exercise,
  type SetInput,
  type PlanDay,
  type Of,
} from "./model"
import { pretty, round } from "./date"
import { numbers } from "./numerals"
import { progress, repCount } from "./plan"

export function restSeconds(note = "") {
  const text = numbers(note).toLowerCase().replace(/\s/g, "")
  const block = text.match(
    /(?:组间(?:休息)?|休息|间歇|rest)[:：为约]*(\d+(?:\.\d+)?)(?:[-~至到–]\d+)?(分钟?|mins?|minutes?|m|秒钟?|seconds?|secs?|s|:)(?:(\d+|半)秒?)?/,
  )
  if (!block) return undefined
  const minutes = /^分|^m|:/.test(block[2])
  const seconds =
    Number(block[1]) * (minutes ? 60 : 1) + (minutes ? (block[3] === "半" ? 30 : Number(block[3] || 0)) : 0)
  return seconds >= 5 && seconds <= 900 ? Math.round(seconds) : undefined
}
export function sessionFor(date: string, day: string, previous?: Of<"session">): Of<"session"> {
  return previous?.date === date && previous.day === day
    ? { ...previous }
    : { ...base(date, "session:" + date), kind: "session", day }
}
export function sessionDay(day: PlanDay | undefined, session?: Of<"session">) {
  if (!day || session?.day !== day.id) return day
  const order = session.later || []
  const exercises = day.exercises.map((ex) => {
    const swap = session.swaps?.find((s) => s.id === ex.id)
    if (!swap) return ex
    const rest = restSeconds(ex.note)
    return { ...ex, original: ex.name, name: swap.name, load: null, note: rest ? "休息 " + rest + " 秒" : "" }
  })
  return { ...day, exercises: exercises.sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id)) }
}
export function nextUp(day: PlanDay | undefined, training: Workout[]) {
  if (!day) return
  const report = progress(day, training)
  const next = day.exercises.find((e) => (report.counts.get(e.id) || 0) < e.sets)
  if (next) return { next, number: 1 + (report.counts.get(next.id) || 0) }
}
// Both entry points preview the same set. A replacement never inherits
// the original exercise's load, and warm-ups do not set the default.
export function plannedSet(item: Exercise, index: number, date: string, rows: Workout[]): SetInput {
  const past = rows.filter((w) => !w.warmup && w.date <= date && similar(w.name, item.name))
  const last = past.sort((a, b) => b.date.localeCompare(a.date) || b.created - a.created)[0]
  const goal = progression(item, date, past)
  const { value, unit } = repCount(item.reps)
  return {
    name: item.name,
    kg: item.load ?? last?.kg ?? (guideFor(item.name)?.body ? 0 : null),
    sets: 1,
    reps: goal?.target[index] ?? value ?? last?.reps ?? null,
    unit,
    planItem: item.id,
  }
}

export function forSet(day: PlanDay | undefined, w: Workout) {
  return (
    day?.exercises.find((e) => e.id === w.planItem) ?? day?.exercises.find((e) => similar(w.name, e.name))
  )
}
// Match movement patterns; a shared muscle group alone is not a substitution.
const alternates = [
  ["卧推", "哑铃卧推", "器械推胸", "俯卧撑", "上斜哑铃卧推", "上斜卧推"],
  ["上斜卧推", "上斜哑铃卧推", "器械推胸", "哑铃卧推", "卧推"],
  ["绳索夹胸", "哑铃飞鸟", "蝴蝶机夹胸"],
  ["深蹲", "高脚杯深蹲", "腿举", "哈克深蹲", "史密斯深蹲", "前蹲", "保加利亚分腿蹲", "箭步蹲"],
  ["硬拉", "罗马尼亚硬拉", "相扑硬拉"],
  ["臀推", "臀桥"],
  ["引体向上", "反手引体向上", "高位下拉"],
  ["杠铃划船", "哑铃划船", "坐姿划船"],
  ["推举", "哑铃推肩"],
  ["面拉", "反向飞鸟"],
  ["弯举", "哑铃弯举", "锤式弯举"],
  ["绳索下压", "臂屈伸", "窄距卧推", "双杠臂屈伸"],
  ["卷腹", "悬垂举腿"],
]
function equipment(name: string) {
  if (/哑铃|高脚杯|锤式|箭步|分腿蹲|反向飞鸟/.test(name)) return "哑铃"
  if (/双杠|举腿|引体/.test(name)) return "单双杠"
  if (guideFor(name)?.body || name === "臀桥") return "自重"
  if (/器械|机|绳索|下拉|坐姿|腿举|史密斯|哈克|面拉/.test(name)) return "器械"
  return "杠铃"
}
export function alternatives(name: string) {
  const key = canonical(name)
  const pattern = alternates.find((a) => a[0] === key) || alternates.find((a) => a.includes(key))
  return (pattern || []).filter((n) => n !== key).map((n) => ({ name: n, equipment: equipment(n) }))
}
export function modifySession(session: Of<"session">, id: string, name?: string) {
  if (name === undefined)
    return { ...session, later: [...(session.later || []).filter((key) => key !== id), id] }
  const swaps = (session.swaps || []).filter((s) => s.id !== id)
  if (name) swaps.push({ id, name })
  return { ...session, swaps }
}

export function volume(rows: Workout[]) {
  return round(
    rows.reduce(
      (n, w) =>
        n +
        (!w.warmup && w.unit === "次" && w.kg && w.reps && !assistedLift(w.name)
          ? w.kg * w.reps * w.sets
          : 0),
      0,
    ),
    2,
  )
}
export function estimatedMax(w: Workout) {
  if (
    w.warmup ||
    w.unit !== "次" ||
    !w.kg ||
    !w.reps ||
    w.reps > 10 ||
    guideFor(w.name)?.body ||
    assistedLift(w.name)
  )
    return 0
  return round(w.kg * (w.reps === 1 ? 1 : 1 + w.reps / 30))
}

export function improves(kg: number, previous: number, assisted: boolean) {
  return kg > 0 && (!previous || (assisted ? kg < previous : kg > previous))
}

export function strength(rows: Workout[]) {
  const work = rows.filter((w) => !w.warmup)
  let kg = 0,
    reps = 0,
    estimate = 0
  for (const w of work) {
    if (w.kg === null || w.unit !== "次") continue
    if (improves(w.kg, kg, assistedLift(w.name))) {
      kg = w.kg
      reps = 0
    }
    if (w.kg === kg && w.reps) reps = Math.max(reps, w.reps)
    estimate = Math.max(estimate, estimatedMax(w))
  }
  return { kg, reps, estimate: round(estimate), volume: volume(work) }
}
// A backfill for an earlier day and an edit to an old set must not undo a
// correction. A new set on the same day can still beat it.
export function afterRevision(row: Workout, revision: BestRevision) {
  return row.date >= revision.adjustedOn && row.created > revision.created
}
function bestSince(rows: Workout[], revision: BestRevision, assisted: boolean, kg = 0) {
  for (const w of rows) {
    if (w.warmup || w.unit !== "次" || !w.kg || !afterRevision(w, revision)) continue
    if (improves(w.kg, kg, assisted)) kg = w.kg
  }
  return kg
}
export function records(rows: Workout[], history: Workout[], baseline?: Benchmark, revision?: BestRevision) {
  const current = strength(rows)
  const past = history.filter((w) => !w.warmup && w.unit === "次")
  const previous = strength(past)
  const atWeight = past.filter((w) => w.kg === current.kg && w.reps !== null)
  const bestReps = atWeight.reduce((n, e) => Math.max(n, e.reps || 0), 0)
  const reasons = []
  const assisted = !!baseline?.assisted || (!!rows[0] && assistedLift(rows[0].name))
  // Only the load record is editable. Keep session stats, rep comparisons
  // and estimated 1RM grounded in all real sets.
  const reference = revision
    ? bestSince(past, revision, assisted, revision.kg)
    : baseline && improves(baseline.kg, previous.kg, assisted)
      ? baseline.kg
      : previous.kg
  const achieved = revision ? bestSince(rows, revision, assisted) : current.kg
  if (reference > 0 && improves(achieved, reference, assisted))
    reasons.push(assisted ? "辅助更少" : "重量新高")
  if (bestReps > 0 && current.reps > bestReps) reasons.push("同重量次数新高")
  if (previous.estimate > 0 && current.estimate > previous.estimate) reasons.push("预估 1RM 新高")
  return { ...current, reasons }
}
export function progression(ex: Exercise, date: string, rows: Workout[]) {
  const rep = ex.reps.match(/^(\d+)(?:[-~–到至](\d+))?次?$/)
  if (!rep || ex.sets > 12) return
  const lower = +rep[1],
    upper = Number(rep[2] || rep[1])
  if (lower < 1 || upper > 50 || upper < lower) return
  const past = rows
    .filter((w) => w.date < date && !w.warmup && similar(w.name, ex.name))
    .sort((a, b) => b.date.localeCompare(a.date) || a.created - b.created)
  if (!past.length) return
  const latest = past.filter((w) => w.date === past[0].date)
  const load = latest[0].kg
  if (
    load === null ||
    (ex.load !== null && ex.load !== load) ||
    latest.some((w) => w.unit !== "次" || w.kg !== load || w.reps === null)
  )
    return
  const reps = latest.flatMap((w) => Array<number>(w.sets).fill(w.reps!))
  if (reps.length !== ex.sets) return
  const target = [...reps]
  const smallest = Math.min(...reps)
  const top = smallest >= upper
  if (!top && smallest >= lower) target[target.lastIndexOf(smallest)]++
  const goal = top
    ? "保持动作质量，先稳住次数"
    : smallest < lower
      ? "先稳住重量和动作，再补次数"
      : "试试 " + target.join(" / ") + " 次"
  const last = (load === 0 ? "自重" : pretty(load, 2) + " kg") + " · " + reps.join(" / ")
  return { load, last, reps, target, goal, top }
}
