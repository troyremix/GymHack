import { exerciseNames, similar } from "./exercises"
import { kilograms, numbers } from "./numerals"
import {
  parseWorkout,
  workoutsFromText,
  prepareWorkoutText,
  relativeLoad,
  type WorkoutTextResult,
} from "./workout-text"
import { makeWorkout, type Workout, type SetInput } from "./model"
import { round } from "./date"

export type TrainingInput = WorkoutTextResult & {
  edit?: Workout
  rest?: number
  restOnly?: boolean
  context?: string
  undo?: { target?: SetInput }
}
function expandPair(value: string) {
  return value.replace(
    /^(\d+(?:\.\d+)?)(公斤|kg|斤|磅|lbs?)?[x×*](\d+)(?:次|个|下)?$/i,
    (_, load, unit, reps) => load + (unit || "kg") + reps + "次",
  )
}
// The UI still has to match the last reversible write and ask for confirmation.
// A partial, ambiguous or negated undo request must never become a new set.
function undoCommand(value: string, date: string, today: string, personal: string[]): TrainingInput {
  const result: TrainingInput = { date, items: [], review: "请核对要撤销的上一条训练记录" }
  if (/^(?:上一组|上组|刚才那组|刚刚那组|最后一组|上一条)?$/.test(value)) return { ...result, undo: {} }
  const parsed = parseWorkout(value, date, undefined, today, personal)
  const target = parsed.items[0]
  const quantities = expandPair(numbers(value.replace(exerciseNames(personal), "")))
  if (
    /^(?:\d+(?:\.\d+)?(?:公斤|kg|斤|磅|lbs?))?(?:\d+组)?\d+(?:次|个|下|秒|分钟)$/i.test(quantities) &&
    !parsed.review &&
    parsed.date === date &&
    parsed.items.length === 1 &&
    target.kg !== null &&
    target.reps
  )
    return { ...result, undo: { target } }
  return { ...result, review: "没有撤销记录。请输入「撤销上一组」或完整的动作、重量和次数" }
}
export function interpret(
  raw: string,
  date: string,
  rows: Workout[],
  today: string,
  now = Date.now(),
  personal: string[] = [],
): TrainingInput {
  const sameDay = rows.filter((w) => w.date === date).sort((a, b) => b.created - a.created)
  const last = sameDay[0]
  const blocked = (review: string): TrainingInput => ({ date, items: [], review })
  const undo = raw
    .normalize("NFKC")
    .replace(/[\s,。!、]+/g, "")
    .match(/^(?:请|帮我)?(?:撤销|撤回)(.*)$/)
  if (undo) return undoCommand(undo[1], date, today, personal)
  const inputText = prepareWorkoutText(raw)
  if (inputText.blocked) return blocked(inputText.blocked)
  const text = inputText.text.replace(/(\d)\s+(?=\d)/g, "$1×").replace(/[\s,。!、]+/g, "")
  const { rest } = inputText
  if (!text && rest) return { date, items: [], review: "", restOnly: true, rest }
  const change =
    /上一组|上组|前一组|刚才那组|刚刚那组|那一组|改(?:为|成|一下|下)|更正|[说写填记输]错|纠正|不对|^(?:刚才|刚刚)(?:其实|实际|是|只|做了|那组|这组|[0-9一二三四五六七八九十两])/.test(
      text,
    )
  const normalized = numbers(text)
  const repeat = normalized.match(/^(?:再来|再做了?|又做了?|继续|再加|加|再记|同样的?)(\d+)组$/)
  const follow =
    repeat ||
    /^(?:这组|这1组|下1组|下组|又做了?|再做了?|继续|第\d+组|再来1组|同样重量|还是|再记1组|正式组|工作组|\d+(?:个|次|下)$)/.test(
      normalized,
    )
  const names = [...text.matchAll(exerciseNames(personal))]
  const stale = !last || now - last.created > 60 * 60 * 1000 || date !== today
  const review = stale ? "请确认是这天的上一组" : last?.warmup ? "上一组是热身，请核对" : ""
  if (change && (!/^(?:刚才|刚刚)/.test(text) || !names.length || /那组|改成|改为|其实|更正/.test(text))) {
    if (!last) return blocked("这天没有可以修改的上一组")
    if (names.length > 1 || names.some((n) => !similar(n[0], last.name)))
      return blocked("上一组是" + last.name + "，请核对动作。可在训练记录中选择要修改的组")
    const detail = numbers(
      text
        .replace(exerciseNames(personal), "")
        .replace(
          /上一组|上组|前一组|刚才|刚刚|那一组|这一组|这组|那组|其实|实际|只|改成|改为|改一下|改下|更正|纠正|[说写填记输]错了?|不对|应该|做了?|是|的|次数|重量|为|我|了/g,
          "",
        ),
    )
    const correction = expandPair(detail).match(
      /^(?:(\d+(?:\.\d+)?)(公斤|kg|千克|斤|磅|lbs?))?(?:(\d+)(次|个|下|秒|分钟))?$/i,
    )
    if (!correction || (!correction[1] && !correction[3]))
      return blocked("请填写要改的数值和单位，例如「上一组改成七次」")
    const kg = correction[1] ? kilograms(+correction[1], correction[2]) : last.kg
    const reps = correction[3] ? +correction[3] : last.reps
    const unit = correction[4]
      ? /秒|分/.test(correction[4])
        ? (correction[4] as SetInput["unit"])
        : "次"
      : last.unit
    const caution = unit !== last.unit || (kg || 0) > 500 || (!!reps && reps > 150 && unit === "次")
    return {
      date,
      items: [
        {
          name: last.name,
          kg,
          reps,
          sets: 1,
          unit,
          planItem: last.planItem,
          warmup: last.warmup,
        },
      ],
      edit: last,
      review:
        review || (caution ? "请核对单位或数字" : last.sets > 1 ? "只修改最后一组，其余组保持原样" : ""),
    }
  }
  const relative = normalized.match(relativeLoad)
  if (relative) {
    const uncertain = blocked("请填写这组的总重量和次数")
    if (
      !last ||
      stale ||
      last.warmup ||
      !last.kg ||
      last.unit !== "次" ||
      /哑铃|单侧|单手|单边|单只|每侧|每只|每手|每边|两边|加片/.test(last.name + text)
    )
      return uncertain
    if (names.length > 1 || (names.length && !similar(names[0][0], last.name))) return uncertain
    const detail = numbers(text.replace(exerciseNames(personal), ""))
      .replace(relativeLoad, "")
      .match(/^(?:这组|这1组|下1组|下组|重量|再)?(?:做了?|来)?(\d+)(?:次|个|下)$/)
    if (!detail) return uncertain
    const amount = kilograms(+relative[2], relative[3])
    const sign = relative[1] === "加" ? 1 : -1
    const kg = round(last.kg + sign * amount, 2)
    if (!amount || kg <= 0 || kg > 2000) return uncertain
    return {
      date,
      rest,
      context: last.id,
      items: [
        {
          name: last.name,
          kg,
          sets: 1,
          reps: +detail[1],
          unit: "次",
          planItem: last.planItem,
        },
      ],
      review:
        "上组 " +
        last.kg +
        " kg " +
        (sign === 1 ? "加" : "减") +
        " " +
        amount +
        " kg，合计 " +
        kg +
        " kg，请核对",
    }
  }
  if (follow && !names.length) {
    if (!last) return blocked("请先填写动作和重量，再追加下一组")
    const sets = repeat ? Number(repeat[1]) : 1
    if (sets < 1 || sets > 10) return blocked("请确认要重复的组数，最多一次记录 10 组")
    const detail = repeat
      ? ""
      : normalized
          .replace(
            /^(?:这组|这1组|下1组|下组|又做了?|再做了?|继续|再来1组|同样重量|还是|再记1组|正式组|工作组)/,
            "",
          )
          .replace(/(?:是|只做了?|做了?|同样重量|还是|1样的?|也)/g, "")
    const next = expandPair(detail).match(
      /^(?:第(\d+)组)?(?:(\d+(?:\.\d+)?)(公斤|kg|千克|斤|磅|lbs?))?(?:(\d+)(次|个|下|秒|分钟))?$/i,
    )
    if (next && (next[4] || repeat || /再来1组|再记1组|下1组|这组(?:也)?1样/.test(normalized))) {
      const count = sameDay
        .filter((w) => !w.warmup && similar(w.name, last.name))
        .reduce((n, w) => n + w.sets, 0)
      const kg = next[2] ? kilograms(+next[2], next[3]) : last.kg
      const reps = next[4] ? +next[4] : last.reps
      const unit = next[5] ? (/秒|分/.test(next[5]) ? (next[5] as SetInput["unit"]) : "次") : last.unit
      const caution =
        !!(next[1] && +next[1] !== count + 1) ||
        kg === null ||
        reps === null ||
        unit !== last.unit ||
        (kg || 0) > 500 ||
        (!!reps && reps > 150 && unit === "次")
      return {
        date,
        items: [
          {
            name: last.name,
            kg,
            sets,
            reps,
            unit,
            planItem: last.planItem,
          },
        ],
        review: review || (caution ? "请核对组序、单位和重量" : ""),
        context: last.id,
        rest,
      }
    }
    return blocked("请核对这一组的重量和次数，例如「这组七次」")
  }
  const parsed = parseWorkout(inputText, date, last, today, personal)
  if (last && !names.length && parsed.items.some((w) => similar(w.name, last.name)))
    return { ...parsed, rest, context: last.id, review: parsed.review || review }
  return { ...parsed, rest }
}
// A grouped entry may represent three sets. Split only the final set so that
// one correction can be undone atomically, without changing the day's order.
export function inputEntries(parsed: TrainingInput, now = Date.now()): Workout[] {
  if (!parsed.edit) return workoutsFromText(parsed, now)
  const prev = parsed.edit
  const one = { ...parsed.items[0], sets: 1 }
  if (prev.sets === 1) return [{ ...prev, ...one }]
  return [
    { ...prev, sets: prev.sets - 1 },
    { ...makeWorkout(one, prev.date), created: prev.created + 1 },
  ]
}
