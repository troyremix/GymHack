"use client"
import { useEffect, useRef, useState, type PointerEvent } from "react"
import { SquarePen } from "lucide-react"
import { timeOf } from "../lib/date"
import { sameWorkout } from "../lib/journal"
import type { Workout } from "../lib/model"
import { formatSet } from "../lib/workout-text"
import { useApp } from "./shared"

type Gesture = {
  pointer: number
  x: number
  y: number
  timer?: number
  axis?: "x" | "y"
}

export function WorkoutRows({ entries }: { entries: Workout[] }) {
  const { open, save, busy } = useApp()
  const [active, setActive] = useState<{ entry: Workout; confirm?: boolean }>()
  const [drag, setDrag] = useState<{ id: string; dx: number }>()
  const revealed = useRef<HTMLDivElement>(null)
  const gesture = useRef<Gesture | null>(null)
  const suppressClick = useRef(false)
  const current = active && entries.find((e) => e.id === active.entry.id)

  useEffect(() => () => window.clearTimeout(gesture.current?.timer), [])
  useEffect(() => {
    if (!active) return
    if (!sameWorkout(current, active.entry)) {
      setActive(undefined)
      return
    }
    const outside = (event: Event) => {
      if (!revealed.current?.contains(event.target as Node)) setActive(undefined)
    }
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        revealed.current?.querySelector("button")?.focus({ preventScroll: true })
        setActive(undefined)
      }
    }
    document.addEventListener("pointerdown", outside, true)
    document.addEventListener("focusin", outside)
    document.addEventListener("keydown", escape)
    return () => {
      document.removeEventListener("pointerdown", outside, true)
      document.removeEventListener("focusin", outside)
      document.removeEventListener("keydown", escape)
    }
  }, [active, current])

  function begin(event: PointerEvent, entry: Workout, shown: boolean) {
    if (event.button !== 0 || !event.isPrimary) return
    window.clearTimeout(gesture.current?.timer)
    suppressClick.current = false
    const start: Gesture = { pointer: event.pointerId, x: event.clientX, y: event.clientY }
    gesture.current = start
    const button = (event.target as Element).closest("button")
    if (event.isTrusted) button?.setPointerCapture(event.pointerId)
    if (!shown)
      start.timer = window.setTimeout(() => {
        suppressClick.current = true
        setActive({ entry })
      }, 500)
  }

  function move(event: PointerEvent, entry: Workout) {
    const start = gesture.current
    if (!start || start.pointer !== event.pointerId) return
    const dx = event.clientX - start.x
    const dy = event.clientY - start.y
    if (!start.axis) {
      if (Math.max(Math.abs(dx), Math.abs(dy)) < 8) return
      window.clearTimeout(start.timer)
      suppressClick.current = true
      start.axis = Math.abs(dx) > Math.abs(dy) * 1.3 ? "x" : "y"
    }
    if (start.axis === "x") setDrag({ id: entry.id, dx })
  }

  function finish(event: PointerEvent, entry?: Workout) {
    const start = gesture.current
    if (!start || start.pointer !== event.pointerId) return
    window.clearTimeout(start.timer)
    gesture.current = null
    setDrag(undefined)
    if (!entry || start.axis !== "x") return
    const dx = event.clientX - start.x
    if (dx <= -40) setActive({ entry })
    if (dx >= 40) setActive(undefined)
  }

  function discard(entry: Workout, count: number) {
    if (busy || !active || !sameWorkout(entry, active.entry)) return
    setActive(undefined)
    const patch =
      count === entry.sets ? { entry, remove: true } : { entry: { ...entry, sets: entry.sets - count } }
    void save([{ ...patch, expectedWorkout: entry }], `已删除 ${count} 组`, true, false)
  }

  return entries.map((entry) => {
    const shown = !!active && sameWorkout(entry, active.entry)
    const confirming = shown && active.confirm
    const dx = drag?.id === entry.id ? drag.dx : undefined
    return (
      <div
        key={entry.id}
        ref={shown ? revealed : undefined}
        className="workout-entry"
        data-open={shown}
        onPointerDown={(event) => begin(event, entry, shown)}
        onPointerMove={(event) => move(event, entry)}
        onPointerUp={(event) => finish(event, entry)}
        onPointerCancel={finish}
        onLostPointerCapture={finish}
        onContextMenu={(event) => event.preventDefault()}
        onClickCapture={(event) => {
          // Safari can dispatch a click after the finger lifts, including after a long press.
          if (suppressClick.current && event.detail) {
            event.preventDefault()
            event.stopPropagation()
          }
        }}
      >
        <button
          className="line-button"
          aria-expanded={shown}
          aria-keyshortcuts="Delete"
          title="轻点编辑，左滑或长按显示删除选项"
          onKeyDown={(event) => {
            if (event.key === "Delete") setActive({ entry })
          }}
          onClick={() => (shown ? setActive(undefined) : open({ kind: "workout", entry }))}
        >
          <small>{timeOf(entry.created)}</small>
          <span>
            {entry.warmup ? "热身 · " : ""}
            {formatSet(entry)}
          </span>
          <SquarePen size={16} />
        </button>
        <div
          className="workout-actions"
          inert={!shown}
          style={
            dx === undefined
              ? undefined
              : {
                  visibility: "visible",
                  transition: "none",
                  transform: `translateX(clamp(0px, calc(${shown ? "0%" : "100%"} + ${dx}px), 100%))`,
                }
          }
        >
          {entry.sets === 1 ? (
            <button disabled={busy} className="danger" onClick={() => discard(entry, 1)}>
              删除
            </button>
          ) : confirming ? (
            <>
              <button className="danger" disabled={busy} onClick={() => discard(entry, entry.sets)}>
                确认删除 {entry.sets} 组
              </button>
              {/* Keep confirmation away from the original tap target to guard against double taps. */}
              <button className="passive" onClick={() => setActive(undefined)}>
                取消
              </button>
            </>
          ) : (
            <>
              <button className="remove-set" disabled={busy} onClick={() => discard(entry, 1)}>
                删 1 组
              </button>
              <button className="danger" disabled={busy} onClick={() => setActive({ entry, confirm: true })}>
                删整条
              </button>
            </>
          )}
        </div>
      </div>
    )
  })
}
