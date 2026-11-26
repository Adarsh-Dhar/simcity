"use client"

import { useEffect, useRef, useState, type CSSProperties } from "react"
import { currentViewProjection, effectScreenPoint } from "./effect-projection"
import type { Building, CityState } from "@/lib/game/types"
import {
  EffectQueue,
  STATIC_INDICATOR,
  detectBuildingEffects,
  detectLedgerTradeEffects,
  tradeEffect,
  shouldUseStaticIndicator,
  showsScaffolding,
  type ActiveEffect,
  type EffectRequest,
} from "./visual-effects-logic"

/** Tracks the OS reduced-motion preference (Req 22.5). */
export function usePrefersReducedMotion(): boolean {
  const [reduced, setReduced] = useState(false)
  useEffect(() => {
    if (typeof window === "undefined" || !window.matchMedia) return
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)")
    const update = () => setReduced(mq.matches)
    update()
    mq.addEventListener("change", update)
    return () => mq.removeEventListener("change", update)
  }, [])
  return reduced
}

/**
 * Schedules Visual_Effects from city changes. Building effects come from comparing snapshots;
 * call `trade()` when a Marketplace trade or Contract settles. Returns the active effects.
 */
export function useVisualEffects(city: CityState): { effects: ActiveEffect[]; trade: () => void } {
  const reduced = usePrefersReducedMotion()
  const queueRef = useRef<EffectQueue | null>(null)
  if (!queueRef.current) queueRef.current = new EffectQueue()
  const prevRef = useRef<CityState>(city)
  const [effects, setEffects] = useState<ActiveEffect[]>([])

  const push = (reqs: EffectRequest[]) => {
    const q = queueRef.current!
    for (const r of reqs) q.request(r, Date.now())
    setEffects(q.list())
  }

  useEffect(() => {
    queueRef.current = queueRef.current!.setReducedMotion(reduced)
  }, [reduced])

  useEffect(() => {
    const prev = prevRef.current
    prevRef.current = city
    if (prev === city) return
    push([...detectBuildingEffects(prev.buildings, city.buildings), ...detectLedgerTradeEffects(prev.ledger, city.ledger)])
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [city])

  useEffect(() => {
    if (effects.length === 0) return
    const timer = setInterval(() => {
      const q = queueRef.current!
      if (q.tick(Date.now()).length > 0) setEffects(q.list())
    }, 250)
    return () => clearInterval(timer)
  }, [effects.length])

  // Dispose everything on unmount (Req 22.7).
  useEffect(() => () => queueRef.current?.clear(), [])

  return { effects, trade: () => push([tradeEffect("currency"), tradeEffect("inventory")]) }
}

type Anchor = { type: string; x: number; y: number; rotation?: number }

/** Re-projects on every animation frame while anchors exist, so effects follow camera pan/zoom/rotate. */
function useProjectedStyles(anchors: Anchor[]): (a: Anchor) => CSSProperties {
  const [, setTick] = useState(0)
  const lastRef = useRef("")
  const anchorsRef = useRef(anchors)
  anchorsRef.current = anchors
  const active = anchors.length > 0
  useEffect(() => {
    if (!active || typeof requestAnimationFrame === "undefined") return
    let raf = 0
    const loop = () => {
      const vp = currentViewProjection()
      const sig = vp ? Array.from(vp).map((n) => n.toFixed(4)).join(",") : ""
      if (sig !== lastRef.current) {
        lastRef.current = sig
        setTick((t) => t + 1)
      }
      raf = requestAnimationFrame(loop)
    }
    raf = requestAnimationFrame(loop)
    return () => cancelAnimationFrame(raf)
  }, [active])
  return (a) => {
    const p = effectScreenPoint(a, currentViewProjection())
    return { left: `${p.x}%`, top: `${p.y}%`, ...(p.visible ? {} : { display: "none" }) }
  }
}

/** Overlay layer for the map: effect bursts at buildings plus scaffolding badges. Pointer-transparent. */
export function VisualEffectsLayer({ effects, buildings }: { effects: ActiveEffect[]; buildings: Building[] }) {
  const reduced = usePrefersReducedMotion()
  const scaffolds = buildings.filter(showsScaffolding)
  const buildingEffects = effects.filter((e) => e.target.kind === "building")
  const anchorOf = (t: { x: number; y: number }): Anchor => {
    const b = buildings.find((c) => c.x === t.x && c.y === t.y)
    return { type: b?.type ?? "", x: t.x, y: t.y, rotation: b?.rotation }
  }
  const styleFor = useProjectedStyles([...scaffolds, ...buildingEffects.map((e) => anchorOf(e.target as { x: number; y: number }))])
  const tilePercent = (a: Anchor) => styleFor(a)
  return (
    <div className="mn-fx-layer" aria-hidden={effects.length === 0 ? true : undefined}>
      {scaffolds.map((b) => (
        <span key={`scaf-${b.id}`} className={`mn-fx mn-fx-construction${reduced ? " is-static" : ""}`} style={tilePercent(b)} title={STATIC_INDICATOR.construction.label}>
          {STATIC_INDICATOR.construction.glyph}
        </span>
      ))}
      {buildingEffects
        .map((e) => (
          <span
            key={e.id}
            role="status"
            className={`mn-fx mn-fx-${e.type}${shouldUseStaticIndicator(reduced) ? " is-static" : ""}`}
            style={{ ...tilePercent(anchorOf(e.target as { x: number; y: number })), animationDuration: `${e.endsAt - e.startedAt}ms` }}
            aria-label={STATIC_INDICATOR[e.type].label}
          >
            {STATIC_INDICATOR[e.type].glyph}
          </span>
        ))}
    </div>
  )
}

/** Returns a className suffix for a HUD element while a trade effect is active on it. */
export function hudEffectClass(effects: ActiveEffect[], element: "currency" | "inventory"): string {
  return effects.some((e) => e.target.kind === "hud" && e.target.element === element) ? " mn-fx-hud-trade" : ""
}
