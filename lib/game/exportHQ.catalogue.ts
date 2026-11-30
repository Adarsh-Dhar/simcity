// Export HQ catalogue: timing, shape and reward constants.
//
// Provenance: the 3-rows x 3-goods shipment shape, the truck timers and the
// 500-population unlock come from the community reference
// (simcity-buildit.fandom.com Export HQ pages). They are
// `community_reference_unverified` — pending in-game captures — and every
// generated shipment records that status. No value here is measured.

import { OFFICIAL_REGIONS } from "./regions.catalogue"

export const EXPORT_HQ = {
  /** Shipment grid: 3 rows, each with 3 required goods. */
  rows: 3,
  cellsPerRow: 3,
  /** Community reference: the Export HQ unlocks at 500 population in its region. */
  unlockPopulation: 500,
  /** Community reference (export_hq_reference.json): the HQ is open 24 h per cycle; the cycle repeats every 1-4 days. */
  openDurationHours: 24,
  openCycleDaysMin: 1,
  openCycleDaysMax: 4,
  /** Community reference: a truck stays at the HQ for 6 hours. */
  truckStayMs: 6 * 60 * 60 * 1000,
  /** Community reference: the next truck arrives 2 hours after the previous departs. */
  nextTruckDelayMs: 2 * 60 * 60 * 1000,
  /** First truck arrives shortly after the HQ becomes active. */
  firstTruckDelayMs: 30 * 60 * 1000,
  /** Required quantity range per cell (community reference; unverified). */
  quantityMin: 5,
  quantityMax: 25,
  /** Regional_Currency paid per requested unit when a row completes. */
  rewardPerUnit: 2,
  /** Full-shipment bonus as a fraction of the sum of row rewards. */
  fullBonusFraction: 0.5,
  /**
   * Community reference piggy-bank offers (rows completed -> regional currency
   * reward). Recorded for reference only; not wired into runtime rewards
   * pending in-game verification.
   */
  piggyBanks: [
    { rowsCompleted: 3, regionalSimoleons: 2000 },
    { rowsCompleted: 6, regionalSimoleons: 4000 },
    { rowsCompleted: 9, regionalSimoleons: 8000 },
  ],
} as const

/**
 * Item ids a region's Export HQ may request: the region's resources and
 * Regional_Goods (deduplicated, order preserved). Only ids that are storable
 * items participate; see exportHQ.ts for the filter.
 */
export function exportHqGoodsPool(regionId: string): readonly string[] {
  const region = OFFICIAL_REGIONS.find((r) => r.id === regionId)
  if (!region) return []
  return [...new Set([...region.resources, ...region.regionalGoods.map((g) => g.id)])]
}
