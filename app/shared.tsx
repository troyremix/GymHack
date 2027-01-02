"use client"
import { createContext, useContext, useLayoutEffect, useRef, useState, type ReactNode } from "react"
import { Check, ChevronDown, Minus, Plus, X, LoaderCircle, TriangleAlert } from "lucide-react"
import type { PersonalBest } from "../lib/bests"
import type { JournalState, Patch } from "../lib/journal"
import type {
  Entry,
  Food,
  Metric,
  SetInput,
  Workout,
  FoodItem,
  Preferences,
  PlanDay,
  Health,
  Photo,
} from "../lib/model"
import { dayKey, rangeDays, shortDate, weekName } from "../lib/date"

export type Tab = "today" | "plan" | "food" | "photos" | "health"
export type Sheet =
  | { kind: "quickWorkout" }
  | { kind: "best"; record: PersonalBest }
  | {
      kind: "workout"
      initial?: SetInput
      entry?: Workout
      correctLast?: Workout
      draft?: string
      dayId?: string
      initialDate?: string
    }
  | { kind: "planImport" }
  | {
      kind: "food"
      suggest?: boolean
      meal?: Food["meal"]
      initial?: FoodItem
      entry?: Food
      protein?: boolean
    }
  | { kind: "prefs"; reminders?: boolean; calculate?: boolean }
  | { kind: "reminders" }
  | { kind: "photo"; file?: File }
  | { kind: "photoView"; photo: Photo }
  | { kind: "albumCompare"; first?: Photo }
  | { kind: "healthManual"; metric: Metric; entry?: Health }
  | { kind: "healthImport"; fragment?: string }
  | { kind: "shortcut" }
  | { kind: "sync" }
  | { kind: "calendar" }
export type Toast = { text: string; action?: string; onAction?: () => void }
export type Ctx = JournalState & {
  account: string
  date: string
  today: string
  tab: Tab
  setDate: (s: string) => void
  prefs: Preferences
  days: PlanDay[]
  day?: PlanDay
  todayRows: Entry[]
  go: (tab: Tab) => void
  open: (sheet: Sheet) => void
  close: () => void
  rest: ReturnType<typeof import("./rest").useRest>
  trainingUndo: { workouts: Workout[]; message: string; revert: () => Promise<boolean> } | null
  swap?: string
  showSwaps: (id: string) => void
  labelFocus: number
  openLabelCalculator: () => void
  clearLabelFocus: () => void
  notice: (t: Toast) => void
  error: string
  setError: (v: string) => void
  busy: boolean
  save: (patches: Patch[], message?: string, undo?: boolean, restSeconds?: number | false) => Promise<boolean>
  remove: (e: Entry, message?: string) => Promise<boolean>
  getPhoto: (id: string) => Promise<Blob>
  syncNow: () => void
  local: boolean
}
export const AppContext = createContext<Ctx | null>(null)
export const useApp = () => {
  const context = useContext(AppContext)
  if (!context) throw new Error("GymHack context missing")
  return context
}
export function ButtonContent({ busy, children }: { busy?: boolean; children: ReactNode }) {
  return busy ? (
    <>
      <LoaderCircle className="spin" size={19} />
      保存中
    </>
  ) : (
    children
  )
}
export function ErrorMsg({ message }: { message?: string }) {
  return message ? (
    <div role="alert" className="error">
      <TriangleAlert size={17} />
      <span>{message}</span>
    </div>
  ) : null
}
export function Panel({
  title,
  subtitle,
  children,
  footer,
  wide = false,
  back,
}: {
  title: string
  subtitle?: ReactNode
  children: ReactNode
  footer?: ReactNode
  wide?: boolean
  back?: () => void
}) {
  const { close, busy, error } = useApp()
  const ref = useRef<HTMLDialogElement>(null)
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const overflow = document.body.style.overflow
    document.body.style.overflow = "hidden"
    if (el.showModal && !el.open) el.showModal()
    else el.setAttribute("open", "")
    return () => {
      el.close?.()
      document.body.style.overflow = overflow
    }
  }, [])
  return (
    <dialog
      aria-label={title}
      ref={ref}
      className={"panel" + (wide ? " wide" : "")}
      onCancel={(e) => {
        e.preventDefault()
        if (!busy) close()
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget && !busy) close()
      }}
    >
      <div className="panel-inner">
        <header className="panel-head">
          {back && (
            <button className="text-btn" onClick={back}>
              返回
            </button>
          )}
          {subtitle ? (
            <div className="panel-heading">
              <h2>{title}</h2>
              {subtitle}
            </div>
          ) : (
            <h2>{title}</h2>
          )}
          <button
            type="button"
            onClick={close}
            className="icon-btn quiet"
            aria-label="关闭"
            disabled={busy}
            autoFocus={!!subtitle}
          >
            <X size={21} />
          </button>
        </header>
        <div className="panel-body">{children}</div>
        {(footer || error) && (
          <div className="panel-actions">
            <ErrorMsg message={error} />
            {footer}
          </div>
        )}
      </div>
    </dialog>
  )
}
export function Submit({
  children,
  onClick,
  disabled = false,
}: {
  children: ReactNode
  onClick: () => void
  disabled?: boolean
}) {
  const { busy } = useApp()
  return (
    <button className="btn primary large fill" disabled={disabled || busy} onClick={onClick}>
      <ButtonContent busy={busy}>{children}</ButtonContent>
    </button>
  )
}
export function DeleteButton({ onClick, label = "删除记录" }: { onClick: () => void; label?: string }) {
  const [confirm, set] = useState(false)
  const { busy } = useApp()
  if (confirm)
    return (
      <div className="confirm-line">
        <span>确认{label}？</span>
        <button onClick={() => set(false)} className="btn passive">
          取消
        </button>
        <button className="btn danger" onClick={onClick} disabled={busy}>
          确认删除
        </button>
      </div>
    )
  return (
    <button className="text-btn destructive fill" onClick={() => set(true)}>
      {label}
    </button>
  )
}
export function DateField({
  value,
  onChange,
  max = dayKey(),
  label = "记录日期",
}: {
  value: string
  onChange: (s: string) => void
  max?: string
  label?: string
}) {
  return (
    <label className="field">
      <span>{label}</span>
      <input type="date" value={value} max={max} onChange={(e) => onChange(e.target.value)} />
    </label>
  )
}
export function Numeric({
  value,
  set,
  label,
  suffix,
  step = 1,
  placeholder = "0",
  max = 50000,
  min = 0,
  adjust = false,
  integer = false,
}: {
  value: string
  set: (s: string) => void
  label: string
  suffix?: string
  step?: number
  placeholder?: string
  max?: number
  min?: number
  adjust?: boolean
  integer?: boolean
}) {
  const bump = (dir: number) =>
    set(String(Number(Math.max(min, Math.min(max, (Number(value) || 0) + step * dir)).toFixed(2))))
  return (
    <div className="field">
      <span>{label}</span>
      <div className={"number-field" + (adjust ? " adjustable" : "")}>
        {adjust && (
          <button className="stepper" aria-label={"减少" + label} onClick={() => bump(-1)}>
            <Minus size={18} />
          </button>
        )}
        <input
          type="text"
          aria-label={label}
          inputMode={integer ? "numeric" : "decimal"}
          value={value}
          placeholder={placeholder}
          onFocus={(e) => e.target.select()}
          onChange={(e) => {
            const raw = e.target.value.normalize("NFKC").replace(",", ".")
            if ((integer ? /^\d{0,6}$/ : /^\d{0,6}(?:\.\d{0,2})?$/).test(raw)) set(raw)
          }}
        />
        {suffix && <span>{suffix}</span>}
        {adjust && (
          <button className="stepper" aria-label={"增加" + label} onClick={() => bump(1)}>
            <Plus size={18} />
          </button>
        )}
      </div>
    </div>
  )
}
export function Tabs<T extends string>({
  options,
  value,
  set,
  label,
}: {
  options: readonly T[]
  value: T
  set: (v: T) => void
  label: string
}) {
  return (
    <div className="segmented" role="group" aria-label={label}>
      {options.map((option) => (
        <button type="button" key={option} aria-pressed={option === value} onClick={() => set(option)}>
          {option}
        </button>
      ))}
    </div>
  )
}
// A mini chart keeps missing days as gaps in time. One reading has no trend.
export function Sparkline({
  data,
  className,
}: {
  data: { date: string; value: number }[]
  className: string
}) {
  if (data.length < 2) return null
  const start = data[0].date
  const span = rangeDays(start, data[data.length - 1].date)
  if (!span) return null
  const values = data.map((x) => x.value)
  const lo = Math.min(...values),
    hi = Math.max(...values)
  const points = data.map((x) => {
    const px = 2 + (68 * rangeDays(start, x.date)) / span
    const py = hi === lo ? 13 : 3 + (20 * (hi - x.value)) / (hi - lo)
    return [px, py]
  })
  const [x, y] = points[points.length - 1]
  return (
    <svg className={className} aria-hidden="true" viewBox="0 0 74 26" preserveAspectRatio="none">
      <polyline
        points={points.map((p) => p.join(",")).join(" ")}
        stroke="currentColor"
        strokeWidth="1.6"
        vectorEffect="non-scaling-stroke"
        strokeLinejoin="round"
        fill="none"
      />
      <circle cx={x} cy={y} r="2.75" fill="currentColor" />
    </svg>
  )
}
export function SetTrack({ done, total }: { done: number; total: number }) {
  if (!total) return null
  return (
    <span className="set-track" aria-hidden="true">
      {total <= 24 ? (
        Array.from({ length: total }, (_, i) => <i key={i} className={i < done ? "filled" : ""} />)
      ) : (
        <span>
          <i className="filled" style={{ width: (done / total) * 100 + "%" }} />
        </span>
      )}
    </span>
  )
}
export function ProgressLine({
  amount,
  max,
  tone = "progress",
}: {
  amount: number
  max: number
  tone?: string
}) {
  return (
    <div className={"bar " + tone}>
      <div style={{ width: Math.min(100, Math.max(0, (amount * 100) / Math.max(1, max))) + "%" }} />
    </div>
  )
}
export function DateCaption() {
  const { date, today, open } = useApp()
  return (
    <button onClick={() => open({ kind: "calendar" })} className="text-btn date-caption">
      {date === today ? "今天 · " : ""}
      {shortDate(date)} {weekName(date)}
      <ChevronDown size={17} />
    </button>
  )
}
export function Tick({ on }: { on: boolean }) {
  return (
    <span className={"tick" + (on ? " done" : "")} aria-hidden="true">
      {on && <Check size={16} strokeWidth={3} />}
    </span>
  )
}
export function SectionTitle({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <div className="section-title">
      <h2>{children}</h2>
      {action}
    </div>
  )
}
export function PageHeading({
  title,
  action,
  subtitle,
}: {
  title: string
  action?: ReactNode
  subtitle?: ReactNode
}) {
  return (
    <div className="page-heading">
      <div>
        <h1>{title}</h1>
        {subtitle}
      </div>
      {action}
    </div>
  )
}
