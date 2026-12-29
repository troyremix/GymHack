"use client"
import { useMemo, useState } from "react"
import { ChevronDown, ChevronRight } from "lucide-react"
import { weekly, calibration } from "../lib/weekly"
import { pretty, shortDate, rangeDays } from "../lib/date"
import { useApp } from "./shared"

export function Weekly() {
  const { entries, prefs, today, save, busy } = useApp()
  const [previous, show] = useState(false)
  const [open, toggle] = useState(false)
  const data = useMemo(() => weekly(entries, prefs, today, previous), [entries, prefs, today, previous])
  const proposal = useMemo(
    () => (open && !previous ? calibration(entries, prefs, today) : undefined),
    [open, entries, prefs, today, previous],
  )
  if (!entries.some((e) => ["food", "workout", "health", "plan"].includes(e.kind))) return null
  const label = previous ? "上周" : "本周"
  const period = shortDate(data.start) + " – " + shortDate(data.end)
  const fresh = (metric: "rhr" | "vo2") => {
    const row = data[metric]
    if (!row) return "暂无记录"
    const stale = rangeDays(row.date, data.end) > (metric === "rhr" ? 7 : 30)
    return (
      pretty(row.value, 2) +
      (metric === "rhr" ? " 次/分" : " mL/kg/min") +
      " · " +
      row.date +
      (stale ? "（较早）" : "")
    )
  }
  return (
    <section className="surface weekly" aria-label="每周复盘">
      <header>
        <h2>{label}复盘</h2>
        <button className="text-btn" onClick={() => show(!previous)}>
          {previous ? "看本周" : "看上周"}
          <ChevronRight size={15} />
        </button>
      </header>
      <button className="week-lines" aria-expanded={open} onClick={() => toggle(!open)}>
        <span>
          <b>训练</b>
          <span>
            {data.trainingDays
              ? "练了 " + data.trainingDays + " 天 · " + data.sets + " 个工作组"
              : "暂无工作组"}
            {data.planSets
              ? " · 计划 " + data.done + "/" + data.planSets + " 组"
              : data.prs.length
                ? " · " + data.prs.length + " 项新高"
                : ""}
          </span>
        </span>
        <span>
          <b>身体</b>
          <span>{data.trend.replace("本周", label)}</span>
        </span>
        <span>
          <b>下次</b>
          <span>{data.action}</span>
        </span>
        <small>
          {period} · {open ? "收起" : "查看明细"}
          <ChevronDown size={14} className={open ? "rotated" : ""} />
        </small>
      </button>
      {open && (
        <div className="week-more">
          {!!data.groups.length && (
            <div className="week-groups">
              <strong>各部位工作组</strong>
              {data.groups.map(([name, g]) => (
                <div key={name}>
                  <span>{name}</span>
                  <i>
                    <i
                      style={{
                        width:
                          (100 * g.sets) /
                            Math.max(1, ...data.groups.map(([, x]) => Math.max(x.sets, x.plan))) +
                          "%",
                      }}
                    />
                  </i>
                  <span>
                    {g.sets} 组{g.plan ? " · 计划 " + g.plan : ""}
                  </span>
                </div>
              ))}
            </div>
          )}
          {data.volume > 0 && (
            <p>
              已记负重容量 {pretty(data.volume)} kg
              {data.previousVolume ? " · 前周同期 " + pretty(data.previousVolume) + " kg" : ""}
            </p>
          )}
          {data.prs.length > 0 && <p>{data.prs.join("，")}</p>}
          <p>
            饮食记录 {data.mealDays} / {data.days} 天 · 三餐均有记录 {data.complete} 天
          </p>
          {!!data.mealDays && (
            <p>
              已记录日达标 · 蛋白质 {data.protein} 天 · 纤维 {data.fiber} 天
            </p>
          )}
          <p>
            体重测量 {data.massDays} 天
            {data.priorWeight !== undefined ? " · 前周同期均值 " + pretty(data.priorWeight) + " kg" : ""}
          </p>
          <p>静息心率 {fresh("rhr")}</p>
          <p>VO₂ max {fresh("vo2")}</p>
          {proposal ? (
            <div className="soft-note">
              <strong>考虑每天调整 {proposal.entry.kcal > prefs.kcal ? "+100" : "−100"} 千卡</strong>
              <span>
                近四周有 {proposal.days} 天记了三餐、{proposal.weightDays} 天测了体重。日均摄入约{" "}
                {proposal.avg} 千卡，体重趋势每周 {proposal.slope > 0 ? "+" : ""}
                {proposal.slope} kg。
              </span>
              <span>
                当前 {prefs.kcal} 千卡。若有漏记、特殊饮食或短期水分变化，请保留原目标。体重联动会继续。
              </span>
              <button
                className="btn dark"
                disabled={busy}
                onClick={() => save([{ entry: proposal.entry }], "已按四周趋势调整 · 继续跟随体重", true)}
              >
                确认应用 · {proposal.entry.kcal} 千卡
              </button>
            </div>
          ) : (
            <small>
              未记录的日期不计入摄入均值。
              {!previous && prefs.goalMode === "auto" ? "近四周记录充足、趋势稳定时才会建议校准。" : ""}
            </small>
          )}
        </div>
      )}
    </section>
  )
}
