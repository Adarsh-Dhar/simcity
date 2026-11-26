"use client"

import { useEffect, useState } from "react"
import { RELAYOUT_DEBOUNCE_MS, layoutModeForWidth, type LayoutMode } from "./layout-logic"

/** Current layout mode, updated within RELAYOUT_DEBOUNCE_MS of a resize or orientation change (Req 21.7). */
export function useLayoutMode(): LayoutMode {
  const [mode, setMode] = useState<LayoutMode>(() => (typeof window === "undefined" ? "desktop" : layoutModeForWidth(window.innerWidth)))
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined
    const update = () => {
      if (timer) clearTimeout(timer)
      timer = setTimeout(() => setMode(layoutModeForWidth(window.innerWidth)), RELAYOUT_DEBOUNCE_MS)
    }
    setMode(layoutModeForWidth(window.innerWidth))
    window.addEventListener("resize", update)
    window.addEventListener("orientationchange", update)
    return () => {
      if (timer) clearTimeout(timer)
      window.removeEventListener("resize", update)
      window.removeEventListener("orientationchange", update)
    }
  }, [])
  return mode
}
