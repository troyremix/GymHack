import { dayKey, timeOf } from "./date"
import { supplementKeys, supplementNames, type Preferences, type Reminder } from "./model"

export const reminderKeys: Reminder[] = ["protein", ...supplementKeys]
export function dueToday(prefs: Preferences, done: Reminder[], now = Date.now()) {
  return reminderKeys.filter((k) => !done.includes(k) && prefs.times[k] <= timeOf(now))
}
export function calendar(prefs: Preferences, day = dayKey(), now = new Date()) {
  const stamp = now
    .toISOString()
    .replace(/[-:]/g, "")
    .replace(/\.\d{3}/, "")
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//GymHack//Daily reminders//ZH",
    "CALSCALE:GREGORIAN",
    "X-WR-CALNAME:GymHack 每日提醒",
  ]
  for (const k of reminderKeys) {
    const title = "GymHack · 检查" + supplementNames[k] + "记录"
    // Floating local times keep a 9 am reminder at 9 am when travelling.
    lines.push(
      "BEGIN:VEVENT",
      "UID:gymhack-" + k + "@gymhack.local",
      "DTSTAMP:" + stamp,
      "DTSTART:" + day.replaceAll("-", "") + "T" + prefs.times[k].replace(":", "") + "00",
      "DURATION:PT5M",
      "RRULE:FREQ=DAILY",
      "SUMMARY:" + title,
      "TRANSP:TRANSPARENT",
      "BEGIN:VALARM",
      "ACTION:DISPLAY",
      "TRIGGER:PT0S",
      "DESCRIPTION:" + title,
      "END:VALARM",
      "END:VEVENT",
    )
  }
  return [...lines, "END:VCALENDAR", ""].join("\r\n")
}
