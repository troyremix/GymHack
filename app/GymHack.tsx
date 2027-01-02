"use client"
import { useCallback, useEffect, useRef, useState, useMemo } from "react"
import {
  CalendarDays,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  CloudAlert,
  CloudCheck,
  CloudOff,
  HeartPulse,
  House,
  Images,
  LoaderCircle,
  RefreshCw,
  Salad,
  Settings2,
  X,
  LockKeyhole,
  ShieldCheck,
  WifiOff,
  Cloud,
} from "lucide-react"
import { byKind, defaultPrefs, type Entry } from "../lib/model"
import {
  dayKey,
  weekday,
  chineseDays,
  dateOf,
  shift,
  fullDate,
  shortDate,
  weekName,
  timeOf,
} from "../lib/date"
import { useRest } from "./rest"
import { forSet, restSeconds, sessionDay } from "../lib/training"
import { dayForDate } from "../lib/plan"
import { useJournal } from "./useJournal"
import { Panel, AppContext, useApp, type Tab, type Toast, type Sheet, type Ctx } from "./shared"
import { Today, WorkoutPanel, QuickWorkoutPanel } from "./Training"
import { BestEditor } from "./PersonalBests"
import { PlanPage, PlanImport } from "./Plan"
import { FoodPage, FoodPanel, DueButton, ReminderPanel } from "./Nutrition"
import { PreferencesPanel } from "./Goals"
import { Photos, PhotoPanel, ViewerPanel, ComparePanel } from "./Photos"
import { HealthPage, HealthImport, HealthManual } from "./Health"
import { ShortcutPanel } from "./Shortcut"

const tabs = [
  { id: "today", label: "今日", icon: House },
  { id: "plan", label: "计划", icon: ClipboardList },
  { id: "food", label: "饮食", icon: Salad },
  { id: "photos", label: "相册", icon: Images },
  { id: "health", label: "健康", icon: HeartPulse },
] as const

const syncDisplay = {
  opening: { label: "载入中", icon: LoaderCircle },
  syncing: { label: "同步中", icon: RefreshCw },
  synced: { label: "已同步", icon: CloudCheck },
  offline: { label: "待同步", icon: CloudOff },
  error: { label: "同步异常", icon: CloudAlert },
  signIn: { label: "请登录", icon: CloudAlert },
  unavailable: { label: "本机存储不可用", icon: CloudOff },
}
function DateTitle() {
  const { date, open } = useApp()
  return (
    <button
      className="date-title"
      aria-label={"选择日期 " + fullDate(date)}
      onClick={() => open({ kind: "calendar" })}
    >
      <strong>{shortDate(date)}</strong>
      <ChevronDown size={19} />
    </button>
  )
}
function Nav() {
  const { go, tab, open, sync, local, date, today } = useApp()
  const status = syncDisplay[sync]
  return (
    <header className="app-head">
      <div className="container head-inner">
        <button className="brand" aria-label="GymHack 首页" onClick={() => go("today")}>
          <img src="/summit.svg" alt="" width="37" height="31" />
          <span>GymHack</span>
        </button>
        {tab === "today" && date === today && <DateTitle />}
        <nav aria-label="主导航">
          {tabs.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              className={"nav-item" + (id === tab ? " active" : "")}
              aria-current={id === tab ? "page" : undefined}
              onClick={() => go(id)}
            >
              <Icon size={20} strokeWidth={id === tab ? 2.4 : 1.8} />
              <span>{label}</span>
            </button>
          ))}
        </nav>
        <div className="head-tools">
          <button
            aria-label="同步状态"
            aria-describedby="sync-label"
            className={"sync-button " + sync}
            onClick={() => open({ kind: "sync" })}
          >
            <status.icon className={sync === "syncing" || sync === "opening" ? "spin" : ""} size={18} />
            <span id="sync-label">{local && sync === "synced" ? "本地预览" : status.label}</span>
          </button>
          {(tab === "today" || tab === "food") && <DueButton />}
          <button
            className="icon-btn settings-btn"
            onClick={() => open({ kind: "prefs" })}
            aria-label="目标与提醒设置"
          >
            <Settings2 size={21} />
          </button>
        </div>
      </div>
    </header>
  )
}

export function DateStrip() {
  const { date, setDate, entries, today } = useApp()
  const monday = shift(date, -weekday(date))
  const dates = Array.from({ length: 7 }, (_, i) => shift(monday, i))
  const recorded = useMemo(
    () => new Set(entries.filter((e) => e.kind === "workout").map((e) => e.date)),
    [entries],
  )
  const next = shift(date, 7)
  return (
    <div className="date-strip">
      <div className={"date-line" + (date === today ? " desktop-only" : "")}>
        <DateTitle />
        {today === date ? (
          <span className="date-label">今天 · {weekName(date)}</span>
        ) : (
          <button className="date-back" onClick={() => setDate(today)}>
            回到今天
          </button>
        )}
      </div>
      <div className="week-row">
        <button aria-label="上一周" className="icon-btn" onClick={() => setDate(shift(date, -7))}>
          <ChevronLeft size={19} />
        </button>
        {dates.map((d, i) => (
          <button
            key={d}
            className={"week-day" + (d === date ? " active" : "") + (d === today ? " current" : "")}
            disabled={d > today}
            aria-pressed={d === date}
            aria-label={fullDate(d) + weekName(d) + (recorded.has(d) ? " 有训练" : "")}
            onClick={() => setDate(d)}
          >
            <span>{chineseDays[i]}</span>
            <strong>{dateOf(d).getDate()}</strong>
            {recorded.has(d) && <i />}
          </button>
        ))}
        <button
          aria-label="下一周"
          className="icon-btn"
          disabled={dates.includes(today)}
          onClick={() => setDate(next > today ? today : next)}
        >
          <ChevronRight size={19} />
        </button>
      </div>
    </div>
  )
}
function CalendarPanel() {
  const { today, date, setDate, entries, close } = useApp()
  const [first, set] = useState(date.slice(0, 7) + "-01")
  const start = shift(first, -weekday(first))
  const inMonth = (s: string) => s.slice(0, 7) === first.slice(0, 7)
  const days = Array.from({ length: 42 }, (_, i) => shift(start, i))
  const history = new Set(
    entries.filter((e) => ["workout", "food", "photo", "health", "supp"].includes(e.kind)).map((e) => e.date),
  )
  const next = shift(first, 32).slice(0, 7) + "-01"
  const select = (s: string) => {
    setDate(s)
    close()
  }
  return (
    <Panel
      title="选择日期"
      footer={
        <button className="btn passive fill" onClick={() => select(today)}>
          回到今天
        </button>
      }
    >
      <div className="calendar-top">
        <button
          className="icon-btn"
          aria-label="上个月"
          onClick={() => set(shift(first, -1).slice(0, 7) + "-01")}
        >
          <ChevronLeft size={20} />
        </button>
        <strong>
          {first.slice(0, 4)} 年 {Number(first.slice(5, 7))} 月
        </strong>
        <button className="icon-btn" aria-label="下个月" onClick={() => set(next)} disabled={next > today}>
          <ChevronRight size={20} />
        </button>
      </div>
      <div className="calendar">
        {[...chineseDays].map((n) => (
          <span key={n}>{n}</span>
        ))}
        {days.map((d) => (
          <button
            key={d}
            className={(date === d ? "active " : "") + (inMonth(d) ? "" : "other")}
            aria-label={fullDate(d)}
            aria-pressed={date === d}
            disabled={d > today}
            onClick={() => select(d)}
          >
            {dateOf(d).getDate()}
            {history.has(d) && <i />}
          </button>
        ))}
      </div>
      <p className="subtle center">带圆点的日期有记录</p>
    </Panel>
  )
}
function SyncPanel() {
  const { sync, count, last, local, syncNow } = useApp()
  const action = sync === "signIn" ? () => location.reload() : syncNow
  return (
    <Panel
      title="数据与隐私"
      footer={
        <button className="btn primary fill" onClick={action} disabled={sync === "syncing"}>
          <RefreshCw size={18} />
          {sync === "signIn" ? "重新登录" : "立即同步"}
        </button>
      }
    >
      <div className="info-blocks">
        <section>
          <Cloud size={23} />
          <div>
            <h3>{local ? "本地预览" : syncDisplay[sync].label}</h3>
            <p>
              {count
                ? `${count} 条更改已暂存在当前设备，请勿清除浏览器数据。`
                : last
                  ? "上次同步于 " + shortDate(dayKey(new Date(last))) + " " + timeOf(last)
                  : "连接后会自动同步。"}
              {local ? "预览数据不会同步到正式站点。" : ""}
            </p>
          </div>
        </section>
        <section>
          <ShieldCheck size={23} />
          <div>
            <h3>仅限个人使用</h3>
            <p>
              记录按账号隔离，照片保存在私有存储中。此设备会保留记录缓存，请在自己的设备上使用。切换设备前先确认「已同步」。
            </p>
          </div>
        </section>
        <section>
          <LockKeyhole size={23} />
          <div>
            <h3>训练与健康数据</h3>
            <p>文字快记和健康文件在本机解析，只同步你确认的记录。</p>
          </div>
        </section>
        <section>
          <CalendarDays size={23} />
          <div>
            <h3>放到主屏幕</h3>
            <p>用 iPhone 的 Safari 打开，点分享，再选「添加到主屏幕」。也可以一直用网页，无需安装。</p>
          </div>
        </section>
      </div>
    </Panel>
  )
}
function SheetView({ sheet }: { sheet: Sheet }) {
  switch (sheet.kind) {
    case "calendar":
      return <CalendarPanel />
    case "sync":
      return <SyncPanel />
    case "best":
      return <BestEditor record={sheet.record} />
    case "quickWorkout":
      return <QuickWorkoutPanel />
    case "workout":
      return <WorkoutPanel {...sheet} />
    case "planImport":
      return <PlanImport />
    case "food":
      return <FoodPanel {...sheet} />
    case "reminders":
      return <ReminderPanel />
    case "prefs":
      return <PreferencesPanel {...sheet} />
    case "photo":
      return <PhotoPanel {...sheet} />
    case "photoView":
      return <ViewerPanel {...sheet} />
    case "albumCompare":
      return <ComparePanel {...sheet} />
    case "healthManual":
      return <HealthManual {...sheet} />
    case "shortcut":
      return <ShortcutPanel />
    case "healthImport":
      return <HealthImport {...sheet} />
  }
}

export default function GymHack({ account }: { account: string }) {
  const journal = useJournal(account)
  const { entries, sync } = journal
  const [swap, setSwap] = useState("")
  const [labelFocus, setLabelFocus] = useState(0)
  const [tab, setTab] = useState<Tab>("today")
  const [date, changeDate] = useState("")
  const [today, setToday] = useState("")
  const [sheet, setSheet] = useState<Sheet | null>(null)
  const [toast, setToast] = useState<Toast | null>(null)
  const [trainingUndo, setTrainingUndo] = useState<Ctx["trainingUndo"]>(null)
  const [error, setError] = useState("")
  const [busy, setBusy] = useState(false)
  const lock = useRef(false)
  const mounted = useRef(false)
  const dateRef = useRef("")
  const gotoToday = () => {
    const now = dayKey()
    setToday(now)
    changeDate(now)
  }
  useEffect(() => {
    if (!mounted.current) {
      mounted.current = true
      gotoToday()
    }
    const roll = () => {
      const now = dayKey()
      if (dateRef.current !== now) {
        const previous = dateRef.current
        dateRef.current = now
        setToday(now)
        changeDate((d) => (!d || d === previous ? now : d))
      }
    }
    const navigate = () => {
      if (location.hash === "#health-sync") {
        history.replaceState(null, "", location.pathname + location.search + "#health")
        setTab("health")
        setSheet({ kind: "shortcut" })
      } else if (location.hash.startsWith("#health-import?")) {
        const fragment = location.hash
        history.replaceState(null, "", location.pathname + location.search + "#health")
        setTab("health")
        setSheet({ kind: "healthImport", fragment })
      } else if (tabs.find((t) => "#" + t.id === location.hash)) setTab(location.hash.slice(1) as Tab)
      else if (!location.hash || location.hash === "#records") setTab("today")
    }
    roll()
    navigate()
    // Open settings once after an explicit refresh, preserving the active tab.
    const url = new URL(location.href)
    if (url.searchParams.get("settings") === "version") {
      url.searchParams.delete("settings")
      history.replaceState(history.state, "", url)
      setSheet((current) => current ?? { kind: "prefs" })
    }
    const timer = setInterval(roll, 30000)
    window.addEventListener("hashchange", navigate)
    document.addEventListener("visibilitychange", roll)
    return () => {
      clearInterval(timer)
      window.removeEventListener("hashchange", navigate)
      document.removeEventListener("visibilitychange", roll)
    }
  }, [])
  useEffect(() => {
    if (!toast) return
    const t = setTimeout(() => setToast(null), toast.action ? 8500 : 3500)
    return () => clearTimeout(t)
  }, [toast])
  const prefs = useMemo(() => byKind(entries, "preferences")[0] || defaultPrefs, [entries])
  const days = useMemo(() => byKind(entries, "plan")[0]?.days || [], [entries])
  const todayRows = useMemo(() => entries.filter((e) => e.date === date), [entries, date])
  const session = byKind(todayRows, "session")[0]
  const day = sessionDay(dayForDate(days, date, session?.day), session)
  const rest = useRest(account, entries, sync === "opening" ? "" : today)
  const close = () => {
    setSheet(null)
    setError("")
  }
  const open = (s: Sheet) => {
    setToast(null)
    setError("")
    setSheet(s)
  }
  const go = (newTab: Tab) => {
    close()
    if (newTab === "today" && tab === "today") gotoToday()
    setSwap("")
    setTab(newTab)
    history.replaceState(null, "", location.pathname + location.search + "#" + newTab)
    window.scrollTo(0, 0)
  }
  const save: Ctx["save"] = async (patches, message, undo = false, seconds) => {
    if (lock.current) return false
    lock.current = true
    setBusy(true)
    setError("")
    try {
      const inverse = undo
        ? patches.map((p) => {
            const before = entries.find((e) => e.id === p.entry.id)
            const guard =
              p.entry.kind === "workout"
                ? { expectedWorkout: p.remove ? null : p.entry }
                : p.entry.kind === "personalBest"
                  ? { expectedBest: p.remove ? null : p.entry }
                  : {}
            return before ? { entry: before, ...guard } : { entry: p.entry, remove: true, ...guard }
          })
        : []
      const workouts = patches.filter((p) => p.entry.kind === "workout" && !p.remove)
      const row = workouts.length === 1 ? workouts[0].entry : null
      const timed =
        row?.kind === "workout" &&
        seconds !== false &&
        !row.warmup &&
        row.date === today &&
        row.sets === 1 &&
        !entries.some((w) => w.id === row.id)
      const removedTimer =
        rest.timer &&
        patches.some((p) => p.remove && p.entry.kind === "workout" && p.entry.id === rest.timer?.id)
      await journal.save(patches)
      if (removedTimer) rest.write(null)
      if (timed) {
        const selected = byKind(
          patches.map((p) => p.entry),
          "session",
        )[0]
        const routine = selected ? sessionDay(dayForDate(days, today, selected.day), selected) : day
        rest.start(
          row,
          seconds || restSeconds(forSet(routine, row)?.note) || restSeconds(routine?.note) || 90,
        )
      }
      const revert = async () => {
        if (lock.current || !inverse.length) return false
        lock.current = true
        setBusy(true)
        try {
          await journal.save(inverse)
          // Keep the absolute deadline, including time spent deciding whether to undo.
          if (timed || (removedTimer && rest.timer?.date === dayKey())) rest.write(rest.timer)
          setTrainingUndo(null)
          setToast({ text: "已撤销" })
          return true
        } catch {
          setToast({ text: "撤销失败，请在记录里核对" })
          return false
        } finally {
          lock.current = false
          setBusy(false)
        }
      }
      // The short-lived toast and the quick entry panel share one atomic undo.
      setTrainingUndo(
        undo && message && workouts.length && workouts.length === patches.length
          ? {
              workouts: byKind(
                workouts.map((p) => p.entry),
                "workout",
              ),
              message,
              revert,
            }
          : null,
      )
      if (message) setToast({ text: message, ...(undo ? { action: "撤销", onAction: revert } : {}) })
      return true
    } catch (e) {
      const msg =
        e instanceof Error && /[\u4e00-\u9fa5]/.test(e.message)
          ? e.message
          : "保存失败，请检查内容和浏览器存储空间"
      if (sheet) setError(msg)
      else setToast({ text: msg })
      return false
    } finally {
      lock.current = false
      setBusy(false)
    }
  }
  const remove = async (entry: Entry, message = "已删除记录") =>
    save(
      [{ entry, remove: true, expectedWorkout: entry.kind === "workout" ? entry : undefined }],
      message,
      entry.kind !== "photo",
    )
  const openLabelCalculator = useCallback(() => {
    setSheet(null)
    setError("")
    setSwap("")
    setTab("food")
    history.replaceState(null, "", location.pathname + location.search + "#food")
    window.scrollTo(0, 0)
    setLabelFocus((n) => n + 1)
  }, [])
  const clearLabelFocus = useCallback(() => setLabelFocus(0), [])
  const ctx: Ctx = {
    ...journal,
    account,
    save,
    remove,
    date,
    today,
    tab,
    setDate: changeDate,
    prefs,
    days,
    day,
    todayRows,
    go,
    open,
    close,
    rest,
    trainingUndo,
    swap,
    showSwaps: (id) => {
      go("plan")
      setSwap(id)
    },
    labelFocus,
    openLabelCalculator,
    clearLabelFocus,
    notice: setToast,
    error,
    setError,
    busy,
    local: account === "local-development",
  }
  if (!date || sync === "opening")
    return (
      <div className="splash" role="status">
        <img src="/summit.svg" alt="" width="70" height="56" />
        <span>GymHack</span>
        <LoaderCircle className="spin" size={22} />
      </div>
    )
  if (sync === "unavailable")
    return (
      <div className="gate">
        <WifiOff />
        <h1>无法打开本机存储</h1>
        <p>请确认 Safari 允许网站保存数据，检查剩余空间后重新打开。</p>
        <button className="btn primary" onClick={() => location.reload()}>
          重新打开
        </button>
      </div>
    )
  return (
    <AppContext.Provider value={ctx}>
      <Nav />
      <main className="container main" key={tab}>
        {(sync === "error" || sync === "signIn" || sync === "offline") && (
          <button className="sync-warning" onClick={() => open({ kind: "sync" })}>
            <CloudAlert size={18} />
            {sync === "signIn"
              ? "登录已过期，点此重新登录"
              : journal.count
                ? "有 " + journal.count + " 条本机记录待同步"
                : "暂时无法同步云端"}{" "}
            · {sync === "offline" ? "请检查网络" : "查看详情"}
          </button>
        )}
        {tab === "today" && (
          <>
            <DateStrip />
            <Today />
          </>
        )}
        {tab === "plan" && <PlanPage key={date} />}
        {tab === "food" && <FoodPage />}
        {tab === "photos" && <Photos />}
        {tab === "health" && <HealthPage />}
      </main>
      {sheet && <SheetView key={sheet.kind} sheet={sheet} />}
      {toast && !sheet && (
        <div className="toast" role="status">
          <Check size={18} />
          <span>{toast.text}</span>
          {toast.action && (
            <button
              onClick={() => {
                setToast(null)
                toast.onAction?.()
              }}
            >
              {toast.action}
            </button>
          )}
          <button aria-label="收起提示" onClick={() => setToast(null)}>
            <X size={17} />
          </button>
        </div>
      )}
    </AppContext.Provider>
  )
}
