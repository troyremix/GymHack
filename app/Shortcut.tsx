"use client"
import { useCallback, useEffect, useRef, useState } from "react"
import {
  ArrowUpRight,
  Check,
  ChevronDown,
  ChevronRight,
  Copy,
  Download,
  KeyRound,
  RefreshCw,
  Scale,
  Smartphone,
  Unlink,
} from "lucide-react"
import { shortcutURL } from "../lib/shortcut"
import { metricKeys, metrics } from "../lib/model"
import type { WeightAction } from "../lib/weight-goals"
import { ErrorMsg, Panel, useApp } from "./shared"

type Status = {
  paired: boolean
  timezone?: string
  linked?: number
  last?: number | null
  imported?: number | null
  skipped?: number | null
  invalid?: number | null
  diagnostics?: string | null
  weightStatus?: WeightAction | null
}
const messages: Partial<Record<WeightAction, string>> = {
  updated: "营养目标已按新体重重算",
  same: "体重未变，沿用当前目标",
  older: "沿用较新的体重，历史目标不变",
  review: "体重变化超过 10% 或超出估算范围。请核对单位，确认前会保留原目标。",
  paused: "体重联动已关闭",
  manual: "保留手动目标或默认值",
}
const fields = [
  ["bodyMass", "体重", "公斤"],
  ["rhr", "静息心率", "次/分"],
  ["vo2", "心肺适能", "mL/kg/min"],
] as const
const label = "GymHack 健康同步"
const fmt = "yyyy-MM-dd HH:mm:ss"
const runURL = "shortcuts://run-shortcut?name=" + encodeURIComponent(label)

const causes = new Map([
  ["missingValue", "缺少数值，请检查健康读取权限"],
  ["number", "无法识别数值"],
  ["range", "数值超出范围，请核对单位"],
  ["unit", "无法识别单位"],
  ["missingUnit", "缺少计量单位"],
  ["count", "收到计数单位，可能误选了步数"],
  ["typeMismatch", "手机已拦截类型不符的样本"],
  ["conflict", "数值和所选单位不一致"],
  ["missingDate", "缺少测量日期"],
  ["date", "无法识别测量时间"],
  ["future", "测量时间晚于现在，请核对时区"],
  ["fields", "样本字段不完整"],
])

function SampleErrors({ status }: { status: Status }) {
  // Only render known labels. Never display or log a submitted value.
  const groups = new Map<string, string[]>()
  for (const issue of status.diagnostics?.split(";") ?? []) {
    const [key, code] = issue.split(/[:,]/)
    const metric = metricKeys.find((m) => m === key)
    const reason = causes.get(code)
    if (!metric || !reason) continue
    const names = groups.get(reason) ?? []
    names.push(metric === "vo2" ? "VO₂ max" : metrics[metric].name)
    groups.set(reason, names)
  }
  if (!groups.size)
    return <span className="sync-warn">上次有 {status.invalid} 项未能解析。请用原快捷指令重试。</span>
  return (
    <>
      {Array.from(groups, ([reason, names]) => (
        <span className="sync-warn" key={reason}>
          {names.join("、")} · {reason}
        </span>
      ))}
    </>
  )
}

function CopyField({ value, title, secret = false }: { value: string; title?: string; secret?: boolean }) {
  const [state, set] = useState<"ready" | "copied" | "manual">("ready")
  const caption = title ?? value
  return (
    <div className={"shortcut-copy" + (secret ? " secret" : "")}>
      <button
        aria-label={"复制" + caption}
        className="text-btn"
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(value)
            set("copied")
          } catch {
            set("manual")
          }
        }}
      >
        {state === "copied" ? <Check size={16} /> : <Copy size={15} />}
        {state === "copied" ? "已复制" + (title ?? "") : title ? "复制" + title : <code>{value}</code>}
      </button>
      {state === "manual" && (
        <label>
          请长按全选并复制
          <input
            aria-label={caption}
            type="text"
            autoComplete="off"
            spellCheck={false}
            readOnly
            value={value}
            onFocus={(e) => e.target.select()}
          />
        </label>
      )}
    </div>
  )
}

const filename = label + ".shortcut"
const fileURL = "/" + encodeURIComponent(filename)
const fallbackURL =
  "https://raw.githubusercontent.com/troyremix/GymHack/6914245a30ff2caacdb43dae3301519d5f291fa8/public" +
  fileURL

// Keep the signed release independent of the account. A sign-in redirect,
// offline page or incomplete response must never be saved as a Shortcut.
const signedFingerprint = "364d02b5f083d1e02c37d332c48af31b5e5dea570fd9779124cb6d555daf8dbb"
function useShortcutFile() {
  const [href, setHref] = useState("")
  useEffect(() => {
    const controller = new AbortController()
    let live = true
    let local = ""
    const timer = setTimeout(() => controller.abort(), 12000)
    void (async () => {
      try {
        const response = await fetch(fileURL, {
          cache: "no-store",
          redirect: "error",
          signal: controller.signal,
        })
        if (!response.ok) throw Error()
        const data = await response.arrayBuffer()
        const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", data))
        const hash = Array.from(digest, (b) => b.toString(16).padStart(2, "0")).join("")
        if (hash !== signedFingerprint) throw Error()
        if (!live) return
        const file = new File([data], filename, { type: "application/octet-stream" })
        local = URL.createObjectURL(file)
        setHref(local)
      } catch {
        if (live) setHref(fallbackURL)
      } finally {
        clearTimeout(timer)
      }
    })()
    return () => {
      live = false
      clearTimeout(timer)
      controller.abort()
      if (local) URL.revokeObjectURL(local)
    }
  }, [])
  return href
}

function DownloadShortcut({
  secret,
  active,
  paired,
  href,
  repair = false,
}: {
  secret: string
  active: boolean
  paired: boolean
  href: string
  repair?: boolean
}) {
  const [copy, setCopy] = useState<"ready" | "ok" | "failed">("ready")
  // Trigger both operations in the tap gesture. iOS can reject clipboard
  // writes after an awaited network request. Never append a key to the file.
  const copyKey = () => {
    if (!secret) return
    if (!navigator.clipboard?.writeText) {
      setCopy("failed")
      return
    }
    void navigator.clipboard.writeText(secret).then(
      () => setCopy("ok"),
      () => setCopy("failed"),
    )
  }
  return (
    <div className="shortcut-install">
      {href ? (
        <a
          href={href}
          target={href === fallbackURL ? "_blank" : undefined}
          rel="noopener noreferrer"
          download={filename}
          className={secret || repair ? "btn primary shortcut-download" : "text-btn shortcut-download"}
          onClick={copyKey}
        >
          <Download size={17} />
          {secret
            ? "复制密钥并下载快捷指令"
            : repair
              ? "下载修正版快捷指令"
              : active
                ? "重新下载快捷指令"
                : "下载已签名的快捷指令"}
        </a>
      ) : (
        <button disabled className="btn passive">
          正在准备快捷指令…
        </button>
      )}
      {href === fallbackURL && <p className="subtle">本地文件加载失败，已切换到 GitHub 上的同版签名文件。</p>}
      {secret && (
        <>
          {copy === "ok" && (
            <p className="copy-done" role="status">
              <Check size={16} />
              已复制密钥，打开下载的文件后粘贴。
            </p>
          )}
          {copy === "failed" && (
            <p className="sync-warn" role="alert">
              浏览器未能复制密钥。点下方「复制配对密钥」重试或长按复制。
            </p>
          )}
          <p className="subtle">
            打开「{filename}」，按提示粘贴密钥并添加。密钥仅本次可见，勿分享已配对的指令。
          </p>
          <CopyField secret value={secret} title="配对密钥" />
        </>
      )}
      {!secret && paired && !active && !repair && (
        <p className="subtle">若还没导入且没有保存密钥，可点下方「重新配对」。旧密钥将失效。</p>
      )}
    </div>
  )
}

function Setup({ paired, active }: { paired: boolean; active: boolean }) {
  return (
    <div className="shortcut-steps">
      {paired && !active && (
        <div className="shortcut-test">
          <p className="subtle">
            第一次运行时，请允许读取三项健康数据并发送到 GymHack。返回这里点「刷新」确认。
          </p>
          <a className="shortcut-external" href={runURL}>
            试运行「{label}」<ArrowUpRight size={16} />
          </a>
        </div>
      )}
      <details className="guide">
        <summary>
          设为每天自动运行
          <ChevronDown size={16} />
        </summary>
        <p>
          在 iPhone「快捷指令 → 自动化」点 +，选「特定时间 → 每天 → 立即运行」，选「{label}」。这是 iOS
          要求在本机完成的步骤。
        </p>
        <p>锁屏时可能无法读取健康数据，建议选通常在用手机的时间。重复运行不会多记。</p>
      </details>
      <details className="guide">
        <summary>
          下载或导入遇到问题
          <ChevronDown size={16} />
        </summary>
        <p>
          在 Safari 下载列表或「文件 → 下载项」中轻点 .shortcut 文件。若浏览器无法打开，可在 Safari
          中使用下方备用链接。
        </p>
        <a className="shortcut-external" href={fallbackURL} target="_blank" rel="noopener noreferrer">
          从 GitHub 下载同一个文件
          <ArrowUpRight size={16} />
        </a>
        <p>
          如未出现配对问题，在快捷指令编辑器的第一个「文本」里粘贴密钥。第 2
          版会核对样本类型，只向以下地址提交匹配的类型、数值、单位和时间。
        </p>
        <code className="copy-text">{shortcutURL}</code>
        <p>如 iOS 为重名指令加了后缀，请在「快捷指令」中运行刚添加的版本。</p>
      </details>
      <details className="guide manual-setup">
        <summary>
          手动配置（可选）
          <ChevronDown size={16} />
        </summary>
        <details className="guide">
          <summary>
            <b>1</b>选取三项健康数据
            <ChevronDown size={16} />
          </summary>
          <p>
            在 iPhone 上新建指令，取名「{label}」。添加 3
            个「查找健康样本」，类型依次选体重、静息心率、心肺适能（最大摄氧量）。
          </p>
          <p>
            每项都按「开始日期」从新到旧，限制为 1 项。保留「开始日期」条件，设为过去 3650
            天，关闭填充缺失值。体重单位选 kg。没有的指标可先跳过。
          </p>
          <a className="shortcut-external" href="shortcuts://create-shortcut">
            新建快捷指令 <ArrowUpRight size={16} />
          </a>
        </details>
        <details className="guide">
          <summary>
            <b>2</b>把样本发给 GymHack
            <ChevronDown size={16} />
          </summary>
          <p>
            添加「获取 URL 内容」，粘贴下方地址。展开选项，方法选 <strong>POST</strong>，请求体选{" "}
            <strong>JSON</strong>。
          </p>
          <code className="copy-text">{shortcutURL}</code>
          <CopyField value={shortcutURL} title="接收地址" />
          <p>在「标头」添加下方名称，值粘贴配对密钥。不要把密钥放进网址。</p>
          <CopyField value="X-GymHack-Key" />

          <p>
            在请求体添加「文本」字段，点字段名即可复制。每项用同一个健康样本的魔法变量，分别选择「值」与「开始日期」。
          </p>
          <div className="shortcut-fields">
            {fields.map(([key, name, unit]) => (
              <section key={key}>
                <strong>
                  {name} <small>· {unit}</small>
                </strong>
                <div>
                  <CopyField value={key} />
                  <span>值</span>
                </div>
                <div>
                  <CopyField value={key + "Date"} />
                  <span>开始日期</span>
                </div>
              </section>
            ))}
          </div>
          <p>
            开始日期可选 ISO
            8601（包括时间和时区），或用下方自定格式。若变量无法改格式，先加「格式化日期」，再选其输出。
          </p>
          <CopyField value={fmt} />
          <p>如用磅，另加 bodyMassUnit 并填 lb。缺少某项时可省略该组字段。请勿用当前日期代替测量日期。</p>
        </details>
      </details>
    </div>
  )
}
export function ShortcutPanel() {
  const { account, prefs, syncNow, open } = useApp()
  const download = useShortcutFile()
  const [status, setStatus] = useState<Status>()
  const [secret, setSecret] = useState("")
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  const [confirm, setConfirm] = useState<"POST" | "DELETE">()
  const pending = useRef(false)
  const generation = useRef<number | undefined>(undefined)
  const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone
  const update = useCallback(
    async (method: "GET" | "POST" | "DELETE" = "GET") => {
      if (pending.current) return
      pending.current = true
      setBusy(true)
      setConfirm(undefined)
      setError("")
      try {
        const response = await fetch("/api/shortcut", {
          method,
          headers: { "X-GymHack-Account": account, "Content-Type": "application/json" },
          body: method === "POST" ? JSON.stringify({ timezone }) : undefined,
          cache: "no-store",
          redirect: "error",
          signal: AbortSignal.timeout(20000),
        })
        if (!response.ok || !response.headers.get("Content-Type")?.startsWith("application/json"))
          throw Error()
        const { key, ...current } = (await response.json()) as Status & { key?: string }
        if (typeof current.paired !== "boolean" || (method === "POST" && !key)) throw Error()
        setStatus(current)
        if (method === "POST" || !current.paired || current.last || generation.current !== current.linked)
          setSecret(key ?? "")
        generation.current = current.linked
        if (current.last) syncNow()
      } catch {
        setError(
          method === "GET"
            ? "暂时无法读取配对状态，请检查网络和登录后重试。"
            : "未确认操作结果，请刷新状态。若密钥已更换，请重新配对。",
        )
      } finally {
        pending.current = false
        setBusy(false)
      }
    },
    [account, syncNow, timezone],
  )
  useEffect(() => {
    void update()
    const active = () => {
      if (document.visibilityState === "visible") void update()
    }
    document.addEventListener("visibilitychange", active)
    return () => document.removeEventListener("visibilitychange", active)
  }, [update])
  const paired = !!status?.paired
  const linked = prefs.goalMode === "auto" && prefs.profile && prefs.followWeight !== false
  const received = !!status?.last && !!(status.imported || status.skipped)
  const retry = !!status?.last && (!received || !!status.invalid)
  const issues = status?.diagnostics?.split(";") ?? []
  // Old receipts recorded only the shape of an unknown alphabetic unit.
  const repair =
    retry &&
    (issues.some((issue) => issue.endsWith(":count")) ||
      fields.every(([key]) => issues.some((issue) => issue.startsWith(key + ":unit:"))))
  const wrongType = retry && issues.some((issue) => issue.endsWith(":typeMismatch"))
  const stamp = status?.last
    ? new Date(status.last).toLocaleString("zh-CN", {
        month: "long",
        day: "numeric",
        hour: "2-digit",
        minute: "2-digit",
        hourCycle: "h23",
      })
    : ""
  const note = status?.weightStatus && messages[status.weightStatus]
  return (
    <Panel title="每日同步">
      <div className="stack phone-sync">
        <div className="shortcut-status">
          <div className="shortcut-head">
            <span className={"shortcut-icon" + (received ? " connected" : "")}>
              <Smartphone size={22} />
            </span>
            <div>
              <strong>
                {!status
                  ? busy
                    ? "读取中…"
                    : "连接状态未知"
                  : !paired
                    ? "连接 Apple 健康"
                    : received
                      ? "已收到健康样本"
                      : status.last
                        ? "已连接，未写入"
                        : "已配对，等待样本"}
              </strong>
              <small>
                {stamp
                  ? "最近请求 · " + stamp
                  : paired
                    ? "在 iPhone 上试运行一次"
                    : "体重 · 静息心率 · VO₂ max"}
              </small>
            </div>
            <button className="text-btn" disabled={busy} onClick={() => void update()}>
              <RefreshCw className={busy ? "spin" : ""} size={15} />
              刷新
            </button>
          </div>
          {!!stamp && (
            <div className="shortcut-receipt" role="status">
              {received ? (
                <span>
                  写入 {status?.imported ?? 0} 项 · 保留已有 {status?.skipped ?? 0} 项
                </span>
              ) : status?.invalid ? (
                <span>密钥有效，无需重新配对。</span>
              ) : (
                <span>未收到数据。请解锁 iPhone，检查「健康」读取权限后重试。</span>
              )}
              {!!status?.invalid && <SampleErrors status={status} />}
              {note && <span className={status?.weightStatus === "review" ? "sync-warn" : ""}>{note}</span>}
              {wrongType && (
                <span>请在指令中检查三处「查找健康样本」，类型依次为体重、静息心率和心肺适能。</span>
              )}
              {retry && !repair && (
                <a className="shortcut-external" href={runURL}>
                  重试「{label}」<ArrowUpRight size={16} />
                </a>
              )}
            </div>
          )}
          {status && (
            <button className="shortcut-goals" onClick={() => open({ kind: "prefs", calculate: true })}>
              <Scale size={19} />
              <span>
                {linked ? "按体重更新营养目标" : "设置营养目标"}
                <small>
                  {linked
                    ? prefs.profile!.weight + " kg · " + prefs.kcal + " 千卡 · 蛋白质 " + prefs.protein + " g"
                    : prefs.goalMode === "auto"
                      ? "已暂停，点此恢复"
                      : "填写资料并应用自动计算"}
                </small>
              </span>
              <ChevronRight size={16} />
            </button>
          )}
        </div>
        <ErrorMsg message={error} />
        {status && !paired && (
          <>
            <p className="subtle">
              生成密钥后即可下载，无需搭建指令。粘贴一次密钥并授权，网页关闭时也能同步。密钥不能读取日志或照片。
            </p>
            <button className="btn primary fill" disabled={busy} onClick={() => void update("POST")}>
              <KeyRound size={17} />
              生成配对密钥
            </button>
          </>
        )}
        {repair && (
          <div className="shortcut-install">
            <strong>如果 iPhone 只询问了步数权限</strong>
            <p className="subtle">
              在「快捷指令」里点旧指令右上角的「…」，复制第一项「文本」中的密钥。已保存密钥可跳过。
            </p>
            <DownloadShortcut href={download} paired={paired} active={received} secret="" repair />
            <p className="subtle">
              同名时选「替换」，粘贴密钥后运行。只允许读取体重、静息心率和心肺适能。找不到密钥时可在下方重新配对。
            </p>
            <a className="shortcut-external" href={runURL}>
              试运行新版指令 <ArrowUpRight size={16} />
            </a>
          </div>
        )}
        {!retry && (
          <DownloadShortcut
            href={download}
            key={status?.linked}
            paired={paired}
            active={received}
            secret={secret}
          />
        )}
        <Setup paired={paired} active={!!status?.last} />
        {paired && (
          <>
            <p className="subtle">
              同步时区 · {status?.timezone}。
              {timezone !== status?.timezone ? "当前时区不同，重新配对可更新。" : ""}
              按测量日期保存，保留手动修改与已删除项。
            </p>
            {confirm ? (
              <div className="soft-note warning">
                <strong>{confirm === "POST" ? "更换配对密钥？" : "解除当前配对？"}</strong>
                旧密钥会立即失效，已有记录会保留。
                {confirm === "POST" ? "请将新密钥粘贴至快捷指令。" : "可在 iPhone 上停用这条自动化。"}
                <div className="shortcut-controls">
                  <button className="text-btn" onClick={() => setConfirm(undefined)}>
                    取消
                  </button>
                  <button
                    className="text-btn destructive"
                    disabled={busy}
                    onClick={() => void update(confirm)}
                  >
                    {confirm === "POST" ? "确认更换" : "确认解除"}
                  </button>
                </div>
              </div>
            ) : (
              <div className="shortcut-controls">
                <button disabled={busy} className="text-btn" onClick={() => setConfirm("POST")}>
                  <KeyRound size={15} />
                  重新配对
                </button>
                <button disabled={busy} className="text-btn destructive" onClick={() => setConfirm("DELETE")}>
                  <Unlink size={15} />
                  解除配对
                </button>
              </div>
            )}
          </>
        )}
      </div>
    </Panel>
  )
}
