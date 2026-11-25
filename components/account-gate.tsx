"use client"

import { useEffect, useState } from "react"
import GameApp from "./game-app"
import { loadCityResult, onSaveFailure, type LoadResult } from "@/lib/accounts"

const DEMO_USER = "demo_account"

// Single-account demo: no login screen, always loads the demo city.
export default function AccountGate() {
  const [loaded, setLoaded] = useState<LoadResult | null>(null)
  const [notice, setNotice] = useState<string[]>([])

  useEffect(() => {
    const result = loadCityResult(DEMO_USER)
    setLoaded(result)
    setNotice(result.messages)
    return onSaveFailure((message) => setNotice((n) => (n.includes(message) ? n : [...n, message])))
  }, [])

  if (!loaded) return null
  return (
    <>
      {notice.length > 0 && (
        <div role="alert" style={{ position: "fixed", top: 8, left: "50%", transform: "translateX(-50%)", zIndex: 1000, background: "#7a1f1f", color: "#fff", padding: "8px 12px", borderRadius: 6, maxWidth: 480 }}>
          {notice.map((m) => (
            <div key={m}>{m}</div>
          ))}
          <button type="button" onClick={() => setNotice([])} style={{ marginTop: 4, textDecoration: "underline" }}>
            Dismiss
          </button>
        </div>
      )}
      {loaded.saved && <GameApp username={DEMO_USER} initialCity={loaded.saved} />}
    </>
  )
}
