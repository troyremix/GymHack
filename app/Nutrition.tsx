"use client"
import { useMemo, useState, useEffect } from "react"
import {
  Beef,
  Calculator,
  Wheat,
  Droplet,
  Bell,
  ChevronRight,
  Fish,
  Flame,
  Leaf,
  Milk,
  Pill,
  Plus,
  Settings2,
  X,
  FlaskConical,
} from "lucide-react"
import {
  base,
  defaultPrefs,
  byKind,
  mealForNow,
  mealNames,
  supplementNames,
  totals,
  type Food,
  type FoodItem,
  type Supplement,
  type Reminder,
} from "../lib/model"
import { directions, goalNames, goalsForDay, nutrients, type Goals } from "../lib/targets"
import {
  calculate,
  mealPreview,
  remainingKcal,
  lookupFood,
  nutritionNotes,
  parseFood,
  serving,
  type Serving,
} from "../lib/nutrition"
import { pretty, round, timeOf, validDay } from "../lib/date"
import { dueToday, reminderKeys } from "../lib/reminders"
import {
  DateCaption,
  DateField,
  DeleteButton,
  ErrorMsg,
  Numeric,
  PageHeading,
  Panel,
  ProgressLine,
  SectionTitle,
  Submit,
  Tabs,
  Tick,
  useApp,
} from "./shared"

function useConsumed() {
  const { todayRows, prefs, date } = useApp()
  const goals = goalsForDay(prefs, date)
  const meals = byKind(todayRows, "food")
  const macros = totals(meals)
  const taken = byKind(todayRows, "supp")
  const done: Reminder[] = [...taken.map((e) => e.name)]
  if (round(macros.protein) >= goals.protein) done.push("protein")
  return { meals, macros, taken, done, goals }
}
function KcalMeter({ value, max }: { value: number; max: number }) {
  const ratio = Math.min(value / max, 1)
  const perimeter = 2 * Math.PI * 60
  return (
    <div className="energy-meter" aria-label={`热量 ${pretty(value, 0)} / ${max} 千卡`}>
      <svg viewBox="0 0 142 142" fill="none" aria-hidden="true">
        <circle cx="71" cy="71" r="60" stroke="#e9ede5" strokeWidth="11" />
        {ratio > 0 && (
          <circle
            cx="71"
            cy="71"
            r="60"
            stroke={Math.round(value) > max ? "#ee884d" : "#b3ec36"}
            strokeWidth="11"
            strokeLinecap="round"
            strokeDasharray={perimeter + " " + perimeter}
            strokeDashoffset={perimeter * (1 - ratio)}
            transform="rotate(-90 71 71)"
          />
        )}
        {Array.from({ length: 60 }, (_, i) => (
          <path
            key={i}
            d="M71 0.8V3.2"
            transform={`rotate(${i * 6} 71 71)`}
            stroke={i % 5 ? "#cdd2c9" : "#a8b29f"}
            strokeWidth="1.2"
          />
        ))}
      </svg>
      <div>
        <Flame size={20} fill="#10120e" strokeWidth={1.5} />
        <b>{pretty(value, 0)}</b>
        <span>/ {max} 千卡</span>
      </div>
    </div>
  )
}
const macroIcons = { protein: Beef, carbs: Wheat, fat: Droplet, fiber: Leaf }
function DailyBreakdown({
  goals,
  macros,
  count,
}: {
  goals: Goals
  macros: ReturnType<typeof totals>
  count: number
}) {
  return (
    <div className="daily-macros">
      {nutrients.map((key) => {
        const Icon = macroIcons[key]
        const target = goals[key]
        const missing = key === "carbs" ? macros.missingCarbs : key === "fat" ? macros.missingFat : 0
        const amount = round(macros[key])
        const left = target ? round(target - amount) : 0
        return (
          <div key={key} className={"daily-macro " + key}>
            <div className="macro-name">
              <Icon size={16} />
              {goalNames[key]}
            </div>
            <div className="macro-value">
              <strong>{missing && missing === count ? "—" : pretty(amount)}</strong>
              <span>{target ? "/ " + target + " g" : "g"}</span>
            </div>
            {target && <ProgressLine amount={amount} max={target} tone={key} />}
            <small>
              {missing
                ? missing + " 项缺数据"
                : !target
                  ? "未设目标"
                  : left === 0
                    ? "已达标"
                    : (left > 0 ? "还差 " : "超出 ") + pretty(Math.abs(left)) + " g"}
            </small>
          </div>
        )
      })}
    </div>
  )
}

export function NutritionCard({ detail = false }: { detail?: boolean }) {
  const { prefs, open, date, today, go } = useApp()
  const { macros, meals, goals } = useConsumed()
  const remaining = remainingKcal(goals.kcal, macros.kcal)
  const remainingText = remaining > 0 ? "还剩" : remaining < 0 ? "超出" : "已达目标"
  const setup = !prefs.goalMode && date === today
  const sample =
    setup &&
    goals.kcal === defaultPrefs.kcal &&
    goals.protein === defaultPrefs.protein &&
    goals.fiber === defaultPrefs.fiber
  const label =
    date !== today
      ? "当日目标"
      : sample
        ? "示例目标"
        : prefs.goalMode === "auto" && prefs.profile
          ? directions[prefs.profile.goal].name + " · 自动计算"
          : "手动目标"
  return (
    <section className="surface nutrition-card">
      <SectionTitle
        action={
          detail ? (
            <button
              className={"text-btn compact-plus" + (setup ? " goal-invite" : "")}
              onClick={() => open({ kind: "prefs", calculate: setup })}
            >
              {setup ? <Calculator size={16} /> : <Settings2 size={16} />}
              {setup ? "计算我的营养目标" : "调整营养目标"}
            </button>
          ) : (
            <button className="text-btn compact-plus" onClick={() => open({ kind: "food" })}>
              <Plus size={17} />
              记饮食
            </button>
          )
        }
      >
        {date === today ? "今日营养" : "营养摄入"}
      </SectionTitle>
      <button
        className={"nutrition-visual" + (detail ? " detailed" : "")}
        onClick={() => (detail ? open({ kind: "prefs" }) : go("food"))}
        aria-label={detail ? "修改营养目标" : "查看饮食记录"}
      >
        <KcalMeter value={macros.kcal} max={goals.kcal} />
        {detail ? (
          <div className="energy-left">
            <span>{label}</span>
            <p>{remainingText}</p>
            <div>
              <strong>{Math.abs(remaining)}</strong> 千卡
            </div>
          </div>
        ) : (
          <div className="macro-bars">
            {(["protein", "fiber"] as const).map((k, i) => (
              <div key={k}>
                <div className="macro-name">
                  {i === 0 ? <Beef size={17} /> : <Leaf size={17} />}
                  {goalNames[k]}
                </div>
                <div className="macro-value">
                  <strong>{pretty(macros[k])}</strong>
                  <span>/ {goals[k]} g</span>
                </div>
                <ProgressLine amount={macros[k]} max={goals[k]} tone={i === 0 ? "lime" : "orange"} />
              </div>
            ))}
          </div>
        )}
      </button>
      {detail && (
        <>
          <DailyBreakdown goals={goals} macros={macros} count={meals.length} />
          {date !== today && <p className="past-goals">正在查看当日目标，调整目标会从今天开始生效。</p>}
          {!!(macros.missingCarbs || macros.missingFat) && (
            <p className="incomplete-macros">只统计已知克数。可在用餐明细里补填缺少的碳水或脂肪。</p>
          )}
        </>
      )}
      {!detail &&
        (setup ? (
          <button
            className="text-btn adjust-goals goal-invite"
            onClick={() => open({ kind: "prefs", calculate: true })}
          >
            <Calculator size={17} />
            {sample ? "当前为示例 · " : ""}计算我的营养目标
          </button>
        ) : (
          <button className="nutrition-foot" onClick={() => go("food")}>
            <span>
              {meals.length
                ? "已记 " +
                  meals.length +
                  " 项 · " +
                  remainingText +
                  (remaining ? " " + Math.abs(remaining) + " 千卡" : "")
                : "查看饮食记录"}
            </span>
            <ChevronRight size={17} />
          </button>
        ))}
    </section>
  )
}

const icons = { protein: Milk, creatine: FlaskConical, fish: Fish, vitamin: Pill }
function useDue() {
  const { prefs, date, today } = useApp()
  const { done } = useConsumed()
  const [clock, setClock] = useState(Date.now())
  useEffect(() => {
    const refresh = () => setClock(Date.now())
    const t = setInterval(refresh, 30000)
    document.addEventListener("visibilitychange", refresh)
    return () => {
      clearInterval(t)
      document.removeEventListener("visibilitychange", refresh)
    }
  }, [])
  return date === today ? dueToday(prefs, done, clock) : []
}
export function DueBell() {
  const due = useDue()
  if (!due.length) return null
  const message = due.map((k) => supplementNames[k]).join("、") + "待打卡"
  return (
    <button
      className="icon-btn reminder-jump"
      aria-label={message + "，查看每日打卡"}
      title={message}
      onClick={() => {
        const target = document.getElementById("check-in")
        target?.scrollIntoView({
          block: "center",
          behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth",
        })
        target?.focus({ preventScroll: true })
      }}
    >
      <Bell size={20} />
      <b>{due.length}</b>
    </button>
  )
}
export function Supplements() {
  const { prefs, open, save, remove, busy, date } = useApp()
  const { macros, taken, done, goals } = useConsumed()
  const due = useDue()
  const toggle = async (key: Supplement) => {
    const found = taken.find((e) => e.name === key)
    if (found) {
      await remove(found, "已取消" + supplementNames[key] + "打卡")
      return
    }
    await save(
      [
        {
          entry: {
            ...base(date, "supp:" + date + ":" + key),
            kind: "supp",
            name: key,
            amount: prefs.doses[key],
          },
        },
      ],
      supplementNames[key] + "已记录",
      true,
    )
  }
  return (
    <section className="surface supplement-card" id="check-in" tabIndex={-1} aria-label="每日打卡">
      <SectionTitle
        action={
          <button
            className="icon-btn"
            aria-label="设置每日提醒"
            onClick={() => open({ kind: "prefs", reminders: true })}
          >
            <Bell size={19} />
          </button>
        }
      >
        每日打卡 <span className="title-count">{done.length}/4</span>
      </SectionTitle>
      <div className="check-list">
        {reminderKeys.map((k) => {
          const Icon = icons[k],
            checked = done.includes(k)
          const record = taken.find((t) => t.name === k)
          const value =
            k === "protein"
              ? pretty(macros.protein) + " / " + goals.protein + " g"
              : record?.amount || (!record && prefs.doses[k])
          return (
            <button
              key={k}
              className={"check-row " + k + (checked ? " checked" : "")}
              disabled={busy}
              aria-pressed={k !== "protein" ? checked : undefined}
              aria-label={
                k === "protein" ? "记录蛋白质" : (checked ? "取消打卡" : "打卡") + supplementNames[k]
              }
              onClick={() => (k === "protein" ? open({ kind: "food", protein: true }) : toggle(k))}
            >
              <span className="check-icon">
                <Icon size={21} />
              </span>
              <span className="check-main">
                {supplementNames[k]}
                {value && <small>{value}</small>}
              </span>
              <small className={due.includes(k) ? "due" : ""}>
                {checked
                  ? record
                    ? timeOf(record.created)
                    : "已达标"
                  : due.includes(k)
                    ? "待打卡"
                    : prefs.times[k]}
              </small>
              {k === "protein" && !checked ? (
                <span className="tick">
                  <Plus size={15} />
                </span>
              ) : (
                <Tick on={checked} />
              )}
            </button>
          )
        })}
      </div>
    </section>
  )
}
export function FoodPage() {
  const { date, today, open } = useApp()
  const { meals, macros, goals } = useConsumed()
  return (
    <>
      <PageHeading
        title="饮食记录"
        subtitle={<DateCaption />}
        action={
          <button className="btn primary" onClick={() => open({ kind: "food" })}>
            <Plus size={19} />
            记饮食
          </button>
        }
      />
      <div className="two-col">
        <div className="stack">
          <NutritionCard detail />
          <div className="surface insights">
            <SectionTitle>{date === today ? "今日提示" : "饮食提示"}</SectionTitle>
            {!meals.length ? (
              <p className="muted">先记下吃过的食物，就能看到距离目标还差多少。</p>
            ) : (
              nutritionNotes(macros, goals).map((n, i) => <p key={i}>{n}</p>)
            )}
            <small>按已记录的食物估算。烹调用油、调味和品牌会影响结果。</small>
          </div>
          <Supplements />
        </div>
        <section className="surface meal-list">
          <SectionTitle>用餐明细</SectionTitle>
          {mealNames.map((m) => {
            const list = meals.filter((e) => e.meal === m)
            return (
              <div className="meal" key={m}>
                <button className="meal-title" onClick={() => open({ kind: "food", meal: m })}>
                  <strong>{m}</strong>
                  <span>{list.length ? pretty(totals(list).kcal, 0) + " 千卡" : "添加"}</span>
                  <Plus size={17} />
                </button>
                {list.map((e) => (
                  <button key={e.id} className="meal-entry" onClick={() => open({ kind: "food", entry: e })}>
                    <div>
                      <strong>{e.name}</strong>
                      <small>
                        {e.portion} · 蛋白质 {pretty(e.protein)} g · 纤维 {pretty(e.fiber)} g
                      </small>
                      <small>
                        碳水 {e.carbs === undefined ? "未填" : pretty(e.carbs) + " g"} · 脂肪{" "}
                        {e.fat === undefined ? "未填" : pretty(e.fat) + " g"}
                      </small>
                    </div>
                    <span>{pretty(e.kcal, 0)} 千卡</span>
                    <ChevronRight size={15} />
                  </button>
                ))}
              </div>
            )
          })}
          <p className="muted">点击已记录的食物可修改份量和营养数据。</p>
        </section>
      </div>
    </>
  )
}

type FoodDraft = Record<keyof FoodItem, string>
function asDraft(item?: FoodItem): FoodDraft {
  return {
    name: item?.name || "",
    portion: item?.portion || "",
    kcal: item?.kcal.toString() ?? "",
    protein: item?.protein.toString() ?? "",
    fiber: item?.fiber.toString() ?? "",
    carbs: item?.carbs?.toString() ?? "",
    fat: item?.fat?.toString() ?? "",
  }
}
const hasValue = (v: string) => v !== "" && Number.isFinite(Number(v))
function fromMacros(d: FoodDraft) {
  return [d.protein, d.carbs, d.fat].every(hasValue)
    ? round(4 * Number(d.protein) + 4 * Number(d.carbs) + 9 * Number(d.fat))
    : undefined
}
function fromDraft(d: FoodDraft): FoodItem {
  return {
    name: d.name.trim(),
    portion: d.portion.trim() || "1份",
    kcal: hasValue(d.kcal) ? Number(d.kcal) : (fromMacros(d) ?? 0),
    protein: parseFloat(d.protein) || 0,
    fiber: parseFloat(d.fiber) || 0,
    carbs: hasValue(d.carbs) ? Number(d.carbs) : undefined,
    fat: hasValue(d.fat) ? Number(d.fat) : undefined,
  }
}
function DraftFields({ draft, update }: { draft: FoodDraft; update: (d: FoodDraft) => void }) {
  return (
    <>
      <div className="fields pair">
        <label className="field">
          <span>食物名称</span>
          <input
            placeholder="如：便当"
            value={draft.name}
            onChange={(e) => update({ ...draft, name: e.target.value })}
            maxLength={80}
          />
        </label>
        <label className="field">
          <span>份量</span>
          <input
            placeholder="1 份"
            value={draft.portion}
            onChange={(e) => update({ ...draft, portion: e.target.value })}
            maxLength={48}
          />
        </label>
      </div>
      <div className="fields three">
        <Numeric
          label="热量"
          suffix="千卡"
          value={draft.kcal}
          placeholder={fromMacros(draft)?.toString() ?? "–"}
          set={(v) => update({ ...draft, kcal: v })}
        />
        <Numeric
          label="蛋白质"
          suffix="g"
          value={draft.protein}
          set={(v) => update({ ...draft, protein: v })}
        />
        <Numeric label="纤维" suffix="g" value={draft.fiber} set={(v) => update({ ...draft, fiber: v })} />
      </div>
      <div className="fields pair">
        <Numeric
          label="碳水"
          suffix="g"
          value={draft.carbs}
          placeholder="选填"
          set={(v) => update({ ...draft, carbs: v })}
        />
        <Numeric
          label="脂肪"
          suffix="g"
          value={draft.fat}
          placeholder="选填"
          set={(v) => update({ ...draft, fat: v })}
        />
      </div>
      <p className="subtle">
        按整份填写。蛋白质、碳水和脂肪都填好后，热量留空可自动折算。未填的碳水和脂肪标为未知，蛋白质和纤维留空按
        0 计。
      </p>
    </>
  )
}
function PortionEditor({
  item,
  onChange,
  onRemove,
}: {
  item: Serving
  onChange: (i: Serving) => void
  onRemove: () => void
}) {
  const [v, setV] = useState(item.g ? pretty(item.g) : "")
  useEffect(() => {
    if (Number(v) !== item.g) setV(item.g ? pretty(item.g) : "")
  }, [item.g])
  const f = calculate(item)
  return (
    <div className="portion">
      <div className="portion-summary">
        <strong>{f.name}</strong>
        <small>{item.guessed ? item.unitLabel + " · 估算" : pretty(f.kcal, 0) + " 千卡"}</small>
      </div>
      <div className="portion-input">
        <input
          aria-label={f.name + "克数"}
          inputMode="decimal"
          value={v}
          onFocus={(e) => e.target.select()}
          onChange={(e) => {
            const val = e.target.value.replace(",", ".")
            if (/^\d{0,5}(?:\.\d)?$/.test(val) || /^\d+\.$/.test(val)) {
              setV(val)
              onChange({ ...item, g: Number(val), guessed: false, unitLabel: "" })
            }
          }}
        />
        <span>g</span>
      </div>
      <button className="icon-btn" onClick={onRemove} aria-label={"移除" + f.name}>
        <X size={17} />
      </button>
    </div>
  )
}
export function FoodPanel({
  initial,
  entry,
  protein,
  meal,
}: {
  initial?: FoodItem
  entry?: Food
  protein?: boolean
  meal?: Food["meal"]
}) {
  const { date, setDate, close, entries, save, remove, setError, today, prefs } = useApp()
  const [when, setWhen] = useState(entry?.date || date)
  const [type, setType] = useState<Food["meal"]>(entry?.meal || meal || (protein ? "加餐" : mealForNow()))
  const [mode, changeMode] = useState<"快速估算" | "手动填写">(
    entry || initial || protein ? "手动填写" : "快速估算",
  )
  const [draft, update] = useState<FoodDraft>(() =>
    asDraft(
      entry ||
        initial ||
        (protein ? { name: "蛋白质补充", kcal: 0, protein: 0, fiber: 0, portion: "1份" } : undefined),
    ),
  )
  const [grams, updateGrams] = useState("")
  const [text, setText] = useState("")
  const [servings, changeServings] = useState<(Serving & { picked?: boolean })[]>([])
  const [unknown, unresolved] = useState<string[]>([])
  const [accepted, accept] = useState(false)
  const [issue, setIssue] = useState("")
  const [manualKcal, setManualKcal] = useState(false)
  const recent = useMemo(() => {
    const unique = new Set<string>()
    return byKind(entries, "food")
      .filter((e) => {
        if (unique.has(e.name)) return false
        unique.add(e.name)
        return true
      })
      .slice(0, 5)
  }, [entries])
  const search = lookupFood(text)
  function parse(s: string) {
    setText(s)
    setIssue("")
    setError("")
    const r = parseFood(s)
    changeServings((prev) => [...prev.filter((p) => p.picked), ...r.items])
    unresolved(r.unknown)
    accept(false)
  }
  function add(s: Serving) {
    changeServings((prev) => [...prev.filter((p) => p.picked), { ...s, picked: true }])
    setText("")
    unresolved([])
    accept(false)
    setError("")
    setIssue("")
  }
  const quick = mode === "快速估算"
  const proteinAmount = parseFloat(grams) || 0
  const onlyProtein = !!protein && !entry && !initial
  const customKcal = manualKcal && hasValue(draft.kcal)
  const autoKcal = round(proteinAmount * 4)
  const hasExtraEnergy = customKcal && Number(draft.kcal) !== autoKcal
  const items: FoodItem[] = quick
    ? servings.map(calculate)
    : [
        onlyProtein
          ? {
              name: "蛋白质补充",
              portion: pretty(proteinAmount) + "g 蛋白质",
              protein: proteinAmount,
              fiber: 0,
              carbs: hasExtraEnergy ? undefined : 0,
              fat: hasExtraEnergy ? undefined : 0,
              kcal: customKcal ? Number(draft.kcal) : autoKcal,
            }
          : fromDraft(draft),
      ]
  const sum = totals(items)
  const allFoods = useMemo(() => byKind(entries, "food"), [entries])
  const projected = mealPreview(allFoods, when, items, entry?.id)
  const goal = goalsForDay(prefs, when)
  const left = remainingKcal(goal.kcal, projected.kcal)
  const need = round(goal.protein - round(projected.protein))
  async function submit() {
    if (quick && servings.some((s) => !(s.g > 0 && s.g <= 10000))) {
      setIssue("请检查每种食物的克数")
      return
    }
    if (!items.length || items.some((i) => !i.name || !(i.protein > 0 || i.fiber > 0 || i.kcal > 0))) {
      setIssue("请填写食物名称和营养数据")
      return
    }
    if (onlyProtein && !proteinAmount) {
      setIssue("请输入本次摄入的蛋白质克数")
      return
    }
    if (onlyProtein && customKcal && Number(draft.kcal) === 0) {
      setIssue("请核对蛋白质热量，留空可自动计算")
      return
    }
    if (!quick && !onlyProtein && !hasValue(draft.kcal) && fromMacros(draft) === undefined) {
      setIssue("请填写总热量，或填全蛋白质、碳水和脂肪克数")
      return
    }
    if (!validDay(when) || when > today) {
      setIssue("请选择今天或之前的日期")
      return
    }
    const patches = items.map((item) => ({
      entry: { ...(entry || base(when)), date: when, kind: "food" as const, meal: type, ...item },
    }))
    if (await save(patches, `已记录 ${pretty(sum.kcal, 0)} 千卡 · 蛋白质 ${pretty(sum.protein)} g`, true)) {
      setDate(when)
      close()
    }
  }
  return (
    <Panel
      title={entry ? "编辑饮食" : onlyProtein ? "记录蛋白质" : "记录饮食"}
      footer={
        <>
          <ErrorMsg message={issue} />
          {!!items.length && (
            <div className="meal-preview">
              <div className="sum-line">
                <strong>{pretty(sum.kcal, 0)} 千卡</strong>
                <span>蛋白质 {pretty(sum.protein)} g</span>
                <span>纤维 {pretty(sum.fiber)} g</span>
              </div>
              {(sum.kcal > 0 || sum.protein > 0) && validDay(when) && when <= today && (
                <p>
                  记入后 · {left < 0 ? "超出" : "还剩"} {Math.abs(left)} 千卡 ·{" "}
                  {need > 0 ? "蛋白质还差 " + pretty(need) + " g" : "蛋白质已达标"}
                </p>
              )}
            </div>
          )}
          <Submit disabled={quick && (!servings.length || (!!unknown.length && !accepted))} onClick={submit}>
            {entry ? "保存修改" : "保存记录"}
          </Submit>
        </>
      }
    >
      <div className="stack">
        {!entry && !onlyProtein && (
          <Tabs
            options={["快速估算", "手动填写"] as const}
            value={mode}
            set={(m) => {
              changeMode(m)
              setIssue("")
            }}
            label="记录方式"
          />
        )}
        <Tabs options={mealNames} value={type} set={setType} label="用餐时间" />
        {quick ? (
          <>
            <label className="field">
              <span>吃了什么？</span>
              <textarea
                value={text}
                rows={2}
                maxLength={600}
                placeholder="两个鸡蛋，一杯牛奶，半碗米饭"
                onChange={(e) => parse(e.target.value)}
              />
            </label>
            {!!servings.length && (
              <div className="servings">
                {servings.map((s, i) => (
                  <PortionEditor
                    item={s}
                    key={i + "-" + s.food.id}
                    onChange={(next) => changeServings((prev) => prev.map((a, j) => (i === j ? next : a)))}
                    onRemove={() => changeServings((prev) => prev.filter((_, j) => i !== j))}
                  />
                ))}
                <small>可直接改克数。数量按常见份量估算，不含额外烹调用油。</small>
              </div>
            )}
            {!!unknown.length && (
              <div className="soft-note warning">
                <strong>未计入 · {unknown.join("、")}</strong>可修改上方文字，或切换到手动填写。
                {!!servings.length && (
                  <label className="checkbox">
                    <input type="checkbox" checked={accepted} onChange={(e) => accept(e.target.checked)} />
                    只保存已识别食物
                  </label>
                )}
              </div>
            )}
            {!!search.length && (
              <div className="stack tight">
                <small className="subtle">{text ? "匹配食物" : "常用食物"}</small>
                <div className="chips">
                  {search.slice(0, 10).map((f) => (
                    <button className="chip" key={f.name} onClick={() => add(serving(f))}>
                      <Plus size={14} />
                      {f.name}
                    </button>
                  ))}
                </div>
              </div>
            )}
            {!!recent.length && !servings.length && (
              <div className="stack tight">
                <small className="subtle">最近吃过 · 点击复用份量</small>
                <div className="chips">
                  {recent.map((f) => (
                    <button
                      className="chip"
                      key={f.name}
                      onClick={() => {
                        update(asDraft(f))
                        changeMode("手动填写")
                      }}
                    >
                      {f.name}
                    </button>
                  ))}
                </div>
              </div>
            )}
            <p className="subtle">基于 USDA FoodData Central 估算。包装食品请优先参考营养标签。</p>
          </>
        ) : onlyProtein ? (
          <>
            <Numeric label="本次蛋白质" value={grams} set={updateGrams} suffix="g" step={5} adjust />
            <div className="chips">
              {[10, 15, 20, 25, 30, 40].map((n) => (
                <button key={n} className="chip" onClick={() => updateGrams(String(n))}>
                  {n} g
                </button>
              ))}
            </div>
            <Numeric
              label="本次总热量"
              suffix="千卡"
              placeholder={pretty(autoKcal)}
              value={manualKcal ? draft.kcal : pretty(autoKcal)}
              set={(v) => {
                setManualKcal(true)
                update({ ...draft, kcal: v })
              }}
            />
            <p className="soft-note">
              默认每克蛋白质估算 4 千卡，可按标签修改。请填蛋白质净含量，已记入饮食的部分不用重复填。
            </p>
          </>
        ) : (
          <DraftFields draft={draft} update={update} />
        )}
        <DateField value={when} onChange={setWhen} />
        {entry && (
          <DeleteButton
            onClick={async () => {
              if (await remove(entry)) close()
            }}
          />
        )}
      </div>
    </Panel>
  )
}
