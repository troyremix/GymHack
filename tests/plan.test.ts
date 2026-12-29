import test from "node:test"
import assert from "node:assert/strict"
import {
  parsePlan,
  planText,
  reusePlanIds,
  samplePlan,
  dayForDate,
  progress,
  exerciseLine,
  prescription,
} from "../lib/plan"
import { makeWorkout } from "../lib/model"
import { parseWorkout } from "../lib/workout-text"

test("pasted Chinese AI plan keeps days, rep ranges, time, and coaching", () => {
  const { days, skipped } = parsePlan(samplePlan)
  assert.equal(days.length, 3)
  assert.deepEqual(skipped, [])
  assert.equal(days[0].exercises.length, 4)
  assert.equal(days[0].exercises[0].note, "组间休息 90 秒")
  assert.equal(days[2].exercises[3].reps, "45秒")
  assert.equal(dayForDate(days, "2026-12-28")?.title, "周一 · 推")
  assert.equal(dayForDate(days, "2026-12-29"), undefined)
  assert.equal(dayForDate(days, "2026-12-29", days[2].id)?.title, "周五 · 腿")
})
test("recognizes Markdown tables with repeated days and separate weights and tips", () => {
  const { days, skipped } = parsePlan(`| 日期 | 动作 | 组数 | 次数 | 重量 (kg) | 组间休息 | 备注 |
|:--- |---|---|---|---|---|---|
| 周一 | **卧推** | 4 | 6–8 | 75 | 90 | 稳住肩胛 |
| 周一 | 俯卧撑 | 3 | 15 | - | 60 | |
| 周三 | 深蹲 | 3 | 8 | 100 | 90 | |
| 周五 | 高位下拉 | 4 | 10 | 40 | 90 | |`)
  assert.deepEqual(skipped, [])
  assert.deepEqual(
    days.map((d) => d.exercises.length),
    [2, 1, 1],
  )
  const ex = days[0].exercises[0]
  assert.equal(ex.reps, "6-8次")
  assert.equal(ex.load, 75)
  assert.equal(ex.sets, 4)
  assert.match(ex.note, /休息 90 秒 稳住肩胛/)
})
test("mixed English and Chinese text, headings, numbered lists, unilateral work and unparsed lines", () => {
  const { days, skipped } = parsePlan(`## Day 1: Upper
1. Bench press — 4 sets of 8 reps @ 185 lbs
- 引体向上 3 × AMRAP
动作要点：保持稳定
### Day 2 - Legs
**箭步蹲** 3 组 每侧12次
3. 平板支撑 3 × 45秒
一些难以理解的内容
## Day 3: Rest`)
  assert.equal(days.length, 3)
  assert.equal(days[0].exercises[0].load, 83.91)
  assert.equal(days[0].exercises[0].reps, "8次")
  assert.equal(days[0].exercises[1].reps, "力竭")
  assert.match(days[0].exercises[1].note, /保持稳定/)
  assert.match(days[1].exercises[0].note, /每侧/)
  assert.equal(days[2].exercises.length, 0)
  assert.deepEqual(skipped, ["一些难以理解的内容"])
  assert.equal(prescription(exerciseLine("俯卧撑20次×3组")!), "3组 × 20次")
})
test("single-line plans, set matching and capped progress", () => {
  const { days } = parsePlan("周二：卧推 4×8，哑铃划船 3x10；侧平举 3×12")
  assert.equal(days.length, 1)
  assert.equal(days[0].exercises.length, 3)
  const entries = parseWorkout("杠铃卧推80公斤3组8次，哑铃划船20公斤4组10次")
  const p = progress(
    days[0],
    entries.items.map((w) => makeWorkout(w, "2026-12-29")),
  )
  assert.equal(p.done, 6)
  assert.equal(p.total, 10)
})
test("unknown text can't create phantom workouts", () => {
  assert.equal(parsePlan("今天感觉很好，明天休息。").days.length, 0)
  assert.equal(parsePlan("周一 卧推4×8\n周三 深蹲 5 组 × 5次").days.length, 2)
})
test("common table labels, inline day subtitles and per-hand equipment", () => {
  const t = parsePlan(
    "| 训练日 | 动作 | 组数 | 次数 |\n| Day 1 - Push |卧推|4|8|\n|Day 1 - Push|上斜推胸|3|10|",
  )
  assert.equal(t.days.length, 1)
  assert.equal(t.days[0].exercises.length, 2)
  const { days } = parsePlan(
    "周一：胸部：卧推4×8，哑铃飞鸟 3×12\n周三：腿\n深蹲 重量：80kg × 4 × 6-8，休息90s",
  )
  assert.equal(days[0].title, "周一 · 胸部")
  assert.equal(days[0].exercises[0].name, "卧推")
  assert.equal(days[1].exercises[0].name, "深蹲")
  assert.equal(days[1].exercises[0].load, 80)
  const p = parsePlan("胸背\n卧推 3x8\n肩腿\n上斜哑铃卧推 3*8~12 @20kg/手")
  assert.equal(p.days.length, 2)
  assert.equal(p.days[1].exercises[0].note, "单手重量")
  assert.equal(parsePlan("A：上肢日\n杠铃卧推4*8\nB：下肢日\n深蹲4*10").days.length, 2)
})
test("editing a plan retains set progress even for duplicate movements", () => {
  const { days } = parsePlan("## 肩袖稳定性\n侧平举 3×6\n侧平举 3×12\n## 下肢\n深蹲 5×5")
  const update = parsePlan(planText(days).replace("3组 × 12", "4组 × 10"))
  const saved = reusePlanIds(update.days, days)
  assert.deepEqual(
    saved.map((d) => d.id),
    days.map((d) => d.id),
  )
  assert.deepEqual(
    saved[0].exercises.map((e) => e.id),
    days[0].exercises.map((e) => e.id),
  )
  assert.equal(saved[0].exercises[1].sets, 4)
  assert.equal(saved[0].exercises[1].reps, "10")
})
