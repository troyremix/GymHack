import { foodTable } from "./food-table"
import { numbers } from "./numerals"
import { pretty, round } from "./date"
import { totals, type Food, type FoodItem } from "./model"
import type { Goals } from "./targets"
import { dishesCatalog, extractDrinks, type CatalogFood } from "./local-foods"
export type { CatalogFood } from "./local-foods"
export const foods = foodTable.map(([id, names, grams, unit, kcal, protein, fiber, carbs, fat]) => ({
  id,
  names: names.split("|"),
  name: names.split("|")[0],
  grams,
  unit,
  kcal,
  protein,
  fiber,
  carbs,
  fat,
}))
const catalog: CatalogFood[] = [...foods, ...dishesCatalog]
export type Serving = {
  food: CatalogFood
  g: number
  unitLabel: string
  guessed: boolean
  original?: FoodItem
  picked?: boolean
}
const aliases = new Map(catalog.flatMap((f) => f.names.map((n) => [n, f] as const)))
const escape = (s: string) => s.replace(/[.*+?^$(){}|[\]\\]/g, "\\$&")
const lookup = (names: Iterable<string>) =>
  [...names]
    .sort((a, b) => b.length - a.length)
    .map((n) =>
      n === "蛋白"
        ? "(?<!高)蛋白(?!质|棒|奶|饮|粉)"
        : /^[a-z]/.test(n)
          ? "(?<![a-z])" + escape(n) + "(?![a-z])"
          : escape(n),
    )
    .join("|")
const quant = String.raw`(\d+(?:\.\d+)?|[一二三四五六七八九十百千两零半点]+)(?:\s*)(千克|公斤|毫升|克|kg|g|ml|升|l|斤|两|个|份|颗|碗|杯|罐|瓶|包|袋|笼|盒|块|只|勺|片|根|把|瓣|张|条|枚)?`
const amounts = new RegExp(quant, "gi")
function gramsFor(food: CatalogFood, qty: number, measure: string) {
  const units: Record<string, number> = {
    千克: 1000,
    公斤: 1000,
    kg: 1000,
    克: 1,
    g: 1,
    斤: 500,
    两: 50,
    毫升: 1,
    ml: 1,
    升: 1000,
    l: 1000,
  }
  if (food.measure === "份" && measure in units) return NaN
  if (measure in units) return units[measure] * qty
  if (food.measure === "份") return qty * food.grams
  if (measure === food.unit || measure === "份") return qty * food.grams
  if (/^[个颗只枚]$/.test(measure)) {
    const each: Record<string, number> = {
      熟虾仁: 10,
      蓝莓: 2,
      葡萄: 5,
      草莓: 15,
      樱桃: 8,
      杏仁: 1.2,
      腰果: 1.5,
      花生: 1,
      核桃: 5,
      核桃仁: 5,
      开心果: 0.6,
      熟鸡胸肉: 150,
    }
    if (each[food.name]) return each[food.name] * qty
  }
  if (measure === "碗" && /水饺|馄饨/.test(food.name)) return qty * 200
  if (measure === "笼" && /烧麦|烧卖|虾饺|包/.test(food.name))
    return qty * food.grams * (food.name.includes("小笼") ? 8 : 4)
  if (measure === "碗") return qty * 150
  if (measure === "勺") return qty * 10
  if (measure === "杯" || measure === "盒") return qty * 250
  if (measure === "瓶") return qty * 500
  if (measure === "罐") return qty * 330
  if (measure === "片") return qty * 25
  if (measure === "把") return qty * 25
  if (!measure && qty >= 15) return qty
  return qty * food.grams
}
export function serving(food: CatalogFood, amount?: RegExpMatchArray): Serving {
  const qty = amount ? Number(numbers(amount[1].replace(/^半$/, "0.5"))) : 1
  const unit = amount?.[2]?.toLowerCase() || ""
  const grams = round(gramsFor(food, qty, unit))
  const unitLabel = unit || qty < 15 ? pretty(qty) + (unit || food.unit) : ""
  return {
    food,
    g: grams,
    unitLabel,
    guessed:
      !amount || !["kg", "公斤", "千克", "克", "g", "斤", "两", "ml", "毫升", "升", "l"].includes(unit),
  }
}
export function calculate(item: Serving): FoodItem {
  const { g, food, unitLabel, guessed } = item
  const size = pretty(g) + (food.measure || "g")
  if (item.original && item.g === item.food.grams) {
    const { name, portion, kcal, protein, fiber, carbs, fat, estimated, custom } = item.original
    return { name, portion, kcal, protein, fiber, carbs, fat, estimated, custom }
  }
  return {
    name: food.name,
    ...(food.estimated ? { estimated: true } : {}),
    ...(food.custom ? { custom: true } : {}),
    portion: guessed && unitLabel && food.measure !== "份" ? `${unitLabel} · 约${size}` : size,
    kcal: round((g * food.kcal) / 100),
    protein: round((g * food.protein) / 100),
    fiber: round((g * food.fiber) / 100),
    carbs: food.carbs === undefined ? undefined : round((g * food.carbs) / 100),
    fat: food.fat === undefined ? undefined : round((g * food.fat) / 100),
  }
}
// Keep a previously logged serving intact, including unknown macronutrients.
// A free-form portion without a weight can only be scaled in portions.
export function recall(item: FoodItem): Serving {
  const found = item.portion.match(/(\d+(?:\.\d+)?)\s*(g|克|ml|毫升|份)\s*$/i)
  const grams = Number(found?.[1]) || 1
  const unit = found?.[2].toLowerCase()
  const measure = unit === "ml" || unit === "毫升" ? "ml" : unit === "g" || unit === "克" ? undefined : "份"
  const per100 = (x: number) => (100 * x) / grams
  const { name, kcal, protein, fiber, carbs, fat, custom, estimated } = item
  return {
    food: {
      id: 9200000,
      name,
      names: [name],
      grams,
      unit: measure === "ml" ? "杯" : "份",
      measure,
      kcal: per100(kcal),
      protein: per100(protein),
      fiber: per100(fiber),
      carbs: carbs === undefined ? undefined : per100(carbs),
      fat: fat === undefined ? undefined : per100(fat),
      custom,
      estimated,
    },
    g: grams,
    unitLabel: item.portion,
    guessed: false,
    original: item,
  }
}
export function lookupFood(query: string) {
  const q = query.trim().toLowerCase()
  return catalog.filter((f) => f.names.some((n) => n.includes(q)))
}
function leftOver(s: string) {
  return s.replace(
    /(?:早餐|早饭|午餐|午饭|晚餐|晚饭|加餐|刚刚|早上|晚上|中午|今早|今晚|今中午|今天|吃了?|喝了?|我|还有|配了?|共|另外|的|加了?|是|大约|大概|约|熟重|一共|了|饭后|训练后|训练前|大份|一共|[\s:：()（）\u3000])/g,
    "",
  )
}
export function parseFood(s: string, personal: FoodItem[] = []) {
  const items: Serving[] = [],
    unknown: string[] = []
  const normalized = s
    .normalize("NFKC")
    .toLowerCase()
    .replace(/碗饭/g, "碗米饭")
    .replace(/(^|加|配|来)个蛋(?=[\s,，、。;；+]|$)/g, "$1一个鸡蛋")
    .replace(/([一二两三四五六七八九十半\d])\s*(个|颗|枚)蛋(?=[\s,，、。;；+]|$)/g, "$1$2鸡蛋")
    .replace(/(\d+(?:\.\d+)?)\s*(?:毫升|ml)\s*(?:的)?(?=星巴克|瑞幸)/g, "$1ml")
    .replace(
      /(\d+(?:\.\d+)?|[一二三四五六七八九十两]+)\s*(碗|斤|瓶|只|杯|片|个|根|份|盒|勺|块|包|袋|罐|条|枚)\s*半(?![碗斤瓶只杯片个根份盒勺块包袋罐条枚])/g,
      (_, n: string, u: string) => String(Number(numbers(n)) + 0.5) + u,
    )
    .replace(/(\d+)\s*(?:个|只)?\s*半(?=[碗盒杯个])/g, (_, q) => String(+q + 0.5))
    .replace(
      /([一二三四五六七八九十两半]+)两(?![百千十个份只杯片克斤])/g,
      (_, n: string) => (n === "半" ? "0.5" : numbers(n)) + "两",
    )
  const { text: input, drinksByToken } = extractDrinks(normalized)
  const labels = new Map<string, Serving>()
  const names = new Map(aliases)
  const drinkNames = new Set([...drinksByToken.values()].map((f) => f.name.normalize("NFKC").toLowerCase()))
  for (const f of personal) {
    const n = (aliases.get(f.name)?.name || f.name).normalize("NFKC").toLowerCase()
    if (
      !f.custom ||
      !n ||
      labels.has(n) ||
      n === "蛋白质补充" ||
      (!normalized.includes(n.split("(")[0]) && !drinkNames.has(n) && !aliases.has(f.name))
    )
      continue
    const a = recall(f)
    labels.set(n, a)
    if (!names.has(n)) names.set(n, a.food)
  }
  for (const [token, drink] of drinksByToken) names.set(token, drink)
  const pattern = new RegExp(lookup(names.keys()), "gi")
  const pieces = input.split(/[,，、\n;+；。/]+|(?:以及|和|还有|加上|搭配)|\s+and\s+/)
  for (const piece of pieces) {
    if (!piece.trim()) continue
    const hits = [...piece.matchAll(pattern)]
    if (!hits.length) {
      if (leftOver(piece)) unknown.push(piece.trim())
      continue
    }
    // Match servings on either side of each food, including unpunctuated dictation.
    const portions: (RegExpMatchArray | undefined)[] = new Array(hits.length)
    let cursor = 0
    for (let i = 0; i <= hits.length; i++) {
      const gap = piece.slice(cursor, hits[i]?.index)
      const qs = [...gap.matchAll(amounts)]
      const rest = leftOver(gap.replace(amounts, ""))
      if (rest) unknown.push(rest)
      for (const q of qs) {
        if (i > 0 && !portions[i - 1]) portions[i - 1] = q
        else if (i < hits.length && !portions[i]) portions[i] = q
        else if (
          i === hits.length &&
          portions[i - 1] &&
          /^(个|颗|份|只|枚|杯|碗|包|瓶|袋|盒|片|条|块|勺)$/.test(portions[i - 1]?.[2] || "") &&
          /^(?:千克|公斤|毫升|克|kg|g|ml|升|l|斤|两)$/i.test(q[2])
        )
          portions[i - 1] = q
        else unknown.push(q[0])
      }
      if (i < hits.length) cursor = hits[i].index! + hits[i][0].length
    }
    hits.forEach((hit, i) => {
      const food = names.get(hit[0])!
      const saved = labels.get(food.name.normalize("NFKC").toLowerCase())
      const standard =
        saved && saved.food.measure === food.measure && food.id !== 9200000
          ? { ...saved.food, unit: food.unit, grams: food.grams }
          : saved?.food
      const amount = saved && !portions[i] ? saved : serving(standard || food, portions[i])
      if (!Number.isFinite(amount.g) || amount.g <= 0 || amount.g > 10000)
        unknown.push(food.name + (portions[i]?.[0] || ""))
      else items.push(amount)
    })
  }
  return { items, unknown }
}
export function mealPreview(foods: Food[], date: string, items: FoodItem[], editing?: string) {
  return totals([...foods.filter((e) => e.date === date && e.id !== editing), ...items])
}
// Match the displayed total before subtracting. At half a kcal, rounding
// the difference instead would put the saved amount 1 kcal above its preview.
export function remainingKcal(target: number, logged: number) {
  return target - Math.round(logged)
}
export function nutritionNotes(day: Pick<FoodItem, "protein" | "fiber" | "kcal">, prefs: Goals) {
  const diff = (k: "protein" | "fiber") => round(prefs[k] - round(day[k]))
  const left = remainingKcal(prefs.kcal, day.kcal)
  const messages: string[] = []
  if (left < 0) messages.push("已记录热量比目标多 " + Math.abs(left) + " 千卡，留意份量和烹调用油。")
  if (diff("protein") > 0)
    messages.push(
      "距蛋白质目标还有 " +
        pretty(diff("protein")) +
        " g，" +
        (left > 0 ? "可考虑鸡蛋、豆腐或无糖酸奶。" : "下次可用瘦肉或豆腐替换部分高脂食物。"),
    )
  if (diff("fiber") > 0)
    messages.push("膳食纤维还差 " + pretty(diff("fiber")) + " g，下一餐可用豆类或全谷物替换部分精制主食。")
  if (!messages.length) messages.push("蛋白质和膳食纤维都已达到你设定的目标。")
  return messages
}
