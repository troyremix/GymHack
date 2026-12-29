import { assistedLift, canonical, exerciseKey, guideFor } from "./exercises"
import { benchmarksOf, byKind, type Benchmark, type Entry } from "./model"
import { estimatedMax, improves } from "./training"

export type Peak = {
  date: string
  kg: number
  reps: number | null
  sets: number | null
  source: "Dot" | "GymHack"
}
export type PersonalBest = {
  key: string
  name: string
  assisted: boolean
  perHand: boolean
  peak: Peak
  estimate: number
  days: Peak[]
  baseline?: Benchmark
  recent: string
}

// Prefer the strongest set at the same load. If the performance ties,
// keep the date on which it was first achieved.
function better(a: Peak, b: Peak, assisted: boolean) {
  if (a.kg !== b.kg) return improves(a.kg, b.kg, assisted)
  if (a.reps !== b.reps) return (a.reps ?? 0) > (b.reps ?? 0)
  if (a.date !== b.date) return a.date < b.date
  return (a.sets ?? 0) > (b.sets ?? 0)
}

export function personalBests(entries: Entry[], today: string) {
  const records = new Map<string, PersonalBest & { daily: Map<string, Peak> }>()
  function consider(name: string, point: Peak, estimate: number, baseline?: Benchmark) {
    if (point.date > today || point.kg <= 0) return
    const key = exerciseKey(name)
    const result = records.get(key) ?? {
      key,
      name: baseline?.name ?? canonical(name),
      assisted: !!baseline?.assisted || assistedLift(name),
      perHand: !!baseline?.perHand,
      peak: point,
      estimate: 0,
      days: [],
      recent: point.date,
      baseline,
      daily: new Map<string, Peak>(),
    }
    if (better(point, result.peak, result.assisted)) result.peak = point
    const prior = result.daily.get(point.date)
    if (!prior || better(point, prior, result.assisted)) result.daily.set(point.date, point)
    if (!result.assisted) result.estimate = Math.max(result.estimate, estimate)
    if (point.date > result.recent) result.recent = point.date
    records.set(key, result)
  }
  for (const item of benchmarksOf(entries)) {
    consider(item.name, { date: item.date, kg: item.kg, reps: null, sets: null, source: "Dot" }, 0, item)
  }
  for (const w of byKind(entries, "workout")) {
    if (w.warmup || w.unit !== "次" || !w.kg) continue
    consider(
      w.name,
      { date: w.date, kg: w.kg, reps: w.reps, sets: w.sets, source: "GymHack" },
      estimatedMax(w),
    )
  }
  return [...records.values()]
    .map(({ daily, ...record }) => ({
      ...record,
      days: [...daily.values()].sort((a, b) => a.date.localeCompare(b.date)),
    }))
    .sort(
      (a, b) =>
        b.recent.localeCompare(a.recent) ||
        b.peak.date.localeCompare(a.peak.date) ||
        a.name.localeCompare(b.name, "zh-CN"),
    )
}

export function matchesBest(record: PersonalBest, query: string) {
  const q = query.normalize("NFKC").trim().toLowerCase().replace(/\s/g, "")
  return (
    !q ||
    [record.name, ...(guideFor(record.name)?.aliases || [])].some((n) =>
      n.toLowerCase().replace(/\s/g, "").includes(q),
    )
  )
}
