"use client"

import { useEffect, useState } from "react"
import { context as devvitContext, showLoginPrompt } from "@devvit/client"
import GameApp from "./game-app"
import { api } from "@/lib/client/api"
import type { CityState } from "@/lib/game/types"
import { ERROR_CODES } from "@/lib/shared/errorCodes"

type Phase =
  | { name: "checking" }
  | { name: "reddit-required" }
  | { name: "offline"; message: string }
  | { name: "game"; city: CityState; username: string; subredditName?: string }

const boxStyle = {
  maxWidth: 420,
  margin: "10vh auto",
  padding: 20,
} as const

export default function AccountGate() {
  const [phase, setPhase] = useState<Phase>({
    name: "checking",
  })

  // Load the city directly from the Reddit account.
  const enter = async () => {
    setPhase({ name: "checking" })

    const result = await api.loadCity()

    if (!result.ok) {
      // Reddit did not identify the current viewer.
      if (result.error === ERROR_CODES.unauthenticated) {
        setPhase({ name: "reddit-required" })
        return
      }

      setPhase({
        name: "offline",
        message:
          result.error === ERROR_CODES.databaseUnavailable
            ? "The city service is temporarily unavailable. Try again shortly."
            : result.message ?? "Could not load your city.",
      })

      return
    }

    // Account and city have already been created by the server
    // when this is a first-time Reddit player.
    setPhase({
      name: "game",
      city: result.city,
      username: result.username || "Mayor",
      subredditName: devvitContext?.subredditName || result.subredditName,
    })
  }

  useEffect(() => {
    void enter()
  }, [])

  // Initial loading.
  if (phase.name === "checking") {
    return (
      <div className="mn-card" style={boxStyle}>
        <h2>Loading your city...</h2>
        <p className="mn-muted">
          Preparing your city. Please wait.
        </p>
      </div>
    )
  }

  // Logged-out Reddit viewers.
  if (phase.name === "reddit-required") {
    return (
      <div className="mn-card" style={boxStyle} role="alert">
        <h2>Reddit could not identify you</h2>

        <p>
          You need to be signed in to Reddit to create
          your mayor account and save your city.
        </p>

        <button
          className="mn-btn primary block"
          onClick={() => showLoginPrompt()}
        >
          Sign in to Reddit
        </button>

        <button
          className="mn-btn block"
          style={{ marginTop: 10 }}
          onClick={() => void enter()}
        >
          Try again
        </button>
      </div>
    )
  }

  // Server or connection problems.
  if (phase.name === "offline") {
    return (
      <div className="mn-card" style={boxStyle} role="alert">
        <h2>Unable to load your city</h2>

        <p>{phase.message}</p>

        <button
          className="mn-btn primary"
          onClick={() => void enter()}
        >
          Retry
        </button>
      </div>
    )
  }

  // Open the actual game.
  return (
    <GameApp
      username={phase.username}
      initialCity={phase.city}
      subredditName={phase.subredditName}
    />
  )
}
