import { exerciseNames, similar } from "./exercises"
import { kilograms, numbers } from "./numerals"
import { parseWorkout, workoutsFromSpeech, type SpeechResult } from "./voice"
import { makeWorkout, type Workout, type SetInput } from "./model"
import { restSeconds } from "./training"

export type Spoken = SpeechResult & { edit?: Workout; rest?: number; context?: string }
export function interpret(
  raw: string,
  date: string,
  rows: Workout[],
  today: string,
  now = Date.now(),
  personal: string[] = [],
): Spoken {
  const sameDay = rows.filter((w) => w.date === date).sort((a, b) => b.created - a.created)
  const last = sameDay[0]
  const text = raw
    .normalize("NFKC")
    .trim()
    .replace(/[\s,。!！、]+/g, "")
    .replace(/組/g, "组")
  const blocked = (review: string): Spoken => ({ date, items: [], review })
  const change =
    /上一组|上组|前一组|刚才那组|刚刚那组|那一组|改(?:为|成|一下|下)|更正|说错|纠正|记错|不对|^(?:刚才|刚刚)(?:其实|实际|是|只|做了|那组|这组|[0-9一二三四五六七八九十两])/.test(
      text,
    )
  const follow =
    /^(?:这组|这一组|下一组|下组|又做了?|再做了?|继续|第[0-9一二三四五六七八九十两]+组|再来一组|同样重量|还是|再记一组)/.test(
      text,
    )
  const names = [...text.matchAll(exerciseNames(personal))]
  const rest = restSeconds(text)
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
          /上一组|上组|前一组|刚才|刚刚|那一组|这一组|这组|那组|其实|实际|只|改成|改为|改一下|改下|更正|纠正|说错了?|记错了?|不对|应该|做了?|是|的|次数|重量|为|我|了/g,
          "",
        ),
    )
    const correction = detail.match(
      /^(?:(\d+(?:\.\d+)?)(公斤|kg|千克|斤|磅|lbs?))?(?:(\d+)(次|个|下|秒|分钟))?$/i,
    )
    if (!correction || (!correction[1] && !correction[3]))
      return blocked("请说出要改的数值和单位，例如「上一组改成七次」")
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
      items: [{ name: last.name, kg, reps, sets: 1, unit, planItem: last.planItem, warmup: last.warmup }],
      edit: last,
      review:
        review || (caution ? "请核对单位或数字" : last.sets > 1 ? "只修改最后一组，其余组保持原样" : ""),
    }
  }
  if (follow && !names.length) {
    if (!last) return blocked("先说出动作和重量，再说下一组")
    const normalized = numbers(
      text
        .replace(/^(?:这组|这一组|下一组|下组|又做了?|再做了?|继续|再来一组|同样重量|还是|再记一组)/, "")
        .replace(/(?:是|做了?|同样重量|还是|一样的?|也)/g, ""),
    )
    const next = normalized.match(
      /^(?:第(\d+)组)?(?:(\d+(?:\.\d+)?)(公斤|kg|千克|斤|磅|lbs?))?(?:(\d+)(次|个|下|秒|分钟))?$/i,
    )
    if (next && (next[4] || /再来一组|再记一组|下一组|这组一样/.test(text))) {
      const count = sameDay
        .filter((w) => !w.warmup && similar(w.name, last.name))
        .reduce((n, w) => n + w.sets, 0)
      const kg = next[2] ? kilograms(+next[2], next[3]) : last.kg
      const reps = next[4] ? +next[4] : last.reps
      const unit = next[5] ? (/秒|分/.test(next[5]) ? (next[5] as SetInput["unit"]) : "次") : last.unit
      const caution =
        !!(next[1] && +next[1] !== count + 1) ||
        unit !== last.unit ||
        (kg || 0) > 500 ||
        (!!reps && reps > 150 && unit === "次")
      return {
        date,
        items: [{ name: last.name, kg, sets: 1, reps, unit, planItem: last.planItem }],
        review: review || (caution ? "请核对组序、单位和重量" : ""),
        context: last.id,
      }
    }
  }
  const warm = /热身/.test(text)
  const parsed = parseWorkout(raw.replace(/热身组?|暖身组?/g, ""), date, last, today, personal)
  if (warm) parsed.items = parsed.items.map((w) => ({ ...w, warmup: true }))
  if (last && follow && !names.length) parsed.review = parsed.review || review
  return { ...parsed, rest }
}
// A grouped entry may represent three sets. Split only the final set so that
// one correction can be undone atomically, without changing the day's order.
export function speechEntries(parsed: Spoken, now = Date.now()): Workout[] {
  if (!parsed.edit) return workoutsFromSpeech(parsed, now)
  const prev = parsed.edit
  const one = { ...prev, ...parsed.items[0], reserve: undefined, sets: 1 }
  if (prev.sets === 1) return [one]
  return [
    { ...prev, sets: prev.sets - 1, reserve: undefined },
    { ...makeWorkout(parsed.items[0], prev.date), created: prev.created + 1 },
  ]
}
