"use client"
import { useEffect, useRef, useState, type ReactNode, type PointerEvent } from "react"
import { Camera, Minus, Plus } from "lucide-react"
import { centered, clampAlign, type Alignment } from "../lib/compare"
import { type Photo } from "../lib/model"
import { useApp } from "./shared"

export function Align({
  children,
  position,
  move,
  side,
  active,
}: {
  children: ReactNode
  position: Alignment
  move: (p: Alignment) => void
  side: string
  active: boolean
}) {
  const points = useRef(new Map<number, { x: number; y: number }>())
  const start = useRef({ position, point: { x: 0, y: 0, distance: 0 } })
  const center = () => {
    const [a, b] = [...points.current.values()]
    return b
      ? { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, distance: Math.hypot(a.x - b.x, a.y - b.y) }
      : { x: a?.x || 0, y: a?.y || 0, distance: 0 }
  }
  const begin = (event: PointerEvent<HTMLDivElement>) => {
    if (!active) return
    event.currentTarget.setPointerCapture(event.pointerId)
    points.current.set(event.pointerId, { x: event.clientX, y: event.clientY })
    start.current = { point: center(), position }
  }
  const end = (event: PointerEvent<HTMLDivElement>) => {
    points.current.delete(event.pointerId)
    start.current = { position, point: center() }
  }
  const drag = (event: PointerEvent<HTMLDivElement>) => {
    if (!active || !points.current.has(event.pointerId)) return
    points.current.set(event.pointerId, { x: event.clientX, y: event.clientY })
    const current = center(),
      { point, position: origin } = start.current
    const el = event.currentTarget
    move(
      clampAlign({
        x: origin.x + ((current.x - point.x) * 100) / el.clientWidth,
        y: origin.y + ((current.y - point.y) * 100) / el.clientHeight,
        zoom: origin.zoom * (point.distance ? current.distance / point.distance : 1),
      }),
    )
  }
  return (
    <div className="align-frame">
      <div
        className={"align-photo" + (active ? " moving" : "")}
        onPointerDown={begin}
        onPointerMove={drag}
        onPointerUp={end}
        onPointerCancel={end}
        onLostPointerCapture={end}
      >
        {children}
      </div>
      {active && (
        <div className="align-controls">
          <button
            aria-label={"缩小" + side}
            onClick={() => move(clampAlign({ ...position, zoom: position.zoom - 0.1 }))}
          >
            <Minus size={16} />
          </button>
          <button aria-label={"重置" + side} onClick={() => move(centered)}>
            {Math.round(position.zoom * 100)}%
          </button>
          <button
            aria-label={"放大" + side}
            onClick={() => move(clampAlign({ ...position, zoom: position.zoom + 0.1 }))}
          >
            <Plus size={16} />
          </button>
        </div>
      )}
    </div>
  )
}

export function AlignedCamera({
  previous,
  snap,
  close,
}: {
  previous?: ReactNode
  snap: (file: File) => void
  close: (issue?: string) => void
}) {
  const video = useRef<HTMLVideoElement>(null)
  const [ready, set] = useState(false)
  const [end, countdown] = useState(0)
  const [remaining, tick] = useState(10)
  const [show, toggle] = useState(true)
  const capturing = useRef(false)
  const closeRef = useRef(close)
  closeRef.current = close
  useEffect(() => {
    let active = true
    let stream: MediaStream | undefined
    const stop = () => stream?.getTracks().forEach((t) => t.stop())
    const hide = () => {
      if (document.visibilityState === "hidden") {
        stop()
        closeRef.current()
      }
    }
    const launch = async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: "user", width: { ideal: 1440 }, height: { ideal: 1920 } },
          audio: false,
        })
        if (!active || !video.current) {
          stop()
          return
        }
        video.current.srcObject = stream
        video.current.muted = true
        await video.current.play()
        if (active) set(true)
      } catch {
        if (active) closeRef.current("无法打开实时预览。可以允许相机权限，或用「拍一张」和手机相册。")
      }
    }
    void launch()
    document.addEventListener("visibilitychange", hide)
    return () => {
      active = false
      stop()
      document.removeEventListener("visibilitychange", hide)
    }
  }, [])
  const take = () => {
    const v = video.current
    if (!v || !v.videoWidth || !v.videoHeight || capturing.current) return
    capturing.current = true
    const frame = document.createElement("canvas")
    frame.width = v.videoWidth
    frame.height = v.videoHeight
    const ctx = frame.getContext("2d")
    if (!ctx) {
      close("相机拍摄失败，请用系统相机。")
      return
    }
    ctx.drawImage(v, 0, 0)
    frame.toBlob(
      (b) => {
        frame.width = 1
        frame.height = 1
        if (!video.current) return
        if (b) snap(new File([b], "check-in.jpg", { type: "image/jpeg" }))
        else close("无法保存相机画面，请重拍。")
      },
      "image/jpeg",
      0.96,
    )
  }
  useEffect(() => {
    if (!end) return
    const id = window.setInterval(() => {
      const left = Math.max(0, Math.ceil((end - Date.now()) / 1000))
      tick(left)
      if (!left) {
        clearInterval(id)
        countdown(0)
        if (document.visibilityState === "visible") take()
      }
    }, 150)
    return () => clearInterval(id)
  }, [end])
  return (
    <div className="stack tight">
      <div className="camera-stage">
        <video ref={video} muted autoPlay playsInline aria-label="相机实时画面" />
        {show && previous && <div className="ghost">{previous}</div>}
        {!ready && <span>正在打开相机…</span>}
        {!!end && <strong>{remaining}</strong>}
      </div>
      <div className="inline-actions">
        <button className="text-btn" onClick={() => close()}>
          关闭相机
        </button>
        {previous && (
          <button className="text-btn" aria-pressed={show} onClick={() => toggle(!show)}>
            {show ? "隐藏" : "显示"}上次照片
          </button>
        )}
      </div>
      <div className="photo-actions">
        <button className="btn dark" disabled={!ready} onClick={take}>
          <Camera size={17} />
          立即拍摄
        </button>
        <button
          className="btn light"
          disabled={!ready}
          onClick={() => {
            tick(10)
            countdown(end ? 0 : Date.now() + 10000)
          }}
        >
          {end ? "取消倒计时" : "10 秒自拍"}
        </button>
      </div>
    </div>
  )
}

export function Playback({
  photos,
  positions,
  close,
}: {
  photos: Photo[]
  positions: Record<string, Alignment>
  close: () => void
}) {
  const { getPhoto } = useApp()
  const canvas = useRef<HTMLCanvasElement>(null)
  const [step, progress] = useState(0)
  const [url, ready] = useState("")
  const [type, ext] = useState("")
  const [warning, warn] = useState("")
  const [run, restart] = useState(0)
  const [done, finish] = useState(false)
  useEffect(() => {
    let active = true,
      link = "",
      stream: MediaStream | undefined,
      recorder: MediaRecorder | undefined
    let wake: (() => void) | undefined
    const frames: Blob[] = []
    const draw = async () => {
      const c = canvas.current,
        ctx = c?.getContext("2d")
      if (!c || !ctx) return
      const mime =
        typeof MediaRecorder !== "undefined" &&
        MediaRecorder.isTypeSupported &&
        ["video/mp4", "video/webm;codecs=vp8", "video/webm"].find((t) => MediaRecorder.isTypeSupported(t))
      for (const [i, p] of photos.entries()) {
        const photo = await getPhoto(p.id)
        if (!active) return
        const image = new Image()
        const src = URL.createObjectURL(photo)
        try {
          image.src = src
          await image.decode()
          if (!active) return
          const { x, y, zoom } = positions[p.id] || centered
          const scale = Math.min(c.width / image.width, c.height / image.height) * zoom
          const w = image.width * scale,
            h = image.height * scale
          ctx.fillStyle = "#161914"
          ctx.fillRect(0, 0, c.width, c.height)
          ctx.drawImage(
            image,
            (c.width - w) / 2 + (x * c.width) / 100,
            (c.height - h) / 2 + (y * c.height) / 100,
            w,
            h,
          )
          ctx.fillStyle = "#111a"
          ctx.fillRect(18, c.height - 65, 182, 44)
          ctx.fillStyle = "#fff"
          ctx.font = "bold 25px sans-serif"
          ctx.fillText(p.date, 30, c.height - 34)
          if (i === 0 && mime && c.captureStream) {
            try {
              stream = c.captureStream(12)
              recorder = new MediaRecorder(stream, { mimeType: mime })
              recorder.ondataavailable = (e) => {
                if (e.data.size > 0) frames.push(e.data)
              }
              recorder.onstop = () => {
                stream?.getTracks().forEach((t) => t.stop())
                if (!active || !frames.length) return
                link = URL.createObjectURL(new Blob(frames, { type: mime }))
                ext(mime.startsWith("video/mp4") ? "mp4" : "webm")
                ready(link)
              }
              recorder.start()
              ctx.fillText(p.date, 30, c.height - 34)
            } catch {
              stream?.getTracks().forEach((t) => t.stop())
              recorder = undefined
            }
          }
          progress(i + 1)
        } finally {
          URL.revokeObjectURL(src)
        }
        await new Promise<void>((resolve) => {
          const timer = window.setTimeout(resolve, Math.max(240, Math.min(900, 14000 / photos.length)))
          wake = () => {
            clearTimeout(timer)
            resolve()
          }
        })
        if (!active) return
      }
      if (recorder?.state === "recording") recorder.stop()
      finish(true)
    }
    const stop = () => {
      active = false
      wake?.()
      if (recorder?.state === "recording") recorder.stop()
      stream?.getTracks().forEach((t) => t.stop())
      if (link) URL.revokeObjectURL(link)
    }
    void draw().catch(() => {
      if (active) {
        stop()
        warn("照片暂时无法读取，请联网后重试。")
      }
    })
    return stop
  }, [run])
  return (
    <div className="stack tight">
      <canvas className="movie" width="540" height="900" ref={canvas} aria-label="体态变化回放" />
      <div className="inline-actions">
        <small>
          {photos[0].angle} · {step} / {photos.length} 天
        </small>
        {done && (
          <button
            className="text-btn"
            onClick={() => {
              finish(false)
              ready("")
              progress(0)
              restart((i) => i + 1)
            }}
          >
            重播
          </button>
        )}
        {url && (
          <a className="text-btn" download={"GymHack-" + photos.at(-1)?.date + "." + type} href={url}>
            下载视频
          </a>
        )}
        <button className="text-btn" onClick={close}>
          返回对比
        </button>
      </div>
      <small className="subtle">{warning || "仅在本机合成。支持视频录制的浏览器会在回放后显示下载。"}</small>
    </div>
  )
}
