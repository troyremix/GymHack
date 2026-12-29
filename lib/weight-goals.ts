import { base, type Health, type Preferences } from "./model"
import { shift, validDay } from "./date"
import { estimateTargets, previousGoals } from "./targets"

export type WeightAction = "none" | "manual" | "paused" | "older" | "same" | "review" | "updated"
export type WeightChange = { action: WeightAction; entry?: Preferences }

export function newestWeight(rows: Health[], today: string) {
  let best: Health | undefined
  for (const row of rows) {
    if (row.metric !== "bodyMass" || row.date > today || !validDay(row.date)) continue
    if (
      !best ||
      row.date > best.date ||
      (row.date === best.date && (row.sampleTime ?? "") > (best.sampleTime ?? ""))
    )
      best = row
  }
  return best
}

// Applies to both an interactive import and the dedicated Shortcut writer.
// Use the local day the data arrived for the target history, while preserving
// the actual measurement date. A backfill must never rewrite earlier goals.
export function followWeight(
  prefs: Preferences | undefined,
  incoming: Health[],
  today: string,
  previous?: Health,
): WeightChange {
  const latest = newestWeight(incoming, today)
  if (!latest) return { action: "none" }
  if (prefs?.goalMode !== "auto" || !prefs.profile) return { action: "manual" }
  if (prefs.followWeight === false) return { action: "paused" }
  if (
    latest.date < (prefs.weightDate ?? prefs.date) ||
    latest.date < shift(today, -30) ||
    (previous && previous.date > latest.date)
  )
    return { action: "older" }
  if (latest.value === prefs.profile.weight) return { action: "same" }
  // A misconfigured weight unit or a large jump merits review. Retain the
  // measurement and keep the current targets unchanged.
  // The 10% boundary is inclusive. For example, 71.61 - 65.1 is a few
  // ulps above 6.51 in binary floating point.
  if (Math.abs(latest.value - prefs.profile.weight) > prefs.profile.weight * 0.1 + 1e-9)
    return { action: "review" }
  const estimate = estimateTargets({ ...prefs.profile, weight: latest.value }, prefs.calibration?.offset)
  if (!estimate.ok) return { action: "review" }
  return {
    action: "updated",
    entry: {
      ...prefs,
      ...base(today, "preferences"),
      ...estimate.goals,
      profile: estimate.profile,
      weightDate: latest.date,
      goalHistory: previousGoals(prefs, estimate.goals, today),
    },
  }
}

export function weightMessage(update: WeightChange) {
  switch (update.action) {
    case "updated":
      return "营养目标已更新至 " + update.entry!.kcal + " 千卡"
    case "review":
      return "体重变化较大或超出估算范围，请在设置里核对"
    case "older":
      return "保留较新的体重目标"
    default:
      return ""
  }
}
