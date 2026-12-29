import { test } from "node:test"
import assert from "node:assert/strict"
import { makeHealth } from "../lib/health"
import { entrySchema, defaultPrefs, type Preferences } from "../lib/model"
import { keepIncoming, localClock, parseShortcut, sampleStamp } from "../lib/shortcut"
import { estimateTargets, goalsForDay } from "../lib/targets"
import { followWeight, newestWeight } from "../lib/weight-goals"

const today = "2026-12-27",
  time = "16:00:00"
const parse = (input: unknown) => parseShortcut(input, { today, time })
const sample = (kg: number, date = today) => makeHealth(date, "bodyMass", kg, "自动同步")
const profile = {
  age: 30,
  weight: 80,
  height: 180,
  sex: "male",
  activity: "moderate",
  goal: "maintain",
} as const
const result = estimateTargets(profile)
assert.ok(result.ok)
const prefs: Preferences = { ...defaultPrefs, ...result.goals, date: "2026-12-01", goalMode: "auto", profile }

test("pairing time zone separates the reception day from the sample timestamp", () => {
  const midnight = new Date("2026-12-26T16:01:04Z")
  assert.deepEqual(localClock("Asia/Shanghai", midnight), { today, time: "00:01:04" })
  assert.deepEqual(localClock("America/Los_Angeles", midnight), { today: "2026-12-26", time: "08:01:04" })
  assert.throws(() => localClock("Bad/Timezone"))
  assert.deepEqual(sampleStamp("20261227090130"), { date: today, time: "09:01:30" })
  for (const raw of ["2026-02-29", "20261227126130", "20261227240930", "bad", "2026-12-27T20:47:22Z"])
    assert.equal(sampleStamp(raw), undefined)
})
test("the shortcut format accepts localized units and retains each metric's real day", () => {
  const s = parse({
    bodyMass: "180.5|lb|2026-12-27 08:10:00",
    rhr: "57 次/分|count/min|2026-12-26 13:04:35",
    vo2: "45,2|mL/(kg·min)|2026-11-12 12:14:22",
    hrv: "0.072|s|2026-12-27",
    bodyFat: "22%|%|2026-12-24",
  })
  assert.equal(s?.invalid, 0)
  assert.deepEqual(
    s?.rows.map((e) => [e.metric, e.value, e.date, e.sampleTime]),
    [
      ["vo2", 45.2, "2026-11-12", "12:14:22"],
      ["rhr", 57, "2026-12-26", "13:04:35"],
      ["hrv", 72, today, undefined],
      ["bodyMass", 81.87, today, "08:10:00"],
      ["bodyFat", 22, "2026-12-24", undefined],
    ],
  )
  assert.ok(s?.rows.every((x) => entrySchema.safeParse(x).success && x.source === "自动同步"))
  assert.equal(parse({ weight: 150, weightUnit: "斤", weightDate: today })?.rows[0].value, 75)
  assert.equal(parse({ bodyMass: "７５，２公斤", bodyMassDate: today })?.rows[0].value, 75.2)
  assert.equal(parse({ vo2: "40|毫升/千克·分钟|" + today })?.rows[0].value, 40)
})
test("partial samples work, unknown inputs, undated VO2, future readings and inconsistent units fail closed", () => {
  const partial = parse({ rhr: 50, rhrDate: today, vo2: "42", bodyMass: "72 kg|lb|" + today, hrv: null })
  assert.equal(partial?.rows.length, 1)
  assert.equal(partial?.invalid, 2)
  for (const v of [
    null,
    [],
    true,
    { rhr: 42, photo: "x" },
    { bodyMass: [72] },
    { rhr: "1".repeat(161) },
    { weight: 20, bodyMass: 20 },
  ]) {
    assert.equal(parse(v), null)
  }
  for (const v of [
    "0|kg|" + today,
    "78|foo|" + today,
    "42|kg|2026-12-28",
    "80|kg|2026-12-27 16:00:01",
    "72|kg|",
    "72|kg",
    "601|kg|" + today,
  ])
    assert.equal(parse({ bodyMass: v })?.invalid, 1)
  assert.deepEqual(parse({}), { rows: [], invalid: 0 })
  assert.deepEqual(parse({ bodyMass: "", rhr: null, vo2: "" }), { rows: [], invalid: 0 })
})
test("only newer automatic samples may replace the same day's automatic reading", () => {
  const h = { ...sample(82), sampleTime: "12:00:00" }
  assert.equal(keepIncoming(h, undefined), true)
  for (const row of [
    null,
    h,
    { ...h, sampleTime: "13:00:00" },
    { ...h, sampleTime: "07:00:00", source: "手动" as const },
    makeHealth(today, "bodyMass", 82, "Apple 健康"),
  ])
    assert.equal(keepIncoming(h, row), false)
  assert.equal(keepIncoming(h, { ...h, sampleTime: "07:00:00" }), true)
  assert.equal(keepIncoming(sample(80), h), false)
})
test("an automatic goal follows the newest weight without retroactively changing prior targets", () => {
  const latest = sample(82, "2026-12-26")
  const rows = [sample(74, "2026-12-20"), latest, sample(75, "2026-12-30")]
  assert.deepEqual(newestWeight(rows, today), latest)
  const first = followWeight(prefs, rows, today)
  assert.equal(first.action, "updated")
  assert.ok(first.entry)
  assert.equal(first.entry.profile?.weight, 82)
  assert.equal(first.entry.weightDate, "2026-12-26")
  assert.equal(goalsForDay(first.entry, "2026-12-26").kcal, prefs.kcal)
  assert.equal(goalsForDay(first.entry, today).protein, 131)
  assert.ok(entrySchema.safeParse(first.entry).success)
  const second = followWeight(first.entry, [sample(81)], today)
  assert.equal(second.entry?.goalHistory?.length, 1)
  assert.deepEqual(second.entry?.doses, prefs.doses)
  assert.deepEqual(second.entry?.times, prefs.times)
})
test("manual, paused, stale, implausible, unsafe and unchanged weights preserve intake goals", () => {
  const rows = [sample(82)]
  assert.equal(followWeight(undefined, rows, today).action, "manual")
  assert.equal(followWeight({ ...prefs, goalMode: "manual" }, rows, today).action, "manual")
  assert.equal(followWeight({ ...prefs, followWeight: false }, rows, today).action, "paused")
  assert.equal(followWeight(prefs, [sample(80)], today).action, "same")
  assert.equal(followWeight(prefs, [sample(88)], today).action, "updated")
  assert.equal(followWeight(prefs, [sample(88.01)], today).action, "review")
  assert.equal(followWeight(prefs, [sample(82, "2026-11-30")], today).action, "older")
  assert.equal(
    followWeight({ ...prefs, date: "2026-01-01" }, [sample(82, "2026-10-30")], today).action,
    "older",
  )
  assert.equal(followWeight(prefs, [sample(82, "2026-12-22")], today, sample(80)).action, "older")
  assert.equal(
    followWeight({ ...prefs, profile: { ...profile, height: 205 } }, [sample(74)], today).action,
    "review",
  )
  assert.equal(followWeight(prefs, [makeHealth(today, "rhr", 56, "手动")], today).action, "none")
})

test("a 10% weight boundary works for decimals without rounding an excessive change down", () => {
  const base = { ...prefs, profile: { ...profile, weight: 65.1 } }
  assert.equal(followWeight(base, [sample(71.61)], today).action, "updated")
  assert.equal(followWeight(base, [sample(71.62)], today).action, "review")
})

test("the built-in Shortcuts ISO date option respects offsets before checking future and calendar days", () => {
  const s = parseShortcut(
    {
      weight: 72,
      weightDate: "2026-12-26T16:59:01.321Z",
      vo2: 43,
      vo2Date: "2026-12-26T23:22:18-04:00",
      rhr: 64,
      rhrDate: "2026-12-27T14:00:00+0200",
    },
    { today, time },
    "Asia/Shanghai",
  )
  assert.equal(s?.invalid, 1)
  assert.deepEqual(
    s?.rows.map((r) => [r.metric, r.date, r.sampleTime]),
    [
      ["vo2", today, "11:22:18"],
      ["bodyMass", today, "00:59:01"],
    ],
  )
  assert.equal(sampleStamp("2026-02-30T12:00:00Z", "UTC"), undefined)
  assert.equal(sampleStamp("2026-03-08T07:00:00Z", "America/New_York")?.time, "03:00:00")
})

test("the installed shortcut accepts iPhone text in Chinese, English and Unicode typography", () => {
  const parsed = parseShortcut(
    {
      bodyMass: "\u200e７６，８ ㎏｜千克｜２０２６年１２月２７日 上午９：０２：０１",
      rhr: "61\u202f次／分钟|beats/minute|12/26/26, 1:04\u202fPM",
      vo2: "43.9 mL/(kg•min)∣毫升／公斤·分钟∣2026/11/9 下午3:05:22",
    },
    { today, time },
    "Asia/Shanghai",
  )
  assert.equal(parsed?.invalid, 0)
  assert.equal(parsed?.diagnostics, undefined)
  assert.deepEqual(
    parsed?.rows.map((r) => [r.metric, r.value, r.date, r.sampleTime]),
    [
      ["vo2", 43.9, "2026-11-09", "15:05:22"],
      ["rhr", 61, "2026-12-26", "13:04:00"],
      ["bodyMass", 76.8, today, "09:02:01"],
    ],
  )
  for (const raw of [
    "2026-12-27 00:30:00",
    "2026‑12‑27 12:30 AM",
    "Dec 27, 2026 at 12:30\u202fAM",
    "27 Dec 2026, 00:30:00",
    "27 December 2026 at 12:30 am",
    "2026年12月27日凌晨12:30",
    "2026/12/26 16:30:00 +0000",
    "2026-12-26T16:30Z",
    "2026-12-27 00:30:00 GMT+08:00",
    "27/12/2026 0:30",
  ])
    assert.deepEqual(sampleStamp(raw, "Asia/Shanghai"), { date: today, time: "00:30:00" }, raw)
  assert.equal(sampleStamp("2026-12-27 中午12:45")?.time, "12:45:00")
  assert.equal(parse({ vo2: "41.5|mL·kg⁻¹·min⁻¹|" + today })?.rows[0].value, 41.5)
})

test("invalid sample diagnostics contain only coarse structure, never submitted text or numbers", () => {
  const result = parse({
    bodyMass: "74.12|PrivateUnit|2026-12-26",
    rhr: "63|次/分钟|非公开数据 2026-13-29 02:35",
    vo2: "onlyFakeValue|ml/kg/min|2026-12-27",
  })
  assert.equal(result?.invalid, 3)
  assert.deepEqual(result?.rows, [])
  assert.equal(result?.diagnostics, "vo2:number:A;rhr:date:H N-N-N N:N;bodyMass:unit:A")
  assert.doesNotMatch(result?.diagnostics?.replace("vo2:", "") ?? "", /\d|Private|非公开|Fake/)
  const next = parse({
    bodyMass: "71.5 kg|lb|" + today,
    rhr: "57|bpm|" + today,
    vo2: "43|ml/kg/min|" + today + " 4:02 PM",
  })
  assert.equal(next?.rows.length, 1)
  assert.equal(next?.diagnostics, "vo2:future;bodyMass:conflict")
  assert.equal(parse({ bodyMass: "70|kg|" })?.diagnostics, "bodyMass:missingDate")
})

test("uncertain dates, invalid periods, conflicting units and unsafe target updates stay blocked", () => {
  for (const raw of [
    "1/2/26, 12:03 PM",
    "2026/02/29",
    "2026-12-27 16:02 PM",
    "2026年12月27日下午00:43",
    "2026/12-27 9:55",
    "2026-12-27 9:60",
    "2026-12-27 10:01:60",
    "2026-12-27 4:22 PM UTC+2500",
    "today",
    "2026-12-27 12:05:39 unknown",
    "2026-12-27T",
    "2026-12-27 11:34 AM PM",
  ])
    assert.equal(sampleStamp(raw, "Asia/Shanghai"), undefined, raw)
  for (const raw of ["-71|kg|", "７２ 斤|公斤|", "72|...|", "70.1|km|", "72|lb|2027-01-01|"]) {
    assert.equal(parse({ bodyMass: raw + today })?.invalid, 1, raw)
  }
})

test("default Steps is never imported as any of the three requested samples", () => {
  const steps = "123|count|2026-12-27 07:01:28"
  const legacy = { bodyMass: steps, rhr: steps, vo2: steps }
  assert.equal(Buffer.byteLength(JSON.stringify(legacy)), 120)
  const failed = parse(legacy)
  assert.deepEqual(failed?.rows, [])
  assert.equal(failed?.diagnostics, "vo2:count;rhr:count;bodyMass:count")
  const blocked = parse({ bodyMass: "!type", rhr: "!type", vo2: "!type" })
  assert.equal(blocked?.invalid, 3)
  assert.equal(blocked?.diagnostics, "vo2:typeMismatch;rhr:typeMismatch;bodyMass:typeMismatch")
  for (const sampleType of [
    "Steps",
    "步数",
    "Heart Rate",
    "",
    "Weight + Steps",
    "HKQuantityTypeIdentifierStepCount",
  ]) {
    assert.equal(
      parse({ bodyMass: "75|kg|" + today + "|" + sampleType })?.diagnostics,
      "bodyMass:typeMismatch",
    )
  }
  assert.equal(parse({ bodyMass: "75||" + today + "|Weight" })?.diagnostics, "bodyMass:missingUnit")
  assert.equal(parse({ rhr: "60|bpm|" + today + "|Heart Rate" })?.diagnostics, "rhr:typeMismatch")
})

test("v2 verifies each iOS sample type independently and applies its original zone and unit", () => {
  const batch = parseShortcut(
    {
      bodyMass: "167.5|lb|2026-12-26 23:50:02 +0800|Body Mass",
      rhr: "65|count/min|2026-12-26 19:05:12 +0000|静息心率",
      vo2: "44.9|mL/min·kg|2026-10-22 14:40:39 +0800|VO₂ max",
    },
    { today, time },
    "Asia/Shanghai",
  )
  assert.equal(batch?.invalid, 0)
  assert.deepEqual(
    batch?.rows.map((r) => [r.metric, r.value, r.date, r.sampleTime]),
    [
      ["vo2", 44.9, "2026-10-22", "14:40:39"],
      ["rhr", 65, today, "03:05:12"],
      ["bodyMass", 75.98, "2026-12-26", "23:50:02"],
    ],
  )
  const mixed = parse({
    bodyMass: "!type",
    vo2: "42|mL/kg/min|" + today + "|心肺适能",
    rhr: "60|bpm|" + today + "|Resting Heart Rate",
  })
  assert.equal(mixed?.invalid, 1)
  assert.deepEqual(
    mixed?.rows.map((r) => r.metric),
    ["vo2", "rhr"],
  )
})
