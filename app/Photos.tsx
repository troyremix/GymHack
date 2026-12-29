"use client"
import { useState, useRef, useEffect, type CSSProperties } from "react"
import {
  Camera,
  LockKeyhole,
  Columns2,
  ChevronDown,
  Images,
  GripVertical,
  LoaderCircle,
  RefreshCw,
  Scan,
  UserRound,
  X,
} from "lucide-react"
import { base, byKind, angles, type Photo } from "../lib/model"
import { dayKey, fullDate, rangeDays, shortDate, timeOf, validDay } from "../lib/date"
import { comparisonPhoto, photoChanges, sequence, centered, type Alignment } from "../lib/compare"
import { Align, AlignedCamera, Playback } from "./PhotoTools"
import { compressPhoto } from "../lib/photo"
import {
  Panel,
  Submit,
  Numeric,
  PageHeading,
  DateField,
  ErrorMsg,
  Tabs,
  useApp,
  DeleteButton,
} from "./shared"

function useAlbum() {
  return byKind(useApp().entries, "photo").sort(
    (a, b) => b.date.localeCompare(a.date) || b.created - a.created,
  )
}
function PhotoImage({
  photo,
  eager = false,
  position,
}: {
  photo: Photo
  eager?: boolean
  position?: Alignment
}) {
  const { getPhoto } = useApp()
  const [src, update] = useState("")
  const [state, status] = useState<"loading" | "error" | "loaded">("loading")
  const [attempt, retry] = useState(0)
  const ref = useRef<HTMLSpanElement>(null)
  useEffect(() => {
    const target = ref.current
    let active = true,
      url = "",
      started = false
    status("loading")
    update("")
    async function load() {
      if (started) return
      started = true
      try {
        const file = await getPhoto(photo.id)
        if (!active) return
        url = URL.createObjectURL(file)
        update(url)
      } catch {
        if (active) status("error")
      }
    }
    let observer: IntersectionObserver | undefined
    if (eager || !target || typeof IntersectionObserver === "undefined") void load()
    else {
      observer = new IntersectionObserver(
        ([entry]) => {
          if (entry.isIntersecting) void load()
          else if (started && url) {
            // Release decoded images far outside the phone viewport.
            URL.revokeObjectURL(url)
            url = ""
            started = false
            update("")
            status("loading")
          }
        },
        { rootMargin: "450px" },
      )
      observer.observe(target)
    }
    return () => {
      active = false
      observer?.disconnect()
      if (url) URL.revokeObjectURL(url)
    }
  }, [photo.id, getPhoto, eager, attempt])
  return (
    <span className="photo-img" ref={ref}>
      {src && (
        <img
          src={src}
          style={
            position
              ? {
                  transform:
                    "translate(" + position.x + "%, " + position.y + "%) scale(" + position.zoom + ")",
                }
              : undefined
          }
          alt={fullDate(photo.date) + " " + photo.angle}
          draggable={false}
          onError={() => status("error")}
          onLoad={() => status("loaded")}
        />
      )}
      {state === "loading" && <LoaderCircle className="spin" size={23} />}
      {state === "error" && (
        <span
          className="photo-fail"
          onClick={(e) => {
            e.stopPropagation()
            retry((a) => a + 1)
          }}
        >
          <RefreshCw size={22} />
          重试
        </span>
      )}
    </span>
  )
}
export function Photos() {
  const { open } = useApp()
  const album = useAlbum()
  const [filter, set] = useState<"全部" | Photo["angle"]>("全部")
  const items = album.filter((p) => filter === "全部" || p.angle === filter)
  const photo = () => open({ kind: "photo" })
  return (
    <>
      <PageHeading
        title="体态相册"
        subtitle={
          <p className="muted">
            {album.length
              ? `${album.length} 张照片 · ${new Set(album.map((p) => p.date)).size} 天`
              : "按日期记录训练后的变化"}
          </p>
        }
        action={
          <button className="btn primary" onClick={photo}>
            <Camera size={19} />
            记照片
          </button>
        }
      />
      {album.length ? (
        <div className="album">
          <div className="album-tools">
            <Tabs label="拍摄角度" options={["全部", ...angles]} value={filter} set={set} />
            <button
              className="btn light"
              disabled={album.length < 2}
              onClick={() => open({ kind: "albumCompare", first: items[0] })}
            >
              <Columns2 size={18} />
              照片对比
            </button>
          </div>
          {album.length === 1 && <p className="subtle">再添加一张照片，即可并排或滑动对比。</p>}
          {items.length ? (
            <div className="photo-grid">
              {items.map((p) => (
                <button
                  className="photo-tile"
                  onClick={() => open({ kind: "photoView", photo: p })}
                  key={p.id}
                >
                  <PhotoImage photo={p} />
                  <div>
                    <strong>
                      {p.date.slice(0, 4) === dayKey().slice(0, 4) ? shortDate(p.date) : p.date}
                    </strong>
                    <span>{p.angle}</span>
                  </div>
                </button>
              ))}
            </div>
          ) : (
            <p className="muted center">这个角度还没有照片。</p>
          )}
        </div>
      ) : (
        <section className="album-empty surface">
          <div className="empty-frames" aria-hidden="true">
            <div>
              <UserRound strokeWidth={1} />
            </div>
            <div>
              <Scan strokeWidth={1.4} />
              <UserRound strokeWidth={1} />
            </div>
          </div>
          <h2>留下第一张训练照</h2>
          <p>在相近的光线和角度下拍摄。两张照片即可并排查看，或滑动对比细节。</p>
          <button className="btn dark large" onClick={photo}>
            <Camera size={19} />
            添加照片
          </button>
          <small>
            <LockKeyhole size={15} />
            仅自己可见，保存前移除位置等元数据
          </small>
        </section>
      )}
    </>
  )
}

type Draft = { url: string; blob: Blob; angle: Photo["angle"] }
export function PhotoPanel({ file }: { file?: File }) {
  const { date, close, save, today, go } = useApp()
  const [when, setDate] = useState(date)
  const [note, change] = useState("")
  const [angle, choose] = useState<Photo["angle"]>("正面")
  const [rows, setRows] = useState<Draft[]>([])
  const [waist, measure] = useState("")
  const [after, post] = useState(false)
  const [live, useCamera] = useState(false)
  const previous = useAlbum().find((p) => p.angle === angle && p.date <= when)
  const [issue, warn] = useState("")
  const [work, processing] = useState("")
  const camera = useRef<HTMLInputElement>(null)
  const gallery = useRef<HTMLInputElement>(null)
  const urls = useRef(new Set<string>())
  const version = useRef(0)
  const read = async (files: File[]) => {
    if (!files.length) return
    const token = ++version.current
    warn("")
    try {
      for (let i = 0; i < files.length; i++) {
        processing(`正在处理 ${i + 1} / ${files.length}`)
        const blob = await compressPhoto(files[i])
        if (version.current !== token) return
        const url = URL.createObjectURL(blob)
        urls.current.add(url)
        setRows((prev) => [...prev, { blob, url, angle }])
      }
    } catch (e) {
      warn(e instanceof Error ? e.message : "无法读取照片")
    } finally {
      if (version.current === token) processing("")
    }
  }
  useEffect(() => {
    if (file) void read([file])
    return () => {
      ++version.current
      urls.current.forEach((u) => URL.revokeObjectURL(u))
      urls.current.clear()
    }
  }, [])
  const submit = async () => {
    if (!validDay(when) || when > today) {
      warn("请选择今天或更早的日期")
      return
    }
    if (waist && !(Number(waist) >= 30 && Number(waist) <= 250)) {
      warn("请核对腰围，单位是厘米")
      return
    }
    const patches = rows.map((row, i) => ({
      entry: {
        ...base(when),
        created: Date.now() + i,
        kind: "photo" as const,
        angle: row.angle,
        note: note.trim(),
        waist: waist ? Number(waist) : undefined,
        afterTraining: after || undefined,
      },
      blob: row.blob,
    }))
    if (await save(patches, `已保存 ${rows.length} 张照片`)) {
      close()
      go("photos")
    }
  }
  const apply = (v: Photo["angle"]) => {
    choose(v)
    setRows((prev) => prev.map((row) => ({ ...row, angle: v })))
  }
  return (
    <Panel
      title="体态打卡"
      footer={
        !live && (
          <Submit disabled={!rows.length || !!work} onClick={submit}>
            {work || "保存照片" + (rows.length > 1 ? " (" + rows.length + ")" : "")}
          </Submit>
        )
      }
    >
      <div className="stack">
        <input
          ref={camera}
          hidden
          type="file"
          accept="image/*"
          aria-label="用相机拍照"
          capture="user"
          onChange={(e) => {
            void read(Array.from(e.target.files || []))
            e.target.value = ""
          }}
        />
        <input
          ref={gallery}
          hidden
          multiple
          type="file"
          accept="image/*"
          aria-label="选取相册图片"
          onChange={(e) => {
            void read(Array.from(e.target.files || []))
            e.target.value = ""
          }}
        />
        {live ? (
          <AlignedCamera
            previous={previous ? <PhotoImage photo={previous} eager /> : undefined}
            close={(msg) => {
              useCamera(false)
              warn(msg || "")
            }}
            snap={(file) => {
              useCamera(false)
              void read([file])
            }}
          />
        ) : (
          <>
            <div className="photo-actions">
              <button className="btn dark large" disabled={!!work} onClick={() => camera.current?.click()}>
                <Camera size={20} />
                拍一张
              </button>
              <button className="btn light large" disabled={!!work} onClick={() => gallery.current?.click()}>
                <Images size={20} />
                从相册选择
              </button>
            </div>
            {typeof navigator !== "undefined" &&
              typeof navigator.mediaDevices?.getUserMedia === "function" && (
                <button
                  className="text-btn camera-open"
                  disabled={!!work}
                  onClick={() => {
                    warn("")
                    useCamera(true)
                  }}
                >
                  <Scan size={17} />
                  {previous ? "对齐上次" + previous.angle + "照 · " : ""}10 秒自拍
                </button>
              )}
          </>
        )}
        <ErrorMsg message={issue} />
        {!live && rows.length > 0 && (
          <div className={"photo-previews" + (rows.length === 1 ? " single" : "")}>
            {rows.map((row, i) => (
              <div key={row.url}>
                <img src={row.url} alt={"预览照片 " + (i + 1)} />
                <button
                  aria-label={"移除照片 " + (i + 1)}
                  onClick={() => {
                    URL.revokeObjectURL(row.url)
                    urls.current.delete(row.url)
                    setRows((previous) => previous.filter((a) => a !== row))
                  }}
                >
                  <X size={16} />
                </button>
                {rows.length > 1 && (
                  <select
                    aria-label={"照片 " + (i + 1) + " 角度"}
                    value={row.angle}
                    onChange={(e) =>
                      setRows((prev) =>
                        prev.map((r) => (r === row ? { ...r, angle: e.target.value as Photo["angle"] } : r)),
                      )
                    }
                  >
                    {angles.map((a) => (
                      <option key={a}>{a}</option>
                    ))}
                  </select>
                )}
              </div>
            ))}
          </div>
        )}
        {rows.length < 2 && <Tabs options={angles} value={angle} set={apply} label="拍摄角度" />}
        {!live && (
          <>
            <DateField value={when} onChange={setDate} />
            {rows.length > 0 && (
              <div className="fields pair photo-measure">
                <Numeric value={waist} set={measure} label="腰围（选填）" placeholder="未量" suffix="cm" />
                <label className="checkbox">
                  <input type="checkbox" checked={after} onChange={(e) => post(e.target.checked)} />
                  训练后拍摄
                </label>
              </div>
            )}
            <label className="field">
              <span>备注（选填）</span>
              <input
                value={note}
                onChange={(e) => change(e.target.value)}
                maxLength={120}
                placeholder="如：背部训练后"
              />
            </label>
            <p className="subtle">
              照片将压缩到长边最多 1600 像素，移除拍摄位置后同步到私有相册。手机相册中的原件保持不变。
            </p>
          </>
        )}
      </div>
    </Panel>
  )
}
export function ViewerPanel({ photo }: { photo: Photo }) {
  const { open, remove, close } = useApp()
  const album = useAlbum()
  return (
    <Panel
      title={fullDate(photo.date) + " · " + photo.angle}
      wide
      footer={
        <button
          className="btn primary fill large"
          disabled={album.length < 2}
          onClick={() => open({ kind: "albumCompare", first: photo })}
        >
          <Columns2 size={19} />
          {album.length < 2 ? "再添加一张后可对比" : "选择照片对比"}
        </button>
      }
    >
      <div className="stack">
        <div className="single-photo">
          <PhotoImage photo={photo} eager />
        </div>
        {(photo.waist || photo.afterTraining) && (
          <small>
            {[photo.afterTraining ? "训练后拍摄" : "", photo.waist ? "腰围 " + photo.waist + " cm" : ""]
              .filter(Boolean)
              .join(" · ")}
          </small>
        )}
        {photo.note && <p>{photo.note}</p>}
        <DeleteButton
          label="删除照片"
          onClick={async () => {
            if (await remove(photo, "已从相册删除")) close()
          }}
        />
      </div>
    </Panel>
  )
}
export function ComparePanel({ first }: { first?: Photo }) {
  const album = useAlbum()
  const { entries } = useApp()
  const focus = first || album[0]
  const other = focus && (comparisonPhoto(album, focus) || focus)
  const [adjust, align] = useState(false)
  const [positions, setPositions] = useState<Record<string, Alignment>>({})
  const [play, watch] = useState(false)
  const [left, setLeft] = useState(!focus ? "" : other.date > focus.date ? focus.id : other.id)
  const [right, setRight] = useState(!focus ? "" : other.date > focus.date ? other.id : focus.id)
  const [style, choose] = useState<"并排" | "滑动">("并排")
  const [value, move] = useState(50)
  const a = album.find((p) => p.id === left),
    b = album.find((p) => p.id === right)
  if (!a || !b || a.id === b.id)
    return (
      <Panel title="照片对比">
        <p>请选择两张不同的照片。</p>
      </Panel>
    )
  const changes = photoChanges(a, b, entries)
  const photos = sequence(album, a.date > b.date ? a : b)
  if (play)
    return (
      <Panel title="近 90 天变化" wide>
        <Playback photos={photos} positions={positions} close={() => watch(false)} />
      </Panel>
    )
  return (
    <Panel title="照片对比" wide>
      <div className="stack">
        <div className="compare-top">
          <Tabs
            options={["并排", "滑动"] as const}
            value={style}
            set={(v) => {
              choose(v)
              align(false)
            }}
            label="对比方式"
          />
          <b>相隔 {Math.abs(rangeDays(a.date, b.date))} 天</b>
        </div>
        <div className="compare-select">
          {[a, b].map((p, i) => (
            <label className="photo-choice" key={i}>
              <span aria-hidden="true">
                <b>{p.date}</b>
                <small>
                  {p.angle} · {p.afterTraining ? "练后" : timeOf(p.created)} #
                  {album.length - album.findIndex((im) => im.id === p.id)}
                </small>
              </span>
              <ChevronDown size={16} aria-hidden="true" />
              <select
                aria-label={i === 0 ? "左侧照片" : "右侧照片"}
                value={p.id}
                onChange={(e) => {
                  const id = e.target.value
                  if (i === 0) {
                    setLeft(id)
                    if (id === right) setRight(left)
                  } else {
                    setRight(id)
                    if (id === left) setLeft(right)
                  }
                }}
              >
                {album.map((im, n) => (
                  <option key={im.id} value={im.id}>
                    {im.date} · {im.angle} · {timeOf(im.created)} #{album.length - n}
                  </option>
                ))}
              </select>
            </label>
          ))}
        </div>
        {style === "并排" ? (
          <div className={"compare-images" + (adjust ? " adjusting" : "")}>
            {[a, b].map((p, i) => (
              <Align
                key={p.id}
                active={adjust}
                position={positions[p.id] || centered}
                move={(pos) => setPositions((old) => ({ ...old, [p.id]: pos }))}
                side={i ? "右侧照片" : "左侧照片"}
              >
                <PhotoImage photo={p} eager position={positions[p.id]} />
              </Align>
            ))}
          </div>
        ) : (
          <div className="slider-compare" style={{ "--divide": value + "%" } as CSSProperties}>
            <PhotoImage photo={b} eager position={positions[b.id]} />
            <div className="before-image">
              <PhotoImage photo={a} eager position={positions[a.id]} />
            </div>
            <div className="crop-line">
              <GripVertical size={23} />
            </div>
            <input
              type="range"
              min="0"
              max="100"
              aria-label="移动照片分界线"
              value={value}
              onChange={(e) => move(Number(e.target.value))}
            />
          </div>
        )}
        <div className="inline-actions">
          <button
            className="text-btn"
            aria-pressed={adjust}
            onClick={() => {
              choose("并排")
              align(!adjust)
            }}
          >
            <Scan size={17} />
            {adjust ? "完成对齐" : "对齐照片"}
          </button>
          {photos.length >= 3 && !adjust && (
            <button className="text-btn" onClick={() => watch(true)}>
              近 90 天回放
            </button>
          )}
        </div>
        {adjust && <small className="subtle">拖动或双指缩放，点百分比复位。只调整本次对比。</small>}
        {!!changes.length && (
          <div className="compare-changes">
            {changes.map((line) => (
              <small key={line}>{line}</small>
            ))}
          </div>
        )}
        {(a.note || b.note) && (
          <div className="fields pair caption-pair">
            <span>{a.note}</span>
            <span>{b.note}</span>
          </div>
        )}
        {a.angle !== b.angle && <small>两张照片角度不同，选择相同角度更便于观察。</small>}
      </div>
    </Panel>
  )
}
