import { dishSamples } from "./dish-samples"
import type { CatalogFood } from "./local-foods"
import { round } from "./date"
import nutritionRows from "./tw-foods.json"

// Source IDs in tw-foods.json are the TFDA sample codes. Keep their per-100 g
// measurements distinct from the recipe estimates below. See public/food-sources.txt.
type Row = [string, string, number, string, number, number, number, number, number]
export const pantry: CatalogFood[] = (nutritionRows as Row[]).map(
  ([, aliases, grams, unit, kcal, protein, fiber, carbs, fat], index) => {
    const names = aliases.split("|")
    return {
      id: 9300000 + index,
      name: names[0],
      names,
      grams,
      unit,
      kcal,
      protein,
      fiber,
      carbs,
      fat,
      ...(unit === "杯" ? { measure: "ml" as const } : {}),
    }
  },
)

export const dishes: CatalogFood[] = []
const group = new Map<number, number>()
for (const [family, [samples, grams, protein, fiber, carbs, fat, unit = "份"]] of dishSamples.entries()) {
  const kcal = round(4 * (protein + carbs) + 9 * fat)
  for (const name of new Set(samples.split(" "))) {
    const id = 9400000 + dishes.length
    group.set(id, family)
    dishes.push({
      id,
      name,
      names: [name],
      grams,
      unit,
      protein,
      fiber,
      fat,
      carbs,
      kcal,
      estimated: true,
      ...((unit === "杯" || unit === "罐") && !name.includes("酸奶") ? { measure: "ml" as const } : {}),
    })
  }
}

// Separate food shape from the main ingredient. A noodle soup, a stir-fry
// and a rice bowl can share a protein but should not share a serving size.
const shapes = [
  /饭团$|包饭$|寿司卷$/,
  /寿司$/,
  /(?:炒饭|炒米饭|蛋包饭|炒年糕)$/,
  /(?:盖浇饭|盖饭|拌饭|饭|便当|套餐|饭盒|焗饭|能量碗)$/,
  /(?:泡面|方便面|火鸡面|干脆面)$/,
  /(?:意面|意粉|意大利面|通心粉|意式面)$/,
  /(?:炒.*[面粉]|拌[面粉]|炒河粉|拌米线|凉面|凉皮|干捞面|干面|油泼面|干炒牛河)$/,
  /(?:面条?|面线|米线|河粉|米粉|汤粉|粉丝汤|拉面|乌冬|馄饨面|粿条|酸辣粉|螺[蛳丝]粉|肠粉|牛肉粉|羊肉粉|汤饼)$/,
  /(?:粥|稀饭|米糊)$/,
  /(?:甜汤|酸梅汤|绿豆汤|红豆汤|银耳汤|银耳羹|梨汤|饮品)$/,
  /(?:汤|汤羹|羹|汤煲|煲汤)$/,
  /(?:沙拉|色拉|轻食)$/,
  /(?:汉堡包?|鸡腿堡|鸡肉堡|牛肉堡|鱼堡|虾堡|猪扒堡|猪肉堡|板烧堡)$/,
  /(?:三明治|鸡肉卷|卷饼|烤肉卷|热狗|可丽饼)$/,
  /(?:饺子?|馄饨|抄手|云吞|扁食)$/,
  /(?:肉包子?|板栗包|菜包子?|豆沙包|奶黄包|包子|馒头|窝头|发糕|花卷|包子馒头)$/,
  /(?:吐司|土司|面包|欧包|可颂|贝果|餐包|菠萝包|面包片|吐司片|司康)$/,
  /(?:蛋糕|慕斯|蛋糕卷|蛋糕片|千层|泡芙|蛋挞|华夫饼|瑞士卷|雪媚娘)$/,
  /(?:饼干|曲奇|威化)$/,
  /(?:饼|烧饼|馕|烤冷面|锅盔)$/,
  /(?:粽子?|饭团|糯米团)$/,
  /(?:奶茶|茶拿铁|奶绿|鲜奶茶|厚乳茶|奶盖茶)$/,
  /(?:果汁|水果茶|果茶|柠檬茶|柠檬水|芒果汁|西瓜汁|橙汁|苹果汁|葡萄汁)$/,
  /(?:奶昔|可可|热巧克力|巧克力奶|巧克力牛奶)$/,
  /(?:酸奶|酸牛奶)$/,
  /(?:豆浆|豆奶|牛奶|纯奶|鲜奶)$/,
  /(?:布丁|奶冻|双皮奶|烧仙草|西米露|冰粉|甜汤|糖水|水果捞)$/,
  /(?:雪糕|冰激凌|冰淇淋|冰棍|冰棒|圣代|甜筒)$/,
  /(?:串|串儿|串烧)$/,
  /(?:肉丸子?|牛丸|鱼丸|贡丸|虾丸|肉圆)$/,
  /(?:麻辣烫|冒菜|冒烤鸭|火锅|麻辣香锅|寿喜锅|关东煮|串串香|麻辣拌|部队锅)$/,
]
const proteins = [
  /肥牛|牛肉卷|雪花牛/,
  /牛[肉腩柳排扒腱杂肚舌筋]|黄牛|和牛|小炒牛|嫩牛|牛肋|肥牛|牛霖/,
  /羊[肉排腿蝎杂腩]|肥羊/,
  /五花肉?|回锅肉|腊肉|扣肉|白肉|东坡肉|烧白/,
  /排骨|肋排|小排|猪蹄|肘子|猪脚|蹄膀/,
  /肝|肥肠|腰花|猪肚|大肠|猪耳|猪心|猪腰/,
  /鸡胸|鸡脯|鸡里脊/,
  /鸡翅|翅中|鸡中翅|烤翅|鸡翅根/,
  /鸡腿|鸡扒|鸡排/,
  /鸡爪|凤爪|鸡脚|鸭掌|鸭脖|鸭翅/,
  /(?<!素)鸡(?!蛋|精|毛菜|尾酒)|牛蛙/,
  /鸭(?!蛋)|鹅(?!蛋)/,
  /虾/,
  /鱿鱼|墨鱼|八爪鱼|章鱼|扇贝|生蚝|螃蟹|蟹|蛤|花甲|贝柱|干贝|蚬|海鲜|蛏|海参|蚝仔/,
  /鱼(?!香|露|丸)|鳕|海鲈|鳗|鲫|鳝|鳅|鲷|鲤|鲳|巴沙|黑鳕|鲅|多宝/,
  /鸡蛋|炒蛋|蒸蛋|煎蛋|滑蛋|蛋花|蛋羹|荷包蛋|鸭蛋|蛋饼|蛋卷/,
  /豆腐|千张|百叶|豆干|豆皮|香干|干丝|腐竹|素鸡|豆泡|千页|千叶/,
  /猪|肉[丝丁片段沫末馅饼条块糜排圆酱]|瘦肉|里脊|叉烧|梅花肉|肉$|肉炒|肉炖|小炒肉|兔肉/,
]
const produce =
  /青菜|蔬菜|时蔬|菜心|菜花|花菜|菜苔|菜薹|白菜|娃娃菜|生菜|芥菜|菜苗|西蓝花|西兰花|花椰菜|菠菜|油麦|油菜|包菜|卷心菜|手撕菜|圆白菜|芥蓝|芥兰|空心菜|上海青|藕|番茄|西红柿|土豆|洋芋|青椒|彩椒|辣椒|杭椒|剁椒|尖椒|茄子|四季豆|豆苗|豆芽|豆角|黄瓜|西葫芦|瓜片|丝瓜|西芹|芹菜|木耳|蘑菇|菇|菌|竹笋|冬笋|芦笋|青笋|莴笋|莴苣|茭白|荷兰豆|苦瓜|冬瓜|韭黄|韭菜|山药|蒜苗|蒜苔|蒜薹|洋葱|胡萝卜|萝卜|莲白|茼蒿|苋菜|豌豆|西兰苔|紫甘蓝|豆瓣菜|菜豆|西洋菜|瓠瓜|秋葵|玉米|南瓜|毛豆|海带|裙带菜|大葱|小葱|葱段|红薯|地瓜|芋头|芋艿|紫薯|笋片|绿叶菜|蚕豆|青豆|笋尖|豇豆/
const methods = [
  /水煮[肉牛鱼]|麻辣|干锅|香锅|干煸|重油|辣子|油焖|油泼/,
  /炸|酥脆|香酥|脆皮|锅包|椒盐|油条/,
  /凉拌|拌|捞汁|手撕|拍黄瓜|冷盘|沙拉|白切|白斩|白片/,
  /清蒸|蒸|白灼|清水|水煮|白水|清煮|焯|汆|水烫|煮熟|清烫|白煮/,
  /梅菜|炒|爆|小煎|滑蛋|蒜蓉|蒜香|蚝油|沙茶|清炒|煸|炝|干煎|快炒|滑溜|小炒|孜然|黑椒|尖椒|葱油|酱爆|铁板|香辣/,
  /糖醋|酸甜|咕噜|咕咾|锅包|蜜汁|酸辣/,
  /红烧|黄焖|干烧|酱烧|煲|烧|焖|炖|焗|烩|咖喱|茄汁|烀|卤|煨|酱香/,
  /煎|烧烤|烤|炙|碳烤|空气炸锅|照烧/,
  /煮|烫|涮|白汤|清汤|老火|清炖/,
]

type Features = { bucket: string; words: Map<string, number>; norm: number }
function features(name: string): Features | null {
  const text = name
    .replace(/鱼香/g, "酱香")
    .replace(/猪肉末|肉沫/g, "肉末")
    .replace(/蒜茸/g, "蒜蓉")
    .replace(/牛油果/g, "鳄梨")
  const shape = shapes.findIndex((pattern) => pattern.test(text))
  const main = proteins.findIndex((pattern) => pattern.test(text))
  const veg = produce.test(text)
  const method = methods.findIndex((pattern) => pattern.test(text))
  if (shape < 0 && main < 0 && !veg) return null
  // Ingredient pairs are often used without a verb, e.g. “香干肉丝”.
  if (shape < 0 && method < 0 && !(veg && main >= 0)) return null
  const bucket = shape >= 0 ? "shape" + shape : main >= 0 ? "main" + main : "vegetable"
  const words = new Map<string, number>()
  if (main >= 0) words.set("protein" + main, 3)
  if (shape >= 0) words.set("staple", 4)
  if (method >= 0) words.set("method" + method, 3.5)
  else if (shape < 0 && veg) words.set("method4", 2)
  if (veg) words.set("vegetable", 2)
  if (/茄子|茄盒|藕盒/.test(text)) words.set("eggplant", 3)
  if (/汤$|羹$/.test(text) && main < 0) words.set("broth", 2)
  if (/土豆|芋头|山药|红薯|紫薯|芋艿|玉米|地瓜|莲藕/.test(text)) words.set("starch", 2)
  if (/腊肠|香肠|火腿|排骨|牛腩|猪脚|猪蹄|卤肉|烤肉|香锅|烧鸭|焗饭|烧腊/.test(text)) words.set("rich", 2)
  for (let i = 0; i < text.length; i++) {
    words.set(text[i], 0.75)
    if (i) words.set(text.slice(i - 1, i + 1), 1.4)
  }
  return { bucket, words, norm: Math.sqrt([...words.values()].reduce((sum, v) => sum + v * v, 0)) }
}

// Weighted 3-nearest-neighbour classification over labelled recipe families.
// Fit the small index only if a name misses the exact tables. It stays on the
// device, and the closest recipe in the winning family is shown for review.
type Example = { vector: Features; food: CatalogFood }
let index: Map<string, Example[]> | undefined
function examples() {
  if (index) return index
  index = new Map()
  for (const food of dishes) {
    const vector = features(food.name)
    if (!vector) continue
    const bucket = index.get(vector.bucket) ?? []
    bucket.push({ food, vector })
    index.set(vector.bucket, bucket)
  }
  return index
}
function similarity(query: Features, vector: Features) {
  let dot = 0
  for (const [key, weight] of query.words) dot += weight * (vector.words.get(key) ?? 0)
  return dot / query.norm / vector.norm
}
const unlikely =
  /手机|图片|游戏|电影|软件|健康|热量|卡路里|蛋白质|摄入|维生素|什么|怎么|计划|运动|分之|没有|没吃|不吃|不想|不要|没喝|没点|请问|能吃|可以|多少|推荐|昨天|明天|只吃|减半|去掉|味(?:薯片|饼干|零食)|胶囊|添加剂|味精|餐具|调料包|菜单|食谱|餐厅|非食物|未知|不明|莫名|奇怪|随便|难以|看起来|假设|测试|火星|神秘|开会|封面|前面|上面|后面|下面|对面|里面|外面|画面|页面|见面|表面/
const dishEnding =
  /饭|鸡|鸭|鱼|虾|蟹|肉|蛋|蔬|菜|菇|瓜|笋|藕|丝|丁|片|块|泥|卷|排|煲|锅|锅仔|汤|羹|盒|粉|肠|骨|蹄|豆|角|豆腐|豆皮|豆干|干丝|香干|腐竹|海带|海鲜|薯|薯条|山药|菜心|椒|芥兰|芥蓝|蒜苗|洋葱|茄子|耳|豆芽|花|萝卜|翅|胸|腿|肝|翅中|爪|腩|牛柳|牛扒|牛腱|虾仁|牛蛙|鸡丁|海参|蛤蜊|贝|牡蛎|青|茼蒿|豌豆苗|韭黄|西芹|百合|蒜苔|蒜薹|韭菜|西红柿|番茄|玉米|毛豆|青口|虾尾|海螺|花甲|生蚝|扁豆|豆角|炒|烤|煎|蒸|炖|焖|烧/
const endsLikeDish = new RegExp("(?:" + dishEnding.source + ")$")
export function inferDish(name: string): CatalogFood | undefined {
  if (name.length < 3 || name.length > 24 || !/^[\u3400-\u9fff]+$/.test(name) || unlikely.test(name)) return
  const vector = features(name)
  if (!vector) return
  if (!vector.bucket.startsWith("shape") && !endsLikeDish.test(name)) return
  if (
    vector.bucket.startsWith("shape") &&
    !vector.words.has("vegetable") &&
    ![...vector.words.keys()].some((k) => k.startsWith("protein") || k.startsWith("method")) &&
    !/(?:汤|饭|面|粉|奶|饼|茶|水|糕|包|羹|汁|肉|蛋|粥|饮|沙拉|主食|果|鱼|米|甜)/.test(name.slice(0, -1)) &&
    !/(?:牛|羊|猪|虾|蟹|鲜|汤|酸|辣|辛|葱|姜|蒜|酱|椒|咖喱|肉|鸡|糖|粉丝|葱花|芝士|芝麻|奶酪|沙茶|手工|肠|烩|沙拉|藜麦|卡仕达|抹茶|蔓越莓|黄油|榴莲|水果|巧克力|醇|草莓|芒果|果酱|苹果|红豆|肉松|皮蛋|燕麦|烘焙|麦|蓝莓|香草|坚果|芋泥|椰|三明治|馄饨|拿铁|糖|豆浆|面包|意大利|意面|乌冬|拉面|酸奶|奶茶|奶昔|果茶|蛋糕|可颂|蔬菜|饺子|馅饼|披萨|鲜奶|奶冻|寿司|甜筒|汤圆|奶酥|黄豆|全麦|柠檬|布丁|豆花|桂圆|莲子|银耳|南瓜|杏仁|花生|板栗|紫米|排骨|烧麦|汤包|菜包|凉皮|食堂|海苔|三文|五谷|老干妈)/.test(
      name,
    )
  )
    return
  // A vague suffix alone (e.g. a brand followed by “面”) is too little evidence.
  const candidates = examples().get(vector.bucket)
  if (!candidates) return
  const best = candidates
    .map(({ food, vector: other }) => ({ food, score: similarity(vector, other) }))
    .sort((a, b) => b.score - a.score)
    .slice(0, 3)
  if (!best.length || best[0].score < 0.48) return
  const votes = new Map<number, number>()
  for (const { food, score } of best) {
    const family = group.get(food.id)!
    votes.set(family, (votes.get(family) ?? 0) + score ** 4)
  }
  const [winner] = [...votes].sort((a, b) => b[1] - a[1])[0]
  const example = best.find((x) => group.get(x.food.id) === winner)!
  if (example.score < 0.46) return
  return { ...example.food, name, names: [name], basis: example.food.name }
}
