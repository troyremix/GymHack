import test from "node:test"
import assert from "node:assert/strict"
import { base, entrySchema } from "../lib/model"
import { calculate, foodSuggestions, parseFood } from "../lib/nutrition"
import {
  KJ_PER_KCAL,
  applyParsedLabel,
  buildLabelLog,
  calculateLabel,
  emptyLabelDraft,
  kjToKcal,
  parseNutritionLabel,
  quickAmountsFor,
  switchLabelBasis,
} from "../lib/nutrition-label"

test("converts kJ to kcal using 4.184 and previews per-100g calories without eaten amount", () => {
  assert.equal(KJ_PER_KCAL, 4.184)
  assert.equal(kjToKcal(2862), 684)
  assert.equal(kjToKcal(0), 0)

  const draft = {
    ...emptyLabelDraft(),
    energy: "2862",
    protein: "15.0",
    fat: "63.4",
    carbs: "12.6",
    fiber: "5.9",
  }
  const calc = calculateLabel(draft)
  assert.equal(calc.basisKcal, 684)
  assert.equal(calc.basisSource, "energy")
  assert.equal(calc.basisCaption, "每 100 克")
  assert.equal(calc.eatenItem, undefined)
  assert.equal(calc.issue, "")
})

test("scales actual eaten weight accurately and saves personal label without defaulting bare name to 100g", () => {
  const draft = {
    ...emptyLabelDraft(),
    name: "原味核桃仁",
    energy: "2862",
    protein: "15.0",
    fat: "63.4",
    carbs: "12.6",
    fiber: "5.9",
    eaten: "30",
  }
  const calc = calculateLabel(draft)
  assert.equal(calc.factor, 0.3)
  assert.deepEqual(calc.eatenItem, {
    name: "原味核桃仁",
    portion: "30g",
    kcal: 205.2,
    protein: 4.5,
    fat: 19.02,
    carbs: 3.78,
    fiber: 1.77,
  })

  const built = buildLabelLog(draft, true, "罐装核桃、早间坚果")
  assert.equal(built.issue, undefined)
  assert.ok(built.item)
  assert.equal(built.item.custom, true)
  assert.equal(built.item.labelBasis, undefined)
  assert.deepEqual(built.item.aliases, ["罐装核桃", "早间坚果"])

  const saved = entrySchema.parse({
    ...base("2027-01-02"),
    kind: "food",
    meal: "加餐",
    ...built.item,
  })
  assert.equal(saved.kind, "food")

  // Bare name and frequent food chip must default to 30g eaten, never 100g (684 kcal).
  const bare = parseFood("原味核桃仁", [saved])
  assert.equal(bare.items.length, 1)
  assert.equal(bare.items[0].g, 30)
  assert.equal(calculate(bare.items[0]).kcal, 205.2)
  assert.equal(foodSuggestions("", [saved])[0].g, 30)

  // Explicit weight scales back to exact package label density.
  const per100 = calculate(parseFood("罐装核桃 100克", [saved]).items[0])
  assert.equal(per100.kcal, 684)
  assert.equal(per100.protein, 15)
  assert.equal(per100.fat, 63.4)
  assert.equal(per100.carbs, 12.6)
  assert.equal(per100.fiber, 5.9)

  // Unchecked personal label saves as ordinary entry without custom flag or aliases.
  const ordinary = buildLabelLog(draft, false, "罐装核桃")
  assert.ok(ordinary.item)
  assert.equal(ordinary.item.custom, undefined)
  assert.equal(ordinary.item.aliases, undefined)
})

test("supports zero-kcal packaged drinks, kcal unit toggle, and macro fallback", () => {
  const tea = {
    ...switchLabelBasis(emptyLabelDraft(), "每100毫升"),
    name: "无糖乌龙茶",
    energy: "0",
    eaten: "500",
  }
  const builtTea = buildLabelLog(tea, true, "")
  assert.equal(builtTea.issue, undefined)
  assert.deepEqual(builtTea.item, {
    name: "无糖乌龙茶",
    portion: "500ml",
    kcal: 0,
    protein: 0,
    fiber: 0,
    carbs: undefined,
    fat: undefined,
    custom: true,
    labelBasis: undefined,
  })

  const imported = {
    ...emptyLabelDraft(),
    name: "蛋白威化",
    energy: "450",
    energyUnit: "千卡" as const,
    eaten: "50",
  }
  const calcImported = calculateLabel(imported)
  assert.equal(calcImported.basisKcal, 450)
  assert.equal(calcImported.eatenItem?.kcal, 225)

  const macroOnly = {
    ...emptyLabelDraft(),
    name: "鸡胸肉丸",
    protein: "20",
    carbs: "30",
    fat: "10",
    eaten: "100",
  }
  const calcMacros = calculateLabel(macroOnly)
  assert.equal(calcMacros.basisKcal, 290)
  assert.equal(calcMacros.basisSource, "macros")
  assert.equal(calcMacros.eatenItem?.kcal, 290)
})

test("supports per-serving basis with and without net weight and switches basis safely", () => {
  const start = emptyLabelDraft()
  assert.equal(start.basis, "每100克")
  assert.equal(start.eaten, "")
  assert.equal(start.eatenUnit, "g")
  assert.deepEqual(
    quickAmountsFor(start).map((x) => x.label),
    ["20g", "30g", "50g", "100g"],
  )

  const perServing = switchLabelBasis(start, "每份")
  assert.equal(perServing.eaten, "1")
  assert.equal(perServing.eatenUnit, "份")
  assert.deepEqual(
    quickAmountsFor(perServing).map((x) => x.label),
    ["0.5份", "1份", "1.5份", "2份"],
  )

  // Switching back to per-100g must clear the default "1" from per-serving.
  const backTo100g = switchLabelBasis(perServing, "每100克")
  assert.equal(backTo100g.eaten, "")
  assert.equal(backTo100g.eatenUnit, "g")

  // Per-serving without net weight.
  const bar = {
    ...perServing,
    name: "黑巧蛋白棒",
    energy: "837",
    protein: "20",
    fat: "7",
    carbs: "15",
    fiber: "5",
    eaten: "1",
  }
  assert.equal(calculateLabel(bar).eatenItem?.portion, "1份")
  assert.equal(calculateLabel(bar).eatenItem?.kcal, 200)

  // Per-serving with 30g net weight: eating by serving vs eating by grams.
  const oats = {
    ...perServing,
    name: "原味燕麦",
    servingSize: "30",
    servingUnit: "g" as const,
    energy: "480",
    protein: "4",
    fat: "2",
    carbs: "19",
    fiber: "3",
    eaten: "1",
  }
  assert.equal(calculateLabel(oats).basisCaption, "每份（30g）")
  assert.equal(calculateLabel(oats).eatenItem?.portion, "1份 · 约30g")
  assert.equal(calculateLabel({ ...oats, eaten: "0.5" }).eatenItem?.portion, "0.5份 · 约15g")

  const oatsByGrams = { ...oats, eatenUnit: "g" as const, eaten: "45" }
  const calcByGrams = calculateLabel(oatsByGrams)
  assert.equal(calcByGrams.factor, 1.5)
  assert.equal(calcByGrams.eatenItem?.portion, "45g")
  assert.equal(calcByGrams.eatenItem?.protein, 6)
})

test("remembering a partial serving keeps both the actual intake and the package serving size", () => {
  for (const [name, unit, size] of [
    ["燕麦", "g", 30],
    ["手作坚果仁", "g", 30],
    ["全脂牛奶", "ml", 250],
  ] as const) {
    const draft = {
      ...switchLabelBasis(emptyLabelDraft(), "每份"),
      name,
      servingSize: String(size),
      servingUnit: unit,
      energy: "120",
      energyUnit: "千卡" as const,
      protein: "6",
    }
    for (const eatenUnit of [unit, "份"] as const) {
      const eaten = eatenUnit === "份" ? "0.25" : String(size / 4)
      const log = buildLabelLog({ ...draft, eaten, eatenUnit }, true, "今日加餐品")
      const entry = entrySchema.parse({ ...base("2027-01-02"), kind: "food", meal: "加餐", ...log.item })
      assert.ok(entry.kind === "food")
      assert.equal(entry.kcal, 30)
      assert.equal(entry.portion, (eatenUnit === "份" ? "0.25份 · 约" : "") + size / 4 + unit)
      const history = [entry]
      assert.equal(foodSuggestions("", history)[0].g, size / 4)
      for (const [input, fraction] of [
        [name, 0.25],
        ["今日加餐品 1份", 1],
        ["半份" + name, 0.5],
      ] as const) {
        const serving = parseFood(input, history).items[0]
        assert.equal(serving.g, size * fraction, input)
        assert.equal(calculate(serving).kcal, 120 * fraction)
        assert.equal(calculate(serving).protein, 6 * fraction)
      }
    }
  }
})

test("quarter servings without net weight remain quarters on explicit recall", () => {
  const draft = {
    ...switchLabelBasis(emptyLabelDraft(), "每份"),
    name: "自制能量棒",
    energy: "200",
    energyUnit: "千卡" as const,
    eaten: "0.25",
  }
  const log = buildLabelLog(draft, true, "")
  assert.ok(log.item)
  const serving = calculate(parseFood("自制能量棒 0.25份", [log.item]).items[0])
  assert.equal(serving.portion, "0.25份")
  assert.equal(serving.kcal, 50)
})

test("rejects missing required fields, bad aliases, and out-of-range totals", () => {
  const baseValid = {
    ...emptyLabelDraft(),
    name: "核桃仁",
    energy: "2862",
    eaten: "30",
  }
  assert.ok(buildLabelLog({ ...baseValid, name: "   " }, true, "").issue)
  assert.ok(buildLabelLog({ ...baseValid, eaten: "" }, true, "").issue)
  assert.ok(buildLabelLog({ ...baseValid, eaten: "0" }, true, "").issue)
  assert.ok(buildLabelLog({ ...baseValid, eaten: "10001" }, true, "").issue)
  assert.ok(buildLabelLog({ ...baseValid, energy: "" }, true, "").issue)
  assert.ok(buildLabelLog(baseValid, true, "2杯").issue)
  assert.ok(buildLabelLog({ ...baseValid, energy: "999999", eaten: "500" }, true, "").issue)

  const missingServingSize = {
    ...switchLabelBasis(emptyLabelDraft(), "每份"),
    name: "燕麦",
    energy: "480",
    eatenUnit: "g" as const,
    eaten: "45",
  }
  assert.ok(buildLabelLog(missingServingSize, true, "").issue)
})

test("parses row-order 12-row walnut nutrition table and ignores sub-fats, sugars, minerals and NRV%", () => {
  const rowText = `
营养成分表
项目 每100克 NRV%
能量 2862千焦 34%
蛋白质 15.0克 25%
脂肪 63.4克 106%
-饱和脂肪 5.5克 28%
-ω-3多不饱和脂肪酸 6860毫克
碳水化合物 12.6克 4%
-糖 3.7克
膳食纤维 5.9克 24%
钠 0毫克 0%
钾 388毫克 19%
镁 190毫克 63%
锌 2.96毫克 27%
`
  const parsed = parseNutritionLabel(rowText)
  assert.equal(parsed.basis, "每100克")
  assert.equal(parsed.energy, "2862")
  assert.equal(parsed.energyUnit, "千焦")
  assert.equal(parsed.protein, "15.0")
  assert.equal(parsed.fat, "63.4")
  assert.equal(parsed.carbs, "12.6")
  assert.equal(parsed.fiber, "5.9")
  assert.equal(parsed.matched.length, 6)
})

test("parses column-order iOS Live Text dump of 12-row walnut table without shifting indices", () => {
  const colText = `
营养成分表
项目
能量
蛋白质
脂肪
-饱和脂肪
-ω-3多不饱和脂肪酸
碳水化合物
-糖
膳食纤维
钠
钾
镁
锌
每100克
2862千焦
15.0克
63.4克
5.5克
6860毫克
12.6克
3.7克
5.9克
0毫克
388毫克
190毫克
2.96毫克
NRV%
34%
25%
106%
28%
4%
24%
0%
19%
63%
27%
`
  const parsed = parseNutritionLabel(colText)
  assert.equal(parsed.basis, "每100克")
  assert.equal(parsed.energy, "2862")
  assert.equal(parsed.energyUnit, "千焦")
  assert.equal(parsed.protein, "15.0")
  assert.equal(parsed.fat, "63.4")
  assert.equal(parsed.carbs, "12.6")
  assert.equal(parsed.fiber, "5.9")
})

test("parses basis variants including per-100ml, per-serving with net weight, and arbitrary per-Xg", () => {
  const drink = parseNutritionLabel(
    "项目 每100毫升 NRV%\n能量 0千焦 0%\n蛋白质 0克 0%\n脂肪 0克 0%\n碳水化合物 0克 0%",
  )
  assert.equal(drink.basis, "每100毫升")
  assert.equal(drink.energy, "0")
  assert.equal(drink.energyUnit, "千焦")

  const servingInline = parseNutritionLabel("营养成分表\n项目 每份(30克) NRV%\n能量 480 kJ 6%\n蛋白质 4.0 g")
  assert.equal(servingInline.basis, "每份")
  assert.equal(servingInline.servingSize, "30")
  assert.equal(servingInline.servingUnit, "g")
  assert.equal(servingInline.energy, "480")

  const servingMl = parseNutritionLabel("每份 250 ml\n能量 650千焦\n蛋白质 8.2克")
  assert.equal(servingMl.basis, "每份")
  assert.equal(servingMl.servingSize, "250")
  assert.equal(servingMl.servingUnit, "ml")

  const arbitrary = parseNutritionLabel("项目 每40克 NRV%\n能量 680千焦 8%\n碳水化合物 26克 9%")
  assert.equal(arbitrary.basis, "每份")
  assert.equal(arbitrary.servingSize, "40")
  assert.equal(arbitrary.servingUnit, "g")

  const multiline = parseNutritionLabel("项目\n每份\n(35克)\n能量 520千焦\n脂肪 6克")
  assert.equal(multiline.basis, "每份")
  assert.equal(multiline.servingSize, "35")
  assert.equal(multiline.servingUnit, "g")

  const bareServing = parseNutritionLabel("项目 每份 NRV%\n能量 210千卡\n蛋白质 18克")
  assert.equal(bareServing.basis, "每份")
  assert.equal(bareServing.servingSize, undefined)
  assert.equal(bareServing.energy, "210")
  assert.equal(bareServing.energyUnit, "千卡")
})

test("handles dual energy units, full-width OCR, sub-nutrient noise, and percentage-only lines", () => {
  const dual1 = parseNutritionLabel("能量 2862千焦(684千卡) 34%\n蛋白质 15 . 0 克 25%")
  assert.equal(dual1.energy, "2862")
  assert.equal(dual1.energyUnit, "千焦")
  assert.equal(dual1.protein, "15.0")

  const dual2 = parseNutritionLabel("能量 684kcal / 2862kJ\n膳食纤维 500毫克")
  assert.equal(dual2.energy, "2862")
  assert.equal(dual2.energyUnit, "千焦")
  assert.equal(dual2.fiber, "0.5")

  const noisy = parseNutritionLabel(`
能量　１２３４千焦　１５％
蛋白质 25%
饱和脂肪 5.5克
反式脂肪酸 0克
单不饱和脂肪 10克
脂肪 18.2克 30%
总糖 3.7克
添加糖 2克
钠 120毫克
`)
  assert.equal(noisy.energy, "1234")
  assert.equal(noisy.energyUnit, "千焦")
  assert.equal(noisy.protein, undefined)
  assert.equal(noisy.fat, "18.2")
  assert.equal(noisy.carbs, undefined)

  assert.deepEqual(parseNutritionLabel("今天天气不错，中午吃什么").matched, [])
  assert.deepEqual(parseNutritionLabel("").matched, [])
})

test("applyParsedLabel preserves typed food name and safely updates basis and eaten defaults", () => {
  const existing = {
    ...emptyLabelDraft(),
    name: "我的坚果罐",
    eaten: "35",
  }
  const sameBasis = applyParsedLabel(
    existing,
    parseNutritionLabel("每100克\n能量 2862千焦\n蛋白质 15.0克\n脂肪 63.4克"),
  )
  assert.equal(sameBasis.name, "我的坚果罐")
  assert.equal(sameBasis.eaten, "35")
  assert.equal(sameBasis.energy, "2862")
  assert.equal(sameBasis.protein, "15.0")
  assert.equal(sameBasis.fat, "63.4")

  const switched = applyParsedLabel(sameBasis, parseNutritionLabel("每份(30克)\n能量 480千焦\n蛋白质 4克"))
  assert.equal(switched.name, "我的坚果罐")
  assert.equal(switched.basis, "每份")
  assert.equal(switched.servingSize, "30")
  assert.equal(switched.servingUnit, "g")
  assert.equal(switched.eaten, "1")
  assert.equal(switched.eatenUnit, "份")
  assert.equal(switched.fat, "")

  // Switching serving unit (g -> ml) or clearing servingSize in 每份 mode must keep eatenUnit valid.
  const byGrams = { ...switched, eatenUnit: "g" as const, eaten: "45" }
  const mlServing = applyParsedLabel(byGrams, parseNutritionLabel("每份(250ml)\n能量 650千焦\n蛋白质 8克"))
  assert.equal(mlServing.servingSize, "250")
  assert.equal(mlServing.servingUnit, "ml")
  assert.equal(mlServing.eatenUnit, "ml")
  assert.equal(mlServing.eaten, "")

  const bareServing = applyParsedLabel(byGrams, parseNutritionLabel("每份\n能量 210千卡\n蛋白质 18克"))
  assert.equal(bareServing.servingSize, "")
  assert.equal(bareServing.eatenUnit, "份")
  assert.equal(bareServing.eaten, "1")
  const incomplete = applyParsedLabel(bareServing, parseNutritionLabel("每份(200毫升)\n能量\n蛋白质\n8克"))
  assert.equal(incomplete.energy, "")
  assert.equal(incomplete.protein, "")
  assert.equal(calculateLabel(incomplete).eatenItem, undefined)
})

test("column-order parser handles slash dual energy, dashes, microgram rows, unit hints and 其中 prefixes without shifting", () => {
  const slashAndDash = parseNutritionLabel(`
营养成分表
项目
能量(kJ)
蛋白质(g)
脂肪(g)
其中：饱和脂肪
维生素A
碳水化合物(g)
其中：糖
膳食纤维(g)
钠
每100克
2862千焦/684千卡
15.0克
63.4克
5.5克
120微克
12.6克
—
5.9克
0毫克
NRV%
34%
25%
106%
`)
  assert.equal(slashAndDash.basis, "每100克")
  assert.equal(slashAndDash.energy, "2862")
  assert.equal(slashAndDash.energyUnit, "千焦")
  assert.equal(slashAndDash.protein, "15.0")
  assert.equal(slashAndDash.fat, "63.4")
  assert.equal(slashAndDash.carbs, "12.6")
  assert.equal(slashAndDash.fiber, "5.9")

  // Wrapped row-order dual energy with slash.
  const wrapped = parseNutritionLabel("能量\n684kcal/2862kJ\n蛋白质\n15.0克")
  assert.equal(wrapped.energy, "2862")
  assert.equal(wrapped.energyUnit, "千焦")
  assert.equal(wrapped.protein, "15.0")

  // Misaligned column dump where energy value is missing must NOT shift fat into protein.
  const missingEnergyVal = parseNutritionLabel(`
项目
能量
蛋白质
脂肪
饱和脂肪
每100克
15.0克
63.4克
5.5克
`)
  assert.equal(missingEnergyVal.energy, undefined)
  assert.notEqual(missingEnergyVal.protein, "63.4")
  assert.notEqual(missingEnergyVal.fat, "5.5")
})

test("respects units printed beside nutrient names and all digits of grouped numbers", () => {
  for (const text of [
    "每100克\n能量（千卡） 420 21%\n蛋白质（毫克）1,500\n脂肪(g) 8",
    "热量(kcal/100g)\n蛋白质(mg)\n脂肪(g)\n420\n1500\n8",
  ]) {
    const parsed = parseNutritionLabel(text)
    assert.equal(parsed.energyUnit, "千卡")
    assert.equal(parsed.energy, "420")
    assert.equal(parsed.protein, "1.5")
    assert.equal(parsed.fat, "8")
    const draft = applyParsedLabel(emptyLabelDraft(), parsed)
    assert.equal(calculateLabel({ ...draft, eaten: "50" }).eatenItem?.kcal, 210)
  }
  assert.equal(parseNutritionLabel("每100克 能量 1,560千焦").energy, "1560")
  assert.equal(parseNutritionLabel("能量(kJ) 240千卡").energyUnit, "千卡")
  assert.equal(parseNutritionLabel("能量 1,5千焦").energy, undefined)
})

test("never fills a missing nutrient from a different row in a column paste", () => {
  const missing = parseNutritionLabel("每100克\n能量\n蛋白质\n脂肪\n碳水化合物\n钠\n1200kJ\n8克\n18克\n400mg")
  assert.equal(missing.energy, "1200")
  assert.equal(missing.protein, undefined)
  assert.equal(missing.fat, undefined)
  assert.equal(missing.carbs, undefined)
  const dash = parseNutritionLabel("每100克\n能量\n蛋白质\n脂肪\n1200\n8\n—")
  assert.equal(dash.energy, "1200")
  assert.equal(dash.protein, "8")
  assert.equal(dash.fat, undefined)
})

test("dual-column nutrition tables pick the earliest basis header matching the first value column", () => {
  const servingFirstRow = parseNutritionLabel(`
项目 每份(30克) 每100克 NRV%
能量 480千焦 1600千焦 6%
蛋白质 4.0克 13.3克 7%
脂肪 2.0克 6.7克 3%
碳水化合物 19.0克 63.3克 6%
`)
  assert.equal(servingFirstRow.basis, "每份")
  assert.equal(servingFirstRow.servingSize, "30")
  assert.equal(servingFirstRow.servingUnit, "g")
  assert.equal(servingFirstRow.energy, "480")
  assert.equal(servingFirstRow.protein, "4.0")

  const per100FirstRow = parseNutritionLabel(`
项目 每100克 每份(30克) NRV%
能量 1600千焦 480千焦 19%
蛋白质 13.3克 4.0克 22%
`)
  assert.equal(per100FirstRow.basis, "每100克")
  assert.equal(per100FirstRow.energy, "1600")
  assert.equal(per100FirstRow.protein, "13.3")

  // Single-line multi-nutrient paste extracts every main nutrient.
  const singleLine = parseNutritionLabel(
    "每100克 能量 2862千焦 蛋白质 15.0克 脂肪 63.4克 碳水化合物 12.6克 膳食纤维 5.9克",
  )
  assert.equal(singleLine.basis, "每100克")
  assert.equal(singleLine.energy, "2862")
  assert.equal(singleLine.protein, "15.0")
  assert.equal(singleLine.fat, "63.4")
  assert.equal(singleLine.carbs, "12.6")
  assert.equal(singleLine.fiber, "5.9")
})
