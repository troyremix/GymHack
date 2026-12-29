"use client"
import { useState, useMemo, useEffect, useRef } from "react"
import {
  Check,
  ChevronDown,
  ClipboardPaste,
  FileText,
  Keyboard,
  Plus,
  BookOpen,
  CircleCheck,
  CalendarDays,
} from "lucide-react"
import { base, byKind, type Exercise } from "../lib/model"
import { parsePlan, planText, reusePlanIds, samplePlan, progress, prescription } from "../lib/plan"
import { guideFor } from "../lib/exercises"
import {
  alternatives,
  modifySession,
  sessionFor,
  progression,
  sessionDay,
  nextUp,
  plannedSet,
} from "../lib/training"
import { RestStrip } from "./rest"
import { shortDate } from "../lib/date"
import { Panel, PageHeading, DateCaption, SetTrack, Submit, DeleteButton, useApp, ErrorMsg } from "./shared"

export function PlanImport() {
  const { save, close, days, go, setError, entries, remove } = useApp()
  const [input, change] = useState("")
  const [issue, setIssue] = useState("")
  const parsed = useMemo(() => parsePlan(input), [input])
  const count = parsed.days.reduce((a, d) => a + d.exercises.length, 0)
  const tooMuch = parsed.days.length > 90 || parsed.days.some((d) => d.exercises.length > 80)
  const old = byKind(entries, "plan")[0]
  const onSave = async () => {
    if (tooMuch || !count) return
    const patch = {
      entry: { ...base(undefined, "plan"), kind: "plan" as const, days: reusePlanIds(parsed.days, days) },
    }
    if (await save([patch], `已导入 ${parsed.days.length} 天 · ${count} 个动作`, true)) {
      close()
      go("plan")
    }
  }
  const paste = async () => {
    try {
      const text = await navigator.clipboard.readText()
      if (!text.trim()) throw new Error()
      change(text.slice(0, 40000))
      setIssue(text.length > 40000 ? "内容超过四万字，请分段粘贴" : "")
    } catch {
      setIssue("请长按上方输入框，选择「粘贴」")
    }
  }
  return (
    <Panel
      title={days.length ? "更新训练计划" : "导入训练计划"}
      wide
      footer={
        <Submit disabled={!count || tooMuch} onClick={onSave}>
          {old ? "替换当前计划" : "保存训练计划"}
          {count > 0 ? ` · ${count} 个动作` : ""}
        </Submit>
      }
    >
      <div className="stack">
        <p className="muted">粘贴 AI 生成的计划、清单或 Markdown 表格。建议按天分段，每行一个动作。</p>
        <textarea
          className="plan-text"
          aria-label="训练计划文本"
          rows={7}
          maxLength={40000}
          value={input}
          placeholder={
            "周一 · 上肢\n杠铃卧推 4 × 8，休息 90 秒\n哑铃划船 3 组，每组 10 次\n\n周三 · 下肢\n深蹲 5 × 5"
          }
          onChange={(e) => {
            change(e.target.value)
            setIssue("")
            setError("")
          }}
        />
        <div className="split">
          <button className="text-btn" onClick={paste}>
            <ClipboardPaste size={18} />
            粘贴
          </button>
          {days.length > 0 && (
            <button className="text-btn" onClick={() => change(planText(days))}>
              编辑现有计划
            </button>
          )}
          <button
            className="text-btn"
            onClick={() => {
              change(samplePlan)
              setIssue("")
            }}
          >
            填入示例
          </button>
        </div>
        <ErrorMsg message={issue || (tooMuch ? "计划太长，请减少训练日或动作数量" : "")} />
        {input.trim() && (
          <div className="stack">
            <strong>导入预览 · {parsed.days.length} 天</strong>
            {parsed.days.map((d) => (
              <div className="preview-day" key={d.id}>
                <h3>{d.title}</h3>
                {d.note && <p>{d.note}</p>}
                {d.exercises.map((e) => (
                  <div key={e.id} className="preview-item">
                    <div className="line">
                      <b>{e.name}</b>
                      <span>{prescription(e)}</span>
                    </div>
                    {e.note && <small>{e.note}</small>}
                  </div>
                ))}
              </div>
            ))}
            {!count && <p className="subtle">还没有识别到动作。试试「卧推 3×8」这样的写法。</p>}
            {!!parsed.skipped.length && (
              <div className="soft-note warning">
                <strong>有 {parsed.skipped.length} 行未被识别</strong>以下内容不会导入，请检查上面的原文。
                <ul>
                  {parsed.skipped.map((s, i) => (
                    <li key={i}>{s}</li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}
        {old && <p className="subtle">这里保存一份当前计划。更新会替换原计划，已记录的训练会保留。</p>}
        {old && (
          <DeleteButton
            label="移除计划"
            onClick={async () => {
              if (await remove(old, "已移除训练计划")) close()
            }}
          />
        )}
      </div>
    </Panel>
  )
}

function EmptyPlan() {
  const { open } = useApp()
  return (
    <div className="plan-empty">
      <section className="plan-invite">
        <span className="equipment dumbbell" aria-hidden="true" />
        <h2>把训练计划贴进来</h2>
        <p>按训练日整理动作、组数和次数。练完一组可以点「文字快记」，直接输入实际重量和次数。</p>
        <button className="btn primary large" onClick={() => open({ kind: "planImport" })}>
          <ClipboardPaste size={19} />
          粘贴计划
        </button>
      </section>
      <section className="surface example-plan">
        <div className="eyebrow">
          <FileText size={17} />
          可识别的格式示例
        </div>
        <p>周一 · 上肢训练</p>
        <div className="line">
          <strong>杠铃卧推</strong>
          <span>4组 × 6–8次</span>
        </div>
        <div className="line">
          <strong>坐姿划船</strong>
          <span>3组 × 10次</span>
        </div>
        <p>周三 · 下肢训练</p>
        <div className="line">
          <strong>深蹲</strong>
          <span>5 × 5</span>
        </div>
        <div className="line">
          <strong>罗马尼亚硬拉</strong>
          <span>3 × 8</span>
        </div>
        <p className="subtle">支持普通文本、Markdown 表格和动作说明。</p>
      </section>
    </div>
  )
}
function ExerciseRow({
  item,
  count,
  action,
  dayId,
  current,
}: {
  item: Exercise
  count: number
  action: () => void
  dayId: string
  current: boolean
}) {
  const { swap, days, entries, todayRows, save, date, busy } = useApp()
  const [expanded, set] = useState(swap === item.id)
  const [equipment, filter] = useState("")
  const row = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (swap === item.id) {
      set(true)
      row.current?.scrollIntoView({ block: "center" })
    }
  }, [swap, item.id])
  const original = days.find((d) => d.id === dayId)?.exercises.find((ex) => ex.id === item.id)
  const changed = original && original.name !== item.name
  const options = alternatives(original?.name || item.name).filter((o) => o.name !== item.name)
  const tools = [...new Set(options.map((o) => o.equipment))]
  const session = sessionFor(date, dayId, byKind(todayRows, "session")[0])
  const later = !!days.find((d) => d.id === dayId && d.exercises.length > 1)
  const replace = async (name?: string) => {
    const updated = modifySession(session, item.id, name)
    const message = name === undefined ? "已移到今天最后" : name ? "这天改练" + name : "已恢复原动作"
    if (await save([{ entry: updated }], message, true)) {
      set(false)
      filter("")
    }
  }
  const suggestion = useMemo(() => progression(item, date, byKind(entries, "workout")), [item, date, entries])
  const guide = guideFor(item.name)
  const done = count >= item.sets
  return (
    <div ref={row} className={"exercise" + (done ? " completed" : "")}>
      <div className="exercise-main">
        <button className="exercise-detail" onClick={() => set(!expanded)} aria-expanded={expanded}>
          {done ? (
            <CircleCheck className="done-icon" size={25} />
          ) : (
            <span className="set-count">
              {Math.min(count, item.sets)}
              <small>/{item.sets}</small>
            </span>
          )}
          <div className="row-main">
            <strong>{item.name}</strong>
            <small>{prescription(item)}</small>
            {changed && <small>替代{original.name} · 仅这天</small>}
          </div>
          <ChevronDown className={expanded ? "rotated" : ""} size={16} />
        </button>
        <button
          onClick={action}
          className={"btn " + (done ? "passive" : "primary")}
          aria-label={item.name + " 记一组"}
        >
          <Plus size={16} />
          {done ? "加组" : "记一组"}
        </button>
      </div>
      {current && !done && !expanded && (
        <div className="next-advice">
          <small>{suggestion?.goal || "下一项 · 第 " + (count + 1) + " 组"}</small>
          {(options.length > 0 || later) && (
            <button className="text-btn" onClick={() => set(true)}>
              器械被占？
            </button>
          )}
        </div>
      )}
      {expanded && (
        <div className="exercise-cue">
          {suggestion && (
            <p>
              <strong>上次 {suggestion.last}</strong>
              {suggestion.goal}
            </p>
          )}
          {!done && (options.length > 0 || later || changed) && (
            <div className="swap-inline">
              <div className="inline-actions">
                <strong>临时调整 · 仅这天</strong>
                {tools.length > 1 && (
                  <select
                    aria-label="筛选可用器械"
                    value={equipment}
                    onChange={(e) => filter(e.target.value)}
                  >
                    <option value="">全部器械</option>
                    {tools.map((t) => (
                      <option value={t} key={t}>
                        {t}
                      </option>
                    ))}
                  </select>
                )}
              </div>
              <div className="chips">
                {later && (
                  <button disabled={busy} className="chip" onClick={() => replace()}>
                    先做下一项
                  </button>
                )}
                {changed && (
                  <button disabled={busy} className="chip" onClick={() => replace("")}>
                    恢复{original.name}
                  </button>
                )}
                {options
                  .filter((o) => !equipment || o.equipment === equipment)
                  .map((o) => (
                    <button disabled={busy} className="chip" key={o.name} onClick={() => replace(o.name)}>
                      {o.name}
                    </button>
                  ))}
              </div>
            </div>
          )}
          {item.note && (
            <p>
              <strong>计划提示</strong>
              {item.note}
            </p>
          )}
          {guide ? (
            <p>
              <strong>{guide.group} · 动作要点</strong>
              {guide.cue}
            </p>
          ) : !item.note ? (
            <p>暂无内置指导。可在导入的动作行后补充动作要点。</p>
          ) : null}
        </div>
      )}
    </div>
  )
}
export function PlanPage() {
  const { days, day, todayRows, entries, save, date, open, busy, swap, today } = useApp()
  const [selected, set] = useState(day?.id || "")
  const prior = byKind(todayRows, "session")[0]
  useEffect(() => {
    if (swap && day) set(day.id)
  }, [swap, day?.id])
  const showing = sessionDay(days.find((d) => d.id === selected) || day || days[0], prior)
  const workout = byKind(todayRows, "workout")
  const report = showing && progress(showing, workout)
  const upcoming = nextUp(showing, workout)
  const record = (item: Exercise) => {
    if (!showing) return
    const index = report?.counts.get(item.id) || 0
    const initial = plannedSet(item, index, date, byKind(entries, "workout"))
    open({ kind: "workout", initial, dayId: showing.id })
  }
  const choose = async () => {
    if (!showing) return
    const session = { ...base(date, "session:" + date), kind: "session" as const, day: showing.id }
    await save([{ entry: session }], `已安排到 ${shortDate(date)}`, true)
  }
  return (
    <>
      <PageHeading
        title="训练计划"
        subtitle={<DateCaption />}
        action={
          !!days.length && (
            <button className="btn light" onClick={() => open({ kind: "planImport" })}>
              <ClipboardPaste size={18} />
              更新计划
            </button>
          )
        }
      />
      {date === today && <RestStrip />}
      {showing && report ? (
        <div className="plan-grid">
          <div className="day-options" role="group" aria-label="选择训练日">
            {days.map((d) => (
              <button key={d.id} aria-pressed={d.id === showing.id} onClick={() => set(d.id)}>
                <div>
                  <strong>{d.title}</strong>
                  <small>{d.exercises.length ? d.exercises.length + " 个动作" : "休息日"}</small>
                </div>
                {day?.id === d.id && <Check size={18} />}
              </button>
            ))}
          </div>
          <section className="surface plan-body">
            <header className="plan-banner">
              <div>
                <span>
                  {!report.total
                    ? "休息日"
                    : report.total === report.done
                      ? "训练完成"
                      : showing.id === day?.id && date === today
                        ? "今日训练"
                        : "训练进度"}
                </span>
                <h2>{showing.title}</h2>
                {!!report.total && (
                  <div className="report-row">
                    <span>
                      <strong>{report.done}</strong> / {report.total} 组
                    </span>
                    <SetTrack done={report.done} total={report.total} />
                  </div>
                )}
              </div>
              <span className="equipment dumbbell" aria-hidden="true" />
            </header>
            <div className="section-title">
              <h3>{report.total ? "动作清单" : "休息安排"}</h3>
              {showing.id === day?.id ? (
                <button className="btn primary" onClick={() => open({ kind: "quickWorkout" })}>
                  <Keyboard size={18} />
                  文字快记
                </button>
              ) : (
                <button className="btn primary" onClick={choose} disabled={busy}>
                  <CalendarDays size={17} />
                  安排到这天
                </button>
              )}
            </div>
            {showing.note && <p className="muted">{showing.note}</p>}
            {!!report.total && (
              <>
                <div className="exercises">
                  {showing.exercises.map((e) => (
                    <ExerciseRow
                      key={e.id}
                      item={e}
                      dayId={showing.id}
                      current={upcoming?.next.id === e.id}
                      count={report.counts.get(e.id) || 0}
                      action={() => record(e)}
                    />
                  ))}
                </div>
                <p className="subtle action-tip">
                  <BookOpen size={16} />
                  轻点动作查看指导。记录时可改为实际重量和次数。
                </p>
              </>
            )}
            {!report.total && <p className="muted rest">休息日，没有安排训练动作。</p>}
          </section>
        </div>
      ) : (
        <EmptyPlan />
      )}
    </>
  )
}
