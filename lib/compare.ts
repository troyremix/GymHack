import { rangeDays, shift, pretty, round } from "./date"
import { canonical, preferredName, similar } from "./exercises"
import { strength } from "./training"
import { benchmarksOf, byKind, type Entry, type Photo } from "./model"

export function comparisonPhoto(album: Photo[], focus: Photo) {
  const others = album.filter((p) => p.id !== focus.id)
  const same = others.filter((p) => p.angle === focus.angle)
  const past = same.filter((p) => p.date < focus.date)
  const different = same.filter((p) => p.date !== focus.date)
  const options = past.length ? past : different.length ? different : same.length ? same : others
  const score = (p: Photo) => Math.abs(28 - Math.abs(rangeDays(p.date, focus.date)))
  return options.sort((a, b) => score(a) - score(b) || b.created - a.created)[0]
}
// One frame per date, newest shot first when there are several that day.
export function sequence(album: Photo[], focus: Photo) {
  const start = shift(focus.date, -89)
  const dates = new Map<string, Photo>()
  for (const photo of [...album].sort((a, b) => a.created - b.created)) {
    if (photo.angle === focus.angle && photo.date >= start && photo.date <= focus.date)
      dates.set(photo.date, photo)
  }
  dates.set(focus.date, focus)
  return [...dates.values()].sort((a, b) => a.date.localeCompare(b.date))
}
export function photoChanges(a: Photo, b: Photo, entries: Entry[]) {
  const changes: string[] = []
  if (a.date === b.date) return changes
  const weights = byKind(entries, "health").filter((h) => h.metric === "bodyMass")
  const compare = (title: string, first: number | undefined, last: number | undefined, unit: string) => {
    if (first === undefined || last === undefined) return
    const diff = round(last - first)
    changes.push(
      title +
        " " +
        pretty(first) +
        " → " +
        pretty(last) +
        " " +
        unit +
        "（" +
        (diff > 0 ? "+" : "") +
        pretty(diff) +
        "）",
    )
  }
  compare(
    "体重",
    weights.find((w) => w.date === a.date)?.value,
    weights.find((w) => w.date === b.date)?.value,
    "kg",
  )
  compare("腰围", a.waist, b.waist, "cm")
  const workouts = byKind(entries, "workout").filter((w) => !w.warmup)
  const recent = (d: string) => workouts.filter((w) => w.date <= d && w.date >= shift(d, -6))
  const first = recent(a.date),
    last = recent(b.date)
  // Do not describe overlapping training windows as separate progress.
  if (Math.abs(rangeDays(a.date, b.date)) >= 7)
    for (const name of new Set(last.map((w) => canonical(w.name)))) {
      const l = strength(first.filter((w) => similar(w.name, name))).estimate
      const r = strength(last.filter((w) => similar(w.name, name))).estimate
      if (!l || !r) continue
      compare(preferredName(name, last, benchmarksOf(entries)) + " · 各近 7 天预估 1RM", l, r, "kg")
      break
    }
  return changes
}
export type Alignment = { x: number; y: number; zoom: number }
export const centered: Alignment = { x: 0, y: 0, zoom: 1 }
export function clampAlign({ x, y, zoom }: Alignment): Alignment {
  const z = Math.min(3, Math.max(0.65, zoom))
  const limit = 45 * z
  return { zoom: z, x: Math.min(limit, Math.max(-limit, x)), y: Math.min(limit, Math.max(-limit, y)) }
}
