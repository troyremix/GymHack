import { round } from "./date"
import type { Food, FoodItem } from "./model"
import { numbers } from "./numerals"

type FoodDraft = Record<Exclude<keyof FoodItem, "estimated" | "custom">, string>
function asDraft(item?: FoodItem): FoodDraft {
  return {
    name: item?.name || "",
    portion: item?.portion || "",
    kcal: item?.kcal.toString() ?? "",
    protein: item?.protein.toString() ?? "",
    fiber: item?.fiber.toString() ?? "",
    carbs: item?.carbs?.toString() ?? "",
    fat: item?.fat?.toString() ?? "",
  }
}
export const hasValue = (v: string) => v !== "" && Number.isFinite(Number(v))
export function fromMacros(d: FoodDraft) {
  return [d.protein, d.carbs, d.fat].every(hasValue)
    ? round(4 * Number(d.protein) + 4 * Number(d.carbs) + 9 * Number(d.fat))
    : undefined
}
export function fromDraft(d: FoodDraft): FoodItem {
  return {
    name: d.name.trim(),
    portion: d.portion.trim() || "1份",
    kcal: hasValue(d.kcal) ? Number(d.kcal) : (fromMacros(d) ?? 0),
    protein: parseFloat(d.protein) || 0,
    fiber: parseFloat(d.fiber) || 0,
    carbs: hasValue(d.carbs) ? Number(d.carbs) : undefined,
    fat: hasValue(d.fat) ? Number(d.fat) : undefined,
  }
}

// Only scale complete, unambiguous quantities. Never infer density or assume
// a mass for a free-form serving. "1碗 · 约150g" provides both references.
function quantity(text: string) {
  const match = text
    .normalize("NFKC")
    .toLowerCase()
    .trim()
    .match(
      /^约?\s*(\d+(?:\.\d+)?|\.\d+|半|[零一二两三四五六七八九十百千]+?)\s*(千克|公斤|kg|克|g|斤|两|毫升|ml|升|l|[大小]?[个份颗碗杯罐瓶包袋笼盒块只勺片根把瓣张条枚盘碟串道盅口支尾壶客])$/,
    )
  if (!match || /[一二两三四五六七八九]{2}/.test(match[1])) return
  const n = match[1] === "半" ? 0.5 : Number(numbers(match[1]))
  if (!Number.isFinite(n) || n <= 0) return
  const unit = match[2]
  if (/^(千克|公斤|kg|克|g|斤|两)$/.test(unit))
    return {
      unit: "g",
      value: n * (unit === "斤" ? 500 : unit === "两" ? 50 : /^(g|克)$/.test(unit) ? 1 : 1000),
    }
  if (/^(毫升|ml|升|l)$/.test(unit)) return { unit: "ml", value: n * (/^(升|l)$/.test(unit) ? 1000 : 1) }
  return { unit, value: n }
}
export function servingSize(portion: string) {
  return quantity(portion.split("·").at(-1)!)
}

function scaleFactor(before: string, after: string) {
  if (before.trim() === after.trim()) return 1
  const target = quantity(after)
  if (!target) return
  for (const part of before.split("·")) {
    const source = quantity(part)
    if (source?.unit === target.unit) return target.value / source.value
  }
}

const keys = ["kcal", "protein", "fiber", "carbs", "fat"] as const
export type FoodForm = {
  draft: FoodDraft
  basis?: FoodDraft
  estimated?: boolean
  changed: boolean
  remember: boolean
  review: boolean
}
export function foodForm(item?: FoodItem): FoodForm {
  const draft = asDraft(item)
  return {
    draft,
    basis: item && draft,
    estimated: item?.estimated,
    changed: false,
    remember: false,
    review: false,
  }
}
export function editFood(form: FoodForm, draft: FoodDraft): FoodForm {
  const { basis } = form
  if (basis && draft.portion !== form.draft.portion) {
    const factor = scaleFactor(basis.portion, draft.portion)
    if (!factor || !Number.isFinite(factor)) return { ...form, draft, review: true, remember: false }
    // Always start from the original totals, even while deleting and retyping
    // the unit. Blank nutrients stay unknown, including carbs and fat.
    const scaled = { ...draft }
    for (const key of keys)
      scaled[key] =
        factor === 1 || !hasValue(basis[key]) ? basis[key] : String(round(Number(basis[key]) * factor, 2))
    return { ...form, draft: scaled, review: false }
  }
  if (keys.some((key) => draft[key] !== form.draft[key])) {
    return { ...form, draft, basis: basis && !form.review ? draft : basis, estimated: false, changed: true }
  }
  return { ...form, draft, remember: false }
}

export function portionIssue(form: FoodForm) {
  const text = form.draft.portion.normalize("NFKC").trim()
  if ((form.basis && !text) || /^(-|0+(?:\.0+)?\s*(?:[a-z]+|[\u4e00-\u9fff]+)?$)/i.test(text))
    return "请填写大于零的份量"
  return form.review ? "无法自动换算。请按新份量核对下方的整份营养。" : ""
}

export type LoggedFood = FoodItem & Pick<Food, "labelBasis">
// A copy from history is not a new label. When editing the original record,
// retain its old label independently of the quantity consumed.
export function foodForLog(item: FoodItem, label?: FoodItem): LoggedFood {
  const result: LoggedFood = { ...item, custom: label ? true : undefined, labelBasis: undefined }
  if (
    label &&
    (label.name !== item.name ||
      label.portion !== item.portion ||
      keys.some((key) => label[key] !== item[key]))
  ) {
    const { name, portion, kcal, protein, fiber, carbs, fat, estimated } = label
    result.labelBasis = { name, portion, kcal, protein, fiber, carbs, fat, estimated, custom: true }
  }
  return result
}
export function manualFood(form: FoodForm, entry?: LoggedFood) {
  const item = { ...fromDraft(form.draft), estimated: form.estimated }
  const savedLabel = entry?.custom ? entry.labelBasis || entry : undefined
  return foodForLog(item, form.remember ? item : savedLabel)
}
