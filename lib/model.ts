import { z } from "zod"
import { dayKey, uid, validDay } from "./date"
import { estimateTargets, goalKeys, goalsSchema, historySchema, profileSchema } from "./targets"

export const metricKeys = ["vo2", "rhr", "hrv", "bodyMass", "bodyFat"] as const
export type Metric = (typeof metricKeys)[number]
export const metrics: Record<
  Metric,
  { name: string; short: string; unit: string; range: [number, number]; color: string }
> = {
  vo2: { name: "心肺适能", short: "VO₂ max", unit: "mL/kg/min", range: [1, 150], color: "#168361" },
  rhr: { name: "静息心率", short: "RHR", unit: "次/分", range: [15, 240], color: "#db5548" },
  hrv: { name: "心率变异性", short: "HRV · SDNN", unit: "ms", range: [0, 1000], color: "#6560c4" },
  bodyMass: { name: "体重", short: "Mass", unit: "kg", range: [1, 600], color: "#367fc5" },
  bodyFat: { name: "体脂率", short: "Body Fat", unit: "%", range: [0, 100], color: "#ba6c29" },
}
export const supplementKeys = ["creatine", "fish", "vitamin"] as const
export type Supplement = (typeof supplementKeys)[number]
export type Reminder = "protein" | Supplement
export const supplementNames = { protein: "蛋白质", creatine: "肌酸", fish: "鱼油", vitamin: "维生素" }
export const mealNames = ["早餐", "午餐", "晚餐", "加餐"] as const
export const angles = ["正面", "侧面", "背面", "其他"] as const
export const units = ["次", "秒", "分钟"] as const
const key = z.string().regex(/^[a-z0-9:_-]{1,110}$/i)
const date = z.string().refine(validDay)
const name = z.string().trim().min(1).max(80)
const number = (max = 50000) => z.number().finite().min(0).max(max)
const whole = (max = 5000) => z.number().int().positive().max(max)
const clock = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/)
const common = { id: key, date, created: whole(Number.MAX_SAFE_INTEGER) }
const quantity = z.object({
  kcal: number(),
  protein: number(3000),
  fiber: number(3000),
  carbs: number(10000).optional(),
  fat: number(5000).optional(),
})
const ingredient = quantity.extend({
  name,
  portion: z.string().max(48),
  estimated: z.boolean().optional(),
  custom: z.boolean().optional(),
})
const item = z.object({
  id: key,
  name,
  sets: whole(100),
  reps: z.string().max(36),
  load: z.number().min(0).max(2000).nullable(),
  note: z.string().max(600),
})
const segment = z.object({
  id: key,
  title: name,
  weekday: z.number().int().min(0).max(6).nullable(),
  exercises: z.array(item).max(80),
  note: z.string().max(800),
})
// Historical bests describe a result, not a workout. They must never add
// training days, reps, volume, plan progress, or recommendations.
export const benchmarkSchema = z
  .object({
    name,
    date,
    kg: number(2000).positive(),
    perHand: z.literal(true).optional(),
    assisted: z.literal(true).optional(),
  })
  .strict()
export type Benchmark = z.infer<typeof benchmarkSchema>
// One editable record per movement. "date" is the day achieved, whereas
// "created" and "adjustedOn" mark the most recent edit on the user's device.
export const bestRevisionSchema = z
  .object({
    ...common,
    kind: z.literal("personalBest"),
    id: z.string().regex(/^pr:[0-9a-f]{64}$/),
    name,
    kg: number(2000).positive(),
    reps: whole(86400).nullable(),
    adjustedOn: date,
  })
  .strict()
  .refine((r) => r.date <= r.adjustedOn)
export type BestRevision = z.infer<typeof bestRevisionSchema>
const record = z.discriminatedUnion("kind", [
  bestRevisionSchema,
  z.object({
    ...common,
    kind: z.literal("benchmarks"),
    source: z.literal("Dot"),
    items: z.array(benchmarkSchema).min(1).max(200),
  }),
  z.object({
    ...common,
    kind: z.literal("workout"),
    name,
    kg: number(2000).nullable(),
    sets: whole(100),
    reps: whole(86400).nullable(),
    unit: z.enum(units),
    planItem: key.optional(),
    warmup: z.boolean().optional(),
    // Preserve older records on sync and edits. New set inputs omit this flag.
    reserve: z.boolean().optional(),
  }),
  z.object({ ...common, kind: z.literal("supp"), name: z.enum(supplementKeys), amount: z.string().max(32) }),
  z.object({
    ...common,
    ...ingredient.shape,
    kind: z.literal("food"),
    // Retain a confirmed label when only this logged serving is edited.
    labelBasis: ingredient.optional(),
    // Only user-entered aliases belong to the log. Recipes remain portable.
    aliases: z.array(name.max(24)).max(5).optional(),
    meal: z.enum(mealNames),
  }),
  z.object({
    ...common,
    kind: z.literal("recipe"),
    name: name.max(32),
    items: z.array(ingredient).min(1).max(60),
  }),
  z.object({
    ...common,
    kind: z.literal("health"),
    metric: z.enum(metricKeys),
    value: number(1000),
    source: z.enum(["手动", "Apple 健康", "快捷指令", "文件", "自动同步"]),
    sampleTime: z
      .string()
      .regex(/^([01]\d|2[0-3]):[0-5]\d:[0-5]\d$/)
      .optional(),
  }),
  z.object({ ...common, kind: z.literal("plan"), days: z.array(segment).min(1).max(90) }),
  z.object({
    ...common,
    kind: z.literal("session"),
    day: key,
    swaps: z
      .array(z.object({ id: key, name }))
      .max(80)
      .optional(),
    later: z.array(key).max(80).optional(),
  }),
  z.object({
    ...common,
    kind: z.literal("photo"),
    angle: z.enum(angles),
    note: z.string().max(120),
    waist: z.number().min(30).max(250).optional(),
    afterTraining: z.boolean().optional(),
  }),
  z.object({
    ...common,
    kind: z.literal("preferences"),
    ...goalsSchema.shape,
    profile: profileSchema.optional(),
    goalMode: z.enum(["auto", "manual"]).optional(),
    goalHistory: historySchema.optional(),
    followWeight: z.boolean().optional(),
    weightDate: date.optional(),
    calibration: z.object({ offset: z.number().int().min(-200).max(200), date }).optional(),
    avoidFoods: z.string().trim().max(100).optional(),
    times: z.object({ protein: clock, creatine: clock, fish: clock, vitamin: clock }),
    doses: z.object({ creatine: z.string().max(32), fish: z.string().max(32), vitamin: z.string().max(32) }),
  }),
])
export type Entry = z.infer<typeof record>
export type Kind = Entry["kind"]
export type Of<K extends Kind> = Extract<Entry, { kind: K }>
export type Preferences = Of<"preferences">
export type Workout = Of<"workout">
export type SetInput = Pick<Workout, "name" | "kg" | "sets" | "reps" | "unit" | "planItem" | "warmup">
export type Food = Of<"food">
export type FoodItem = z.infer<typeof ingredient>
export type Health = Of<"health">
export type Photo = Of<"photo">
export type PlanDay = z.infer<typeof segment>
export type Exercise = z.infer<typeof item>
export const defaultPrefs: Preferences = {
  id: "preferences",
  kind: "preferences",
  created: 1,
  date: "2000-01-01",
  kcal: 2200,
  protein: 120,
  carbs: 293,
  fat: 61,
  fiber: 25,
  times: { protein: "20:00", creatine: "09:00", fish: "12:30", vitamin: "09:00" },
  doses: { creatine: "", fish: "", vitamin: "" },
}
export const base = (date = dayKey(), id: string = uid()) => ({ date, id, created: Date.now() })
export const byKind = <K extends Kind>(entries: Entry[], kind: K): Of<K>[] =>
  entries.filter((x): x is Of<K> => x.kind === kind)
export function entryId(entry: Entry) {
  switch (entry.kind) {
    case "benchmarks":
    case "plan":
    case "preferences":
      return entry.kind
    case "session":
      return "session:" + entry.date
    case "supp":
      return "supp:" + entry.date + ":" + entry.name
    case "health":
      return "health:" + entry.date + ":" + entry.metric
    default:
      return entry.id
  }
}
export const benchmarksOf = (entries: Entry[]) => byKind(entries, "benchmarks")[0]?.items ?? []
export const entrySchema = record.refine((e) => {
  if (e.id !== entryId(e)) return false
  if (e.kind === "preferences" && e.goalMode === "auto") {
    const estimate = estimateTargets(e.profile, e.calibration?.offset)
    return estimate.ok && goalKeys.every((k) => estimate.goals[k] === e[k])
  }
  if (e.kind === "health") {
    const [lo, hi] = metrics[e.metric].range
    return e.value >= lo && e.value <= hi
  }
  if (e.kind === "workout" && e.kg === null && e.reps === null) return false
  return !["food", "workout", "photo", "recipe"].includes(e.kind) || z.string().uuid().safeParse(e.id).success
})
export const changeSchema = z
  .object({
    id: key,
    rev: z.string().regex(/^\d{13}-[0-9a-f-]{36}$/),
    data: entrySchema.nullable(),
  })
  .refine((c) => !c.data || c.data.id === c.id)
export type Change = z.infer<typeof changeSchema>
export const changeBatch = z.array(changeSchema).min(1).max(80)
export const newRevision = (after?: string) =>
  Math.max(Date.now(), Number(after?.slice(0, 13) || 0) + 1) + "-" + uid()
export type Row = Change & { seq: number }
export type RemotePage = { changes: Row[]; more: boolean }
export const maxImageBytes = 5 * 1024 * 1024
export const maxChangeBytes = 250000
export const sizeBytes = (s: string) => new TextEncoder().encode(s).byteLength
export const makeWorkout = (set: SetInput, date: string): Workout => ({
  ...base(date),
  kind: "workout",
  ...set,
})
export const mealForNow = (hr = new Date().getHours()): Food["meal"] =>
  hr < 5 ? "加餐" : hr < 11 ? "早餐" : hr < 15 ? "午餐" : hr < 17 ? "加餐" : hr < 21 ? "晚餐" : "加餐"
export const totals = (foods: FoodItem[]) =>
  foods.reduce(
    (a, b) => ({
      kcal: a.kcal + b.kcal,
      protein: a.protein + b.protein,
      fiber: a.fiber + b.fiber,
      carbs: a.carbs + (b.carbs ?? 0),
      fat: a.fat + (b.fat ?? 0),
      missingCarbs: a.missingCarbs + Number(b.carbs === undefined),
      missingFat: a.missingFat + Number(b.fat === undefined),
    }),
    { kcal: 0, protein: 0, fiber: 0, carbs: 0, fat: 0, missingCarbs: 0, missingFat: 0 },
  )
