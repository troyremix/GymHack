import test from "node:test"
import assert from "node:assert/strict"
import { parseWorkout, groupSets } from "../lib/voice"
import { numbers } from "../lib/numerals"
import { makeWorkout } from "../lib/model"
import { rangeDays, shift, validDay, weekday } from "../lib/date"

const date="2026-12-29"
const parse=(s:string)=>parseWorkout(s,date,undefined,date)
const cases:[string,string,number|null,number,number|null,string?][]=[
  ["帮我记一下，刚才卧推八十二点五公斤，三组，每组八个","卧推",82.5,3,8],
  ["卧推，80 千克八次，一共做了三组","卧推",80,3,8],
  ["三组卧推，每组8个，重量80公斤","卧推",80,3,8],
  ["平板杠铃卧推 60公斤 5 组，休息60秒","卧推",60,5,null],
  ["哑铃卧推30kg 3x10","哑铃卧推",30,3,10],
  ["硬拉一百二十公斤五乘五","硬拉",120,5,5],
  ["深蹲一百零二点五千克五组，每组做五个","深蹲",102.5,5,5],
  ["深蹲100公斤8个一组做三组","深蹲",100,3,8],
  ["深蹲二百斤五个五组","深蹲",100,5,5],
  ["bench press 185 lbs 4 sets of 6 reps","卧推",83.91,4,6],
  ["卧推150磅 8次","卧推",68.04,1,8],
  ["卧推 80kg","卧推",80,1,null],
  ["杠铃卧推80公斤3组每组8","卧推",80,3,8],
  ["引体向上4组10个","引体向上",0,4,10],
  ["负重引体向上20公斤5个","引体向上",20,1,5],
  ["俯卧撑4组×15","俯卧撑",0,4,15],
  ["平板支撑三组每组60秒","平板支撑",0,3,60,"秒"],
  ["平板支撑一分钟三组","平板支撑",0,3,1,"分钟"],
  ["昨天做了侧平举，7.5公斤，12次，3组","侧平举",7.5,3,12],
  ["深蹲100×3×5","深蹲",100,3,5],
  ["高位下拉五十五公斤四组十次","高位下拉",55,4,10],
  ["今天三头下压30公斤4组12次","绳索下压",30,4,12],
  ["自重深蹲 3组15下","深蹲",0,3,15],
  ["卧推80公斤做了8个一组，一共3组","卧推",80,3,8],
]
for(const [s,name,kg,sets,reps,unit="次"] of cases)test("自动记录 · "+s,()=>{
  const p=parse(s)
  assert.equal(p.review,"")
  assert.deepEqual(p.items,[{name,kg,sets,reps,unit}])
})
test("Safety: ambiguous inputs stay editable and never auto-save",()=>{
  for (const s of ["","取消卧推80公斤","明天卧推80公斤","80公斤三组八次","卧推60 8 3","卧推","卧推5组","卧推3组×8","上斜哑铃卧推每边20公斤一组12个","卧推70到80公斤","深蹲1200公斤","不认识的训练50公斤三组"]) assert.ok(parse(s).review,s)
  assert.deepEqual(parse("卧推3组×8").items[0],{name:"卧推",kg:null,sets:3,reps:8,unit:"次"})
})
test("multiple loads, repeated sets, relative days and maximum",()=>{
  const p=parse("昨天硬拉一百公斤5次，120公斤3次，然后卧推80公斤三组八次")
  assert.equal(p.date,"2026-12-28")
  assert.equal(p.review,"")
  assert.deepEqual(p.items.map(i=>[i.name,i.kg,i.sets,i.reps]),[["硬拉",100,1,5],["硬拉",120,1,3],["卧推",80,3,8]])
  const g=groupSets(p.items.map(i=>makeWorkout(i,p.date)))
  assert.equal(g[0].max,120)
  assert.equal(g[0].sets,2)
  assert.deepEqual(parse("卧推80公斤第一组8次，第二组6次").items.map(i=>[i.kg,i.reps]),[[80,8],[80,6]])
  const again=parseWorkout("再来一组",date,p.items[2])
  assert.equal(again.items[0].sets,1)
  assert.equal(again.items[0].reps,8)
})
test("Chinese numbers and local calendar arithmetic",()=>{
  assert.equal(numbers("八十五点零五千克，一百二，一百零二，两组"),"85.05公斤,120,102,2组")
  assert.equal(weekday("2026-12-29"),1)
  assert.equal(shift("2024-03-01",-1),"2024-02-29")
  assert.equal(validDay("2026-04-31"),false)
  assert.equal(rangeDays("2024-12-31","2025-01-01"),1)
})
