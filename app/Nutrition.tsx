"use client"
import { useMemo, useState, useEffect } from "react"
import "./food-quantities.css"
import "./food-search.css"
import { brandNames, stores } from "../lib/menus/catalog"
import { sharedMeal } from "../lib/menus/recognize"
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
  canEstimate,
  estimatedServing,
  mealPreview,
  remainingKcal,
  foodSuggestions,
  personalAliases,
  nutritionNotes,
  recall,
  resolveQuantity,
  servingUnit,
  type FoodQuantity,
  type Serving,
} from "../lib/nutrition"
import {
  aliasIssue,
  foodAliases,
  foodKey,
  editFood,
  foodForLog,
  foodForm,
  fromDraft,
  fromMacros,
  hasValue,
  manualFood,
  portionIssue,
  type FoodForm,
  type LoggedFood,
} from "../lib/food-portion"
import { estimateQuestion, readEstimates } from "../lib/meal-paste"
import { suggestMeals, understandMeal } from "../lib/meals"
import type { Patch } from "../lib/journal"
import { pretty, round, shift, timeOf, validDay } from "../lib/date"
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
import { NutritionLabelCard } from "./NutritionLabelCard"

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
function DailySummary({ macros, goals }: { macros: ReturnType<typeof totals>; goals: Goals }) {
  return (
    <>
      {(["kcal", "protein"] as const).map((key) => {
        const Icon = key === "kcal" ? Flame : Beef
        const ratio = Math.min(macros[key] / goals[key], 1)
        return (
          <span key={key} className={"summary-meter " + key}>
            <span className="summary-ring" aria-hidden="true">
              <svg viewBox="0 0 44 44" fill="none">
                <circle
                  cx="22"
                  cy="22"
                  r="19.5"
                  stroke="currentColor"
                  strokeOpacity=".14"
                  strokeWidth="4.5"
                />
                {ratio > 0 && (
                  <circle
                    cx="22"
                    cy="22"
                    r="19.5"
                    stroke="currentColor"
                    strokeWidth="4.5"
                    strokeLinecap="round"
                    strokeDasharray={2 * Math.PI * 19.5}
                    strokeDashoffset={2 * Math.PI * 19.5 * (1 - ratio)}
                    transform="rotate(-90 22 22)"
                  />
                )}
              </svg>
              <Icon size={18} />
            </span>
            <span>
              <small>{key === "kcal" ? "热量 · 千卡" : "蛋白质 · g"}</small>
              <span className="summary-value">
                <strong>{key === "kcal" ? pretty(macros.kcal, 0) : pretty(macros.protein)}</strong>
                <span>/ {goals[key]}</span>
              </span>
            </span>
          </span>
        )
      })}
      <span className="summary-fiber">
        <Leaf size={15} aria-hidden="true" />
        膳食纤维
        <span className="bar">
          <span style={{ width: Math.min(macros.fiber / goals.fiber, 1) * 100 + "%" }} />
        </span>
        <span>
          <b>{pretty(macros.fiber)}</b> / {goals.fiber} g
        </span>
      </span>
    </>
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
  const { open } = useApp()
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
            {count > 0 && (key === "protein" || key === "fiber") && left > 0 && macros.kcal < goals.kcal ? (
              <button
                className="gap-link"
                aria-label={goalNames[key] + "还差 " + pretty(left) + " g，查看食物建议"}
                onClick={() => open({ kind: "food", suggest: true })}
              >
                <small>还差 {pretty(left)} g</small>
                <ChevronRight size={12} />
              </button>
            ) : (
              <small>
                {missing
                  ? missing + " 项缺数据"
                  : !target
                    ? "未设目标"
                    : left === 0
                      ? "已达标"
                      : (left > 0 ? "还差 " : "超出 ") + pretty(Math.abs(left)) + " g"}
              </small>
            )}
          </div>
        )
      })}
    </div>
  )
}

export function NutritionCard({ detail = false }: { detail?: boolean }) {
  const { prefs, open, date, today, go, openLabelCalculator } = useApp()
  const { macros, meals, goals } = useConsumed()
  const remaining = remainingKcal(goals.kcal, macros.kcal)
  const canSuggest =
    detail &&
    meals.length > 0 &&
    remaining > 0 &&
    (round(macros.protein) < goals.protein || round(macros.fiber) < goals.fiber)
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
    <section className={detail ? "surface nutrition-card" : "surface nutrition-card summary-card"}>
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
            <div className="card-actions">
              <button type="button" className="text-btn compact-plus" onClick={openLabelCalculator}>
                <Calculator size={16} />
                算热量
              </button>
              <button type="button" className="text-btn compact-plus" onClick={() => open({ kind: "food" })}>
                <Plus size={17} />
                记饮食
              </button>
            </div>
          )
        }
      >
        {date === today ? "今日营养" : "营养摄入"}
      </SectionTitle>
      <button
        className={"nutrition-visual" + (detail ? " detailed" : "")}
        onClick={() =>
          canSuggest ? open({ kind: "food", suggest: true }) : detail ? open({ kind: "prefs" }) : go("food")
        }
        aria-label={canSuggest ? "还能吃什么" : detail ? "修改营养目标" : "查看饮食记录"}
      >
        {detail ? (
          <>
            <div className="energy-left">
              <span>{label}</span>
              <div className="energy-total">
                <b>{pretty(macros.kcal, 0)}</b> / {goals.kcal} 千卡
              </div>
              <ProgressLine amount={macros.kcal} max={goals.kcal} tone={remaining < 0 ? "orange" : "kcal"} />
              <p>
                {remainingText}
                {remaining !== 0 && (
                  <>
                    {" "}
                    <strong>{Math.abs(remaining)}</strong> 千卡
                  </>
                )}
              </p>
              {canSuggest && (
                <small className="energy-tip">
                  还能吃什么 <ChevronRight size={13} />
                </small>
              )}
            </div>
            <span className="equipment bowl" aria-hidden="true" />
          </>
        ) : (
          <DailySummary macros={macros} goals={goals} />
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
function useDue(done: Reminder[]) {
  const { prefs, date, today } = useApp()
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
export function DueButton() {
  const { open } = useApp()
  const { done } = useConsumed()
  const due = useDue(done)
  if (!due.length) return null
  return (
    <button
      className="due-button"
      aria-haspopup="dialog"
      aria-label={`待打卡 ${due.length} 项，${due.map((k) => supplementNames[k]).join("、")}`}
      onClick={() => open({ kind: "reminders" })}
    >
      待打卡 <b>{due.length}</b>
    </button>
  )
}
function CheckList({ reminders = false }: { reminders?: boolean }) {
  const { prefs, open, save, remove, busy, date } = useApp()
  const { macros, taken, done, goals } = useConsumed()
  const due = useDue(done)
  // Keep rows in place for undo. A second tap must never hit the next supplement.
  const [initialDone] = useState(done)
  const items = reminders
    ? reminderKeys.filter(
        (k) => due.includes(k) || (k !== "protein" && done.includes(k) && !initialDone.includes(k)),
      )
    : reminderKeys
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
    <>
      {reminders && (
        <p className="subtle" role="status">
          {due.length ? "以下项目已到提醒时间，按实际摄入记录。" : "当前提醒已全部完成。"}
        </p>
      )}
      <div className="check-list">
        {items.map((k) => {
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
                {reminders ? (
                  <small>
                    {prefs.times[k]} 提醒{value ? " · " + value : ""}
                  </small>
                ) : (
                  value && <small>{value}</small>
                )}
              </span>
              {reminders ? (
                <span className="check-action">
                  {checked ? "已打卡 · 撤销" : k === "protein" ? "记蛋白质" : "打卡"}
                </span>
              ) : (
                <>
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
                </>
              )}
            </button>
          )
        })}
      </div>
    </>
  )
}
export function ReminderPanel() {
  const { open, busy, today } = useApp()
  return (
    <Panel
      title="今日待打卡"
      footer={
        <button
          className="btn light"
          disabled={busy}
          onClick={() => open({ kind: "prefs", reminders: true })}
        >
          <Settings2 size={18} /> 设置提醒时间
        </button>
      }
    >
      <CheckList key={today} reminders />
    </Panel>
  )
}
export function Supplements() {
  const { open } = useApp()
  const { done } = useConsumed()
  return (
    <section className="surface supplement-card" aria-label="每日打卡">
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
      <CheckList />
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
          <NutritionLabelCard />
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
                        {e.estimated ? "估算 · " : ""}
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

function DraftFields({
  form,
  set,
  manual,
}: {
  form: FoodForm
  set: (next: FoodForm) => void
  manual?: boolean
}) {
  const { draft } = form
  const update = (next: FoodForm["draft"]) => set(editFood(form, next))
  const issue = portionIssue(form)
  const aliasError = aliasIssue(form.aliasText)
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
      {issue ? (
        <div className="soft-note warning" role="status">
          {issue}
          {form.review && !portionIssue({ ...form, review: false }) && (
            <button
              type="button"
              className="text-btn"
              onClick={() => set({ ...form, basis: draft, review: false })}
            >
              已核对本份营养
            </button>
          )}
        </div>
      ) : form.basis && draft.portion !== form.basis.portion ? (
        <small className="subtle" role="status">
          已按新份量折算本次营养
        </small>
      ) : null}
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
      <label className="field">
        <span>别名（选填）</span>
        <input
          value={form.aliasText}
          onChange={(e) => set({ ...form, aliasText: e.target.value })}
          maxLength={124}
          autoComplete="off"
          placeholder="如 早咖、我的拿铁"
        />
      </label>
      {aliasError && (
        <small className="alias-error" role="status">
          {aliasError}
        </small>
      )}
      {manual && form.changed && !issue && (
        <label className="checkbox">
          <input
            type="checkbox"
            checked={form.remember}
            onChange={(e) => set({ ...form, remember: e.target.checked })}
          />
          记为个人营养标签，下次同名食物沿用
        </label>
      )}
      <p className="subtle">
        按整份填写。蛋白质、碳水和脂肪都填好后，热量留空可自动折算。未填的碳水和脂肪标为未知，蛋白质和纤维留空按
        0 计。
      </p>
    </>
  )
}
function LabelEdit({
  initial,
  apply,
  cancel,
}: {
  initial: LoggedFood
  apply: (i: Serving) => void
  cancel: () => void
}) {
  const [form, set] = useState(() => {
    if (initial.kcal || initial.fiber || initial.protein || initial.estimated || initial.custom)
      return foodForm(initial)
    const blank = foodForm()
    return { ...blank, draft: { ...blank.draft, name: initial.name, portion: initial.portion } }
  })
  const d = form.draft
  const valid =
    !portionIssue(form) &&
    !aliasIssue(form.aliasText) &&
    !!d.name.trim() &&
    (hasValue(d.kcal) || fromMacros(d) !== undefined) &&
    [d.kcal, d.protein, d.fiber, d.carbs, d.fat].every((n) => !n || (hasValue(n) && Number(n) >= 0))
  return (
    <div className="stack tight label-edit">
      <DraftFields form={form} set={set} />
      <div className="inline-actions">
        <button className="text-btn" onClick={cancel}>
          取消
        </button>
        <button
          className="btn neutral"
          disabled={!valid}
          onClick={() => {
            const label = { ...fromDraft(d), custom: true }
            const aliases = foodAliases(form.aliasText)
            apply({
              ...recall(label),
              confirmedLabel: label,
              aliases: aliases.length || initial.aliases ? aliases : undefined,
            })
          }}
        >
          使用标签数值
        </button>
      </div>
    </div>
  )
}
function PortionEditor({
  item,
  history,
  onChange,
  onRemove,
  editingLabel,
  editLabel,
}: {
  item: Serving
  history: Food[]
  editingLabel: boolean
  editLabel: (enabled: boolean) => void
  onChange: (i: Serving) => void
  onRemove: () => void
}) {
  const [v, setV] = useState(item.g ? pretty(item.g) : "")
  useEffect(() => {
    if (Number(v) !== item.g) setV(item.g ? pretty(item.g) : "")
  }, [item.g])
  const f = calculate(item)
  if (editingLabel)
    return (
      <LabelEdit
        initial={{ ...f, aliases: item.aliases || personalAliases(f.name, history) }}
        apply={(i) => {
          onChange({ ...i, picked: item.picked })
          editLabel(false)
        }}
        cancel={() => editLabel(false)}
      />
    )
  const measure = servingUnit(item.food)
  const variant = f.name.match(/^(.+)（([^（）]+)）$/)
  const size = variant?.[2] || ""
  const label = item.guessed ? item.unitLabel.replace(/^0\.5/, "半") : ""
  const portion = [
    size && !(size.endsWith("块") && /[块个只]$/.test(label)) ? size.replace("·", " · ") : "",
    size && /^1[杯碗份]$/.test(label) ? "" : label,
    (f.estimated || item.guessed ? "约 " : "") + pretty(f.kcal, 0) + " 千卡",
  ]
    .filter(Boolean)
    .join(" · ")
  return (
    <div className="portion">
      <button
        type="button"
        className="portion-summary"
        onClick={() => editLabel(true)}
        aria-label={f.name + "按标签修改"}
      >
        <strong>{variant?.[1] || f.name}</strong>
        <small>{portion}</small>
        {item.memory && (
          <small className="serving-memory">
            {item.memory}
            {item.memory === "常用份量" && item.food.custom ? " · 个人标签" : ""}
          </small>
        )}
        {item.food.basis && (
          <small>
            {item.food.menu ? "" : "参考"}
            {item.food.basis}
          </small>
        )}
      </button>
      <div className="portion-input">
        <input
          aria-label={f.name + (measure === "ml" ? "毫升" : measure === "g" ? "克数" : "份数")}
          inputMode="decimal"
          value={v}
          onFocus={(e) => e.target.select()}
          onChange={(e) => {
            const val = e.target.value.replace(",", ".")
            if (/^\d{0,5}(?:\.\d)?$/.test(val) || /^\d+\.$/.test(val)) {
              setV(val)
              onChange({
                ...item,
                g: Number(val),
                guessed: false,
                unitLabel: "",
                memory: item.food.custom ? "个人标签" : undefined,
              })
            }
          }}
        />
        <span>{measure}</span>
      </div>
      <button className="icon-btn" onClick={onRemove} aria-label={"移除" + f.name}>
        <X size={17} />
      </button>
    </div>
  )
}
function Ideas({
  day,
  goal,
  allFoods,
  avoid,
  setAvoid,
  pick,
}: {
  day: ReturnType<typeof totals>
  goal: Goals
  allFoods: Food[]
  avoid: string
  setAvoid: (s: string) => void
  pick: (s: Serving[]) => void
}) {
  const ideas = useMemo(() => suggestMeals(goal, day, allFoods, avoid), [goal, day, allFoods, avoid])
  const left = (v: number) => pretty(Math.max(0, v))
  return (
    <div className="stack tight">
      <strong>还剩 {left(goal.kcal - day.kcal)} 千卡 · 补蛋白质和纤维</strong>
      {ideas.map(({ items, sum }, i) => (
        <button key={i} className="idea-pick" onClick={() => pick(items)}>
          <span>
            <strong>
              {items.map((it) => it.food.name + " " + pretty(it.g) + servingUnit(it.food)).join(" ＋ ")}
            </strong>
            <small>
              约 {pretty(sum.kcal, 0)} 千卡 · 蛋白质 {pretty(sum.protein)} g · 纤维 {pretty(sum.fiber)} g
            </small>
            <small>
              {round(day.protein + sum.protein) >= goal.protein
                ? "蛋白质达标"
                : "蛋白质还差 " + left(goal.protein - day.protein - sum.protein) + " g"}{" "}
              ·{" "}
              {round(day.fiber + sum.fiber) >= goal.fiber
                ? "纤维达标"
                : "纤维还差 " + left(goal.fiber - day.fiber - sum.fiber) + " g"}
            </small>
          </span>
          <Plus size={18} />
        </button>
      ))}
      {!ideas.length && <p className="subtle">没有合适的组合。可以在下餐替换食材，或直接记录实际吃的。</p>}
      <label className="field">
        <span>不推荐的食物（选填）</span>
        <input
          value={avoid}
          onChange={(e) => setAvoid(e.target.value)}
          maxLength={100}
          placeholder="如 牛奶、坚果"
        />
      </label>
      <small className="subtle">点组合可调整，保存记录后记住忌口。仅按名称筛选，过敏原请查配料表。</small>
    </div>
  )
}
function QuantityReview({ item, apply }: { item: FoodQuantity; apply: (value?: Serving) => void }) {
  const [custom, setCustom] = useState(false)
  const [input, setInput] = useState("")
  const { unit, food, phrase } = item
  const weight = food.measure === "ml" ? "毫升" : "克"
  const options = item.choices.filter((n) => resolveQuantity(item, n))
  const units = food.measure === "份" || /^(?:克|g|ml|毫升)$/i.test(unit) ? [unit] : [unit, weight]
  return (
    <div className="quantity-review" role="group" aria-label={phrase + "请确认份量"}>
      <div>
        <strong>{phrase}</strong>
        <small>请确认份量</small>
        <button type="button" aria-label={"移除" + phrase} onClick={() => apply()}>
          <X size={17} />
        </button>
      </div>
      {options.length > 0 && (
        <div>
          {options.map((n, i) => (
            <button type="button" key={i} onClick={() => apply(resolveQuantity(item, n))}>
              {n} {unit}
            </button>
          ))}
          {!custom && (
            <button type="button" onClick={() => setCustom(true)}>
              自填
            </button>
          )}
        </div>
      )}
      {(custom || !options.length) && (
        <div>
          <input
            aria-label={food.name + "数量"}
            placeholder="实吃总量"
            inputMode="decimal"
            value={input}
            onChange={(e) => {
              const next = e.target.value.replace(",", ".")
              if (/^\d{0,5}(?:\.\d{0,2})?$/.test(next)) setInput(next)
            }}
          />
          {units.map((u) => {
            const serving = resolveQuantity(item, Number(input), u)
            return (
              <button type="button" key={u} disabled={!serving} onClick={() => apply(serving)}>
                按{u === "g" ? "克" : u === "ml" ? "毫升" : u}
              </button>
            )
          })}
        </div>
      )}
    </div>
  )
}

function AskForEstimate({ missing }: { missing: string[] }) {
  const [copy, change] = useState<"ready" | "copied" | "manual">("ready")
  const prompt = estimateQuestion(missing)
  const copyPrompt = async () => {
    try {
      await navigator.clipboard.writeText(prompt)
      change("copied")
    } catch {
      change("manual")
    }
  }
  return (
    <>
      <button type="button" className="text-btn copy-meal" onClick={copyPrompt}>
        {copy === "copied" ? "已复制提问" : "复制提问给 ChatGPT"}
      </button>
      {copy === "manual" && (
        <textarea
          aria-label="长按复制提问"
          readOnly
          value={prompt}
          rows={3}
          onFocus={(e) => e.currentTarget.select()}
        />
      )}
      {copy !== "ready" && (
        <small role="status">
          {copy === "manual" && "长按复制上面的文字。"}
          <a href="https://chatgpt.com/" target="_blank" rel="noreferrer">
            打开 ChatGPT ↗
          </a>
          ，粘贴发送，再把完整回复贴回「吃了什么」。
        </small>
      )}
    </>
  )
}

function FoodChoices({
  query,
  history,
  add,
  browse,
  dismiss,
  showStores,
}: {
  query: string
  history: Food[]
  add: (item: Serving, store?: string) => void
  browse: (store: string) => void
  dismiss: () => void
  showStores: boolean
}) {
  const [page, setPage] = useState(0)
  const brand = brandNames.match(foodKey(query))?.value.name
  const results = useMemo(
    () => foodSuggestions(query, history, brand ? Infinity : query ? 10 : 6),
    [query, history, brand],
  )
  const pageSize = 6
  const pages = Math.ceil(results.length / pageSize)
  const start = (page % Math.max(1, pages)) * pageSize
  const ranked = useMemo(() => {
    const latest = new Map<string, number>()
    history.forEach(({ name }, i) => {
      const store = brandNames.match(foodKey(name))?.value.name
      if (store && !latest.has(store)) latest.set(store, i)
    })
    return [...stores].sort((a, b) => (latest.get(a) ?? Infinity) - (latest.get(b) ?? Infinity))
  }, [history])
  if (!results.length) return null
  if (brand)
    return (
      <section className="food-menu" aria-label={brand + "餐品"}>
        <div className="food-menu-heading">
          <strong>{brand === "兰州" ? "兰州拉面店" : brand}</strong>
          {pages > 1 && (
            <button className="text-btn" type="button" onClick={() => setPage((page + 1) % pages)}>
              换一批{" "}
              <small>
                {start / pageSize + 1} / {pages}
              </small>
            </button>
          )}
          <button type="button" aria-label="关闭餐品列表" className="icon-btn" onClick={dismiss}>
            <X size={17} />
          </button>
        </div>
        <div className="menu-options">
          {results.slice(start, start + pageSize).map((s) => {
            const f = calculate(s)
            const name = f.name.startsWith(brand) ? f.name.slice(brand.length) : f.name
            return (
              <button key={f.name} type="button" aria-label={"添加" + f.name} onClick={() => add(s, brand)}>
                <span>
                  {name}
                  <small>
                    {s.memory ? s.memory + " · " : ""}
                    {pretty(s.g)} {servingUnit(s.food)} · 约 {pretty(f.kcal, 0)} 千卡
                  </small>
                </span>
                <Plus size={16} />
              </button>
            )
          })}
        </div>
      </section>
    )
  return (
    <>
      <div className="stack tight">
        <small className="subtle">{query ? "匹配食物" : "常用食物"}</small>
        <div className="chips food-favorites">
          {results.map((s) => (
            <button type="button" className="chip" key={s.food.name} onClick={() => add(s)}>
              <Plus size={14} />
              <span>
                {s.food.name}
                {s.memory && (
                  <small>
                    {" "}
                    · {pretty(s.g)} {servingUnit(s.food)}
                  </small>
                )}
              </span>
            </button>
          ))}
        </div>
      </div>
      {showStores && !query && (
        <div className="store-rail" role="group" aria-label="连锁餐品">
          {ranked.map((store) => (
            <button type="button" key={store} onClick={() => browse(store)}>
              {store === "兰州" ? "兰州拉面店" : store}
            </button>
          ))}
        </div>
      )}
    </>
  )
}
export function FoodPanel({
  suggest,
  initial,
  entry,
  protein,
  meal,
}: {
  suggest?: boolean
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
  const [form, setForm] = useState(() =>
    foodForm(
      entry ||
        initial ||
        (protein ? { name: "蛋白质补充", kcal: 0, protein: 0, fiber: 0, portion: "1份" } : undefined),
    ),
  )
  const { draft } = form
  const [grams, updateGrams] = useState("")
  const [text, setText] = useState("")
  const [servings, changeServings] = useState<Serving[]>([])
  const [editingLabel, editLabel] = useState(-1)
  const [unknown, unresolved] = useState<string[]>([])
  const [pending, setPending] = useState<(FoodQuantity & { position: number })[]>([])
  const [accepted, accept] = useState(false)
  const [issue, setIssue] = useState("")
  const recipes = useMemo(() => byKind(entries, "recipe"), [entries])
  const [naming, setNaming] = useState(false)
  const [recipeName, setRecipeName] = useState("")
  const [source, setSource] = useState("")
  const [fixUnknown, fix] = useState(false)
  const [avoid, setAvoid] = useState(prefs.avoidFoods || "")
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
  const allFoods = useMemo(() => byKind(entries, "food"), [entries])
  const [store, browse] = useState("")
  const query = store || (unknown.length === 1 ? unknown[0] : text)
  const match = brandNames.match(foodKey(query))
  const brandOnly = !!match && match.term === foodKey(query)
  const canPick =
    !pending.length &&
    !fixUnknown &&
    !issue &&
    editingLabel < 0 &&
    unknown.length <= 1 &&
    (!servings.length || !!unknown.length || !!store)
  const picking = canPick && !!match && (brandOnly || foodSuggestions(query, allFoods, 1).length > 0)
  function dismissMenu() {
    browse("")
    if (brandOnly || picking) {
      setText("")
      unresolved([])
      changeServings((prev) => prev.map((s) => ({ ...s, picked: true })))
    }
  }
  function openStore(brand: string) {
    setText(brand)
    browse(brand)
  }
  const choices = canPick && (
    <FoodChoices
      key={query}
      query={query}
      history={allFoods}
      add={add}
      browse={openStore}
      dismiss={dismissMenu}
      showStores={!suggest}
    />
  )
  function pasteEstimates(s: string) {
    const result = readEstimates(s)
    if (!result) return false
    if (pending.length) {
      setIssue("请先确认份量，再粘贴营养明细。")
      return true
    }
    if (!result.items) {
      setIssue(result.error)
      return true
    }
    if (unknown.length && result.items.length !== unknown.length) {
      setIssue("还有 " + unknown.length + " 项未识别，请只粘贴这些菜的完整明细。")
      return true
    }
    browse("")
    const incoming = result.items
    if (servings.some((s) => incoming.some((f) => f.name === s.food.name || s.food.names.includes(f.name)))) {
      setIssue("明细里有已列出的菜，请先核对，避免重复记录。")
      return true
    }
    const merged = [
      ...servings,
      ...incoming.map((item, i) => {
        const serving = estimatedServing(item, unknown[i])
        return { ...serving, confirmedLabel: serving.original }
      }),
    ]
    changeServings(merged.map((item) => ({ ...item, picked: true })))
    setText("")
    unresolved([])
    accept(false)
    editLabel(-1)
    fix(false)
    setError("")
    setIssue("")
    setSource("粘贴的营养估算")
    return true
  }
  function parse(s: string, at = when) {
    if (pasteEstimates(s)) return
    browse("")
    setText(s)
    editLabel(-1)
    setIssue("")
    setError("")
    const r = understandMeal(s, at, type, allFoods, recipes)
    if (r.meal) setType(r.meal)
    setSource(r.from || "")
    if (r.issue) setIssue(r.issue)
    fix(false)
    changeServings((prev) => [...prev.filter((p) => p.picked), ...r.items])
    setPending((r.pending || []).map((item, position) => ({ ...item, position })))
    unresolved(r.unknown)
    accept(false)
  }
  function add(s: Serving, brand?: string) {
    openStore(brand || "")
    editLabel(-1)
    changeServings((prev) => [...prev.map((p) => ({ ...p, picked: true })), { ...s, picked: true }])
    setSource("")
    unresolved([])
    accept(false)
    setError("")
    setIssue("")
  }
  function updateServing(index: number, next: Serving) {
    // After a label is explicitly confirmed, typing a second item must not
    // erase that correction or regenerate a second copy from the original text.
    const keep = !!next.confirmedLabel && !next.picked && !pending.length && !unknown.length
    if (keep) setText("")
    changeServings((prev) =>
      prev.map((s, i) => {
        const item = i === index ? next : s
        return keep ? { ...item, picked: true } : item
      }),
    )
  }
  const quick = mode === "快速估算"
  const proteinAmount = parseFloat(grams) || 0
  const onlyProtein = !!protein && !entry && !initial
  const customKcal = manualKcal && hasValue(draft.kcal)
  const autoKcal = round(proteinAmount * 4)
  const hasExtraEnergy = customKcal && Number(draft.kcal) !== autoKcal
  const invalidPortion = !quick && !onlyProtein && !!(portionIssue(form) || aliasIssue(form.aliasText))
  const items: FoodItem[] = quick
    ? servings.map((s) =>
        foodForLog(calculate(s), s.confirmedLabel, s.confirmedLabel ? s.aliases : undefined),
      )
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
          : manualFood(form, entry),
      ]
  const sum = totals(items)
  const projected = mealPreview(allFoods, when, items, entry?.id)
  const goal = goalsForDay(prefs, when)
  const left = remainingKcal(goal.kcal, projected.kcal)
  const need = round(goal.protein - round(projected.protein))
  async function submit() {
    if (invalidPortion) return
    if (quick && pending.length) return
    if (quick && servings.some((s) => !(s.g > 0 && s.g <= 10000))) {
      setIssue("请检查各项份量")
      return
    }
    // Zero-sugar drinks and water have a known serving but can legitimately
    // contribute zero to every nutrient. Keep guarding empty manual entries.
    if (
      !items.length ||
      items.some((i) => !i.name || (!quick && !entry && !(i.protein > 0 || i.fiber > 0 || i.kcal > 0)))
    ) {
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
    const patches: Patch[] = items.map((item) => ({
      entry: { ...(entry || base(when)), date: when, kind: "food" as const, meal: type, ...item },
    }))
    if (naming && recipeName.trim() && quick) {
      if (items.length > 60) {
        setIssue("常用餐最多保存 60 项")
        return
      }
      const match = recipes.find((r) => r.name === recipeName.trim())
      patches.push({ entry: { ...base(when, match?.id), kind: "recipe", name: recipeName.trim(), items } })
    }
    if (suggest && avoid.trim() !== (prefs.avoidFoods || ""))
      patches.push({ entry: { ...prefs, avoidFoods: avoid.trim() } })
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
          {!!items.length && !invalidPortion && (
            <div className="meal-preview">
              <div className="sum-line">
                <strong>{pretty(sum.kcal, 0)} 千卡</strong>
                <span>蛋白质 {pretty(sum.protein)} g</span>
                <span>纤维 {pretty(sum.fiber)} g</span>
              </div>
              {quick && pending.length > 0 ? (
                <p>当前小计 · 另有 {pending.length} 项待确认份量</p>
              ) : (
                (sum.kcal > 0 || sum.protein > 0) &&
                validDay(when) &&
                when <= today && (
                  <p>
                    记入后 · {left < 0 ? "超出" : "还剩"} {Math.abs(left)} 千卡 ·{" "}
                    {need > 0 ? "蛋白质还差 " + pretty(need) + " g" : "蛋白质已达标"}
                  </p>
                )
              )}
            </div>
          )}
          <Submit
            disabled={
              invalidPortion ||
              (quick &&
                (!servings.length ||
                  pending.length > 0 ||
                  editingLabel >= 0 ||
                  fixUnknown ||
                  (!!unknown.length && !accepted)))
            }
            onClick={submit}
          >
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
            {suggest && !text && !servings.length && (
              <Ideas
                day={projected}
                goal={goal}
                allFoods={allFoods}
                avoid={avoid}
                setAvoid={setAvoid}
                pick={(items) => {
                  changeServings(items.map((s) => ({ ...s, picked: true })))
                  setSource("营养建议")
                }}
              />
            )}
            <label className="field">
              <span>吃了什么？</span>
              <textarea
                value={text}
                rows={2}
                maxLength={600}
                placeholder={
                  allFoods.length
                    ? "食物名或别名，也可以输入店名选餐品"
                    : "一个烧麦，一杯大杯星巴克高蛋白馥芮白"
                }
                onPaste={(e) => {
                  if (pasteEstimates(e.clipboardData.getData("text/plain"))) e.preventDefault()
                }}
                onChange={(e) => parse(e.target.value)}
              />
            </label>
            {!store && !text && !servings.length && (!suggest || recipes.length > 0) && (
              <div className="chips recipe-list">
                {allFoods.some((f) => f.date === shift(when, -1) && f.meal === type) && (
                  <button className="chip" onClick={() => parse(type + "和昨天一样")}>
                    和昨天{type}一样
                  </button>
                )}
                {recipes.map((r) => (
                  <button
                    className="chip"
                    key={r.id}
                    onClick={() => {
                      setText("还是老样子的" + r.name)
                      setSource(r.name)
                      changeServings(r.items.map(recall))
                      setIssue("")
                    }}
                  >
                    {r.name}
                  </button>
                ))}
              </div>
            )}
            {!!query && choices}
            {pending.map((item) => (
              <QuantityReview
                key={item.phrase + "-" + item.position}
                item={item}
                apply={(value) => {
                  setIssue("")
                  setPending((prev) => prev.filter((q) => q !== item))
                  if (value) changeServings((prev) => [...prev, value])
                }}
              />
            ))}
            {!!unknown.length && !picking && (
              <div className="soft-note warning missing-food">
                <strong>未计入 · {unknown.join("、")}</strong>
                {unknown.some((part) => sharedMeal.test(part)) && (
                  <span>套餐内容因门店而异，请分开写实际吃的单品，比如「巨无霸、中薯、零度可乐」。</span>
                )}
                {!pending.length && !fixUnknown && canEstimate(unknown) && (
                  <AskForEstimate missing={unknown} key={unknown.join("|")} />
                )}
                {fixUnknown ? (
                  <LabelEdit
                    initial={{
                      name: unknown[0]
                        .replace(
                          /^[0-9一二两三四五六七八九十半.]+[大小]?(?:千克|公斤|毫升|kg|ml|[个只盒份杯瓶包袋根盘碟碗块串片克斤两g])(?=.)/i,
                          "",
                        )
                        .slice(0, 80),
                      portion: "1份",
                      protein: 0,
                      kcal: 0,
                      fiber: 0,
                    }}
                    apply={(item) => {
                      changeServings((prev) => [...prev, { ...item, picked: true }])
                      unresolved(unknown.slice(1))
                      fix(false)
                      accept(false)
                    }}
                    cancel={() => fix(false)}
                  />
                ) : (
                  <button
                    className="text-btn"
                    onClick={() => {
                      fix(true)
                      editLabel(-1)
                    }}
                  >
                    按标签补录「{unknown[0].slice(0, 16)}」
                  </button>
                )}
                {!!servings.length && (
                  <label className="checkbox">
                    <input type="checkbox" checked={accepted} onChange={(e) => accept(e.target.checked)} />
                    只保存已识别食物
                  </label>
                )}
              </div>
            )}
            {!!servings.length && (
              <div className="servings">
                {source && <small>来自{source} · 可逐项调整</small>}
                {servings.map((s, i) => (
                  <PortionEditor
                    history={allFoods}
                    item={s}
                    editingLabel={editingLabel === i}
                    editLabel={(v) => {
                      editLabel(v ? i : -1)
                      if (v) fix(false)
                    }}
                    key={i + "-" + s.food.id}
                    onChange={(next) => updateServing(i, next)}
                    onRemove={() => {
                      editLabel(-1)
                      changeServings((prev) => prev.filter((_, j) => i !== j))
                    }}
                  />
                ))}
                <small>
                  {items.some((i) => i.estimated) ? "可调整估算份量。" : "可直接改份量。"}
                  点食物名可按标签修改。
                </small>
                {naming ? (
                  <label className="field">
                    <span>
                      存为常用餐
                      {recipes.some((r) => r.name === recipeName.trim()) ? " · 将更新同名常用餐" : ""}
                    </span>
                    <input
                      maxLength={32}
                      placeholder="如 健身餐"
                      value={recipeName}
                      onChange={(e) => setRecipeName(e.target.value)}
                    />
                  </label>
                ) : (
                  <div className="inline-actions">
                    <button
                      className="text-btn"
                      onClick={() => {
                        setNaming(true)
                        setRecipeName(recipes.some((r) => r.name === source) ? source : "")
                      }}
                    >
                      存为常用餐
                    </button>
                    {recipes
                      .filter((r) => r.name === source)
                      .map((r) => (
                        <button
                          className="text-btn"
                          key={r.id}
                          onClick={async () => {
                            if (await remove(r, "已移除常用餐")) {
                              setText("")
                              setSource("")
                              changeServings((prev) => prev.map((p) => ({ ...p, picked: true })))
                            }
                          }}
                        >
                          移除常用餐
                        </button>
                      ))}
                  </div>
                )}
              </div>
            )}
            {!query && choices}
            {!!recent.length && !servings.length && !pending.length && !picking && !text && (
              <div className="stack tight">
                <small className="subtle">最近吃过 · 点击复用份量</small>
                <div className="chips">
                  {recent.map((f) => (
                    <button
                      className="chip"
                      key={f.name}
                      onClick={() => {
                        setForm(foodForm({ ...f, aliases: undefined }))
                        setIssue("")
                        changeMode("手动填写")
                      }}
                    >
                      {f.name}
                    </button>
                  ))}
                </div>
              </div>
            )}
            <p className="subtle">
              本机估算，具体以营养标签为准。
              <a className="food-sources" href="/food-sources.txt" target="_blank" rel="noreferrer">
                数据来源
              </a>
            </p>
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
                setForm({ ...form, draft: { ...draft, kcal: v } })
              }}
            />
            <p className="soft-note">
              默认每克蛋白质估算 4 千卡，可按标签修改。请填蛋白质净含量，已记入饮食的部分不用重复填。
            </p>
          </>
        ) : (
          <DraftFields form={form} set={setForm} manual />
        )}
        <DateField
          value={when}
          onChange={(v) => {
            setWhen(v)
            if (source && text && validDay(v)) parse(text, v)
          }}
        />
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
