import type { CatalogFood } from "../local-foods"
import { brandNames, signature, type Brand, type Product } from "./catalog"
import { numbers } from "../numerals"

const size = /^(超大|特大|迷你|中|小|大)(杯|份|碗|盘|盒)/
const sweetness =
  /^(不另外加糖|不额外加糖|不加糖|无糖|零糖|0糖|全糖|正常糖|标准糖|半糖|少糖|微糖|[一二两三四五六七八九十\d]分甜?[糖]?|[一二两三四五六七八九十\d]成糖)/
const temperature = /^(?:去冰|少冰|多冰|正常冰|常温|热的?|冰的?|温的?|不加冰)/
const noodle = /^(?:二细|三细|毛细|细面|大宽|韭叶|宽面)/
const count =
  /^(半|[零一二两三四五六七八九十百千]+|\d+(?:\.\d+)?)\s*(?:(超大|特大|迷你|[大中小])?(杯|份|碗|盘|盒)|(千克|公斤|毫升|kg|ml|[个只块对片勺根包瓶条枚串碟支颗罐克斤两升gl]))/
const interval =
  /^(?:[\d.一二两三四五六七八九十半]+(?:份|块|个|只|杯|碗|克|g|ml)?\s*(?:[-–—~至到]|或者?)\s*[\d.一二两三四五六七八九十半]+(?:份|块|个|只|杯|碗|克|g|ml))/
const pieceCount = /^([一二两三四五六七八九十\d]+)(?:块|个|只)$/
export const sharedMeal =
  /套餐|全家桶|分享桶|多人桶|全家餐|双人餐|单人餐|桶餐|超值餐|随心配|多人餐|欢聚桶|桶装炸鸡/
function sugarFraction(word: string) {
  if (/^不|^无|^零|^0/.test(word)) return 0
  if (/^(标准|正常|全)/.test(word)) return 1
  if (word === "微糖") return 0.3
  if (word === "少糖") return 0.7
  if (word === "半糖") return 0.5
  return Number(numbers(word[0])) / 10
}
function flavored(product: Product, variant: Product["variants"][number], sweet: string, explicit: boolean) {
  const { food, size, sugar } = variant
  if (!sweet) return explicit ? { ...food, explicitSize: true } : food
  if (food.unit !== "杯") return
  const fraction = sugarFraction(sweet)
  // When the source lists a drink without added sugar, the macros of its
  // milk, fruit, etc. stay intact. Do not assign zero kcal to a milk tea.
  if (sugar === 0 && !fraction) return { ...food, explicitSize: true }
  if (sugar === undefined && !fraction && food.kcal > 0 && /可乐|雪碧|汽水|七喜|美年达/.test(food.name))
    return
  const change = ((sugar || 0) * (1 - fraction) * 100) / food.grams
  const label =
    fraction === 0 ? "无糖" : fraction === 1 ? "全糖" : fraction === 0.5 ? "半糖" : fraction * 10 + "分糖"
  const name = product.name + "（" + [size, label].filter(Boolean).join("·") + "）"
  return {
    ...food,
    name,
    names: [name],
    explicitSize: true,
    kcal: Math.max(0, food.kcal - change * 4),
    carbs: food.carbs === undefined ? undefined : Math.max(0, food.carbs - change),
    basis: sugar ? "按可调糖量估算" : "按原配方估算，糖量待核对",
  }
}
type Spec = { size: string; sweet: string; amount: string; temp: string }
function modifier(s: string, spec: Spec) {
  const flavor = s.match(sweetness)?.[0]
  if (flavor && !spec.sweet) {
    spec.sweet = flavor
    return flavor.length
  }
  const temp = s.match(temperature)?.[0]
  if (temp && (!spec.temp || /^(少冰|去冰|正常冰|多冰)$/.test(temp))) {
    spec.temp = temp
    return temp.length
  }
  const range = s.match(interval)
  if (range && !spec.amount) {
    spec.amount = range[0]
    return range[0].length
  }
  const amount = s.match(count)
  if (amount && !spec.amount) {
    spec.amount = amount[1] + (amount[3] || amount[4])
    if (amount[2]) spec.size = amount[2] + amount[3]
    return amount[0].length
  }
  const part = s.match(size)
  if (part && !spec.size) {
    spec.size = part[0]
    return part[0].length
  }
  return 0
}
function read(s: string, context?: Brand) {
  let brand: Brand | undefined, product: Product | undefined
  const spec: Spec = { size: "", sweet: "", amount: "", temp: "" }
  let offset = 0
  // A proper name takes precedence over words that could also be modifiers
  // ("冰奶铁", "无糖可乐", "小碗牛肉", "三黑元气饭").
  for (let i = 0; i < 14 && offset < s.length; i++) {
    const tail = s.slice(offset)
    const explicit = !brand && brandNames.match(tail)
    if (explicit) {
      offset += explicit.term.length
      brand = explicit.value
      continue
    }
    const named = (brand || context)?.items.match(tail)
    const unique = !brand ? signature.match(tail) : undefined
    const found = named && (!unique || named.term.length >= unique.term.length) ? named : unique
    if (found) {
      product = found.value
      offset += found.term.length
      break
    }
    const ignored = tail.match(
      /^(?:[\s:()·]+|的|点了|吃了|喝了|早餐|午餐|晚餐|加餐|夜宵|疯狂星期四|疯四)/,
    )?.[0]
    const consumed = ignored?.length || modifier(tail, spec)
    if (!consumed) return
    offset += consumed
  }
  if (!product) return
  let prefix = spec.amount
  spec.amount = ""
  let printedPieces = ""
  for (let i = 0; i < 12 && offset < s.length; i++) {
    const tail = s.slice(offset)
    const ignored = tail.match(/^(?:[\s()·]+|®|pro(?![a-z]))/)?.[0]
    if (ignored) {
      if (ignored.startsWith("pro") && !/高蛋白/.test(product.name)) break
      offset += ignored.length
      continue
    }
    if (product.brand.name === "兰州" && product.name === "兰州牛肉拉面") {
      const width = tail.match(noodle)?.[0]
      if (width) {
        offset += width.length
        continue
      }
    }
    if (product.variants.some((v) => v.food.pieces)) {
      const pack = tail.match(/^([一二两三四五六七八九十\d]+)(?:块|只|个)(?:装)?/)
      if (
        pack &&
        (prefix.endsWith("份") ||
          pack[0].endsWith("装") ||
          (s[offset - 1] === "(" && product.variants.some((v) => v.size === numbers(pack[1]) + "块")))
      ) {
        printedPieces = numbers(pack[1]) + "块"
        offset += pack[0].length
        continue
      }
    }
    // A second count belongs to the next order unless it is a more precise
    // suffix for the same one. Preserve it for the main range/grams parser.
    if (prefix && count.test(tail)) break
    const consumed = modifier(tail, spec)
    if (!consumed) break
    offset += consumed
  }
  let chosen = spec.size.replace("特大", "超大").replace(/[盘盒]$/, "份")
  const pieces = (prefix || spec.amount).match(pieceCount)
  const pack = printedPieces || (pieces ? numbers(pieces[1]) + "块" : "")
  const variants = product.variants
  let variant = variants[0]
  if (pack) variant = variants.find((v) => v.size === pack) || variant
  if (printedPieces && printedPieces !== variant.size) return
  if (chosen) {
    if (variant.size?.endsWith("份") && chosen.endsWith("杯")) chosen = chosen.replace("杯", "份")
    const sized = variants.find((v) => v.size === chosen)
    if (sized) variant = sized
    else if (variant.size || !/^[大小](碗|份)$/.test(chosen)) return
    else {
      // No published size. Leave "大碗/小份" to the normal portion scaler.
      if (prefix) prefix = prefix.replace(/.$/, chosen)
      else spec.amount = spec.amount ? spec.amount.replace(/.$/, chosen) : "1" + chosen
    }
  }
  if (spec.temp && variant.food.unit !== "杯" && !/咖啡|奶|饮|茶/.test(product.name)) return
  const food = flavored(product, variant, spec.sweet, !!(chosen || printedPieces))
  if (!food) return
  return { food, brand: product.brand, offset, prefix, suffix: spec.amount }
}

const shortSizes = /([大中小])薯(?:条|(?=$|[\s,。+、;和一二三四两半\d]))/g
export function extractMenu(input: string) {
  const tokens = new Map<string, CatalogFood>()
  const source = input
    // Only unfold a combo if the order actually lists its components.
    .replace(
      /(^|[,、+;\n])\s*(?:[一1]份)?(麦当劳|肯德基|kfc|m记|k记)?([^,、+;()\n]{0,18}?)(套餐|全家桶|分享桶)\s*\(([^()]+)\)/g,
      (raw, lead: string, brand: string = "", main: string, kind: string, contents: string) => {
        if (!/[,、+]|和(?!牛)/.test(contents) || /[没不无]含|不要|少了|去掉/.test(main + contents)) return raw
        if (kind !== "套餐" && main.trim()) return raw
        if (main && !/(?:堡|巨无霸|板烧|卷|五方|麦满分|麦香鸡|麦香鱼|帕尼尼|原味鸡|鸡腿饭)$/.test(main))
          return raw
        return lead + brand + (main ? main + "," : "") + contents
      },
    )
    .replace(/(?:吮指)?原味鸡\s*\((?:小?鸡?腿|鸡腿块)\)/g, "吮指原味鸡腿")
    .replace(/(?:吮指)?原味鸡\s*\((鸡胸|胸肉|旁肋|三角|鸡翅|翅膀|腿排|大腿)\)/g, "吮指原味鸡$1")
    .replace(/([一1])盒\s*(?:共|装|含)?\s*([一二两三四五六七八九十\d]+)(个|只|块)装?/g, "$2$3")
    .replace(/(蛋挞|蛋塔|葡挞)\s*\(?([一二两三四五六七八九十\d]+)(?:个|只|枚)装\)?/g, "$1$2个")
    .replace(/怡泉\s*\+\s*c/g, "怡泉加c")
    .replace(/【美汁源】[“"]?黄金橙橙[”"]?/g, "美汁源黄金橙橙")
    .replace(/(薯条|鸡米花|玉米杯)\s*\((小|中|大|迷你)份?\)/g, "$1$2份")
    .replace(
      /(无糖|零糖|零度)\s*(麦当劳|肯德基|kfc)\s*([大小中]杯)?(可乐|可口可乐|百事可乐)/g,
      "$2$3无糖可乐",
    )
    .replace(/(麦当劳|肯德基|kfc)\s*(无糖|零糖|零度)\s*([大小中]杯)(可乐|可口可乐|百事可乐)/g, "$1$3无糖可乐")
    .replace(/迷你薯条/g, "迷你份薯条")
    .replace(shortSizes, "$1份薯条")
    .replace(/([小中大])可(?=$|[\s,。+、;和)])/g, "$1杯可乐")
    .replace(
      /[,、]\s*(?=(?:少糖|微糖|半糖|无糖|[一二三四五六七八九\d]分糖|大杯|小杯|中杯|超大杯|少冰|去冰|热的?|冰的?)\s*(?:$|[,、。)]))/g,
      "",
    )
    .replace(
      /兰州(?:牛肉)?拉面\s*(?=(?:[一二两三半\d]+[大小]?[碗份盘])?(?:牛肉炒饭|牛肉炒拉面|炒拉面|炒面|蛋炒饭|炒饭|牛肉盖饭|牛肉面|牛肉拉面|刀削面|牛肉刀削面))/g,
      "兰州",
    )
    .replace(/(兰州(?:牛肉)?(?:拉面|面))(?:加一份肉|加肉|加牛肉)/g, "$1,兰州加肉")
  let context: Brand | undefined
  let text = ""
  for (let i = 0; i < source.length;) {
    if (/[。;\n]/.test(source[i])) context = undefined
    if (
      /[,、+。;\s\n]/.test(source[i]) ||
      (i > 0 && /[a-z]/.test(source[i - 1]) && /[a-z]/.test(source[i]))
    ) {
      text += source[i++]
      continue
    }
    const tail = source.slice(i)
    const hit = read(tail, context)
    if (!hit) {
      const brand = brandNames.match(tail)
      if (
        brand &&
        /^[,、+:]\s*/.test(tail.slice(brand.term.length)) &&
        read(tail.slice(brand.term.length + 1), brand.value)
      ) {
        context = brand.value
        i += brand.term.length + 1
        continue
      }
      text += source[i++]
      continue
    }
    // A following unbranded coffee keeps its original generic cup size.
    context = /^(星巴克|瑞幸)$/.test(hit.brand.name) ? undefined : hit.brand
    const token = String.fromCharCode(0xe800 + tokens.size)
    tokens.set(token, hit.food)
    const times =
      !hit.prefix && !hit.suffix && tail.slice(hit.offset).match(/^[x×*]\s*(\d+(?:\.\d+)?)(?=$|[\s,、+。;])/)
    text += hit.prefix + token + (times ? times[1] + hit.food.unit : hit.suffix)
    if (times) i += times[0].length
    i += hit.offset
  }
  return {
    text: text.replace(
      /(^|[,\s+、])([中小大])份薯条/g,
      (_, start: string, kind: string) => start + (kind === "中" ? "1份" : "1" + kind + "份") + "薯条",
    ),
    tokens,
  }
}
