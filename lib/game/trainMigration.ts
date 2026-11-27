// One-time train save migration (buildit-mechanics-parity-rebuild Req 3.10, 3.11).
//
// Pure function over CityState: it returns either the migrated city with a refund log, or a typed
// MigrationFailure and never a partially migrated city (the input is not mutated). The caller commits
// the result inside a transaction (task 13.2 registers the step), so a failure leaves the stored save
// untouched and the migration can be re-run.
import type { CityState, MigrationFailure, MigrationStep, RailState, TrainState } from "./types"

/**
 * Rail_Currency that the removed level upgrades cost: the price of the upgrade out of level N (index N - 1),
 * clamped to the last entry. Copied from the retired `TRAINS.upgradeCostByLevel` (unsourced, see
 * docs/parity-sources.md) because the refund must equal what the old game charged.
 */
const LEGACY_UPGRADE_COST_BY_LEVEL: readonly number[] = [200, 600, 1500, 4000]

/** One Change_Log row: a refund for one converted train. */
export interface TrainRefundEntry {
  cityId: string
  trainId: string
  /** Rail_Tokens refunded for the Rail_Currency the train's upgrades consumed. */
  refundedRailTokens: number
}

export interface TrainMigrationResult {
  ok: true
  city: CityState
  refunds: TrainRefundEntry[]
}

/** Rail_Currency consumed by upgrading a train from level 1 to `level`. */
export function legacyUpgradeSpend(level: number): number {
  if (!Number.isFinite(level)) return Number.NaN
  let total = 0
  for (let l = 1; l < Math.floor(level); l++) {
    total += LEGACY_UPGRADE_COST_BY_LEVEL[Math.min(l, LEGACY_UPGRADE_COST_BY_LEVEL.length) - 1]
  }
  return total
}

function failure(reason: string): MigrationFailure {
  return { ok: false, error: "train_migration_failed", reason }
}

/**
 * Convert every existing train to a Train with a default (empty) Train_Config, refund the Rail_Currency its
 * upgrades consumed as Rail_Tokens (1:1), and return one log entry per refund (Req 3.10).
 *
 * Guarded by `railMigratedAt`: a city that already carries the marker is returned unchanged. Trains that
 * already have a config keep it; a train that was never upgraded produces no refund entry. Invalid data
 * (non-finite or non-positive level, non-finite Rail_Token balance) yields a typed failure and no change (Req 3.11).
 */
export function migrateTrains(city: CityState, now: number = Date.now()): TrainMigrationResult | MigrationFailure {
  if (city.railMigratedAt !== undefined) return { ok: true, city, refunds: [] }
  try {
    const refunds: TrainRefundEntry[] = []
    const lines: RailState["lines"] = {}
    let totalRefund = 0
    for (const [lineId, line] of Object.entries(city.rail?.lines ?? {})) {
      const trains: TrainState[] = []
      for (const train of line.trains) {
        if (!Number.isFinite(train.level) || train.level < 1) {
          return failure(`Train ${train.id} has an invalid level: ${String(train.level)}.`)
        }
        const refund = legacyUpgradeSpend(train.level)
        if (refund > 0) {
          refunds.push({ cityId: city.id, trainId: train.id, refundedRailTokens: refund })
          totalRefund += refund
        }
        trains.push({ ...train, level: 1, config: train.config ?? { trainId: train.id, carIds: [] } })
      }
      lines[lineId] = { ...line, trains }
    }

    const held = city.massTransit?.railTokens ?? 0
    if (!Number.isFinite(held) || held < 0) return failure(`Invalid Rail_Token balance: ${String(held)}.`)
    const mt = city.massTransit ?? { rankProgress: 0, rank: 1, railTokens: 0, passProgress: 0, passClaims: [] }

    const migrated: CityState = {
      ...city,
      ...(city.rail ? { rail: { ...city.rail, lines } } : {}),
      massTransit: { ...mt, railTokens: held + totalRefund },
      railMigratedAt: now,
    }
    return { ok: true, city: migrated, refunds }
  } catch (error) {
    return failure(error instanceof Error ? error.message : "Unexpected error during train migration.")
  }
}

/** `MigrationStep` adapter for the migration chain (registered in task 13.2); drops the refund log. */
export const trainMigrationStep: MigrationStep = (city) => {
  const r = migrateTrains(city)
  return r.ok ? r.city : r
}
