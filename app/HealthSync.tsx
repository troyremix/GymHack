"use client"
import { useEffect, useRef, useState } from "react"
import { FileUp, RefreshCw, Settings2, Smartphone } from "lucide-react"
import { dayKey, timeOf } from "../lib/date"
import { useApp } from "./shared"
import {
  receiptResult,
  received,
  requestShortcut,
  runURL,
  shortcutListeners,
  type Status,
} from "./shortcut-status"

type Phase = ReturnType<typeof receiptResult> | "idle" | "offline" | "error" | "timeout"

function caption(phase: Phase, status?: Status) {
  if (phase === "offline") return "请联网后重试"
  if (phase === "error") return "请检查网络和登录"
  if (phase === "timeout") return "未收到回执，检查指令"
  if (phase === "waiting") return "等待快捷指令…"
  if (!status) return "读取同步状态…"
  if (!status.paired) return "尚未配对快捷指令"
  if (phase === "updated") return "已同步，更新 " + status.imported + " 项"
  if (phase === "unchanged") return "已同步，暂无新数据"
  if (!status.last) return "已配对，等待首次同步"
  if (!received(status)) return "未收到健康数据"
  if (status.invalid) return "部分指标未同步"
  const date = new Date(status.last)
  const day = dayKey(date) === dayKey() ? "" : date.getMonth() + 1 + "/" + date.getDate() + " "
  return "上次同步 " + day + timeOf(status.last)
}

function useHealthSync() {
  const { account, syncNow } = useApp()
  const [status, setStatus] = useState<Status>()
  const [phase, setPhase] = useState<Phase>("idle")
  const begin = useRef<() => boolean>(() => false)

  useEffect(() => {
    let latest: Status | undefined
    let before: Status | undefined
    let deadline = 0
    let delay = 0
    let timer: number | undefined
    let request: AbortController | undefined

    function cancel() {
      window.clearTimeout(timer)
      request?.abort()
      request = undefined
    }
    function finish(result: Phase) {
      cancel()
      before = undefined
      setPhase(result)
    }
    function accept(current: Status) {
      if (before) {
        const result = receiptResult(before, current)
        if (result === "waiting") {
          const remaining = deadline - Date.now()
          if (remaining <= 0) return finish("timeout")
          if (remaining <= 1000) {
            timer = window.setTimeout(() => finish("timeout"), remaining)
            return
          }
          delay = Math.min(4000, delay * 2)
          timer = window.setTimeout(check, Math.min(delay, remaining - 1000))
          return
        }
        finish(result)
        if (result !== "changed" && received(current)) syncNow()
      } else {
        setPhase("idle")
      }
      latest = current
      setStatus(current)
    }
    async function check() {
      cancel()
      if (document.visibilityState !== "visible") return
      if (!navigator.onLine) return finish("offline")
      // iOS can suspend the PWA while Shortcuts is running. Even if the
      // deadline passed in the background, read once on return, then stop.
      const controller = new AbortController()
      request = controller
      const remaining = deadline - Date.now()
      timer =
        before && remaining > 0 && remaining < 6000
          ? window.setTimeout(() => finish("timeout"), remaining)
          : window.setTimeout(() => finish("error"), 6000)
      try {
        const { status } = await requestShortcut(account, controller.signal)
        if (controller.signal.aborted) return
        window.clearTimeout(timer)
        request = undefined
        accept(status)
      } catch {
        if (!controller.signal.aborted) finish(navigator.onLine ? "error" : "offline")
      }
    }
    begin.current = () => {
      if (before || !latest?.paired) return false
      if (!navigator.onLine) {
        finish("offline")
        return false
      }
      cancel()
      before = latest
      deadline = Date.now() + 15000
      delay = 1000
      setPhase("waiting")
      timer = window.setTimeout(check, delay)
      return true
    }
    const onSettings = (owner: string, current: Status) => {
      if (owner !== account) return
      cancel()
      accept(current)
    }
    const offline = () => finish("offline")
    shortcutListeners.add(onSettings)
    document.addEventListener("visibilitychange", check)
    window.addEventListener("pageshow", check)
    window.addEventListener("online", check)
    window.addEventListener("offline", offline)
    void check()
    return () => {
      cancel()
      shortcutListeners.delete(onSettings)
      document.removeEventListener("visibilitychange", check)
      window.removeEventListener("pageshow", check)
      window.removeEventListener("online", check)
      window.removeEventListener("offline", offline)
    }
  }, [account, syncNow])
  return { status, phase, begin } as const
}

export function HealthHeading() {
  const { open } = useApp()
  const { status, phase, begin } = useHealthSync()
  const waiting = phase === "waiting"
  const settings = () => open({ kind: "shortcut" })
  return (
    <div className="page-heading health-heading">
      <h1>健康趋势</h1>
      {status?.paired ? (
        <a
          className="btn primary health-sync-run"
          href={runURL}
          aria-disabled={waiting}
          onClick={(event) => {
            // Keep the native URL navigation inside the tap gesture. Never
            // await network IO or send a credential to the Shortcuts app.
            if (
              !/iPhone|iPad|iPod/.test(navigator.userAgent) &&
              !(navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1)
            ) {
              event.preventDefault()
              settings()
            } else if (!begin.current()) event.preventDefault()
          }}
        >
          <RefreshCw className={waiting ? "spin" : ""} size={17} />
          {waiting ? "同步中…" : "立即同步"}
        </a>
      ) : (
        <button className="btn primary" onClick={settings}>
          <Smartphone size={17} />
          {status ? "连接 Apple 健康" : "同步设置"}
        </button>
      )}
      <div className="health-sync-line">
        <span className="health-sync-status" role="status" data-phase={phase}>
          {caption(phase, status)}
        </span>
        <button className="text-btn" onClick={settings}>
          <Settings2 size={15} /> 每日同步
        </button>
        <button className="text-btn" onClick={() => open({ kind: "healthImport" })}>
          <FileUp size={15} /> 导入数据
        </button>
      </div>
    </div>
  )
}
