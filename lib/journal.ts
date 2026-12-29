import { openDB, type DBSchema, type IDBPDatabase } from "idb"
import {
  changeSchema,
  maxChangeBytes,
  newRevision,
  sizeBytes,
  type Entry,
  type Workout,
  type BestRevision,
  type Change,
  type RemotePage,
  type Row,
} from "./model"

// Older queues can contain Blob objects. WebKit in private or ephemeral
// contexts only supports serializable bytes in IndexedDB, so new photos
// are stored as ArrayBuffers until the server confirms the upload.
type Pending = { change: Change; photo: boolean; bytes?: ArrayBuffer; blob?: Blob }
interface JournalDB extends DBSchema {
  entries: { key: string; value: Change }
  pending: { key: string; value: Pending }
  meta: { key: string; value: number }
}
export type SyncState = "opening" | "syncing" | "synced" | "offline" | "signIn" | "error" | "unavailable"
export type JournalState = { entries: Entry[]; sync: SyncState; count: number; last: number }
export const initialState: JournalState = { entries: [], sync: "opening", count: 0, last: 0 }
export type Patch = {
  entry: Entry
  remove?: boolean
  blob?: Blob
  // undefined means unchecked, null requires the record to still be absent.
  expectedWorkout?: Workout | null
  expectedBest?: BestRevision | null
}
// These two entry types are flat. Include optional flags, independent of key order.
function matchesSnapshot(current: Entry | null | undefined, expected: Workout | BestRevision | null) {
  if (expected === null) return current == null
  if (current?.kind !== expected.kind) return false
  const keys = Object.keys({ ...current, ...expected })
  return keys.every((key) => Reflect.get(current, key) === Reflect.get(expected, key))
}
export function sameWorkout(current: Entry | null | undefined, expected: Workout) {
  return matchesSnapshot(current, expected)
}
export type Save = (items: Patch[]) => Promise<void>
type Transport = (input: string, opts: RequestInit) => Promise<Response>

class Reject extends Error {
  constructor(public status: number) {
    super("Sync " + status)
  }
}
export class Journal {
  private db: Promise<IDBPDatabase<JournalDB>>
  private current: JournalState = initialState
  private syncing: Promise<void> | null = null
  private running = false
  private again = false
  private channel: BroadcastChannel | null = null
  private changed = 0
  constructor(
    private account: string,
    private notify: (state: JournalState) => void,
    private transport: Transport = (url, init) => fetch(url, init),
    dbName = "gymhack-v1-" + account,
  ) {
    this.db = openDB<JournalDB>(dbName, 1, {
      upgrade(db) {
        db.createObjectStore("entries")
        db.createObjectStore("pending")
        db.createObjectStore("meta")
      },
    })
  }
  private emit(delta: Partial<JournalState>) {
    this.current = { ...this.current, ...delta }
    if (this.running) this.notify(this.current)
  }
  async start() {
    this.running = true
    try {
      await this.db
      if (!this.running) return
      if (typeof BroadcastChannel !== "undefined") {
        this.channel = new BroadcastChannel("gymhack-" + this.account)
        this.channel.onmessage = () => {
          void this.refresh().then(() => {
            if (this.current.count) void this.sync()
          })
        }
      }
      await this.refresh()
      if (this.running) await this.sync()
    } catch {
      this.emit({ sync: "unavailable" })
    }
  }
  close() {
    this.running = false
    this.channel?.close()
    this.channel = null
    void this.db.then((db) => db.close()).catch(() => {})
  }
  private async refresh() {
    const ticket = ++this.changed
    const db = await this.db
    const tx = db.transaction(["entries", "pending", "meta"])
    const [entries, count, last] = await Promise.all([
      tx.objectStore("entries").getAll(),
      tx.objectStore("pending").count(),
      tx.objectStore("meta").get("last"),
    ])
    if (ticket !== this.changed) return
    this.emit({
      entries: entries.flatMap((c) => (c.data ? [c.data] : [])).sort((a, b) => b.created - a.created),
      count,
      last: last || 0,
    })
  }
  async save(items: Patch[]) {
    if (!items.length) return
    const db = await this.db
    const unique = [...new Map(items.map((p) => [p.entry.id, p])).values()]
    // Finish decoding before the transaction opens. Waiting for file IO
    // inside a transaction can close it automatically on Safari.
    const pictures = new Map<string, ArrayBuffer>()
    for (const p of unique) {
      if (p.entry.kind !== "photo" || p.remove) continue
      if (!p.blob) throw new Error("没有找到照片")
      pictures.set(p.entry.id, await p.blob.arrayBuffer())
    }
    const tx = db.transaction(["entries", "pending"], "readwrite")
    const table = tx.objectStore("entries")
    const pending = tx.objectStore("pending")
    try {
      // A multi-year Apple Health import can contain thousands of daily
      // samples. Queue small groups of independent requests per transaction.
      for (let offset = 0; offset < unique.length; offset += 64) {
        const chunk = unique.slice(offset, offset + 64)
        const previous = await Promise.all(chunk.map((p) => table.get(p.entry.id)))
        const changes = chunk.map((p, i) => {
          const id = p.entry.id
          if (p.expectedWorkout !== undefined && !matchesSnapshot(previous[i]?.data, p.expectedWorkout))
            throw new Error("这组训练已变更，请在训练记录中核对")
          if (p.expectedBest !== undefined && !matchesSnapshot(previous[i]?.data, p.expectedBest))
            throw new Error("个人纪录已变更，请重新打开核对")
          const change = changeSchema.parse({
            id,
            rev: newRevision(previous[i]?.rev),
            data: p.remove ? null : p.entry,
          })
          if (sizeBytes(JSON.stringify(change)) > maxChangeBytes) throw new Error("一次记录太长，请分开保存")
          return { change, photo: p.entry.kind === "photo", bytes: pictures.get(id) }
        })
        await Promise.all(
          changes.flatMap((item) => [
            table.put(item.change, item.change.id),
            pending.put(item, item.change.id),
          ]),
        )
      }
      await tx.done
    } catch (e) {
      try {
        tx.abort()
      } catch {}
      await tx.done.catch(() => {})
      if (e instanceof Error && e.name === "QuotaExceededError")
        throw new Error("设备存储空间不足，请清理空间后重试")
      if (e instanceof Error && e.name === "ZodError") throw new Error("请检查记录中的数字、日期和文字长度")
      throw e
    }
    await this.refresh()
    this.channel?.postMessage("saved")
    void this.sync()
  }
  private async request(path: string, init: RequestInit = {}) {
    const ctrl = new AbortController()
    const timer = setTimeout(() => ctrl.abort(), 35000)
    try {
      const r = await this.transport("/api/" + path, {
        ...init,
        cache: "no-store",
        redirect: "error",
        credentials: "same-origin",
        headers: { "X-GymHack-Account": this.account, ...init.headers },
        signal: ctrl.signal,
      })
      if (!r.ok) throw new Reject(r.status)
      return r
    } finally {
      clearTimeout(timer)
    }
  }
  private async json<T>(path: string, init?: RequestInit): Promise<T> {
    const r = await this.request(path, init)
    if (!r.headers.get("content-type")?.includes("application/json")) throw new Reject(401)
    return (await r.json()) as T
  }
  async photo(id: string) {
    const db = await this.db
    const cached = await db.get("pending", id)
    if (cached?.bytes) return new Blob([cached.bytes], { type: "image/jpeg" })
    if (cached?.blob) return cached.blob
    const r = await this.request("photos/" + id)
    if (!r.headers.get("Content-Type")?.startsWith("image/jpeg")) throw new Error("照片格式有误")
    return r.blob()
  }
  private async merge(rows: Row[], sent?: Pending[]) {
    const db = await this.db
    const tx = db.transaction(["entries", "pending", "meta"], "readwrite")
    const entries = tx.objectStore("entries")
    const pending = tx.objectStore("pending")
    const meta = tx.objectStore("meta")
    const sentRev = new Map(sent?.map((p) => [p.change.id, p.change.rev]))
    let changed = false
    for (const row of rows) {
      const { id, rev, data } = row
      const waiting = await pending.get(id)
      if (waiting) {
        if (waiting.change.rev !== sentRev.get(id)) continue
        await pending.delete(id)
        changed = true
      }
      const old = await entries.get(id)
      if (!old || old.rev < rev || (waiting && rev !== old.rev)) {
        await entries.put({ id, rev, data }, id)
        changed = true
      }
    }
    // A write acknowledgment may skip unrelated records. Only advance the
    // cursor after pulling the complete, ordered change page.
    if (!sent && rows.length)
      await meta.put(Math.max((await meta.get("cursor")) || 0, rows[rows.length - 1].seq), "cursor")
    await tx.done
    return changed
  }
  private async upload() {
    const db = await this.db
    // Only read one queued image at a time, even when many were selected.
    const tasks: Pending[] = []
    let cursor = await db.transaction("pending").store.openCursor()
    while (cursor && tasks.length < 80) {
      tasks.push(cursor.value)
      if (cursor.value.photo) break
      cursor = await cursor.continue()
    }
    if (!tasks.length) return false
    let sent: Pending[] = []
    let result: { confirmed: Row[] }
    if (tasks[0].photo) {
      const { change, blob, bytes } = tasks[0]
      sent = tasks.slice(0, 1)
      result = await this.json("photos/" + change.id, {
        method: change.data ? "PUT" : "DELETE",
        headers: {
          "Content-Type": "image/jpeg",
          "X-GymHack-Meta": encodeURIComponent(JSON.stringify(change)),
        },
        body: bytes ?? blob,
      })
    } else {
      let size = 0
      for (const task of tasks) {
        if (task.photo) break
        size += sizeBytes(JSON.stringify(task.change))
        if (size > 900000) break
        sent.push(task)
      }
      result = await this.json("entries", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(sent.map((p) => p.change)),
      })
    }
    if (!result.confirmed || sent.some((p) => !result.confirmed.some((row) => row.id === p.change.id)))
      throw new Reject(502)
    await this.merge(result.confirmed, sent)
    this.emit({ count: await db.count("pending") })
    return true
  }
  private async exchange() {
    let changed = false
    try {
      const db = await this.db
      if (this.current.sync !== "synced" || this.current.count) this.emit({ sync: "syncing" })
      while (this.running && (await this.upload())) changed = true
      while (this.running) {
        const cursor = (await db.get("meta", "cursor")) || 0
        const page = await this.json<RemotePage>("entries?after=" + cursor)
        if (page.changes.length) changed = (await this.merge(page.changes)) || changed
        if (!page.more || !page.changes.length) break
      }
      const last = Date.now()
      await db.put("meta", last, "last")
      if (changed) await this.refresh()
      const count = await db.count("pending")
      this.emit({ sync: count ? "syncing" : "synced", last, count })
      if (count) this.again = true
    } catch (e) {
      this.emit({
        sync: e instanceof Reject ? ([401, 403].includes(e.status) ? "signIn" : "error") : "offline",
      })
    } finally {
      if (changed) this.channel?.postMessage("synced")
    }
  }
  sync(): Promise<void> {
    if (this.syncing) {
      this.again = true
      return this.syncing
    }
    const run = async () => {
      do {
        this.again = false
        await this.exchange()
      } while (this.again && this.running)
    }
    this.syncing = run().finally(() => {
      this.syncing = null
    })
    return this.syncing
  }
}
