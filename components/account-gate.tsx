"use client"

import { useEffect, useState } from "react"
import GameApp from "./game-app"
import { loadCity } from "@/lib/accounts"

const DEMO_USER = "demo_account"

// Single-account demo: no login screen, always loads the demo city.
export default function AccountGate() {
  const [initialCity, setInitialCity] = useState<ReturnType<typeof loadCity> | null>(null)

  useEffect(() => {
    setInitialCity(loadCity(DEMO_USER))
  }, [])

  if (!initialCity) return null
  return <GameApp username={DEMO_USER} initialCity={initialCity} />
}
