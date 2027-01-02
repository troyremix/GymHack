import { foodTable } from "./food-table"
import { foodKey, servingSize, usableFoodName, type LoggedFood } from "./food-portion"
import { indexFoods, type FamiliarFood } from "./food-memory"
import { brandNames, menuItem, menuSearch } from "./menus/catalog"
import { extractMenu, noodleExtras, sharedMeal } from "./menus/recognize"
import { dishes, inferDish, pantry } from "./cuisine"
import { numbers } from "./numerals"
import { pretty, round } from "./date"
import { totals, type Food, type FoodItem } from "./model"
import type { Goals } from "./targets"
import { dishesCatalog, extractDrinks, normalizeDrinks, type CatalogFood } from "./local-foods"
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
const catalog: CatalogFood[] = [...foods, ...dishesCatalog, ...pantry, ...dishes]
const liquid =
  /^(椰子水|无糖杏仁奶|啤酒|红葡萄酒|红茶|绿茶|黑咖啡|可乐|苹果汁|葡萄汁|胡萝卜汁|无糖豆浆|全脂牛奶|低脂牛奶|脱脂牛奶)$/
for (const food of catalog) if (liquid.test(food.name)) food.measure = "ml"
export type Serving = {
  food: CatalogFood
  g: number
  unitLabel: string
  guessed: boolean
  original?: FoodItem
  confirmedLabel?: FoodItem
  aliases?: string[]
  memory?: "常用份量" | "个人标签" | "上次记录"
  picked?: boolean
}
// Keep verified entries and established aliases ahead of approximate recipes.
const aliases = new Map<string, CatalogFood>()
for (const f of catalog)
  for (const alias of f.names) {
    const name = alias.normalize("NFKC").toLowerCase()
    if (!aliases.has(name)) aliases.set(name, f)
  }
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
const quantity = String.raw`(?:\d+(?:\.\d+)?|半|[一二三四五六七八九十百千两零]+(?:点[零一二三四五六七八九]+)?)`
const measure = String.raw`(?:千克|公斤|毫升|克|kg|g|ml|升|l|斤|两|个|份|颗|碗|杯|罐|瓶|包|袋|笼|盒|块|只|勺|片|根|把|瓣|张|条|枚|盘|碟|串|道|盅|口|支|尾|壶|客|对|大盘|小盘|大碗|小碗|大份|小份|大碟|小碟)`
// Capture the entire range as a single measurement, even if both ends use a
// unit. Otherwise unpunctuated dictation may split the first endpoint away.
const separator = /(?:[-–—~至到]|或者?)/
const measured = String.raw`(${quantity}(?:\s*${measure}?\s*${separator.source}\s*${quantity})?)\s*(${measure})`
const amounts = new RegExp(measured + "?", "gi")
const boundaries = new RegExp(measured, "gi")
function gramsFor(food: CatalogFood, qty: number, measure: string) {
  // A label for two portions already includes both. Count only matching
  // units, without multiplying by the number printed on the label again.
  if (food.measure === "份") return !measure || measure === food.unit ? qty : NaN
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
  if (/^[大小][份盘碗碟]$/.test(measure))
    return gramsFor(food, qty * (measure[0] === "大" ? 1.5 : 0.7), measure[1])
  if (measure in units) return units[measure] * qty
  if (food.pieces && /^(块|只|个|颗|条|根|对|枚|支)$/.test(measure))
    return (qty * (measure === "对" ? 2 : 1) * food.grams) / food.pieces
  if (food.menu && /^(盒|包)$/.test(measure) && food.unit === "份") return qty * food.grams
  if (food.menu && measure === "片" && /毛肚|牛肉|肥牛|羊肉|鱼片|午餐肉|土豆片|藕片/.test(food.name))
    return qty * 15
  if (
    /^(盘|碟|碗)$/.test(measure) &&
    /水饺|馄饨|饺子|抄手|云吞|煎饺|锅贴/.test(food.name) &&
    food.unit === "个"
  )
    return qty * (measure === "盘" ? 240 : measure === "碟" ? 120 : 200)
  if (measure === "份" && food.servingGrams) return qty * food.servingGrams
  if (measure === food.unit || /^(份|盘|碟|道|客|盅)$/.test(measure)) return qty * food.grams
  if (measure === "口") return qty * 15
  if (measure === "串") return qty * 35
  if (measure === "块" && /肉|排骨|牛腩|鸡块|肥牛/.test(food.name)) return qty * 30
  if (measure === "片" && /肉|肥牛|鱼片/.test(food.name)) return qty * 15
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
      烤栗子: 10,
      熟生蚝: 25,
      夏威夷果: 3,
      碧根果: 3,
    }
    if (each[food.name]) return each[food.name] * qty
  }
  if (measure === "笼" && /烧麦|烧卖|虾饺|包/.test(food.name))
    return qty * food.grams * (food.name.includes("小笼") ? 8 : 4)
  if (measure === "碗" && /[饭粉面粥汤羹]$|麻辣烫|冒菜|米线|泡馍/.test(food.name)) return qty * food.grams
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
const weightUnits = /^(?:kg|公斤|千克|克|g|斤|两|ml|毫升|升|l)$/i
function quantityNumber(raw: string) {
  return Number(numbers(raw.replace(/^半$/, "0.5")))
}

const endpoint = new RegExp(`^(${quantity})\\s*(${measure})?$`, "i")
function rangeChoices(raw: string, unit: string) {
  if (separator.test(raw)) {
    const [first, last] = raw.split(separator)
    const left = first.trim().match(endpoint)
    // Different units need a concrete input, not two weights in the same unit.
    if (!left || (left[2] && left[2].toLowerCase() !== unit)) return []
    return [quantityNumber(left[1]), quantityNumber(last.trim())]
  }
  // In speech 两三个 and 两三百 are alternatives. Keep explicit tens (二十三)
  // and the weight unit 两 separate from the count.
  const pair = raw.match(
    /^([一二两三四五六七八九十百千零]*[十百千])?([一二两三四五六七八九])([一二两三四五六七八九])([十百千]?)$/,
  )
  if (!pair) return
  const [, prefix = "", first, second, scale] = pair
  const a = quantityNumber(prefix + first + scale)
  const b = quantityNumber(prefix + second + scale)
  return a === b ? [] : [Math.min(a, b), Math.max(a, b)]
}

export type FoodQuantity = {
  food: CatalogFood
  phrase: string
  unit: string
  choices: number[]
}
function pendingQuantity(
  food: CatalogFood,
  amount: RegExpMatchArray | undefined,
  name: string,
): FoodQuantity | undefined {
  if (!amount) return
  const unit = amount[2]?.toLowerCase() || ""
  const choices = rangeChoices(amount[1], unit)
  // Ask for the total number of pieces. A reference weight for one dumpling
  // cannot tell us how many are in a restaurant serving.
  const servingOfPieces =
    /^[大小]?份$/.test(unit) &&
    !food.menu &&
    !food.servingGrams &&
    food.measure !== "份" &&
    aliases.get(name)?.unit === "个"
  const packagedPieces = food.menu && /^(盒|包|袋)$/.test(unit) && /^(个|块|只)$/.test(food.unit)
  if (!servingOfPieces && !packagedPieces && !choices) return
  return {
    food,
    phrase: amount[0] + name,
    unit: packagedPieces ? food.unit : servingOfPieces ? "个" : unit || food.unit,
    choices: servingOfPieces || packagedPieces ? [] : (choices ?? []),
  }
}
function clarifiesServing(unit: string | undefined, nextUnit: string, food?: CatalogFood) {
  return (
    /^[大小]?份$/.test(unit || "") &&
    (weightUnits.test(nextUnit) || (/^[个只颗枚]$/.test(nextUnit) && food?.unit === "个"))
  )
}
export function resolveQuantity(pending: FoodQuantity, qty: number, unit = pending.unit) {
  const item = measuredServing(pending.food, qty, unit)
  if (item.g > 0 && item.g <= 10000 && Number.isFinite(item.g)) return item
}
export function serving(food: CatalogFood, amount?: RegExpMatchArray): Serving {
  return measuredServing(food, amount ? quantityNumber(amount[1]) : 1, amount?.[2]?.toLowerCase() || "")
}
function measuredServing(food: CatalogFood, qty: number, unit: string): Serving {
  const precision = food.custom && !food.estimated ? 2 : 1
  const grams = round(gramsFor(food, qty, unit), precision)
  const unitLabel = unit || qty < 15 ? pretty(qty, 2) + (unit || food.unit) : ""
  return {
    food,
    g: grams,
    unitLabel,
    guessed: !weightUnits.test(unit),
  }
}
// A pasted estimate describes the entire quantity consumed. Preserve "two"
// or "half" in the existing portion text so the next identical order isn't
// accidentally doubled or halved. No prompt or raw reply is stored.
export function estimatedServing(item: FoodItem, phrase?: string): Serving {
  if (!phrase || !phrase.includes(item.name)) return recall(item)
  const remaining = phrase.replace(item.name, "")
  const amount = [...remaining.matchAll(boundaries)]
  if (amount.length !== 1 || weightUnits.test(amount[0][2]) || rangeChoices(amount[0][1], amount[0][2]))
    return recall(item)
  const guess = serving(recall(item).food, amount[0])
  if (!(guess.g > 0) || !guess.unitLabel) return recall(item)
  return recall({ ...item, portion: guess.unitLabel + " · 约" + item.portion })
}
function standardServing(food: CatalogFood, saved?: Serving) {
  if (!saved) return food
  const label = saved.original?.portion.match(/^(\d+(?:\.\d+)?)\s*([大小]?)([\u4e00-\u9fff]) · 约/)
  if (food.id !== 9200000 && saved.food.measure === food.measure) {
    const servingGrams =
      !food.menu && label && label[3] === "份" && Number(label[1])
        ? saved.g / (Number(label[1]) * (label[2] === "大" ? 1.5 : label[2] === "小" ? 0.7 : 1))
        : undefined
    return {
      ...saved.food,
      unit: food.unit,
      grams: food.grams,
      menu: food.menu,
      pieces: food.pieces,
      ...(servingGrams ? { servingGrams } : {}),
    }
  }
  if (!label || !Number(label[1])) return saved.food
  const multiplier = label[2] === "大" ? 1.5 : label[2] === "小" ? 0.7 : 1
  return { ...saved.food, unit: label[3], grams: saved.g / (Number(label[1]) * multiplier) }
}
export function servingUnit(food: CatalogFood) {
  return food.measure === "份" ? food.unit : food.measure || "g"
}
export function calculate(item: Serving): FoodItem {
  const { g, food, unitLabel, guessed } = item
  const size = pretty(g, food.custom && !food.estimated ? 2 : 1) + servingUnit(food)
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
  const size = servingSize(item.portion)
  const found = item.portion.match(/(\d+(?:\.\d+)?)\s*(g|克|ml|毫升|份)\s*$/i)
  const grams = size?.value || Number(found?.[1]) || 1
  const unit = size?.unit || found?.[2].toLowerCase()
  const measure = unit === "ml" || unit === "毫升" ? "ml" : unit === "g" || unit === "克" ? undefined : "份"
  const per100 = (x: number) => (100 * x) / grams
  const { name, kcal, protein, fiber, carbs, fat, custom, estimated } = item
  return {
    food: {
      id: 9200000,
      name,
      names: [name],
      grams,
      unit: measure === "ml" ? "杯" : measure === "份" && unit ? unit : "份",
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
  const q = query.trim().normalize("NFKC").toLowerCase()
  const seen = new Set<string>()
  const matches: CatalogFood[] = []
  const exact = menuItem(q) ?? aliases.get(q)
  const menu = menuSearch(q)
  if (brandNames.match(q)) return menu.slice(0, 10)
  for (const f of exact ? [exact, ...catalog] : catalog) {
    if (!seen.has(f.name) && (f === exact || f.names.some((n) => n.includes(q)))) {
      seen.add(f.name)
      matches.push(f)
      if (matches.length === 10) break
    }
  }
  return [...matches, ...menu.filter((f) => !seen.has(f.name))].slice(0, 10)
}
// React replaces the history array on sync, edits, deletion and undo.
// Cache only for that immutable snapshot, never by account name or in storage.
const memories = new WeakMap<LoggedFood[], ReturnType<typeof indexFoods>>()
function memoryOf(history: LoggedFood[]) {
  let memory = memories.get(history)
  if (!memory) {
    memory = indexFoods(history, (key) => menuItem(key) ?? aliases.get(key))
    memories.set(history, memory)
  }
  return memory
}
function familiarBase(item: FamiliarFood) {
  return item.catalog || recall(item.label || item.common || item.latest).food
}
export function personalAliases(name: string, history: LoggedFood[]) {
  const key = foodKey(name)
  const actual = menuItem(key) ?? aliases.get(key)
  return memoryOf(history).foods.get(actual ? foodKey(actual.name) : key)?.aliases
}

function personalized(food: CatalogFood, known?: FamiliarFood, portion?: RegExpMatchArray): Serving {
  const saved = known?.label && recall(known.label)
  const source = standardServing(food, saved)
  if (!portion && !food.explicitSize) {
    // Bare names keep the amount eaten even when the package label
    // describes one full serving. Explicit quantities use the label.
    const preferred = known?.common ?? known?.labelIntake
    if (preferred) {
      const usual = recall(preferred)
      // Older manual logs can say "2个" without the weight. Use the
      // catalog's own count unit only, never a generic mass for a bowl.
      if (
        usual.food.measure === "份" &&
        source.measure !== "份" &&
        usual.food.unit.replace(/^[大小]/, "") === source.unit
      ) {
        return { ...measuredServing(source, usual.g, usual.food.unit), memory: "常用份量" }
      }
      if (
        usual.food.measure === source.measure &&
        (source.measure !== "份" || usual.food.unit === source.unit)
      ) {
        // A portion supplies only the quantity. A later label can supersede
        // the old macros without overwriting the portion or past records.
        const label = preferred.portion.split("·")
        if (source.id === 9200000 && !saved) return { ...usual, memory: "常用份量" }
        return {
          food: source,
          g: usual.g,
          guessed: label.length > 1,
          unitLabel: label.length > 1 ? label[0].trim() : "",
          memory: known?.common ? "常用份量" : "个人标签",
        }
      }
    }
    if (saved) return { ...saved, memory: "个人标签" }
    if (food.id === 9200000 && known) return { ...recall(known.latest), memory: "上次记录" }
  }
  if (!portion && saved && source.measure === "份") return { ...saved, memory: "个人标签" }
  return { ...serving(source, portion), memory: saved ? "个人标签" : undefined }
}
export function foodSuggestions(query: string, history: LoggedFood[], limit = 10) {
  const q = foodKey(query)
  const brand = brandNames.match(q)
  const key = brand ? foodKey(brand.value.name) + q.slice(brand.term.length).trim() : q
  const { foods, frequent, aliases: personal } = memoryOf(history)
  const options: Serving[] = []
  const seen = new Set<string>()
  function add(food: CatalogFood, known?: FamiliarFood) {
    if (options.length >= limit) return
    const item = personalized(food, known)
    const key = foodKey(item.food.name)
    if (!seen.has(key) && item.g > 0 && item.g <= 10000) {
      seen.add(key)
      options.push(item)
    }
  }
  const exact = personal.get(q) || foods.get(key)
  if (exact) add(familiarBase(exact), exact)
  for (const known of q ? [...frequent, ...foods.values()] : frequent) {
    if (!known.count) continue
    if (options.length >= (q ? limit : 5)) break
    if (
      !q ||
      known.key.includes(key) ||
      known.aliases?.some((a) => foodKey(a).includes(q)) ||
      known.catalog?.names.some((a) => foodKey(a).includes(q))
    )
      add(familiarBase(known), known)
  }
  const candidates = brand ? menuSearch(q) : lookupFood(q)
  for (const food of candidates) {
    if (options.length >= limit) break
    add(food, foods.get(foodKey(food.name)))
  }
  return options
}
function leftOver(s: string) {
  return s.replace(
    /(?:早餐|早饭|午餐|午饭|晚餐|晚饭|加餐|刚刚|早上|晚上|中午|今早|今晚|今中午|今天|吃过|吃了?|喝了?|我|还有|配了?|共|另外|的|加了?|是|大约|大概|约|熟重|一共|了|饭后|训练后|训练前|今儿|宵夜|夜宵|点了|来|净重|左右|[\s:：()（）\u3000])/g,
    "",
  )
}
// Dictation often skips commas. Only split repeated measurements if they
// consistently precede or follow the foods. Avoid splitting 三杯鸡 or a
// count followed by a more precise weight such as 一盘（约150克）.
function splitOrders(piece: string, namedUnits: RegExp | null) {
  const masked = namedUnits ? piece.replace(namedUnits, (s) => "菜".repeat(s.length)) : piece
  const matches = [...masked.matchAll(boundaries)]
  if (matches.length < 2 || excluded.test(piece.replace(/不喝汤/g, ""))) return [piece]
  const prefix = !leftOver(piece.slice(0, matches[0].index))
  const last = matches.at(-1)!
  const suffix = !leftOver(piece.slice(last.index! + last[0].length))
  if (prefix === suffix) return [piece]
  const breaks = [0]
  for (let i = 1; i < matches.length; i++) {
    const prev = matches[i - 1]
    const end = prev.index! + prev[0].length
    const start = matches[i].index!
    if (!leftOver(piece.slice(end, start))) return [piece]
    breaks.push(prefix ? start : end)
  }
  return breaks.map((from, i) => piece.slice(from, breaks[i + 1]).trim())
}
const decoration =
  /^(?:(?:特色|招牌菜|招牌|秘制|家常版?|现炒|私房|农家|外卖|食堂|正宗|经典|湖南|四川|重庆|新疆|广东|广西|湘味|川味|川式|粤式|港式|广式|徽派|新式|上海|懒人|简易版?|老式|手工|速冻|乡村|台式|家里做|自制|自家|空气炸锅|烤箱版|微波炉|电饭煲|蒸箱|现做|新鲜|清淡|少盐|微辣|香辣味|汉堡王|必胜客|沙县小吃)的?)+/
function findDishes(piece: string, names: Map<string, CatalogFood>) {
  const words = piece.replace(boundaries, "|").split(/[|\ue000-\uf8ff]/)
  for (const raw of words) {
    const word = raw
      .trim()
      .replace(
        /^(?:我的?|今天|午餐|早餐|晚餐|今早|今晚|早饭|午饭|晚饭|加餐|早上|晚上|中午|午间|夜宵|宵夜|训练后|训练前|刚刚|吃了?|喝了?|点了?|是|加了?|来了?|大约|约|大概|有|的|[ :：()])+/,
        "",
      )
      .replace(/[\s()的]+$/, "")
      .replace(/(?:熟重|净重|共|大约|大概|约)$/, "")
      .trim()
    if (!word || names.has(word) || brandNames.match(word)) continue
    const known = aliases.get(word) ?? (word === "鸡" ? aliases.get("鸡肉") : undefined)
    if (known) {
      names.set(word, known)
      continue
    }
    if (word.includes(" ")) continue
    const oil = word.match(/^(少油|不放油|不加油|无油|多油)|(?:少油|不放油|不加油|无油|多油)$/)?.[0]
    const plain = (oil ? word.replace(oil, "") : word).replace(/(^的|的$)/g, "")
    const simple = plain.replace(decoration, "")
    const base = simple.replace(/(?:丝|丁|片|段|条|块|粒|末|泥)$/, "")
    const ref =
      aliases.get(plain) ?? aliases.get(simple) ?? (base.length >= 2 ? aliases.get(base) : undefined)
    const guess =
      ref && simple.length >= 2
        ? { ...ref, name: word, names: [word], estimated: true, basis: ref.name }
        : inferDish(plain)
    if (!guess) continue
    if (oil && guess.fat !== undefined && /炒|煎|烤|拌|烧|焖|煸|油|爆/.test(plain)) {
      // "少油" has no measured value. Only adjust the estimated cooking fat,
      // never discard the intrinsic fat in the meat, or alter a personal label.
      const change = oil === "多油" ? 3 : -Math.min(guess.fat * 0.6, oil === "少油" ? 3 : 5)
      names.set(word, {
        ...guess,
        name: word,
        names: [word],
        fat: round(guess.fat + change),
        kcal: round(guess.kcal + 9 * change),
      })
    } else if (!oil) names.set(word, guess)
  }
}
const excluded =
  /没吃|没喝|没有|不吃|不喝|别算|不要|取消|没点|打算|准备吃|不计入|想吃|想喝|要不要|能不能|一点(?![零一二三四五六七八九])|几口|几块/
export function canEstimate(missing: string[]) {
  return (
    missing.length > 0 &&
    missing.length <= 20 &&
    missing.every((part) => part.length <= 80 && !excluded.test(part) && !/请核对|原餐没有/.test(part))
  )
}
// Protect a personal name before parsing component words like "拿铁" or
// "鸡蛋". Do not replace a substring inside a different food or brand.
// Short-lived tokens never go into the journal, suggestions or handoff text.
function personalNames(input: string, memory: ReturnType<typeof indexFoods>) {
  const tokens = new Map<string, CatalogFood>()
  const present = new Map<string, FamiliarFood>()
  for (const [name, item] of memory.aliases) if (input.includes(name)) present.set(name, item)
  for (const [name, item] of memory.foods) {
    if (item.catalog || !input.includes(name) || !usableFoodName(name)) continue
    if (item.label || !present.has(name)) present.set(name, item)
  }
  if (!present.size) return { text: input, tokens }
  const text = input.replace(new RegExp(lookup(present.keys()), "gi"), (name: string, pos: number) => {
    const entry = present.get(name)!
    const before = input
      .slice(0, pos)
      .split(/[,、+;。/\n]|以及|和|还有|外加|配了?/)
      .at(-1)!
    const after = input.slice(pos + name.length).split(/[,、+;。/\n]|以及|和|还有|外加|配了?/)[0]
    const modifiers = /(?:超大|大|中|小)杯|冰的?|热的?|少冰|去冰|无糖|半糖|少糖|[一二三四五六七八九\d]分糖/g
    if (
      leftOver(before.replace(modifiers, "").replace(boundaries, "")) ||
      leftOver(after.replace(modifiers, "").replace(boundaries, ""))
    )
      return name
    const food = familiarBase(entry)
    if (food.menu && (before + after).match(modifiers)) {
      return food.name
        .replace(/（[^（）]+）$/, "")
        .normalize("NFKC")
        .toLowerCase()
    }
    const token = String.fromCharCode(0xf100 + tokens.size)
    tokens.set(token, food)
    return token
  })
  return { text, tokens }
}
export function parseFood(s: string, personal: LoggedFood[] = []) {
  const items: Serving[] = [],
    pending: FoodQuantity[] = [],
    unknown: string[] = []
  const normalized = noodleExtras(
    s
      .replace(/[\ue000-\uf8ff]/g, " ")
      .normalize("NFKC")
      .toLowerCase(),
  )
    .replace(/^(?:请)?(?:帮我|给我)?(?:记一下|记录一下|记录|记下)\s*/, "")
    .replace(/三文治/g, "三明治")
    .replace(/(汉堡王|必胜客)(?=[一二三四五六七八九十两半\d]+(?:份|块|个))/g, "")
    .replace(/\s+(?=微辣|少油|多油|少盐|去皮|带皮)/g, "")
    .replace(/(微辣|少盐)(?=$|[，,+、。])/g, "")
    .replace(
      /(?:[一1]([份碗盘碟]))?\s*\(?\s*(?:只?吃了|只?喝了)?一半\)?(?![份碗盘碟])/g,
      (_, unit) => "半" + (unit || "份"),
    )
    .replace(
      /([二两三四五六七八九十\d])分之([一二两三四五六七八九\d])|([1-9])\/([2-9])(?!\d)/g,
      (match, bottom, top, a, b) => {
        const fraction = a ? Number(a) / Number(b) : Number(numbers(top)) / Number(numbers(bottom))
        return fraction > 0 && fraction < 1 ? String(Number(fraction.toFixed(4))) : match
      },
    )
    .replace(/碗饭/g, "碗米饭")
    .replace(/西蓝花/g, "西兰花")
    .replace(
      /(?:再?加上?|配上?)(?=[一两二三四五六七八九十半\d].{0,2}(?:份|盘|碗|杯|个|克|g|块|盒|串|只))/g,
      ",",
    )
    .replace(/(?:^|(?<=[,、+;\s]))(?!大盘鸡)(小|大)(份|碗|盘|碟)/g, "一$1$2")
    .replace(/(午饭|午餐|晚餐|早餐|晚饭|吃了|点了)(?!大盘鸡)([小大][份碗盘碟])/g, "$1一$2")
    .replace(/(^|[、,\s+]|[盘份克片碗])和牛(?!肉)/g, "$1雪花牛肉")
    .replace(/(?:加了?|加上)(?=米饭|白饭|蛋炒饭|青菜|鸡蛋|鸡肉|牛肉|面条|蔬菜|水果)/g, ",")
    .replace(/[(]\s*(少油|少盐|不放油|不加油|无油|多油|生重|熟重|带皮|去皮)\s*[)]/g, "$1")
    .replace(/加蛋(?=[\s,、。;+]|$)/g, ",一个鸡蛋")
    .replace(/(^|加|配|来)个蛋(?=[\s,，、。;；+]|$)/g, "$1一个鸡蛋")
    .replace(/([一二两三四五六七八九十半\d])\s*(个|颗|枚)蛋(?=[\s,，、。;；+]|$)/g, "$1$2鸡蛋")
    .replace(/(?:再?加了?|加上)(?=一?个鸡蛋|鸡蛋|个蛋)/g, ",")
    .replace(/(\d+(?:\.\d+)?)\s*(?:毫升|ml)\s*(?:的)?(?=星巴克|瑞幸)/g, "$1ml")
    .replace(
      /(\d+(?:\.\d+)?|[一二三四五六七八九十两]+)\s*(碗|斤|瓶|只|杯|片|个|根|份|盒|勺|块|包|袋|罐|条|枚|盘|碟|串)\s*半(?![碗斤瓶只杯片个根份盒勺块包袋罐条枚盘碟串])/g,
      (_, n: string, u: string) => String(Number(numbers(n)) + 0.5) + u,
    )
    .replace(/(\d+)\s*(?:个|只)?\s*半(?=[碗盒杯个])/g, (_, q) => String(+q + 0.5))
    .replace(new RegExp(`([一二三四五六七八九十两半]+)两(?![百千十]|${measure})`, "gi"), (_, n: string) => {
      const range = rangeChoices(n, "两")
      return (range?.length ? range.join("到") : quantityNumber(n)) + "两"
    })
  const personalInput = personalNames(normalized, memoryOf(personal))
  const menu = extractMenu(normalizeDrinks(personalInput.text))
  const { text: input, drinksByToken } = extractDrinks(menu.text)
  const memory = memoryOf(personal)
  // Only compile aliases which are actually present in this short utterance.
  const names = new Map<string, CatalogFood>()
  for (const [n, f] of aliases) if (input.includes(n) && (n.length > 1 || f.id < 9400000)) names.set(n, f)
  for (const [alias, known] of memory.aliases) {
    if (input.includes(alias) && !names.has(alias)) names.set(alias, familiarBase(known))
  }
  for (const [token, drink] of drinksByToken) names.set(token, drink)
  for (const [token, dish] of menu.tokens) names.set(token, dish)
  for (const [token, food] of personalInput.tokens) names.set(token, food)
  const restored = (s: string) =>
    s
      .trim()
      .replace(/[\uec00-\uefff]/g, (t) => menu.unresolved.get(t) || "")
      .replace(/[\ue000-\uf8ff]/g, (t) => names.get(t)?.name || "")
  const pieces = input.split(
    /[,，、\n;+；。/]+|(?:以及|和(?!风)|还有|加上|搭配|再来|外加|另外|配了?)|\s+and\s+/,
  )
  const named = [...names.keys()].filter((n) => n.search(boundaries) >= 0)
  const namedUnits = named.length ? new RegExp(lookup(named), "gi") : null
  for (const piece of pieces.flatMap((s) => splitOrders(s, namedUnits))) {
    if (!piece.trim()) continue
    if (
      sharedMeal.test(piece) ||
      (excluded.test(piece) && !aliases.has(piece.replace(boundaries, "").trim()))
    ) {
      unknown.push(restored(piece))
      continue
    }
    // Match the whole dish before looking up any ingredient contained in it.
    // Keep quantities in place for the existing prefix/suffix portion parser.
    findDishes(piece, names)
    const pattern = new RegExp(lookup(names.keys()) || "(?!)", "gi")
    const hits = [...piece.matchAll(pattern)]
    if (!hits.length) {
      if (leftOver(piece)) unknown.push(restored(piece))
      continue
    }
    // Match servings on either side of each food, including unpunctuated dictation.
    const portions: (RegExpMatchArray | undefined)[] = new Array(hits.length)
    let cursor = 0
    let partial = false
    for (let i = 0; i <= hits.length; i++) {
      const gap = piece.slice(cursor, hits[i]?.index)
      const qs = [...gap.matchAll(amounts)]
      const rest = leftOver(gap.replace(amounts, ""))
      if (rest) partial = true
      for (const q of qs) {
        // A space before a count binds it to the following item, e.g.
        // "巨无霸 两份薯条". A space after it still means "原味鸡两块 蛋挞".
        if (
          i > 0 &&
          i < hits.length &&
          !portions[i] &&
          qs.length === 1 &&
          names.get(hits[i - 1][0])?.menu &&
          /^\s/.test(gap) &&
          gap.trimStart() === q[0]
        )
          portions[i] = q
        else if (i < hits.length && clarifiesServing(portions[i]?.[2], q[2], names.get(hits[i][0])))
          portions[i] = q
        else if (i > 0 && !portions[i - 1]) portions[i - 1] = q
        else if (i < hits.length && !portions[i]) portions[i] = q
        else if (
          i === hits.length &&
          portions[i - 1] &&
          /^[大小]?(个|颗|份|只|枚|杯|碗|包|瓶|袋|盒|片|条|块|勺|盘|碟|串|道)$/.test(
            portions[i - 1]?.[2] || "",
          ) &&
          (weightUnits.test(q[2]) || clarifiesServing(portions[i - 1]?.[2], q[2], names.get(hits[i - 1][0])))
        )
          portions[i - 1] = q
        else unknown.push(q[0])
      }
      if (i < hits.length) cursor = hits[i].index! + hits[i][0].length
    }
    if (partial) {
      // Never charge for a fragment of an unknown dish, e.g. the apple in a phone name.
      unknown.push(restored(piece))
      continue
    }
    hits.forEach((hit, i) => {
      const food = names.get(hit[0])!
      const known = memory.foods.get(foodKey(food.name))
      const saved = known?.label && recall(known.label)
      const standard = standardServing(food, saved)
      const ask = pendingQuantity(standard, portions[i], hit[0].match(/[\ue000-\uf8ff]/) ? food.name : hit[0])
      if (ask) {
        pending.push(ask)
        return
      }
      const amount = personalized(food, known, portions[i])
      if (!Number.isFinite(amount.g) || amount.g <= 0 || amount.g > 10000)
        unknown.push(food.name + (portions[i]?.[0] || ""))
      else items.push(amount)
    })
  }
  return { items, unknown, pending }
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
