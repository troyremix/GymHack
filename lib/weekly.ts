import { base, benchmarksOf, byKind, totals, type Entry, type Preferences, type Food } from "./model"
import { rangeDays, shift, weekday, pretty, round } from "./date"
import { goalsForDay, directions, estimateTargets, previousGoals } from "./targets"
import { canonical, exerciseKey, preferredName, guideFor, similar } from "./exercises"
import { revisionsByKey } from "./bests"
import { records, sessionDay, volume, progression } from "./training"
import { dayForDate, progress } from "./plan"

function mean(a: number[]) {
  return a.length ? a.reduce((n, x) => n + x, 0) / a.length : undefined
}
function fullDay(list: Food[]) {
  return (["早餐", "午餐", "晚餐"] as const).every((m) =>
    list.some((f) => f.meal === m && f.kcal > 0 && f.name !== "蛋白质补充"),
  )
}
function mealsByDate(entries: Entry[], start: string, end: string) {
  const grouped = new Map<string, Food[]>()
  for (const f of byKind(entries, "food")) {
    if (f.date < start || f.date > end) continue
    const list = grouped.get(f.date) ?? []
    list.push(f)
    grouped.set(f.date, list)
  }
  return grouped
}
export function weekly(entries: Entry[], prefs: Preferences, today: string, previous = false) {
  const start = shift(today, -weekday(today) - (previous ? 7 : 0))
  const end = previous ? shift(start, 6) : today
  const days = rangeDays(start, end) + 1
  const dates = Array.from({ length: days }, (_, i) => shift(start, i))
  const prev = dates.map((d) => shift(d, -7))
  const all = byKind(entries, "workout").filter((w) => !w.warmup)
  const current = all.filter((w) => dates.includes(w.date))
  const then = all.filter((w) => prev.includes(w.date))
  const past = all.filter((w) => w.date < start)
  const sessions = byKind(entries, "session")
  const plan = byKind(entries, "plan")[0]
  const health = byKind(entries, "health")
    .filter((h) => h.date <= end)
    .sort((a, b) => b.date.localeCompare(a.date))
  const weights = (period: string[]) =>
    health.filter((h) => h.metric === "bodyMass" && period.includes(h.date)).map((w) => w.value)
  const masses = weights(dates)
  const weight = mean(masses),
    priorWeight = mean(weights(prev))
  const change = weight !== undefined && priorWeight !== undefined ? round(weight - priorWeight) : undefined
  const groups = new Map<string, { sets: number; plan: number }>()
  const muscle = (name: string) => guideFor(name)?.group || "其他"
  const group = (name: string) => {
    const key = muscle(name)
    const g = groups.get(key) || { sets: 0, plan: 0 }
    groups.set(key, g)
    return g
  }
  let planSets = 0,
    done = 0
  for (const date of dates) {
    if (!plan || plan.date > date) continue
    const session = sessions.find((s) => s.date === date)
    const day = sessionDay(dayForDate(plan.days, date, session?.day), session)
    if (!day) continue
    const count = progress(
      day,
      current.filter((w) => w.date === date),
    )
    done += count.done
    planSets += count.total
    for (const ex of day.exercises) group(ex.name).plan += ex.sets
  }
  const prs: string[] = []
  const baseline = benchmarksOf(entries)
  const revisions = revisionsByKey(entries, end)
  for (const w of current) group(w.name).sets += w.sets
  const names = [...new Set(current.map((w) => canonical(w.name)))]
  for (const name of names) {
    const stats = records(
      current.filter((w) => similar(w.name, name)),
      past.filter((w) => similar(w.name, name)),
      baseline.find((w) => w.date <= end && similar(w.name, name)),
      revisions.get(exerciseKey(name)),
    )
    if (stats.reasons.length) prs.push(preferredName(name, current, baseline) + " · " + stats.reasons[0])
  }
  const foods = mealsByDate(entries, start, end)
  let protein = 0,
    fiber = 0,
    complete = 0,
    lowProtein = 0,
    lowFiber = 0
  for (const [date, list] of foods) {
    const sum = totals(list),
      goals = goalsForDay(prefs, date)
    const enoughP = round(sum.protein) >= goals.protein,
      enoughF = round(sum.fiber) >= goals.fiber
    if (enoughP) protein++
    if (enoughF) fiber++
    if (fullDay(list)) {
      complete++
      if (!enoughP) lowProtein++
      if (!enoughF) lowFiber++
    }
  }
  const trainingDays = new Set(current.map((w) => w.date)).size
  const sets = current.reduce((n, w) => n + w.sets, 0)
  const goal = plan?.days
    .flatMap((d) => d.exercises)
    .filter((e) => names.some((n) => similar(n, e.name)))
    .map((ex) => ({ name: ex.name, tips: progression(ex, shift(end, 1), current) }))
    .find((x) => x.tips)
  const action =
    complete >= 3 && lowProtein > complete / 2
      ? "下次早餐试着配一份蛋白质食物。"
      : complete >= 3 && lowFiber > complete / 2
        ? "下次午餐加一份蔬菜或豆类。"
        : goal?.tips
          ? goal.name + "，" + goal.tips.goal + "。"
          : trainingDays === 0
            ? "选一个方便的时间，安排下一次训练。"
            : !complete
              ? "先完整记录一天三餐，方便判断营养缺口。"
              : "下次训练对照上次的重量和次数，保持动作质量。"
  const latest = (metric: "rhr" | "vo2") => health.find((h) => h.metric === metric)
  const trend =
    weight === undefined
      ? "本周暂无体重"
      : (masses.length === 1 ? "体重 " : "平均体重 ") +
        pretty(weight) +
        " kg" +
        (change === undefined
          ? ""
          : change === 0
            ? " · 与前周同期持平"
            : " · 同期 " + (change > 0 ? "+" : "") + pretty(change) + " kg")
  return {
    start,
    end,
    days,
    trainingDays,
    sets,
    groups: [...groups.entries()].sort((a, b) => b[1].sets - a[1].sets),
    done,
    planSets,
    prs,
    volume: volume(current),
    previousVolume: volume(then),
    trend,
    massDays: masses.length,
    weight,
    priorWeight,
    change,
    mealDays: foods.size,
    protein,
    fiber,
    complete,
    action,
    rhr: latest("rhr"),
    vo2: latest("vo2"),
  }
}

// A conservative directional check on four complete weeks. Three meals
// logged on a day are only a coverage proxy, never proof of exact intake.
// Only a user-confirmed small offset can affect future automatic targets.
export function calibration(entries: Entry[], prefs: Preferences, today: string) {
  const profile = prefs.profile
  if (
    !profile ||
    prefs.goalMode !== "auto" ||
    prefs.followWeight === false ||
    (prefs.calibration && rangeDays(prefs.calibration.date, today) < 28)
  )
    return
  const start = shift(today, -28),
    end = shift(today, -1)
  const food = mealsByDate(entries, start, end)
  const weights = byKind(entries, "health").filter(
    (h) => h.metric === "bodyMass" && h.date >= start && h.date <= end,
  )
  if (
    food.size < 24 ||
    weights.length < 20 ||
    weights.some((w) => Math.abs(w.value - profile.weight) > 0.05 * profile.weight)
  )
    return
  const means: number[] = [],
    kcal: number[] = [],
    weekMeals: number[] = []
  for (let i = 0; i < 4; i++) {
    const from = shift(start, 7 * i),
      until = shift(from, 6)
    const values = weights.filter((w) => w.date >= from && w.date <= until).map((h) => h.value)
    if (values.length < 5 || Math.max(...values) - Math.min(...values) > 0.04 * profile.weight) return
    const meals = [...food.entries()]
      .filter(([d, f]) => d >= from && d <= until && fullDay(f))
      .map(([, items]) => totals(items).kcal)
    if (meals.length < 6 || meals.some((n) => n < 0.65 * prefs.kcal || n > 1.45 * prefs.kcal)) return
    means.push(mean(values)!)
    kcal.push(...meals)
    weekMeals.push(mean(meals)!)
  }
  const avg = mean(kcal)!,
    weight = mean(means)!
  const slope = means.reduce((sum, x, i) => sum + (i - 1.5) * (x - weight), 0) / 5
  if (
    Math.abs(slope) > 0.006 * weight ||
    means.some((x, i) => Math.abs(x - (weight + (i - 1.5) * slope)) > 0.0025 * weight) ||
    weekMeals.some((n) => Math.abs(n - avg) > 0.12 * avg)
  )
    return
  // Short-term weight is noisy. Do not return precise expenditure numbers,
  // prescribe burn-back calories, or act on small/implausible discrepancies.
  const energy = avg - (slope * 7700) / 7
  const difference = energy * (1 + directions[profile.goal].percent / 100) - prefs.kcal
  if (Math.abs(difference) < 100 || Math.abs(difference) > Math.min(450, 0.2 * prefs.kcal)) return
  const offset = (prefs.calibration?.offset || 0) + Math.sign(difference) * 100
  const estimate = estimateTargets(profile, offset)
  if (!estimate.ok || Math.abs(estimate.goals.kcal - prefs.kcal) !== 100) return
  const entry: Preferences = {
    ...prefs,
    ...base(today, "preferences"),
    ...estimate.goals,
    calibration: { offset, date: today },
    goalHistory: previousGoals(prefs, estimate.goals, today),
  }
  return {
    entry,
    days: kcal.length,
    weightDays: weights.length,
    avg: Math.round(avg),
    slope: round(slope, 2),
  }
}
