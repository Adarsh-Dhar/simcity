import { useEffect, useRef, useSyncExternalStore } from "react"

/**
 * Connection status (Req 11.4, 11.5).
 *
 * - `markLost()` is called on a browser `offline` event or when an Action
 *   fails after its retry. The notice appears synchronously, so it is shown
 *   well within 2 s of detecting the loss.
 * - While lost, the monitor probes the server every `probeIntervalMs`. On the
 *   first successful probe it runs the restore handler (reload the City) and
 *   clears the notice only after that handler resolves. A failed reload keeps
 *   the notice and the probing going.
 * - `isOnline()` lets the API client reject new Actions locally.
 */

export type ConnectionStatus = "online" | "lost"

export interface ConnectionSnapshot {
  status: ConnectionStatus
  /** True while the City is being reloaded after the connection came back. */
  restoring: boolean
}

export interface ConnectionTimers {
  setTimeout: (fn: () => void, ms: number) => unknown
  clearTimeout: (handle: unknown) => void
}

const realTimers: ConnectionTimers = {
  setTimeout: (fn, ms) => setTimeout(fn, ms),
  clearTimeout: (h) => clearTimeout(h as ReturnType<typeof setTimeout>),
}

export interface ConnectionMonitorOptions {
  /** Resolves true when the server is reachable. Must not throw; a throw counts as unreachable. */
  probe: () => Promise<boolean>
  /** Delay between probes while lost. Keep at or below 1000 so a restore is noticed in time. */
  probeIntervalMs?: number
  timers?: ConnectionTimers
}

export interface ConnectionMonitor {
  getSnapshot(): ConnectionSnapshot
  subscribe(listener: () => void): () => void
  isOnline(): boolean
  /** Marks the connection lost and starts probing. No-op when already lost. */
  markLost(): void
  /** Sets the function that reloads the City once the server is reachable again. */
  setRestoreHandler(fn: (() => Promise<void> | void) | null): void
  dispose(): void
}

export function createConnectionMonitor(opts: ConnectionMonitorOptions): ConnectionMonitor {
  const timers = opts.timers ?? realTimers
  const interval = opts.probeIntervalMs ?? 1000
  let snapshot: ConnectionSnapshot = { status: "online", restoring: false }
  let handler: (() => Promise<void> | void) | null = null
  let timer: unknown = null
  let disposed = false
  const listeners = new Set<() => void>()

  const set = (next: ConnectionSnapshot) => {
    if (next.status === snapshot.status && next.restoring === snapshot.restoring) return
    snapshot = next
    for (const l of [...listeners]) l()
  }

  const schedule = () => {
    if (disposed || snapshot.status !== "lost") return
    timer = timers.setTimeout(() => void tick(), interval)
  }

  const tick = async () => {
    timer = null
    if (disposed || snapshot.status !== "lost") return
    let reachable = false
    try {
      reachable = await opts.probe()
    } catch {
      reachable = false
    }
    if (disposed || snapshot.status !== "lost") return
    if (!reachable) return schedule()
    set({ status: "lost", restoring: true })
    try {
      await handler?.()
    } catch {
      set({ status: "lost", restoring: false })
      return schedule()
    }
    if (disposed) return
    set({ status: "online", restoring: false })
  }

  return {
    getSnapshot: () => snapshot,
    subscribe(l) {
      listeners.add(l)
      return () => listeners.delete(l)
    },
    isOnline: () => snapshot.status === "online",
    markLost() {
      if (disposed || snapshot.status === "lost") return
      set({ status: "lost", restoring: false })
      schedule()
    },
    setRestoreHandler(fn) {
      handler = fn
    },
    dispose() {
      disposed = true
      if (timer !== null) timers.clearTimeout(timer)
      timer = null
      listeners.clear()
    },
  }
}

/** Probe against the health endpoint with a timeout; any HTTP answer from the app server counts as reachable. */
export function createHttpProbe(
  fetchImpl: typeof fetch,
  url = "/api/health",
  timeoutMs = 1500,
): () => Promise<boolean> {
  return async () => {
    const ctl = typeof AbortController !== "undefined" ? new AbortController() : null
    const t = ctl ? setTimeout(() => ctl.abort(), timeoutMs) : null
    try {
      await fetchImpl(url, { method: "GET", cache: "no-store", signal: ctl?.signal })
      return true
    } catch {
      return false
    } finally {
      if (t) clearTimeout(t)
    }
  }
}

let shared: ConnectionMonitor | null = null

/** Process-wide monitor used by the API client and the hook. Browser listeners are attached on first use. */
export function getConnectionMonitor(): ConnectionMonitor {
  if (shared) return shared
  const m = createConnectionMonitor({ probe: createHttpProbe((...a) => fetch(...a)) })
  shared = m
  if (typeof window !== "undefined") {
    window.addEventListener("offline", () => m.markLost())
    if (typeof navigator !== "undefined" && navigator.onLine === false) m.markLost()
  }
  return m
}

export interface UseConnectionStatusOptions {
  /** Reloads the City from the server. Runs once the server is reachable again (within the 5 s window). */
  onRestore?: () => Promise<void> | void
  monitor?: ConnectionMonitor
}

export interface UseConnectionStatusResult extends ConnectionSnapshot {
  online: boolean
  /** Message shown when an Action is refused locally (Req 11.4). */
  rejectionMessage: string
  markLost: () => void
}

export const CONNECTION_LOST_ACTION_MESSAGE = "Action rejected because the connection is lost."

export function useConnectionStatus(options: UseConnectionStatusOptions = {}): UseConnectionStatusResult {
  const monitor = options.monitor ?? getConnectionMonitor()
  const snap = useSyncExternalStore(monitor.subscribe, monitor.getSnapshot, monitor.getSnapshot)
  const restoreRef = useRef(options.onRestore)
  restoreRef.current = options.onRestore
  useEffect(() => {
    monitor.setRestoreHandler(() => restoreRef.current?.())
    return () => monitor.setRestoreHandler(null)
  }, [monitor])
  return {
    ...snap,
    online: snap.status === "online",
    rejectionMessage: CONNECTION_LOST_ACTION_MESSAGE,
    markLost: monitor.markLost,
  }
}
