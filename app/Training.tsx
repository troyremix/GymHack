"use client"
import { useLayoutEffect, useMemo, useRef, useState } from "react"
import {
  Camera,
  ChevronDown,
  ChevronRight,
  ClipboardPaste,
  Dumbbell,
  History,
  ListChecks,
  Keyboard,
  PencilLine,
  Plus,
  Sun,
  Trophy,
  Undo2,
} from "lucide-react"
import { pretty, shortDate, timeOf, validDay } from "../lib/date"
import { revisionsByKey } from "../lib/bests"
import { WorkoutRows } from "./WorkoutRows"
import { PersonalBests } from "./PersonalBests"
import {
  assistedLift,
  exerciseKey,
  guideFor,
  guides,
  similar,
  exerciseNames,
  preferredName,
} from "../lib/exercises"
import { benchmarksOf, byKind, makeWorkout, type SetInput, type Workout, units } from "../lib/model"
import { formatSet, groupSets } from "../lib/workout-text"
import { inputEntries, interpret } from "../lib/training-input"
import { sameWorkout, type Patch } from "../lib/journal"
import {
  records,
  volume,
  sessionFor,
  restSeconds,
  forSet,
  nextUp,
  progression,
  plannedSet,
} from "../lib/training"
import { RestStrip } from "./rest"
import { progress } from "../lib/plan"
import {
  Panel,
  DateField,
  DeleteButton,
  ErrorMsg,
  Numeric,
  SectionTitle,
  SetTrack,
  Submit,
  Tabs,
  useApp,
} from "./shared"
import { NutritionCard, Supplements } from "./Nutrition"

const blank: SetInput = { name: "", kg: null, sets: 1, reps: null, unit: "次" }
function lastOf(name: string, history: Workout[]) {
  return history.find((e) => !e.warmup && similar(name, e.name))
}
function setFrom(w: Workout, groupName: string): SetInput {
  return { name: preferredName(w.name, groupName), sets: 1, kg: w.kg, reps: w.reps, unit: w.unit }
}
function Hero() {
  const { open, date, today, todayRows, day } = useApp()
  const workouts = byKind(todayRows, "workout")
  const n = workouts.reduce((n, w) => n + w.sets, 0)
  const isToday = date === today
  const report = day?.exercises.length ? progress(day, workouts) : null
  const primary = report && day ? day.title : n ? `已练 ${n} 组` : isToday ? "今天练什么？" : "补记训练"
  return (
    <section className="training-hero">
      <div className="hero-content">
        <div className="hero-top">
          <Sun size={17} strokeWidth={2.2} />
          {isToday ? "今日训练" : "训练日志"}
          {report && n > report.done && <span>已练 {n} 组</span>}
        </div>
        <h1 title={primary} className={primary.length > 8 ? "long-title" : undefined}>
          {primary}
        </h1>
        {report ? (
          <div className="hero-report">
            <span>
              <b>{report.done}</b> / {report.total} 组
            </span>
            <SetTrack done={report.done} total={report.total} />
          </div>
        ) : (
          <p>
            {workouts.length
              ? `${groupSets(workouts).length} 个动作 · 最近 ${timeOf(workouts[0].created)}`
              : "试试输入「卧推 60×8」"}
          </p>
        )}
        <div className="hero-actions">
          <button className="btn primary quick-workout-btn" onClick={() => open({ kind: "quickWorkout" })}>
            <Keyboard size={22} />
            文字快记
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
  const { open, days, day, go, todayRows, date, entries } = useApp()
  const upcoming = nextUp(day, byKind(todayRows, "workout"))
  if (day && upcoming) {
    const { next, number } = upcoming
    const initial = plannedSet(next, number - 1, date, byKind(entries, "workout"))
    const load = initial.kg === 0 ? "自重" : initial.kg !== null ? pretty(initial.kg, 2) : null
    return (
      <div className="next-line">
        <button
          className="next-set"
          aria-label={"记录下一组 " + next.name}
          aria-describedby="next-prescription"
          onClick={() => open({ kind: "workout", initial, dayId: day.id })}
        >
          <span className="next-tag">下一组</span>
          <span className="next-move">
            <strong>{next.name}</strong>
            <small>
              <span className="next-prefix">下一组 </span>
              {number} / {next.sets} 组
            </small>
          </span>
          <span className="next-load" id="next-prescription">
            {load && (
              <span>
                <b>{load}</b>
                {!!initial.kg && " kg"}
              </span>
            )}
            {initial.reps !== null && (
              <span>
                {load ? " × " : ""}
                {initial.reps}
                {!load || initial.unit !== "次" ? " " + initial.unit : ""}
              </span>
            )}
          </span>
          <span className="next-add">
            <Plus size={19} />
          </span>
        </button>
        <button className="next-camera" aria-label="体态打卡" onClick={() => open({ kind: "photo" })}>
          <Camera size={20} />
        </button>
      </div>
    )
  }
  return (
    <div className="quick-actions">
      <button onClick={() => (days.length ? go("plan") : open({ kind: "planImport" }))}>
        <span className="quick-icon">
          {days.length ? <ListChecks size={23} /> : <ClipboardPaste size={22} />}
        </span>
        <div>
          <strong>{days.length ? "训练计划" : "导入计划"}</strong>
          <span>
            {day?.exercises.length ? "当日计划已完成" : days.length ? "查看动作指导" : "粘贴训练文本"}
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
  const baselines = benchmarksOf(entries)
  const grouped = groupSets(training, baselines)
  const revisions = revisionsByKey(entries, date)
  const history = byKind(entries, "workout").filter((w) => w.date < date)
  const recent = groupSets(history, baselines).slice(0, 4)
  const workVolume = volume(training)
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
        训练记录{workVolume > 0 && <small className="volume-tag">{pretty(workVolume)} kg</small>}
      </SectionTitle>
      {grouped.length > 0 ? (
        <div className="workout-groups">
          {grouped.map((g) => {
            const visible = expanded === g.name
            const stats = records(
              g.entries,
              history.filter((w) => similar(w.name, g.name)),
              baselines.find((item) => item.date <= date && similar(item.name, g.name)),
              revisions.get(exerciseKey(g.name)),
            )
            const best = stats.reasons.length > 0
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
                          {stats.reasons.includes("辅助更少") ? "辅助更少" : "新高"}
                        </span>
                      )}
                    </strong>
                    <small>
                      {g.sets} 组 ·{" "}
                      {g.entries[0].reps === null ? (
                        "未记次数"
                      ) : (
                        <span>
                          最近一组 {g.entries[0].reps} {g.entries[0].unit}
                        </span>
                      )}
                    </small>
                  </span>
                  <span className="row-amount">
                    {g.max === null ? (
                      g.entries.every((w) => w.warmup) ? (
                        "热身"
                      ) : g.entries.every((w) => w.unit !== "次") ? (
                        "计时"
                      ) : (
                        "未记重量"
                      )
                    ) : g.max === 0 ? (
                      "自重"
                    ) : (
                      <>
                        <small>{assistedLift(g.name) ? "最少辅助 " : "最大 "}</small>
                        {pretty(g.max, 2)} <small>kg</small>
                      </>
                    )}
                  </span>
                  <ChevronDown size={17} className={visible ? "rotated" : ""} />
                </button>
                {visible && (
                  <div className="group-details">
                    {(!!stats.volume || best) && (
                      <p className="set-stats">
                        {!!stats.volume && "容量 " + pretty(stats.volume) + " kg"}
                        {stats.estimate ? " · 预估 1RM " + pretty(stats.estimate) + " kg" : ""}
                        {stats.reasons.length > 0 && <b>{stats.reasons.join(" · ")}</b>}
                      </p>
                    )}
                    <WorkoutRows entries={g.entries} />
                    <button
                      className="text-btn"
                      onClick={() => open({ kind: "workout", initial: setFrom(g.entries[0], g.name) })}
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
              onClick={() => open({ kind: "workout", initial: setFrom(g.entries[0], g.name) })}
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
        <RestStrip />
        <PersonalBests />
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
// A grouped log is corrected by updating its count and inserting only the corrected last set.
function correctionPatches(saved: Workout[], original?: Workout): Patch[] {
  return saved.map((entry) => ({ entry, expectedWorkout: original?.id === entry.id ? original : undefined }))
}

export function WorkoutPanel({
  entry,
  correctLast,
  initial,
  draft,
  dayId,
  initialDate,
}: {
  entry?: Workout
  correctLast?: Workout
  initial?: SetInput
  draft?: string
  dayId?: string
  initialDate?: string
}) {
  const { save, close, entries, date, remove, setDate, today, day } = useApp()
  const chosen = entry || initial || blank
  const editing = !!entry || !!correctLast
  const baselines = benchmarksOf(entries)
  const [name, setName] = useState(() => preferredName(chosen.name || draft || "", baselines))
  const [kg, kgSet] = useState(chosen.kg?.toString() || "")
  const [sets, setsSet] = useState(String(chosen.sets))
  const [reps, repsSet] = useState(chosen.reps?.toString() || "")
  const [unit, setUnit] = useState(chosen.unit)
  const [warmup, warm] = useState(!!chosen.warmup)
  const [when, setWhen] = useState(entry?.date || initialDate || date)
  const [manualError, err] = useState("")
  const [searching, setSearching] = useState(!chosen.name)
  const workouts = useMemo(() => byKind(entries, "workout"), [entries])
  const last = lastOf(
    name,
    workouts.filter((w) => w.date <= when),
  )
  const planned =
    day?.exercises.find((e) => e.id === chosen.planItem && similar(e.name, name)) ||
    day?.exercises.find((e) => similar(e.name, name))
  const goal = planned && progression(planned, when, workouts)
  const benchmark = baselines.find((b) => similar(b.name, name))
  const recent = workouts.slice(0, 50)
  const query = name.trim()
  const names = [...recent, ...baselines, ...guides].map((w) =>
    preferredName(w.name, query, recent, baselines),
  )
  const shown = new Set<string>()
  const options = names
    .filter((n) =>
      [n, ...(guideFor(n)?.aliases || [])].some((alias) => alias.toLowerCase().includes(query.toLowerCase())),
    )
    .filter((n) => {
      const key = exerciseKey(n)
      if (shown.has(key)) return false
      shown.add(key)
      return true
    })
    .slice(0, 8)
  const set: { [K in keyof SetInput]: SetInput[K] } = {
    name: name.trim(),
    kg: kg ? Number(kg) : null,
    sets: Number(sets),
    reps: reps ? Number(reps) : null,
    unit,
    warmup: warmup || undefined,
    planItem: when === (entry?.date || date) && similar(name, chosen.name) ? chosen.planItem : undefined,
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
    const patches: Patch[] = correctLast
      ? correctionPatches(
          inputEntries({ date: when, items: [set], review: "", edit: correctLast }),
          correctLast,
        )
      : [{ entry: entry ? { ...entry, ...set, date: when } : makeWorkout(set, when), expectedWorkout: entry }]
    if (dayId)
      patches.push({
        entry: sessionFor(
          when,
          dayId,
          byKind(entries, "session").find((s) => s.date === when),
        ),
      })
    if (
      await save(
        patches,
        (correctLast ? "已改上一组 · " : "") + set.name + " · " + formatSet(set),
        true,
        correctLast ? false : undefined,
      )
    ) {
      setDate(when)
      close()
    }
  }
  function choose(n: string) {
    setName(n)
    setSearching(false)
    if (!editing && (!initial || !similar(n, initial.name))) {
      const w = lastOf(n, workouts)
      kgSet(w?.kg?.toString() || (guideFor(n)?.body ? "0" : ""))
      repsSet(w?.reps?.toString() || "")
      setUnit(w?.unit || (n === "平板支撑" ? "秒" : "次"))
    }
  }
  const guide = guideFor(name)
  return (
    <Panel
      title={correctLast ? "修改上一组" : entry ? "编辑训练" : "记录训练"}
      footer={<Submit onClick={submit}>{editing ? "保存修改" : "保存训练"}</Submit>}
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
        {last && !editing && (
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
        {goal && !editing && !warmup && (
          <p className="set-advice">
            上次 {goal.last} · {goal.goal}
          </p>
        )}
        <Numeric
          value={kg}
          set={kgSet}
          label={assistedLift(name) ? "辅助重量" : benchmark?.perHand ? "单只重量" : "重量"}
          suffix="kg"
          step={2.5}
          placeholder="可留空"
          adjust
        />
        {correctLast && correctLast.sets > 1 && (
          <p className="subtle">只修改最后一组，其余 {correctLast.sets - 1} 组保持原样。</p>
        )}
        <div className={correctLast ? "fields" : "fields pair"}>
          {!correctLast && (
            <Numeric label="组数" value={sets} set={setsSet} integer adjust min={1} max={100} />
          )}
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
        <label className="checkbox">
          <input type="checkbox" checked={warmup} onChange={(e) => warm(e.target.checked)} />
          热身组
        </label>
        <p className="subtle">
          {warmup ? "热身不计入计划进度或加重建议。" : "自重填 0 kg，重量不明可留空。"}
        </p>
        {!correctLast && <DateField value={when} onChange={setWhen} />}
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
export function QuickWorkoutPanel() {
  const {
    save,
    close,
    date,
    today,
    open,
    entries,
    todayRows,
    setDate,
    busy,
    setError,
    day,
    showSwaps,
    trainingUndo,
    rest,
  } = useApp()
  const [input, change] = useState("")
  const [original, remember] = useState<string>()
  const updateDraft = (text: string, before?: string) => {
    change(text)
    remember(before)
    setError("")
  }
  const field = useRef<HTMLTextAreaElement>(null)
  useLayoutEffect(() => {
    const el = field.current
    const panel = el?.closest("dialog")
    if (!el || !panel) return
    el.focus({ preventScroll: true })
    // iOS can shrink just the visual viewport while the keyboard is open.
    const viewport = window.visualViewport
    if (!viewport) return
    const fit = () => {
      const offset = Math.max(0, window.innerHeight - viewport.height - viewport.offsetTop)
      panel.toggleAttribute("data-quick-compact", viewport.height < 460)
      panel.style.setProperty("--quick-height", viewport.height + "px")
      panel.style.setProperty("--quick-bottom", offset + "px")
    }
    fit()
    viewport.addEventListener("resize", fit)
    viewport.addEventListener("scroll", fit)
    return () => {
      viewport.removeEventListener("resize", fit)
      viewport.removeEventListener("scroll", fit)
    }
  }, [])
  const baselines = useMemo(() => benchmarksOf(entries), [entries])
  const personal = useMemo(() => baselines.map((b) => b.name), [baselines])
  const rows = byKind(todayRows, "workout")
  const last = rows[0]
  const label = (name: string) => preferredName(name, rows, baselines)
  const value = input.trim()
  const result = interpret(value, date, rows, today, Date.now(), personal)
  const undo =
    last &&
    trainingUndo?.workouts.at(-1)?.id === last.id &&
    trainingUndo.workouts.every((w) =>
      sameWorkout(
        rows.find((r) => r.id === w.id),
        w,
      ),
    )
      ? trainingUndo
      : null
  const next = nextUp(day, rows)?.next
  const occupied = day && /被占|占着|有人(?!帮|扶|保护)|没空|用不了|占用/.test(value)
  const name = occupied && value.match(exerciseNames(personal))?.[0]
  const swap = !result.undo && occupied && (name ? day.exercises.find((e) => similar(e.name, name)) : next)
  const switchTo = result.context && last && next && !similar(last.name, next.name) ? next : null
  const review = [
    result.review,
    switchTo && "计划下一项是" + switchTo.name + "，请确认继续" + label(last.name),
    result.restOnly && (!last || last.warmup || date !== today) && "今天还没有可以开始计时的正式组",
  ]
    .filter(Boolean)
    .join("。")
  const target = result.undo?.target
  const canUndo =
    !!undo &&
    (!target ||
      (undo.workouts.length === 1 &&
        similar(target.name, last.name) &&
        target.kg === last.kg &&
        target.reps === last.reps &&
        target.unit === last.unit &&
        target.sets === last.sets &&
        !!target.warmup === !!last.warmup))
  const invalid = result.items.map(validation).find(Boolean)
  const valid =
    !!value &&
    (result.undo
      ? canUndo
      : result.restOnly
        ? !!result.rest && !review
        : !!swap || (result.items.length > 0 && !invalid))
  const submit = async () => {
    if (!valid || busy) return
    if (result.undo) {
      if (undo && (await undo.revert())) close()
      else setError("撤销失败，请在训练记录中核对")
      return
    }
    if (result.restOnly && result.rest && last) {
      rest.start(last, result.rest)
      close()
      return
    }
    if (swap) {
      showSwaps(swap.id)
      return
    }
    const saved = inputEntries(result)
    if (!result.edit && result.date === date && day) {
      const prior = [...rows]
      for (const w of saved) {
        const done = progress(day, prior)
        const match = day.exercises.find(
          (ex) => similar(w.name, ex.name) && (done.counts.get(ex.id) || 0) < ex.sets,
        )
        if (match && w.sets <= match.sets - (done.counts.get(match.id) || 0)) w.planItem = match.id
        prior.push(w)
      }
    }
    const row = saved.at(-1)!
    const message = result.edit
      ? "已改上一组 · " + label(row.name) + " · " + formatSet(row)
      : saved.length === 1
        ? label(row.name) + " · " + formatSet(row)
        : shortDate(result.date) + " 已记录 " + saved.length + " 条训练"
    const timed =
      !result.edit &&
      !/补记|补录/.test(value) &&
      !row.warmup &&
      saved.length === 1 &&
      row.sets === 1 &&
      result.date === today
    const seconds = timed
      ? result.rest || restSeconds(forSet(day, row)?.note) || restSeconds(day?.note) || 90
      : false
    if (await save(correctionPatches(saved, result.edit), message, true, seconds)) {
      setDate(result.date)
      close()
    }
  }
  const actionLabel = () => {
    if (result.undo) return "确认撤销"
    if (result.restOnly) return "开始休息"
    if (swap) return "查看替代动作"
    if (result.edit) return "修改上一组"
    if (result.context && last?.warmup && !result.items[0]?.warmup) return "确认记为正式组"
    if (switchTo) return "继续" + label(last.name)
    return "确认记录"
  }
  return (
    <Panel
      title="文字快记"
      footer={
        <div className="quick-controls">
          {!result.undo && !result.restOnly && !swap && result.items.length <= 1 && (
            <button
              className="text-btn"
              disabled={busy}
              onClick={() =>
                open({
                  kind: "workout",
                  correctLast: result.edit,
                  initial: result.items[0] ?? (result.edit && { ...result.edit, sets: 1 }),
                  initialDate: result.date,
                })
              }
            >
              <PencilLine size={16} />
              手动填写
            </button>
          )}
          <Submit disabled={!valid} onClick={submit}>
            {actionLabel()}
          </Submit>
        </div>
      }
    >
      <div className="quick-entry stack">
        <textarea
          ref={field}
          rows={2}
          value={input}
          aria-label="训练内容"
          placeholder="输入训练，如卧推 60×8"
          autoCorrect="off"
          spellCheck={false}
          autoCapitalize="none"
          maxLength={500}
          onChange={(e) => updateDraft(e.target.value)}
        />
        {!value ? (
          <div className="quick-guide">
            <p>
              <b>卧推 60 8</b>
              <span>60 kg × 1 组 × 8 次</span>
            </p>
            <p>
              <b>卧推 60 3 8</b>
              <span>60 kg × 3 组 × 8 次</span>
            </p>
            {last && <small>上组是{label(last.name)}，可直接输入「8次」或「上一组改成7次」。</small>}
          </div>
        ) : (
          <div className="quick-result" aria-live="polite" aria-atomic="true">
            <div className="quick-summary">
              <span>
                {swap ? "器械被占 · " : result.edit ? "修改上一组 · " : ""}
                {shortDate(result.date)}
                {result.date === today ? " · 今天" : ""}
              </span>
              {original !== undefined ? (
                <button
                  type="button"
                  className="text-btn"
                  disabled={busy}
                  onClick={() => updateDraft(original)}
                >
                  <Undo2 size={15} />
                  还原输入
                </button>
              ) : !swap && result.items.length > 1 ? (
                <b>共 {result.items.reduce((sum, w) => sum + w.sets, 0)} 组</b>
              ) : null}
            </div>
            {!swap &&
              result.items.map((w, i) => (
                <div className="line" key={i}>
                  <b>
                    {label(w.name)}
                    {w.warmup ? " · 热身" : ""}
                  </b>
                  <span>{formatSet(w)}</span>
                </div>
              ))}
            {result.undo ? (
              <p>{canUndo ? "待撤销 · " + undo?.message : "没有匹配的可撤销记录，未更改训练。"}</p>
            ) : swap ? (
              <p>{swap.name} · 可调整顺序或换一个动作</p>
            ) : (
              <>
                {result.choice && !invalid && (
                  <div className="quick-choice" role="group" aria-label={result.choice.hint}>
                    <span>{result.choice.hint}</span>
                    <div>
                      {result.choice.options.map((option) => (
                        <button
                          type="button"
                          key={option.label}
                          disabled={busy}
                          onClick={() => updateDraft(option.text, input)}
                        >
                          {option.label}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
                {(invalid || review) && <p className="subtle">{invalid || review}</p>}
                {result.restOnly && !review && <p>休息 {result.rest} 秒，不新增训练组。</p>}
              </>
            )}
            {switchTo && result.items.length === 1 && (
              <button
                className="btn light"
                disabled={busy}
                onClick={() =>
                  open({
                    kind: "workout",
                    initial: {
                      ...result.items[0],
                      name: switchTo.name,
                      planItem: switchTo.id,
                      kg: null,
                      warmup: undefined,
                    },
                    initialDate: result.date,
                    dayId: day?.id,
                  })
                }
              >
                改记{switchTo.name}
              </button>
            )}
          </div>
        )}
      </div>
    </Panel>
  )
}
