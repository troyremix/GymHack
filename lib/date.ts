export const pad = (v: number) => String(v).padStart(2, "0")
export const dayKey = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
export const dateOf = (day: string) => new Date(day + "T12:00:00")
export const validDay = (day: string) => /^\d{4}-\d\d-\d\d$/.test(day) && dayKey(dateOf(day)) === day
export const shift = (day: string, days: number) => {
  const d = dateOf(day)
  d.setDate(d.getDate() + days)
  return dayKey(d)
}
export const weekday = (day: string) => (dateOf(day).getDay() + 6) % 7
export const chineseDays = "一二三四五六日"
export const weekName = (day: string) => "周" + chineseDays[weekday(day)]
export const shortDate = (day: string) => `${Number(day.slice(5, 7))}月${Number(day.slice(8))}日`
export const fullDate = (day: string) => day.slice(0, 4) + "年" + shortDate(day)
export const timeOf = (t: number) => {
  const date = new Date(t)
  return pad(date.getHours()) + ":" + pad(date.getMinutes())
}
export const pretty = (v: number, digits = 1) => Number(v.toFixed(digits)).toString()
export const round = (v: number, digits = 1) => Number(v.toFixed(digits))
export const uid = () => crypto.randomUUID()
export function rangeDays(from: string, to: string) {
  return Math.round((dateOf(to).getTime() - dateOf(from).getTime()) / 86400000)
}
