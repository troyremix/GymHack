import { type Food, type FoodItem, type Of, totals } from "./model"
import { round, shift } from "./date"
import { calculate, foods, parseFood, recall, type FoodQuantity, type Serving } from "./nutrition"
import type { Goals } from "./targets"
const meals: Record<string, Food["meal"]> = {
  早饭: "早餐",
  今早: "早餐",
  今晚: "晚餐",
  早上: "早餐",
  早餐: "早餐",
  午饭: "午餐",
  午餐: "午餐",
  中午: "午餐",
  晚餐: "晚餐",
  晚饭: "晚餐",
  晚上: "晚餐",
  加餐: "加餐",
  宵夜: "加餐",
  夜宵: "加餐",
}
const mealRE = /早餐|早饭|早上|今早|今晚|午餐|午饭|中午|晚餐|晚饭|晚上|加餐|宵夜|夜宵/
type Result = {
  items: Serving[]
  unknown: string[]
  pending?: FoodQuantity[]
  meal?: Food["meal"]
  from?: string
  issue?: string
}
const compact = (s: string) => s.normalize("NFKC").trim().toLowerCase()
function change(items: Serving[], raw: string, history: Food[], unknown: string[], pending: FoodQuantity[]) {
  const s = raw.trim().replace(/^饭(?=减半|少一半|少半碗|不要|去掉)/, "米饭")
  if (!s) return
  const minus = /^(?:减掉?|少了?|去掉?|不要|不加|拿掉|不吃|删掉)/.test(s)
  const half = /(?:减半|少一半|只要一半|只吃一半|少半份)$/.test(s)
  const drop = /(?:去掉|不要|不吃|删掉)$/.test(s)
  const replace = /改成|换成|改为/.test(s)
  const target = s
    .replace(/^(?:再加上?|多加?|加上?|加了|再来|另外|减掉?|少了?|去掉?|不要|不加|拿掉|不吃|删掉)/, "")
    .replace(/(?:减半|少一半|只要一半|只吃一半|少半份|去掉|不要|不吃|删掉)$/, "")
    .replace(/改成|换成|改为/, "")
    .replace(/^个蛋$/, "一个鸡蛋")
    .replace(/^蛋$/, "鸡蛋")
    .replace(/^饭$/, "米饭")
    .replace(/^个/, "一个")
  const parsed = parseFood(target, history)
  if (!minus && !half && !drop && !replace) {
    items.push(...parsed.items)
    pending.push(...parsed.pending)
    unknown.push(...parsed.unknown)
    return
  }
  if (parsed.pending.length) {
    unknown.push(raw + "（请核对调整数量）")
    return
  }
  const part = parsed.items[0]
  if (parsed.unknown.length || parsed.items.length !== 1 || !part) {
    unknown.push(raw)
    return
  }
  const matches = items.filter(
    (it) => part.food.names.includes(it.food.name) || it.food.name === part.food.name,
  )
  if (!matches.length) {
    unknown.push(raw + "（原餐没有这项明细）")
    return
  }
  const total = matches.reduce((sum, it) => sum + it.g, 0)
  const full = drop || (minus && !/[一二三四五六七八九十两半\d]/.test(target))
  const next = half ? total / 2 : full ? 0 : replace ? part.g : total - part.g
  if (
    next < 0 ||
    matches.some((it) => it.food.measure !== matches[0].food.measure) ||
    (!half && !full && matches[0].food.measure !== part.food.measure)
  ) {
    unknown.push(raw + "（请核对原份量）")
    return
  }
  for (const it of matches) {
    it.g = round((it.g * next) / total)
    it.unitLabel = ""
    it.guessed = false
    if (!it.g) items.splice(items.indexOf(it), 1)
  }
}
// Interpret references before normal food parsing. A failed substitution never
// silently turns into an addition or changes the source record.
export function understandMeal(
  input: string,
  date: string,
  chosen: Food["meal"],
  history: Food[],
  recipes: Of<"recipe">[] = [],
): Result {
  const s = compact(input).replace(/^(?:今天|今日|我今天|我的)/, "")
  const explicit = s.match(mealRE)
  const first = explicit?.index === 0 ? meals[explicit[0]] : undefined
  const head = first ? s.slice(explicit![0].length).replace(/^[:\s吃喝了是]+/, "") : s
  const ref = head
    .replace(/^(?:和|跟|照着?|同|还是|复制|再来一份|照旧|老样子的?)\s*/, "")
    .replace(/^老样子的?/, "")
  const recipe = [...recipes]
    .sort((a, b) => b.name.length - a.name.length)
    .find(
      (r) =>
        ref.startsWith(compact(r.name)) &&
        /^(?:$|[,\s+、。]|再?加|少|去掉|不要|减|一样)/.test(ref.slice(compact(r.name).length)),
    )
  let source: FoodItem[] = []
  let from = "",
    tail = "",
    meal = first
  if (recipe) {
    source = recipe.items
    from = recipe.name
    tail = ref.slice(compact(recipe.name).length)
  } else {
    const marker = ref.match(/一样|相同|照旧|一样的|老样子/)
    const reference = marker ? ref.slice(0, marker.index) : ref
    const isDay = /^(?:昨天|昨日|前天|昨早|昨晚|上次|上回)/.test(reference)
    if (!marker && !isDay && !/^(?:照旧|复制|跟|和(?!牛|风))/.test(head))
      return { ...parseFood(s, history), meal }
    const sourceMeal = reference.match(mealRE)
    const src = sourceMeal
      ? meals[sourceMeal[0]]
      : reference.startsWith("昨早")
        ? "早餐"
        : reference.startsWith("昨晚")
          ? "晚餐"
          : first || chosen
    meal = first || (isDay ? src : chosen)
    const last = /上次|上回/.test(reference)
    const day = last
      ? history
          .filter((e) => e.meal === src && e.date < date)
          .map((e) => e.date)
          .sort()
          .at(-1)
      : shift(date, /前天/.test(reference) ? -2 : isDay ? -1 : 0)
    const label = last ? "上次" : isDay ? (/前天/.test(reference) ? "前天" : "昨天") : "今天"
    from = label + src
    if (!isDay && !sourceMeal)
      return { meal, items: [], unknown: [], issue: "告诉我是哪一餐，例如「跟昨天早餐一样」。" }
    source = history.filter((e) => e.date === day && e.meal === src)
    if (!source.length)
      return { meal, items: [], unknown: [], issue: from + "没有记录，可以直接写食物和份量。" }
    tail = marker
      ? ref.slice(marker.index! + marker[0].length)
      : ref.replace(/^(?:昨天|昨日|前天|昨早|昨晚|上次|上回|今天)?的?/, "").replace(mealRE, "")
  }
  const items = source.map(recall)
  const unknown: string[] = []
  const pending: FoodQuantity[] = []
  for (const raw of tail
    .replace(/^一样/, "")
    .replace(/(减半|少一半|不要了?)(?=再?加|少|去掉)/g, "$1,")
    .split(/[,，。；;、+\n]|(?:再加|另外加|再来)/)) {
    change(items, raw, history, unknown, pending)
  }
  return { items, unknown, pending, meal, from }
}

const avoidGroups: Record<string, RegExp> = {
  奶: /奶|乳清|乳酪|芝士/,
  乳糖: /奶|乳清|乳酪|芝士/,
  蛋: /鸡蛋|水煮蛋|蛋清|荷包蛋|茶叶蛋|鸡蛋白/,
  豆: /豆|大豆/,
  坚果: /杏仁|腰果|核桃|花生|坚果|开心果/,
  海鲜: /鱼|虾|蟹|海鲜/,
  肉: /肉|牛排|鸡胸|鸡腿|火鸡|猪|羊/,
  素食: /肉|鱼|虾|牛排|鸡胸|鸡腿|火鸡|猪|羊/,
  纯素: /奶|蛋|乳|肉|鱼|虾|牛排|鸡胸|鸡腿|火鸡|猪|羊/,
}
function excludes(it: Serving, avoid: string) {
  const name = it.food.names.join(" ")
  return compact(avoid)
    .split(/[\s,，、/;；]+/)
    .filter(Boolean)
    .some((a) => name.includes(a) || avoidGroups[a]?.test(name))
}
const choices: [string, number[]][] = [
  ["熟鸡胸肉", [60, 100, 150]],
  ["水煮蛋", [50, 100]],
  ["蛋清", [66, 99]],
  ["脱脂希腊酸奶", [100, 150, 200]],
  ["豆腐", [100, 150, 200]],
  ["熟毛豆", [80, 120, 150]],
  ["熟鹰嘴豆", [80, 120]],
  ["熟扁豆", [80, 120]],
  ["熟西兰花", [100, 150, 200]],
  ["熟菠菜", [100, 160]],
  ["苹果", [150]],
  ["香蕉", [118]],
  ["干燕麦片", [30, 50]],
  ["树莓", [80, 120]],
  ["杏仁", [15]],
  ["煮红薯", [100, 150]],
  ["熟虾仁", [70, 100]],
  ["水浸金枪鱼", [80, 120]],
  ["全麦面包", [32, 64]],
]
const staples = choices.flatMap(([n, portions]) =>
  portions.map((g) => ({ food: foods.find((f) => f.name === n)!, g, unitLabel: "", guessed: false })),
)
export function suggestMeals(goals: Goals, day: ReturnType<typeof totals>, history: Food[], avoid = "") {
  const calories = Math.floor(goals.kcal - day.kcal),
    protein = round(Math.max(0, goals.protein - day.protein)),
    fiber = round(Math.max(0, goals.fiber - day.fiber))
  if (calories < 1 || (!protein && !fiber)) return []
  const recent = new Map<string, Serving>()
  for (const f of history) {
    if (f.name === "蛋白质补充" || f.kcal <= 0 || recent.has(f.name) || f.kcal > calories) continue
    // When avoiding an ingredient prefer single, known foods with aliases.
    const item = recall(f)
    const catalog = foods.find((c) => c.name === f.name)
    if (avoid && (!catalog || f.custom || f.estimated)) continue
    if (catalog) item.food.names = catalog.names
    recent.set(f.name, item)
    if (recent.size === 24) break
  }
  const candidates = [...recent.values(), ...staples]
    .filter((i) => !excludes(i, avoid))
    .map((item) => ({ item, macros: calculate(item) }))
  const ranked: { items: Serving[]; sum: ReturnType<typeof totals>; score: number }[] = []
  for (const [i, a] of candidates.entries()) {
    for (const b of [undefined, ...candidates.slice(i + 1)]) {
      if (a.item.food.name === b?.item.food.name) continue
      const pair = b ? [a, b] : [a]
      const sum = totals(pair.map((c) => c.macros))
      if (
        sum.kcal <= 0 ||
        sum.kcal > calories ||
        sum.protein > Math.max(50, protein * 2) ||
        sum.fiber > Math.max(16, fiber * 2)
      )
        continue
      const covered =
        (protein ? Math.min(1, sum.protein / protein) : 0) + (fiber ? Math.min(1, sum.fiber / fiber) : 0)
      if (covered < 0.08) continue
      const score =
        covered +
        (sum.protein >= protein && sum.fiber >= fiber ? 1 : 0) -
        (sum.kcal / Math.min(800, calories)) * 0.14 +
        (pair.some((c) => recent.has(c.item.food.name)) ? 0.06 : 0) -
        (b ? 0.015 : 0)
      ranked.push({ items: pair.map((c) => c.item), sum, score })
    }
  }
  ranked.sort((a, b) => b.score - a.score)
  const best = ranked[0]
  if (!best) return []
  const alternative = ranked.find((r) =>
    r.items.every((i) => !best.items.some((x) => x.food.name === i.food.name)),
  )
  return alternative ? [best, alternative] : [best]
}
