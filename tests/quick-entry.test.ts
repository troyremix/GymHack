import test from "node:test"
import assert from "node:assert/strict"
import { interpret, inputEntries } from "../lib/training-input"
import { makeWorkout, type Workout } from "../lib/model"
import { volume } from "../lib/training"
import { personalBests } from "../lib/bests"
import { groupSets } from "../lib/workout-text"

const date = "2026-12-29"
const now = Date.now()
const previous: Workout = {
  ...makeWorkout({ name: "卧推", kg: 60, reps: 8, sets: 3, unit: "次", planItem: "bench" }, date),
  created: now - 120000,
}
const read = (text: string, prior: Workout[] = []) =>
  interpret(text, date, prior, date, now, ["飞鸟", "龙门架划船"])
const sets = (text: string) => {
  const result = read(text)
  assert.equal(result.review, "", text + " · " + result.review)
  return result.items.map((w) => [w.name, w.kg, w.sets, w.reps])
}

test("mixed compact loads stay separate with or without kg, line breaks and spaces", () => {
  for (const text of [
    "卧推60kg×8，65×7",
    "卧推60×8,65kg×7",
    "卧推 60 8，65 7",
    "卧推 60kg 8，65 7",
    "卧推60x8 65x7",
    "卧推60kg×8 65×7",
    "卧推 60*8\n65×7",
    "卧推 60 8\n65 7",
    "卧推 60 kg × 8 + 65 × 7",
    "卧推 60公斤8次，65×7",
    "卧推 60×8；65公斤7次",
    "卧推 60 8 + 65kg 7",
    "卧推60公斤，8次，65公斤，7次",
    "卧推六十公斤八个，六十五公斤七个",
  ]) {
    assert.deepEqual(
      sets(text),
      [
        ["卧推", 60, 1, 8],
        ["卧推", 65, 1, 7],
      ],
      text,
    )
    const rows = inputEntries(read(text), now)
    assert.equal(volume(rows), 935)
    assert.equal(groupSets(rows)[0].sets, 2)
    assert.equal(personalBests(rows, date)[0].peak.kg, 65)
    assert.equal(read("再来一组", rows).items[0].kg, 65)
  }
  assert.deepEqual(sets("卧推 60kg×8，65×7，70kg×5"), [
    ["卧推", 60, 1, 8],
    ["卧推", 65, 1, 7],
    ["卧推", 70, 1, 5],
  ])
  assert.deepEqual(sets("卧推 60kg 3×8"), [["卧推", 60, 3, 8]])
  assert.deepEqual(sets("卧推 60kg，3×8"), [["卧推", 60, 3, 8]])
})

test("compact multi-set follow-ups use the current exercise and preserve the plan and date checks", () => {
  for (const text of ["60kg×8，65×7", "60 8\n65 7", "60 8 + 65kg 7", "60公斤 8/8/7", "60×8，8，7"]) {
    const result = read(text, [previous])
    assert.equal(result.context, previous.id, text)
    assert.equal(result.review, "", text)
    assert.deepEqual(
      result.items,
      read("卧推 " + text).items.map((w) => ({ ...w, planItem: previous.planItem })),
      text,
    )
    assert.equal(result.items.at(-1)?.reps, 7, text)
    assert.deepEqual(read(text).items, [], text)
    assert.deepEqual(read(text, [{ ...previous, date: "2026-12-28" }]).items, [], text)
    assert.ok(read(text, [{ ...previous, warmup: true }]).review, text)
    assert.ok(read(text, [{ ...previous, created: 1 }]).review, text)
  }
  assert.deepEqual(sets("卧推 5kg 3 8 + 10kg 2 7"), [
    ["卧推", 5, 3, 8],
    ["卧推", 10, 2, 7],
  ])
})

test("light weights keep their meaning before another exercise, including aliases and warmups", () => {
  for (const delimiter of ["，", "、", "；", "\n", "然后"]) {
    assert.deepEqual(
      sets("哑铃卧推15×10" + delimiter + "侧平举5×12"),
      [
        ["哑铃卧推", 15, 1, 10],
        ["侧平举", 5, 1, 12],
      ],
      delimiter,
    )
  }
  assert.deepEqual(sets("飞鸟 13.5×7，龙门架划船 40×10"), [
    ["飞鸟", 13.5, 1, 7],
    ["龙门架划船", 40, 1, 10],
  ])
  const result = read("卧推 热身20×12，正式组60kg×8，65×7")
  assert.deepEqual(
    result.items.map((w) => [w.kg, w.sets, w.reps, !!w.warmup]),
    [
      [20, 1, 12, true],
      [60, 1, 8, false],
      [65, 1, 7, false],
    ],
  )
  assert.equal(volume(inputEntries(result)), 935)
})

test("equipment, phase markers and brief notes do not change the shorthand order", () => {
  for (const name of ["器械卧推", "暂停卧推", "宽握卧推", "上斜飞鸟"]) {
    assert.deepEqual(sets(name + " 12 3 8"), [[name, 12, 3, 8]], name)
    assert.deepEqual(sets(name + " 12×8"), [[name, 12, 1, 8]], name)
    const draft = read(name + " 12 8 3")
    assert.equal(draft.choice?.options[0].label, "改为 3 组 × 8 次", name)
    assert.deepEqual(sets(draft.choice!.options[0].text), [[name, 12, 3, 8]], name)
  }
  for (const text of ["我做了卧推 60 3 8", "补记卧推60 3 8", "补录卧推 60kg 3 8", "卧推 60 3 8 轻松"]) {
    const [set] = read(text).items
    assert.deepEqual([set.name, set.kg, set.sets, set.reps], ["卧推", 60, 3, 8], text)
  }
  const warmup = read("卧推 60×8，热身上斜飞鸟 12×10")
  assert.deepEqual(
    warmup.items.map((w) => [w.name, w.kg, w.sets, w.reps, !!w.warmup]),
    [
      ["卧推", 60, 1, 8, false],
      ["上斜飞鸟", 12, 1, 10, true],
    ],
  )
  assert.equal(volume(inputEntries(warmup)), 480)
  assert.deepEqual(read("卧推 60×8 65kg").items, [])
})

test("explicit set and repetition labels take precedence over shorthand order", () => {
  for (const text of [
    "飞鸟 13.5×8次×3组",
    "飞鸟13.5×8次3组",
    "飞鸟 13.5×8 3组",
    "飞鸟13.5×8×3组",
    "飞鸟13.5kg 8次×3",
    "飞鸟13.5×8次×3",
    "飞鸟13.5kg 3×8次",
    "飞鸟13.5公斤8个3组",
    "飞鸟 13.5 3 8",
    "飞鸟 13.5kg×3组×8次",
  ]) {
    assert.deepEqual(sets(text), [["飞鸟", 13.5, 3, 8]], text)
  }
  assert.deepEqual(sets("卧推 60kg 8组3次"), [["卧推", 60, 8, 3]])
  assert.deepEqual(sets("高位下拉 52.5kg×10组"), [["高位下拉", 52.5, 10, null]])
  assert.deepEqual(sets("俯卧撑 3×10，平板支撑 3×45秒"), [
    ["俯卧撑", 0, 3, 10],
    ["平板支撑", 0, 3, 45],
  ])
})

test("a repeated load with different counts keeps one entry per set, including the last", () => {
  for (const text of [
    "卧推 60kg 8/8/7",
    "卧推60×8，8，7",
    "卧推 60kg×8，8次，7次",
    "卧推 60公斤 8、8、7",
    "卧推60公斤8次，8次，7次",
    "卧推60公斤3组 8/8/7",
    "卧推60kg三组，分别8次，8次，7次",
    "卧推60kg 共3组，8次，8次，7次",
  ]) {
    assert.deepEqual(
      sets(text),
      [
        ["卧推", 60, 1, 8],
        ["卧推", 60, 1, 8],
        ["卧推", 60, 1, 7],
      ],
      text,
    )
    assert.equal(volume(inputEntries(read(text))), 1380)
  }
  for (const text of ["卧推60kg 2组8/7", "卧推60公斤8次，7次", "卧推60×8，7次"])
    assert.deepEqual(
      sets(text),
      [
        ["卧推", 60, 1, 8],
        ["卧推", 60, 1, 7],
      ],
      text,
    )
})

test("a draft cannot silently ignore numbers, turn fractional reps into sets, or pick one end of a range", () => {
  for (const text of [
    "卧推60kg 8-10次",
    "卧推60-70公斤 8次",
    "卧推60×3×8~10",
    "卧推60公斤三到四组八次",
    "卧推 60×3.5组×8",
    "卧推60kg 3组8.5次",
    "卧推 60×8.5",
    "卧推 60 3 8.5",
    "卧推 60kg 1.5组 8次",
    "卧推60.×8",
    "卧推 60×8×3×7",
    "卧推 60 8 8 7",
    "卧推60×8/10",
    "卧推60公斤4组 8/8/7",
    "卧推60公斤8次10次",
    "卧推 60×8，65×",
    "昨天卧推60×8，今天深蹲65×7",
    "卧推60×8，深蹲",
    "卧推60kg 8，7",
    "卧推60 8，7",
    "卧推60kg 3组，8次，7次",
    "卧推60×8，65×7，8",
    "引体向上3×10，10，8",
    "卧推 -60×8",
    "卧推.5kg 8次",
    "卧推 60×3×7.5次",
    "卧推 60×8，深蹲70×3×8-10",
    "卧推 60×8，65×7.5",
    "卧推 60×8，65kg 7次，8-10次",
  ]) {
    const result = read(text)
    assert.ok(result.review, text)
    assert.deepEqual(inputEntries(result), [], text)
  }
  assert.deepEqual(sets("平板支撑 1.5分钟"), [["平板支撑", 0, 1, 90]])
  assert.deepEqual(read("平板支撑3×1.5分钟").items, [
    { name: "平板支撑", kg: 0, sets: 3, reps: 90, unit: "秒" },
  ])
})

test("only an unlabeled reversed order offers a swap, keeping the date, warmup, load and rest", () => {
  for (const text of [
    "卧推 60 8 3",
    "卧推 60×8×3",
    "卧推 60kg 8x3",
    "卧推 １２０斤＊８＊３",
    "昨天热身卧推 60 8 3，休息两分钟",
    "60 8 3，休息90秒",
  ]) {
    const result = read(text, [previous])
    assert.equal(result.items[0].sets, 8, text)
    assert.equal(result.items[0].reps, 3, text)
    assert.equal(result.choice?.options[0].label, "改为 3 组 × 8 次", text)
    const adjusted = read(result.choice!.options[0].text, [previous])
    assert.equal(adjusted.choice, undefined)
    assert.equal(adjusted.date, result.date)
    assert.equal(adjusted.rest, result.rest)
    assert.equal(adjusted.context, result.context)
    assert.equal(adjusted.items[0].kg, 60, text)
    assert.deepEqual(adjusted.items, [{ ...result.items[0], sets: 3, reps: 8 }], text)
  }
  for (const text of [
    "卧推 60kg 3组8次",
    "卧推60kg 8组3次",
    "卧推60×8×3次",
    "卧推60kg 8次×3组",
    "卧推60kg 8×3组",
    "卧推60×3×8",
    "卧推60×5×5",
    "俯卧撑 8×3",
    "平板支撑3×45秒",
    "卧推 60 8 3，深蹲 80×6",
    "卧推60×8×3没有完成",
    "再来8组",
    "撤销上一组",
    "卧推60×8×",
  ]) {
    assert.equal(read(text, [previous]).choice, undefined, text)
  }
})
test("an explicit group count is never silently corrected and can be changed into reps", () => {
  for (const text of [
    "高位下拉 52.5 10组",
    "高位下拉 52.5kg×10组",
    "高位下拉五十二点五公斤十组",
    "热身高位下拉 105斤 10组，休息一分半",
  ]) {
    const result = read(text)
    assert.equal(result.items[0].sets, 10, text)
    assert.equal(result.items[0].reps, null)
    assert.equal(result.choice?.options[0].label, "改为 1 组 × 10 次")
    const adjusted = read(result.choice!.options[0].text)
    assert.equal(adjusted.rest, result.rest)
    assert.deepEqual(adjusted.items, [{ ...result.items[0], sets: 1, reps: 10 }], text)
    assert.equal(adjusted.choice, undefined)
    assert.equal(adjusted.items[0].kg, 52.5)
  }
  for (const text of [
    "高位下拉52.5 1组",
    "高位下拉52.5kg 10组8次",
    "高位下拉52.5kg 10次",
    "卧推60kg",
    "平板支撑3组",
    "引体向上3组",
    "高位下拉52.5kg 10组失败",
  ])
    assert.equal(read(text).choice, undefined, text)
})

test("field names disambiguate last-set edits, and unresolved edits never create entries", () => {
  for (const [text, kg, reps] of [
    ["上一组重量改成62.5", 62.5, 8],
    ["上一组次数改成7", 60, 7],
    ["上组的重量改为六十二点五", 62.5, 8],
    ["上一组次数是七", 60, 7],
    ["上组改7次", 60, 7],
  ] as const) {
    const result = read(text, [previous])
    const adjusted = inputEntries(result, now)
    assert.equal(result.edit?.id, previous.id, text)
    assert.equal(result.choice, undefined)
    assert.deepEqual(
      adjusted.map((w) => [w.kg, w.reps, w.sets, w.planItem]),
      [
        [60, 8, 2, "bench"],
        [kg, reps, 1, "bench"],
      ],
    )
    assert.equal(adjusted[0].id, previous.id)
    assert.equal(adjusted[1].created, previous.created + 1)
  }
  const ambiguous = read("上一组改成七", [previous])
  assert.deepEqual(inputEntries(ambiguous), [])
  assert.deepEqual(
    ambiguous.choice?.options.map((c) => c.label),
    ["7 次", "7 kg"],
  )
  const edited = ambiguous.choice!.options.map((c) => read(c.text, [previous]))
  assert.deepEqual(
    edited.map((e) => [e.edit?.id, e.items[0].kg, e.items[0].reps]),
    [
      [previous.id, 60, 7],
      [previous.id, 7, 8],
    ],
  )
  for (const text of [
    "上一组改成7，8",
    "上组改成七、八个",
    "上一组改为7次或8次",
    "上组改为7次还是8次",
    "上组深蹲改7",
    "上组重量改成7次",
    "上一组次数改成7kg",
    "上一组改成8次没完成",
    "上一组改成7次，不记",
    "上一组改成80×",
  ]) {
    const result = read(text, [previous])
    assert.deepEqual(inputEntries(result), [], text)
    assert.equal(result.choice, undefined, text)
  }
})

test("a number alone asks for a unit before using the recent exercise and never edits it", () => {
  const result = read("7", [previous])
  assert.equal(result.edit, undefined)
  assert.deepEqual(inputEntries(result), [])
  assert.deepEqual(
    result.choice?.options.map((c) => c.label),
    ["7 次", "7 kg"],
  )
  for (const [i, option] of result.choice!.options.entries()) {
    const adjusted = read(option.text, [previous])
    assert.equal(adjusted.context, previous.id)
    const [row] = inputEntries(adjusted)
    assert.notEqual(row.id, previous.id)
    assert.deepEqual(
      [row.name, row.kg, row.sets, row.reps, row.planItem],
      ["卧推", i === 0 ? 60 : 7, 1, i === 0 ? 7 : 8, "bench"],
    )
  }
  const timed = { ...previous, name: "平板支撑", kg: 0, reps: 45, unit: "秒" as const }
  const options = read("30", [timed]).choice!.options
  assert.equal(options.length, 1)
  const timedSet = read(options[0].text, [timed]).items[0]
  assert.equal(timedSet.unit, "秒")
  assert.equal(timedSet.reps, 30)
  for (const prev of [
    [],
    [{ ...previous, warmup: true }],
    [{ ...previous, created: 1 }],
    [{ ...previous, date: "2026-12-28" }],
  ]) {
    const rejected = read("7", prev)
    assert.equal(rejected.choice, undefined)
    assert.deepEqual(rejected.items, [])
  }
})
