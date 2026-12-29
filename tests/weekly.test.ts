import test from "node:test"
import assert from "node:assert/strict"
import {
  entrySchema,
  defaultPrefs,
  base,
  makeWorkout,
  type Food,
  type Preferences,
  type Photo,
  type Health,
  type Entry,
} from "../lib/model"
import { shift } from "../lib/date"
import { estimateTargets, goalsForDay } from "../lib/targets"
import { followWeight } from "../lib/weight-goals"
import { weekly, calibration } from "../lib/weekly"
import { parsePlan } from "../lib/plan"
import { comparisonPhoto, photoChanges, sequence, clampAlign } from "../lib/compare"

const today = "2026-12-27"
const at = (n: number) => shift(today, -n)
const h = (n: number, value = 80, metric: Health["metric"] = "bodyMass"): Health => ({
  ...base(at(n), "health:" + at(n) + ":" + metric),
  kind: "health",
  metric,
  value,
  source: "手动",
})
const f = (n: number, meal: Food["meal"], kcal = 990): Food => ({
  ...base(at(n)),
  kind: "food",
  name: "便当",
  portion: "1份",
  meal,
  kcal,
  protein: 42,
  fiber: 6,
})
const w = (n: number, kg: number) => makeWorkout({ name: "卧推", reps: 8, sets: 2, kg, unit: "次" }, at(n))
const photo = (n: number, angle: Photo["angle"] = "正面"): Photo => ({
  ...base(at(n)),
  kind: "photo",
  note: "",
  angle,
})
test("comparison uses the nearest four-week same-angle shot and reports only real measurements", () => {
  const focus = { ...photo(0), waist: 81, afterTraining: true }
  const older = { ...photo(27), waist: 80 }
  const album = [focus, photo(1), photo(28, "背面"), older, photo(94)]
  assert.ok(entrySchema.safeParse(focus).success)
  assert.equal(comparisonPhoto(album, focus)?.id, older.id)
  assert.equal(comparisonPhoto([focus, photo(2, "侧面")], focus)?.angle, "侧面")
  assert.deepEqual(
    sequence(album, focus).map((p) => p.date),
    [at(27), at(1), today],
  )
  assert.deepEqual(
    sequence([focus, photo(0)], focus).map((p) => p.id),
    [focus.id],
  )
  const changes = photoChanges(older, focus, [h(27, 80), h(0, 81), w(27, 60), w(1, 65)])
  assert.equal(changes.length, 3)
  assert.match(changes[2], /1RM/)
  assert.deepEqual(photoChanges(older, focus, []), ["腰围 80 → 81 cm（+1）"])
  assert.equal(clampAlign({ x: 50, y: -300, zoom: 4 }).zoom, 3)
  assert.equal(clampAlign({ x: 500, y: 20, zoom: 1 }).x, 45)
})
test("weekly review uses only logged days, actual meal goals, current plan, and dated available readings", () => {
  const plan = { ...base(at(12), "plan"), kind: "plan" as const, days: parsePlan("周六\n卧推 3×8").days }
  const logs: Entry[] = [
    plan,
    w(1, 65),
    { ...w(1, 40), warmup: true },
    w(8, 60),
    h(1, 80),
    h(2, 81),
    h(8, 82),
    h(25, 62, "rhr"),
    h(2, 42, "vo2"),
    f(1, "早餐"),
    f(1, "午餐"),
    f(1, "晚餐"),
    f(0, "加餐", 200),
  ]
  const data = weekly(logs, defaultPrefs, today)
  assert.equal(data.start, at(6))
  assert.equal(data.days, 7)
  assert.equal(data.trainingDays, 1)
  assert.equal(data.sets, 2)
  assert.equal(data.planSets, 3)
  assert.equal(data.done, 2)
  assert.deepEqual(data.groups, [["胸部", { sets: 2, plan: 3 }]])
  assert.equal(data.volume, 1040)
  assert.equal(data.previousVolume, 960)
  assert.equal(data.weight, 80.5)
  assert.equal(data.change, -1.5)
  assert.equal(data.protein, 1)
  assert.equal(data.fiber, 0)
  assert.equal(data.mealDays, 2)
  assert.equal(data.complete, 1)
  assert.equal(data.prs.length, 1)
  assert.equal(data.rhr?.date, at(25))
  assert.equal(data.vo2?.date, at(2))
  const earlier = weekly(logs, defaultPrefs, today, true)
  assert.equal(earlier.vo2, undefined)
  assert.equal(earlier.weight, 82)
  assert.equal(earlier.mealDays, 0)
})
test("calibration requires four steady weeks, explicit acceptance, safe bounds and retains weight follow", () => {
  const e = estimateTargets({
    sex: "male",
    weight: 80,
    age: 30,
    height: 180,
    activity: "moderate",
    goal: "maintain",
  })
  assert.ok(e.ok)
  const prefs: Preferences = {
    ...defaultPrefs,
    ...base(at(60), "preferences"),
    ...e.goals,
    profile: e.profile,
    goalMode: "auto",
    followWeight: true,
  }
  const rows: Entry[] = Array.from({ length: 28 }, (_, i) => [
    h(i + 1),
    f(i + 1, "早餐"),
    f(i + 1, "午餐"),
    f(i + 1, "晚餐"),
  ]).flat()
  const proposal = calibration(rows, prefs, today)
  assert.ok(proposal)
  assert.equal(proposal.entry.kcal, prefs.kcal + 100)
  assert.equal(prefs.calibration, undefined)
  assert.equal(goalsForDay(proposal.entry, at(1)).kcal, prefs.kcal)
  assert.ok(entrySchema.safeParse(proposal.entry).success)
  assert.ok(!entrySchema.safeParse({ ...proposal.entry, calibration: { date: today, offset: 500 } }).success)
  assert.equal(calibration(rows, proposal.entry, today), undefined)
  assert.equal(calibration(rows, { ...prefs, goalMode: "manual" }, today), undefined)
  assert.equal(calibration(rows, { ...prefs, followWeight: false }, today), undefined)
  assert.equal(calibration(rows.slice(0, -12), prefs, today), undefined)
  assert.equal(
    calibration(
      rows.filter((r) => r.kind !== "food" || r.meal !== "晚餐"),
      prefs,
      today,
    ),
    undefined,
  )
  assert.equal(
    calibration(
      rows.map((r) => (r.kind === "health" && r.date === at(1) ? h(1, 89) : r)),
      prefs,
      today,
    ),
    undefined,
  )
  const next = followWeight(proposal.entry, [h(-1, 80.5)], at(-1))
  assert.equal(next.action, "updated")
  assert.equal(next.entry?.calibration?.offset, 100)
  assert.ok(entrySchema.safeParse(next.entry).success)
})
