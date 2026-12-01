"use client"

import { useEffect, useState, type FormEvent } from "react"
import GameApp from "./game-app"
import { api, type ApiFailure } from "@/lib/client/api"
import { archiveLocalSave, findLocalSaves, purgeExpiredBackups, type LocalSaveEntry } from "@/lib/accounts"
import type { CityState } from "@/lib/game/types"
import { ERROR_CODES } from "@/lib/shared/errorCodes"

type Phase =
  | { name: "checking" }
  | { name: "auth" }
  | { name: "offline"; message: string }
  | { name: "upload"; city: CityState; entries: LocalSaveEntry[] }
  | { name: "game"; city: CityState }

const AUTH_ERRORS: Record<string, string> = {
  [ERROR_CODES.invalidUsername]: "Username must be 3-16 letters, numbers, or underscores.",
  [ERROR_CODES.invalidEmail]: "Enter a valid email address.",
  [ERROR_CODES.invalidPassword]: "That password does not meet the password rules.",
  [ERROR_CODES.alreadyExists]: "That username or email is already registered.",
  [ERROR_CODES.invalidCredentials]: "Invalid username or password.",
  [ERROR_CODES.rateLimited]: "Too many attempts. Wait a while and try again.",
  [ERROR_CODES.databaseUnavailable]: "The server is unavailable. Try again shortly.",
  connection_lost: "Cannot reach the server. Check your connection and try again.",
}

function authMessage(f: ApiFailure): string {
  const base = AUTH_ERRORS[f.error] ?? f.message ?? "Something went wrong. Try again."
  if (f.error === ERROR_CODES.rateLimited && f.retryAfterSeconds) return `${base} (about ${Math.ceil(f.retryAfterSeconds / 60)} min)`
  const fields = f.fields ? Object.values(f.fields).filter(Boolean).join(" ") : ""
  return fields ? `${base} ${fields}` : base
}

function migrateMessage(f: ApiFailure): string {
  switch (f.error) {
    case ERROR_CODES.cityExists:
    case ERROR_CODES.alreadyExists:
      return "This account already has progress or an earlier upload, so the local save cannot be uploaded. You can keep a 30-day backup in this browser and stop being asked."
    case ERROR_CODES.invalidSave:
      return "Migration failed: the local save is not valid. Your local save was kept."
    case ERROR_CODES.newerVersion:
      return "Migration failed: the local save comes from a newer version of the game. Your local save was kept."
    default:
      return "Migration failed. Your local save was kept; you can try again."
  }
}

const boxStyle = { maxWidth: 380, margin: "10vh auto", padding: 20 } as const
const fieldStyle = { display: "block", width: "100%", marginBottom: 10 } as const

function AuthForm({ onDone }: { onDone: (username: string) => void }) {
  const [mode, setMode] = useState<"login" | "register">("login")
  const [username, setUsername] = useState("")
  const [email, setEmail] = useState("")
  const [password, setPassword] = useState("")
  const [error, setError] = useState("")
  const [busy, setBusy] = useState(false)

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (busy) return
    setBusy(true)
    setError("")
    try {
      if (mode === "register") {
        const reg = await api.register({ username: username.trim(), email: email.trim(), password })
        if (!reg.ok) return setError(authMessage(reg))
      }
      const res = await api.login({ identifier: username.trim(), password })
      if (!res.ok) return setError(authMessage(res))
      onDone(username.trim())
    } finally {
      setBusy(false)
    }
  }

  return (
    <form className="mn-card" style={boxStyle} onSubmit={submit} aria-label={mode === "login" ? "Log in" : "Register"}>
      <h2>Mayor's Network</h2>
      <div className="mn-inspector-actions" style={{ marginBottom: 12 }}>
        <button type="button" className={`mn-btn ${mode === "login" ? "primary" : ""}`} onClick={() => { setMode("login"); setError("") }}>
          Log in
        </button>
        <button type="button" className={`mn-btn ${mode === "register" ? "primary" : ""}`} onClick={() => { setMode("register"); setError("") }}>
          Register
        </button>
      </div>
      <label>
        {mode === "login" ? "Username or email" : "Username"}
        <input className="mn-panel-input" style={fieldStyle} value={username} onChange={(e) => setUsername(e.target.value)} autoComplete="username" required />
      </label>
      {mode === "register" && (
        <label>
          Email
          <input className="mn-panel-input" style={fieldStyle} type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" required />
        </label>
      )}
      <label>
        Password
        <input
          className="mn-panel-input"
          style={fieldStyle}
          type="password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          autoComplete={mode === "login" ? "current-password" : "new-password"}
          required
        />
      </label>
      {error && <p role="alert" style={{ color: "#e57373" }}>{error}</p>}
      <button type="submit" className="mn-btn primary block" disabled={busy}>
        {busy ? "Please wait…" : mode === "login" ? "Log in" : "Create account"}
      </button>
    </form>
  )
}

function UploadPrompt({ entries, onUploaded, onSkip }: { entries: LocalSaveEntry[]; onUploaded: (city: CityState, warning?: string) => void; onSkip: () => void }) {
  const [selected, setSelected] = useState(0)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  const entry = entries[Math.min(selected, entries.length - 1)]

  /** Moves the local save to the backup key so `findLocalSaves` stops offering it at every login. */
  const stopAsking = () => {
    if (busy) return
    const archived = archiveLocalSave(entry)
    if (!archived.ok) {
      setError(archived.error)
      return
    }
    onSkip()
  }

  const accept = async () => {
    if (busy) return
    setBusy(true)
    setError("")
    const r = await api.migrate({ v: entry.save.v, city: entry.save.city as unknown as Record<string, unknown> })
    if (!r.ok) {
      setBusy(false)
      // The Local_Save is untouched on failure (Req 12.8).
      setError(migrateMessage(r))
      return
    }
    const archived = archiveLocalSave(entry)
    onUploaded(r.city, archived.ok ? undefined : archived.error)
  }

  return (
    <div className="mn-card" style={boxStyle} role="dialog" aria-modal="true" aria-label="Upload local save">
      <h2>Upload your local city?</h2>
      <p>We found a city saved in this browser from before the game went online. Upload it to your account to keep playing it online.</p>
      {entries.length > 1 && (
        <label>
          Local save
          <select className="mn-panel-input" style={fieldStyle} value={selected} onChange={(e) => setSelected(Number(e.target.value))}>
            {entries.map((en, i) => (
              <option key={en.username} value={i}>{en.username}</option>
            ))}
          </select>
        </label>
      )}
      {error && <p role="alert" style={{ color: "#e57373" }}>{error}</p>}
      <div className="mn-inspector-actions">
        <button type="button" className="mn-btn primary" onClick={accept} disabled={busy}>
          {busy ? "Uploading…" : error ? "Try again" : "Upload"}
        </button>
        <button type="button" className="mn-btn" onClick={onSkip} disabled={busy}>
          {error ? "Continue without uploading" : "Not now"}
        </button>
        <button type="button" className="mn-btn" onClick={stopAsking} disabled={busy}>
          Don't ask again
        </button>
      </div>
      <small className="mn-muted">If you choose "Not now", you will be asked again at your next login. "Don't ask again" keeps a backup of the local save in this browser for 30 days, then deletes it.</small>
    </div>
  )
}

export default function AccountGate() {
  const [phase, setPhase] = useState<Phase>({ name: "checking" })
  const [username, setUsername] = useState<string | null>(null)
  const [notice, setNotice] = useState("")

  /** Loads the City through the API and decides whether to offer the Local_Save upload. */
  const enter = async () => {
    const r = await api.loadCity()
    if (!r.ok) {
      if (r.error === ERROR_CODES.unauthenticated) return setPhase({ name: "auth" })
      return setPhase({ name: "offline", message: AUTH_ERRORS[r.error] ?? r.message ?? "Could not load your city." })
    }
    const entries = findLocalSaves()
    setPhase(entries.length > 0 ? { name: "upload", city: r.city, entries } : { name: "game", city: r.city })
  }

  useEffect(() => {
    purgeExpiredBackups()
    void enter()
  }, [])

  const logout = async () => {
    await api.logout()
    setUsername(null)
    setPhase({ name: "auth" })
  }

  if (phase.name === "checking") return null
  if (phase.name === "auth") {
    return (
      <AuthForm
        onDone={(name) => {
          setUsername(name)
          setPhase({ name: "checking" })
          void enter()
        }}
      />
    )
  }
  if (phase.name === "offline") {
    return (
      <div className="mn-card" style={boxStyle} role="alert">
        <p>{phase.message}</p>
        <button type="button" className="mn-btn primary" onClick={() => { setPhase({ name: "checking" }); void enter() }}>
          Retry
        </button>
      </div>
    )
  }
  if (phase.name === "upload") {
    const city = phase.city
    return (
      <UploadPrompt
        entries={phase.entries}
        onSkip={() => setPhase({ name: "game", city })}
        onUploaded={(migrated, warning) => {
          if (warning) setNotice(warning)
          setPhase({ name: "game", city: migrated })
        }}
      />
    )
  }
  return (
    <>
      {notice && (
        <div role="alert" style={{ position: "fixed", top: 8, left: "50%", transform: "translateX(-50%)", zIndex: 1000, background: "#7a1f1f", color: "#fff", padding: "8px 12px", borderRadius: 6, maxWidth: 480 }}>
          {notice}
          <button type="button" onClick={() => setNotice("")} style={{ marginLeft: 8, textDecoration: "underline" }}>
            Dismiss
          </button>
        </div>
      )}
      <GameApp username={username ?? "Mayor"} initialCity={phase.city} onLogout={logout} />
    </>
  )
}
