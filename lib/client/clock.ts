import { useCallback, useEffect, useState, useSyncExternalStore } from "react"

/**
 * Client view of Server_Time (Req 9.6). Every server response carries
 * `serverTime`; the clock stores the offset between it and the local clock and
 * derives displayed countdowns from that offset. Time sources and timers are
 * injectable so the logic is testable without real time.
 */

export interface ServerClock {
  /** Records a server time observed at local time `localAt` (default: now). */
  sync(serverTime: number, localAt?: number): void
  /** Current Server_Time estimate in ms. */
  now(): number
  /** serverTime - localTime in ms (0 before the first sync). */
  offset(): number
  /** Whole milliseconds left until `endsAt` (server ms), never negative. */
  remainingMs(endsAt: number): number
  /** Subscribes to offset changes. Returns an unsubscribe function. */
  subscribe(listener: () => void): () => void
}

export function createServerClock(localNow: () => number = Date.now): ServerClock {
  let offset = 0
  const listeners = new Set<() => void>()
  return {
    sync(serverTime, localAt = localNow()) {
      if (!Number.isFinite(serverTime)) return
      const next = serverTime - localAt
      if (next === offset) return
      offset = next
      for (const l of [...listeners]) l()
    },
    now: () => localNow() + offset,
    offset: () => offset,
    remainingMs(endsAt) {
      return Math.max(0, Math.ceil(endsAt - (localNow() + offset)))
    },
    subscribe(listener) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
  }
}

/** Whole seconds remaining, rounded up so a timer never shows 0 before it ends. */
export function remainingSeconds(clock: Pick<ServerClock, "remainingMs">, endsAt: number): number {
  return Math.ceil(clock.remainingMs(endsAt) / 1000)
}

export interface TickerTimers {
  setInterval: (fn: () => void, ms: number) => unknown
  clearInterval: (handle: unknown) => void
}

const realTimers: TickerTimers = {
  setInterval: (fn, ms) => setInterval(fn, ms),
  clearInterval: (h) => clearInterval(h as ReturnType<typeof setInterval>),
}

/** Longest allowed tick period: displays must update at least once per second (Req 9.6). */
export const MAX_TICK_MS = 1000

/**
 * Calls `onTick(serverNow)` immediately and then every `intervalMs`
 * (clamped to at most 1000 ms). Returns a stop function.
 */
export function startTicker(
  clock: Pick<ServerClock, "now">,
  onTick: (serverNow: number) => void,
  intervalMs: number = MAX_TICK_MS,
  timers: TickerTimers = realTimers,
): () => void {
  const period = Math.max(1, Math.min(MAX_TICK_MS, intervalMs))
  onTick(clock.now())
  const handle = timers.setInterval(() => onTick(clock.now()), period)
  return () => timers.clearInterval(handle)
}

/** Shared clock used by the API client and UI. */
export const serverClock: ServerClock = createServerClock()

/**
 * Returns the current Server_Time estimate and re-renders at least once per
 * second (and whenever a server response changes the offset).
 */
export function useServerNow(clock: ServerClock = serverClock, intervalMs: number = MAX_TICK_MS): number {
  // Subscribing to the offset forces a render on every sync; the interval
  // below covers the passage of time between responses.
  const offset = useSyncExternalStore(clock.subscribe, clock.offset, clock.offset)
  const [, force] = useTick()
  useEffect(() => startTicker(clock, force, intervalMs), [clock, force, intervalMs])
  void offset
  return clock.now()
}

function useTick(): [number, () => void] {
  const [n, setN] = useState(0)
  const bump = useCallback(() => setN((v) => v + 1), [])
  return [n, bump]
}
