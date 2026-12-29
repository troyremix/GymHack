import assert from "node:assert/strict"
import test from "node:test"
import { brandNames, menuFoods, menuSearch, stores } from "../lib/menus/catalog"
import { calculate, foodSuggestions, parseFood, resolveQuantity, lookupFood } from "../lib/nutrition"
import { understandMeal } from "../lib/meals"
import { entrySchema, base } from "../lib/model"

const order = (q: string) => {
  const result = understandMeal(q, "2026-12-29", "午餐", [])
  assert.deepEqual(result.unknown, [], q)
  assert.deepEqual(result.pending, [], q)
  assert.ok(result.items.length, q)
  return result.items
}
function one(q: string) {
  const result = order(q)
  assert.equal(result.length, 1, q)
  return result[0]
}
const energy = (q: string) => calculate(one(q)).kcal
const weights = (q: string) => order(q).map((s) => s.g)

test("every named serving round trips through the meal parser and the journal schema", () => {
  const seen = new Set<string>()
  for (const food of menuFoods) {
    assert.ok(!seen.has(food.name), food.name)
    seen.add(food.name)
    const item = one(food.name)
    assert.equal(item.food.name, food.name, food.name)
    assert.equal(item.g, food.grams, food.name)
    assert.equal(one(food.name + "半份").g, food.grams / 2, food.name)
    assert.equal(one("两份" + food.name).g, food.grams * 2, food.name)
    const log = calculate(item)
    assert.ok(log.estimated, food.name)
    assert.ok(food.basis, food.name)
    assert.ok(
      entrySchema.safeParse({ ...base("2026-12-29"), kind: "food", meal: "午餐", ...log }).success,
      food.name,
    )
    if (log.carbs !== undefined && log.fat !== undefined) {
      const fromMacros = (log.protein + log.carbs) * 4 + log.fat * 9
      assert.ok(Math.abs(log.kcal - fromMacros) < 32, food.name)
    }
  }
  assert.ok(seen.size >= 1000)
})
test("all eleven menus are browsable but a restaurant name alone is not a meal", () => {
  assert.equal(stores.length, 11)
  for (const name of stores) {
    const choices = menuSearch(name)
    assert.ok(choices.length >= 10, name)
    assert.equal(new Set(choices.map((f) => f.name)).size, choices.length)
    assert.equal(parseFood(name).items.length, 0, name)
    const hits = foodSuggestions(name, [], 160)
    assert.equal(hits.length, choices.length, name)
    assert.ok(hits.every((item) => item.food.name.startsWith(name)))
  }
  assert.ok(menuSearch("麦当劳").length >= 90)
  assert.ok(menuSearch("KFC").length >= 100)
  assert.ok(lookupFood("肯德基鸡").every((item) => item.name.startsWith("肯德基")))
  assert.ok(lookupFood("instashake").some((item) => item.name.includes("蛋白奶昔")))
  assert.equal(menuSearch("m记薯条").filter((f) => f.name.startsWith("麦当劳薯条")).length, 4)
  assert.ok(menuSearch("m记薯条").some((f) => f.name.includes("脆脆薯条")))
})
test("McDonald's China uses portion totals for each size, exact pack sizes and real zeroes", () => {
  assert.equal(energy("巨无霸"), 513)
  assert.equal(energy("麦当劳一份板烧鸡腿堡"), 391)
  assert.equal(energy("麦辣鸡腿堡"), 485)
  assert.equal(energy("麦当劳麦乐鸡"), 213)
  assert.equal(energy("4块麦乐鸡"), 170)
  assert.equal(energy("麦当劳一份麦乐鸡(4块)"), 170)
  assert.equal(energy("麦乐鸡10块"), 426)
  assert.equal(energy("麦乐鸡半份"), 106.5)
  assert.equal(energy("一对麦辣鸡翅"), 224)
  assert.equal(energy("麦辣鸡翅一只"), 112)
  assert.deepEqual(weights("麦当劳迷你薯条，麦当劳小薯，中薯、大薯"), [40, 79, 109, 143])
  assert.deepEqual(weights("麦当劳薯条(大)，小杯可乐，无糖可乐中杯，一大杯零度可乐"), [143, 326, 443, 642])
  assert.deepEqual(weights("麦当劳一个板烧鸡腿堡一份大薯条一杯可乐"), [192, 143, 443])
  assert.equal(energy("无糖麦当劳大杯可乐"), 0)
  assert.equal(energy("麦当劳 中杯 可口可乐"), 147)
  assert.deepEqual(weights("麦当劳巨无霸×2，薯条大份×1"), [440, 143])
})
test("KFC pieces, pairs and portions stay distinct and a range needs one choice", () => {
  assert.equal(energy("一个KFC香辣鸡腿堡"), 513)
  assert.equal(energy("kfc两块吮指原味鸡"), 484)
  assert.equal(energy("一份上校鸡块"), 225)
  assert.equal(energy("三块上校鸡块"), 135)
  assert.equal(energy("肯德基一对辣翅"), 212)
  assert.equal(energy("KFC 两对奥尔良烤翅"), 384)
  assert.equal(energy("肯德基1份蛋挞（6个）"), 1176)
  assert.deepEqual(weights("肯德基鸡米花小份、鸡米花中份、鸡米花大份"), [65, 100, 140])
  assert.deepEqual(weights("肯德基早餐 皮蛋瘦肉粥，油条，豆浆"), [320, 65, 300])
  assert.deepEqual(weights("肯德基一杯冰美式，土豆泥，老北京鸡肉卷"), [350, 100, 180])
  for (const q of ["肯德基两三块上校鸡块", "上校鸡块2到3块", "肯德基2块到3块上校鸡块"]) {
    const { items, pending, unknown } = parseFood(q)
    assert.equal(items.length, 0, q)
    assert.deepEqual(unknown, [], q)
    assert.deepEqual(pending[0].choices, [2, 3])
    assert.equal(calculate(resolveQuantity(pending[0], 3)!).kcal, 135)
  }
})
test("Lanzhou noodle sizes, extra beef and eggs keep their individual portions", () => {
  assert.deepEqual(weights("兰州拉面大碗加肉加蛋"), [650, 50, 50])
  assert.deepEqual(weights("兰州拉面一碗多加牛肉加蛋"), [500, 50, 50])
  assert.deepEqual(weights("兰州牛肉面 二细 加一份牛肉 加蛋"), [500, 50, 50])
  assert.deepEqual(weights("兰州拉面小碗加双份牛肉，一份酱牛肉"), [380, 100, 100])
  assert.deepEqual(weights("兰州拉面，不加牛肉"), [500])
  assert.deepEqual(weights("兰州拉面，牛肉一份"), [500, 100])
  assert.deepEqual(weights("兰州拉面店 大碗牛肉面二细加肉加蛋"), [650, 50, 50])
  assert.deepEqual(weights("兰州拉面一小碗、加肉、加个蛋"), [380, 50, 50])
  assert.deepEqual(weights("兰州拉面店牛肉炒饭，半份酱牛肉"), [400, 50])
  assert.deepEqual(weights("兰州牛肉面馆 炒拉面，凉拌黄瓜"), [420, 120])
  assert.deepEqual(weights("兰州拉面店半碗牛肉刀削面"), [260])
})

test("every menu spelling matches its own shop's default serving", () => {
  for (const shop of stores) {
    const brand = brandNames.match(shop.toLowerCase())!.value
    for (const food of menuSearch(shop)) {
      const dish = food.name
        .slice(shop.length)
        .replace(/（[^（）]*）$/, "")
        .toLowerCase()
      const product = brand.items.match(dish)!.value
      assert.equal(product.variants[0].food.name, food.name)
      for (const term of product.terms) {
        const query = shop + (shop === "Insta Shake" ? " " : "") + term
        const item = one(query)
        assert.equal(item.food.name, food.name, query)
        assert.equal(item.g, food.grams, query)
      }
    }
  }
})
test("shared hot pot and small dishes handle portions and individual pieces", () => {
  assert.deepEqual(weights("海底捞半份肥牛、虾滑半份、1勺麻酱"), [100, 75, 10])
  assert.deepEqual(weights("海底捞 一盘毛肚 2只鲜虾 3片肥牛 1碗番茄汤"), [150, 30, 45, 180])
  assert.deepEqual(weights("海底捞：捞派滑牛肉、两盘虾滑、半份小酥肉、两颗牛肉丸"), [200, 300, 90, 40])
  assert.deepEqual(weights("海底捞150克肥牛，毛肚100g，鸭肠半份"), [150, 100, 75])
  assert.deepEqual(weights("大米先生小炒肉+半碗米饭+蒸蛋"), [150, 90, 140])
  assert.deepEqual(weights("老乡鸡肥西老母鸡汤，葱油鸡，一碗米饭"), [300, 150, 180])
  assert.deepEqual(weights("老乡鸡一只卤鸡腿，半份鸡汁蒸蛋"), [65, 67.5])
})
test("coffee and tea preserve milk and fruit, adjusting only the estimated variable sugar", () => {
  assert.equal(energy("瑞幸大杯冰生椰拿铁不另外加糖"), 179)
  assert.equal(energy("瑞幸咖啡一杯冰生椰拿铁少冰"), 179)
  assert.equal(energy("两杯瑞幸橙C美式"), 244)
  assert.equal(energy("luckin coffee 苹果c美式"), 131)
  assert.equal(energy("瑞幸轻轻茉莉"), 95)
  assert.equal(energy("星巴克高蛋白馥芮白PRO"), 250)
  assert.equal(calculate(one("星巴克高蛋白馥芮白")).fat, undefined)
  assert.deepEqual(weights("starbucks 中杯抹茶拿铁、超大杯星巴克美式、小杯瑞幸拿铁"), [355, 592, 237])
  const full = calculate(one("霸王茶姬伯牙绝弦全糖"))
  const half = calculate(one("伯牙绝弦半糖"))
  const plain = calculate(one("霸王茶姬伯牙绝弦无糖"))
  assert.deepEqual([full.kcal, half.kcal, plain.kcal], [188, 156, 124])
  assert.equal(plain.protein, full.protein)
  assert.equal(plain.fat, full.fat)
  assert.equal(plain.carbs, 8)
  assert.equal(one("霸王茶姬的伯牙绝弦（大杯，三分糖，少冰）").g, 700)
  assert.equal(energy("一杯林里鸭屎香手打柠檬茶半糖"), 98)
  assert.equal(one("LINLEE 柠檬茶 1升 少冰").g, 1000)
  assert.equal(one("林里柠檬茶中杯").g, 500)
  assert.equal(energy("INSTA SHAKE 花生酱香蕉奶昔"), 427)
  assert.equal(energy("半杯instashake香蕉蛋白奶昔"), 166)
  assert.match(one("insta shake巧克力奶昔").food.basis!, /杯贴/)
})
test("brands are scoped, incomplete meals and negatives cannot become a full or double serving", () => {
  const orderItems = order("午餐麦当劳中薯，肯德基中薯，星巴克大杯美式，瑞幸橙C美式")
  assert.deepEqual(
    orderItems.map((s) => s.g),
    [109, 100, 473, 473],
  )
  assert.deepEqual(weights("麦当劳，巨无霸、中薯、零度可乐"), [220, 109, 443])
  assert.deepEqual(weights("KFC辣翅一对，两个蛋挞；一碗米饭"), [50, 100, 150])
  for (const q of [
    "没吃麦当劳巨无霸",
    "肯德基全家桶",
    "肯德基香辣鸡腿堡套餐",
    "麦当劳随心配",
    "麦当劳新品牛肉堡",
    "准备吃大米先生小炒肉",
    "霸王茶姬没喝伯牙绝弦",
    "海底捞番茄锅底",
    "insta shake",
    "瑞幸不存在的新口味",
  ]) {
    const result = parseFood(q)
    assert.equal(result.items.length, 0, q)
    assert.ok(result.unknown.length, q)
    assert.doesNotMatch(result.unknown.join(), /[\ue000-\uf8ff]/)
  }
  const mix = parseFood("一个鸡蛋，麦当劳巨无霸套餐")
  assert.equal(mix.items.length, 1)
  assert.equal(mix.unknown.length, 1)
  assert.equal(parseFood("\ue800\uf100\ue000").items.length, 0)
})

test("only explicit combo contents are split, ambiguous boxes need a real quantity", () => {
  assert.deepEqual(weights("麦当劳巨无霸套餐（中薯 + 零度可乐）"), [220, 109, 443])
  assert.deepEqual(weights("肯德基香辣鸡腿堡套餐（中薯和中可）"), [200, 100, 400])
  assert.deepEqual(weights("肯德基全家桶（2块原味鸡、1对烤翅、2个葡挞）"), [174, 80, 100])
  const box = parseFood("一盒肯德基蛋挞")
  assert.equal(box.items.length, 0)
  assert.equal(box.pending[0].unit, "个")
  assert.equal(resolveQuantity(box.pending[0], 6)!.g, 300)
  assert.equal(energy("肯德基蛋挞六只装"), 1176)
  assert.equal(energy("肯德基蛋挞一盒6个"), 1176)
  assert.deepEqual(weights("肯德基原味鸡（鸡腿）"), [85])
  assert.deepEqual(weights("兰州拉面 牛肉炒饭"), [400])
  assert.deepEqual(weights("星巴克浓缩咖啡"), [30])
  assert.ok(one("星巴克焦糖拿铁").food.name.includes("焦糖拿铁"))
})

test("restaurant headings keep the menu across a list and release it at a sentence boundary", () => {
  assert.deepEqual(weights("肯德基早餐，豆浆、油条、皮蛋瘦肉粥"), [300, 65, 320])
  assert.deepEqual(weights("海底捞午餐，半份肥牛，半份虾滑"), [100, 75])
  assert.deepEqual(weights("肯德基疯狂星期四，香辣鸡腿堡，蛋挞，辣翅"), [200, 50, 50])
  assert.deepEqual(weights("星巴克一大杯冰拿铁，1份可颂"), [473, 65])
  const coffees = order("星巴克，抹茶拿铁，馥芮白；一杯热美式")
  assert.ok(coffees.slice(0, 2).every((s) => s.food.name.startsWith("星巴克")))
  assert.equal(coffees[2].g, 250)
  assert.deepEqual(weights("瑞幸，椰云拿铁，冰美式"), [473, 473])
  assert.equal(energy("肯德基義式香草紙包雞"), 386)
  assert.equal(energy("肯德基两块卡啦脆鸡"), 472)
  assert.equal(energy("肯德基原味蛋塔"), 182)
  assert.equal(energy("肯德基整切西冷牛排150g"), 183)
})

test("spaces, quantities and size shorthand preserve the item each count belongs to", () => {
  assert.deepEqual(weights("麦当劳 巨无霸 中薯 零度可乐"), [220, 109, 443])
  assert.deepEqual(weights("麦当劳板烧中薯中可"), [192, 109, 443])
  assert.deepEqual(weights("麦当劳 巨无霸 两份中薯 一杯零度可乐"), [220, 218, 443])
  assert.deepEqual(weights("麦当劳巨无霸 两个鸡蛋"), [220, 100])
  assert.deepEqual(weights("肯德基 原味鸡 2个蛋挞"), [87, 100])
  assert.deepEqual(weights("肯德基 原味鸡两块 蛋挞"), [174, 50])
  assert.deepEqual(weights("肯德基 原味鸡两块 香辣鸡翅一对 蛋挞两个"), [174, 50, 100])
  assert.deepEqual(weights("大米先生 小炒肉 半碗米饭 蒸蛋"), [150, 90, 140])
  assert.equal(energy("麦乐鸡 4块"), 170)
})

test("a combo count applies to every component and unclear or skipped orders stay whole", () => {
  assert.deepEqual(weights("麦当劳随心配（麦乐鸡+可乐）"), [82, 443])
  assert.deepEqual(weights("两份肯德基香辣鸡腿堡套餐（中薯+中可）"), [400, 200, 800])
  assert.deepEqual(weights("麦当劳巨无霸套餐（大薯 + 大可）×2"), [440, 286, 1284])
  assert.deepEqual(weights("麦当劳2份巨无霸套餐（中薯+中可）"), [440, 218, 886])
  assert.deepEqual(weights("半份麦当劳巨无霸套餐（中薯+中可）"), [110, 54.5, 221.5])
  for (const q of [
    "没吃麦当劳巨无霸套餐（中薯+中可）",
    "没有点肯德基全家桶（原味鸡+烤翅）",
    "麦当劳巨无霸套餐（不要中薯+零度可乐）",
    "两份麦当劳巨无霸套餐（两份中薯+两杯可乐）",
    "麦当劳巨无霸套餐（未知新品+中可）",
    "两份麦当劳巨无霸套餐（中薯+中可）×2",
  ]) {
    const result = parseFood(q)
    assert.equal(result.items.length, 0, q)
    assert.equal(result.unknown.length, 1, q)
    assert.doesNotMatch(result.unknown[0], /[\ue000-\uf8ff]/)
  }
})
