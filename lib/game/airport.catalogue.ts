// Airport and cargo plane catalogue (buildit-parity-audit-remediation Req 15.1, 15.17, 15.18).
//
// Sourced: cost and build time, from https://simcity-buildit.fandom.com/wiki/Airport;
// unlock population, from the Airport guide (120,000). See docs/parity-sources.md.
// Unsourced placeholders (no cited BuildIt source): SimCash skip price, footprint,
// jobs, and every airline requirement, duration and reward. Each status is in docs/parity-sources.md.

/** One cargo airline destination a plane can be dispatched to. */
export interface AirlineDestinationDef {
  id: string
  name: string
  /** itemId -> quantity consumed on dispatch. */
  requirements: Readonly<Record<string, number>>
  durationSeconds: number
  reward: { resource: string; amount: number }
}

/** Building id of the Airport. */
export const AIRPORT_BUILDING_ID = "airport"

/** Airport cost in Simoleons (sourced: 80,000). */
export const AIRPORT_COST = 80_000

/** Airport build time in seconds (sourced: 31 h = 111,600 s). */
export const AIRPORT_BUILD_SECONDS = 111_600

/** SimCash price to skip the Airport build timer. Unsourced placeholder (TUNE). */
export const AIRPORT_SKIP_PRICE_SIMCASH = 100

/** Population needed before the Airport can be built. Source: Airport guide, 120,000. */
export const AIRPORT_UNLOCK_POPULATION = 120_000

/** Airport footprint in tiles. Unsourced placeholder (TUNE). */
export const AIRPORT_FOOTPRINT = { w: 4, h: 4 } as const

/** Jobs the Airport provides. Unsourced placeholder (TUNE). */
export const AIRPORT_JOBS = 40

/**
 * Cargo airlines (Paris, London, Tokyo are named by https://simcity.fandom.com/wiki/Airport_shipments).
 * Requirements, durations and rewards are unsourced placeholders (TUNE).
 */
export const AIRLINE_DESTINATIONS: readonly AirlineDestinationDef[] = [
  {
    id: "paris",
    name: "Paris",
    requirements: { bricks: 10, glass: 5 },
    durationSeconds: 14_400,
    reward: { resource: "simoleons", amount: 20_000 },
  },
  {
    id: "london",
    name: "London",
    requirements: { chairs: 8, hammer: 4 },
    durationSeconds: 21_600,
    reward: { resource: "simoleons", amount: 30_000 },
  },
  {
    id: "tokyo",
    name: "Tokyo",
    requirements: { tv: 3, microwave: 2 },
    durationSeconds: 28_800,
    reward: { resource: "simoleons", amount: 40_000 },
  },
]
