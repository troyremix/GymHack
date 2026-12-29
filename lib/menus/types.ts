// Values here are totals for the indicated serving, not per 100 g.
// "杯" uses ml. The first row of a named product is its default size.
export type MenuOptions = {
  size?: string
  pieces?: number
  basis?: string
  // Only the adjustable added sugar in a full-sugar cup, never all carbs.
  sugar?: number
}
export type MenuRow = [
  names: string,
  grams: number,
  unit: string,
  kcal: number,
  protein: number,
  carbs: number | undefined,
  fat: number | undefined,
  fiber: number,
  options?: MenuOptions,
]
export type Menu = {
  brands: string
  // Distinctive dishes can be ordered without naming their chain.
  standalone: string
  rows: MenuRow[]
  basis?: string
}
