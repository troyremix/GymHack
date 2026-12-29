import { foodKey } from "../food-portion"
import type { CatalogFood } from "../local-foods"
import { mcdonalds } from "./mcdonalds"
import { kfc } from "./kfc"
import { lanzhou, hotpot, rice, chicken } from "./meals"
import { starbucks, luckin } from "./coffee"
import { chagee, linlee, insta } from "./tea"
import type { Menu } from "./types"

type Variant = { food: CatalogFood; size?: string; sugar?: number }
export type Product = { name: string; terms: string[]; variants: Variant[]; brand: Brand }
export type Brand = { name: string; terms: string[]; items: PrefixIndex<Product> }

// A small prefix index avoids compiling one regex over every dish and every
// spelling on each keystroke. Match the longest literal first, including
// punctuation, digits or units embedded in a proper product name.
class PrefixIndex<T> {
  private first = new Map<string, { term: string; value: T }[]>()
  add(term: string, value: T) {
    const choices = this.first.get(term[0]) || []
    choices.push({ term, value })
    choices.sort((a, b) => b.term.length - a.term.length)
    this.first.set(term[0], choices)
  }
  match(s: string) {
    return this.first
      .get(s[0])
      ?.find(({ term }) => s.startsWith(term) && !(/[a-z]$/.test(term) && /[a-z]/.test(s[term.length] || "")))
  }
}
export const brandNames = new PrefixIndex<Brand>()
export const signature = new PrefixIndex<Product>()
export const menuFoods: CatalogFood[] = []
const canonical = new Map<string, CatalogFood>()
const all: Product[] = []
const terms = (names: string) => names.split("|").map(foodKey)

function addMenu(menu: Menu) {
  const brand: Brand = {
    name: menu.brands.split("|")[0],
    terms: terms(menu.brands),
    items: new PrefixIndex(),
  }
  for (const term of brand.terms) brandNames.add(term, brand)
  const distinctive = new Set(terms(menu.standalone))
  const groups = new Map<string, Product>()
  for (const [names, grams, unit, kcal, protein, carbs, fat, fiber, options] of menu.rows) {
    const item = names.split("|")[0]
    let product = groups.get(item)
    if (!product) {
      product = { name: brand.name + item, terms: terms(names), variants: [], brand }
      groups.set(item, product)
      all.push(product)
      for (const term of product.terms) {
        brand.items.add(term, product)
        if (distinctive.has(term)) signature.add(term, product)
      }
    }
    const { size, pieces, basis, sugar } = options || {}
    const name = product.name + (size ? "（" + size + "）" : "")
    const per100 = (value: number) => (value * 100) / grams
    const food: CatalogFood = {
      id: 9600000 + menuFoods.length,
      name,
      names: [name],
      unit,
      grams,
      measure:
        unit === "杯" || unit === "瓶" || (unit === "盒" && /牛奶|苹果汁/.test(name)) ? "ml" : undefined,
      kcal: per100(kcal),
      protein: per100(protein),
      fiber: per100(fiber),
      carbs: carbs === undefined ? undefined : per100(carbs),
      fat: fat === undefined ? undefined : per100(fat),
      estimated: true,
      menu: true,
      pieces,
      basis: basis || menu.basis || "常见份量估算",
    }
    if (!product.variants.length) {
      for (const term of product.terms) {
        canonical.set(foodKey(brand.name + term), food)
        if (distinctive.has(term)) canonical.set(term, food)
      }
    }
    canonical.set(foodKey(name), food)
    product.variants.push({ food, size, sugar })
    menuFoods.push(food)
  }
}
const menus = [mcdonalds, kfc, lanzhou, hotpot, rice, starbucks, luckin, insta, linlee, chagee, chicken]
export const stores = menus.map((menu) => menu.brands.split("|")[0])
for (const menu of menus) addMenu(menu)

export function menuItem(key: string) {
  const exact = canonical.get(key)
  if (exact) return exact
  const branded = brandNames.match(key)
  if (!branded) return
  const rest = key.slice(branded.term.length).trim()
  const match = branded.value.items.match(rest)
  if (match?.term === rest) return match.value.variants[0].food
}
export function menuSearch(query: string) {
  const q = foodKey(query)
  if (!q) return []
  const branded = brandNames.match(q)
  const word = branded ? q.slice(branded.term.length).trim().replace(/^的/, "") : q
  const results: CatalogFood[] = []
  for (const product of all) {
    if (branded && branded.value !== product.brand) continue
    if (
      (!branded && product.brand.terms.some((t) => t.startsWith(word))) ||
      product.terms.some((n) => n.includes(word))
    ) {
      results.push(product.variants[0].food)
      if (word && product.terms.some((n) => n === word)) {
        results.push(...product.variants.slice(1).map((v) => v.food))
      }
    } else {
      const found = product.variants.find((v) => foodKey(v.food.name).includes(q))
      if (found) results.push(found.food)
    }
  }
  return results
}
