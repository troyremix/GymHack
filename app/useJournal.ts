"use client"
import { useCallback, useEffect, useRef, useState } from "react"
import { Journal, initialState, type Save } from "../lib/journal"

export function useJournal(account: string) {
  const [state, setState] = useState(initialState)
  const ref = useRef<Journal | null>(null)
  useEffect(() => {
    const journal = new Journal(account, setState)
    ref.current = journal
    void journal.start()
    const active = () => {
      if (document.visibilityState === "visible") void journal.sync()
    }
    const interval = setInterval(active, 60000)
    window.addEventListener("online", active)
    document.addEventListener("visibilitychange", active)
    return () => {
      clearInterval(interval)
      document.removeEventListener("visibilitychange", active)
      window.removeEventListener("online", active)
      journal.close()
      ref.current = null
    }
  }, [account])
  const save: Save = useCallback(async (list) => {
    if (!ref.current) throw new Error("正在打开日志，请稍后重试")
    return ref.current.save(list)
  }, [])
  const getPhoto = useCallback((id: string) => ref.current?.photo(id) ?? Promise.reject(), [])
  const sync = useCallback(() => ref.current?.sync(), [])
  return { ...state, save, syncNow: sync, getPhoto }
}
