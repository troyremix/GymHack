import test from "node:test"
import assert from "node:assert/strict"
import { calculate, parseFood, recall } from "../lib/nutrition"
import { understandMeal, suggestMeals } from "../lib/meals"
import { base, defaultPrefs, entrySchema, totals, type Food, type Of } from "../lib/model"
const at = "2026-12-23"
const items = (s: string) => parseFood(s).items.map(calculate)
test("breakfast and a branded protein flat white use one cup, never egg white", () => {
  for (const phrase of [
    "一个烧麦，一杯大杯星巴克高蛋白馥芮白",
    "一个烧卖一杯星巴克大杯高蛋白馥芮白PRO",
    "烧麦1个，星巴克一杯大杯冰高蛋白馥芮白",
    "1个糯米烧麦、一大杯星巴克热高蛋白馥芮白",
  ]) {
    const p = parseFood(phrase)
    assert.deepEqual(p.unknown, [], phrase)
    assert.deepEqual(
      p.items.map((i) => [i.food.name, i.g]),
      [
        ["糯米烧麦", 50],
        ["星巴克高蛋白馥芮白（大杯）", 473],
      ],
      phrase,
    )
    const list = p.items.map(calculate)
    assert.equal(totals(list).kcal, 370)
    assert.equal(totals(list).protein, 22.5)
    assert.deepEqual(
      list.map((i) => i.estimated),
      [true, true],
    )
    assert.equal(list[1].fat, undefined)
    assert.equal(list[1].carbs, undefined)
    assert.match(list[1].portion, /473ml/)
  }
})
test("cup count, sizes, explicit amount and distinct varieties", () => {
  const p = parseFood(
    "两杯中杯馥芮白，半杯超大杯拿铁，250ml星巴克大杯高蛋白拿铁，一杯热美式，虾仁烧卖2只，3个小笼包",
  )
  assert.deepEqual(p.unknown, [])
  assert.deepEqual(
    p.items.map((i) => i.g),
    [710, 296, 250, 250, 60, 90],
  )
  assert.equal(parseFood("一瓶高蛋白饮料").items.length, 0)
  assert.equal(parseFood("高蛋白质").items.length, 0)
  assert.equal(parseFood("两个蛋白").items[0].g, 66)
  assert.deepEqual(
    parseFood("一碗饭，两个茶叶蛋，一杯无糖豆浆").items.map((i) => i.g),
    [150, 100, 250],
  )
})
const history: Food[] = items("两个鸡蛋，一碗米饭，一杯牛奶").map((i) => ({
  ...base("2026-12-22"),
  kind: "food",
  meal: "早餐",
  ...i,
}))
test("relative meal edits preserve the original day and quantities", () => {
  const before = JSON.stringify(history)
  const edited = understandMeal("早餐和昨天一样，少一个鸡蛋", at, "午餐", history)
  assert.equal(edited.meal, "早餐")
  assert.deepEqual(
    edited.items.map((i) => i.g),
    [50, 150, 250],
  )
  const lunch = history.slice(1).map((f) => ({ ...f, date: at, meal: "午餐" as const }))
  const r = understandMeal("晚饭跟中午一样，饭减半，加个蛋。", at, "加餐", lunch)
  assert.deepEqual(r.unknown, [])
  assert.equal(r.meal, "晚餐")
  assert.deepEqual(
    r.items.map((i) => i.g),
    [75, 250, 50],
  )
  assert.equal(JSON.stringify(history), before)
  assert.equal(understandMeal("跟昨天晚饭一样", at, "早餐", history).items.length, 0)
  assert.ok(understandMeal("跟昨天早餐一样，去掉牛排", at, "早餐", history).unknown.length)
  assert.equal(understandMeal("昨天早餐一样，去掉鸡蛋", at, "午餐", history).items.length, 2)
})
test("named meals, custom label corrections and legacy entries keep missing macros unknown", () => {
  const recipe: Of<"recipe"> = {
    ...base(at),
    kind: "recipe",
    name: "健身餐",
    items: items("150克鸡胸肉，一碗米饭"),
  }
  assert.equal(entrySchema.safeParse(recipe).success, true)
  const r = understandMeal("还是老样子的健身餐，米饭减半", at, "晚餐", [], [recipe])
  assert.deepEqual(
    r.items.map((i) => i.g),
    [150, 75],
  )
  const label = { name: "手作餐盒", portion: "1份", protein: 25, kcal: 350, fiber: 5, custom: true }
  assert.equal(calculate(parseFood("两份手作餐盒", [label]).items[0]).kcal, 700)
  assert.equal(calculate(recall(label)).carbs, undefined)
  const coffee = { ...items("大杯星巴克高蛋白馥芮白")[0], kcal: 262, custom: true, estimated: false }
  assert.equal(calculate(parseFood("一杯星巴克大杯高蛋白馥芮白", [coffee]).items[0]).kcal, 262)
})
test("suggestions fit a calorie budget without recording a meal or recommending avoided foods", () => {
  const logged = { ...totals([]), kcal: 1850, protein: 95, fiber: 19 }
  const ideas = suggestMeals(defaultPrefs, logged, history, "奶、坚果、鸡蛋")
  assert.equal(ideas.length, 2)
  for (const idea of ideas) {
    assert.ok(idea.sum.kcal <= 350 && idea.sum.protein >= 25 && idea.sum.fiber >= 6)
    assert.doesNotMatch(idea.items.map((s) => s.food.name).join(), /奶|鸡蛋|水煮蛋|杏仁/)
  }
  assert.deepEqual(suggestMeals(defaultPrefs, { ...logged, kcal: 2199 }, []), [])
  assert.deepEqual(suggestMeals(defaultPrefs, { ...logged, protein: 130, fiber: 28 }, []), [])
  assert.equal(logged.kcal, 1850)
})

test("dictation with trailing sizes, temperature, explicit portion and parentheses", () => {
  for (const text of [
    "今早一个烧麦（65g），星巴克高蛋白馥芮白一大杯",
    "一个烧卖65克，星巴克的高蛋白馥芮白(大杯)",
    "1个烧麦65克，一杯星巴克高蛋白馥芮白，大杯，热的",
    "一个烧麦65克，星巴克高蛋白馥芮白一杯少冰",
    "一个烧麦65克，一杯大杯星巴克高蛋白馥芮白473ml",
  ]) {
    const p = parseFood(text)
    assert.deepEqual(p.unknown, [], text)
    assert.deepEqual(
      p.items.map((i) => i.g),
      [65, 473],
      text,
    )
  }
  const meal = parseFood("1个鸡蛋，1杯拿铁1杯牛奶")
  assert.deepEqual(
    meal.items.map((i) => i.g),
    [50, 473, 250],
  )
})
