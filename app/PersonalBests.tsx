"use client"
import { useEffect, useMemo, useRef, useState } from "react"
import { ChevronDown, Search, SquarePen, Undo2, X } from "lucide-react"
import { makeBestRevision, matchesBest, personalBests, type PersonalBest } from "../lib/bests"
import { fullDate, pretty, rangeDays, validDay } from "../lib/date"
import { DateField, Numeric, Panel, Submit, useApp } from "./shared"

function WeightCurve({ record }: { record: PersonalBest }) {
  const { days, peak, assisted } = record
  if (days.length < 2) return null
  const first = days[0],
    last = days[days.length - 1]
  const span = rangeDays(first.date, last.date)
  const loads = days.map((d) => d.kg)
  const lo = Math.min(...loads),
    hi = Math.max(...loads)
  const points = days.map((day) => ({
    ...day,
    x: 6 + (288 * rangeDays(first.date, day.date)) / span,
    y: hi === lo ? 36 : 7 + (58 * (hi - day.kg)) / (hi - lo),
  }))
  const path = points.map((d) => d.x + "," + d.y).join(" ")
  const label = assisted ? "每日最少辅助" : "每日最大重量"
  return (
    <figure className="best-chart">
      <figcaption>
        <span>
          {label} · {days.length} 天
        </span>
        <span>
          {pretty(lo, 2)}
          {hi !== lo && " – " + pretty(hi, 2)} kg
        </span>
      </figcaption>
      <svg
        viewBox="0 0 300 72"
        role="img"
        aria-label={label + "，从 " + pretty(first.kg, 2) + " kg 到 " + pretty(last.kg, 2) + " kg"}
      >
        <path d="M6 7H294 M6 36H294 M6 65H294" stroke="#d6ddd0" strokeDasharray="3 4" />
        <polyline points={path} fill="none" stroke="var(--pine)" strokeWidth="2" strokeLinejoin="round" />
        {points.map((d, i) => {
          const best = peak.source !== "手动修正" && d.date === peak.date && d.kg === peak.kg
          if (days.length > 45 && !best && i !== 0 && i !== days.length - 1) return null
          return (
            <circle
              key={d.date}
              cx={d.x}
              cy={d.y}
              r={best ? 4.8 : 3}
              fill={best ? "var(--gold)" : "white"}
              stroke="var(--pine)"
              strokeWidth="1.7"
            >
              <title>
                {fullDate(d.date)} · {pretty(d.kg, 2)} kg
              </title>
            </circle>
          )
        })}
      </svg>
      <div>
        <span>{fullDate(first.date)}</span>
        <span>{fullDate(last.date)}</span>
      </div>
    </figure>
  )
}

export function BestEditor({ record }: { record: PersonalBest }) {
  const { entries, today, close, save, setError, busy } = useApp()
  const { name, peak, revision, key, assisted, perHand } = record
  const [weight, setWeight] = useState(String(peak.kg))
  const [count, setCount] = useState(peak.reps?.toString() || "")
  const [date, setDate] = useState(peak.date)
  const kg = Number(weight)
  const reps = count ? Number(count) : null
  const unchanged = kg === peak.kg && reps === peak.reps && date === peak.date
  const automatic = useMemo(
    () =>
      revision &&
      personalBests(
        entries.filter((e) => e.id !== revision.id),
        today,
      ).find((r) => r.key === key)?.peak,
    [entries, revision, today, key],
  )

  async function submit() {
    if (!(kg > 0 && kg <= 2000)) return setError("请填写大于 0 且不超过 2000 kg 的重量")
    if (reps !== null && (!Number.isInteger(reps) || reps < 1 || reps > 86400))
      return setError("次数请填 1 到 86400 的整数，也可以留空")
    if (!validDay(date) || date > today) return setError("请选择今天或更早的达成日期")
    const current = personalBests(entries, today).find((r) => r.key === key)?.peak
    if (!current || current.date !== peak.date || current.kg !== peak.kg || current.reps !== peak.reps)
      return setError("个人纪录已变更，请重新打开核对")
    try {
      const entry = await makeBestRevision({ name, kg, reps, date })
      if (await save([{ entry, expectedBest: revision ?? null }], "已修正个人纪录", true)) close()
    } catch {
      setError("无法保存个人纪录，请检查输入后重试")
    }
  }

  async function restore() {
    if (
      revision &&
      (await save([{ entry: revision, remove: true, expectedBest: revision }], "已恢复自动计算", true))
    )
      close()
  }

  return (
    <Panel
      title="编辑个人纪录"
      subtitle={<p className="best-edit-name">{name}</p>}
      footer={
        <Submit onClick={submit} disabled={unchanged}>
          保存纪录
        </Submit>
      }
    >
      <div className="stack">
        <div className="fields pair">
          <Numeric
            label={assisted ? "辅助重量" : perHand ? "单只重量" : "重量"}
            value={weight}
            set={setWeight}
            max={2000}
            suffix="kg"
          />
          <Numeric label="次数" value={count} set={setCount} integer placeholder="可留空" suffix="次" />
        </div>
        <DateField value={date} onChange={setDate} max={today} label="达成日期" />
        <p className="subtle">
          {assisted ? "辅助重量更低" : "重量更高"}或同重量次数更多时，纪录会自动刷新。
          原始训练和历史曲线保持不变。
        </p>
        {revision && (
          <div className="best-restore">
            <span>{automatic ? "历史最佳 " + pretty(automatic.kg, 2) + " kg" : "暂无历史成绩"}</span>
            <button type="button" className="text-btn" onClick={restore} disabled={busy}>
              <Undo2 size={16} />
              恢复自动计算
            </button>
          </div>
        )}
      </div>
    </Panel>
  )
}

function BestDetails({ record }: { record: PersonalBest }) {
  const { open } = useApp()
  const { peak, baseline, assisted, estimate } = record
  return (
    <div className="best-details">
      <div className="best-source">
        <p>
          {fullDate(peak.date)} · {peak.source}
        </p>
        <button
          type="button"
          className="text-btn"
          aria-label="编辑个人纪录"
          onClick={() => open({ kind: "best", record })}
        >
          <SquarePen size={15} />
          编辑
        </button>
      </div>
      {peak.source === "Dot" ? (
        <p>原表只记录了重量和日期</p>
      ) : (
        <p>
          <strong>
            {assisted ? "最少辅助" : peak.source === "手动修正" ? "纪录重量" : "最佳组"} {pretty(peak.kg, 2)}{" "}
            kg{peak.reps && " × " + peak.reps + " 次"}
          </strong>
          {peak.sets && peak.sets > 1 ? " · 共 " + peak.sets + " 组" : ""}
        </p>
      )}
      {record.revision && peak.source !== "手动修正" && (
        <p>已超过手动纪录 · {pretty(record.revision.kg, 2)} kg</p>
      )}
      {estimate > 0 && (
        <p>
          历史最高预估 1RM <strong>{pretty(estimate)} kg</strong>
        </p>
      )}
      {baseline && peak.source !== "Dot" && (
        <p>
          Dot 旧纪录 · {pretty(baseline.kg, 2)} kg · {fullDate(baseline.date)}
        </p>
      )}
      <WeightCurve record={record} />
    </div>
  )
}

export function PersonalBests() {
  const { entries, today } = useApp()
  const records = useMemo(() => personalBests(entries, today), [entries, today])
  const featured = useMemo(
    () =>
      records.reduce<PersonalBest | undefined>(
        (latest, row) => (!latest || row.peak.date > latest.peak.date ? row : latest),
        undefined,
      ),
    [records],
  )
  const [open, setOpen] = useState(false)
  const [query, search] = useState("")
  const [selected, select] = useState("")
  const section = useRef<HTMLElement>(null)
  const activeRow = useRef<HTMLDivElement>(null)
  const origin = useRef(0)
  const visible = records.filter((item) => matchesBest(item, query))
  useEffect(() => {
    const navigate = () => {
      if (location.hash === "#records") setOpen(true)
    }
    navigate()
    window.addEventListener("hashchange", navigate)
    return () => window.removeEventListener("hashchange", navigate)
  }, [])
  useEffect(() => {
    if (!open) return
    const frame = requestAnimationFrame(() => {
      section.current?.scrollIntoView({ block: "start" })
    })
    return () => cancelAnimationFrame(frame)
  }, [open])
  useEffect(() => {
    if (!selected) return
    const frame = requestAnimationFrame(() => activeRow.current?.scrollIntoView({ block: "nearest" }))
    return () => cancelAnimationFrame(frame)
  }, [selected])
  function toggle() {
    if (open) {
      select("")
      search("")
      if (location.hash === "#records")
        history.replaceState(null, "", location.pathname + location.search + "#today")
      window.scrollTo(0, origin.current)
    } else {
      origin.current = window.scrollY
    }
    setOpen(!open)
  }
  function filter(value: string) {
    search(value)
    select("")
  }
  return (
    <section
      className={"personal-bests" + (open ? " expanded" : "")}
      ref={section}
      aria-label="各动作历史纪录"
    >
      <div className="best-bar">
        <button
          type="button"
          aria-label="个人纪录"
          className="best-head"
          aria-expanded={open}
          aria-controls="best-list"
          aria-describedby={!open && featured ? "best-count best-feature" : "best-count"}
          onClick={toggle}
        >
          <span className="equipment award" aria-hidden="true" />
          <span className="best-title">
            <strong>个人纪录</strong>
            <span id="best-count" className="best-count">
              {records.length ? records.length + " 个动作" : "各动作最大重量"}
            </span>
          </span>
          {featured && !open && (
            <span className="best-feature" id="best-feature">
              <span title={featured.name}>{featured.name}</span>
              <b>
                {pretty(featured.peak.kg, 2)}{" "}
                <small>kg{featured.assisted ? " 辅助" : featured.perHand ? " 单只" : ""}</small>
              </b>
            </span>
          )}
          <span className="best-toggle">
            {open ? "收起" : !featured ? "展开" : null}
            <ChevronDown size={17} className={open ? "rotated" : ""} />
          </span>
        </button>
      </div>
      <div id="best-list" hidden={!open}>
        {open &&
          (records.length ? (
            <>
              {(records.length > 5 || query) && (
                <div className="best-search">
                  <Search size={17} />
                  <input
                    type="text"
                    inputMode="search"
                    enterKeyHint="search"
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && !e.nativeEvent.isComposing) e.currentTarget.blur()
                    }}
                    aria-label="搜索动作"
                    placeholder="搜索动作"
                    autoComplete="off"
                    value={query}
                    onChange={(e) => filter(e.target.value)}
                  />
                  {query && (
                    <button aria-label="清空搜索" onClick={() => filter("")}>
                      <X size={17} />
                    </button>
                  )}
                </div>
              )}
              {visible.length ? (
                <>
                  <div className="best-columns" aria-hidden="true">
                    <span>动作</span>
                    <span>实际重量 × 次数</span>
                    <span>达成日</span>
                  </div>
                  {visible.map((item) => {
                    const expanded = selected === item.key
                    const { peak } = item
                    return (
                      <div className="best-entry" key={item.key} ref={expanded ? activeRow : null}>
                        <button
                          className="best-row"
                          aria-expanded={expanded}
                          onClick={() => select(expanded ? "" : item.key)}
                        >
                          <span className="best-name">
                            {item.name}
                            {item.perHand && <small>单只</small>}
                            {item.assisted && <small>辅助越少越好</small>}
                          </span>
                          <span className="best-weight">
                            <strong>{pretty(peak.kg, 2)}</strong> kg{peak.reps && <span> × {peak.reps}</span>}
                          </span>
                          <time dateTime={peak.date} aria-label={fullDate(peak.date)}>
                            {peak.date.slice(0, 4) !== today.slice(0, 4) && (
                              <small>{peak.date.slice(0, 4)}</small>
                            )}
                            {peak.date.slice(5).replace("-", "/")}
                          </time>
                          <ChevronDown size={16} className={expanded ? "rotated" : ""} />
                        </button>
                        {expanded && <BestDetails record={item} />}
                      </div>
                    )
                  })}
                  <p className="best-foot">按最近训练排序 · 点动作可查看或编辑纪录</p>
                </>
              ) : (
                <p className="best-message">没有匹配的动作，试试更短的名称。</p>
              )}
            </>
          ) : (
            <p className="best-message">记下第一组负重训练，就能在这里看到最大重量。</p>
          ))}
      </div>
    </section>
  )
}
