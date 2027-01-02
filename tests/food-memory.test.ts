import test from "node:test"
import assert from "node:assert/strict"
import {
  aliasIssue,
  foodAliases,
  foodForLog,
  foodForm,
  manualFood,
  type LoggedFood,
} from "../lib/food-portion"
import { base, entrySchema } from "../lib/model"
import { calculate, foodSuggestions, parseFood, personalAliases } from "../lib/nutrition"

function one(q: string, history: LoggedFood[] = []) {
  const result = parseFood(q, history)
  assert.deepEqual(result.unknown, [], q)
  assert.deepEqual(result.pending, [], q)
  assert.equal(result.items.length, 1, q)
  return result.items[0]
}
const food = (q: string, history: LoggedFood[] = []) => calculate(one(q, history))

test("a repeated quantity unifies units and spelling, but a single edit and explicit input stay independent", () => {
  const first = food("180g熟鸡胸肉")
  const last = { ...first, portion: "0.18 kg" }
  const history = [food("75克鸡胸肉"), last, first]
  assert.equal(one("鸡胸肉", [first]).g, 150)
  for (const term of ["鸡胸", "鸡胸肉", "熟鸡胸肉", "鸡脯肉"]) {
    const s = one(term, history)
    assert.equal(s.g, 180)
    assert.equal(s.memory, "常用份量")
    assert.equal(calculate(s).kcal, 297)
  }
  assert.equal(one("半斤鸡胸肉", history).g, 250)
  assert.equal(one("120克鸡胸肉", history).g, 120)
  assert.equal(one("鸡胸肉两份", history).g, 300)
  assert.equal(one("生鸡胸肉", history).memory, undefined)
  assert.equal(one("鸡胸", history.slice(0, 2)).memory, undefined)
  assert.equal(one("鸡胸", []).g, 150)
})
test("history uses the mode over twelve recent quantities per food, ties favor newest", () => {
  const a = food("80克米饭"),
    b = food("170g米饭"),
    c = food("200克米饭")
  const mix = [a, b, c, b, c, a]
  assert.equal(one("白饭", mix).g, 80)
  assert.equal(one("米饭", [c, ...mix]).g, 200)
  assert.equal(one("米饭", [...mix, ...mix, ...Array(30).fill(c)]).g, 80)
  assert.equal(one("米饭", [a, { ...a, portion: "80ml" }]).g, 150)
  const counted = { ...food("两个鸡蛋"), portion: "2个" }
  assert.equal(one("鸡蛋", [counted, counted]).g, 100)
  assert.equal(one("一个水煮蛋", [counted, counted]).g, 50)
  const mismatched = { ...counted, portion: "2碗" }
  assert.equal(one("鸡蛋", [mismatched, mismatched]).g, 50)
  const snack = food("肯德基两个蛋挞")
  assert.equal(foodSuggestions("KFC", [snack, snack])[0].g, 100)
  assert.deepEqual(foodSuggestions("", [b, c, a, a, a, b])[0].food.name, "米饭")
})
test("an explicit nutrition label and a usual portion contribute different information", () => {
  const log = food("180克鸡胸肉")
  const label = {
    ...food("100克鸡胸肉"),
    kcal: 200,
    protein: 31,
    custom: true,
    aliases: ["午间鸡", "我的鸡肉"],
  }
  const history = [log, { ...log, kcal: 999 }, label]
  const before = structuredClone(history)
  assert.equal(food("午间鸡", history).kcal, 360)
  assert.equal(food("鸡脯肉", history).protein, 55.8)
  assert.equal(food("75g我的鸡肉", history).kcal, 150)
  assert.equal(food("100克鸡胸肉", history).kcal, 200)
  assert.equal(foodSuggestions("午间", history)[0].g, 180)
  assert.equal(foodForLog(food("午间鸡", history)).custom, undefined)
  assert.deepEqual(history, before)
})
test("personal drink aliases protect embedded product names and size, count or volume wins", () => {
  const label = {
    ...food("一杯瑞幸生椰拿铁"),
    kcal: 218,
    estimated: false,
    custom: true,
    aliases: ["早咖", "我的拿铁", "AM coffee"],
  }
  const history = [label]
  for (const term of [
    "早咖",
    "我的拿铁",
    "am coffee",
    "AM COFFEE",
    "生椰拿铁",
    "一杯瑞幸生椰拿铁",
    "大杯早咖",
  ]) {
    assert.equal(food(term, history).kcal, 218, term)
  }
  assert.equal(food("半杯我的拿铁", history).kcal, 109)
  assert.equal(food("早咖2杯", history).kcal, 436)
  assert.equal(food("236.5ml早咖", history).kcal, 109)
  assert.equal(one("中杯早咖", history).g, 355)
  assert.equal(one("中杯瑞幸生椰拿铁", history).memory, undefined)
  assert.equal(one("星巴克拿铁", history).memory, undefined)
  assert.equal(one("无糖瑞幸生椰拿铁", history).memory, "个人标签")
  const pair = parseFood("早咖，一个鸡蛋", history)
  assert.deepEqual(
    pair.items.map((s) => calculate(s).kcal),
    [218, 77.5],
  )
  assert.equal(parseFood("今天没喝早咖", history).items.length, 0)
  assert.equal(parseFood("早咖", []).items.length, 0)
  assert.equal(parseFood("am coffees", history).items.length, 0)
})
test("copies never change the original multi-serving label or re-register aliases", () => {
  const entry = {
    name: "两色烤饭团",
    kcal: 364,
    protein: 20,
    fiber: 3,
    portion: "2个",
    custom: true,
    aliases: ["双拼团"],
  }
  const log = foodForLog(
    { ...entry, portion: "1个", kcal: 182, protein: 10, fiber: 1.5 },
    entry,
    entry.aliases,
  )
  const parsed = entrySchema.parse({ ...base("2026-12-15"), kind: "food", meal: "加餐", ...log })
  assert.ok(parsed.kind === "food")
  assert.deepEqual(parsed.aliases, entry.aliases)
  assert.equal(food("一个双拼团", [parsed]).kcal, 182)
  assert.equal(food("双拼团", [parsed]).kcal, 364)
  assert.equal(food("两个双拼团", [parsed]).carbs, undefined)
  assert.equal(parseFood("一碗双拼团", [parsed]).items.length, 0)
  const copy = foodForLog(food("一个双拼团", [parsed]))
  assert.equal(copy.aliases, undefined)
  assert.equal(copy.labelBasis, undefined)
  assert.equal(personalAliases(entry.name, [copy, parsed])?.[0], "双拼团")
  const cleared = manualFood({ ...foodForm(parsed), aliasText: "" }, parsed)
  assert.deepEqual(cleared.aliases, [])
  assert.equal(parseFood("双拼团", [cleared, parsed]).items.length, 0)
})
test("one-off personal dishes can be reused without being promoted to a label", () => {
  const record = { name: "我的塔可碗", portion: "1份", kcal: 640, protein: 43, fiber: 8 }
  const half = one("半份我的塔可碗", [record])
  assert.equal(half.g, 0.5)
  assert.equal(calculate(half).kcal, 320)
  assert.equal(one("我的塔可碗", [record]).memory, "上次记录")
  assert.equal(food("我的塔可碗", [record]).custom, undefined)
  assert.equal(foodSuggestions("塔可", [record])[0].food.name, record.name)
})
test("personal labels apply only to the matching menu product, sugar and size", () => {
  const latte = { ...food("霸王茶姬中杯伯牙绝弦半糖"), kcal: 180, custom: true }
  assert.equal(food("伯牙绝弦五分糖", [latte]).kcal, 180)
  for (const q of ["大杯伯牙绝弦半糖", "伯牙绝弦", "伯牙绝弦三分糖", "伯牙绝弦无糖"])
    assert.equal(one(q, [latte]).memory, undefined, q)
  const cup = food("半杯瑞幸生椰拿铁")
  assert.equal(one("瑞幸生椰拿铁", [cup, cup]).g, 236.5)
  assert.equal(one("瑞幸大杯生椰拿铁", [cup, cup]).g, 473)
  assert.equal(one("瑞幸一杯生椰拿铁", [cup, cup]).g, 473)
})
test("alias validation is bounded and the journal still accepts legacy entries", () => {
  assert.deepEqual(foodAliases("早咖、早咖,  AM coffee；am coffee"), ["早咖", "am coffee"])
  for (const word of ["1份", "两碗面", "没吃晚饭", "不要加", "12", "m".repeat(25), "甲、乙、丙、丁、戊、己"])
    assert.ok(aliasIssue(word), word)
  assert.equal(aliasIssue("加班餐、早咖、Ｍｙ Bowl"), "")
  const legacy = { ...base("2026-12-15"), ...food("鸡蛋"), kind: "food", meal: "加餐" }
  assert.ok(entrySchema.safeParse(legacy).success)
  assert.equal(entrySchema.safeParse({ ...legacy, aliases: Array(6).fill("别名") }).success, false)
  const excluded = { ...legacy, name: "蛋白质补充", custom: true, aliases: ["补剂"] }
  assert.ok(!foodSuggestions("", [excluded]).some((s) => s.food.name === excluded.name))
})
test("per-serving packaged labels override built-in catalog serving size without affecting chain menus", () => {
  const oats = {
    name: "燕麦",
    portion: "1份 · 约30g",
    kcal: 114,
    protein: 4,
    fat: 2,
    carbs: 19,
    fiber: 3,
    custom: true,
  }
  assert.equal(one("燕麦", [oats]).g, 30)
  assert.equal(food("燕麦", [oats]).kcal, 114)
  assert.equal(one("燕麦 1份", [oats]).g, 30)
  assert.equal(food("燕麦 1份", [oats]).kcal, 114)
  assert.equal(one("半份燕麦", [oats]).g, 15)
  assert.equal(food("半份燕麦", [oats]).kcal, 57)
  assert.equal(food("45克燕麦", [oats]).kcal, 171)

  const milk = {
    name: "全脂牛奶",
    portion: "1份 · 约200ml",
    kcal: 130,
    protein: 6.4,
    fiber: 0,
    custom: true,
  }
  assert.equal(one("全脂牛奶 1份", [milk]).g, 200)
  assert.equal(food("全脂牛奶 1份", [milk]).kcal, 130)

  const latte = {
    ...food("一杯瑞幸生椰拿铁"),
    kcal: 218,
    estimated: false,
    custom: true,
  }
  assert.equal(one("瑞幸生椰拿铁 1杯", [latte]).g, 473)
  assert.equal(food("瑞幸生椰拿铁 1杯", [latte]).kcal, 218)

  // Count-unit catalog foods keep their native piece weight when queried by 个/片 while honoring 1份/半份.
  const dumplings = {
    name: "猪肉水饺",
    portion: "1份 · 约240g",
    kcal: 500,
    protein: 20,
    fiber: 2,
    custom: true,
  }
  assert.equal(one("猪肉水饺 1份", [dumplings]).g, 240)
  assert.equal(one("猪肉水饺 半份", [dumplings]).g, 120)
  assert.equal(one("猪肉水饺 6个", [dumplings]).g, 120)

  const egg = {
    name: "水煮蛋",
    portion: "1份 · 约120g",
    kcal: 180,
    protein: 15,
    fiber: 0,
    custom: true,
  }
  assert.equal(one("水煮蛋 1份", [egg]).g, 120)
  assert.equal(one("水煮蛋 1个", [egg]).g, 50)

  const bread = {
    name: "全麦面包",
    portion: "1份 · 约64g",
    kcal: 160,
    protein: 6,
    fiber: 4,
    custom: true,
  }
  assert.equal(one("全麦面包 1份", [bread]).g, 64)
  assert.equal(one("全麦面包 1片", [bread]).g, 32)
})
