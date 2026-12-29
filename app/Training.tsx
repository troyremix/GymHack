"use client"
import { useEffect, useMemo, useRef, useState } from "react"
import {
  Camera,
  ChevronDown,
  ChevronRight,
  ClipboardPaste,
  Dumbbell,
  History,
  ListChecks,
  Mic,
  PencilLine,
  Plus,
  RotateCcw,
  Square,
  SquarePen,
  Trophy,
} from "lucide-react"
import { pretty, shortDate, timeOf, validDay } from "../lib/date"
import { guideFor, guides, similar } from "../lib/exercises"
import { byKind, makeWorkout, type SetInput, type Workout, type Entry, units } from "../lib/model"
import { parseWorkout, formatSet, groupSets, workoutsFromSpeech } from "../lib/voice"
import { progress } from "../lib/plan"
import {
  Panel,
  DateField,
  DeleteButton,
  ErrorMsg,
  Numeric,
  SectionTitle,
  Submit,
  Tabs,
  useApp,
} from "./shared"
import { NutritionCard, Supplements } from "./Nutrition"

const blank: SetInput = { name: "", kg: null, sets: 1, reps: null, unit: "次" }
function lastOf(name: string, history: Workout[]) {
  return history.find((e) => similar(name, e.name))
}
function setFrom(w: Workout): SetInput {
  return { name: w.name, sets: 1, kg: w.kg, reps: w.reps, unit: w.unit }
}
function Hero() {
  const { open, speak, date, today, todayRows, day } = useApp()
  const workouts = byKind(todayRows, "workout")
  const n = workouts.reduce((n, w) => n + w.sets, 0)
  const isToday = date === today
  const primary = workouts.length
    ? `已练 ${n} 组`
    : day?.exercises.length
      ? day.title
      : isToday
        ? "今天练什么？"
        : "补记训练"
  return (
    <section className="training-hero">
      <div className="hero-content">
        <div className="hero-top">
          <Dumbbell size={19} strokeWidth={2.3} />
          {isToday ? "今日训练" : "训练日志"}
        </div>
        <h1 title={primary}>{primary}</h1>
        <p>
          {workouts.length
            ? `${groupSets(workouts).length} 个动作 · 上次记录 ${timeOf(workouts[0].created)}`
            : "试着说「卧推 80 公斤，3 组 8 次」"}
        </p>
        <div className="hero-actions">
          <button className="btn primary voice-btn" onClick={speak}>
            <Mic size={22} strokeWidth={2.4} />
            语音记录
          </button>
          <button className="btn glass" aria-label="手动记录" onClick={() => open({ kind: "workout" })}>
            <PencilLine size={19} />
            <span>手动记录</span>
          </button>
        </div>
      </div>
    </section>
  )
}
function QuickActions() {
  const { open, days, day, go, todayRows } = useApp()
  const report = day ? progress(day, byKind(todayRows, "workout")) : null
  const next = day?.exercises.find((x) => (report?.counts.get(x.id) || 0) < x.sets)
  return (
    <div className="quick-actions">
      <button onClick={() => (days.length ? go("plan") : open({ kind: "planImport" }))}>
        <span className="quick-icon">
          {days.length ? <ListChecks size={23} /> : <ClipboardPaste size={22} />}
        </span>
        <div>
          <strong>{days.length ? "训练计划" : "导入计划"}</strong>
          <span>
            {next
              ? next.name + " · " + report!.done + "/" + report!.total + " 组"
              : day && report?.total
                ? "当日计划已完成"
                : days.length
                  ? "查看动作指导"
                  : "粘贴训练文本"}
          </span>
        </div>
        <ChevronRight size={18} />
      </button>
      <button onClick={() => open({ kind: "photo" })}>
        <span className="quick-icon">
          <Camera size={22} />
        </span>
        <div>
          <strong>体态打卡</strong>
          <span>拍照或选取照片</span>
        </div>
        <ChevronRight size={18} />
      </button>
    </div>
  )
}
function TrainingLog() {
  const { open, entries, todayRows, date, day, today } = useApp()
  const training = byKind(todayRows, "workout")
  const grouped = groupSets(training)
  const history = byKind(entries, "workout").filter((w) => w.date < date)
  const recent = groupSets(history).slice(0, 4)
  const [expanded, setExpanded] = useState("")
  return (
    <section className="surface log-card">
      <SectionTitle
        action={
          <button className="text-btn compact-plus" onClick={() => open({ kind: "workout" })}>
            <Plus size={17} />
            添加
          </button>
        }
      >
        训练记录
      </SectionTitle>
      {grouped.length > 0 ? (
        <div className="workout-groups">
          {grouped.map((g) => {
            const visible = expanded === g.name
            const max = Math.max(...history.filter((w) => similar(w.name, g.name)).map((w) => w.kg || 0), 0)
            const best = g.max && max && g.max > max
            return (
              <div className="group" key={g.name}>
                <button
                  className="workout-row"
                  aria-expanded={visible}
                  onClick={() => setExpanded(visible ? "" : g.name)}
                >
                  <span className="lift-icon">
                    <Dumbbell size={21} />
                  </span>
                  <span className="row-main">
                    <strong>
                      {g.name}
                      {!!best && (
                        <span className="pr">
                          <Trophy size={13} />
                          新高
                        </span>
                      )}
                    </strong>
                    <small>
                      {g.sets} 组 ·{" "}
                      {g.entries[0].reps === null
                        ? "未记次数"
                        : `最近一组 ${g.entries[0].reps} ${g.entries[0].unit}`}
                    </small>
                  </span>
                  <span className="row-amount">
                    {g.max === null ? (
                      "未记重量"
                    ) : g.max === 0 ? (
                      "自重"
                    ) : (
                      <>
                        <small>最大 </small>
                        {pretty(g.max, 2)} <small>kg</small>
                      </>
                    )}
                  </span>
                  <ChevronDown size={17} className={visible ? "rotated" : ""} />
                </button>
                {visible && (
                  <div className="group-details">
                    {g.entries.map((e) => (
                      <button
                        key={e.id}
                        className="line-button"
                        onClick={() => open({ kind: "workout", entry: e })}
                      >
                        <small>{timeOf(e.created)}</small>
                        <span>{formatSet(e)}</span>
                        <SquarePen size={16} />
                      </button>
                    ))}
                    <button
                      className="text-btn"
                      onClick={() => open({ kind: "workout", initial: setFrom(g.entries[0]) })}
                    >
                      <Plus size={17} />
                      再记一组
                    </button>
                  </div>
                )}
              </div>
            )
          })}
        </div>
      ) : (
        <div className="empty-log">
          <div className="log-placeholder">
            <Dumbbell size={36} strokeWidth={1.65} />
          </div>
          <div>
            <h3>{date === today ? "今天还没有训练记录" : "这天没有训练记录"}</h3>
            <p>
              {day?.exercises.length
                ? "按计划开始，完成的组数会同步显示在这里。"
                : "记下第一组，就能在这里查看最大重量和组数。"}
            </p>
          </div>
        </div>
      )}
      {recent.length > 0 && !training.length && (
        <div className="recent-line">
          <span>最近练过</span>
          {recent.map((g) => (
            <button
              className="chip"
              onClick={() => open({ kind: "workout", initial: setFrom(g.entries[0]) })}
              key={g.name}
            >
              {g.name}
            </button>
          ))}
        </div>
      )}
    </section>
  )
}
export function Today() {
  return (
    <div className="today-grid">
      <div className="home-training">
        <Hero />
        <QuickActions />
        <TrainingLog />
      </div>
      <div className="home-nutrition">
        <NutritionCard />
        <Supplements />
      </div>
    </div>
  )
}
function validation(set: SetInput) {
  if (!set.name.trim() || set.name.length > 80) return "请填写动作名称"
  if (set.kg !== null && !(set.kg >= 0 && set.kg <= 2000)) return "请检查重量"
  if (set.kg === null && set.reps === null) return "请至少输入重量或次数"
  if (!Number.isInteger(set.sets) || set.sets <= 0 || set.sets > 100) return "请填写 1 至 100 的组数"
  if (set.reps !== null && (!Number.isInteger(set.reps) || set.reps < 1 || set.reps > 86400))
    return "请检查次数或时长"
  return ""
}
export function WorkoutPanel({
  entry,
  initial,
  draft,
  dayId,
  initialDate,
}: {
  entry?: Workout
  initial?: SetInput
  draft?: string
  dayId?: string
  initialDate?: string
}) {
  const { save, close, entries, date, remove, setDate, today } = useApp()
  const chosen = entry || initial || blank
  const [name, setName] = useState(chosen.name || draft || "")
  const [kg, kgSet] = useState(chosen.kg?.toString() || "")
  const [sets, setsSet] = useState(String(chosen.sets))
  const [reps, repsSet] = useState(chosen.reps?.toString() || "")
  const [unit, setUnit] = useState(chosen.unit)
  const [when, setWhen] = useState(entry?.date || initialDate || date)
  const [manualError, err] = useState("")
  const [searching, setSearching] = useState(!chosen.name)
  const workouts = useMemo(() => byKind(entries, "workout"), [entries])
  const last = lastOf(name, workouts)
  const names = [...new Set([...workouts.slice(0, 50).map((w) => w.name), ...guides.map((g) => g.name)])]
  const options = names
    .filter((n) =>
      (guideFor(n)?.aliases || [n]).some((alias) => alias.toLowerCase().includes(name.trim().toLowerCase())),
    )
    .slice(0, 8)
  const set: { [K in keyof SetInput]: SetInput[K] } = {
    name: name.trim(),
    kg: kg ? Number(kg) : null,
    sets: Number(sets),
    reps: reps ? Number(reps) : null,
    unit,
    planItem: similar(name, chosen.name) ? chosen.planItem : undefined,
  }
  const submit = async () => {
    const invalid = validation(set)
    if (invalid) {
      err(invalid)
      return
    }
    if (!validDay(when) || when > today) {
      err("请选择今天或更早的日期")
      return
    }
    const workout = entry ? { ...entry, ...set, date: when } : makeWorkout(set, when)
    const patches: { entry: Entry }[] = [{ entry: workout }]
    if (dayId)
      patches.push({
        entry: { kind: "session", day: dayId, id: "session:" + when, date: when, created: Date.now() },
      })
    if (await save(patches, set.name + " · " + formatSet(set), true)) {
      setDate(when)
      close()
    }
  }
  function choose(n: string) {
    setName(n)
    setSearching(false)
    if (!entry && !initial) {
      const w = lastOf(n, workouts)
      kgSet(w?.kg?.toString() || (guideFor(n)?.body ? "0" : ""))
      repsSet(w?.reps?.toString() || "")
      setUnit(w?.unit || (n === "平板支撑" ? "秒" : "次"))
    }
  }
  const guide = guideFor(name)
  return (
    <Panel
      title={entry ? "编辑训练" : "记录训练"}
      footer={<Submit onClick={submit}>{entry ? "保存修改" : "保存训练"}</Submit>}
    >
      <div className="stack">
        <label className="field">
          <span>动作</span>
          <input
            value={name}
            onChange={(e) => {
              setName(e.target.value)
              setSearching(true)
            }}
            onFocus={() => setSearching(true)}
            maxLength={80}
            placeholder="搜索动作，或输入自定义名称"
          />
        </label>
        {searching && !!options.length && (
          <div className="chips">
            {options.map((n) => (
              <button className="chip" onClick={() => choose(n)} key={n}>
                {n}
              </button>
            ))}
          </div>
        )}
        {last && !entry && (
          <button
            className="info-line"
            onClick={() => {
              kgSet(last.kg?.toString() || "")
              repsSet(last.reps?.toString() || "")
              setUnit(last.unit)
            }}
          >
            <History size={17} />
            上次 {formatSet(last)} <b>沿用</b>
          </button>
        )}
        <Numeric value={kg} set={kgSet} label="重量" suffix="kg" step={2.5} placeholder="可留空" adjust />
        <div className="fields pair">
          <Numeric label="组数" value={sets} set={setsSet} integer adjust min={1} max={100} />
          <Numeric
            label={"每组" + (unit === "次" ? "次数" : unit + "数")}
            value={reps}
            set={repsSet}
            placeholder="可留空"
            integer
            adjust
          />
        </div>
        <Tabs options={units} value={unit} set={setUnit} label="记录单位" />
        <p className="subtle">自重动作填 0 kg，重量不明时留空。没有报次数也可单独记重量。</p>
        <DateField value={when} onChange={setWhen} />
        {guide && (
          <div className="soft-note">
            <strong>{guide.group} · 动作要点</strong>
            {guide.cue}
          </div>
        )}
        {entry && (
          <DeleteButton
            onClick={async () => {
              if (await remove(entry)) close()
            }}
          />
        )}
        <ErrorMsg message={manualError} />
      </div>
    </Panel>
  )
}
export function VoicePanel() {
  const { speech, save, close, date, today, open, todayRows, setDate, busy, setError } = useApp()
  const { state, start, stop } = speech
  const [input, change] = useState("")
  const [retry, setRetry] = useState(false)
  const handled = useRef(0)
  const last = byKind(todayRows, "workout")[0]
  const active = state.status === "listening" || state.status === "processing"
  const result = parseWorkout(input, date, last, today)
  const valid = result.items.length > 0 && !result.items.some((w) => validation(w))
  const saveText = async (value: string) => {
    const parsed = parseWorkout(value, date, last, today)
    if (!parsed.items.length || parsed.items.some((w) => validation(w))) {
      setError("请核对动作、重量和组次")
      return
    }
    const items = workoutsFromSpeech(parsed).map((entry) => ({ entry }))
    const message =
      items.length === 1
        ? `${items[0].entry.name} · ${formatSet(items[0].entry)}`
        : `${shortDate(parsed.date)} 已记录 ${items.length} 条训练`
    if (await save(items, message, true)) {
      setDate(parsed.date)
      close()
    } else setRetry(true)
  }
  useEffect(() => {
    change(state.text)
    if (state.status !== "ready" || !state.auto || handled.current === state.token) return
    handled.current = state.token
    const parsed = parseWorkout(state.text, date, last, today)
    if (!parsed.review && parsed.items.length && !parsed.items.some((w) => validation(w)))
      void saveText(state.text)
  }, [state])
  const fallback = state.status === "fallback"
  return (
    <Panel
      title="语音记录"
      footer={
        !active && (
          <Submit disabled={!valid} onClick={() => saveText(input)}>
            {retry ? "重试保存" : "确认记录"}
          </Submit>
        )
      }
    >
      <div className="speech-input stack">
        <button
          className={"mic-disc" + (active ? " listening" : "")}
          aria-label={active ? "结束识别" : "重新说一次"}
          onClick={
            active
              ? stop
              : () => {
                  setError("")
                  start()
                }
          }
          disabled={busy}
        >
          {active ? <Square size={24} fill="currentColor" /> : <Mic size={32} />}
        </button>
        <div className="speech-label">
          <strong>
            {state.status === "processing"
              ? "正在识别…"
              : active
                ? "正在听，直接说出这一组"
                : fallback
                  ? "使用键盘听写，或点击重试"
                  : "核对这次记录"}
          </strong>
          <p>{state.reason || "例如「深蹲 100 公斤，5 组，每组 5 次」"}</p>
        </div>
        <textarea
          rows={result.items.length > 1 ? 3 : 2}
          value={input}
          readOnly={active}
          placeholder={active ? "说完后会自动记录…" : "输入，或点系统键盘上的麦克风听写"}
          aria-label="训练口述"
          onChange={(e) => {
            change(e.target.value)
            setError("")
          }}
          maxLength={500}
        />
        {input && !active && (
          <div className="speech-result">
            <strong>
              {shortDate(result.date)}
              {result.date === today ? " · 今天" : ""}
            </strong>
            {result.items.map((w, i) => (
              <div className="line" key={i}>
                <b>{w.name}</b>
                <span>{formatSet(w)}</span>
              </div>
            ))}
            {result.review && <p className="subtle">{result.review}。可直接修改上方文字。</p>}
          </div>
        )}
        {!active && (
          <div className="split">
            <button
              className="text-btn"
              onClick={() => {
                setError("")
                start()
              }}
            >
              <RotateCcw size={16} />
              重新说
            </button>
            {result.items.length <= 1 && (
              <button
                className="text-btn"
                onClick={() => open({ kind: "workout", initial: result.items[0], initialDate: result.date })}
              >
                <PencilLine size={16} />
                手动填写
              </button>
            )}
          </div>
        )}
        {active && <p className="subtle center">说完即可，也可以点方块结束。记录后可撤销。</p>}
      </div>
    </Panel>
  )
}
