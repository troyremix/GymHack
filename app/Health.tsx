"use client"
import { useMemo, useEffect, useRef, useState } from "react"
import {
  Activity,
  Scale,
  HeartPulse,
  Plus,
  FileUp,
  SquarePen,
  Percent,
  ClipboardCheck,
  Upload,
  ChevronRight,
  ShieldCheck,
  ChevronDown,
  ChartSpline,
  Wind,
  Copy,
  RefreshCw,
} from "lucide-react"
import { byKind, metrics, metricKeys, type Metric, type Health } from "../lib/model"
import { followWeight, newestWeight, weightMessage } from "../lib/weight-goals"
import {
  healthNotes,
  makeHealth,
  metricLabel,
  parseHealthFile,
  parseHealthText,
  seriesFor,
  shortcutRows,
} from "../lib/health"
import { shortDate, fullDate, pretty, rangeDays, shift, validDay } from "../lib/date"
import {
  DateField,
  ErrorMsg,
  DeleteButton,
  Panel,
  PageHeading,
  Numeric,
  Tabs,
  Tick,
  Submit,
  useApp,
  SectionTitle,
  Sparkline,
} from "./shared"

import { Weekly } from "./Weekly"

const metricIcons = { vo2: Wind, rhr: HeartPulse, hrv: Activity, bodyMass: Scale, bodyFat: Percent }
function recentLabel(day: string, today: string) {
  const n = rangeDays(day, today)
  return n === 0 ? "今天" : n === 1 ? "昨天" : day.slice(0, 4) === today.slice(0, 4) ? shortDate(day) : day
}
function HealthGraph({ data, metric }: { data: Health[]; metric: Metric }) {
  const [focus, set] = useState<number | null>(null)
  const { open } = useApp()
  if (!data.length)
    return (
      <div className="graph-placeholder">
        <ChartSpline size={38} />
        <strong>这个时段暂无记录</strong>
        <span>切换时段，或添加一条数据。</span>
      </div>
    )
  const min = Math.min(...data.map((r) => r.value)),
    max = Math.max(...data.map((r) => r.value))
  const padding = Math.max(0.5, (max - min) * 0.15)
  const first = data[0],
    last = data[data.length - 1],
    range = Math.max(1, rangeDays(first.date, last.date))
  const pos = data.map((d, i) => ({
    x: data.length > 1 ? 18 + (rangeDays(first.date, d.date) / range) * 516 : 270,
    y: 174 - ((d.value - min + padding) / (max - min + 2 * padding)) * 156,
    index: i,
  }))
  const current = focus !== null && data[focus] ? focus : data.length - 1
  const index = pos[current],
    highlight = data[current]
  const color = metrics[metric].color
  const path = pos.map((p, i) => (i ? "L" : "M") + p.x + " " + p.y).join(" ")
  return (
    <div className="chart-wrap">
      <button
        className="line selected-reading"
        onClick={() => open({ kind: "healthManual", metric, entry: highlight })}
      >
        <span>{fullDate(highlight.date)}</span>
        <b>
          {pretty(highlight.value, 2)} {metrics[metric].unit}
        </b>
        <SquarePen size={16} />
      </button>
      <div
        className="chart"
        onPointerMove={(e) => {
          if (e.pointerType !== "mouse" && !e.buttons) return
          const r = e.currentTarget.getBoundingClientRect()
          const x = ((e.clientX - r.left) / r.width) * 550
          const closest = pos.reduce((a, b) => (Math.abs(b.x - x) < Math.abs(a.x - x) ? b : a))
          set(closest.index)
        }}
        onPointerDown={(e) => {
          const r = e.currentTarget.getBoundingClientRect()
          const x = ((e.clientX - r.left) / r.width) * 550
          set(pos.reduce((a, b) => (Math.abs(b.x - x) < Math.abs(a.x - x) ? b : a)).index)
        }}
      >
        <svg
          viewBox="0 0 550 192"
          role="img"
          aria-label={`${metricLabel(metric)}，${data.length} 次记录，最低 ${min}，最高 ${max}`}
        >
          <defs>
            <linearGradient id="chart-fill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={color} stopOpacity=".22" />
              <stop offset="100%" stopColor={color} stopOpacity=".025" />
            </linearGradient>
          </defs>
          {[18, 57, 96, 135, 174].map((y) => (
            <path key={y} d={`M10 ${y}H540`} stroke="#dde0d9" strokeDasharray="5 6" />
          ))}
          {pos.length > 1 && (
            <>
              <path d={path + ` L${pos[pos.length - 1].x} 182 L${pos[0].x} 182Z`} fill="url(#chart-fill)" />
              <path
                d={path}
                fill="none"
                stroke={color}
                strokeWidth="3.5"
                strokeLinejoin="round"
                strokeLinecap="round"
              />
            </>
          )}
          {pos.length < 45 && pos.map((p, i) => <circle key={i} cx={p.x} cy={p.y} r="4" fill={color} />)}
          <path d={`M${index.x} 10V183`} stroke={color} strokeDasharray="4 5" opacity=".6" />
          <circle cx={index.x} cy={index.y} r="16" fill="var(--gold)" fillOpacity=".34" />
          <circle cx={index.x} cy={index.y} r="7" fill="var(--gold)" stroke={color} strokeWidth="3" />
        </svg>
      </div>
      <div className="chart-labels">
        <span>{shortDate(first.date)}</span>
        <span>{data.length} 条记录</span>
        <span>{shortDate(last.date)}</span>
      </div>
    </div>
  )
}
export function HealthPage() {
  const { open, entries, today, prefs } = useApp()
  const rows = useMemo(() => byKind(entries, "health"), [entries])
  const weight = useMemo(() => newestWeight(rows, today), [rows, today])
  const needsReview = weight && followWeight(prefs, [weight], today).action === "review"
  const chart = useRef<HTMLElement>(null)
  const [selected, setKey] = useState<Metric | null>(null)
  const key = selected ?? metricKeys.find((k) => rows.some((r) => r.metric === k)) ?? "vo2"
  const [period, setPeriod] = useState<"近30天" | "近90天" | "全部">("全部")
  const [showCount, setCount] = useState(5)
  const series = useMemo(() => new Map(metricKeys.map((m) => [m, seriesFor(rows, m)])), [rows])
  const all = series.get(key)!
  const start = shift(today, period === "近30天" ? -29 : -89)
  const visible = period === "全部" ? all : all.filter((h) => h.date >= start)
  const notes = healthNotes(rows, key, today)
  const latest = all.at(-1)
  return (
    <>
      <PageHeading
        title="健康趋势"
        subtitle={
          <button className="text-btn health-sync-link" onClick={() => open({ kind: "shortcut" })}>
            <RefreshCw size={15} /> 每日同步 <ChevronRight size={14} />
          </button>
        }
        action={
          <button className="btn primary" onClick={() => open({ kind: "healthImport" })}>
            <FileUp size={18} />
            导入数据
          </button>
        }
      />
      {needsReview && (
        <button
          className="review-weight"
          onClick={() => open({ kind: "healthManual", metric: "bodyMass", entry: weight })}
        >
          <Scale size={21} />
          <span>
            <strong>请核对体重 · {weight.value} kg</strong>
            测量变化较大或超出估算范围，已保留原营养目标。
          </span>
          <ChevronRight size={16} />
        </button>
      )}
      <div className="health-grid">
        <div className="metric-select" role="group" aria-label="切换健康指标">
          <h2>健康指标</h2>
          {metricKeys.map((m) => {
            const samples = series.get(m)!,
              last = samples.at(-1),
              Icon = metricIcons[m]
            return (
              <button
                key={m}
                aria-pressed={key === m}
                onClick={() => {
                  setKey(m)
                  setCount(5)
                  if (chart.current && chart.current.getBoundingClientRect().top < 0) {
                    chart.current.scrollIntoView({ block: "start" })
                  }
                }}
              >
                <span className="metric-icon" style={{ color: metrics[m].color }}>
                  <Icon size={22} />
                </span>
                <div>
                  <strong>{metricLabel(m)}</strong>
                  <small>
                    {last ? recentLabel(last.date, today) : m === "vo2" ? "心肺适能" : metrics[m].short}
                  </small>
                </div>
                <Sparkline className="metric-spark" data={samples.slice(-30)} />
                <span className="reading">
                  {last ? pretty(last.value, 2) : "—"}
                  <small>{metrics[m].unit}</small>
                </span>
              </button>
            )
          })}
        </div>
        <div className="stack">
          <section className="surface health-chart" ref={chart}>
            <SectionTitle
              action={
                <button className="text-btn" onClick={() => open({ kind: "healthManual", metric: key })}>
                  <Plus size={17} />
                  记录
                </button>
              }
            >
              {metrics[key].name}
            </SectionTitle>
            {latest ? (
              <>
                <div className="reading-line">
                  <b>{pretty(latest.value, 2)}</b>
                  <span>{metrics[key].unit}</span>
                  <small>{recentLabel(latest.date, today)}</small>
                </div>
                <p className="muted">{notes.trend}</p>
                <Tabs
                  label="趋势时段"
                  options={["近30天", "近90天", "全部"] as const}
                  value={period}
                  set={setPeriod}
                />
                <HealthGraph data={visible} metric={key} key={key + period} />
              </>
            ) : (
              <div className="graph-placeholder">
                <HeartPulse size={40} />
                <h3>还没有{metricLabel(key)}数据</h3>
                <span>从 iPhone 导出的健康文件中读取，或手动记录。</span>
                <button className="btn dark" onClick={() => open({ kind: "healthImport" })}>
                  <Upload size={17} />从 Apple 健康导入
                </button>
              </div>
            )}
            <div className={"soft-note" + (notes.concern ? " warning" : "")}>
              <strong>{notes.concern ? "值得关注" : "如何看这项数据"}</strong>
              {notes.description}
            </div>
          </section>
          <Weekly />
          {latest && (
            <section className="surface measurements">
              <SectionTitle>历史数据</SectionTitle>
              {all
                .slice(-showCount)
                .reverse()
                .map((h) => (
                  <button
                    className="line-button"
                    key={h.id}
                    onClick={() => open({ kind: "healthManual", metric: key, entry: h })}
                  >
                    <span>{h.date}</span>
                    <small>{h.source}</small>
                    <b>{pretty(h.value, 2)}</b>
                    <ChevronRight size={16} />
                  </button>
                ))}
              {all.length > showCount && (
                <button className="text-btn fill" onClick={() => setCount((n) => n + 20)}>
                  显示更多 <ChevronDown size={17} />
                </button>
              )}
            </section>
          )}
          <p className="subtle">
            同一指标每天保留一个值。提示依据个人记录的变化，仅供训练参考，不能用于诊断。
          </p>
        </div>
      </div>
    </>
  )
}
function useSaveHealth() {
  const { save, entries, prefs, today } = useApp()
  return (rows: Health[], message: string, previousEntry?: Health, undo = false) => {
    const move = previousEntry && !rows.some((row) => row.id === previousEntry.id)
    const previous = newestWeight(
      byKind(entries, "health").filter((row) => !move || row.id !== previousEntry!.id),
      today,
    )
    const update = followWeight(prefs, rows, today, previous)
    return save(
      [
        ...(move ? [{ entry: previousEntry, remove: true }] : []),
        ...rows.map((entry) => ({ entry })),
        ...(update.entry ? [{ entry: update.entry }] : []),
      ],
      [message, weightMessage(update)].filter(Boolean).join(" · "),
      undo,
    )
  }
}
export function HealthManual({ metric, entry }: { metric: Metric; entry?: Health }) {
  const { date, close, remove, entries, setError, today } = useApp()
  const saveMeasurements = useSaveHealth()
  const [when, change] = useState(entry?.date || date)
  const [value, set] = useState(entry?.value?.toString() || "")
  const existing = byKind(entries, "health").find(
    (h) => h.metric === metric && h.date === when && h.id !== entry?.id,
  )
  const def = metrics[metric]
  async function submit() {
    if (!validDay(when) || when > today) {
      setError("请检查日期")
      return
    }
    if (!value || !Number.isFinite(+value) || Number(value) < def.range[0] || Number(value) > def.range[1]) {
      setError("数值超出可记录范围，请检查单位")
      return
    }
    const target = makeHealth(when, metric, Number(value), "手动")
    if (await saveMeasurements([target], metricLabel(metric) + "已更新", entry, true)) close()
  }
  return (
    <Panel
      title={metricLabel(metric)}
      footer={<Submit onClick={submit}>{existing ? "覆盖当天数值" : "保存记录"}</Submit>}
    >
      <div className="stack">
        <Numeric value={value} set={set} label={def.name} suffix={def.unit} placeholder="输入测量值" />
        <DateField value={when} onChange={change} />
        {existing && (
          <p className="soft-note warning">
            这一天已经记录了 {existing.value} {def.unit}，保存后将替换。
          </p>
        )}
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
function ShortcutGuide() {
  const [done, setDone] = useState(false)
  const [failed, setFailed] = useState(false)
  const template =
    typeof window === "undefined"
      ? ""
      : window.location.origin +
        "/#health-import?bodyMass=公斤数&bodyMassDate=体重日期&vo2=心肺数值&vo2Date=心肺日期&rhr=心率数值&rhrDate=心率日期"
  return (
    <details className="guide">
      <summary>
        用快捷指令打开页面并手动确认 <ChevronDown size={16} />
      </summary>
      <ol>
        <li>
          在「快捷指令」中新建指令，添加「查找健康样本」。选择「心肺适能」，按开始日期从新到旧排列，限制为 1
          项。首次运行按提示允许读取。
        </li>
        <li>
          用「获取健康样本的详细信息」分别取数值和开始日期。用「格式化日期」把日期设为自定格式{" "}
          <code>yyyy-MM-dd</code>。将数值和日期保留为变量。
        </li>
        <li>
          对「静息心率」和「体重」重复以上操作。添加「文本」，粘贴下方模板，把中文替换为相应变量。只取数值，体重使用公斤。
        </li>
        <li>
          添加「打开 URL」，输入上一步文本。运行后会打开本页供你核对。若没有心肺数据，可删去 vo2 和 vo2Date
          两段。
        </li>
      </ol>
      <code className="copy-text">{template}</code>
      <button
        className="btn light"
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(template)
            setDone(true)
          } catch {
            setFailed(true)
          }
        }}
      >
        {done ? <ClipboardCheck size={16} /> : <Copy size={16} />}
        {done ? "模板已复制" : "复制模板"}
      </button>
      {failed && <p>长按模板即可复制。</p>}
      <p>
        数值放在网址的 # 后，不随页面请求发给服务器。请勿分享含数值的链接。Safari
        若重新登录后未带入数据，再运行一次指令。
      </p>
    </details>
  )
}
export function HealthImport({ fragment }: { fragment?: string }) {
  const { close, entries, today, date, open } = useApp()
  const saveMeasurements = useSaveHealth()
  const [mode, choose] = useState<"健康文件" | "快捷指令">(fragment ? "快捷指令" : "健康文件")
  const [raw, change] = useState("")
  const [preview, set] = useState(() =>
    fragment ? shortcutRows(fragment, today) : { rows: [] as Health[], invalid: 0 },
  )
  const [selection, select] = useState<Metric[]>([...metricKeys])
  const [progress, update] = useState<number | null>(null)
  const [issue, warn] = useState("")
  const [replace, override] = useState(false)
  const [filename, name] = useState("")
  const input = useRef<HTMLInputElement>(null)
  const abort = useRef<AbortController | null>(null)
  useEffect(() => () => abort.current?.abort(), [])
  const incoming = useMemo(() => preview.rows.filter((r) => r.date <= today), [preview, today])
  const invalid = preview.rows.length - incoming.length + preview.invalid
  const stats = useMemo(
    () =>
      metricKeys
        .map((k) => {
          const all = incoming.filter((r) => r.metric === k)
          return { k, len: all.length, last: all[0] }
        })
        .filter((s) => s.len),
    [incoming],
  )
  const existing = useMemo(() => new Map(byKind(entries, "health").map((e) => [e.id, e])), [entries])
  const chosen = incoming.filter((e) => selection.includes(e.metric) && existing.get(e.id)?.value !== e.value)
  const duplicates = chosen.filter((e) => existing.has(e.id)).length
  const final = chosen.filter((e) => replace || !existing.has(e.id))
  async function parse(file: File) {
    const ac = new AbortController()
    abort.current = ac
    override(false)
    update(0)
    warn("")
    name(file.name)
    set({ rows: [], invalid: 0 })
    try {
      const data = await parseHealthFile(file, update, ac.signal)
      if (!ac.signal.aborted) {
        if (!data.rows.length) warn("文件里没有可导入的五项指标，请确认选择的是健康导出文件。")
        set(data)
      }
    } catch (e) {
      warn(
        e instanceof Error && /[\u4e00-\u9fa5]/.test(e.message)
          ? e.message
          : "无法解析这个健康文件，请检查格式或重新导出",
      )
    } finally {
      update(null)
    }
  }
  const submit = async () => {
    if (!final.length) return
    if (await saveMeasurements(final, `已导入 ${final.length} 条健康记录`)) close()
  }
  return (
    <Panel
      title="导入健康数据"
      wide
      footer={
        <Submit disabled={!final.length || progress !== null} onClick={submit}>
          {final.length ? "确认导入 " + final.length + " 条" : "选择要导入的数据"}
        </Submit>
      }
    >
      <div className="stack">
        {progress === null && (
          <Tabs
            options={["健康文件", "快捷指令"] as const}
            value={mode}
            set={(m) => {
              if (m === mode) return
              choose(m)
              name("")
              warn("")
              change("")
              override(false)
              set({ rows: [], invalid: 0 })
            }}
            label="导入方式"
          />
        )}
        {mode === "健康文件" ? (
          <>
            <p className="muted">
              在 iPhone「健康」中点右上角头像，选「导出所有健康数据」，将 ZIP
              存到「文件」后直接选择。无需解压。
            </p>
            <input
              aria-label="健康文件"
              accept=".zip,.xml,.csv,.json,.txt,application/zip,text/xml,text/csv"
              type="file"
              hidden
              ref={input}
              onChange={(e) => {
                const f = e.target.files?.[0]
                if (f) void parse(f)
                e.target.value = ""
              }}
            />
            {progress === null ? (
              <button className="file-target" onClick={() => input.current?.click()}>
                <FileUp size={26} />
                <strong>{filename || "选取文件"}</strong>
                <span>ZIP · XML · CSV · JSON · TXT</span>
              </button>
            ) : (
              <div className="soft-note">
                <b>正在本机读取 · {progress}%</b>
                <progress max={100} value={progress} />
                <button className="text-btn" onClick={() => abort.current?.abort()}>
                  停止读取
                </button>
              </div>
            )}
            <details className="guide">
              <summary>
                其他文件格式 <ChevronDown size={16} />
              </summary>
              <p>CSV 第一行写日期和指标，按天一行，留空的列会跳过。体脂率填百分数，体重用 kg。</p>
              <code className="copy-text">
                日期,VO2 Max,静息心率,HRV,体重,体脂率
                <br />
                2026-06-01,42.5,58,53,71,17.3
              </code>
            </details>
          </>
        ) : (
          <>
            <p className="muted">
              网页无法直接读取 HealthKit。可先在 iPhone
              配置一次快捷指令，以后运行即可核对导入，也能直接粘贴数值。
            </p>
            <button className="line-button" onClick={() => open({ kind: "shortcut" })}>
              <RefreshCw size={17} />
              <span>设置每日自动同步</span>
              <ChevronRight size={17} />
            </button>
            <ShortcutGuide />
            <div className="field">
              <span>粘贴数据 · 没写日期时使用 {date}</span>
              <textarea
                rows={3}
                value={raw}
                maxLength={30000}
                aria-label="粘贴健康数据"
                placeholder={"VO2 max 42.5，静息心率 58\nHRV 52，体重 70.3 kg"}
                onChange={(e) => {
                  change(e.target.value)
                  set(parseHealthText(e.target.value, date))
                  override(false)
                  warn("")
                }}
              />
            </div>
          </>
        )}
        <ErrorMsg message={issue} />
        {!!stats.length && (
          <div className="stack tight">
            <strong>选择要保存的指标</strong>
            {stats.map(({ k, len, last }) => (
              <button
                className="metric-preview"
                key={k}
                aria-pressed={selection.includes(k)}
                onClick={() =>
                  select(selection.includes(k) ? selection.filter((m) => m !== k) : [...selection, k])
                }
              >
                <Tick on={selection.includes(k)} />
                <div>
                  <b>{metricLabel(k)}</b>
                  <small>
                    最近 {last.date} · {last.value} {metrics[k].unit}
                  </small>
                </div>
                <span>{len} 条</span>
              </button>
            ))}
            {!!duplicates && (
              <label className="checkbox">
                <input type="checkbox" checked={replace} onChange={(e) => override(e.target.checked)} />
                替换 {duplicates} 条已有的不同数值
              </label>
            )}
            {!chosen.length && selection.length > 0 && <small>所选指标没有新值，已自动跳过相同记录。</small>}
          </div>
        )}
        {invalid > 0 && <p className="subtle">已跳过 {invalid} 条无效数据或未来日期。</p>}
        <p className="privacy-line">
          <ShieldCheck size={17} />
          文件在本机解析，仅同步确认的数值。一天同一指标保留最后一次。
        </p>
      </div>
    </Panel>
  )
}
