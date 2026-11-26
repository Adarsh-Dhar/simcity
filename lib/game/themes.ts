import { THEMED_REGIONS, type ThemedRegionDef } from "./config"
import type { CityState } from "./types"

/** Themed_Region by id, or undefined when unknown (Req 26.1). */
export function themedRegionById(id: string | undefined | null): ThemedRegionDef | undefined {
  return id ? THEMED_REGIONS.find((t) => t.id === id) : undefined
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
