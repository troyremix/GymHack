import test from "node:test"
import assert from "node:assert/strict"
import { calculate, parseFood, resolveQuantity } from "../lib/nutrition"
import { understandMeal } from "../lib/meals"
import { base, totals, type Food } from "../lib/model"

test("spoken alternatives never turn into double-digit counts", () => {
  for (const [text, choices, unit] of [
    ["两三个鸡蛋", [2, 3], "个"],
    ["鸡蛋一两个", [1, 2], "个"],
    ["三四个饺子", [3, 4], "个"],
    ["2-3个鸡蛋", [2, 3], "个"],
    ["鸡蛋 2 至 3 个", [2, 3], "个"],
    ["两个到三个鸡蛋", [2, 3], "个"],
    ["2或3个鸡蛋", [2, 3], "个"],
    ["十七八个饺子", [17, 18], "个"],
    ["一两碗米饭", [1, 2], "碗"],
    ["三四两牛肉", [3, 4], "两"],
    ["100～150克鸡胸肉", [100, 150], "克"],
    ["鸡胸肉100克到150克", [100, 150], "克"],
    ["两三百克鸡胸肉", [200, 300], "克"],
    ["一二百克牛肉", [100, 200], "克"],
    ["一百二三十克牛肉", [120, 130], "克"],
  ] as const) {
    const result = parseFood(text)
    assert.deepEqual(result.items, [], text)
    assert.deepEqual(result.unknown, [], text)
    assert.equal(result.pending.length, 1, text)
    assert.deepEqual(result.pending[0].choices, choices, text)
    assert.equal(result.pending[0].unit, unit, text)
  }
})

test("resolving a range affects only that item and accepts an explicit weight", () => {
  const result = parseFood("两三个鸡蛋一碗米饭三四个饺子，一杯牛奶，阿婆私房菜")
  assert.deepEqual(
    result.items.map((it) => it.g),
    [150, 250],
  )
  assert.deepEqual(result.unknown, ["阿婆私房菜"])
  const [eggs, dumplings] = result.pending
  assert.equal(eggs.phrase, "两三个鸡蛋")
  assert.equal(dumplings.phrase, "三四个饺子")
  assert.equal(resolveQuantity(eggs, 2)?.g, 100)
  assert.equal(resolveQuantity(dumplings, 4)?.g, 80)
  assert.equal(resolveQuantity(dumplings, 110, "克")?.g, 110)
  for (const n of [0, -1, NaN, Infinity, 12000]) assert.equal(resolveQuantity(eggs, n), undefined)
})

test("a serving of dumplings is not one dumpling, and explicit counts or weights take priority", () => {
  for (const text of ["一份饺子", "馄饨一份", "一份小笼包", "半份锅贴"]) {
    const result = parseFood(text)
    assert.deepEqual(result.items, [], text)
    assert.deepEqual(result.unknown, [], text)
    assert.equal(result.pending[0].unit, "个", text)
    assert.deepEqual(result.pending[0].choices, [], text)
  }
  const [pending] = parseFood("一份饺子").pending
  assert.equal(resolveQuantity(pending, 12)?.g, 240)
  assert.equal(resolveQuantity(pending, 150, "克")?.g, 150)
  for (const [text, grams] of [
    ["一个饺子", 20],
    ["饺子23个", 460],
    ["二十三个饺子", 460],
    ["一盘饺子", 240],
    ["一碗饺子", 200],
    ["一份饺子（约130克）", 130],
    ["一份饺子12个", 240],
    ["一份饺子10只", 200],
    ["一份12个饺子", 240],
    ["三四个饺子（约80克）", 80],
    ["饺子一份（10个）", 200],
    ["一笼小笼包", 240],
    ["一两米饭", 50],
    ["三两牛排", 150],
    ["两个半鸡蛋", 125],
    ["一百二十克牛肉", 120],
    ["我吃了三分之一盘小炒黄牛肉", 66.7],
    ["一份小炒黄牛肉", 200],
    ["三杯鸡150g", 150],
  ] as const) {
    const r = parseFood(text)
    assert.deepEqual(r.pending, [], text)
    assert.deepEqual(r.unknown, [], text)
    assert.deepEqual(
      r.items.map((it) => it.g),
      [grams],
      text,
    )
  }
})

test("clear meals keep their totals and adjustments never silently add ambiguous quantities", () => {
  const date = "2026-12-23"
  for (const [input, kcal] of [
    ["小炒黄牛肉，鸡肉", 551],
    ["150克熟鸡胸肉，100克西兰花，半碗米饭", 380],
    ["一个烧麦，一杯大杯星巴克高蛋白馥芮白", 370],
  ] as const) {
    const r = parseFood(input)
    assert.deepEqual(r.pending, [], input)
    assert.equal(totals(r.items.map(calculate)).kcal, kcal, input)
  }
  const history: Food[] = parseFood("四个鸡蛋，一杯牛奶").items.map((serving) => ({
    ...base("2026-12-22"),
    kind: "food",
    meal: "早餐",
    ...calculate(serving),
  }))
  const more = understandMeal("早餐和昨天一样，加两三个鸡蛋", date, "早餐", history)
  assert.deepEqual(
    more.items.map((it) => it.g),
    [200, 250],
  )
  assert.deepEqual(more.pending?.[0].choices, [2, 3])
  const fewer = understandMeal("早餐和昨天一样，少两三个鸡蛋", date, "早餐", history)
  assert.deepEqual(
    fewer.items.map((it) => it.g),
    [200, 250],
  )
  assert.match(fewer.unknown.join(""), /请核对/)
})
