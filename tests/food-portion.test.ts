import test from "node:test"
import assert from "node:assert/strict"
import {
  editFood,
  foodForLog,
  foodForm,
  manualFood,
  portionIssue,
  type FoodForm,
  type LoggedFood,
} from "../lib/food-portion"
import { base, entrySchema } from "../lib/model"
import { calculate, parseFood, recall } from "../lib/nutrition"

const chicken = "150克熟鸡胸肉"
const food = (query: string, history: LoggedFood[] = []) => calculate(parseFood(query, history).items[0])
const change = (form: FoodForm, patch: Partial<FoodForm["draft"]>) =>
  editFood(form, { ...form.draft, ...patch })

test("recent food scales all five totals from the original, never learning the new serving", () => {
  const original = food(chicken)
  assert.equal(original.kcal, 247.5)
  assert.equal(original.protein, 46.5)
  let form = foodForm(original)
  for (const portion of ["", "7", "7g", "100 克", "1斤", "0.15kg", "７５ｇ"]) {
    form = change(form, { portion })
  }
  assert.equal(portionIssue(form), "")
  const half = manualFood(form)
  assert.deepEqual([half.kcal, half.protein, half.fat, half.carbs, half.fiber], [123.75, 23.25, 2.7, 0, 0])
  assert.ok(!half.custom)
  assert.deepEqual(food(chicken, [half, original]), original)
  const whole = manualFood(change(foodForm(half), { portion: "150g" }))
  assert.equal(whole.protein, original.protein)
  assert.equal(whole.kcal, original.kcal)
  assert.equal(original.portion, "150g")
})

test("each in-progress edit uses the unrounded basis, including known zeros and missing macros", () => {
  const entry = { ...food(chicken), fiber: 3.5, carbs: 24.5, fat: 7.9 }
  let form = foodForm(entry)
  for (let i = 1; i <= 90; i++) form = change(form, { portion: i + "克" })
  assert.deepEqual(form.draft, {
    name: entry.name,
    portion: "90克",
    kcal: "148.5",
    protein: "27.9",
    fat: "4.74",
    carbs: "14.7",
    fiber: "2.1",
  })
  assert.deepEqual(change(form, { portion: entry.portion }).draft, foodForm(entry).draft)
  const cup = food("一杯星巴克大杯高蛋白馥芮白")
  for (const portion of ["236.5ml", "0.2365 升", "半杯"]) {
    const edited = change(foodForm(cup), { portion })
    assert.equal(portionIssue(edited), "", portion)
    const item = manualFood(edited)
    assert.equal(item.kcal, cup.kcal / 2)
    assert.equal(item.estimated, true)
    assert.equal(item.carbs, undefined)
    assert.equal(item.fat, undefined)
    assert.equal(edited.draft.carbs, "")
  }
})

test("mixed dimensions, ambiguous amounts and unmeasured servings need review", () => {
  const original = food(chicken)
  const form = foodForm(original)
  for (const portion of ["1份", "一盘", "两三个", "0g", "", "-1g", "150ml", "三四克", "一斤多"]) {
    const updated = change(form, { portion })
    assert.ok(portionIssue(updated), portion)
    assert.equal(updated.remember, false)
    assert.equal(portionIssue(change(updated, { portion: "75克" })), "")
  }
  const single = foodForm({ ...original, portion: "1份" })
  assert.equal(manualFood(change(single, { portion: "半份" })).kcal, 123.75)
  const unmeasured = foodForm({ ...original, portion: "随手抓一把" })
  assert.ok(portionIssue(change(unmeasured, { portion: "2份" })))
})

test("manual edits and quick copies leave an existing label intact until explicitly confirmed", () => {
  const original = { ...food(chicken), kcal: 300, custom: true }
  const scaled = change(foodForm(original), { portion: "75g" })
  const oneOff = change(scaled, { kcal: "111" })
  const copy = manualFood(oneOff)
  assert.equal(copy.kcal, 111)
  assert.ok(!copy.custom)
  assert.equal(food(chicken, [copy, original]).kcal, 300)
  const quick = foodForLog(food("37克熟鸡胸肉", [original]))
  assert.ok(!quick.custom)
  assert.equal(food("熟鸡胸肉", [quick, original]).portion, "150g")
  const edited = manualFood(oneOff, original)
  const saved = entrySchema.parse({
    ...base("2026-12-21"),
    kind: "food",
    meal: "早餐",
    ...edited,
  })
  assert.ok(saved.kind === "food")
  assert.equal(saved.labelBasis?.portion, "150g")
  assert.equal(saved.kcal, 111)
  assert.equal(food(chicken, [saved]).kcal, 300)
  assert.equal(food("熟鸡胸肉", [saved]).portion, "150g")
  const replacement = manualFood({ ...oneOff, remember: true }, saved)
  assert.equal(replacement.labelBasis, undefined)
  assert.equal(food(chicken, [replacement]).kcal, 222)
  const serving = recall(replacement)
  const smaller = foodForLog(calculate({ ...serving, g: 25 }), replacement)
  assert.equal(smaller.kcal, 37)
  assert.equal(food("熟鸡胸肉", [smaller]).portion, "75g")
})

test("a new manual log accepts macros in any order and only a confirmed label becomes a reference", () => {
  let form = foodForm()
  form = change(form, { name: "自制餐盒" })
  form = change(form, { protein: "77", carbs: "50", fat: "10" })
  form = change(form, { portion: "0.25kg" })
  assert.equal(portionIssue(form), "")
  assert.equal(manualFood(form).kcal, 598)
  assert.ok(!manualFood(form).custom)
  const marked = manualFood({ ...form, remember: true })
  assert.equal(food("125克自制餐盒", [marked]).kcal, 299)
  const updated = change(change(foodForm(marked), { protein: "78" }), { portion: "125克" })
  assert.equal(manualFood(updated).protein, 39)
})

test("a personal label for multiple portions is not multiplied by the quantity twice", () => {
  for (const portion of ["2份", "半份", "2个", "2杯", "1小碗", "0.2kg", "100毫升"]) {
    const label = { name: "手作餐盒", portion, kcal: 250, protein: 22, fiber: 1, custom: true }
    assert.equal(food(portion + label.name, [label]).kcal, 250, portion)
  }
  const two = { name: "手作餐盒", portion: "2个", kcal: 250, protein: 22, fiber: 1, custom: true }
  assert.equal(food("一个手作餐盒", [two]).kcal, 125)
  assert.equal(parseFood("一碗手作餐盒", [two]).items.length, 0)
})
