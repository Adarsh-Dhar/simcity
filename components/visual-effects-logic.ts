// Visual_Effect scheduling (buildit-parity-completion Req 22).
// Pure logic only: the React layer in visual-effects.tsx renders what this module schedules.

import type { Building } from "@/lib/game/types"

export type EffectType = "production" | "construction" | "upgrade" | "trade"

/** Production effects last between 0.5 and 2 seconds (Req 22.1). */
export const PRODUCTION_MIN_MS = 500
export const PRODUCTION_MAX_MS = 2000
/** No more than this many effects are active at once (Req 22.6). */
export const MAX_ACTIVE_EFFECTS = 30

export const EFFECT_DURATION_MS: Record<EffectType, number> = {
  production: 1200,
  upgrade: 1500,
  trade: 1000,
  // Scaffolding loops while the building is under construction; this is one animation cycle.
  construction: 2000,
}

/** Higher number = more important. The lowest priority is dropped first (Req 22.6). */
export const EFFECT_PRIORITY: Record<EffectType, number> = {
  construction: 0,
  production: 1,
  trade: 2,
  upgrade: 3,
}

/** Static replacement shown instead of the animation when reduced motion is on (Req 22.5). */
export const STATIC_INDICATOR: Record<EffectType, { glyph: string; label: string }> = {
  production: { glyph: "✓", label: "Production ready" },
  construction: { glyph: "🚧", label: "Under construction" },
  upgrade: { glyph: "▲", label: "Upgraded" },
  trade: { glyph: "$", label: "Trade settled" },
}

export type EffectTarget =
  | { kind: "building"; buildingId: string; x: number; y: number }
  | { kind: "hud"; element: "currency" | "inventory" }

export interface EffectRequest {
  type: EffectType
  target: EffectTarget
  /** Releases rendering resources (DOM nodes, textures, timers). Called exactly once. */
  dispose?: () => void
}

export interface ActiveEffect {
  id: number
  type: EffectType
  target: EffectTarget
  priority: number
  startedAt: number
  endsAt: number
  /** Reduced motion: render STATIC_INDICATOR instead of the animation. */
  isStatic: boolean
}

/** Clamp a requested production duration into the allowed 0.5 to 2 second window. */
export function clampProductionDuration(ms: number): number {
  if (!Number.isFinite(ms)) return EFFECT_DURATION_MS.production
  return Math.min(PRODUCTION_MAX_MS, Math.max(PRODUCTION_MIN_MS, ms))
}

export function effectDuration(type: EffectType): number {
  const d = EFFECT_DURATION_MS[type]
  return type === "production" ? clampProductionDuration(d) : d
}

/** Whether to render the animation (false) or the static indicator (true) (Req 22.5). */
export function shouldUseStaticIndicator(prefersReducedMotion: boolean): boolean {
  return prefersReducedMotion
}

/**
 * Bounded effect scheduler. Holds at most `cap` active effects. When full, a new request
 * evicts nothing unless it outranks the lowest-priority active effect (which is then
 * disposed early); otherwise the new request is dropped. Every effect's `dispose` runs
 * exactly once, whether it ends, is evicted, or is cleared.
 */
export class EffectQueue {
  private active = new Map<number, { effect: ActiveEffect; dispose?: () => void }>()
  private nextId = 1
  constructor(private readonly cap: number = MAX_ACTIVE_EFFECTS, private readonly reducedMotion = false) {}

  get size(): number {
    return this.active.size
  }

  list(): ActiveEffect[] {
    return [...this.active.values()].map((e) => e.effect)
  }

  setReducedMotion(value: boolean): EffectQueue {
    const next = new EffectQueue(this.cap, value)
    next.active = this.active
    next.nextId = this.nextId
    return next
  }

  /** Returns the scheduled effect, or null when it was dropped. */
  request(req: EffectRequest, now: number): ActiveEffect | null {
    const priority = EFFECT_PRIORITY[req.type]
    if (this.active.size >= this.cap) {
      let lowest: { id: number; priority: number; startedAt: number } | null = null
      for (const { effect } of this.active.values()) {
        if (!lowest || effect.priority < lowest.priority || (effect.priority === lowest.priority && effect.startedAt < lowest.startedAt)) {
          lowest = { id: effect.id, priority: effect.priority, startedAt: effect.startedAt }
        }
      }
      if (!lowest || lowest.priority >= priority) {
        req.dispose?.()
        return null
      }
      this.end(lowest.id)
    }
    const effect: ActiveEffect = {
      id: this.nextId++,
      type: req.type,
      target: req.target,
      priority,
      startedAt: now,
      endsAt: now + effectDuration(req.type),
      isStatic: this.reducedMotion,
    }
    this.active.set(effect.id, { effect, dispose: req.dispose })
    return effect
  }

  /** Ends one effect and disposes its resources once. Unknown ids are ignored. */
  end(id: number): void {
    const entry = this.active.get(id)
    if (!entry) return
    this.active.delete(id)
    const dispose = entry.dispose
    entry.dispose = undefined
    dispose?.()
  }

  /** Ends every effect whose time has passed; returns the ended ids. */
  tick(now: number): number[] {
    const ended: number[] = []
    for (const { effect } of [...this.active.values()]) {
      if (effect.endsAt <= now) {
        ended.push(effect.id)
        this.end(effect.id)
      }
    }
    return ended
  }

  clear(): void {
    for (const id of [...this.active.keys()]) this.end(id)
  }
}

/** True while the building shows scaffolding / a progress animation (Req 22.2). */
export function showsScaffolding(b: Pick<Building, "status" | "endsAt">): boolean {
  return b.status === "under_construction" && b.endsAt !== null
}

/**
 * Compare two city snapshots and list effects to play for game events (Req 22.1, 22.3).
 * Production: an industry building's job list shrank (a job finished) or its buffer grew
 * on a resource building. Upgrade: level increased and no upgrade is pending.
 */
export function detectBuildingEffects(prev: readonly Building[], next: readonly Building[]): EffectRequest[] {
  const before = new Map(prev.map((b) => [b.id, b]))
  const out: EffectRequest[] = []
  for (const b of next) {
    const p = before.get(b.id)
    if (!p) continue
    const target: EffectTarget = { kind: "building", buildingId: b.id, x: b.x, y: b.y }
    if (b.level > p.level && b.pendingLevel === undefined) out.push({ type: "upgrade", target })
    const finished = (p.jobs?.length ?? 0) > (b.jobs?.length ?? 0)
    const produced = b.buffer > p.buffer && b.status === "active"
    if (finished || produced) out.push({ type: "production", target })
  }
  return out
}

/** A trade effect on the HUD element that changed (Req 22.4). */
export function tradeEffect(element: "currency" | "inventory"): EffectRequest {
  return { type: "trade", target: { kind: "hud", element } }
}

/** Ledger entry kinds that mean a Marketplace trade or Contract settled. */
export const TRADE_LEDGER_KINDS: ReadonlySet<string> = new Set(["market_trade"])

/** Trade effects for ledger entries that were not in the previous snapshot (Req 22.4). */
export function detectLedgerTradeEffects(
  prev: readonly { id: string }[],
  next: readonly { id: string; kind: string; resource: string }[],
): EffectRequest[] {
  const seen = new Set(prev.map((e) => e.id))
  let currency = false
  let inventory = false
  for (const e of next) {
    if (seen.has(e.id) || !TRADE_LEDGER_KINDS.has(e.kind)) continue
    if (e.resource === "simoleons" || e.resource === "cityCash") currency = true
    else inventory = true
  }
  return [...(currency ? [tradeEffect("currency")] : []), ...(inventory ? [tradeEffect("inventory")] : [])]
}

/** Trade settlement changes currency and/or inventory between snapshots. */
export function detectTradeEffects(
  prev: { simoleons: number; inventory: Record<string, number | undefined> },
  next: { simoleons: number; inventory: Record<string, number | undefined> },
): EffectRequest[] {
  const out: EffectRequest[] = []
  if (prev.simoleons !== next.simoleons) out.push(tradeEffect("currency"))
  const keys = new Set([...Object.keys(prev.inventory), ...Object.keys(next.inventory)])
  for (const k of keys) {
    if ((prev.inventory[k] ?? 0) !== (next.inventory[k] ?? 0)) {
      out.push(tradeEffect("inventory"))
      break
    }
  }
  return out
}
