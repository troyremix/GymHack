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

export type ParsedLabel = {
  basis?: LabelBasisKind
  servingSize?: string
  servingUnit?: ServingUnit
  energy?: string
  energyUnit?: EnergyUnit
  protein?: string
  fat?: string
  carbs?: string
  fiber?: string
  matched: string[]
}

type MainField = "energy" | "protein" | "fat" | "carbs" | "fiber"
type SlotKind = MainField | "other"

const macroLimits: Record<Exclude<MainField, "energy">, number> = {
  protein: 3000,
  fat: 5000,
  carbs: 10000,
  fiber: 3000,
}

const subNutrientPattern =
  /^(?:[ωw]-?\s*\d+\s*(?:多不饱和|单不饱和|不饱和)?脂肪酸?|omega[\s\-]*\d+[^0-9\s]*|(?:饱和|反式|单不饱和|多不饱和|不饱和|反式不饱和)[^0-9\s]*脂肪酸?|[^0-9\s]*脂肪酸|胆固醇|(?:总|添加|游离)?糖(?:类|醇)?(?=$|[\s:：/／(（\d])|淀粉|乳糖|果糖|蔗糖|钠|钾|镁|锌|钙|铁|磷|硒|碘|铜|锰|氯|氟|(?:维生素|维他命)\s*[a-z]\d*|叶酸|烟酸|泛酸|生物素|胆碱|牛磺酸|咖啡因|茶多酚|益生菌|胶原蛋白|sodium|potassium|calcium|iron|vitamin\s*[a-z]?\d*|sugar|saturated\s*fat|trans\s*fat|cholesterol)/i

const mainPatterns: [MainField, RegExp][] = [
  ["energy", /^(?:总?能量|热量|energy)(?=$|[\s:：/／(（\d])/i],
  ["protein", /^(?:蛋白质|蛋白|protein)(?=$|[\s:：/／(（\d])/i],
  ["fat", /^(?:总?脂肪|total\s*fat|fat)(?=$|[\s:：/／(（\d])/i],
  ["carbs", /^(?:总?碳水化合物|碳水|carbohydrates?|carbs?)(?=$|[\s:：/／(（\d])/i],
  [
    "fiber",
    /^(?:总?膳食纤维|可溶性膳食纤维|不可溶性膳食纤维|纤维素?|dietary\s*fiber|fiber)(?=$|[\s:：/／(（\d])/i,
  ],
]

const headerNoise =
  /^(?:营养成分表|营养信息|nutrition\s*facts?|项目|营养素|每\s*100|每\s*(?:份|袋|包|瓶|罐|盒|支|根|块|个|片|杯)|每\s*\d|nrv\s*%?|营养素参考值)/i

const unitHintPrefix =
  /^\s*[（(]\s*(?:千焦|kj|千卡|大卡|kcal|克|g|毫克|mg|微克|μg|ug|iu)(?:\s*\/\s*(?:100\s*(?:克|g|毫升|ml)|份))?\s*[)）]\s*/i

function cleanLead(line: string) {
  return line
    .replace(/^[\s\-—–·•▪*]+/, "")
    .replace(/^其中\s*[:：\s\-—–·•▪*]*/, "")
    .trim()
}

function stripUnitHint(rest: string) {
  return rest.replace(unitHintPrefix, "").trim()
}

function classifyRow(line: string): { kind: SlotKind; rest: string } | null {
  const cleaned = cleanLead(line)
  if (!cleaned || headerNoise.test(cleaned)) return null
  if (subNutrientPattern.test(cleaned)) {
    const rest = stripUnitHint(cleaned.replace(subNutrientPattern, "").trim())
    return { kind: "other", rest }
  }
  for (const [kind, pattern] of mainPatterns) {
    const match = cleaned.match(pattern)
    if (match) return { kind, rest: stripUnitHint(cleaned.slice(match[0].length).trim()) }
  }
  return null
}

function parseBasis(
  lines: string[],
  text: string,
): Pick<ParsedLabel, "basis" | "servingSize" | "servingUnit"> {
  type Candidate = Pick<ParsedLabel, "basis" | "servingSize" | "servingUnit"> & { index: number }
  const candidates: Candidate[] = []

  const per100g = text.match(/(?:每|\/)\s*100\s*(?:克|g)(?![a-z])/i)
  if (per100g?.index !== undefined) candidates.push({ basis: "每100克", index: per100g.index })

  const per100ml = text.match(/(?:每|\/)\s*100\s*(?:毫升|ml)(?![a-z])/i)
  if (per100ml?.index !== undefined) candidates.push({ basis: "每100毫升", index: per100ml.index })

  const servingInline = text.match(
    /每\s*(?:份|袋|包|瓶|罐|盒|支|根|块|个|片|杯)\s*[（(]?\s*(\d+(?:\.\d+)?)\s*(克|g|毫升|ml)(?![a-z])\s*[)）]?/i,
  )
  if (servingInline?.index !== undefined) {
    const size = Number(servingInline[1])
    if (size > 0 && size <= 10000) {
      candidates.push({
        basis: "每份",
        servingSize: servingInline[1],
        servingUnit: /ml|毫升/i.test(servingInline[2]) ? "ml" : "g",
        index: servingInline.index,
      })
    }
  }

  for (let i = 0; i < lines.length; i++) {
    if (/^每\s*(?:份|袋|包|瓶|罐|盒|支|根|块|个|片|杯)$/i.test(lines[i])) {
      const idx = text.indexOf(lines[i])
      const next = lines[i + 1]?.match(/^[（(]?\s*(\d+(?:\.\d+)?)\s*(克|g|毫升|ml)\s*[)）]?$/i)
      if (next) {
        const size = Number(next[1])
        if (size > 0 && size <= 10000) {
          candidates.push({
            basis: "每份",
            servingSize: next[1],
            servingUnit: /ml|毫升/i.test(next[2]) ? "ml" : "g",
            index: idx >= 0 ? idx : text.length,
          })
          break
        }
      }
      candidates.push({ basis: "每份", index: idx >= 0 ? idx : text.length })
      break
    }
  }

  const customAmount = text.match(/每\s*(\d+(?:\.\d+)?)\s*(克|g|毫升|ml)(?![a-z])/i)
  if (customAmount?.index !== undefined) {
    const size = Number(customAmount[1])
    if (size > 0 && size <= 10000 && size !== 100) {
      candidates.push({
        basis: "每份",
        servingSize: customAmount[1],
        servingUnit: /ml|毫升/i.test(customAmount[2]) ? "ml" : "g",
        index: customAmount.index,
      })
    }
  }

  const bareServing = text.match(/每\s*(?:份|袋|包|瓶|罐|盒|支|根|块|个|片|杯)(?!\d)/i)
  if (bareServing?.index !== undefined && !candidates.some((c) => c.basis === "每份")) {
    candidates.push({ basis: "每份", index: bareServing.index })
  }

  if (!candidates.length) return {}
  candidates.sort((a, b) => a.index - b.index)
  const { basis, servingSize, servingUnit } = candidates[0]
  return { basis, ...(servingSize ? { servingSize, servingUnit } : {}) }
}

function stripPercentages(s: string) {
  return s.replace(/\d+(?:\.\d+)?\s*%/g, " ").trim()
}

function extractEnergy(text: string): { value: string; unit: EnergyUnit } | undefined {
  const cleaned = stripPercentages(text)
  if (!cleaned) return undefined
  const kj = cleaned.match(/(\d+(?:\.\d+)?)\s*(?:千焦|kj)(?![a-z])/i)
  if (kj && Number(kj[1]) <= 200000) return { value: kj[1], unit: "千焦" }
  const kcal = cleaned.match(/(\d+(?:\.\d+)?)\s*(?:千卡|大卡|kcal)(?![a-z])/i)
  if (kcal && Number(kcal[1]) <= 50000) return { value: kcal[1], unit: "千卡" }
  const bare = cleaned.match(/^[:：]?\s*(\d+(?:\.\d+)?)$/)
  if (bare && Number(bare[1]) <= 200000) return { value: bare[1], unit: "千焦" }
  return undefined
}

function extractMacro(text: string, limit: number): string | undefined {
  const cleaned = stripPercentages(text)
  if (!cleaned || /(?:千焦|kj|千卡|大卡|kcal|微克|μg|ug|\biu\b)/i.test(cleaned)) return undefined
  const measured = cleaned.match(/(\d+(?:\.\d+)?)\s*(毫克|mg|克|g)(?![a-z])/i)
  if (measured) {
    const raw = Number(measured[1])
    if (!Number.isFinite(raw) || raw < 0) return undefined
    const grams = /毫克|mg/i.test(measured[2]) ? round(raw / 1000, 3) : raw
    if (grams > limit) return undefined
    return /毫克|mg/i.test(measured[2]) ? pretty(grams, 3) : measured[1]
  }
  const bare = cleaned.match(/^[:：]?\s*(\d+(?:\.\d+)?)$/)
  if (bare) {
    const grams = Number(bare[1])
    if (Number.isFinite(grams) && grams >= 0 && grams <= limit) return bare[1]
  }
  return undefined
}

const placeholderToken = /^(?:[-—–]+|未检出|nd|n\/a)$/i

function isValueToken(line: string) {
  const trimmed = line.trim()
  if (!trimmed || /^\d+(?:\.\d+)?\s*%$/.test(trimmed)) return false
  if (headerNoise.test(trimmed)) return false
  if (placeholderToken.test(trimmed)) return true
  if (/^[（(]\s*\d+(?:\.\d+)?\s*(?:克|g|毫升|ml)\s*[)）]$/i.test(trimmed)) return false
  return /^\d+(?:\.\d+)?\s*(?:千焦|kj|千卡|大卡|kcal|微克|μg|ug|iu|毫克|mg|克|g)?(?:\s*(?:[（(]\s*\d+(?:\.\d+)?\s*(?:千焦|kj|千卡|大卡|kcal)\s*[)）]|[\/／]\s*\d+(?:\.\d+)?\s*(?:千焦|kj|千卡|大卡|kcal)))?(?:\s+\d+(?:\.\d+)?\s*%)?$/i.test(
    trimmed,
  )
}

function splitInlineSegments(lines: string[]) {
  const marker =
    /(?:^|\s)(?=(?:总?能量|热量|蛋白质|蛋白|总?脂肪|总?碳水化合物|碳水|总?膳食纤维|膳食纤维|饱和脂肪|反式脂肪|钠)(?=$|[\s:：/／(（\d]))/g
  const out: string[] = []
  for (const line of lines) {
    const stripped = line
      .replace(
        /^(?:每\s*100\s*(?:克|g|毫升|ml)|每\s*(?:份|袋|包|瓶|罐|盒)(?:\s*[（(]?\s*\d+(?:\.\d+)?\s*(?:克|g|毫升|ml)\s*[)）]?)?)\s+/i,
        "",
      )
      .trim()
    const parts = stripped
      .split(marker)
      .map((p) => p.trim())
      .filter(Boolean)
    if (parts.length > 1) out.push(...parts)
    else out.push(line)
  }
  return out
}

function parseRowOrder(lines: string[]) {
  const expanded = splitInlineSegments(lines)
  const found: Partial<Record<MainField, string>> = {}
  let energyUnit: EnergyUnit | undefined
  for (let i = 0; i < expanded.length; i++) {
    const row = classifyRow(expanded[i])
    if (!row || row.kind === "other") continue
    const candidate =
      row.rest ||
      (expanded[i + 1] && !classifyRow(expanded[i + 1]) && isValueToken(expanded[i + 1])
        ? expanded[i + 1]
        : "")
    if (!candidate || placeholderToken.test(candidate)) continue
    if (row.kind === "energy") {
      if (found.energy === undefined) {
        const energy = extractEnergy(candidate)
        if (energy) {
          found.energy = energy.value
          energyUnit = energy.unit
        }
      }
    } else if (found[row.kind] === undefined) {
      const value = extractMacro(candidate, macroLimits[row.kind])
      if (value !== undefined) found[row.kind] = value
    }
  }
  return { found, energyUnit }
}

function parseColumnOrder(lines: string[]) {
  const found: Partial<Record<MainField, string>> = {}
  let energyUnit: EnergyUnit | undefined

  const slots: SlotKind[] = []
  let idx = 0
  while (idx < lines.length) {
    const row = classifyRow(lines[idx])
    if (row && !row.rest) {
      slots.push(row.kind)
      idx++
      continue
    }
    if (slots.length >= 2) break
    slots.length = 0
    idx++
  }
  if (slots.length < 2) return { found, energyUnit }

  const values: string[] = []
  for (let i = idx; i < lines.length; i++) {
    const line = lines[i]
    if (/^nrv\s*%?$/i.test(line)) break
    if (/^\d+(?:\.\d+)?\s*%$/.test(line)) {
      if (values.length > 0) break
      continue
    }
    if (headerNoise.test(line)) continue
    if (isValueToken(line)) {
      values.push(line)
      if (values.length === slots.length) break
    }
  }

  // Guard against shifted alignment when the first slot is energy but the
  // first collected value carries a mass unit (e.g., energy value was missed).
  if (slots[0] === "energy" && values[0] && /(?:微克|μg|ug|毫克|mg|克|g)(?![a-z])/i.test(values[0])) {
    return { found, energyUnit }
  }

  for (let i = 0; i < Math.min(slots.length, values.length); i++) {
    const slot = slots[i]
    const rawVal = values[i]
    if (slot === "other" || placeholderToken.test(rawVal)) continue
    if (slot === "energy") {
      const energy = extractEnergy(rawVal)
      if (energy) {
        found.energy = energy.value
        energyUnit = energy.unit
      }
    } else {
      const value = extractMacro(rawVal, macroLimits[slot])
      if (value !== undefined) found[slot] = value
    }
  }
  return { found, energyUnit }
}

export function parseNutritionLabel(raw: string): ParsedLabel {
  const text = raw
    .slice(0, 4000)
    .normalize("NFKC")
    .replace(/(\d)\s*\.\s*(\d)/g, "$1.$2")
  const lines = text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
  if (!lines.length) return { matched: [] }

  const basisInfo = parseBasis(lines, text)
  const rowRes = parseRowOrder(lines)
  const colRes = parseColumnOrder(lines)
  const rowCount = Object.keys(rowRes.found).length
  const colCount = Object.keys(colRes.found).length
  const primary = colCount > rowCount ? colRes : rowRes
  const secondary = colCount > rowCount ? rowRes : colRes

  const merged: Partial<Record<MainField, string>> = { ...secondary.found, ...primary.found }
  const energyUnit = primary.found.energy !== undefined ? primary.energyUnit : secondary.energyUnit

  const result: ParsedLabel = {
    ...basisInfo,
    energy: merged.energy,
    energyUnit: merged.energy !== undefined ? energyUnit || "千焦" : undefined,
    protein: merged.protein,
    fat: merged.fat,
    carbs: merged.carbs,
    fiber: merged.fiber,
    matched: [],
  }

  if (result.basis) {
    result.matched.push(
      result.basis === "每份" && result.servingSize
        ? `每份(${result.servingSize}${result.servingUnit})`
        : result.basis,
    )
  }
  if (result.energy !== undefined) result.matched.push(`能量 ${result.energy}${result.energyUnit}`)
  if (result.protein !== undefined) result.matched.push(`蛋白 ${result.protein}g`)
  if (result.fat !== undefined) result.matched.push(`脂肪 ${result.fat}g`)
  if (result.carbs !== undefined) result.matched.push(`碳水 ${result.carbs}g`)
  if (result.fiber !== undefined) result.matched.push(`纤维 ${result.fiber}g`)
  return result
}

export function applyParsedLabel(draft: LabelDraft, parsed: ParsedLabel): LabelDraft {
  if (!parsed.matched.length) return draft
  let next = parsed.basis ? switchLabelBasis(draft, parsed.basis) : { ...draft }
  if (next.basis === "每份") {
    const servingSize = parsed.servingSize ?? (parsed.basis ? "" : next.servingSize)
    const servingUnit = parsed.servingUnit ?? next.servingUnit
    let eatenUnit = next.eatenUnit
    let eaten = next.eaten
    if (!servingSize && eatenUnit !== "份") {
      eatenUnit = "份"
      eaten = "1"
    } else if (servingSize && eatenUnit !== "份" && eatenUnit !== servingUnit) {
      eatenUnit = servingUnit
      eaten = ""
    }
    next = { ...next, servingSize, servingUnit, eatenUnit, eaten }
  } else {
    next = { ...next, servingSize: "" }
  }
  const hasNutrients = [parsed.energy, parsed.protein, parsed.fat, parsed.carbs, parsed.fiber].some(
    (v) => v !== undefined,
  )
  if (!hasNutrients) return next
  return {
    ...next,
    energy: parsed.energy ?? "",
    energyUnit: parsed.energyUnit ?? next.energyUnit,
    protein: parsed.protein ?? "",
    fat: parsed.fat ?? "",
    carbs: parsed.carbs ?? "",
    fiber: parsed.fiber ?? "",
  }
}
