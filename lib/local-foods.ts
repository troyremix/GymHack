// Local estimates, separate from FDC identifiers. Per 100 g unless noted.
// Typical portions vary by shop. All rows are explicitly labelled in the UI.
export type CatalogFood = {
  id: number
  name: string
  names: string[]
  grams: number
  unit: string
  kcal: number
  protein: number
  fiber: number
  carbs?: number
  fat?: number
  estimated?: boolean
  measure?: "ml" | "份"
  custom?: boolean
  basis?: string
  menu?: boolean
  pieces?: number
  explicitSize?: boolean
  servingGrams?: number
}
type Row = [string, number, string, number, number, number, number, number]
const dishes: Row[] = [
  [
    "糯米烧麦|烧麦|烧卖|烧麥|燒麥|燒賣|糯米烧卖|上海烧麦|香菇烧麦|糯米香菇烧麦|香菇糯米烧麦|烧梅|稍麦",
    50,
    "个",
    240,
    5,
    1,
    40.8,
    6.1,
  ],
  ["大烧麦|上海大烧麦|大烧卖|大糯米烧麦", 75, "个", 240, 5, 1, 40.8, 6.1],
  ["小烧麦|小烧卖|迷你烧麦|迷你烧卖", 30, "个", 240, 5, 1, 40.8, 6.1],
  ["鲜肉烧卖|鲜肉烧麦|肉烧麦|干蒸烧卖|广式烧卖|广式烧麦|干蒸烧麦|猪肉烧卖", 30, "个", 215, 11, 0.5, 15, 12],
  ["虾仁烧卖|虾仁烧麦|鲜虾烧麦|鲜虾烧卖|虾肉烧卖", 30, "个", 180, 12, 0.6, 15, 8],
  ["虾饺|水晶虾饺|虾饺皇", 30, "个", 174, 9, 0.5, 24, 4.8],
  ["小笼包|小笼汤包|小笼馒头|鲜肉小笼包|灌汤包|汤包", 30, "个", 230, 9, 0.8, 23, 11],
  ["肉包子|肉包|大肉包|猪肉包子|鲜肉包子|鲜肉包|包子|猪肉大葱包", 90, "个", 230, 8.5, 1.2, 29, 9],
  ["菜包子|菜包|青菜包|素菜包|香菇青菜包|素包子|蔬菜包|蔬菜包子", 80, "个", 180, 5, 2, 30, 4.5],
  ["叉烧包|蜜汁叉烧包", 70, "个", 245, 8, 1.1, 35, 8],
  ["馒头|白馒头|大馒头|花卷", 90, "个", 223, 7, 1.3, 46, 1.2],
  ["油条|炸油条", 55, "根", 388, 7, 1.1, 51, 17],
  ["茶叶蛋|卤蛋|卤鸡蛋", 50, "个", 145, 12.5, 0, 2, 9.6],
  ["豆腐脑|豆花|咸豆浆", 250, "碗", 49, 4, 0.5, 3, 2.3],
  ["鸡蛋灌饼|鸡蛋煎饼", 175, "个", 240, 7, 1.4, 30, 10],
  ["煎饼果子|杂粮煎饼|山东煎饼|煎饼馃子", 220, "个", 226, 7, 2.1, 29, 9],
  ["手抓饼|葱油饼", 110, "张", 325, 6, 1.1, 42, 15],
  ["蛋挞|葡式蛋挞|蛋塔", 55, "个", 330, 6, 0.5, 31, 20],
  ["牛角包|可颂|羊角包", 60, "个", 406, 8, 2.6, 46, 21],
  ["三明治|鸡蛋三明治|火腿三明治|火腿鸡蛋三明治", 150, "份", 215, 10, 1.8, 24, 8.8],
  ["生煎包|生煎馒头|生煎", 35, "个", 250, 9, 1.1, 25, 12.7],
  ["煎饺|锅贴", 30, "个", 250, 9, 1.1, 25, 12.7],
  ["猪肉水饺|猪肉白菜饺子|猪肉饺子|水饺|饺子|蒸饺|肉饺子", 20, "个", 210, 8, 1.4, 25, 8.7],
  ["鲜肉馄饨|馄饨|抄手|云吞", 16, "个", 188, 9, 0.9, 24, 6.2],
  ["白粥|米粥|大米粥|稀饭|白米粥", 280, "碗", 46, 1.1, 0.1, 9.9, 0.3],
  ["小米粥", 280, "碗", 47, 1.4, 0.5, 8.4, 0.7],
  ["皮蛋瘦肉粥|瘦肉粥", 320, "碗", 76, 3.7, 0.3, 10, 2.3],
  ["肠粉|鸡蛋肠粉|鲜虾肠粉", 210, "份", 143, 4.2, 0.5, 23, 3.8],
  ["肉夹馍|白吉馍夹肉", 170, "个", 251, 10, 1.2, 28, 11],
  ["糯米饭团|粢饭团|饭团", 150, "个", 205, 5, 0.9, 36, 4.6],
  ["牛肉面|兰州牛肉面|牛肉拉面|兰州拉面", 500, "碗", 112, 5.5, 0.9, 16, 3],
  ["牛肉粉|牛肉米线|牛肉米粉", 480, "碗", 103, 5.3, 0.7, 15, 2.4],
  ["番茄鸡蛋面|西红柿鸡蛋面", 420, "碗", 112, 4.5, 1, 17, 3],
  ["鸡腿饭|照烧鸡腿饭|黄焖鸡米饭", 400, "份", 173, 9, 1.1, 21, 5.9],
  ["鸡胸肉饭|鸡胸肉便当|鸡胸肉套餐|鸡胸肉盖饭", 380, "份", 145, 11, 1.5, 18, 3.2],
  ["牛肉饭|肥牛饭|肥牛盖饭|牛肉盖饭", 380, "份", 180, 8, 1.2, 22, 6.7],
  ["鸡胸肉沙拉|鸡肉沙拉", 280, "份", 105, 11, 2.2, 7, 3.7],
  ["番茄炒蛋|西红柿炒鸡蛋|西红柿炒蛋|番茄炒鸡蛋", 220, "份", 110, 5.8, 0.8, 5, 7.4],
  ["红烧肉", 120, "份", 380, 13, 0.1, 8, 33],
  ["青椒肉丝|青椒炒肉", 180, "份", 174, 12, 1.6, 7, 11],
  ["麻婆豆腐", 200, "份", 145, 9, 1.2, 6, 9.5],
  ["酸辣土豆丝|炒土豆丝", 180, "份", 117, 2, 1.5, 16, 5],
  ["炒青菜|清炒时蔬|清炒青菜|炒时蔬", 160, "份", 69, 2, 1.9, 4, 5],
  ["烤红薯干|地瓜干|红薯干", 40, "份", 310, 3, 5, 72, 1],
  ["牛肉干|风干牛肉", 30, "袋", 305, 45, 0, 10, 9.5],
  ["烤肠|香肠|热狗肠", 60, "根", 290, 12, 0, 9, 23],
  ["鸡腿堡|鸡肉汉堡|香辣鸡腿堡|板烧鸡腿堡", 200, "个", 250, 13, 1.7, 25, 11],
  ["牛肉汉堡|汉堡包|汉堡", 180, "个", 260, 13, 1.5, 26, 11.5],
  ["薯条|炸薯条", 100, "份", 312, 3.4, 3.8, 41, 15],
  ["寿司|握寿司", 28, "个", 154, 6, 0.6, 27, 2.5],
  ["披萨|比萨|披萨饼", 105, "片", 267, 11, 2.3, 33, 10],
  ["高蛋白酸奶|高蛋白希腊酸奶", 180, "杯", 75, 9, 0, 6, 1.7],
  ["高蛋白牛奶|高蛋白奶", 250, "杯", 65, 5, 0, 5, 2.8],
  ["蛋白棒|高蛋白棒|蛋白质棒", 55, "根", 375, 32, 9, 34, 12],
  ["奶茶|珍珠奶茶", 500, "杯", 78, 1.4, 0.2, 13, 2.3],
]
export const dishesCatalog: CatalogFood[] = dishes.map(
  ([aliases, grams, unit, kcal, protein, fiber, carbs, fat], i) => ({
    id: 9000000 + i,
    name: aliases.split("|")[0],
    names: aliases.split("|"),
    grams,
    unit,
    kcal,
    protein,
    fiber,
    carbs,
    fat,
    estimated: true,
    ...(/奶茶|牛奶/.test(aliases) ? { measure: "ml" as const } : {}),
  }),
)
// Per reference large cup (473 ml). Other sizes are proportional approximations.
// A protein/energy reference alone is insufficient to infer both carbs and fat.
export const drinks: [string, number, number, number?, number?][] = [
  ["高蛋白馥芮白|高蛋白馥瑞白|高蛋白馥睿白|高蛋白馥锐白|高蛋白澳白|高蛋白平白咖啡|高蛋白flat white", 250, 20],
  ["高蛋白拿铁|高蛋白拿铁咖啡", 245, 20],
  ["馥芮白|馥瑞白|馥睿白|馥锐白|澳白|澳洲白咖啡|平白咖啡|flat white", 220, 12, 18, 11],
  ["燕麦拿铁|燕麦奶拿铁", 215, 4, 30, 9],
  ["生椰拿铁|椰乳拿铁", 245, 3, 28, 13.5],
  ["拿铁|拿铁咖啡|经典拿铁|latte", 190, 12, 18, 7.8],
  ["香草拿铁|焦糖拿铁", 250, 11, 34, 7.8],
  ["卡布奇诺|卡布奇洛|cappuccino", 145, 9, 13, 6.4],
  ["焦糖玛奇朵", 250, 10, 35, 7.8],
  ["摩卡|摩卡咖啡", 340, 13, 43, 13],
  ["美式咖啡|美式|黑咖啡|americano", 12, 0.6, 1.8, 0.1],
]
const sizes = new Map([
  ["小杯", 237],
  ["中杯", 355],
  ["大杯", 473],
  ["超大杯", 592],
])
const drinkNames = drinks.flatMap(([a]) => a.split("|")).sort((a, b) => b.length - a.length)
const prefix =
  "(?:(?:星巴克|星爸爸|starbucks|瑞幸咖啡|瑞幸|luckin|超大杯|大杯|中杯|小杯|冰的?|热的?|去冰|少冰|无糖|不加糖|的|[一二两三四五六七八九十半0-9.]+杯)\\s*)"
const drinkMatch = new RegExp(
  "(?:" +
    prefix +
    "){0,6}(?:" +
    drinkNames.join("|") +
    ")\\s*(?:®?\\s*pro(?![a-z]))?(?:\\s*(?:超大杯|大杯|中杯|小杯|热的?|冰的?|去冰|少冰|无糖|不加糖)){0,3}",
  "gi",
)
export function normalizeDrinks(s: string) {
  return s
    .replace(/(?:高蛋白)\s*(?:热|冰|的|\s)*(?=馥|拿铁|澳白|flat)/gi, "高蛋白")
    .replace(/\(\s*(大杯|小杯|中杯|超大杯|高蛋白|热的?|冰的?|去冰|少冰|无糖)\s*\)/g, "$1")
    .replace(/(馥芮白|拿铁|澳白)高蛋白/g, "高蛋白$1")
    .replace(/[,、]\s*(?=(?:大杯|小杯|中杯|超大杯|热的?|冰的?|去冰|少冰|无糖)\s*(?:$|[,、。]))/g, "")
    .replace(
      /(馥芮白|拿铁|美式|澳白)([一二两三四半\d.]+)杯?(超大杯|大杯|小杯|中杯)(?=$|[,\s。；;、])/g,
      "$1$3$2杯",
    )
    .replace(
      /(馥芮白|拿铁|美式|澳白)([一二两三四半\d.]+杯)\s*((?:少冰|去冰|无糖|热的?|冰的?){1,3})(?=$|[,\s。；;、])/g,
      "$1$3$2",
    )
}
export function extractDrinks(s: string) {
  const drinksByToken = new Map<string, CatalogFood>()
  const text = s.replace(drinkMatch, (raw) => {
    const compact = raw.trim().toLowerCase()
    const match = drinkNames.find((n) => compact.includes(n))
    const kind = drinks.findIndex(([names]) => !!match && names.split("|").includes(match))
    if (kind < 0) return raw
    const [aliases, kcal, protein, carbs, fat] = drinks[kind]
    const brand = /星巴克|星爸爸|starbucks/.test(compact)
      ? "星巴克"
      : /瑞幸|luckin/.test(compact)
        ? "瑞幸"
        : ""
    const size =
      compact.match(/超大杯|大杯|中杯|小杯/)?.[0] || (brand || !aliases.includes("美式") ? "大杯" : "")
    if (!brand && !size && !/冰|热|无糖|去冰|少冰|americano/.test(compact)) return raw
    const grams = sizes.get(size) || 250
    const token = String.fromCharCode(0xe000 + drinksByToken.size)
    const name = brand + aliases.split("|")[0] + (size ? "（" + size + "）" : "")
    drinksByToken.set(token, {
      id: 9100000 + kind,
      name,
      names: [name],
      grams,
      measure: "ml",
      unit: "杯",
      kcal: (kcal * 100) / 473,
      protein: (protein * 100) / 473,
      fiber: 0,
      carbs: carbs === undefined ? undefined : (carbs * 100) / 473,
      fat: fat === undefined ? undefined : (fat * 100) / 473,
      estimated: true,
    })
    const count = compact
      .replace(/超大杯|大杯|中杯|小杯/g, " ")
      .match(/[一二两三四五六七八九十半0-9.]+杯/)?.[0]
    return (count || "") + token
  })
  return { text, drinksByToken }
}
