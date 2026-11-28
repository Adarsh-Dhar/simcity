// Manor catalogue (buildit-parity-audit-remediation Req 17.1, 17.2).
// Every value comes from one community page, https://simcitybuildit.wiki.fc2.com/wiki/%4Daxis%E9%82%B8 ,
// which has not been cross-checked. All values are therefore recorded `unsourced` in docs/parity-sources.md.

/** Building id of the placeable Manor. */
export const MAXIS_MANOR_BUILDING_ID = "maxis_manor"

/** Player level required to unlock Manor (single community source). */
export const MAXIS_MANOR_UNLOCK_LEVEL = 22

/** Building that must also be built before Manor unlocks (single community source). */
export const MAXIS_MANOR_REQUIRED_BUILDING = "vu_tower"

/** SimCash cost of the first four Manors, index 0 = first (single community source). */
export const MAXIS_MANOR_SIMCASH_COSTS: readonly number[] = [1000, 2000, 4000, 8000]

/** Maximum number of Manors per city (single community source). */
export const MAXIS_MANOR_MAX_COUNT = 7

/** Coverage range in tiles, width x height (single community source). */
export const MAXIS_MANOR_RANGE = { width: 22, height: 22 } as const

/** Footprint in tiles, width x height (single community source). */
export const MAXIS_MANOR_FOOTPRINT = { width: 2, height: 2 } as const
