import { z } from "zod"
import { validDay } from "./date"

// These are app presets for overall activity (including training), not a
// measurement of exercise calories. Do not add workout energy a second time.
export const activityLevels = {
  sedentary: { name: "久坐 · 很少运动", factor: 1.2 },
  light: { name: "轻度 · 每周运动 1–3 天", factor: 1.375 },
  moderate: { name: "中等 · 每周运动 3–5 天", factor: 1.55 },
  high: { name: "较高 · 高强度训练或体力工作", factor: 1.725 },
} as const
export const directions = {
  lose: { name: "减脂", percent: -10 },
  maintain: { name: "维持", percent: 0 },
  gain: { name: "增肌", percent: 5 },
} as const
export const profileSchema = z.object({
  age: z.number().int().min(19).max(78),
  height: z.number().min(120).max(230),
  weight: z.number().min(30).max(250),
  sex: z.enum(["male", "female"]),
  activity: z.enum(["sedentary", "light", "moderate", "high"]),
  goal: z.enum(["lose", "maintain", "gain"]),
})
export type Profile = z.infer<typeof profileSchema>
const goal = (max: number) => z.number().int().positive().max(max)
export const goalsSchema = z.object({
  kcal: goal(30000),
  protein: goal(1500),
  fiber: goal(500),
  // Legacy preferences had only the three fields above.
  carbs: goal(3000).optional(),
  fat: goal(1500).optional(),
})
export type Goals = z.infer<typeof goalsSchema>
export const historySchema = z
  .array(goalsSchema.extend({ before: z.string().refine(validDay) }))
  .max(2000)
  .refine((rows) => rows.every((row, i) => !i || row.before > rows[i - 1].before))
export type GoalHistory = z.infer<typeof historySchema>
export const nutrients = ["protein", "carbs", "fat", "fiber"] as const
export const goalKeys = ["kcal", ...nutrients] as const
export const goalNames = {
  kcal: "热量",
  protein: "蛋白质",
  carbs: "碳水",
  fat: "脂肪",
  fiber: "膳食纤维",
}

export type Estimate =
  | {
      ok: true
      profile: Profile
      resting: number
      maintenance: number
      goals: Required<Goals>
      proteinRate: number
      proteinCapped: boolean
    }
  | { ok: false; reason: string }

// Mifflin et al. (1990), simplified adult REE equation, PMID 2305711.
// The activity multipliers, calorie adjustments and limits below are
// conservative product defaults. See README for evidence and applicability.
export function estimateTargets(input: unknown, adjustment = 0): Estimate {
  if (!Number.isInteger(adjustment) || Math.abs(adjustment) > 200)
    return { ok: false, reason: "请检查热量调整幅度。" }
  const parsed = profileSchema.safeParse(input)
  if (!parsed.success) {
    const reason = {
      age: "自动估算适用于 19–78 岁的健康成年人，请填写周岁或改用手动设置。",
      height: "请检查身高，单位为厘米（120–230 cm）。",
      weight: "请检查体重，单位为公斤（30–250 kg）。",
      sex: "请选择公式使用的性别系数。",
      activity: "请选择平时的活动量。",
      goal: "请选择训练目标。",
    }[String(parsed.error.issues[0]?.path[0])]
    return { ok: false, reason: reason || "请检查个人资料。" }
  }
  const { age, height, weight, sex, activity, goal } = parsed.data
  const bmi = weight / (height / 100) ** 2
  if (bmi < 18.5 || bmi >= 40)
    return {
      ok: false,
      reason: "请确认身高和体重单位。当前身高体重组合不适合通用估算，建议咨询营养师后手动设置。",
    }
  if (goal === "lose" && bmi < 20)
    return { ok: false, reason: "当前体重相对身高偏轻，暂不生成减脂目标。可选维持，或咨询营养师。" }
  const resting = 10 * weight + 6.25 * height - 5 * age + (sex === "male" ? 5 : -161)
  const maintenance = resting * activityLevels[activity].factor
  const initial = 10 * Math.round((maintenance * (100 + directions[goal].percent)) / 1000)
  const kcal = initial + adjustment
  if (Math.min(kcal, initial) < (sex === "male" ? 1500 : 1200) || Math.max(initial, kcal) > 5000)
    return { ok: false, reason: "估算热量超出通用范围。请核对资料和活动量，或咨询营养师后手动设置。" }

  const proteinRate = activity === "sedentary" ? 1.2 : 1.6
  const requestedProtein = Math.round(weight * proteinRate)
  const protein = Math.min(requestedProtein, Math.floor((kcal * 0.3) / 4))
  const fat = Math.round((kcal * 0.25) / 9)
  const carbs = Math.round((kcal - protein * 4 - fat * 9) / 4)
  const fiber = Math.max(25, Math.round((kcal * 14) / 1000))
  return {
    ok: true,
    profile: parsed.data,
    resting: Math.round(resting),
    maintenance: Math.round(maintenance),
    goals: { kcal, protein, carbs, fat, fiber },
    proteinRate,
    proteinCapped: protein < requestedProtein,
  }
}

// Keep dates on their original targets. A same-day edit replaces today's
// targets without retaining another copy of the user's measurements.
type WithHistory = Goals & { goalHistory?: GoalHistory }
export function goalsForDay(prefs: WithHistory, date: string): Goals {
  return goalsSchema.parse(prefs.goalHistory?.find((g) => date < g.before) ?? prefs)
}
export function previousGoals(prefs: WithHistory, next: Goals, today: string): GoalHistory | undefined {
  const rows = prefs.goalHistory ?? []
  if (goalKeys.every((k) => prefs[k] === next[k])) return prefs.goalHistory
  const before = rows.filter((g) => g.before <= today)
  if (before.at(-1)?.before !== today) before.push({ before: today, ...goalsSchema.parse(prefs) })
  return before.slice(-2000)
}
