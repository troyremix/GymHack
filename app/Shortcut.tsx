"use client"
import { useCallback, useEffect, useRef, useState } from "react"
import {
  ArrowUpRight,
  Check,
  ChevronDown,
  ChevronRight,
  Copy,
  KeyRound,
  RefreshCw,
  Scale,
  Smartphone,
  Unlink,
} from "lucide-react"
import { shortcutURL } from "../lib/shortcut"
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

function CopyField({ value, title, secret = false }: { value: string; title?: string; secret?: boolean }) {
  const [state, set] = useState<"ready" | "copied" | "manual">("ready")
  const caption = title ?? value
  return (
    <div className={"shortcut-copy" + (secret ? " secret" : "")}>
      <button
        aria-label={"复制" + caption}
        className={secret ? "btn primary fill" : "text-btn"}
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

function Setup({ paired, active, secret }: { paired: boolean; active: boolean; secret: string }) {
  return (
    <div className="shortcut-steps">
      <details open={paired && !active} className="guide">
        <summary>
          <b>1</b>选取三项健康数据
          <ChevronDown size={16} />
        </summary>
        <p>
          在 iPhone 上新建指令，取名「{label}」。添加 3
          个「查找健康样本」，类型依次选体重、静息心率、心肺适能（最大摄氧量）。
        </p>
        <p>
          每项都按「开始日期」从新到旧，限制为 1 项。去掉默认的日期限制，关闭填充缺失值。体重单位选
          kg。没有的指标可先跳过。
        </p>
        <a className="shortcut-external" href="shortcuts://create-shortcut">
          新建快捷指令 <ArrowUpRight size={16} />
        </a>
        <p>
          有登录 iCloud 的 Mac 也可用
          <a
            className="shortcut-inline"
            href="https://github.com/troyremix/GymHack/tree/main/integrations/iphone"
            target="_blank"
            rel="noopener noreferrer"
          >
            空白模板和签名说明
          </a>
          。
        </p>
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
        {secret && <CopyField secret value={secret} title="配对密钥" />}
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
      <details className="guide">
        <summary>
          <b>3</b>试运行并设为每天
          <ChevronDown size={16} />
        </summary>
        <p>
          保持 iPhone
          解锁，运行一次。允许读取选中的健康项目，并允许向上面的接收地址发送。回到这里点「刷新」，确认收到样本。
        </p>
        <a className="shortcut-external" href={"shortcuts://run-shortcut?name=" + encodeURIComponent(label)}>
          试运行「{label}」<ArrowUpRight size={16} />
        </a>
        <p>
          在「快捷指令 → 自动化」点 +，选「特定时间 → 每天 → 立即运行」，选「{label}
          」。旧系统可关闭「运行前询问」。
        </p>
        <p>
          锁屏时系统可能限制读取。建议选常用手机的时间，也可加一条「App → 健康 →
          打开时」用同一指令补同步。重复运行不会多记。
        </p>
      </details>
    </div>
  )
}

export function ShortcutPanel() {
  const { account, prefs, syncNow, open } = useApp()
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
        if (
          method === "POST" ||
          !current.paired ||
          current.imported ||
          current.skipped ||
          generation.current !== current.linked
        )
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
              ) : (
                <span>没有有效样本，请检查健康权限与字段。</span>
              )}
              {!!status?.invalid && (
                <span className="sync-warn">{status.invalid} 项格式或时间异常，请核对单位和日期。</span>
              )}
              {note && <span className={status?.weightStatus === "review" ? "sync-warn" : ""}>{note}</span>}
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
              配对后，快捷指令可以在网页关闭时写入样本。密钥不能查看日志或照片，随时可撤销。
            </p>
            <button className="btn primary fill" disabled={busy} onClick={() => void update("POST")}>
              <KeyRound size={17} />
              生成配对密钥
            </button>
          </>
        )}
        {paired && secret && (
          <div className="secret-box">
            <CopyField key={status?.linked} secret value={secret} title="配对密钥" />
            <p className="subtle">请复制到快捷指令的标头。关闭此页后密钥不再显示，请勿分享已配对的指令。</p>
          </div>
        )}
        <Setup paired={paired} active={received} secret={secret} />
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
