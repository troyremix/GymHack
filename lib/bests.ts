import { assistedLift, exerciseLabel, exerciseKey, guideFor, preferredName } from "./exercises"
import { dayKey } from "./date"
import {
  benchmarksOf,
  bestRevisionSchema,
  byKind,
  type Benchmark,
  type BestRevision,
  type Entry,
  type Workout,
} from "./model"
import { afterRevision, estimatedMax, improves } from "./training"

export type Peak = {
  date: string
  kg: number
  reps: number | null
  sets: number | null
  source: "Dot" | "GymHack" | "手动修正"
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
  revision?: BestRevision
  recent: string
}

export async function makeBestRevision(
  { name, kg, reps, date }: Pick<BestRevision, "name" | "kg" | "reps" | "date">,
  now = Date.now(),
  today = dayKey(new Date(now)),
): Promise<BestRevision> {
  // Device-independent journal key, even for long custom names and aliases.
  const bytes = new TextEncoder().encode(exerciseKey(name))
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes))
  const id = "pr:" + Array.from(digest, (b) => b.toString(16).padStart(2, "0")).join("")
  return bestRevisionSchema.parse({
    kind: "personalBest",
    id,
    name,
    kg,
    reps,
    date,
    created: now,
    adjustedOn: today,
  })
}

export function revisionsByKey(entries: Entry[], today: string) {
  const revisions = new Map<string, BestRevision>()
  for (const row of byKind(entries, "personalBest")) {
    if (row.adjustedOn > today) continue
    const key = exerciseKey(row.name)
    if ((revisions.get(key)?.created ?? 0) < row.created) revisions.set(key, row)
  }
  return revisions
}

// Prefer the strongest set at the same load. If the performance ties,
// keep the date on which it was first achieved.
function better(a: Peak, b: Peak, assisted: boolean) {
  if (a.kg !== b.kg) return improves(a.kg, b.kg, assisted)
  if (a.reps !== b.reps) return (a.reps ?? 0) > (b.reps ?? 0)
  if (a.date !== b.date) return a.date < b.date
  if (b.source === "手动修正") return false
  return (a.sets ?? 0) > (b.sets ?? 0)
}

export function personalBests(entries: Entry[], today: string) {
  type RecordWithDays = PersonalBest & { daily: Map<string, Peak> }
  const records = new Map<string, RecordWithDays>()
  const workouts = byKind(entries, "workout").filter((w) => w.date <= today)
  function recordFor(name: string, point: Peak, baseline?: Benchmark): RecordWithDays {
    const key = exerciseKey(name)
    const existing = records.get(key)
    if (existing) return existing
    const result = {
      key,
      name: preferredName(baseline?.name ?? exerciseLabel(name), workouts),
      assisted: !!baseline?.assisted || assistedLift(name),
      perHand: !!baseline?.perHand,
      peak: point,
      estimate: 0,
      days: [],
      recent: point.date,
      baseline,
      daily: new Map<string, Peak>(),
    }
    records.set(key, result)
    return result
  }
  function consider(item: Benchmark | Workout, point: Peak) {
    if (point.date > today || point.kg <= 0) return
    const result = recordFor(item.name, point, "kind" in item ? undefined : item)
    const eligible = !result.revision || ("kind" in item && afterRevision(item, result.revision))
    if (eligible && better(point, result.peak, result.assisted)) result.peak = point
    if (!result.daily.size || point.date > result.recent) result.recent = point.date
    const prior = result.daily.get(point.date)
    if (!prior || better(point, prior, result.assisted)) result.daily.set(point.date, point)
    if (!result.assisted && "kind" in item) result.estimate = Math.max(result.estimate, estimatedMax(item))
  }
  for (const item of benchmarksOf(entries)) {
    consider(item, { date: item.date, kg: item.kg, reps: null, sets: null, source: "Dot" })
  }
  // Replace only the displayed peak, never a Dot result or a daily chart
  // point. The correction stays editable even when a later set beats it.
  for (const revision of revisionsByKey(entries, today).values()) {
    const { name, date, kg, reps } = revision
    const point: Peak = { date, kg, reps, sets: null, source: "手动修正" }
    const result = recordFor(name, point)
    result.revision = revision
    result.peak = point
  }
  for (const w of workouts) {
    if (w.warmup || w.unit !== "次" || !w.kg) continue
    consider(w, { date: w.date, kg: w.kg, reps: w.reps, sets: w.sets, source: "GymHack" })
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
