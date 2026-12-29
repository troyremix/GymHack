"use client"
import { useCallback, useEffect, useRef, useState } from "react"
type SpeechEvent = {
  results: ArrayLike<{ isFinal: boolean; 0: { transcript: string; confidence?: number } }>
}
type Engine = {
  lang: string
  interimResults: boolean
  continuous: boolean
  maxAlternatives: number
  start: () => void
  stop: () => void
  abort: () => void
  onresult: (event: SpeechEvent) => void
  onspeechend: () => void
  onend: () => void
  onerror: (e: { error: string }) => void
}
type EngineType = new () => Engine
export type SpeechState = {
  status: "idle" | "listening" | "processing" | "ready" | "fallback"
  text: string
  reason: string
  auto: boolean
  token: number
}
const initial: SpeechState = { status: "idle", text: "", reason: "", auto: false, token: 0 }
const tips: Record<string, string> = {
  "no-speech": "没听到声音。靠近手机再试一次，或用键盘听写。",
  "not-allowed": "麦克风或语音识别权限未开启。可在 Safari 网站设置中允许，或直接使用键盘听写。",
  "service-not-allowed": "系统语音识别暂不可用。请检查 Siri 设置，或切换到键盘听写。",
  network: "语音服务网络中断。可以重试，或用系统键盘听写。",
  "audio-capture": "没有可用的麦克风。请检查权限，或稍后重试。",
  "language-not-supported": "当前浏览器不支持普通话识别。可以改用键盘听写。",
}
export function useSpeech() {
  const [state, set] = useState<SpeechState>(initial)
  const session = useRef<{ cancel: () => void; stop: () => void } | null>(null)
  const reset = useCallback(() => {
    session.current?.cancel()
    session.current = null
    set(initial)
  }, [])
  useEffect(() => {
    const stopHidden = () => {
      if (document.visibilityState === "hidden" && session.current) reset()
    }
    document.addEventListener("visibilitychange", stopHidden)
    return () => {
      document.removeEventListener("visibilitychange", stopHidden)
      session.current?.cancel()
    }
  }, [reset])
  const start = useCallback(() => {
    session.current?.cancel()
    const tab = window as typeof window & {
      SpeechRecognition?: EngineType
      webkitSpeechRecognition?: EngineType
    }
    const Recognition = tab.SpeechRecognition || tab.webkitSpeechRecognition
    const token = Date.now()
    const fallback = (reason: string, text = "") =>
      set({ status: "fallback", reason, text, token, auto: false })
    if (!Recognition || !window.isSecureContext) {
      fallback("这个浏览器不能直接识别语音。轻点下方输入框，用键盘上的麦克风说一句即可。")
      return
    }
    let rec: Engine
    try {
      rec = new Recognition()
    } catch {
      fallback(tips["service-not-allowed"])
      return
    }
    let finalText = "",
      text = "",
      low = false,
      closed = false,
      stopping = false
    let timer: number = 0
    const finish = (reason = "") => {
      if (closed) return
      closed = true
      window.clearTimeout(timer)
      session.current = null
      if (reason || !text.trim()) fallback(reason || tips["no-speech"], text)
      else
        set({
          status: "ready",
          text,
          reason: low ? "语音识别信心较低，请核对" : finalText !== text ? "请检查听写的内容" : "",
          token,
          auto: !low && finalText === text,
        })
    }
    const stop = () => {
      if (closed || stopping) return
      stopping = true
      set((s) => ({ ...s, status: "processing" }))
      clearTimeout(timer)
      timer = window.setTimeout(() => {
        finish()
        try {
          rec.abort()
        } catch {}
      }, 2000)
      try {
        rec.stop()
      } catch {
        finish()
      }
    }
    const cancel = () => {
      closed = true
      window.clearTimeout(timer)
      try {
        rec.abort()
      } catch {}
    }
    session.current = { cancel, stop }
    rec.lang = "zh-CN"
    rec.interimResults = true
    rec.continuous = false
    rec.maxAlternatives = 1
    rec.onresult = (e) => {
      if (closed) return
      const all = Array.from(e.results)
      if (!all.length) return
      text = all
        .map((r) => r[0].transcript)
        .join("")
        .trim()
      finalText = all
        .filter((r) => r.isFinal)
        .map((r) => r[0].transcript)
        .join("")
        .trim()
      low = all.some((r) => r.isFinal && !!r[0].confidence && r[0].confidence < 0.52)
      set((s) => ({ ...s, text }))
      if (all.every((r) => r.isFinal) && !stopping) stop()
    }
    rec.onerror = (e) => finish(tips[e.error] || "语音识别已中断，可以点麦克风重试。")
    rec.onspeechend = stop
    rec.onend = () => finish()
    set({ status: "listening", text: "", reason: "", token, auto: false })
    timer = window.setTimeout(stop, 20000)
    try {
      rec.start()
    } catch {
      finish(tips["service-not-allowed"])
    }
  }, [])
  return { state, start, reset, stop: () => session.current?.stop() }
}
