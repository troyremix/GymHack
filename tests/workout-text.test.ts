import test from "node:test"
import assert from "node:assert/strict"
import { parseWorkout, groupSets, workoutsFromText } from "../lib/workout-text"
import { numbers } from "../lib/numerals"
import { makeWorkout } from "../lib/model"
import { rangeDays, shift, validDay, weekday } from "../lib/date"

const date = "2026-12-29"
const parse = (s: string) => parseWorkout(s, date, undefined, date)
const cases: [string, string, number | null, number, number | null, string?][] = [
  ["高位下拉 52.5×10", "高位下拉", 52.5, 1, 10],
  ["高位下拉：52.5×10", "高位下拉", 52.5, 1, 10],
  ["高位下拉 52.5kg×10", "高位下拉", 52.5, 1, 10],
  ["高位下拉52.5kg×10", "高位下拉", 52.5, 1, 10],
  ["高位下拉 52.5 10", "高位下拉", 52.5, 1, 10],
  ["高位下拉 52.5×3×10", "高位下拉", 52.5, 3, 10],
  ["高位下拉 52.5kg 3组10次", "高位下拉", 52.5, 3, 10],
  ["高位下拉 52.5kg×3×10", "高位下拉", 52.5, 3, 10],
  ["高位下拉 52.5kg 10组", "高位下拉", 52.5, 10, null],
  ["高位下拉 52.5×10组", "高位下拉", 52.5, 10, null],
  ["高位下拉 52.5kg 10组8次", "高位下拉", 52.5, 10, 8],
  ["高位下拉 52.5×3组×10次", "高位下拉", 52.5, 3, 10],
  ["卧推 60 3 8", "卧推", 60, 3, 8],
  ["卧推 60 3x8", "卧推", 60, 3, 8],
  ["卧推 60kg 3 8", "卧推", 60, 3, 8],
  ["卧推 60*3*8", "卧推", 60, 3, 8],
  ["卧推 60X8", "卧推", 60, 1, 8],
  ["哑铃卧推 15×10", "哑铃卧推", 15, 1, 10],
  ["哑铃卧推 15 * 10", "哑铃卧推", 15, 1, 10],
  ["侧平举 5x12", "侧平举", 5, 1, 12],
  ["俯卧撑 3×10", "俯卧撑", 0, 3, 10],
  ["俯卧撑 3 10", "俯卧撑", 0, 3, 10],
  ["引体向上 3*8", "引体向上", 0, 3, 8],
  ["负重引体向上 10kg×8", "引体向上", 10, 1, 8],
  ["负重引体向上 15×8", "引体向上", 15, 1, 8],
  ["自重深蹲 3×10", "深蹲", 0, 3, 10],
  ["平板支撑 3×45秒", "平板支撑", 0, 3, 45, "秒"],
  ["帮我记一下，刚才卧推八十二点五公斤，三组，每组八个", "卧推", 82.5, 3, 8],
  ["卧推，80 千克八次，一共做了三组", "卧推", 80, 3, 8],
  ["三组卧推，每组8个，重量80公斤", "卧推", 80, 3, 8],
  ["平板杠铃卧推 60公斤 5 组，休息60秒", "卧推", 60, 5, null],
  ["哑铃卧推30kg 3x10", "哑铃卧推", 30, 3, 10],
  ["硬拉一百二十公斤五乘五", "硬拉", 120, 5, 5],
  ["深蹲一百零二点五千克五组，每组做五个", "深蹲", 102.5, 5, 5],
  ["深蹲100公斤8个一组做三组", "深蹲", 100, 3, 8],
  ["深蹲二百斤五个五组", "深蹲", 100, 5, 5],
  ["bench press 185 lbs 4 sets of 6 reps", "卧推", 83.91, 4, 6],
  ["卧推150磅 8次", "卧推", 68.04, 1, 8],
  ["卧推 80kg", "卧推", 80, 1, null],
  ["杠铃卧推80公斤3组每组8", "卧推", 80, 3, 8],
  ["引体向上4组10个", "引体向上", 0, 4, 10],
  ["负重引体向上20公斤5个", "引体向上", 20, 1, 5],
  ["俯卧撑4组×15", "俯卧撑", 0, 4, 15],
  ["平板支撑三组每组60秒", "平板支撑", 0, 3, 60, "秒"],
  ["平板支撑一分钟三组", "平板支撑", 0, 3, 1, "分钟"],
  ["昨天做了侧平举，7.5公斤，12次，3组", "侧平举", 7.5, 3, 12],
  ["深蹲100×3×5", "深蹲", 100, 3, 5],
  ["高位下拉五十五公斤四组十次", "高位下拉", 55, 4, 10],
  ["今天三头下压30公斤4组12次", "绳索下压", 30, 4, 12],
  ["自重深蹲 3组15下", "深蹲", 0, 3, 15],
  ["卧推80公斤做了8个一组，一共3组", "卧推", 80, 3, 8],
]
for (const [s, name, kg, sets, reps, unit = "次"] of cases)
  test("文字快记 · " + s, () => {
    const p = parse(s)
    assert.equal(p.review, "")
    assert.deepEqual(p.items, [{ name, kg, sets, reps, unit }])
  })
test("compact warm-ups and multiple loads preserve the entered order", () => {
  const warmup = parse("热身 高位下拉 32.5×10")
  assert.equal(warmup.review, "")
  assert.deepEqual(warmup.items, [
    { name: "高位下拉", kg: 32.5, sets: 1, reps: 10, unit: "次", warmup: true },
  ])
  const multiple = parse("高位下拉 52.5×10，47×8")
  assert.equal(multiple.review, "")
  assert.deepEqual(
    multiple.items.map((x) => [x.kg, x.sets, x.reps]),
    [
      [52.5, 1, 10],
      [47, 1, 8],
    ],
  )
})
test("unfinished multiplications never produce records", () => {
  for (const text of [
    "深蹲60×",
    "卧推60×3×",
    "卧推60kg * ",
    "高位下拉 52.5 x",
    "卧推 65x3X",
    "卧推 65×，休息90秒",
    "卧推60**8",
    "俯卧撑3组×",
  ]) {
    const parsed = parse(text)
    assert.ok(parsed.review, text)
    assert.deepEqual(parsed.items, [], text)
  }
})
test("ambiguous entries require review", () => {
  for (const s of [
    "",
    "取消卧推80公斤",
    "明天卧推80公斤",
    "80公斤三组八次",
    "卧推60 8 3",
    "卧推",
    "卧推5组",
    "卧推3组×8",
    "上斜哑铃卧推每边20公斤一组12个",
    "卧推70到80公斤",
    "深蹲1200公斤",
    "不认识的训练50公斤三组",
  ])
    assert.ok(parse(s).review, s)
  assert.deepEqual(parse("卧推3组×8").items[0], { name: "卧推", kg: null, sets: 3, reps: 8, unit: "次" })
})
test("multiple loads, repeated sets, relative days and maximum", () => {
  const p = parse("昨天硬拉一百公斤5次，120公斤3次，然后卧推80公斤三组八次")
  assert.equal(p.date, "2026-12-28")
  assert.equal(p.review, "")
  assert.deepEqual(
    p.items.map((i) => [i.name, i.kg, i.sets, i.reps]),
    [
      ["硬拉", 100, 1, 5],
      ["硬拉", 120, 1, 3],
      ["卧推", 80, 3, 8],
    ],
  )
  const g = groupSets(p.items.map((i) => makeWorkout(i, p.date)))
  assert.equal(g[0].max, 120)
  assert.equal(g[0].sets, 2)
  assert.deepEqual(
    parse("卧推80公斤第一组8次，第二组6次").items.map((i) => [i.kg, i.reps]),
    [
      [80, 8],
      [80, 6],
    ],
  )
  const again = parseWorkout("再来一组", date, p.items[2])
  assert.equal(again.items[0].sets, 1)
  assert.equal(again.items[0].reps, 8)
})
test("Chinese numbers and local calendar arithmetic", () => {
  assert.equal(numbers("八十五点零五千克，一百二，一百零二，两组"), "85.05公斤,120,102,2组")
  assert.equal(weekday("2026-12-29"), 1)
  assert.equal(shift("2024-03-01", -1), "2024-02-29")
  assert.equal(validDay("2026-04-31"), false)
  assert.equal(rangeDays("2024-12-31", "2025-01-01"), 1)
})
test("alternate word order for assistance and compound durations have equivalent meanings", () => {
  assert.deepEqual(parse("引体向上辅助20公斤8次"), parse("辅助引体20公斤8次"))
  for (const text of ["平板支撑一分半", "平板支撑1分30秒", "平板支撑1.5分钟"])
    assert.deepEqual(parse(text), parse("平板支撑90秒"), text)
})
test("unsafe entries cannot be saved by the basic workout parser", () => {
  for (const text of ["卧推100公斤没上去", "撤销卧推80公斤8次", "卧推八十公斤失败", "卧推加五公斤八个"]) {
    assert.ok(parse(text).review, text)
    assert.deepEqual(parse(text).items, [], text)
  }
})
test("distinguishes failed attempts, corrections and side-specific weights from lifted loads", () => {
  for (const text of [
    "没练卧推八十公斤",
    "卧推没完成80公斤，70公斤做了3组",
    "卧推100公斤失败",
    "卧推五组八次单手20公斤",
    "硬拉目标120公斤",
    "深蹲不是70公斤是80公斤",
    "卧推四组每组八个，第一组60公斤，第二组70公斤，第三组和第四组80公斤",
  ])
    assert.ok(parse(text).review, text)
})
test("the last entered exercise stays last when offline entries share timestamps", () => {
  const parsed = parse("卧推六十公斤八次，70公斤6次，最后八十公斤4次")
  const rows = workoutsFromText(parsed).sort((a, b) => b.created - a.created)
  const next = parseWorkout("再来两组", date, rows[0], date)
  assert.equal(next.review, "")
  assert.deepEqual(
    next.items.map((i) => [i.kg, i.sets, i.reps]),
    [[80, 2, 4]],
  )
  assert.ok(parseWorkout("昨天再来一组", date, rows[0], date).review)
})
test("an entered total and a lighter final set need not create an extra set", () => {
  const weights = parse("做了3组卧推，重量分别是60公斤、70公斤和80公斤")
  assert.equal(weights.review, "")
  assert.deepEqual(
    weights.items.map((i) => [i.kg, i.sets]),
    [
      [60, 1],
      [70, 1],
      [80, 1],
    ],
  )
  const last = parse("硬拉一百公斤，三组，每组五次，最后一组只做了三次")
  assert.deepEqual(
    last.items.map((i) => [i.kg, i.sets, i.reps]),
    [
      [100, 2, 5],
      [100, 1, 3],
    ],
  )
  assert.deepEqual(parse("俯卧撑一组做十五个，共三组").items[0], {
    name: "俯卧撑",
    kg: 0,
    sets: 3,
    reps: 15,
    unit: "次",
  })
})
