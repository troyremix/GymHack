"use client"
import { useEffect, useMemo, useRef, useState } from "react"
import { ChevronDown, Search, X } from "lucide-react"
import { matchesBest, personalBests, type PersonalBest } from "../lib/bests"
import { fullDate, pretty, rangeDays } from "../lib/date"
import { Sparkline, useApp } from "./shared"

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
          const best = d.date === peak.date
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

function BestDetails({ record }: { record: PersonalBest }) {
  const { peak, baseline, assisted, estimate } = record
  return (
    <div className="best-details">
      <p>
        {fullDate(peak.date)} · {peak.source}
      </p>
      {peak.source === "GymHack" ? (
        <p>
          <strong>
            {assisted ? "最少辅助" : "最佳组"} {pretty(peak.kg, 2)} kg{peak.reps && " × " + peak.reps + " 次"}
          </strong>
          {peak.sets && peak.sets > 1 ? " · 共 " + peak.sets + " 组" : ""}
        </p>
      ) : (
        <p>原表只记录了重量和日期</p>
      )}
      {estimate >= peak.kg && (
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
          <>
            <span className="best-feature" id="best-feature">
              <span title={featured.name}>{featured.name}</span>
              <b>
                {pretty(featured.peak.kg, 2)}{" "}
                <small>kg{featured.assisted ? " 辅助" : featured.perHand ? " 单只" : ""}</small>
              </b>
            </span>
            <Sparkline
              className="best-spark"
              data={featured.days.slice(-30).map((day) => ({ date: day.date, value: day.kg }))}
            />
          </>
        )}
        <span className="best-toggle">
          {open ? "收起" : !featured ? "展开" : null}
          <ChevronDown size={17} className={open ? "rotated" : ""} />
        </span>
      </button>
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
                  <p className="best-foot">按最近训练排序 · 仅统计负重正式组和历史纪录</p>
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
