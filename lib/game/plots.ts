// Plots: the locked/unlocked land overlay on the tile grid (Req 1).

import { PLOTS, PLOT_SIZE, type PlotDef, type SpecialItemId } from "./config"
import type { CityState } from "./types"

export type { PlotDef }

const PLOT_BY_ID: ReadonlyMap<string, PlotDef> = new Map(PLOTS.map((p) => [p.id, p]))

export function plotById(plotId: string): PlotDef | undefined {
  return PLOT_BY_ID.get(plotId)
}

/** Id of the plot containing tile (x, y). Tiles outside the grid yield an id that is never unlocked. */
export function plotIdForTile(x: number, y: number): string {
  return `plot-${Math.floor(x / PLOT_SIZE)}-${Math.floor(y / PLOT_SIZE)}`
}

export function isPlotUnlocked(city: Pick<CityState, "unlockedPlots">, plotId: string): boolean {
  return city.unlockedPlots.includes(plotId)
}

/** True when `plotId` shares an edge (not just a corner) with at least one unlocked plot. */
export function adjacentUnlockedPlot(city: Pick<CityState, "unlockedPlots">, plotId: string): boolean {
  const plot = PLOT_BY_ID.get(plotId)
  if (!plot) return false
  return (
    [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ] as const
  ).some(([dx, dy]) => isPlotUnlocked(city, `plot-${plot.gx + dx}-${plot.gy + dy}`))
}

/** True when any tile lies on a locked plot. */
export function touchesLockedPlot(city: Pick<CityState, "unlockedPlots">, tiles: { x: number; y: number }[]): boolean {
  return tiles.some((t) => !isPlotUnlocked(city, plotIdForTile(t.x, t.y)))
}

/** Number of expansions already performed (unlocked plots beyond the starting set). */
export function expansionsDone(city: Pick<CityState, "unlockedPlots">): number {
  const starting = new Set(PLOTS.filter((p) => p.startsUnlocked).map((p) => p.id))
  return city.unlockedPlots.filter((id) => !starting.has(id)).length
}

/**
 * Cost of the NEXT expansion. Charged by the number of expansions already
 * done (the Nth expansion costs what the plot of rank N costs), not by which
 * plot is chosen, so the Nth expansion is always dearer than the first
 * (Req 1.8) regardless of unlock order.
 */
export function nextExpansionCost(city: Pick<CityState, "unlockedPlots">): Partial<Record<SpecialItemId, number>> {
  const nth = expansionsDone(city) + 1
  const ranked = PLOTS.find((p) => p.rank === nth)
  return ranked?.expansionCost ?? PLOTS.reduce((a, b) => (b.rank > a.rank ? b : a)).expansionCost
}
