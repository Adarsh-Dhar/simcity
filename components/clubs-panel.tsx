"use client"
import { useCallback, useEffect, useRef, useState } from "react"
import { api, type ClubMessageData, type ClubViewData } from "@/lib/client/api"
import { RegionSection } from "./region-panel"
import { CHAT_POLL_MS, chatCursor, mergeChatMessages, phaseEErrorMessage } from "./phase-e-logic"

/** Club chat: loads history, then polls with the `since` cursor about once a second (Req 29.7). */
function ClubChat() {
  const [messages, setMessages] = useState<ClubMessageData[]>([])
  const [text, setText] = useState("")
  const [error, setError] = useState<string | null>(null)
  const cursor = useRef<string | undefined>(undefined)
  useEffect(() => {
    let cancelled = false
    let inFlight = false
    const poll = async () => {
      if (inFlight) return
      inFlight = true
      const r = await api.getClubChat(cursor.current)
      inFlight = false
      if (cancelled) return
      if (!r.ok) return setError(phaseEErrorMessage(r))
      setError(null)
      if (r.messages.length > 0) {
        setMessages((m) => {
          const merged = mergeChatMessages(m, r.messages)
          cursor.current = chatCursor(merged)
          return merged
        })
      }
    }
    void poll()
    const id = setInterval(() => void poll(), CHAT_POLL_MS)
    return () => {
      cancelled = true
      clearInterval(id)
    }
  }, [])
  const send = async () => {
    if (!text.trim()) return
    const r = await api.sendClubChat(text)
    if (!r.ok) return setError(phaseEErrorMessage(r))
    setError(null)
    setText("")
    setMessages((m) => {
      const merged = mergeChatMessages(m, [r.message])
      cursor.current = chatCursor(merged)
      return merged
    })
  }
  return (
    <RegionSection title="Club chat">
      {error && <p role="alert">{error}</p>}
      <div style={{ maxHeight: 240, overflowY: "auto" }} data-testid="club-chat-log">
        {messages.length === 0 && <p className="mn-muted">No messages yet.</p>}
        {messages.map((m) => (
          <div key={m.id}>
            <b>{m.username}</b>: {m.text}
          </div>
        ))}
      </div>
      <div className="mn-row">
        <input className="mn-panel-input" style={{ flex: 1 }} value={text} maxLength={500} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") void send() }} />
        <button className="mn-btn small primary" onClick={() => void send()}>
          Send
        </button>
      </div>
    </RegionSection>
  )
}

/** Clubs: create, join, leave, members and chat (Req 29.7). */
export default function ClubsPanel() {
  const [club, setClub] = useState<ClubViewData | null>(null)
  const [joinable, setJoinable] = useState<ClubViewData[]>([])
  const [loaded, setLoaded] = useState(false)
  const [name, setName] = useState("")
  const [message, setMessage] = useState<string | null>(null)
  const load = useCallback(async () => {
    const r = await api.getClubs()
    if (r.ok) {
      setClub(r.club)
      setJoinable(r.joinable)
      setLoaded(true)
    } else setMessage(phaseEErrorMessage(r))
  }, [])
  useEffect(() => {
    void load()
  }, [load])
  const run = async (p: ReturnType<typeof api.clubCommand>) => {
    const r = await p
    setMessage(r.ok ? null : phaseEErrorMessage(r))
    if (r.ok) await load()
  }
  return (
    <div className="mn-grid">
      {message && <p role="alert">{message}</p>}
      <RegionSection title="Club">
        {!loaded && <p className="mn-muted">Loading…</p>}
        {loaded && club && (
          <>
            <p>
              <b>{club.name}</b> · {club.memberCount} members
            </p>
            {(club.members ?? []).map((m) => (
              <div key={m.accountId} className="mn-row">
                <span>{m.username}</span>
                <small className="mn-muted">{m.role}</small>
              </div>
            ))}
            <button className="mn-btn danger" onClick={() => void run(api.clubCommand({ action: "leave" }))}>
              Leave Club
            </button>
          </>
        )}
        {loaded && !club && (
          <>
            <div className="mn-row">
              <input className="mn-panel-input" style={{ flex: 1 }} placeholder="New Club name" value={name} onChange={(e) => setName(e.target.value)} />
              <button className="mn-btn small primary" onClick={() => void run(api.clubCommand({ action: "create", name }))}>
                Create
              </button>
            </div>
            {joinable.length === 0 && <p className="mn-muted">No open Clubs to join.</p>}
            {joinable.map((c) => (
              <div key={c.id} className="mn-row">
                <span>
                  {c.name} ({c.memberCount})
                </span>
                <button className="mn-btn small" onClick={() => void run(api.clubCommand({ action: "join", clubId: c.id }))}>
                  Join
                </button>
              </div>
            ))}
          </>
        )}
      </RegionSection>
      {club && <ClubChat />}
    </div>
  )
}
