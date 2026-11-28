import { ALL_REGION_DEFS, type ThemedRegionDef } from "./config"
import { RETIRED_REGION_MAP } from "./regions.catalogue"
import type { CityState } from "./types"

/** Region by id (official or retired), or undefined when unknown (Req 26.1, gap-closure 8.2). */
export function themedRegionById(id: string | undefined | null): ThemedRegionDef | undefined {
  if (!id) return undefined
  const direct = ALL_REGION_DEFS.find((t) => t.id === id)
  if (direct) return direct
  // A legacy id not yet migrated resolves to its Official_Region (Req 3.4).
  const mapped = Object.prototype.hasOwnProperty.call(RETIRED_REGION_MAP, id) ? RETIRED_REGION_MAP[id] : null
  return mapped ? ALL_REGION_DEFS.find((t) => t.id === mapped) : undefined
}

/**
 * The Themed_Region's production changes, applied to a production run's outputs
 * (Req 26.5). A City without `satelliteTheme` (the Account's main City) is
 * returned unchanged, so themes never reach the main City.
 */
export function themedOutputs<T extends Partial<Record<string, number>>>(city: Pick<CityState, "satelliteTheme">, outputs: T): T {
  const theme = themedRegionById(city.satelliteTheme)
  if (!theme) return outputs
  const out: Record<string, number> = {}
  for (const [id, qty] of Object.entries(outputs)) {
    if (typeof qty !== "number") continue
    const m = theme.outputMultipliers[id]
    out[id] = m !== undefined && qty > 0 ? Math.max(1, Math.floor(qty * m)) : qty
  }
  return out as T
}
