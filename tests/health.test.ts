import test from "node:test"
import assert from "node:assert/strict"
import { zipSync, strToU8 } from "fflate"
import {
  parseHealthFile,
  parseHealthText,
  shortcutRows,
  xmlReader,
  healthNotes,
  makeHealth,
} from "../lib/health"
import { shift } from "../lib/date"

const sample = `<?xml version="1.0" encoding="UTF-8"?>
<HealthData locale="zh_CN">
 <Record type="HKQuantityTypeIdentifierVO2Max" sourceName="手表" unit="mL/min·kg" startDate="2026-12-15 13:47:58 +0800" value="42.63"/>
 <Record type="HKQuantityTypeIdentifierRestingHeartRate" unit="count/min" startDate="2026-12-15 18:40:00 +0800" value="55"/>
 <Record unit='count/min' type='HKQuantityTypeIdentifierRestingHeartRate' startDate='2026-12-15 15:00:00 +0800' value='60'/>
 <Record type="HKQuantityTypeIdentifierHeartRateVariabilitySDNN" unit="ms" startDate="2026-12-15 16:00:00 +0800" value="55.22"/>
 <Record type="HKQuantityTypeIdentifierBodyMass" unit="lb" startDate="2026-12-16 05:00:00 -0800" value="165"/>
 <Record type="HKQuantityTypeIdentifierBodyFatPercentage" unit="%" startDate="2026-12-16 05:00:00 -0800" value="0.153"/>
 <Record type="HKQuantityTypeIdentifierBodyMass" unit="kg" startDate="2026-12-40 06:00:00 -0800" value="55"/>
 <Record type="HKQuantityTypeIdentifierHeight" unit="cm" startDate="2026-12-16 05:00:00 -0800" value="187"/>
</HealthData>`
test("incremental Apple Health parsing tolerates split tags and Chinese UTF-8 boundaries", () => {
  for (const step of [1, 9, 19, 70, 417, 5000]) {
    const bytes = strToU8(sample)
    const reader = xmlReader()
    for (let i = 0; i < bytes.length; i += step)
      reader.push(bytes.slice(i, i + step), i + step >= bytes.length)
    const { rows, invalid } = reader.result()
    assert.equal(rows.length, 5)
    assert.equal(invalid, 1)
    assert.deepEqual(Object.fromEntries(rows.map((h) => [h.metric, h.value])), {
      rhr: 55,
      vo2: 42.63,
      hrv: 55.22,
      bodyMass: 74.84,
      bodyFat: 15.3,
    })
  }
})
test("original Health ZIP, Chinese filename, XML and CSV inputs", async () => {
  for (const file of [
    new File(
      [
        new Uint8Array(
          zipSync({
            "apple_health_export/export_cda.xml": strToU8("<xml/>"),
            "apple_health_export/导出.xml": strToU8(sample),
          }),
        ),
      ],
      "导出.zip",
    ),
    new File([sample], "export.xml"),
  ]) {
    let progress = 0
    const rows = await parseHealthFile(file, (p) => (progress = p))
    assert.equal(progress, 100)
    assert.equal(rows.rows.length, 5)
  }
  const csv = new File(
    ["日期,静息心率,VO₂ max,HRV,体重,体脂率\n2026-12-03,58,44.3,60.2,65,16.8\n2026/12/04,57,45.6,,,10%"],
    "test.csv",
  )
  const parsed = await parseHealthFile(csv, () => {})
  assert.equal(parsed.rows.length, 8)
  assert.equal(parsed.rows[0].date, "2026-12-04")
})
test("large archives only keep the latest measured value per day", async () => {
  const skip = Array.from(
    { length: 65000 },
    (_, i) =>
      `<Record type="HKQuantityTypeIdentifierStepCount" startDate="2026-12-15 14:00:00 +0800" value="${i}"/>\n`,
  ).join("")
  const blob = new Uint8Array(
    zipSync({
      "apple_health_export/export.xml": strToU8(sample.replace("</HealthData>", skip + "</HealthData>")),
    }),
  )
  const original = new File([blob], "export.zip")
  const results = await parseHealthFile(original, () => {})
  assert.equal(results.rows.length, 5)
  const ac = new AbortController()
  ac.abort()
  await assert.rejects(
    parseHealthFile(original, () => {}, ac.signal),
    /已停止/,
  )
})
test("shortcut fragments, copy and paste, JSON, dates and invalid measurements", () => {
  const q = shortcutRows(
    "#health-import?vo2=44.2&vo2Date=2026-12-26&rhr=60&rhrDate=2026-12-27&hrv=notAvailable",
  )
  assert.equal(q.invalid, 1)
  assert.deepEqual(
    q.rows.map((r) => [r.metric, r.value, r.date]),
    [
      ["rhr", 60, "2026-12-27"],
      ["vo2", 44.2, "2026-12-26"],
    ],
  )
  const p = parseHealthText("2026年12月27日 静息心率 57 次/分，VO₂ max 42.5\n体重：70 kg，HRV 51 ms")
  assert.equal(p.rows.length, 4)
  assert.equal(p.rows[1].date, "2026-12-27")
  const json = parseHealthText('{"date":"2026-12-21","vo2":42.3,"rhr":-25}')
  assert.equal(json.invalid, 1)
  assert.equal(json.rows[0].value, 42.3)
})
test("personal trends compare two sufficiently sampled weeks and flag stale data", () => {
  const now = "2026-12-29"
  const data = Array.from({ length: 14 }, (_, i) =>
    makeHealth(shift(now, -i), "rhr", i < 7 ? 66 : 60, "手动"),
  )
  assert.ok(healthNotes(data, "rhr", now).concern)
  assert.ok(!healthNotes(data.slice(0, 2), "rhr", now).concern)
  assert.ok(!healthNotes(data, "rhr", shift(now, 16)).concern)
})
