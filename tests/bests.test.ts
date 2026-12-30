import test from "node:test"
import assert from "node:assert/strict"
import { makeBestRevision, personalBests, matchesBest, revisionsByKey } from "../lib/bests"
import { base, defaultPrefs, entrySchema, makeWorkout, type Benchmark, type Of } from "../lib/model"
import { exerciseKey, similar } from "../lib/exercises"
import { inputEntries, interpret } from "../lib/training-input"
import { alternatives, nextUp, plannedSet, records, strength, volume } from "../lib/training"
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
test("倒蹬 keeps its typed label while older 腿举 sets, plans and manual best IDs still match", async () => {
  const parsed = interpret("倒蹬 87.5×8", now, [], now)
  assert.equal(parsed.review, "")
  assert.equal(parsed.items[0].name, "倒蹬")
  const [logged] = inputEntries(parsed)
  assert.equal(logged.name, "倒蹬")
  assert.equal(interpret("再来一组", now, [logged], now).items[0].name, "倒蹬")
  assert.equal(interpret("腿举 82×6", now, [], now).items[0].name, "腿举")
  assert.equal(exerciseKey("倒蹬"), "腿举")
  assert.ok(similar("leg press", "倒蹬"))
  assert.equal((await adjust("倒蹬", 80)).id, (await adjust("腿举", 80)).id)
  assert.ok(alternatives("倒蹬").some((a) => a.name === "哈克深蹲"))
  assert.ok(!alternatives("倒蹬").some((a) => similar(a.name, "倒蹬")))
  const day = {
    id: "leg",
    weekday: null,
    title: "练腿",
    note: "",
    exercises: [{ id: "press", name: "腿举", sets: 3, reps: "8", load: null, note: "" }],
  }
  assert.equal(nextUp(day, [logged])?.number, 2)
  assert.equal(plannedSet(day.exercises[0], 1, now, [logged]).kg, 87.5)
  const legacy = w("腿举", 82)
  const seed = reference({ name: "腿举", date: old, kg: 75 })
  for (const rows of [
    [legacy, logged],
    [logged, legacy],
  ]) {
    const groups = groupSets(rows)
    assert.deepEqual(
      groups.map((g) => [g.name, g.sets, g.max]),
      [["倒蹬", 2, 87.5]],
    )
    assert.equal(volume(rows), 82 * 5 + 87.5 * 8)
    const entries = [seed, ...rows]
    const list = personalBests(entries, now)
    assert.deepEqual(
      list.map((p) => [p.name, p.days.length, p.peak.kg]),
      [["倒蹬", 2, 87.5]],
    )
    for (const query of ["倒蹬", "腿举", "leg press"]) assert.ok(matchesBest(list[0], query))
    assert.deepEqual(weekly(entries, defaultPrefs, now).prs, ["倒蹬 · 重量新高"])
  }
})
test("the imported 倒蹬 name restores old normalized sets without changing stored rows", () => {
  const seed = reference({ name: "倒蹬", date: old, kg: 75 })
  const legacy = w("腿举", 85)
  const original = structuredClone(legacy)
  assert.equal(groupSets([legacy])[0].name, "腿举")
  assert.equal(personalBests([legacy], now)[0].name, "腿举")
  assert.equal(groupSets([legacy], seed.items)[0].name, "倒蹬")
  assert.equal(personalBests([legacy, seed], now)[0].name, "倒蹬")
  assert.deepEqual(weekly([legacy, seed], defaultPrefs, now).prs, ["倒蹬 · 重量新高"])
  assert.deepEqual(legacy, original)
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
const editTime = new Date(now + "T13:30:00").getTime()
const adjust = (name: string, kg: number, reps: number | null = null, date = prior, at = editTime) =>
  makeBestRevision({ name, kg, reps, date }, at)
const lifted = (kg: number, offset: number, date = now, reps: number | null = null, name = "卧推") => ({
  ...w(name, kg, reps, date),
  created: editTime + offset,
})

test("manual record IDs are stable across aliases and devices, valid for long names and distinct from workouts", async () => {
  const entry = await adjust("杠铃卧推", 80, 7)
  const corrected = await adjust("平板卧推", 82.5, null, old, editTime + 1)
  assert.equal(entry.id, corrected.id)
  assert.notEqual(entry.id, (await adjust("上斜卧推", 80)).id)
  assert.match((await adjust("健".repeat(80), 10)).id, /^pr:[0-9a-f]{64}$/)
  assert.equal(entry.adjustedOn, now)
  assert.equal(entrySchema.safeParse(entry).success, true)
  for (const invalid of [
    { kg: 0 },
    { kg: 2001 },
    { reps: 0 },
    { reps: 4.5 },
    { reps: 86401 },
    { name: " " },
    { date: "2026-02-07" },
    { adjustedOn: "2026-02-30" },
    { id: "benchmarks" },
    { sets: 1 },
  ]) {
    assert.equal(entrySchema.safeParse({ ...entry, ...invalid }).success, false)
  }
  assert.equal(revisionsByKey([entry], prior).size, 0)
  assert.equal(revisionsByKey([corrected, entry], now).get(exerciseKey("卧推")), corrected)
  assert.equal(personalBests([entry, corrected], now)[0].revision, corrected)
  assert.deepEqual(personalBests([entry], prior), [])
  const [manual] = personalBests([entry], now)
  assert.deepEqual(manual.peak, { date: prior, kg: 80, reps: 7, sets: null, source: "手动修正" })
  assert.deepEqual([manual.estimate, manual.days], [0, []])
  assert.deepEqual(weekly([entry], defaultPrefs, now), weekly([], defaultPrefs, now))
})

test("a lower correction replaces only the peak and lets subsequent work set a new record", async () => {
  const seed = reference({ name: "卧推", date: old, kg: 92.5 })
  const manual = await adjust("平板卧推", 80, 6, old)
  const before = lifted(90, -1, now, 5)
  const history = [seed, before, lifted(75, 1)]
  const [original] = personalBests(history, now)
  const [corrected] = personalBests([manual, ...history], now)
  assert.equal(corrected.peak.kg, 80)
  assert.equal(corrected.baseline, seed.items[0])
  assert.deepEqual(corrected.days, original.days)
  assert.equal(corrected.estimate, 105)
  const newBest = lifted(85, 2)
  const [surpassed] = personalBests([...history, newBest, manual], now)
  assert.equal(surpassed.peak.kg, 85)
  assert.equal(surpassed.peak.source, "GymHack")
  assert.equal(surpassed.revision, manual)
  assert.deepEqual(surpassed.days, original.days)
  assert.equal(personalBests([...history, newBest, manual, lifted(95, 3)], now)[0].peak.kg, 95)
  const editedAgain = await adjust("卧推", 77, null, prior, editTime + 3)
  assert.equal(personalBests([...history, newBest, editedAgain], now)[0].peak.kg, 77)
  assert.equal(personalBests([...history, manual, { ...newBest, kg: 72 }], now)[0].peak.kg, 80)
  assert.equal(personalBests([...history, newBest], now)[0].peak.kg, 92.5)
})

test("editing an older workout keeps its creation time and restoring automatic scoring uses the edited data", async () => {
  const row = lifted(90, -1000, now, 5)
  const manual = await adjust("卧推", 80)
  const input = interpret("上一组改成95公斤七次", now, [row], now, editTime + 1000)
  const [edited] = inputEntries(input, editTime + 1000)
  assert.deepEqual([edited.id, edited.created, edited.kg], [row.id, row.created, 95])
  const [corrected] = personalBests([manual, edited], now)
  assert.equal(corrected.peak.kg, 80)
  assert.equal(corrected.days[0].kg, 95)
  const [automatic] = personalBests([edited], now)
  assert.equal(automatic.peak.kg, 95)
  assert.equal(automatic.revision, undefined)
})

test("training and weekly weight badges use the same correction window as personal records", async () => {
  const manual = await adjust("卧推", 80)
  const seed = reference({ name: "卧推", date: old, kg: 90 })
  const ignored = [
    lifted(99, -1), // saved earlier today
    lifted(99, 0), // no evidence it was saved later
    lifted(105, 1, prior), // backfilled
    { ...lifted(110, 2), warmup: true },
    { ...lifted(120, 3), unit: "秒" as const },
    lifted(75, 4),
  ]
  const entries = [seed, manual, ...ignored]
  assert.equal(personalBests(entries, now)[0].peak.kg, 80)
  assert.deepEqual(records(ignored, [], seed.items[0], manual).reasons, [])
  assert.deepEqual(weekly(entries, defaultPrefs, now).prs, [])
  const win = lifted(85, 5)
  const stats = records([...ignored, win], [], seed.items[0], manual)
  assert.equal(stats.kg, 105)
  assert.deepEqual(stats.reasons, ["重量新高"])
  const report = weekly([...entries, win], defaultPrefs, now)
  assert.deepEqual(report.prs, ["卧推 · 重量新高"])
  const raw = weekly([seed, ...ignored, win], defaultPrefs, now)
  assert.deepEqual(
    [report.trainingDays, report.sets, report.volume],
    [raw.trainingDays, raw.sets, raw.volume],
  )
  const next = "2026-02-09"
  const under = lifted(84, 6, next)
  assert.deepEqual(records([under], [win], seed.items[0], manual).reasons, [])
  assert.deepEqual(weekly([...entries, win, under], defaultPrefs, next).prs, [])
  assert.deepEqual(weekly([...entries, under], defaultPrefs, next).prs, ["卧推 · 重量新高"])
})

test("manual ties, per-hand labels and lower assistance respect the original scoring rules", async () => {
  const seed = reference(
    { name: "哑铃肩推", kg: 18, date: old, perHand: true },
    { name: "辅助引体", kg: 20, date: old, assisted: true },
  )
  const press = await adjust("哑铃推肩", 17.5, 8, now)
  const same = lifted(17.5, 1, now, 8, "哑铃肩推")
  const stronger = { ...same, reps: 9 }
  const [row] = personalBests([press, seed, same], now)
  assert.equal(row.perHand, true)
  assert.equal(row.peak.source, "手动修正")
  assert.equal(personalBests([seed, press, stronger], now)[0].peak.reps, 9)
  const assist = await adjust("助力引体", 32)
  const worse = lifted(34, 1, now, 6, "辅助引体")
  const better = lifted(27, 2, now, 4, "器械辅助引体向上")
  assert.equal(personalBests([assist, seed, worse], now)[0].peak.kg, 32)
  const best = personalBests([assist, seed, worse, better], now)[0]
  assert.deepEqual([best.peak.kg, best.estimate, best.assisted], [27, 0, true])
  assert.deepEqual(records([better], [], seed.items[1], assist).reasons, ["辅助更少"])
  assert.deepEqual(weekly([assist, seed, worse, better], defaultPrefs, now).prs, ["辅助引体 · 辅助更少"])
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
