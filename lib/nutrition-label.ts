import { pretty, round } from "./date"
import { aliasIssue, foodAliases, foodForLog, hasValue, type LoggedFood } from "./food-portion"
import type { FoodItem } from "./model"

export const KJ_PER_KCAL = 4.184
export const labelBases = ["每100克", "每100毫升", "每份"] as const
export const energyUnits = ["千焦", "千卡"] as const
export const servingUnits = ["g", "ml"] as const

export type LabelBasisKind = (typeof labelBases)[number]
export type EnergyUnit = (typeof energyUnits)[number]
export type ServingUnit = (typeof servingUnits)[number]
export type EatenUnit = "g" | "ml" | "份"

export type LabelDraft = {
  name: string
  basis: LabelBasisKind
  servingSize: string
  servingUnit: ServingUnit
  energy: string
  energyUnit: EnergyUnit
  protein: string
  fat: string
  carbs: string
  fiber: string
  eaten: string
  eatenUnit: EatenUnit
}

export type LabelCalculation = {
  basisKcal?: number
  basisSource?: "energy" | "macros"
  basisCaption: string
  factor?: number
  eatenItem?: FoodItem
  issue: string
}

export function emptyLabelDraft(): LabelDraft {
  return {
    name: "",
    basis: "每100克",
    servingSize: "",
    servingUnit: "g",
    energy: "",
    energyUnit: "千焦",
    protein: "",
    fat: "",
    carbs: "",
    fiber: "",
    eaten: "",
    eatenUnit: "g",
  }
}

export function switchLabelBasis(draft: LabelDraft, basis: LabelBasisKind): LabelDraft {
  if (basis === draft.basis) return draft
  if (basis === "每100克") return { ...draft, basis, eaten: "", eatenUnit: "g" }
  if (basis === "每100毫升") return { ...draft, basis, eaten: "", eatenUnit: "ml" }
  return { ...draft, basis, eaten: "1", eatenUnit: "份" }
}

export function quickAmountsFor(draft: LabelDraft): { label: string; value: string }[] {
  if (draft.eatenUnit === "份")
    return [
      { label: "0.5份", value: "0.5" },
      { label: "1份", value: "1" },
      { label: "1.5份", value: "1.5" },
      { label: "2份", value: "2" },
    ]
  if (draft.eatenUnit === "ml")
    return [
      { label: "100ml", value: "100" },
      { label: "200ml", value: "200" },
      { label: "250ml", value: "250" },
      { label: "330ml", value: "330" },
    ]
  return [
    { label: "20g", value: "20" },
    { label: "30g", value: "30" },
    { label: "50g", value: "50" },
    { label: "100g", value: "100" },
  ]
}

export function kjToKcal(kj: number) {
  return round(kj / KJ_PER_KCAL, 1)
}

function nonNegative(value: string) {
  return hasValue(value) ? Number(value) : undefined
}

function invalidRange(item: FoodItem) {
  if (item.kcal > 50000) return "折算后的热量过大，请核对能量和实吃份量"
  if (item.protein > 3000 || item.fiber > 3000) return "折算后的蛋白质或纤维过大，请核对数值"
  if (item.carbs !== undefined && item.carbs > 10000) return "折算后的碳水过大，请核对数值"
  if (item.fat !== undefined && item.fat > 5000) return "折算后的脂肪过大，请核对数值"
  return ""
}

export function calculateLabel(draft: LabelDraft): LabelCalculation {
  const servingSize = nonNegative(draft.servingSize)
  const hasServingSize = servingSize !== undefined && servingSize > 0
  const basisCaption =
    draft.basis === "每100克"
      ? "每 100 克"
      : draft.basis === "每100毫升"
        ? "每 100 毫升"
        : hasServingSize
          ? `每份（${pretty(servingSize)}${draft.servingUnit}）`
          : "每份"

  const energy = nonNegative(draft.energy)
  const protein = nonNegative(draft.protein)
  const fat = nonNegative(draft.fat)
  const carbs = nonNegative(draft.carbs)
  const fiber = nonNegative(draft.fiber)

  if ([energy, protein, fat, carbs, fiber].some((v) => v !== undefined && v < 0))
    return { basisCaption, issue: "营养数值不能为负数" }

  let basisKcal: number | undefined
  let basisSource: "energy" | "macros" | undefined
  if (energy !== undefined) {
    basisKcal = draft.energyUnit === "千焦" ? kjToKcal(energy) : round(energy, 1)
    basisSource = "energy"
  } else if (protein !== undefined && carbs !== undefined && fat !== undefined) {
    basisKcal = round(4 * protein + 4 * carbs + 9 * fat, 1)
    basisSource = "macros"
  }

  const eaten = nonNegative(draft.eaten)
  if (eaten === undefined || basisKcal === undefined) {
    return { basisKcal, basisSource, basisCaption, issue: "" }
  }
  if (!(eaten > 0 && eaten <= 10000)) {
    return { basisKcal, basisSource, basisCaption, issue: "请填写大于 0 且不超过 10000 的实吃份量" }
  }

  let factor: number
  let portion: string
  if (draft.basis === "每100克") {
    factor = eaten / 100
    portion = pretty(eaten) + "g"
  } else if (draft.basis === "每100毫升") {
    factor = eaten / 100
    portion = pretty(eaten) + "ml"
  } else if (draft.eatenUnit === "份") {
    factor = eaten
    portion = hasServingSize
      ? `${pretty(eaten)}份 · 约${pretty(round(eaten * servingSize, 1))}${draft.servingUnit}`
      : pretty(eaten) + "份"
  } else {
    if (!hasServingSize) {
      return {
        basisKcal,
        basisSource,
        basisCaption,
        issue: `按 ${draft.eatenUnit} 折算前，请先填写每份净含量`,
      }
    }
    factor = eaten / servingSize
    portion = pretty(eaten) + draft.servingUnit
  }

  const baseProtein = round(protein ?? 0, 1)
  const baseFiber = round(fiber ?? 0, 1)
  const baseCarbs = carbs === undefined ? undefined : round(carbs, 1)
  const baseFat = fat === undefined ? undefined : round(fat, 1)
  const scale = (v: number) => (factor === 1 ? v : round(v * factor, 2))

  const eatenItem: FoodItem = {
    name: draft.name.trim(),
    portion,
    kcal: scale(basisKcal),
    protein: scale(baseProtein),
    fiber: scale(baseFiber),
    carbs: baseCarbs === undefined ? undefined : scale(baseCarbs),
    fat: baseFat === undefined ? undefined : scale(baseFat),
  }

  const rangeIssue = invalidRange(eatenItem)
  if (rangeIssue) return { basisKcal, basisSource, basisCaption, factor, issue: rangeIssue }
  return { basisKcal, basisSource, basisCaption, factor, eatenItem, issue: "" }
}

export function buildLabelLog(
  draft: LabelDraft,
  remember: boolean,
  aliasText: string,
): { item?: LoggedFood; issue?: string } {
  if (!draft.name.trim()) return { issue: "请填写食物名称" }
  if (draft.name.trim().length > 80) return { issue: "食物名称最多 80 字" }
  const calc = calculateLabel(draft)
  if (calc.issue) return { issue: calc.issue }
  if (calc.basisKcal === undefined) return { issue: "请填写包装能量，或填全蛋白质、碳水和脂肪" }
  if (!calc.eatenItem) return { issue: "请填写本次实际吃的份量" }
  if (remember) {
    const aliasErr = aliasIssue(aliasText)
    if (aliasErr) return { issue: aliasErr }
  }
  const aliases = remember ? foodAliases(aliasText) : []
  const item = foodForLog(
    calc.eatenItem,
    remember ? calc.eatenItem : undefined,
    aliases.length ? aliases : undefined,
  )
  return { item }
}
