// Architect_Shop rules and offer pool (buildit-mechanics-parity-rebuild Req 16.7 to 16.10, 16.13).
// Data only: no imports. Source status of every value is in docs/parity-sources.md.

/**
 * Offers shown per rotation. Unsourced: the Architect's Shop is described as a rotating selection of buildings
 * (publisher patch notes, update 84), but no source reached gives the slot count.
 */
export const ARCHITECT_SLOT_COUNT = 4

/**
 * Length of one rotation in ms. Unsourced: no source reached gives the Architect's Shop interval. The 24 h
 * value is the only interval found for a daily store rotation (the Train_Shop) and is kept as a placeholder.
 */
export const ARCHITECT_ROTATION_MS = 24 * 3_600_000

/** Currency of every Architect_Shop offer (all purchases are simulated). */
export type ArchitectCurrency = "cityCash"

export interface ArchitectPoolEntry {
  itemId: string
  name: string
  /** Units granted by one purchase. */
  quantity: number
  currency: ArchitectCurrency
  price: number
}

/**
 * Offer pool. Item names, quantity, currency and price are original and unsourced (no per-item source found).
 * Must hold at least ARCHITECT_SLOT_COUNT entries.
 */
export const ARCHITECT_POOL: readonly ArchitectPoolEntry[] = [
  { itemId: "arch_glass_pavilion", name: "Glass Pavilion", quantity: 1, currency: "cityCash", price: 18 },
  { itemId: "arch_terrace_garden", name: "Terrace Garden", quantity: 1, currency: "cityCash", price: 12 },
  { itemId: "arch_clock_plaza", name: "Clock Plaza", quantity: 1, currency: "cityCash", price: 15 },
  { itemId: "arch_brick_lofts", name: "Brick Lofts", quantity: 1, currency: "cityCash", price: 20 },
  { itemId: "arch_lantern_walk", name: "Lantern Walk", quantity: 1, currency: "cityCash", price: 10 },
  { itemId: "arch_copper_dome", name: "Copper Dome", quantity: 1, currency: "cityCash", price: 25 },
  { itemId: "arch_stone_bridge", name: "Stone Footbridge", quantity: 1, currency: "cityCash", price: 14 },
  { itemId: "arch_sky_atrium", name: "Sky Atrium", quantity: 1, currency: "cityCash", price: 30 },
]
