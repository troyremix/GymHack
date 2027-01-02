import { foodKey, servingSize, usableFoodName, type LoggedFood } from "./food-portion"
import type { CatalogFood } from "./local-foods"
import type { FoodItem } from "./model"

export type FamiliarFood = {
  key: string
  catalog?: CatalogFood
  latest: LoggedFood
  label?: FoodItem
  labelIntake?: FoodItem
  aliases?: string[]
  common?: FoodItem
  count: number
}
type Stats = FamiliarFood & { sizes: Map<string, { count: number; item: FoodItem }> }
type Resolve = (key: string) => CatalogFood | undefined

// Entries arrive newest first. A log is evidence of a portion, not permission
// to replace a nutrient label. Rebuild on every changed history, including undo.
export function indexFoods(history: LoggedFood[], resolve: Resolve) {
  const foods = new Map<string, Stats>()
  const aliases = new Map<string, FamiliarFood>()
  const resolved = new Map<string, string>()
  function bucket(item: FoodItem) {
    const name = foodKey(item.name)
    const seen = resolved.get(name)
    if (seen) return foods.get(seen)!
    const catalog = resolve(name)
    const key = catalog ? foodKey(catalog.name) : name
    resolved.set(name, key)
    if (!foods.has(key)) foods.set(key, { key, catalog, latest: item, count: 0, sizes: new Map() })
    return foods.get(key)!
  }
  for (const entry of history) {
    if (!entry.name.trim() || entry.name === "蛋白质补充") continue
    const saved = entry.labelBasis || entry
    if (saved.custom && saved.name !== "蛋白质补充") {
      const target = bucket(saved)
      if (!target.label) {
        target.label = saved
        if (entry.labelBasis && saved.name === entry.name && saved.portion.startsWith("1份 · 约"))
          target.labelIntake = entry
      }
    }
    const food = bucket(entry)
    if (!food.count) food.latest = entry
    if (entry.aliases && !food.aliases) {
      food.aliases = entry.aliases
      for (const alias of entry.aliases) {
        const name = foodKey(alias)
        if (usableFoodName(name) && !aliases.has(name)) aliases.set(name, food)
      }
    }
    // Recent habits can change. Compare like dimensions, including 0.2 kg
    // vs 200 g, but never pool an arbitrary "bowl" with a weight or a cup.
    if (++food.count > 12) continue
    const size = servingSize(entry.portion)
    if (!size || size.value > 10000) continue
    const key = size.value.toFixed(3) + size.unit
    const stat = food.sizes.get(key) || { count: 0, item: entry }
    stat.count++
    food.sizes.set(key, stat)
  }
  const frequent: FamiliarFood[] = []
  for (const food of foods.values()) {
    let best = 1
    for (const { count, item } of food.sizes.values()) {
      if (count > best) {
        food.common = item
        best = count
      }
    }
    if (food.count && (food.label || food.common || food.aliases?.length)) frequent.push(food)
  }
  frequent.sort((a, b) => Math.min(b.count, 12) - Math.min(a.count, 12))
  return { foods: foods as Map<string, FamiliarFood>, aliases, frequent }
}
