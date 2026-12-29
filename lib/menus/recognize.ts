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

// In a noodle shop "加牛肉" means a topping, not a full cold beef
// plate. Protect it before the general meal parser treats 加 as a separator.
export function noodleExtras(input: string) {
  if (!input.includes("兰州")) return input
  return input.replace(
    /(不|没|额外|多|再)?加(?:了|上)?(?:([一二两三四五半双\d]+)?份)?牛?肉(?=$|[\s,、+;。()\d]|加|再|不|和|配)/g,
    (raw, modifier: string | undefined, amount: string | undefined, at: number) => {
      const lead = input
        .slice(0, at)
        .split(/[。;\n]/)
        .at(-1)!
      const index = lead.lastIndexOf("兰州")
      if (index < 0) return raw
      const shop = brandNames.match(lead.slice(index))!
      const order = lead.slice(index + shop.term.length)
      for (let i = 0; i < order.length; i++) {
        if (brandNames.match(order.slice(i))) return raw
      }
      if (modifier === "不" || modifier === "没") return ""
      const portion = amount ? (amount === "双" ? "两" : amount) + "份" : ""
      // A preceding bowl may already have its own size or quantity.
      return (order.trim() && !/[,、+]\s*$/.test(order) && portion ? "," : "") + portion + "加肉"
    },
  )
}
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
function start(s: string, context?: Brand) {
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
  return { spec, product, offset, brand }
}
function read(s: string, context?: Brand) {
  const match = start(s, context)
  if (!match) return
  const { product, spec } = match
  let { offset } = match
  let prefix = spec.amount
  spec.amount = ""
  let printedPieces = ""
  for (let i = 0; i < 12 && offset < s.length; i++) {
    const tail = s.slice(offset)
    // Preserve the space in "巨无霸 两份薯条" for the portion parser.
    // A final weight or count such as "麦乐鸡 4块" still belongs here.
    const space = tail.match(/^\s+/)?.[0]
    if (space) {
      const next = tail.slice(space.length)
      const amount = next.match(count)
      if (amount) {
        const rest = next.slice(amount[0].length)
        const followedByFood =
          /^[\u4e00-\u9fff]/.test(rest) && !/^(?:装|共|约|热|冰|大杯|中杯|小杯)/.test(rest)
        if (followedByFood || start(next, product.brand)) break
      }
    }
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
    // In "巨无霸 中薯 零度可乐" the size and sweetness introduce the
    // next item. Do not consume them as a customization of the burger.
    const nextSize = tail.match(size)?.[0]
    if (nextSize || sweetness.test(tail) || temperature.test(tail)) {
      const next = start(tail, product.brand)
      // "大碗" still belongs to the noodles in "兰州拉面大碗加肉".
      const appliesHere = nextSize && !spec.size && product.variants.some((v) => v.size === nextSize)
      if (next && (!appliesHere || next.product.variants.some((v) => v.size === nextSize))) break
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
  return { food, brand: product.brand, offset, prefix, suffix: spec.amount, explicitBrand: !!match.brand }
}

const shortSizes = /([大中小])薯(?:条|(?=$|[\s,。+、;和一二三四两半\d)]|[大中小]?杯?(?:可|零度|无糖|百事)))/g

// Only expand a fully identified order. An explicit count such as 两份
// qualifies the whole combo, never just the main dish. If the sides also
// have counts, let the user resolve whether those refer to one or both.
function combo(head: string, kind: string, body: string, times?: string) {
  const heading = head.trim()
  const brand = brandNames.match(heading)
  const main = heading && heading !== brand?.term ? read(heading) : undefined
  if (heading && heading !== brand?.term && (!main || main.offset !== heading.length)) return
  if (main && (kind !== "套餐" || (main.prefix && main.suffix))) return
  const store = main?.brand || brand?.value
  if (store && !/^(麦当劳|肯德基)$/.test(store.name)) return
  const parts = body.split(/[,、+]|和(?!牛)|以及/).map((s) => s.trim())
  if (parts.length < 2) return
  const quantity = main && (main.prefix || main.suffix)
  if (quantity && times) return
  if (quantity && !/^(?:[一二两三四五六七八九十半]|\d+(?:\.\d+)?)[个份]$/.test(quantity)) return
  const multiplier = (times || (quantity ? quantity.slice(0, -1) : "1")) + "份"
  const list = main ? [(quantity ? "" : multiplier) + heading] : []
  for (const part of parts) {
    const side = read(part, store)
    if (!side || side.offset !== part.length || (store && side.brand !== store)) return
    const specified = side.prefix || side.suffix
    if (specified && !/^[一1]份$/.test(multiplier)) return
    list.push((specified ? "" : multiplier) + (side.explicitBrand ? "" : side.brand.name) + part)
  }
  return list.join(",")
}
export function extractMenu(input: string) {
  const tokens = new Map<string, CatalogFood>()
  const unresolved = new Map<string, string>()
  const source = input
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
      /(^|[,、+;。\n])([^,、+;。()\n]{0,48}?)(套餐|全家桶|分享桶|随心配|双人餐|全家餐|欢聚桶)\s*\(([^()\n]*)\)(?:\s*[x×*]\s*(\d+(?:\.\d+)?))?/g,
      (raw, lead: string, head: string, kind: string, body: string, times?: string) => {
        const expanded = combo(head, kind, body, times)
        if (expanded) return lead + expanded
        // Keep uncertain or negated orders together so a "+" cannot
        // silently turn the last item into a separate, logged serving.
        const token = String.fromCharCode(0xec00 + unresolved.size)
        unresolved.set(token, raw.slice(lead.length))
        return lead + token
      },
    )
    .replace(
      /[,、]\s*(?=(?:少糖|微糖|半糖|无糖|[一二三四五六七八九\d]分糖|大杯|小杯|中杯|超大杯|少冰|去冰|热的?|冰的?)\s*(?:$|[,、。)]))/g,
      "",
    )
    .replace(
      /兰州(?:牛肉)?拉面\s*(?=(?:[一二两三半\d]+[大小]?[碗份盘])?(?:牛肉炒饭|牛肉炒拉面|炒拉面|炒面|蛋炒饭|炒饭|牛肉盖饭|牛肉面|牛肉拉面|刀削面|牛肉刀削面))/g,
      "兰州",
    )
  let context: Brand | undefined
  let listBrand: Brand | undefined
  let text = ""
  for (let i = 0; i < source.length;) {
    if (/[。;\n]/.test(source[i])) context = listBrand = undefined
    if (
      /[,、+。;\s\n]/.test(source[i]) ||
      (i > 0 && /[a-z]/.test(source[i - 1]) && /[a-z]/.test(source[i]))
    ) {
      text += source[i++]
      continue
    }
    const tail = source.slice(i)
    let hit = read(tail, context)
    // An unbranded coffee following a different drink retains its usual
    // size, unless the user introduced a whole list with the shop name.
    if (
      hit &&
      context &&
      context !== listBrand &&
      /^(星巴克|瑞幸)$/.test(context.name) &&
      hit.food.unit === "杯" &&
      !hit.explicitBrand
    )
      hit = read(tail)
    if (!hit) {
      const brand = brandNames.match(tail)
      const heading =
        brand &&
        tail
          .slice(brand.term.length)
          .match(/^\s*(?:(?:早餐|午餐|晚餐|早饭|午饭|晚饭|加餐|夜宵|疯狂星期四|疯四)\s*)?[,、+:]\s*/)
      if (brand && heading && read(tail.slice(brand.term.length + heading[0].length), brand.value)) {
        context = listBrand = brand.value
        i += brand.term.length + heading[0].length
        continue
      }
      text += source[i++]
      continue
    }
    context = hit.brand
    if (context !== listBrand) listBrand = undefined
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
    unresolved,
  }
}
