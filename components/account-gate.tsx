"use client"

import { useEffect, useState, type FormEvent } from "react"
import MayorsDashboard from "./mayors-dashboard"
import { clearSession, getSession, loadCity, login, setSession, signup } from "@/lib/accounts"
import { Building2, Lock, UserPlus } from "lucide-react"

export default function AccountGate() {
  const [ready, setReady] = useState(false)
  const [username, setUsername] = useState<string | null>(null)
  const [mode, setMode] = useState<"login" | "signup">("login")
  const [name, setName] = useState("")
  const [password, setPassword] = useState("")
  const [error, setError] = useState("")

  useEffect(() => {
    const session = getSession()
    if (session) setUsername(session)
    setReady(true)
  }, [])

  if (!ready) return null

  if (username) {
    return (
      <MayorsDashboard
        key={username}
        username={username}
        initialCity={loadCity(username)}
        onLogout={() => { clearSession(); setUsername(null); setPassword(""); setError("") }}
      />
    )
  }

  const submit = (event: FormEvent) => {
    event.preventDefault()
    setError("")
    const result = mode === "signup" ? signup(name, password) : login(name, password)
    if (!result.ok) { setError(result.error); return }
    const account = name.trim()
    setSession(account)
    setUsername(account)
  }

  return (
    <div className="account-screen">
      <form className="account-card" onSubmit={submit}>
        <span className="account-logo"><Building2 size={26} /></span>
        <h1>Mayor&apos;s Network</h1>
        <p className="account-sub">{mode === "login" ? "Sign in to your city" : "Found a new city"}</p>
        <label className="account-field">
          <span>Username</span>
          <input value={name} onChange={(event) => setName(event.target.value)} autoComplete="username" placeholder="e.g. demo_account" required />
        </label>
        <label className="account-field">
          <span>Password</span>
          <input type="password" value={password} onChange={(event) => setPassword(event.target.value)} autoComplete={mode === "signup" ? "new-password" : "current-password"} placeholder="••••••" required />
        </label>
        {error && <p className="account-error" role="alert">{error}</p>}
        <button className="account-submit" type="submit">
          {mode === "login" ? <><Lock size={15} /> Sign in</> : <><UserPlus size={15} /> Create account</>}
        </button>
        <button className="account-switch" type="button" onClick={() => { setMode(mode === "login" ? "signup" : "login"); setError("") }}>
          {mode === "login" ? "New here? Create an account" : "Have an account? Sign in"}
        </button>
        {mode === "login" && <p className="account-hint">Demo account: <b>demo_account</b> / <b>demo</b></p>}
      </form>
    </div>
  )
}

