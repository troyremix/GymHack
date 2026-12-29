import test from "node:test"
import assert from "node:assert/strict"
import {
  activityLevels,
  estimateTargets,
  goalsForDay,
  previousGoals,
  type Profile,
  type Goals,
} from "../lib/targets"
import { base, defaultPrefs, entrySchema, totals, type Food, type Preferences } from "../lib/model"
import { calculate, foods, mealPreview, parseFood, remainingKcal, nutritionNotes } from "../lib/nutrition"

const adult: Profile = {
  age: 30,
  sex: "male",
  height: 180,
  weight: 80,
  goal: "maintain",
  activity: "moderate",
}
const calculateGoal = (changes: Partial<Profile> = {}) => {
  const result = estimateTargets({ ...adult, ...changes })
  assert.ok(result.ok, JSON.stringify(changes))
  return result
}
test("Mifflin–St Jeor uses cm, kg, age, both sex coefficients and the full-precision factor", () => {
  const m = calculateGoal()
  assert.equal(m.resting, 1780)
  assert.equal(m.maintenance, 2759)
  assert.deepEqual(m.goals, { kcal: 2760, protein: 128, carbs: 389, fat: 77, fiber: 39 })
  const f = calculateGoal({ sex: "female", weight: 60, height: 160, activity: "light" })
  assert.equal(f.resting, 1289)
  assert.equal(f.maintenance, 1772)
  assert.deepEqual(f.goals, { kcal: 1770, protein: 96, carbs: 236, fat: 49, fiber: 25 })
  assert.equal(calculateGoal({ sex: "female" }).resting, m.resting - 166)
  assert.equal(calculateGoal({ weight: 80.5 }).resting, m.resting + 5)
  assert.equal(calculateGoal({ age: 35 }).resting, m.resting - 25)
  assert.equal(calculateGoal({ height: 184 }).resting, m.resting + 25)
  assert.equal(
    calculateGoal({ sex: "female", age: 34, weight: 78.5, height: 170, goal: "lose" }).goals.kcal,
    2120,
  )
})
test("modest goal adjustments, activity ordering, protein limits and gram rounding are consistent", () => {
  assert.equal(calculateGoal({ goal: "lose" }).goals.kcal, 2480)
  assert.equal(calculateGoal({ goal: "gain" }).goals.kcal, 2900)
  assert.equal(calculateGoal({ activity: "sedentary" }).goals.protein, 96)
  const capped = calculateGoal({
    height: 160,
    weight: 97,
    age: 72,
    sex: "female",
    activity: "light",
    goal: "lose",
  })
  assert.ok(capped.proteinCapped)
  assert.equal(capped.goals.protein, 134)
  let last = 0
  for (const activity of Object.keys(activityLevels) as Profile["activity"][]) {
    const { maintenance } = calculateGoal({ activity })
    assert.ok(maintenance > last)
    last = maintenance
    for (const goal of ["gain", "maintain", "lose"] as const) {
      for (const sex of ["female", "male"] as const) {
        const { goals: g } = calculateGoal({ activity, goal, sex })
        assert.ok(Math.abs(g.kcal - 4 * g.protein - 4 * g.carbs - 9 * g.fat) <= 2)
        assert.ok(g.protein * 4 <= g.kcal * 0.3)
        assert.ok(g.fiber >= 25)
        for (const n of Object.values(g)) assert.ok(n > 0 && Number.isInteger(n))
      }
    }
  }
})
test("invalid, incomplete and out-of-range measurements never produce automatic targets", () => {
  for (const invalid of [
    { weight: 0 },
    { weight: -1 },
    { weight: Infinity },
    { weight: NaN },
    { weight: 12 },
    { weight: 305 },
    { age: 18 },
    { age: 79 },
    { age: 30.5 },
    { age: undefined },
    { age: "30" },
    { height: 1.8 },
    { height: 90 },
    { height: 300 },
    { goal: "quick" },
    { sex: "" },
    { activity: "" },
    { activity: 1.55 },
    { weight: 55 },
    { weight: 160 },
    { weight: 63, goal: "lose" },
    { age: 78, sex: "female", height: 150, weight: 45, activity: "sedentary" },
  ])
    assert.equal(estimateTargets({ ...adult, ...invalid }).ok, false, JSON.stringify(invalid))
  assert.equal(estimateTargets(null).ok, false)
  assert.equal(calculateGoal({ age: 19 }).ok, true)
  assert.equal(calculateGoal({ age: 78 }).ok, true)
  assert.equal(calculateGoal({ weight: 63, goal: "maintain" }).ok, true)
})
test("legacy goals, dates and same-day edits keep earlier targets and no historical biometrics", () => {
  const { carbs, fat, ...old } = defaultPrefs
  assert.equal(entrySchema.safeParse(old).success, true)
  assert.deepEqual(goalsForDay(old, "2025-11-06"), { kcal: 2200, protein: 120, fiber: 25 })
  const update = (current: Preferences, goals: Goals, today: string): Preferences => ({
    ...current,
    ...goals,
    date: today,
    goalHistory: previousGoals(current, goals, today),
  })
  const first = update(old, calculateGoal().goals, "2026-08-03")
  const changed = update({ ...first, profile: adult }, calculateGoal({ goal: "lose" }).goals, "2026-08-03")
  const latest = update(changed, calculateGoal({ goal: "gain" }).goals, "2026-08-07")
  assert.deepEqual(
    latest.goalHistory?.map((x) => x.before),
    ["2026-08-03", "2026-08-07"],
  )
  assert.equal(goalsForDay(latest, "2026-08-02").kcal, 2200)
  assert.equal(goalsForDay(latest, "2026-08-03").kcal, 2480)
  assert.equal(goalsForDay(latest, "2026-08-06").kcal, 2480)
  assert.equal(goalsForDay(latest, "2026-08-07").kcal, 2900)
  assert.equal(goalsForDay(latest, "2026-10-20").kcal, 2900)
  assert.equal(previousGoals(latest, latest, "2026-08-08"), latest.goalHistory)
  assert.doesNotMatch(JSON.stringify(latest.goalHistory), /profile|age|weight|height|sex|activity/)
  assert.equal(
    entrySchema.safeParse({ ...latest, goalHistory: latest.goalHistory?.slice().reverse() }).success,
    false,
  )
})
test("auto targets require their profile and correct calculation, manual goals remain editable", () => {
  const auto = { ...defaultPrefs, profile: adult, goalMode: "auto", ...calculateGoal().goals }
  assert.ok(entrySchema.safeParse(auto).success)
  for (const change of [
    { profile: undefined },
    { kcal: 100 },
    { protein: 900 },
    { fat: undefined },
    { profile: { ...adult, age: 8 } },
  ])
    assert.equal(entrySchema.safeParse({ ...auto, ...change }).success, false)
  assert.ok(entrySchema.safeParse({ ...auto, goalMode: "manual", kcal: 2000 }).success)
})
test("USDA macros, partial older logs and changing the meal date do not create phantom calories", () => {
  assert.equal(foods.length, 255)
  assert.ok(foods.every((f) => f.carbs >= 0 && f.carbs <= 100 && f.fat >= 0 && f.fat <= 100))
  const items = parseFood("2个鸡蛋，150克鸡胸肉，一碗米饭，半根香蕉").items.map(calculate)
  const meal = totals(items)
  assert.equal(meal.kcal, 650)
  assert.equal(meal.protein, 63.7)
  assert.equal(meal.carbs, 56.9)
  assert.ok(Math.abs(meal.fat - 16.6) < 1e-6)
  assert.equal(meal.missingFat, 0)
  assert.equal(meal.missingCarbs, 0)
  const date = "2026-03-05"
  const legacy: Food = {
    ...base(date),
    name: "旧记录",
    kind: "food",
    meal: "早餐",
    portion: "1份",
    protein: 15,
    kcal: 220,
    fiber: 2,
  }
  const known: Food = { ...legacy, ...base(date), ...items[2] }
  const other: Food = { ...known, ...base("2026-03-06"), ...items[0] }
  assert.ok(entrySchema.safeParse(legacy).success)
  assert.equal(entrySchema.safeParse({ ...known, fat: -1 }).success, false)
  assert.equal(totals([legacy, known]).missingFat, 1)
  assert.equal(totals([legacy, known]).missingCarbs, 1)
  assert.equal(totals([{ ...legacy, fat: 0, carbs: 0 }]).missingCarbs, 0)
  const list = [legacy, known, other]
  assert.equal(mealPreview(list, date, items, legacy.id).kcal, 845)
  assert.equal(mealPreview(list, date, items).kcal, 1065)
  assert.equal(mealPreview(list, other.date, items, legacy.id).kcal, 805)
})

test("a half-calorie portion has the same balance in the meter, insights and meal preview", () => {
  assert.equal(remainingKcal(2200, 247.5), 1952)
  assert.equal(remainingKcal(2200, 2200.5), -1)
  assert.equal(remainingKcal(2200, 2200.4), 0)
  const intake = { kcal: 2200.4, protein: 120, fiber: 25 }
  assert.match(nutritionNotes(intake, defaultPrefs)[0], /达到/)
  assert.match(nutritionNotes({ ...intake, kcal: 2200.5 }, defaultPrefs)[0], /多 1 千卡/)
})
