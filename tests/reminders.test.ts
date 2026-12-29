import test from "node:test"
import assert from "node:assert/strict"
import { defaultPrefs } from "../lib/model"
import { calendar, dueToday } from "../lib/reminders"
test("daily checks are time-based and respect completed items", () => {
  assert.deepEqual(dueToday(defaultPrefs, ["creatine"], +new Date("2026-06-01T10:00:00")), ["vitamin"])
  assert.deepEqual(dueToday(defaultPrefs, ["protein"], +new Date("2026-06-01T20:00:00")), [
    "creatine",
    "fish",
    "vitamin",
  ])
})
test("calendar exports four recurring local reminders and no personal data", () => {
  const ics = calendar(defaultPrefs, "2026-06-01")
  assert.equal(ics.match(/RRULE:FREQ=DAILY/g)?.length, 4)
  assert.equal(ics.match(/TRIGGER:PT0S/g)?.length, 4)
  assert.match(ics, /DTSTART:20260601T090000\r\n/)
  assert.doesNotMatch(ics, /https:|2200|@github/i)
})
