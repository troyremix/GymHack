"use client"
import { useEffect, useState } from "react"
import { Check, RefreshCw } from "lucide-react"
import { appVersion } from "../lib/version"
import { useApp } from "./shared"

type Status = "checking" | "current" | "update" | "unknown"

function refreshApp() {
  const url = new URL(location.href)
  url.searchParams.set("settings", "version")
  location.replace(url)
}

export function AppVersion({ edited }: { edited: boolean }) {
  const { account, busy } = useApp()
  const [status, setStatus] = useState<Status>("checking")
  const [attempt, setAttempt] = useState(0)
  const retry = () => setAttempt((n) => n + 1)

  useEffect(() => {
    let active = true
    const controller = new AbortController()
    const timer = window.setTimeout(() => controller.abort(), 8000)
    async function check() {
      setStatus("checking")
      try {
        const res = await fetch("/api/version", {
          headers: { "X-GymHack-Account": account },
          cache: "no-store",
          redirect: "error",
          signal: controller.signal,
        })
        const data = res.ok ? await res.json() : null
        if (!active) return
        const live = data && typeof data === "object" && "version" in data ? data.version : null
        if (typeof live !== "string" || !/^v\d+\.\d+\.\d+ \(\d+\)$/.test(live)) setStatus("unknown")
        else setStatus(live === appVersion ? "current" : "update")
      } catch {
        if (active) setStatus("unknown")
      } finally {
        window.clearTimeout(timer)
      }
    }
    void check()
    const resume = () => {
      if (document.visibilityState === "visible") retry()
    }
    const offline = () => {
      active = false
      controller.abort()
      setStatus("unknown")
    }
    window.addEventListener("online", resume)
    window.addEventListener("offline", offline)
    document.addEventListener("visibilitychange", resume)
    return () => {
      active = false
      window.clearTimeout(timer)
      controller.abort()
      window.removeEventListener("online", resume)
      window.removeEventListener("offline", offline)
      document.removeEventListener("visibilitychange", resume)
    }
  }, [account, attempt])

  return (
    <div className="app-version">
      <span>GymHack {appVersion}</span>
      <div role="status" aria-atomic="true">
        {status === "checking" ? (
          "检查中…"
        ) : status === "current" ? (
          <button type="button" onClick={retry} title="重新检查版本">
            <Check size={14} /> 已是最新版
          </button>
        ) : status === "unknown" ? (
          <button type="button" onClick={retry}>
            暂时无法检查 · 重试
          </button>
        ) : edited ? (
          "有新版，请先保存"
        ) : (
          <button type="button" className="refresh-version" disabled={busy} onClick={refreshApp}>
            <RefreshCw size={13} /> 有新版 · 刷新
          </button>
        )}
      </div>
    </div>
  )
}
