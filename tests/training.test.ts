import test from "node:test"
import assert from "node:assert/strict"
import { exerciseLine, parsePlan, progress } from "../lib/plan"
import { makeWorkout, entrySchema } from "../lib/model"
import { guides } from "../lib/exercises"
import { interpret, speechEntries } from "../lib/training-speech"
import {
  alternatives,
  modifySession,
  sessionFor,
  sessionDay,
  progression,
  plannedSet,
  records,
  volume,
  restSeconds,
  nextUp,
} from "../lib/training"
const date = "2026-12-29",
  prior = "2026-12-28"
const w = (reps: number | null, kg = 60, created = Date.now()) => ({
  ...makeWorkout({ name: "卧推", sets: 1, reps, kg, unit: "次" }, date),
  created,
})
test("follow-up speech inherits only the latest same-day movement and flags gaps", () => {
  const first = w(8)
  for (const text of ["第二组七次", "这组七次", "这一组做了7个", "下一组7下", "再来一组7次"]) {
    const p = interpret(text, date, [first], date)
    assert.equal(p.review, "", text)
    assert.deepEqual([p.items[0].name, p.items[0].kg, p.items[0].sets, p.items[0].reps], ["卧推", 60, 1, 7])
  }
  assert.ok(interpret("第三组七次", date, [first], date).review)
  assert.ok(interpret("这组七次", date, [w(8, 60, 1)], date).review)
  assert.equal(interpret("这组七次", prior, [first], date).items.length, 0)
  assert.equal(interpret("热身卧推50公斤10次", date, [], date).items[0].warmup, true)
  assert.equal(interpret("卧推70公斤8次，休息两分钟", date, [], date).rest, 120)
})
test("spoken corrections change one existing set, ambiguity cannot overwrite it", () => {
  const row = w(8)
  for (const t of ["刚才那组是七次", "上一组改成七次", "刚才其实是7次", "不对，改成七次"]) {
    const p = interpret(t, date, [row], date)
    assert.equal(p.review, "")
    const corrected = speechEntries(p)
    assert.equal(corrected.length, 1)
    assert.deepEqual(
      [corrected[0].id, corrected[0].created, corrected[0].kg, corrected[0].reps],
      [row.id, row.created, 60, 7],
    )
  }
  const batch = { ...row, sets: 3 }
  const p = interpret("刚才那组改成65公斤七次", date, [batch], date)
  assert.ok(p.review)
  const corrected = speechEntries(p)
  assert.deepEqual(
    corrected.map((c) => [c.kg, c.sets, c.reps]),
    [
      [60, 2, 8],
      [65, 1, 7],
    ],
  )
  assert.notEqual(corrected[0].id, corrected[1].id)
  assert.equal(corrected[0].id, row.id)
  for (const t of ["上一组深蹲改成七次", "上一组改成七", "刚才那组是七到八次", "上组改为7次还是8次"]) {
    const p = interpret(t, date, [row], date)
    assert.ok(p.review, t)
    assert.equal(p.items.length, 0)
  }
})
test("a rest cue after a prescription is not reversed into 8 sets", () => {
  for (const [text, seconds] of [
    ["组间休息1分30秒", 90],
    ["休息1分半", 90],
    ["休息2分钟", 120],
    ["Rest 60s", 60],
    ["休息两分钟", 120],
    ["休息90–120秒", 90],
    ["休息1.5分钟", 90],
  ] as const) {
    const ex = exerciseLine("哑铃卧推 3×8 " + text)!
    assert.equal(ex.sets, 3)
    assert.equal(ex.reps, "8")
    assert.equal(restSeconds(ex.note), seconds, text)
  }
  assert.equal(restSeconds("每次保持10秒"), undefined)
  assert.equal(restSeconds("休息1小时"), undefined)
})
test("temporary substitutions keep the plan and its rest cue, never transfer the old load", () => {
  const day = parsePlan("周三\n卧推 60kg 3×6-8，休息90秒\n侧平举 3组12次").days[0]
  const ex = day.exercises[0]
  const s = sessionFor(date, day.id)
  const changed = modifySession(s, ex.id, "哑铃卧推")
  const effective = sessionDay(day, changed)!
  assert.equal(effective.exercises[0].load, null)
  assert.equal(effective.exercises[0].name, "哑铃卧推")
  assert.equal(restSeconds(effective.exercises[0].note), 90)
  assert.equal(day.exercises[0].load, 60)
  assert.equal(day.exercises[0].name, "卧推")
  assert.ok(entrySchema.safeParse(changed).success)
  assert.equal(sessionDay(day, modifySession(changed, ex.id, ""))?.exercises[0].name, "卧推")
  assert.equal(nextUp(sessionDay(day, modifySession(s, ex.id)), [])?.next.name, "侧平举")
  const log = { ...w(8), name: "哑铃卧推", kg: 20 }
  assert.equal(progress(effective, [log, { ...log, warmup: true }]).done, 1)
  assert.equal(progress(day, [log]).done, 0)
  assert.equal(progress(effective, [w(8), log]).done, 2)
  assert.equal(sessionFor(date, day.id, changed).swaps?.length, 1)
  assert.equal(sessionFor(prior, day.id, changed).swaps, undefined)
  assert.ok(alternatives("杠铃卧推").some((x) => x.name === "哑铃卧推" && x.equipment === "哑铃"))
  for (const guide of guides)
    for (const other of alternatives(guide.name)) assert.ok(guides.some((g) => g.name === other.name))
})
test("progression respects comparable sets, history dates, exercise variants and self-reported reserve", () => {
  const ex = exerciseLine("杠铃卧推 3×6-8")!
  const past = [8, 8, 7].map((reps, i) => ({ ...w(reps, 60, i + 1), date: prior }))
  assert.deepEqual(progression(ex, date, [{ ...past[1], warmup: true }, ...past])?.target, [8, 8, 8])
  const topped = past.map((w) => ({ ...w, reps: 8 }))
  assert.equal(progression(ex, date, topped)?.increase, false)
  assert.equal(
    progression(
      ex,
      date,
      topped.map((w) => ({ ...w, reserve: true })),
    )?.increase,
    true,
  )
  for (const change of [{ name: "哑铃卧推" }, { kg: 50 }, { reps: null }, { warmup: true }, { date }])
    assert.equal(progression(ex, date, [...past.slice(0, 2), { ...past[2], ...change }]), undefined)
  const current = records([w(8), { ...w(20, 100), warmup: true }], [w(7)])
  assert.equal(current.kg, 60)
  assert.equal(current.estimate, 76)
  assert.ok(current.reasons.includes("同重量次数新高"))
  assert.equal(volume([{ ...w(8), sets: 2 }, w(null), { ...w(10), unit: "秒" }]), 960)
})

test("plan and dashboard prefill the same work set without future or warm-up loads", () => {
  const ex = exerciseLine("卧推 3×6-8")!
  const past = [8, 8, 7].map((reps, i) => ({ ...w(reps, 60, i + 1), date: prior }))
  const rows = [
    ...past,
    { ...w(12, 30, 4), warmup: true },
    { ...w(7, 95, 5), date: "2026-12-30" },
    { ...w(10, 25, 6), name: "哑铃卧推" },
  ]
  assert.deepEqual(plannedSet(ex, 2, date, rows), {
    name: ex.name,
    kg: 60,
    reps: 8,
    sets: 1,
    unit: "次",
    planItem: ex.id,
  })
  assert.equal(plannedSet({ ...ex, load: 55 }, 0, date, rows).kg, 55)
  assert.equal(plannedSet({ ...ex, name: "杠铃划船" }, 0, date, rows).kg, null)
  assert.equal(plannedSet({ ...ex, name: "俯卧撑" }, 0, date, rows).kg, 0)
  const timer = plannedSet({ ...ex, name: "平板支撑", reps: "45秒" }, 0, date, rows)
  assert.equal(timer.unit, "秒")
  assert.equal(timer.reps, 45)
})
