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
  Sun,
  Trophy,
} from "lucide-react"
import { pretty, shortDate, timeOf, validDay } from "../lib/date"
import { PersonalBests } from "./PersonalBests"
import { assistedLift, exerciseKey, guideFor, guides, similar, exerciseNames } from "../lib/exercises"
import { benchmarksOf, byKind, makeWorkout, type SetInput, type Workout, units } from "../lib/model"
import { formatSet, groupSets } from "../lib/voice"
import { interpret, speechEntries, type Spoken } from "../lib/training-speech"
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
import { RestStrip, readBack } from "./rest"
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
function setFrom(w: Workout): SetInput {
  return { name: w.name, sets: 1, kg: w.kg, reps: w.reps, unit: w.unit }
}
function Hero() {
  const { open, speak, date, today, todayRows, day } = useApp()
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
              : "试说「卧推 80 公斤 8 次」"}
          </p>
        )}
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
  const { open, entries, todayRows, date, day, today, save } = useApp()
  const training = byKind(todayRows, "workout")
  const grouped = groupSets(training)
  const baselines = benchmarksOf(entries)
  const history = byKind(entries, "workout").filter((w) => w.date < date)
  const recent = groupSets(history).slice(0, 4)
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
            )
            const best = stats.reasons.length > 0
            const final = g.entries.find((w) => !w.warmup && w.unit === "次" && !!w.kg && !!w.reps)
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
                      {g.entries[0].reps === null
                        ? "未记次数"
                        : `最近一组 ${g.entries[0].reps} ${g.entries[0].unit}`}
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
                    {g.entries.map((e) => (
                      <button
                        key={e.id}
                        className="line-button"
                        onClick={() => open({ kind: "workout", entry: e })}
                      >
                        <small>{timeOf(e.created)}</small>
                        <span>
                          {e.warmup ? "热身 · " : ""}
                          {formatSet(e)}
                        </span>
                        <SquarePen size={16} />
                      </button>
                    ))}
                    {final && (
                      <button
                        className="text-btn reserve-btn"
                        aria-pressed={!!final.reserve}
                        onClick={() =>
                          save(
                            [{ entry: { ...final, reserve: !final.reserve } }],
                            final.reserve ? "已取消余力标记" : "下次会参考这次余力",
                            true,
                          )
                        }
                      >
                        {final.reserve ? "✓ " : ""}最后一组还有余力
                      </button>
                    )}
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
  const [name, setName] = useState(chosen.name || draft || "")
  const [kg, kgSet] = useState(chosen.kg?.toString() || "")
  const [sets, setsSet] = useState(String(chosen.sets))
  const [reps, repsSet] = useState(chosen.reps?.toString() || "")
  const [unit, setUnit] = useState(chosen.unit)
  const [warmup, warm] = useState(!!chosen.warmup)
  const [reserve, capacity] = useState(!!chosen.reserve)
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
  const baselines = benchmarksOf(entries)
  const benchmark = baselines.find((b) => similar(b.name, name))
  const names = [...workouts.slice(0, 50), ...baselines, ...guides].map((w) => w.name)
  const shown = new Set<string>()
  const options = names
    .filter((n) =>
      [n, ...(guideFor(n)?.aliases || [])].some((alias) =>
        alias.toLowerCase().includes(name.trim().toLowerCase()),
      ),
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
    reserve: (!warmup && reserve && !!kg && unit === "次") || undefined,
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
          speechEntries({ date: when, items: [set], review: "", edit: correctLast }),
          correctLast,
        )
      : [{ entry: entry ? { ...entry, ...set, date: when } : makeWorkout(set, when) }]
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
        <div className="inline-actions">
          <label className="checkbox">
            <input type="checkbox" checked={warmup} onChange={(e) => warm(e.target.checked)} />
            热身组
          </label>
          {!warmup && Number(kg) > 0 && unit === "次" && (
            <label className="checkbox">
              <input type="checkbox" checked={reserve} onChange={(e) => capacity(e.target.checked)} />
              还有余力
            </label>
          )}
        </div>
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
export function VoicePanel() {
  const {
    speech,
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
  const personal = benchmarksOf(entries).map((b) => b.name)
  const { state, start, stop } = speech
  const [input, change] = useState("")
  const [retry, setRetry] = useState(false)
  const handled = useRef(0)
  const rows = byKind(todayRows, "workout")
  const last = rows[0]
  const [loop, continuous] = useState(false)
  const [receipt, confirm] = useState("")
  const [correcting, setCorrecting] = useState<Workout | null>(null)
  const [amount, setAmount] = useState("")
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
  const active = state.status === "listening" || state.status === "processing"
  const action = (value: string) => {
    const parsed = interpret(value, date, rows, today, Date.now(), personal)
    if (parsed.context && last && next && !similar(last.name, next.name))
      parsed.review = [parsed.review, "计划下一项是" + next.name + "，请确认继续" + last.name]
        .filter(Boolean)
        .join("。")
    if (parsed.restOnly && (!last || last.warmup || date !== today))
      parsed.review = "今天还没有可以开始计时的正式组"
    return parsed
  }
  const occupied = (value: string) => {
    if (!day || !/(?:被占|占着|有人(?!帮|扶|保护)|没空|用不了|占用)/.test(value)) return
    const name = value.match(exerciseNames(personal))?.[0]
    return name ? day.exercises.find((e) => similar(e.name, name)) : nextUp(day, rows)?.next
  }
  const result = action(input)
  const swap = !result.undo && occupied(input)
  const switchTo = result.context && last && next && !similar(last.name, next.name) ? next : null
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
  const valid = result.undo
    ? canUndo
    : result.restOnly
      ? !!result.rest && !result.review
      : !!swap || (result.items.length > 0 && !result.items.some((w) => validation(w)))
  const retryListen = () => {
    setError("")
    setRetry(false)
    if (loop) window.speechSynthesis?.cancel()
    start()
  }
  useEffect(() => {
    if (loop) return () => window.speechSynthesis?.cancel()
  }, [loop])
  const revert = async () => {
    if (!canUndo || !undo || busy) return
    speech.reset()
    window.speechSynthesis?.cancel()
    setError("")
    if (await undo.revert()) {
      change("")
      confirm("已撤销")
      if (!loop) close()
    } else setError("撤销失败，请在训练记录中核对")
  }
  const saveText = async (value: string, correction?: Spoken) => {
    const parsed = correction ?? action(value)
    if (parsed.undo) return
    if (parsed.restOnly) {
      if (parsed.review || !parsed.rest || !last || last.warmup || date !== today) return
      rest.start(last, parsed.rest)
      if (loop) {
        confirm(last.name + " · " + formatSet(last))
        speech.reset()
        change("")
      } else close()
      return
    }
    const taken = !correction && occupied(value)
    if (taken) {
      showSwaps(taken.id)
      return
    }
    if (!parsed.items.length || parsed.items.some((w) => validation(w))) {
      setError("请核对动作、重量和组次")
      return
    }
    const saved = speechEntries(parsed)
    if (!parsed.edit && parsed.date === date && day) {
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
    const message = parsed.edit
      ? "已改上一组 · " + row.name + " · " + formatSet(row)
      : saved.length === 1
        ? row.name + " · " + formatSet(row)
        : shortDate(parsed.date) + " 已记录 " + saved.length + " 条训练"
    const timed =
      !parsed.edit &&
      !/补记|补录/.test(value) &&
      !row.warmup &&
      saved.length === 1 &&
      row.sets === 1 &&
      parsed.date === today
    const seconds = timed
      ? parsed.rest || restSeconds(forSet(day, row)?.note) || restSeconds(day?.note) || 90
      : false
    if (await save(correctionPatches(saved, parsed.edit), message, true, seconds)) {
      setDate(parsed.date)
      if (loop && parsed.date === today) {
        const count =
          rows.filter((w) => !w.warmup && similar(w.name, row.name)).reduce((n, w) => n + w.sets, 0) +
          (parsed.edit ? 0 : row.sets)
        const upcoming = nextUp(day, parsed.edit ? rows : [...saved, ...rows])
        const cue = upcoming && !similar(upcoming.next.name, row.name) ? "，接下来" + upcoming.next.name : ""
        const kg = row.kg === 0 ? "自重" : row.kg === null ? "" : pretty(row.kg, 2) + " kg"
        const reps = row.reps ? row.reps + row.unit : ""
        const unit = row.warmup ? "热身" : "第" + count + "组"
        const reserve = row.reserve ? "还有余力" : ""
        const detail = [row.name, kg, reps, unit, reserve].filter(Boolean).join("，")
        const summary = [row.name, [kg, reps].filter(Boolean).join(" × ")].filter(Boolean).join(" ")
        const single = parsed.edit || (saved.length === 1 && row.sets === 1)
        const heard = single
          ? (parsed.edit ? "已修改，" : "") + detail + (seconds ? "，休息" + seconds + "秒" + cue : "")
          : message
        confirm(
          single ? [parsed.edit && "已修改", summary, unit, reserve].filter(Boolean).join(" · ") : message,
        )
        setCorrecting(null)
        change("")
        speech.reset()
        readBack(heard)
      } else close()
    } else setRetry(true)
  }
  useEffect(() => {
    change(state.text)
    if (state.status !== "ready" || !state.auto || handled.current === state.token) return
    handled.current = state.token
    const parsed = action(state.text)
    if (
      !parsed.undo &&
      (occupied(state.text) ||
        (!parsed.review &&
          (parsed.restOnly || (parsed.items.length && !parsed.items.some((w) => validation(w))))))
    )
      void saveText(state.text)
  }, [state])
  const fallback = state.status === "fallback"
  const editLast = () => {
    if (!correcting || !sameWorkout(last, correcting)) {
      setError("上一组已变更，请重新核对")
      return
    }
    const set = {
      ...setFrom(correcting),
      reps: Number(amount),
      planItem: correcting.planItem,
      warmup: correcting.warmup,
    }
    void saveText("", { date: correcting.date, items: [set], edit: correcting, review: "" })
  }
  const undoLabel = undo && (undo.workouts.length > 1 || last.sets > 1) ? "撤销本次记录" : "撤销"
  const showReceipt = loop && receipt && !input && state.status === "idle"
  const actionLabel = () => {
    if (result.undo) return "确认撤销"
    if (result.restOnly) return "开始休息"
    if (retry) return "重试保存"
    if (swap) return "查看替代动作"
    if (result.edit) return "修改上一组"
    if (result.context && last?.warmup && !result.items[0]?.warmup) return "确认记为正式组"
    if (switchTo) return "继续" + last.name
    return "确认记录"
  }
  return (
    <Panel
      title="语音记录"
      footer={
        correcting ? (
          <Submit disabled={!Number(amount) || Number(amount) === correcting.reps} onClick={editLast}>
            保存修改
          </Submit>
        ) : (
          !active &&
          !showReceipt && (
            <Submit disabled={!valid} onClick={result.undo ? revert : () => saveText(input)}>
              {actionLabel()}
            </Submit>
          )
        )
      }
    >
      <div className="speech-input stack">
        {loop && (
          <RestStrip
            onTime={() => {
              if (receipt && !correcting && !active && !input && !busy && state.status === "idle")
                retryListen()
            }}
          />
        )}
        {correcting ? (
          <div className="speech-result">
            <strong>
              {correcting.name} · {correcting.sets > 1 ? "仅修改最后一组" : "修改上一组"}
            </strong>
            <Numeric
              label={correcting.unit === "次" ? "实际次数" : "实际时长"}
              suffix={correcting.unit}
              value={amount}
              set={setAmount}
              min={1}
              max={86400}
              integer
              adjust
            />
            <button
              className="text-btn"
              disabled={busy}
              onClick={() => {
                setCorrecting(null)
                setError("")
              }}
            >
              取消修改
            </button>
          </div>
        ) : (
          <>
            <button
              className={"mic-disc" + (active ? " listening" : "")}
              aria-label={active ? "结束识别" : "重新说一次"}
              onClick={active ? stop : retryListen}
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
                      : showReceipt
                        ? receipt
                        : "核对这次记录"}
              </strong>
              <p>
                {state.reason ||
                  (showReceipt
                    ? "点麦克风可随时继续"
                    : last
                      ? "可以说「这组七次」或「上一组改成七次」"
                      : "例如「深蹲 100 公斤，5 组，每组 5 次」")}
              </p>
            </div>
            {showReceipt && undo && (
              <div className="receipt-actions">
                <button
                  className="text-btn"
                  disabled={busy}
                  onClick={() => {
                    speech.reset()
                    window.speechSynthesis?.cancel()
                    setError("")
                    setAmount(last.reps?.toString() ?? "")
                    setCorrecting(last)
                  }}
                >
                  <SquarePen size={16} />
                  {last.unit === "次" ? "改次数" : "改时长"}
                </button>
                <button className="text-btn" disabled={busy} onClick={revert}>
                  <RotateCcw size={16} />
                  {undoLabel}
                </button>
              </div>
            )}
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
            {date === today && (
              <label className="checkbox loop-switch">
                <input type="checkbox" checked={loop} onChange={(e) => continuous(e.target.checked)} />
                连续跟练 · 播报后，休息结束自动听下一组
              </label>
            )}
            {input && !active && (
              <div className="speech-result">
                <strong>
                  {swap ? "器械被占 · " : result.edit ? "修改上一组 · " : ""}
                  {shortDate(result.date)}
                  {result.date === today ? " · 今天" : ""}
                </strong>
                {!swap &&
                  result.items.map((w, i) => (
                    <div className="line" key={i}>
                      <b>
                        {w.name}
                        {w.warmup ? " · 热身" : w.reserve ? " · 还有余力" : ""}
                      </b>
                      <span>{formatSet(w)}</span>
                    </div>
                  ))}
                {result.undo ? (
                  <p>{canUndo ? "待撤销 · " + undo?.message : "没有匹配的可撤销记录，未更改训练。"}</p>
                ) : !swap && result.review ? (
                  <p className="subtle">{result.review}。可直接修改上方文字。</p>
                ) : (
                  result.restOnly && <p>休息 {result.rest} 秒，不新增训练组。</p>
                )}
                {switchTo && result.items.length === 1 && (
                  <button
                    className="btn light"
                    onClick={() =>
                      open({
                        kind: "workout",
                        initial: {
                          ...result.items[0],
                          name: switchTo.name,
                          planItem: switchTo.id,
                          kg: null,
                          reserve: undefined,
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
            {!active && (
              <div className="split">
                <button className="text-btn" onClick={retryListen}>
                  <RotateCcw size={16} />
                  重新说
                </button>
                {!result.undo && !result.restOnly && result.items.length <= 1 && (
                  <button
                    className="text-btn"
                    onClick={() =>
                      open({
                        kind: "workout",
                        correctLast: result.edit,
                        initial: result.items[0],
                        initialDate: result.date,
                      })
                    }
                  >
                    <PencilLine size={16} />
                    手动填写
                  </button>
                )}
              </div>
            )}
            {active && <p className="subtle center">说完即可，也可以点方块结束。记录后可撤销。</p>}
          </>
        )}
      </div>
    </Panel>
  )
}
