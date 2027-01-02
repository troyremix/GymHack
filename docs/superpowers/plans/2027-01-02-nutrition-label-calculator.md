# Nutrition Label Calculator Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a first-class, zero-API 「营养表算热量」 card to GymHack's 「饮食」 page (with a one-tap 「算热量」 shortcut from 「今日」) supporting Chinese packaging kJ→kcal conversion, local iPhone Live Text / pasted label parsing, actual portion scaling, and personal nutrition label reuse.

**Architecture:** Pure domain calculations and dual-mode (row-order + column-order) Chinese nutrition-label parsing live in `lib/nutrition-label.ts`, with a targeted 4-line extension to `standardServing()` in `lib/nutrition.ts` so `每份(Xg/Xml)` personal labels also apply consistently to non-menu catalog foods. The permanent first-class UI card lives in `app/NutritionLabelCard.tsx` + `app/nutrition-label.css`, mounted inside `FoodPage` right under `NutritionCard` and triggered via a one-shot focus action in `AppContext` from `Today`'s `NutritionCard`.

**Tech Stack:** React 19, TypeScript 5.9, Vinext / Next 16, Zod 4, Lucide icons, Node native test runner (`node --import tsx --test`), Miniflare Worker tests, Playwright (WebKit iPhone/320px + Chromium Desktop), Prettier.

**Spec:** `docs/superpowers/specs/2027-01-02-nutrition-label-calculator-design.md`

## Global Constraints

- Zero paid external APIs, zero external network requests for nutrition parsing, zero new npm dependencies.
- Zero database migrations and zero changes to `worker/`, `drizzle/`, `db/schema.ts`, or `integrations/iphone/`.
- All saved `Food` entries must pass existing `entrySchema` in `lib/model.ts` and stay backward-compatible with `v1.7.2`.
- Keep existing 5 main navigation tabs (`今日`, `计划`, `饮食`, `相册`, `健康`) and existing `FoodPanel` (`快速估算` | `手动填写`) untouched.
- Never prefill actual eaten weight to `100g` / `100ml` (prevent accidental 100g logging of calorie-dense foods); default `每份` mode to `1` 份.
- Keep `carbs`/`fat` blank as `undefined` ("未填"); keep `protein`/`fiber` blank as `0`; allow explicit `0` kJ/kcal sugar-free packaged foods to save.
- Mobile-first iPhone Safari compatibility at 320px, 375px, 390px, and 430px widths with zero horizontal overflow (`scrollWidth - clientWidth <= 1`) and 44px touch targets where appropriate.
- Synthetic test data only; pass `npm run format:check`, `npm run check`, and `npm run test:ui`.

## Review Focus

1. **Column-order iOS Live Text paste with sub-rows and minerals (12-row walnut jar)**: `-饱和脂肪`, `-ω-3多不饱和脂肪酸`, `-糖`, `钠`, `钾`, `镁`, `锌` appear between main rows in a column-first dump; alignment must keep sub-row placeholders so `碳水化合物` and `膳食纤维` never shift onto saturated fat or sugar values. (Pinned in Task 2)
2. **Dual-unit energy lines and NRV% noise**: lines like `能量 2862千焦(684千卡) 34%`, `能量 684kcal/2862kJ`, or `蛋白质 25%` (missing gram value) must extract the matching number+unit or skip bare percentages without corrupting energy or macro fields. (Pinned in Task 2)
3. **Sub-nutrient exclusion in row-order pastes**: `饱和脂肪 5.5克`, `反式脂肪酸 0克`, `单不饱和脂肪 10克`, `总糖 3.7克`, `添加糖 2克`, `钠 0毫克` must never overwrite `脂肪` or `碳水化合物`. (Pinned in Task 2)
4. **Basis switching and re-pasting state safety**: switching `每份` (default `1`) to `每100克`/`每100毫升` must clear stale eaten count so it doesn't silently log `1g`; pasting a new label must update recognized label fields without erasing the user's already-typed food name or clearing fields when the paste box is emptied. (Pinned in Task 1 & Task 4)
5. **Personal label round-trip safety**: logging `30g` of `684 kcal/100g` walnuts with personal label checked must make bare-name / `常用食物` suggestions in `快速估算` default to `30g` (never `100g`), scale `100g` back to `684 kcal` accurately, allow `0 千焦` sugar-free drinks to log, and make `每份(30g)` labels for catalog foods (`燕麦`) resolve `1份` = `30g` and `半份` = `15g` without altering chain menu items (`瑞幸生椰拿铁`). (Pinned in Task 1, Task 3 & Task 5)

---

## File Structure

- **Create** `lib/nutrition-label.ts` — pure conversion, portion scaling, validation/log building, and local Chinese nutrition-label text parser (row-order + column-order).
- **Create** `tests/nutrition-label.test.ts` — comprehensive unit tests for `lib/nutrition-label.ts` including round-trip integration with `parseFood`, `calculate`, `foodSuggestions`, and `entrySchema`.
- **Modify** `lib/nutrition.ts` — extend `standardServing()` so non-menu catalog foods honor explicit `N份 · 约Xg/Xml` personal labels.
- **Modify** `tests/food-memory.test.ts` — add regression tests for catalog `每份(Xg/Xml)` personal labels and verify chain menus remain unchanged.
- **Create** `app/NutritionLabelCard.tsx` — permanent first-class 「营养表算热量」 card component.
- **Create** `app/nutrition-label.css` — compact responsive styling for the label calculator card and `NutritionCard` header actions.
- **Modify** `app/shared.tsx` — add `labelFocus: number` and `openLabelCalculator: () => void` to `Ctx`.
- **Modify** `app/GymHack.tsx` — wire `openLabelCalculator()` (switches to `"food"` tab and increments `labelFocus`).
- **Modify** `app/Nutrition.tsx` — mount `<NutritionLabelCard />` in `FoodPage` right under `<NutritionCard detail />` and add the `算热量` button beside `+ 记饮食` in `NutritionCard` (`detail={false}`).
- **Modify** `tests/journal.spec.mjs` — add Playwright end-to-end tests on `iphone`, `compact` (320px), and `desktop` covering shortcut jump, quick kJ→kcal lookup, row/column paste parsing, logging + undo, personal label recall, zero-kcal drinks, and `每份(30g)` catalog recall.
- **Modify** `package.json`, `package-lock.json`, `README.md`, `DEVELOPMENT.md` — bump version to `1.8.0` and document the new feature per `DEVELOPMENT.md` conventions.

---

### Task 1: Core Label Conversion, Portion Scaling & Log Builder (`lib/nutrition-label.ts`)

**Files:**
- Create: `lib/nutrition-label.ts`
- Test: `tests/nutrition-label.test.ts`

**Interfaces:**
- Consumes: `round`, `pretty` (`lib/date.ts`), `aliasIssue`, `foodAliases`, `foodForLog`, `hasValue`, `type LoggedFood` (`lib/food-portion.ts`), `type FoodItem` (`lib/model.ts`).
- Produces:
  - `export const KJ_PER_KCAL = 4.184`
  - `export const labelBases = ["每100克", "每100毫升", "每份"] as const`
  - `export const energyUnits = ["千焦", "千卡"] as const`
  - `export const servingUnits = ["g", "ml"] as const`
  - `export type LabelBasisKind = (typeof labelBases)[number]`
  - `export type EnergyUnit = (typeof energyUnits)[number]`
  - `export type ServingUnit = (typeof servingUnits)[number]`
  - `export type EatenUnit = "g" | "ml" | "份"`
  - `export type LabelDraft = { name: string; basis: LabelBasisKind; servingSize: string; servingUnit: ServingUnit; energy: string; energyUnit: EnergyUnit; protein: string; fat: string; carbs: string; fiber: string; eaten: string; eatenUnit: EatenUnit }`
  - `export type LabelCalculation = { basisKcal?: number; basisSource?: "energy" | "macros"; basisCaption: string; factor?: number; eatenItem?: FoodItem; issue: string }`
  - `export function emptyLabelDraft(): LabelDraft`
  - `export function switchLabelBasis(draft: LabelDraft, basis: LabelBasisKind): LabelDraft`
  - `export function quickAmountsFor(draft: LabelDraft): { label: string; value: string }[]`
  - `export function kjToKcal(kj: number): number`
  - `export function calculateLabel(draft: LabelDraft): LabelCalculation`
  - `export function buildLabelLog(draft: LabelDraft, remember: boolean, aliasText: string): { item?: LoggedFood; issue?: string }`

- [ ] **Step 1: Write failing unit tests for conversion, basis scaling, zero-kcal drinks, basis switching, bounds, and personal label round-trip**

Create `tests/nutrition-label.test.ts` testing:
1. `kjToKcal(2862)` === `684`, `calculateLabel` with walnut jar (`每100克`, `2862 千焦`, `P 15.0`, `F 63.4`, `C 12.6`, `Fiber 5.9`, empty `eaten`) produces `basisKcal === 684`, `basisSource === "energy"`, `basisCaption === "每 100 克"`, `eatenItem === undefined`.
2. Setting `eaten: "30"` yields `eatenItem` `{ portion: "30g", kcal: 205.2, protein: 4.5, fat: 19.02, carbs: 3.78, fiber: 1.77 }` and `buildLabelLog(draft, true, "罐装核桃")` produces a `LoggedFood` passing `entrySchema`, with `custom: true`, `labelBasis: undefined`, `aliases: ["罐装核桃"]`, where `parseFood("原味核桃仁", [saved])` defaults to `30g` (`205.2 kcal`) rather than `100g`, `foodSuggestions("", [saved])[0].g === 30`, and `calculate(parseFood("原味核桃仁 100克", [saved]).items[0])` scales back accurately to `{ kcal: 684, protein: 15, fat: 63.4, carbs: 12.6, fiber: 5.9 }`.
3. `每100毫升` zero-kcal sugar-free tea (`energy: "0"`, `eaten: "500"`) succeeds with `kcal: 0`, `portion: "500ml"`, `carbs: undefined`, `fat: undefined`.
4. Macro fallback when `energy` is blank (`P 20`, `C 30`, `F 10` → `basisKcal === 290`, `basisSource === "macros"`).
5. `每份` without net weight defaults `eaten: "1"`, `eatenUnit: "份"`; with net weight `30 g`: eating `1 份` yields `portion: "1份 · 约30g"`, eating `0.5 份` yields `portion: "0.5份 · 约15g"`, switching `eatenUnit` to `"g"` and eating `45` yields `factor === 1.5`, `portion: "45g"`.
6. `switchLabelBasis`: switching from `每份` (`eaten: "1"`) to `每100克` clears `eaten` to `""` and sets `eatenUnit: "g"`; switching to `每份` sets `eaten: "1"`, `eatenUnit: "份"`.
7. Validation errors: missing name, missing/zero/over-10000 eaten, missing both energy and complete macros, invalid alias (`"2杯"`), out-of-range kcal (`> 50000`).

- [ ] **Step 2: Run test to verify it fails**

Run: `node --import tsx --test tests/nutrition-label.test.ts`
Expected: FAIL with module not found (`../lib/nutrition-label`).

- [ ] **Step 3: Implement calculation & log builder in `lib/nutrition-label.ts`**

Implement all exported types, constants, and functions in `lib/nutrition-label.ts` matching exact spec rules:
- `kjToKcal(kj) = round(kj / KJ_PER_KCAL, 1)`
- Basis kcal uses explicit energy (including `0`) if provided, else `round(4*P + 4*C + 9*F, 1)` when `protein`, `carbs`, `fat` all satisfy `hasValue`.
- Scaled `eatenItem` preserves exact `basis` values when `factor === 1`, otherwise rounds to 2 decimals via `round(v * factor, 2)` keeping blank `carbs`/`fat` as `undefined` and blank `protein`/`fiber` as `0`.
- `buildLabelLog` validates name, eaten (`> 0 && <= 10000`), servingSize when `eatenUnit !== "份"` in `每份` mode, energy/macro presence, `model.ts` bounds (`kcal <= 50000`, `protein/fiber <= 3000`, `carbs <= 10000`, `fat <= 5000`), and `aliasIssue(aliasText)` (when `remember` is true); returns `foodForLog(eatenItem, remember ? eatenItem : undefined, remember && aliases.length ? aliases : undefined)`.

- [ ] **Step 4: Run test to verify it passes**

Run: `node --import tsx --test tests/nutrition-label.test.ts`
Expected: PASS (all tests in `tests/nutrition-label.test.ts` green).

- [ ] **Step 5: Commit**

```bash
git add lib/nutrition-label.ts tests/nutrition-label.test.ts
git commit -m "feat(nutrition): add label conversion, portion scaling and log builder"
```

---

### Task 2: Local Chinese Nutrition Label Text Parser (`lib/nutrition-label.ts`)

**Files:**
- Modify: `lib/nutrition-label.ts`
- Modify: `tests/nutrition-label.test.ts`

**Interfaces:**
- Consumes: `LabelDraft`, `LabelBasisKind`, `EnergyUnit`, `ServingUnit`, `switchLabelBasis` from Task 1.
- Produces:
  - `export type ParsedLabel = { basis?: LabelBasisKind; servingSize?: string; servingUnit?: ServingUnit; energy?: string; energyUnit?: EnergyUnit; protein?: string; fat?: string; carbs?: string; fiber?: string; matched: string[] }`
  - `export function parseNutritionLabel(raw: string): ParsedLabel`
  - `export function applyParsedLabel(draft: LabelDraft, parsed: ParsedLabel): LabelDraft`

- [ ] **Step 1: Write failing unit tests for row-order, column-order, sub-row exclusion, dual energy units, and `applyParsedLabel`**

Append tests to `tests/nutrition-label.test.ts`:
1. **Row-order 12-row walnut jar fixture** (exact rows from spec: `能量 2862千焦 34%`, `蛋白质 15.0克 25%`, `脂肪 63.4克 106%`, `-饱和脂肪 5.5克 28%`, `-ω-3多不饱和脂肪酸 6860毫克`, `碳水化合物 12.6克 4%`, `-糖 3.7克`, `膳食纤维 5.9克 24%`, `钠 0毫克 0%`, `钾 388毫克 19%`, `镁 190毫克 63%`, `锌 2.96毫克 27%`) → extracts `basis: "每100克"`, `energy: "2862"`, `energyUnit: "千焦"`, `protein: "15.0"`, `fat: "63.4"`, `carbs: "12.6"`, `fiber: "5.9"`.
2. **Column-order 12-row iOS Live Text dump** (all 12 row labels listed first, then `每100克` and all 12 values listed second, then `NRV%` and percentages listed third) → extracts exact same 6 fields with zero index shift onto saturated fat or sugar!
3. **Basis variants**: `每100毫升`, `每份(30克)`, `每份 250 ml`, `每30克`, `每袋(40g)`, multiline `每份\n(35克)`, and bare `每份`.
4. **Dual-unit & noisy lines**: `能量 2862千焦(684千卡) 34%`, `能量 684kcal / 2862kJ`, full-width `能量　１２３４千焦　１５％`, spaced decimal `蛋白质 15 . 0 克`, `mg` macro (`膳食纤维 500毫克` → `"0.5"`), percentage-only line (`蛋白质 25%` → ignored, not `25`), sub-fats (`饱和脂肪 5.5克`, `反式脂肪酸 0克`, `单不饱和脂肪 10克`, `总糖 3.7克`) ignored.
5. **Unrecognized text** (e.g. `"今天天气不错"` or empty string) → `matched: []`, no fields set.
6. **`applyParsedLabel`**: preserves existing `draft.name` and `draft.eaten` when basis stays the same; resets `eaten`/`eatenUnit` safely via `switchLabelBasis` if basis changes; clears `servingSize` only when switching away from `每份` or when new `servingSize` is parsed.

- [ ] **Step 2: Run test to verify it fails**

Run: `node --import tsx --test tests/nutrition-label.test.ts`
Expected: FAIL (`parseNutritionLabel` / `applyParsedLabel` not exported).

- [ ] **Step 3: Implement `parseNutritionLabel` and `applyParsedLabel` in `lib/nutrition-label.ts`**

Algorithm details:
- Preprocess: cap at 4000 chars, `.normalize("NFKC")`, normalize decimal spaces (`(\d)\s*\.\s*(\d)` → `$1.$2`), split into trimmed non-empty lines.
- Basis detection: scan header/text for `每100克|每100g|/100g`, `每100毫升|每100ml|/100ml`, `每(?:份|袋|包|瓶|罐|盒|支|根|块|个|片|杯)` (+ optional same-line or next-line `(30克)`/`30g`/`250ml`), or arbitrary `每(\d+(?:\.\d+)?)(克|g|毫升|ml)` (non-100 → `每份` with `servingSize`/`servingUnit`).
- Row-order pass: classify each line's leading nutrient label (rejecting sub-fats `饱和|反式|不饱和|脂肪酸|ω|omega`, sugars `糖|糖醇|淀粉`, minerals/vitamins `钠|钾|镁|锌|钙|铁|磷|胆固醇|维生素`), strip `NRV%` tokens (`\d+(?:\.\d+)?%`), extract value+unit on the same line (or next line if standalone value with matching unit and next line isn't a nutrient label). For energy lines containing both kJ and kcal, prefer the kJ value+unit cleanly (or kcal if only kcal present).
- Column-order pass (used when row-order finds `< 2` nutrient values and consecutive label-only lines appear followed by a value block): collect ordered slot tags for ALL recognized label rows (both the 5 main targets AND placeholder slots for sub-fats, sugars, omega, sodium/minerals/vitamins), collect ordered non-`%` value tokens after the labels (skipping column headers like `每100克` / `NRV%` / `项目`), align by index with unit sanity check (energy expects `千焦/千卡` or bare value >= 0, macro expects `克/g` or `毫克/mg` converted `/1000`, never `%`), and fill missing main fields.
- Range-filter all parsed numbers against `model.ts` bounds (`kcal <= 50000`, `kJ <= 200000`, `protein/fiber <= 3000`, `carbs <= 10000`, `fat <= 5000`).

- [ ] **Step 4: Run tests to verify they pass**

Run: `node --import tsx --test tests/nutrition-label.test.ts`
Expected: PASS (all tests green).

- [ ] **Step 5: Commit**

```bash
git add lib/nutrition-label.ts tests/nutrition-label.test.ts
git commit -m "feat(nutrition): add local row and column nutrition label text parser"
```

---

### Task 3: Consistent `每份(Xg/Xml)` Personal Label Recall for Catalog Foods (`lib/nutrition.ts`)

**Files:**
- Modify: `lib/nutrition.ts`
- Modify: `tests/food-memory.test.ts`

**Interfaces:**
- Consumes: `standardServing(food: CatalogFood, saved?: Serving)` in `lib/nutrition.ts`.
- Produces: updated `standardServing()` preserving existing behavior for menu items and non-`份` labels while honoring explicit `N份 · 约Xg/Xml` personal labels for non-menu catalog foods.

- [ ] **Step 1: Write failing regression tests in `tests/food-memory.test.ts`**

Add a test `"per-serving packaged labels override built-in catalog serving size without affecting chain menus"` verifying:
1. Saving a personal label for catalog food `燕麦` with `portion: "1份 · 约30g"`, `kcal: 114`, `protein: 4`, `fat: 2`, `carbs: 19`, `fiber: 3`, `custom: true`:
   - `food("燕麦", [oats])` → `portion` has `30g`, `kcal: 114`
   - `food("燕麦 1份", [oats])` → `kcal: 114` (`30g`, NOT catalog's `40g`)
   - `food("半份燕麦", [oats])` → `kcal: 57` (`15g`)
   - `food("45克燕麦", [oats])` → `kcal: 171` (`45g`)
2. Saving a personal label for catalog liquid `全脂牛奶` with `portion: "1份 · 约200ml"`, `kcal: 130`, `protein: 6.4`, `custom: true`:
   - `food("全脂牛奶 1份", [milk])` → `kcal: 130` (`200ml`, NOT catalog's `250ml`)
3. Chain menu items (`瑞幸生椰拿铁` `1杯 · 约473ml`) remain completely unchanged.

- [ ] **Step 2: Run test to verify it fails**

Run: `node --import tsx --test tests/food-memory.test.ts`
Expected: FAIL (`燕麦 1份` returns catalog's `40g` / `152 kcal` instead of `114 kcal`).

- [ ] **Step 3: Update `standardServing()` in `lib/nutrition.ts`**

In `lib/nutrition.ts` (`standardServing`), parse `const label = saved.original?.portion.match(/^(\d+(?:\.\d+)?)\s*([大小]?)([\u4e00-\u9fff]) · 约/)` before the early return; when `food.id !== 9200000 && saved.food.measure === food.measure`, if `!food.menu && label && label[3] === "份" && Number(label[1])`, return `{ ...saved.food, unit: "份", grams: saved.g / (Number(label[1]) * multiplier) }`; otherwise keep existing return untouched.

- [ ] **Step 4: Run full unit test suite to verify pass and zero regressions**

Run: `npm test`
Expected: PASS (all existing + new unit tests pass, 0 failures).

- [ ] **Step 5: Commit**

```bash
git add lib/nutrition.ts tests/food-memory.test.ts
git commit -m "feat(nutrition): honor per-serving net-weight labels for catalog foods"
```

---

### Task 4: First-Class `NutritionLabelCard` Component & `Today` Shortcut

**Files:**
- Create: `app/NutritionLabelCard.tsx`
- Create: `app/nutrition-label.css`
- Modify: `app/shared.tsx`
- Modify: `app/GymHack.tsx`
- Modify: `app/Nutrition.tsx`

**Interfaces:**
- Consumes: `lib/nutrition-label.ts` (`emptyLabelDraft`, `switchLabelBasis`, `quickAmountsFor`, `calculateLabel`, `buildLabelLog`, `parseNutritionLabel`, `applyParsedLabel`, `labelBases`, `energyUnits`, `servingUnits`), `lib/nutrition.ts` (`mealPreview`, `remainingKcal`), `lib/targets.ts` (`goalsForDay`), `lib/model.ts` (`base`, `byKind`, `mealForNow`, `mealNames`), `lib/date.ts` (`pretty`, `round`, `validDay`), `app/shared.tsx` (`ErrorMsg`, `Numeric`, `SectionTitle`, `Tabs`, `useApp`).
- Produces:
  - `Ctx.labelFocus: number` and `Ctx.openLabelCalculator: () => void` in `app/shared.tsx` / `app/GymHack.tsx`.
  - `export function NutritionLabelCard()` in `app/NutritionLabelCard.tsx`, rendered in `FoodPage` (`app/Nutrition.tsx`) directly under `<NutritionCard detail />`.
  - `算热量` button beside `+ 记饮食` in `NutritionCard` (`detail={false}` on `Today` page).

- [ ] **Step 1: Add `labelFocus` and `openLabelCalculator` to `app/shared.tsx` and `app/GymHack.tsx`**

In `app/shared.tsx`, add `labelFocus: number` and `openLabelCalculator: () => void` to `Ctx`.
In `app/GymHack.tsx`, maintain `const [labelFocus, bumpLabelFocus] = useState(0)` and `openLabelCalculator = () => { go("food"); bumpLabelFocus((n) => n + 1) }`, exposing both on `ctx`.

- [ ] **Step 2: Create `app/NutritionLabelCard.tsx` and `app/nutrition-label.css`**

Implement `<NutritionLabelCard />`:
- Root `<section id="nutrition-label-calculator" ref={cardRef} className="surface label-calc-card" aria-label="营养表算热量">`.
- `useEffect` watching `labelFocus`: when `labelFocus > 0`, `cardRef.current?.scrollIntoView({ behavior: "smooth", block: "start" })` and focus the energy input (`energyRef.current?.focus({ preventScroll: true })`).
- Header via `<SectionTitle action={hasAnyInput ? <button type="button" className="text-btn" onClick={reset}>清空</button> : undefined}>营养表算热量</SectionTitle>`.
- Paste / iOS Live Text `<textarea>` (`aria-label="扫描或粘贴成分表"`, placeholder `粘贴成分表文字，或在 iPhone 上点此选「扫描文本」`, `rows={2}`, `maxLength={4000}`): on change, run `parseNutritionLabel(val)`; if `matched.length > 0`, apply via `applyParsedLabel` and show concise matched summary; if non-empty and `matched.length === 0`, show soft warning; if cleared (`!val.trim()`), clear status without wiping form fields below.
- Label basis `<Tabs options={labelBases} value={draft.basis} set={...} label="标签基准" />`; when `draft.basis === "每份"`, render optional `每份净含量（选填）` numeric input + `g`/`ml` segmented toggle.
- Energy row: numeric input (with `ref={energyRef}`, `aria-label="包装能量"`, placeholder `如 2862`) + inline segmented toggle (`千焦` | `千卡`); immediately below, whenever `calc.basisKcal !== undefined`, render a prominent conversion readout (`.label-energy-result`): e.g. `≈ 684 大卡 / 每 100 克` (or `按三大营养素估算 ≈ ... 大卡 / 每 100 克`).
- Four macros in Chinese packaging order (`蛋白质`, `脂肪`, `碳水`, `膳食纤维`) inside two `.fields.pair` rows (`脂肪` & `碳水` placeholder `选填`, `蛋白质` & `膳食纤维` placeholder `0`).
- Divider + logging section:
  - `.fields.pair`: `食物名称` (`placeholder="如：核桃仁"`, `maxLength={80}`) + `本次实吃` numeric input (with `g`/`ml`/`份` suffix, plus `份`/`g` or `份`/`ml` inline toggle when `draft.basis === "每份"` and `servingSize` is a positive number).
  - Quick amount chips from `quickAmountsFor(draft)`.
  - Meal selector `<Tabs options={mealNames} value={meal} set={setMeal} label="用餐时间" />`.
  - Checkbox `记为个人营养标签，下次同名食物沿用` (default `true`); when checked, show `别名（选填）` input (`placeholder="如：罐装核桃"`, `maxLength={124}`) with live `aliasIssue` feedback.
  - When `calc.eatenItem` exists, render `.meal-preview` showing:
    - `本次 {portion} · {pretty(kcal, 0)} 大卡`
    - `蛋白质 {pretty(protein)} g · 脂肪 {fat===undefined?"未填":pretty(fat)+" g"} · 碳水 {carbs===undefined?"未填":pretty(carbs)+" g"} · 纤维 {pretty(fiber)} g`
    - `记入后 · {left < 0 ? "超出" : "还剩"} {Math.abs(left)} 千卡 · {need > 0 ? "蛋白质还差 " + pretty(need) + " g" : "蛋白质已达标"}`
  - `<ErrorMsg message={submitError} />` and primary submit button (`date === today ? "记入今日饮食" : "记入当日饮食"`).
  - Submit handler: validate `validDay(date) && date <= today`, call `buildLabelLog(draft, remember, aliasText)`, save via `save([{ entry: { ...base(date), date, kind: "food", meal, ...item } }], ... , true)`, and reset card on success.
- Style `app/nutrition-label.css` cleanly using GymHack tokens (`--soft`, `--mist`, `--pine`, `--fern`, `--line`, `--muted`, `--ink`) with zero horizontal overflow down to 320px width and 44px touch targets on buttons/chips.

- [ ] **Step 3: Wire `NutritionLabelCard` into `FoodPage` and `算热量` shortcut into `NutritionCard` (`app/Nutrition.tsx`)**

In `app/Nutrition.tsx`:
- Import `NutritionLabelCard` from `./NutritionLabelCard`.
- In `NutritionCard` (`detail={false}`), replace the single action button with a `.card-actions` flex group containing:
  - `<button className="text-btn compact-plus" onClick={openLabelCalculator}><Calculator size={16} />算热量</button>`
  - `<button className="text-btn compact-plus" onClick={() => open({ kind: "food" })}><Plus size={17} />记饮食</button>`
- In `FoodPage`, render `<NutritionLabelCard />` inside `.two-col > .stack` immediately after `<NutritionCard detail />` (before `.insights` and `<Supplements />`).

- [ ] **Step 4: Run typecheck, unit tests, and production build**

Run: `npm run check`
Expected: PASS (`tsc --noEmit`, all unit tests, `npm run build`, and `test:worker` exit 0).

- [ ] **Step 5: Commit**

```bash
git add app/NutritionLabelCard.tsx app/nutrition-label.css app/shared.tsx app/GymHack.tsx app/Nutrition.tsx
git commit -m "feat(ui): add first-class nutrition label calculator card and Today shortcut"
```

---

### Task 5: End-to-End Playwright UI Tests, Version Bump & Documentation

**Files:**
- Modify: `tests/journal.spec.mjs`
- Modify: `package.json`
- Modify: `package-lock.json`
- Modify: `README.md`
- Modify: `DEVELOPMENT.md`

**Interfaces:**
- Consumes: `NutritionLabelCard` accessible labels and UI from Task 4, `standardServing` from Task 3, `parseNutritionLabel` & `buildLabelLog` from Tasks 1–2.
- Produces: verified Playwright UI regression coverage across `iphone` (390px WebKit), `compact` (320px WebKit), and `desktop` (1440px Chromium), updated docs & version `1.8.0`.

- [ ] **Step 1: Add Playwright UI tests to `tests/journal.spec.mjs`**

Add a comprehensive test `"nutrition label calculator converts kJ, parses pasted tables, logs meals and reuses personal labels"` covering:
1. Track outgoing network requests (assert zero external requests outside `origin`, and zero POSTs until save).
2. From `今日`, click `算热量` → lands on `饮食`, `#nutrition-label-calculator` visible, energy input focused; run `frame(page, info, "food-label-empty")` (verifies zero horizontal overflow on 320px / 390px / 1440px!).
3. Quick lookup without saving: enter `2862` in energy → see `684 大卡` and `每 100 克`; click `清空` to reset.
4. Paste **column-order 12-row walnut jar text** → verify energy `2862`, protein `15.0`, fat `63.4`, carbs `12.6`, fiber `5.9` prefilled and status shows recognized items; verify saturated fat (`5.5`) and sugar (`3.7`) did not leak.
5. Enter name `原味核桃仁`, click `30g` chip, add alias `罐装核桃` → preview shows `205 大卡` and `蛋白质 4.5 g`, run `frame(page, info, "food-label-filled")`, click `记入今日饮食` → toast with `撤销` appears, `今日营养` and `用餐明细` show `原味核桃仁` (`205 千卡`), card resets, zero external requests.
6. Reload page → open `记饮食` → type `原味核桃仁` (bare name) → defaults to `30` g (`205 千卡`, NOT `100g`!); type `罐装核桃 100克` → scales to `684 千卡` (`100` g); close modal.
7. Test zero-kcal packaged drink (`每100毫升`, `0 千焦`, name `无糖乌龙茶`, `500` ml) saves cleanly (`0 千卡`) and can be undone via `撤销`.
8. Test `每份` with net weight (`30 g`, `480 千焦`, name `燕麦`, `1 份`) saves cleanly, then in `记饮食` typing `半份燕麦` resolves to `15` g (`57 千卡`).

- [ ] **Step 2: Update `package.json`, `package-lock.json`, `README.md`, and `DEVELOPMENT.md`**

- Bump version in `package.json` and `package-lock.json` from `1.7.2` to `1.8.0`.
- Update `README.md` under `饮食与补剂` with concise user-facing guidance for「营养表算热量」（千焦自动换算大卡、iPhone 扫描文本/粘贴本机解析、实吃克数折算与个人营养标签复用）.
- Add `### v1.8.0` section to `DEVELOPMENT.md` summarizing user-facing behavior, compatibility, zero-API boundary, and verification coverage.

- [ ] **Step 3: Format and run full verification suite**

Run:
1. `npm run format`
2. `npm run format:check`
3. `npm run check`
4. `npm run test:ui`
Expected: ALL pass with exit code 0 and 0 failures across `iphone`, `compact` (320px), and `desktop`.

- [ ] **Step 4: Commit**

```bash
git add tests/journal.spec.mjs package.json package-lock.json README.md DEVELOPMENT.md
git commit -m "v1.8.0 新增营养成分表算热量卡片，支持千焦换算、本机文本解析与个人标签复用"
```

---

## Final Verification Checklist

- [ ] Run `npm run format:check` → exit 0
- [ ] Run `npm run check` → exit 0 (typecheck + all unit tests + build + worker tests)
- [ ] Run `npm run test:ui` → exit 0 (all Playwright tests across `iphone`, `compact`, `desktop`, zero overflow)
- [ ] Verify credential-free iPhone shortcut template untouched (`git diff -- integrations/ public/`)
- [ ] Run fresh-context whole-branch code review against spec, plan, and Review Focus
- [ ] Fast-forward/merge onto `main` and push to GitHub `origin main`
