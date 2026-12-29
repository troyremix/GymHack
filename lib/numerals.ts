const digits: Record<string, number> = {
  零: 0,
  〇: 0,
  一: 1,
  幺: 1,
  二: 2,
  两: 2,
  兩: 2,
  三: 3,
  四: 4,
  五: 5,
  六: 6,
  七: 7,
  八: 8,
  九: 9,
}
const ranks: Record<string, number> = { 十: 10, 百: 100, 千: 1000, 万: 10000 }
function integer(text: string): number {
  if (!/[十百千万]/.test(text)) return Number([...text].map((d) => digits[d] ?? d).join(""))
  let n = 0,
    last = 0,
    rank = 1
  for (const ch of text) {
    if (ch in digits || /\d/.test(ch)) last = last * 10 + (digits[ch] ?? Number(ch))
    else if (ch in ranks) {
      rank = ranks[ch]
      if (rank === 10000) n = (n + last) * rank
      else n += (last || 1) * rank
      last = 0
    }
  }
  // 一百二 in spoken Mandarin means 120. 一百零二 is 102.
  if (rank >= 100 && /[百千万][一二三四五六七八九两]$/.test(text)) last *= rank / 10
  return n + last
}
export function numbers(input: string) {
  return input
    .normalize("NFKC")
    .replace(/千克/g, "公斤")
    .replace(
      /([0-9〇零一幺二两兩三四五六七八九十百千万]+)[点點]([0-9〇零一幺二两兩三四五六七八九]+)/g,
      (_, a: string, b: string) => integer(a) + "." + [...b].map((d) => digits[d] ?? d).join(""),
    )
    .replace(/[零〇一幺二两兩三四五六七八九十百千万]+/g, (n) => String(integer(n)))
    .replace(
      /(\d+(?:\.\d+)?)个?半(?=公斤|千克|斤|磅|小时|分钟|个|碗|份|杯|勺|根|片|块|盒)/g,
      (_, d: string) => String(Number(d) + 0.5),
    )
    .replace(/半(?=公斤|千克|斤|磅|小时|分钟|个|碗|份|杯|勺|根|片|块|盒)/g, "0.5")
}
export function kilograms(value: number, unit: string) {
  return Number((value * (/lb|磅|pound/i.test(unit) ? 0.45359237 : unit === "斤" ? 0.5 : 1)).toFixed(2))
}
