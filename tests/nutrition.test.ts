import test from "node:test"
import assert from "node:assert/strict"
import { calculate, foods, parseFood, nutritionNotes } from "../lib/nutrition"
import { totals, defaultPrefs } from "../lib/model"

test("USDA table has macros for every local food", () => {
  assert.ok(foods.length > 140)
  assert.ok(foods.every((f) => f.kcal >= 0 && f.fiber >= 0 && f.protein >= 0 && f.grams > 0 && f.id > 0))
})
test("servings work on either side of names and across speech punctuation", () => {
  const parsed = parseFood("早上吃了两个鸡蛋，一杯牛奶，米饭半碗，熟鸡胸肉150克，西兰花100g")
  assert.deepEqual(parsed.unknown, [])
  assert.deepEqual(
    parsed.items.map((i) => i.g),
    [100, 250, 75, 150, 100],
  )
  const meal = totals(parsed.items.map(calculate))
  assert.equal(meal.kcal, 155 + 152.5 + 97.5 + 247.5 + 35)
  assert.ok(meal.protein > 71 && meal.protein < 72)
  assert.ok(Math.abs(meal.fiber - 3.6) < 0.001)
  const mixed = parseFood("鸡蛋2个牛奶250ml 150克鸡胸肉")
  assert.deepEqual(
    mixed.items.map((i) => i.g),
    [100, 250, 150],
  )
  assert.deepEqual(
    parseFood("两个鸡蛋一根香蕉一勺蛋白粉").items.map((i) => i.g),
    [100, 118, 30],
  )
  assert.deepEqual(
    parseFood("100g chicken breast, 1 banana").items.map((i) => i.g),
    [100, 118],
  )
})
test("cooked vs raw; amount varies by common measure; labels preserve uncertainty", () => {
  const p = parseFood("一百五十克生鸡胸肉，三文鱼150g，2片全麦面包，0.5kg红薯，半个牛油果")
  assert.deepEqual(
    p.items.map((i) => i.g),
    [150, 150, 64, 500, 70],
  )
  assert.match(calculate(p.items[2]).portion, /约64g/)
  assert.notEqual(calculate(p.items[0]).kcal, calculate(parseFood("150克熟鸡胸肉").items[0]).kcal)
  assert.match(calculate(parseFood("米饭").items[0]).portion, /约150g/)
  const soup = parseFood("羊肉泡馍一碗，鸡蛋")
  assert.deepEqual(soup.unknown, [])
  assert.deepEqual(
    soup.items.map((i) => i.g),
    [480, 50],
  )
  assert.deepEqual(parseFood("未知私房餐一碗，鸡蛋").unknown, ["未知私房餐一碗"])
  assert.equal(parseFood("三文鱼150克").items[0].food.id, 175168)
  assert.equal(parseFood("0克鸡肉，鸡蛋0g").items.length, 0)
})
test("personalized nutrition messages", () => {
  assert.equal(nutritionNotes({ kcal: 2300, protein: 100, fiber: 10 }, defaultPrefs).length, 3)
  assert.match(nutritionNotes({ kcal: 2200, protein: 120, fiber: 25 }, defaultPrefs)[0], /达到/)
})
test("mixed portions and whey names do not silently duplicate foods", () => {
  const p = parseFood("一两牛肉，三两牛排，半两坚果，两个半鸡蛋，一碗半米饭，一杯半牛奶，一勺乳清蛋白")
  assert.deepEqual(
    p.items.map((i) => i.g),
    [50, 150, 25, 125, 225, 375, 30],
  )
  assert.equal(parseFood("蛋白质25克").items.length, 0)
  assert.equal(parseFood("两个蛋白").items[0].g, 66)
  assert.equal(parseFood("两百克牛排").items[0].g, 200)
})
