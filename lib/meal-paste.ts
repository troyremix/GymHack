import { round } from "./date"
import type { FoodItem } from "./model"

// This is a plain-text exchange. No calls to ChatGPT, clipboard reads, or
// background sharing. Only the unresolved phrases go into the copyable prompt.
export function estimateQuestion(missing: string[]) {
  return [
    "请逐项估算以下食物的整份营养。保留原菜名，名称里去掉数量和单位。未说份量时按一人份可食熟重，考虑烹调用油和酱汁。总碳水含膳食纤维。",
    "每项一行，只给纯文本。每行以 GH| 开头，后面依次写菜名、总重量（带 g 或 ml）、整份千卡、蛋白质克数、总碳水克数、脂肪克数、膳食纤维克数，以竖线分隔。最后五项只写数字，保留一位小数。不要表头、合计、解释或代码框。不确定是什么食物时请直接询问我，不要编造。",
    ...missing.map((s, i) => i + 1 + ". " + s.replace(/[\r\n|]/g, " ")),
  ].join("\n")
}

type Paste = { items: FoodItem[]; error?: never } | { error: string; items?: never }
const invalid = { error: "这段营养明细不完整，或份量和营养数值不符。请复制完整回复，或手动补录。" }

function numeric(s: string, unit: RegExp) {
  const cleaned = s
    .replace(/^约\s*/, "")
    .replace(unit, "")
    .trim()
  return /^\d{1,5}(?:\.\d{1,4})?$/.test(cleaned) ? Number(cleaned) : NaN
}
const units = /\s*(?:g|克)$/i
function itemOf(cells: string[]): FoodItem | undefined {
  if (cells.length !== 7) return
  const [name, size, energy, ...macros] = cells
  if (
    !name ||
    name.length > 80 ||
    /[<>{}\u0000-\u001f]|^(合计|总计|共计|总量|总和|小计|全天|总共)$/.test(name)
  )
    return
  const quantity = size.match(/^(?:约\s*)?(\d{1,4}(?:\.\d{1,2})?)\s*(g|ml|克|毫升)?$/i)
  if (!quantity) return
  const g = Number(quantity[1])
  const kcal = numeric(energy, /\s*(?:kcal|千卡|大卡)$/i)
  const [protein, carbs, fat, fiber] = macros.map((n) => numeric(n, units))
  const calculated = (protein + carbs) * 4 + fat * 9
  if (
    ![kcal, protein, carbs, fat, fiber].every(Number.isFinite) ||
    g < 1 ||
    g > 5000 ||
    kcal <= 0 ||
    kcal > g * 9.2 + 3 ||
    protein + carbs + fat > g * 1.03 + 1 ||
    fiber > carbs + 0.5 ||
    Math.abs(calculated - kcal) > Math.max(22, kcal * 0.32)
  )
    return
  return {
    name,
    portion: round(g) + (/ml|毫升/i.test(size) ? "ml" : "g"),
    kcal: round(kcal),
    protein: round(protein),
    carbs: round(carbs),
    fat: round(fat),
    fiber: round(fiber),
    estimated: true,
    custom: true,
  }
}

// A tag or an explicit header is required. Never infer column order from
// numbers or silently skip an invalid row. The UI only stages a preview.
export function readEstimates(raw: string): Paste | null {
  const text = raw.normalize("NFKC").trim()
  const tagged = /^\s*(?:[-*]\s*)?GH\s*\|/im.test(text)
  const table = /(?:食物|菜名|名称|品名|餐品)[^\n]*\|[^\n]*(?:热量|千卡|能量|蛋白)/.test(text)
  if (!tagged && !table) return null
  if (text.length > 6000 || /(?:每|per)\s*100\s*(?:克|毫升|g|ml)/i.test(text)) return invalid
  const items: FoodItem[] = []
  let columns: number[] | undefined
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine
      .trim()
      .replace(/^[-*]\s+/, "")
      .replace(/\*\*/g, "")
    if (!line || /^```(?:text|txt|markdown)?$/i.test(line)) continue
    if (!line.includes("|")) return invalid
    const parts = line
      .replace(/^\||\|$/g, "")
      .split("|")
      .map((c) => c.trim())
    let row: string[]
    if (tagged) {
      if (parts.shift()?.toUpperCase() !== "GH") return invalid
      row = parts
    } else {
      if (!columns) {
        const fields = [
          /食物|名称|菜名|品名|餐品/,
          /份量|分量|重量|数量|克数|用量/,
          /热量|千卡|能量/,
          /蛋白/,
          /碳水/,
          /脂肪/,
          /纤维/,
        ]
        columns = fields.map((p) => parts.findIndex((c) => p.test(c)))
        if (columns.includes(-1) || new Set(columns).size !== fields.length || parts.length !== 7)
          return invalid
        continue
      }
      if (parts.every((c) => /^:?-+:?$/.test(c))) continue
      if (/^(合计|总计|小计)$/.test(parts[columns[0]])) continue
      if (parts.length !== 7) return invalid
      row = columns.map((i) => parts[i])
    }
    const item = itemOf(row)
    if (!item || items.length >= 20 || items.some((other) => other.name === item.name)) return invalid
    items.push(item)
  }
  return items.length ? { items } : invalid
}
