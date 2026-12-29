"use client"
import { useCallback, useEffect, useRef, useState } from "react"
import { Timer } from "lucide-react"
import { byKind, type Workout, type Entry } from "../lib/model"
import { dayKey, pad, pretty } from "../lib/date"
import { nextUp } from "../lib/training"
import { useApp } from "./shared"

type Clock = { id: string; end: number; date: string }
export function useRest(account: string, entries: Entry[], today: string) {
  const key = "gymhack-rest-" + account
  const [timer, set] = useState<Clock | null>(null)
  const write = useCallback(
    (next: Clock | null) => {
      set(next)
      try {
        if (next) sessionStorage.setItem(key, JSON.stringify(next))
        else sessionStorage.removeItem(key)
      } catch {}
    },
    [key],
  )
  useEffect(() => {
    try {
      const read = JSON.parse(sessionStorage.getItem(key) || "null")
      if (
        read &&
        read.date === dayKey() &&
        typeof read.id === "string" &&
        Number.isFinite(read.end) &&
        read.end > Date.now() - 600000 &&
        read.end < Date.now() + 3600000
      )
        set(read)
    } catch {}
  }, [key])
  const owner =
    timer &&
    entries.find(
      (w): w is Workout => w.kind === "workout" && w.id === timer.id && w.date === today && !w.warmup,
    )
  useEffect(() => {
    if (timer && today && (!owner || timer.date !== today)) write(null)
  }, [owner, timer, today, write])
  const start = (row: Workout, seconds: number) =>
    write({ id: row.id, date: row.date, end: Date.now() + seconds * 1000 })
  const extend = () => {
    if (timer) write({ ...timer, end: Math.max(Date.now(), timer.end) + 30000 })
  }
  return { timer, owner, start, extend, write }
}
export function readBack(text: string) {
  if (document.visibilityState !== "visible" || !window.speechSynthesis || !window.SpeechSynthesisUtterance)
    return
  try {
    const message = new SpeechSynthesisUtterance(text.replace(/kg/g, "公斤"))
    message.lang = "zh-CN"
    window.speechSynthesis.cancel()
    window.speechSynthesis.speak(message)
  } catch {}
}
export function RestStrip({ onTime }: { onTime?: () => void }) {
  const { rest, date, today, todayRows, day } = useApp()
  const { timer, owner } = rest
  const fired = useRef(0)
  const [now, set] = useState(() => Date.now())
  const end = timer?.end || 0
  const seconds = Math.max(0, Math.ceil((end - now) / 1000))
  useEffect(() => {
    if (!end) return
    const tick = () => set(Date.now())
    tick()
    const id = window.setInterval(tick, 500)
    document.addEventListener("visibilitychange", tick)
    return () => {
      clearInterval(id)
      document.removeEventListener("visibilitychange", tick)
    }
  }, [end])
  useEffect(() => {
    if (!timer || !owner || seconds || fired.current === end) return
    fired.current = end
    if (onTime && Date.now() - end < 2500 && document.visibilityState === "visible") onTime()
  }, [seconds, end, timer, owner, onTime])
  if (!owner || !timer || today !== date || now - end > 600000) return null
  const training = byKind(todayRows, "workout")
  const next = nextUp(day, training)
  const nextText = next
    ? next.next.name + " · 第 " + next.number + " 组"
    : day?.exercises.length
      ? "计划已完成"
      : owner.name + (owner.kg ? " · " + pretty(owner.kg, 2) + " kg" : "")
  return (
    <div className={"rest-strip" + (seconds ? "" : " ready")}>
      <div>
        <strong>
          <Timer size={16} />
          {seconds ? "休息 " + pad(Math.floor(seconds / 60)) + ":" + pad(seconds % 60) : "休息结束"}
        </strong>
        <small>
          {next ? "接着做 " : ""}
          {nextText}
        </small>
      </div>
      <button onClick={rest.extend} aria-label="休息加 30 秒">
        +30 秒
      </button>
      <button onClick={() => rest.write(null)}>{seconds ? "跳过" : "结束"}</button>
    </div>
  )
}
