import test from "node:test"
import assert from "node:assert/strict"
import { exerciseLine, parsePlan, progress } from "../lib/plan"
import { makeWorkout, entrySchema } from "../lib/model"
import { guides } from "../lib/exercises"
import { interpret, inputEntries } from "../lib/training-input"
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
test("follow-up text inherits only the latest same-day movement and flags gaps", () => {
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
test("compact sets inherit only the current movement and retain plan safeguards", () => {
  const row = { ...w(10, 52.5), name: "高位下拉", planItem: "test-plan" }
  for (const text of ["47×10", "47x10", "47*10", "47kg×10", "47 10", "47 10次", "47 × 10，休息90秒"]) {
    const input = interpret(text, date, [row], date)
    assert.equal(input.context, row.id, text)
    assert.equal(input.review, "", text)
    assert.deepEqual(input.items, [
      { name: "高位下拉", kg: 47, sets: 1, reps: 10, unit: "次", planItem: row.planItem },
    ])
    if (text.includes("休息")) assert.equal(input.rest, 90)
    assert.ok(interpret(text, date, [{ ...row, created: 1 }], date).review, text)
    assert.ok(interpret(text, date, [{ ...row, warmup: true }], date).review, text)
    assert.deepEqual(interpret(text, date, [], date).items, [], text)
  }
  assert.equal(interpret("47×10", prior, [row], date).items.length, 0)
  for (const text of ["47×", "47 * 3 *", "上一组改成47x", "这组47×", "卧推60×3×"]) {
    assert.deepEqual(inputEntries(interpret(text, date, [row], date)), [], text)
  }
  const correction = interpret("上一组改成47×10", date, [row], date)
  assert.equal(correction.edit?.id, row.id)
  assert.equal(correction.items[0].kg, 47)
  assert.equal(correction.items[0].reps, 10)
  assert.equal(interpret("撤销高位下拉52.5×10", date, [row], date).undo?.target?.kg, 52.5)
})
test("text corrections change one existing set, ambiguity cannot overwrite it", () => {
  const row = w(8)
  for (const t of ["刚才那组是七次", "上一组改成七次", "刚才其实是7次", "不对，改成七次"]) {
    const p = interpret(t, date, [row], date)
    assert.equal(p.review, "")
    const corrected = inputEntries(p)
    assert.equal(corrected.length, 1)
    assert.deepEqual(
      [corrected[0].id, corrected[0].created, corrected[0].kg, corrected[0].reps],
      [row.id, row.created, 60, 7],
    )
  }
  const batch = { ...row, sets: 3 }
  const p = interpret("刚才那组改成65公斤七次", date, [batch], date)
  assert.ok(p.review)
  const corrected = inputEntries(p)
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
test("failed lifts, abandoned commands and undo commands never create or edit records", () => {
  const previous = w(8, 80)
  for (const text of [
    "卧推100公斤没上去",
    "卧推一百公斤上不去",
    "卧推一百公斤没上",
    "深蹲一百二十公斤起不来",
    "卧推八十公斤七个，第八个是别人帮的",
    "卧推一百公斤没能完成",
    "卧推一百公斤顶不动",
    "卧推一百公斤失败",
    "卧推80公斤8次，算了",
    "我想试试卧推100公斤",
    "撤销卧推80公斤8次",
    "撤销上一组",
    "不要撤销卧推80公斤8次",
    "卧推80公斤8个，最后一个借力",
    "我不想记卧推80公斤8次",
    "卧推80公斤8个，休息一分钟到两分钟",
    "卧推80公斤8个，歇一分钟，休息两分钟",
    "不是八个，是七个",
  ]) {
    const parsed = interpret(text, date, [previous], date)
    assert.ok(parsed.review, text)
    assert.equal(parsed.edit, undefined, text)
    assert.deepEqual(inputEntries(parsed), [], text)
  }
  const undo = (text: string) => interpret(text, date, [previous], date).undo
  assert.deepEqual(undo("撤销上一组"), {})
  assert.deepEqual(undo("撤销卧推80公斤8次")?.target, { name: "卧推", kg: 80, sets: 1, reps: 8, unit: "次" })
  for (const text of [
    "不要撤销卧推80公斤8次",
    "撤销卧推",
    "撤销昨天卧推80公斤8次",
    "撤销卧推80公斤8次深蹲80公斤8次",
    "撤销卧推80公斤8次吗？",
    "撤销卧推80公斤8次吗",
  ])
    assert.equal(undo(text), undefined, text)
})
test("rest and work phases count completed sets only and ignore trailing effort notes", () => {
  const entered = (text: string) => interpret(text, date, [], date)
  for (const tail of ["还能再做两个", "还有两次余力", "留两次余力", "还有余力", "余力2次", "RIR 2"]) {
    const parsed = entered("卧推八十公斤八个，" + tail)
    assert.equal(parsed.review, "", tail)
    assert.equal(parsed.items.length, 1)
    assert.ok(!("reserve" in parsed.items[0]))
    assert.equal(volume(inputEntries(parsed)), 640)
  }
  for (const tail of ["没有余力", "没余力了", "还有零次余力"]) {
    const parsed = entered("卧推八十公斤八个，" + tail)
    assert.equal(parsed.review, "", tail)
    assert.equal(parsed.items.length, 1)
    assert.ok(!("reserve" in parsed.items[0]))
  }
  for (const text of ["歇两分钟", "休息两分钟", "歇一下120秒"]) {
    assert.equal(entered(text).restOnly, true, text)
    assert.equal(entered(text).rest, 120)
    assert.deepEqual(inputEntries(entered(text)), [])
    const parsed = entered("卧推八十公斤八次，" + text)
    assert.equal(parsed.review, "")
    assert.equal(parsed.rest, 120)
    assert.ok(!parsed.restOnly)
    assert.equal(parsed.items.length, 1)
  }
  for (const text of [
    "卧推热身40公斤10次，工作组80公斤8次",
    "暖身卧推40公斤10次，正式组80公斤8次",
    "卧推40公斤10次热身，80公斤8次正式组",
    "卧推40公斤热身10次，正式组卧推80公斤8次",
  ]) {
    const parsed = entered(text)
    assert.equal(parsed.review, "")
    assert.deepEqual(
      parsed.items.map((x) => [x.kg, !!x.warmup]),
      [
        [40, true],
        [80, false],
      ],
    )
    const rows = inputEntries(parsed)
    assert.equal(volume(rows), 640)
    assert.equal(progress(parsePlan("周一\n卧推 3×8").days[0], rows).done, 1)
  }
  assert.equal(entered("卧推40公斤10次，热身深蹲60公斤8次").items[1].warmup, true)
  assert.ok(entered("卧推热身40公斤10次，正式组8次").review)
})
test("entered shorthand, rest and repeat counts share the last-set checks", () => {
  const previous = w(8, 80)
  for (const text of [
    "七个",
    "七次",
    "七下",
    "这组只做了七个",
    "这组七次，休息两分钟",
    "这组七次，歇一分半",
    "这组七次，还有余力",
  ]) {
    const parsed = interpret(text, date, [previous], date)
    assert.equal(parsed.review, "", text)
    assert.equal(parsed.context, previous.id)
    assert.deepEqual(
      parsed.items.map((x) => [x.name, x.kg, x.reps]),
      [["卧推", 80, 7]],
    )
    if (text.includes("休息")) assert.equal(parsed.rest, 120)
    if (text.includes("歇")) assert.equal(parsed.rest, 90)
    assert.ok(!("reserve" in parsed.items[0]))
    assert.deepEqual(interpret(text, date, [], date).items, [])
  }
  for (const text of ["再来一组", "再来1组", "再来两组", "再来2组", "再记两组", "再做两组", "七个"]) {
    const parsed = interpret(text, date, [previous], date)
    assert.equal(parsed.context, previous.id, text)
    assert.equal(parsed.review, "", text)
    assert.equal(parsed.items[0].sets, /两|2/.test(text) ? 2 : 1)
    for (const row of [
      { ...previous, warmup: true },
      { ...previous, created: 1 },
    ]) {
      assert.ok(interpret(text, date, [row], date).review, text)
    }
    assert.ok(interpret(text, prior, [{ ...previous, date: prior }], date).review, text)
  }
})
test("relative weights require one recent matching unambiguous reference", () => {
  const previous = w(8, 80)
  for (const [text, expected] of [
    ["卧推加五公斤八个", 85],
    ["这组加两点五公斤做六个", 82.5],
    ["降五公斤来八个", 75],
  ] as const) {
    const parsed = interpret(text, date, [previous], date)
    assert.equal(parsed.items[0].kg, expected, text)
    assert.equal(parsed.items[0].name, previous.name, text)
    assert.equal(parsed.context, previous.id)
    assert.match(parsed.review, /80/)
    assert.ok(parsed.review.includes(String(expected)))
  }
  for (const text of ["深蹲加五公斤八个", "卧推每边加五公斤八次", "卧推减一百公斤八次"]) {
    assert.deepEqual(interpret(text, date, [previous], date).items, [], text)
  }
  for (const row of [
    { ...previous, kg: null },
    { ...previous, created: 1 },
    { ...previous, warmup: true },
  ])
    assert.deepEqual(interpret("卧推加五公斤八次", date, [row], date).items, [])
  assert.equal(interpret("卧推加到85公斤八次", date, [previous], date).items[0].kg, 85)
})
test("edits preserve legacy flags only on the original record", () => {
  for (const sets of [1, 3]) {
    const previous = { ...w(8, 80), sets, reserve: true }
    const parsed = interpret("刚才那组改成七十五公斤七次", date, [previous], date)
    assert.ok(!("reserve" in parsed.items[0]))
    assert.equal(inputEntries(interpret("上一组改成七次，没有余力", date, [previous], date))[0].reserve, true)
    const rows = inputEntries(parsed)
    assert.equal(rows[0].id, previous.id)
    assert.equal(rows[0].reserve, true)
    if (sets > 1) assert.ok(!("reserve" in rows[1]))
    assert.equal(
      rows.reduce((n, row) => n + row.sets, 0),
      sets,
    )
    for (const text of ["再来一组", "七个", "卧推加五公斤八个，还有余力", "卧推80×8，还能再做两个"]) {
      const added = inputEntries(interpret(text, date, [previous], date))
      assert.equal(added.length, 1, text)
      assert.ok(!("reserve" in added[0]), text)
    }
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
test("progression respects comparable sets, dates and variants and ignores historical reserve", () => {
  const ex = exerciseLine("杠铃卧推 3×6-8")!
  const past = [8, 8, 7].map((reps, i) => ({ ...w(reps, 60, i + 1), date: prior }))
  assert.deepEqual(progression(ex, date, [{ ...past[1], warmup: true }, ...past])?.target, [8, 8, 8])
  const topped = past.map((w) => ({ ...w, reps: 8 }))
  const goal = progression(ex, date, topped)
  assert.deepEqual(goal?.target, [8, 8, 8])
  assert.equal(goal?.goal, "保持动作质量，先稳住次数")
  for (const reserve of [true, false])
    assert.deepEqual(
      progression(
        ex,
        date,
        topped.map((w) => ({ ...w, reserve })),
      ),
      goal,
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
