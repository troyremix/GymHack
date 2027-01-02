import test from "node:test"
import assert from "node:assert/strict"
import { base, entrySchema } from "../lib/model"
import { calculate, foodSuggestions, parseFood } from "../lib/nutrition"
import {
  KJ_PER_KCAL,
  buildLabelLog,
  calculateLabel,
  emptyLabelDraft,
  kjToKcal,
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
