import test from "node:test"
import assert from "node:assert/strict"
import { dishes, inferDish, pantry } from "../lib/cuisine"
import { calculate, canEstimate, estimatedServing, foods, lookupFood, parseFood } from "../lib/nutrition"
import { understandMeal } from "../lib/meals"
import { estimateQuestion, readEstimates } from "../lib/meal-paste"
import { base, entrySchema, totals } from "../lib/model"

function meal(s: string) {
  const parsed = parseFood(s)
  assert.deepEqual(parsed.unknown, [], s)
  return parsed.items
}

test("stir-fried yellow beef is a single cooked recipe, and generic chicken is not breast", () => {
  const list = meal("小炒黄牛肉，鸡肉")
  assert.deepEqual(
    list.map((it) => [it.food.name, it.g]),
    [
      ["小炒黄牛肉", 200],
      ["熟鸡肉（去皮）", 100],
    ],
  )
  assert.equal(list[1].food.id, 171054)
  const items = list.map(calculate)
  assert.ok(items[0].estimated)
  assert.equal(items[0].kcal, 361)
  assert.equal(items[1].protein, 28.9)
  assert.equal(totals(items).kcal, 551)
  assert.equal(totals(items).protein, 62.9)
  assert.equal(lookupFood("鸡肉")[0].name, items[1].name)
  assert.equal(lookupFood("小炒黄牛肉")[0].name, items[0].name)
  assert.deepEqual(
    meal("100克鸡肉，鸡肉（生重）100克，带皮鸡肉100克，100克鸡胸肉").map((i) => calculate(i).kcal),
    [190, 119, 239, 165],
  )
})

test("spoken measurements include shared dishes, piece counts, precise weights and half portions", () => {
  const cases: [string, number[]][] = [
    ["今天午饭我点了一份小炒黄牛肉和150克鸡肉", [200, 150]],
    ["半盘小炒黄牛肉，鸡肉一百五十克，一小碗米饭", [100, 150, 105]],
    ["一大盘小炒黄牛肉加半碗饭", [300, 75]],
    ["鸡肉两块，三片牛肉，炒肉一碟", [60, 45, 190]],
    ["鸡肉半斤，牛肉二两，鸡蛋两个", [250, 100, 100]],
    ["一份小炒黄牛肉（约130克），鸡肉100g米饭150克", [130, 100, 150]],
    ["一盘饺子，半碗馄饨，一串羊肉串", [240, 100, 35]],
    ["三杯鸡150g，一个大盘鸡，鸡肉炒饭加个蛋", [150, 230, 280, 50]],
    ["吃了一半小炒黄牛肉，一点五份鸡肉，1/2碗米饭", [100, 150, 75]],
    ["小炒黄牛肉一盘（吃了一半），三分之一盘小炒黄牛肉", [100, 66.7]],
  ]
  for (const [s, expected] of cases)
    assert.deepEqual(
      meal(s).map((i) => i.g),
      expected,
      s,
    )
  const r = understandMeal("晚餐小炒黄牛肉和鸡肉", "2026-12-28", "午餐", [])
  assert.equal(r.meal, "晚餐")
  assert.equal(r.items.length, 2)
  assert.equal(understandMeal("和风鸡肉沙拉", "2026-12-28", "午餐", []).items.length, 1)
})

test("a comparable dish can supply an estimate without counting its ingredients twice", () => {
  for (const s of [
    "酸萝卜炒黄牛肉",
    "香菜爆炒黄牛肉",
    "黄瓜炒鸡丁",
    "酸辣手撕包菜",
    "青笋炒牛肉",
    "番茄鸡蛋炒面",
  ]) {
    const r = meal("半盘" + s)
    assert.equal(r.length, 1, s)
    assert.equal(r[0].food.name, s)
    assert.ok(r[0].food.basis, s)
    assert.ok(calculate(r[0]).estimated)
    assert.equal(r[0].g, r[0].food.grams / 2)
    assert.equal(inferDish(s)?.basis, r[0].food.basis)
  }
  const [normal, light, rich] = meal("小炒黄牛肉，少油小炒黄牛肉，小炒黄牛肉（多油）").map(calculate)
  assert.ok(light.kcal < normal.kcal && rich.kcal > normal.kcal)
  assert.equal(light.protein, normal.protein)
  assert.equal(light.fiber, normal.fiber)
  assert.ok(light.fat && light.fat > 0)
  assert.equal(meal("一份小炒黄牛肉盖饭").length, 1)
  assert.equal(meal("一份鸡肉配米饭").length, 2)
  assert.equal(meal("两个三文鱼寿司")[0].g, 64)
  assert.equal(meal("一杯无糖可乐")[0].food.measure, "ml")
})

test("unknown dishes and invalid amounts stay unresolved and cannot log an apple from a phone", () => {
  for (const s of [
    "苹果手机",
    "一瓶高蛋白饮料",
    "蛋白质25克",
    "没吃鸡肉",
    "想吃小炒黄牛肉",
    "我不喝牛奶",
    "请问这碗饭多少热量",
    "未知私房餐",
    "-100克鸡肉",
    "0克鸡肉",
    "20000克鸡肉",
  ]) {
    const r = parseFood(s)
    assert.equal(r.items.length, 0, s)
    assert.ok(r.unknown.length, s)
  }
  const r = parseFood("小炒黄牛肉，半份阿婆私房菜，鸡肉")
  assert.deepEqual(r.unknown, ["半份阿婆私房菜"])
  assert.equal(r.items.length, 2)
  assert.ok(canEstimate(r.unknown))
  assert.equal(canEstimate(["没吃鸡肉"]), false)
  const text = estimateQuestion(r.unknown)
  assert.ok(text.includes("半份阿婆私房菜"))
  assert.doesNotMatch(text, /黄牛肉|鸡肉/)
})

test("pantry data and recipe families are positive servings with finite, nonnegative nutrients", () => {
  assert.equal(pantry.length, 604)
  assert.ok(dishes.length > 2000)
  assert.equal(new Set(dishes.map((f) => f.name)).size, dishes.length)
  for (const f of [...foods, ...pantry, ...dishes]) {
    assert.ok(f.grams > 0 && f.name.trim(), f.name)
    for (const n of [f.protein, f.kcal, f.fiber, f.carbs, f.fat])
      assert.ok(n !== undefined && Number.isFinite(n) && n >= 0, f.name)
    assert.ok(f.fiber <= f.carbs! + 1, f.name)
  }
  assert.ok(dishes.every((f) => f.estimated))
})

const reply = "GH|阿婆私房菜|200g|350|22|25|18|3"
test("pasted estimates are whole portions, can be scaled, and saved corrections take priority", () => {
  const imported = readEstimates(reply + "\nGH|芋泥鲜奶|350ml|210|7|32|6|1.5")
  assert.ok(imported?.items)
  const [a, b] = imported.items
  assert.deepEqual(a, {
    name: "阿婆私房菜",
    portion: "200g",
    kcal: 350,
    protein: 22,
    carbs: 25,
    fat: 18,
    fiber: 3,
    estimated: true,
    custom: true,
  })
  assert.equal(b.portion, "350ml")
  assert.ok(entrySchema.safeParse({ ...base("2026-12-28"), kind: "food", meal: "午餐", ...a }).success)
  assert.equal(calculate(parseFood(a.name, [a]).items[0]).kcal, 350)
  assert.equal(calculate(parseFood("100克" + a.name, [a]).items[0]).kcal, 175)
  const corrected = { ...a, name: "小炒黄牛肉", estimated: false }
  assert.equal(calculate(parseFood("小炒黄牛肉100g", [corrected]).items[0]).kcal, 175)
  assert.equal(calculate(parseFood("小炒黄牛肉", [corrected]).items[0]).estimated, false)
  assert.equal(calculate(parseFood("阿婆私房菜150克", [a]).items[0]).fiber, 2.3)
})

test("explicit table headings are used regardless of order, totals and code fences are skipped", () => {
  const table = [
    "| 菜名 | 份量 | 热量 | 蛋白质 | 膳食纤维 | 脂肪 | 碳水 |",
    "|---|---|---|---|---|---|---|",
    "| 阿婆私房菜 | 200 克 | 350 千卡 | 22g | 3 g | 18 | 25 |",
    "| 合计 | — | 350 | 22 | 3 | 18 | 25 |",
  ].join("\n")
  assert.deepEqual(readEstimates(table), readEstimates(reply))
  assert.deepEqual(readEstimates(["```text", reply, "```"].join("\n")), readEstimates(reply))
  assert.equal(readEstimates("鸡肉，100g小炒黄牛肉"), null)
  for (const bad of [
    "GH|坏菜|1g|600|1|2|3|4",
    "GH|无名|200g|350|-22|25|18|3",
    "GH|无名|200g|350|22|2|18|40",
    "GH|坏菜|200g|900|22|25|18|3",
    reply + "\nGH|残缺|50g|10",
    reply + "\n" + reply,
    "GH|合计|200g|350|22|25|18|3",
    table.replace("热量", "每100克热量"),
    "GH|无名|1.0ml|NaN|0|0|0|0",
  ]) {
    assert.ok(readEstimates(bad)?.error, bad)
  }
})

test("a remembered pasted total corresponds to the stated quantity, not always one serving", () => {
  const item = readEstimates(reply)?.items?.[0]
  assert.ok(item)
  for (const [order, whole] of [
    ["半份阿婆私房菜", 400],
    ["两份阿婆私房菜", 100],
    ["阿婆私房菜2个", 100],
    ["一小碗阿婆私房菜", 285.7],
  ] as const) {
    const saved = calculate(estimatedServing(item, order))
    const again = parseFood(order, [saved])
    assert.deepEqual(again.unknown, [])
    assert.equal(again.items[0].g, 200, order)
    assert.equal(calculate(again.items[0]).kcal, 350)
    assert.equal(parseFood("一份阿婆私房菜", [saved]).items[0].g, whole)
    assert.equal(parseFood("50克阿婆私房菜", [saved]).items[0].g, 50)
  }
})

test("dictation separates unrecognized items without splitting measurements inside names", () => {
  const first = parseFood("一份小炒黄牛肉一份阿婆私房菜一碗米饭")
  assert.deepEqual(first.unknown, ["一份阿婆私房菜"])
  assert.deepEqual(
    first.items.map((s) => s.g),
    [200, 150],
  )
  const last = parseFood("鸡肉150克阿婆私房菜160克")
  assert.deepEqual(last.unknown, ["阿婆私房菜160克"])
  assert.equal(last.items[0].g, 150)
  assert.deepEqual(
    meal("一份农家一碗香一杯茶百道奶茶一份三杯鸡").map((s) => s.g),
    [190, 500, 130],
  )
  assert.equal(meal("蔬菜沙拉")[0].food.name, "蔬菜沙拉")
  assert.equal(meal("一碗牛肉面不喝汤")[0].g, 260)
  assert.deepEqual(
    meal("鱼香肉丝加蛋炒饭").map((s) => s.food.name),
    ["鱼香肉丝", "蛋炒饭"],
  )
})
