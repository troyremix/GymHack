import test from "node:test"
import assert from "node:assert/strict"
import { personalBests, matchesBest } from "../lib/bests"
import { base, defaultPrefs, entrySchema, makeWorkout, type Benchmark, type Of } from "../lib/model"
import { exerciseKey, similar } from "../lib/exercises"
import { interpret } from "../lib/training-input"
import { records, strength, volume } from "../lib/training"
import { groupSets } from "../lib/workout-text"
import { weekly } from "../lib/weekly"
const now = "2026-02-06",
  prior = "2026-02-05",
  old = "2025-10-03"
const w = (name: string, kg: number | null, reps: number | null = 5, date = now) =>
  makeWorkout({ name, kg, reps, sets: 1, unit: "次" }, date)
const reference = (...items: Benchmark[]): Of<"benchmarks"> => ({
  ...base(items[0].date, "benchmarks"),
  kind: "benchmarks",
  source: "Dot",
  items,
})
test("a historical weight has a date but creates no implied workout or weekly totals", () => {
  const seed = reference({ name: "腿举", kg: 142.5, date: prior })
  assert.ok(entrySchema.safeParse(seed).success)
  assert.equal(entrySchema.safeParse({ ...seed, id: "other" }).success, false)
  for (const item of [{ kg: 0 }, { date: "2025-02-30" }, { kg: -1 }, { reps: 8 }, { sets: 2 }]) {
    assert.equal(entrySchema.safeParse({ ...seed, items: [{ ...seed.items[0], ...item }] }).success, false)
  }
  const [row] = personalBests([seed], now)
  assert.deepEqual(row.peak, { kg: 142.5, date: prior, reps: null, sets: null, source: "Dot" })
  assert.equal(row.days.length, 1)
  assert.equal(row.estimate, 0)
  const report = weekly([seed], defaultPrefs, now)
  assert.deepEqual(
    [report.trainingDays, report.sets, report.volume, report.done, report.prs],
    [0, 0, 0, 0, []],
  )
})
test("record uses actual work, one point per day, retains first tied performance and independent 1RM", () => {
  const dated = [
    w("卧推", 84, 2, old),
    w("卧推", 87.5, 3, prior),
    w("杠铃卧推", 87.5, 4, prior),
    w("卧推", 87.5, 4),
    w("平板卧推", 80, 10),
  ]
  const invalid = [
    { ...w("卧推", 135), warmup: true },
    { ...w("卧推", 140), unit: "秒" as const },
    w("卧推", 180, 5, "2027-01-01"),
    w("俯卧撑", 0),
    w("平板支撑", null),
  ]
  const result = personalBests([...invalid, ...dated], now)
  assert.equal(result.length, 1)
  const [row] = result
  assert.deepEqual([row.peak.kg, row.peak.reps, row.peak.date, row.estimate], [87.5, 4, prior, 106.7])
  assert.deepEqual(
    row.days.map((d) => d.kg),
    [84, 87.5, 87.5],
  )
  assert.deepEqual(personalBests(dated.reverse(), now), result)
  assert.equal(groupSets([...invalid.slice(0, 2), ...dated])[0].max, 87.5)
  assert.equal(personalBests([w("卧推", 82, null)], now)[0].estimate, 0)
  assert.equal(personalBests([w("卧推", 82, 12)], now)[0].estimate, 0)
  assert.equal(personalBests([w("卧推", 82, 1)], now)[0].estimate, 82)
})
test("best is recomputed after a correction or removal, with prior import as the comparison", () => {
  const seed = reference({ name: "平板卧推", date: old, kg: 82.5 })
  const baseline = seed.items[0]
  const before = w("卧推", 52.5, null, old),
    under = w("卧推", 62.5),
    newer = w("卧推", 85, null)
  assert.deepEqual(records([under], [before], baseline).reasons, [])
  assert.deepEqual(records([newer], [before], baseline).reasons, ["重量新高"])
  assert.equal(personalBests([under, seed, newer], now)[0].peak.kg, 85)
  assert.equal(personalBests([under, seed, { ...newer, kg: 80 }], now)[0].peak.kg, 82.5)
  assert.equal(personalBests([under, seed], now)[0].peak.source, "Dot")
  assert.equal(weekly([under, seed, before], defaultPrefs, now).prs.length, 0)
  assert.deepEqual(weekly([seed, newer], defaultPrefs, now).prs, ["卧推 · 重量新高"])
})
test("assisted pull ups score by lower assistance and never add tonnage or 1RM", () => {
  const seed = reference({ name: "辅助引体", kg: 36, date: old, assisted: true })
  const rows = [w("辅助引体", 38), w("器械辅助引体向上", 27), w("助力引体", 30)]
  const past = w("辅助引体", 39, 5, old)
  assert.equal(groupSets(rows)[0].max, 27)
  assert.deepEqual(strength(rows), { kg: 27, reps: 5, volume: 0, estimate: 0 })
  assert.equal(volume(rows), 0)
  assert.deepEqual(records([rows[0]], [past], seed.items[0]).reasons, [])
  assert.deepEqual(records(rows, [past], seed.items[0]).reasons, ["辅助更少"])
  const list = personalBests([seed, ...rows, w("负重引体向上", 8), w("引体向上", 0)], now)
  assert.equal(list.length, 2)
  const best = list.find((b) => b.assisted)!
  assert.deepEqual([best.peak.kg, best.estimate, best.days.length], [27, 0, 2])
  assert.equal(personalBests([seed, rows[0]], now)[0].peak.kg, 36)
})
test("matching preserves grip, equipment, per-hand labels, and searches common aliases", () => {
  const names = [
    "高位下拉",
    "宽距高位下拉",
    "窄距高位下拉",
    "器械推肩",
    "推举",
    "哑铃推肩",
    "卧推",
    "史密斯卧推",
    "上斜卧推",
    "史密斯上斜卧推",
    "坐姿腿弯举",
    "俯卧腿弯举",
    "腿弯举",
    "哑铃飞鸟",
    "飞鸟",
  ]
  const seed = reference({ name: "哑铃肩推", kg: 17.5, date: old, perHand: true })
  const list = personalBests([seed, ...names.map((name) => w(name, 19))], now)
  assert.equal(list.length, names.length)
  const hand = list.find((r) => r.perHand)!
  assert.equal(hand.name, "哑铃肩推")
  assert.equal(hand.peak.kg, 19)
  assert.ok(matchesBest(hand, "哑铃推肩"))
  assert.ok(matchesBest(hand, "DUMBBELL SHOULDER"))
  assert.ok(!matchesBest(hand, "杠铃"))
  assert.ok(similar("窄握下拉", "窄距高位下拉"))
  assert.ok(!similar("窄握下拉", "宽握下拉"))
  assert.ok(!similar("自定义S", "自定义"))
  assert.equal(exerciseKey(" 试验 Ａ "), "试验a")
})
test("text input recognizes private movement names literally before shorter built-in matches", () => {
  const custom = ["测试架划船", "单边(左)+弯举", "练习二号深蹲"]
  for (const name of [...custom, "辅助引体向上", "窄距高位下拉", "宽距高位下拉", "史密斯上斜卧推"]) {
    const p = interpret(name + "二十五公斤六次", now, [], now, Date.now(), custom)
    assert.equal(p.review, "")
    assert.equal(p.items.length, 1)
    assert.equal(exerciseKey(p.items[0].name), exerciseKey(name))
    assert.equal(p.items[0].kg, 25)
    assert.equal(p.items[0].reps, 6)
  }
})
