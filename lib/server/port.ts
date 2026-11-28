import { addCurrency, addSpecialItem, spendCurrency } from "../game/engine"
import {
  canRequestNewShip,
  departureGoldenKeys,
  generateCargoShip,
  isExpired,
  loadCrate,
  PORT,
  settleTimeout,
  skipCost,
  type CargoShipState,
  type Crate,
} from "../game/port"
import type { CityState, StorableId } from "../game/types"
import { ERROR_CODES, type ErrorCode } from "../shared/errorCodes"
import { writeAudit } from "./audit"
import type { PoolClient } from "pg"
import { loadCity, updateCity, type StoredCity } from "./cities"
import { withTransaction } from "./db"
import { checkReplay, IdempotencyMismatchError, recordApplied } from "./idempotency"
import { writeLedger } from "./ledger"

/**
 * Port orchestration (Req 13). One Cargo_Ship per Account is active at a time
 * (partial unique index on `cargo_ships`). Every operation locks the City row
 * first, then works on the ship and Crate rows, so retries and concurrent
 * requests serialize and a Crate loads at most once (Req 13.9).
 */

export interface PortView {
  ship: CargoShipState | null
  /** When the next ship arrives; null while a ship is active. */
  nextArrivalAt: number | null
  /** City_Cash cost to skip the wait; null while a ship is active. */
  skipCost: number | null
}

export interface PortBody {
  port: PortView
  city: CityState
  cityVersion: number
  serverTime: number
}

export type PortOutcome =
  | { ok: true; replayed: boolean; body: PortBody }
  | { ok: false; error: ErrorCode; fields?: Record<string, string>; conflict?: PortBody }

type Db = PoolClient

interface ShipRow {
  id: string
  status: "loading" | "departed"
  arrived_at: Date
  departs_at: Date
  bonus_simoleons: number
  bonus_golden_keys: number
}

interface CrateRow {
  id: string
  item_id: string
  quantity: number
  reward_simoleons: number
  loaded: boolean
  loaded_at: Date | null
}

const SHIP_COLUMNS = "id, status, arrived_at, departs_at, bonus_simoleons, bonus_golden_keys"

async function loadActiveShip(db: Db, accountId: string): Promise<CargoShipState | null> {
  const ships = await db.query(`SELECT ${SHIP_COLUMNS} FROM cargo_ships WHERE account_id = $1 AND status = 'loading' FOR UPDATE`, [accountId])
  const ship = ships.rows[0] as ShipRow | undefined
  if (!ship) return null
  const crates = await db.query(
    "SELECT id, item_id, quantity, reward_simoleons, loaded, loaded_at FROM cargo_crates WHERE ship_id = $1 ORDER BY id FOR UPDATE",
    [ship.id],
  )
  return {
    id: ship.id,
    status: ship.status,
    arrivedAt: ship.arrived_at.getTime(),
    departsAt: ship.departs_at.getTime(),
    bonusSimoleons: ship.bonus_simoleons,
    bonusGoldenKeys: ship.bonus_golden_keys,
    crates: (crates.rows as CrateRow[]).map(
      (c): Crate => ({
        id: c.id,
        itemId: c.item_id as StorableId,
        quantity: c.quantity,
        rewardSimoleons: c.reward_simoleons,
        loaded: c.loaded,
        ...(c.loaded_at ? { loadedAt: c.loaded_at.getTime() } : {}),
      }),
    ),
  }
}

/** When the most recent departed ship left, or null if the Account never had one. */
async function lastDepartureAt(db: Db, accountId: string): Promise<number | null> {
  const res = await db.query(
    `SELECT s.departs_at, bool_and(c.loaded) AS full, max(c.loaded_at) AS last_loaded
       FROM cargo_ships s JOIN cargo_crates c ON c.ship_id = s.id
      WHERE s.account_id = $1 AND s.status = 'departed'
      GROUP BY s.id ORDER BY s.arrived_at DESC LIMIT 1`,
    [accountId],
  )
  const row = res.rows[0] as { departs_at: Date; full: boolean; last_loaded: Date | null } | undefined
  if (!row) return null
  return (row.full && row.last_loaded ? row.last_loaded : row.departs_at).getTime()
}

async function insertArrival(db: Db, stored: StoredCity, now: number): Promise<CargoShipState> {
  const count = await db.query("SELECT count(*)::int AS n FROM cargo_ships WHERE account_id = $1", [stored.accountId])
  const draft = generateCargoShip(stored.accountId, stored.state.level, count.rows[0].n as number, now)
  const shipRes = await db.query(
    `INSERT INTO cargo_ships (account_id, city_id, status, arrived_at, departs_at, bonus_simoleons, bonus_golden_keys)
     VALUES ($1, $2, 'loading', to_timestamp($3::float8 / 1000.0), to_timestamp($4::float8 / 1000.0), $5, $6)
     RETURNING id`,
    [stored.accountId, stored.id, draft.arrivedAt, draft.departsAt, draft.bonusSimoleons, draft.bonusGoldenKeys],
  )
  const shipId = shipRes.rows[0].id as string
  const crates: Crate[] = []
  for (const c of draft.crates) {
    const r = await db.query(
      "INSERT INTO cargo_crates (ship_id, item_id, quantity, reward_simoleons) VALUES ($1, $2, $3, $4) RETURNING id",
      [shipId, c.itemId, c.quantity, c.rewardSimoleons],
    )
    crates.push({ ...c, id: r.rows[0].id as string })
  }
  return { ...draft, id: shipId, crates }
}

async function persistCity(db: Db, stored: StoredCity, next: CityState, reason: string): Promise<StoredCity> {
  const updated = await updateCity(stored.accountId, next, stored.version, { db })
  if (!updated.ok) throw new Error("city update rejected")
  await writeLedger(db, stored.accountId, stored.id, stored.state, next, reason)
  return updated.city
}

interface Synced {
  stored: StoredCity
  ship: CargoShipState | null
  nextArrivalAt: number | null
}

/**
 * Brings the Port up to `now`: departs an expired ship (granting only the
 * loaded Crates' rewards, Req 13.7) and arrives the next ship once the wait
 * has elapsed (Req 13.1, 13.2).
 */
async function syncPort(db: Db, stored: StoredCity, now: number): Promise<Synced> {
  let ship = await loadActiveShip(db, stored.accountId)
  if (ship && isExpired(ship, now)) {
    const settled = settleTimeout(ship, now)
    await db.query("UPDATE cargo_ships SET status = 'departed' WHERE id = $1 AND status = 'loading'", [ship.id])
    if (settled.reward > 0 || departureGoldenKeys(settled.ship) > 0) {
      let credited = stored.state
      if (settled.reward > 0) {
        credited = addCurrency(credited, "simoleons", settled.reward, "Cargo_Ship departed", now, undefined, "currency_award").state
      }
      const keys = departureGoldenKeys(settled.ship)
      if (keys > 0) credited = addSpecialItem(credited, "golden_key", keys, "Cargo_Ship departed", now).state
      stored = await persistCity(db, stored, credited, "cargo_ship_timeout")
    }
    await writeAudit(db, stored.accountId, "cargo_ship_departed", { shipId: ship.id, reason: "timeout", reward: settled.reward })
    ship = null
  }
  if (ship) return { stored, ship, nextArrivalAt: null }
  const departedAt = await lastDepartureAt(db, stored.accountId)
  const nextArrivalAt = departedAt === null ? now : departedAt + PORT.arrivalWaitMs
  if (nextArrivalAt <= now) {
    const arrived = await insertArrival(db, stored, now)
    return { stored, ship: arrived, nextArrivalAt: null }
  }
  return { stored, ship: null, nextArrivalAt }
}

function view(synced: Synced, now: number): PortView {
  return {
    ship: synced.ship,
    nextArrivalAt: synced.nextArrivalAt,
    skipCost: synced.nextArrivalAt === null ? null : skipCost(synced.nextArrivalAt - now),
  }
}

const fail = (error: ErrorCode, fields?: Record<string, string>): PortOutcome => ({ ok: false, error, ...(fields ? { fields } : {}) })

/** The Account's Port settled to Server_Time (Req 13.1, 13.2, 13.7). */
export async function getPort(accountId: string, clock: () => number = Date.now): Promise<PortOutcome> {
  return withTransaction(async (client): Promise<PortOutcome> => {
    const loaded = await loadCity(accountId, { db: client, forUpdate: true })
    if (!loaded.ok) return fail(loaded.error)
    const now = clock()
    const synced = await syncPort(client, loaded.city, now)
    return { ok: true, replayed: false, body: { port: view(synced, now), city: synced.stored.state, cityVersion: synced.stored.version, serverTime: now } }
  })
}

interface MutationInput {
  accountId: string
  cityVersion: number
  idempotencyKey: string
  requestHash: string
  clock?: () => number
}

export interface LoadCrateInput extends MutationInput {
  crateId: string
}

type MutationStep = (client: Db, synced: Synced, now: number) => Promise<{ ok: true; stored: StoredCity; ship: CargoShipState | null; nextArrivalAt: number | null } | PortOutcome>

/** Shared replay, version check and port sync for the two mutating operations. */
async function mutate(input: MutationInput, step: MutationStep): Promise<PortOutcome> {
  const clock = input.clock ?? Date.now
  return withTransaction(async (client): Promise<PortOutcome> => {
    const loaded = await loadCity(input.accountId, { db: client, forUpdate: true })
    if (!loaded.ok) return fail(loaded.error)
    let replay
    try {
      replay = await checkReplay(input.accountId, input.idempotencyKey, input.requestHash, client)
    } catch (e) {
      if (e instanceof IdempotencyMismatchError) return fail(ERROR_CODES.invalidRequest, { idempotencyKey: "key_reused_with_different_content" })
      throw e
    }
    if (replay) return { ok: true, replayed: true, body: replay.result as PortBody }

    const now = clock()
    if (loaded.city.version !== input.cityVersion) {
      const synced = await syncPort(client, loaded.city, now)
      const conflict: PortBody = { port: view(synced, now), city: synced.stored.state, cityVersion: synced.stored.version, serverTime: now }
      return { ok: false, error: ERROR_CODES.versionConflict, conflict }
    }
    const synced = await syncPort(client, loaded.city, now)
    const result = await step(client, synced, now)
    if ("ok" in result && result.ok === false) return result
    const done = result as { ok: true; stored: StoredCity; ship: CargoShipState | null; nextArrivalAt: number | null }
    const body: PortBody = {
      port: view({ stored: done.stored, ship: done.ship, nextArrivalAt: done.nextArrivalAt }, now),
      city: done.stored.state,
      cityVersion: done.stored.version,
      serverTime: now,
    }
    await recordApplied(input.accountId, input.idempotencyKey, input.requestHash, body, client)
    return { ok: true, replayed: false, body }
  })
}

/**
 * Loads one Crate: deducts its items, marks it loaded, and on the last Crate
 * departs the ship and grants the Crate rewards plus the ship bonus
 * (Req 13.4, 13.5, 13.6, 13.9).
 */
export async function loadCargoCrate(input: LoadCrateInput): Promise<PortOutcome> {
  return mutate(input, async (client, synced, now) => {
    const result = loadCrate(synced.ship, synced.stored.state.inventory, input.crateId, now)
    if (!result.ok) {
      const { error } = result
      if (error.code === "insufficient_input") {
        const fields: Record<string, string> = {}
        for (const [id, qty] of Object.entries(error.missing)) fields[id] = String(qty)
        return fail(ERROR_CODES.insufficientInput, fields)
      }
      if (error.code === "already_loaded") return fail(ERROR_CODES.invalidRequest, { crateId: "already_loaded" })
      return fail(ERROR_CODES.notFound, { crateId: error.code })
    }
    // The Crate row is locked by loadActiveShip; the guard keeps a Crate to one load.
    const marked = await client.query(
      "UPDATE cargo_crates SET loaded = true, loaded_at = to_timestamp($2::float8 / 1000.0) WHERE id = $1 AND loaded = false",
      [input.crateId, now],
    )
    if (marked.rowCount !== 1) return fail(ERROR_CODES.invalidRequest, { crateId: "already_loaded" })

    let next: CityState = { ...synced.stored.state, inventory: result.inventory as CityState["inventory"] }
    if (result.departed) {
      await client.query("UPDATE cargo_ships SET status = 'departed' WHERE id = $1 AND status = 'loading'", [result.ship.id])
      next = addCurrency(next, "simoleons", result.reward, "Cargo_Ship fully loaded", now, input.idempotencyKey, "currency_award").state
      const keys = departureGoldenKeys(result.ship)
      if (keys > 0) next = addSpecialItem(next, "golden_key", keys, "Cargo_Ship fully loaded", now, input.idempotencyKey).state
      await writeAudit(client, input.accountId, "cargo_ship_departed", { shipId: result.ship.id, reason: "full", reward: result.reward, goldenKeys: keys })
    }
    const stored = await persistCity(client, synced.stored, next, "cargo_crate_loaded")
    return {
      ok: true as const,
      stored,
      ship: result.departed ? null : result.ship,
      nextArrivalAt: result.departed ? now + PORT.arrivalWaitMs : null,
    }
  })
}

/**
 * Requests a replacement Cargo_Ship: the waiting ship departs immediately (no
 * Crate was loaded, so nothing is owed) and the next ship arrives one arrival
 * wait later. Rejected once any Crate has been loaded or while no ship waits.
 */
export async function requestCargoShip(input: MutationInput): Promise<PortOutcome> {
  return mutate(input, async (client, synced, now) => {
    if (!synced.ship) return fail(ERROR_CODES.invalidRequest, { ship: "no_ship_waiting" })
    if (!canRequestNewShip(synced.ship)) return fail(ERROR_CODES.invalidRequest, { ship: "loading_started" })
    // departs_at = now makes the replacement arrive one PORT.arrivalWaitMs later via syncPort.
    await client.query(
      "UPDATE cargo_ships SET status = 'departed', departs_at = to_timestamp($2::float8 / 1000.0) WHERE id = $1 AND status = 'loading'",
      [synced.ship.id, now],
    )
    await writeAudit(client, input.accountId, "cargo_ship_replaced", { shipId: synced.ship.id })
    return { ok: true as const, stored: synced.stored, ship: null, nextArrivalAt: now + PORT.arrivalWaitMs }
  })
}

/** Pays City_Cash to skip the wait and arrives the next Cargo_Ship now (Req 13.8). */
export async function skipCargoWait(input: MutationInput): Promise<PortOutcome> {
  return mutate(input, async (client, synced, now) => {
    if (synced.ship || synced.nextArrivalAt === null) return fail(ERROR_CODES.invalidRequest, { ship: "already_waiting" })
    const cost = skipCost(synced.nextArrivalAt - now)
    const spent = spendCurrency(synced.stored.state, "cityCash", cost, "speedup", "Skipped Cargo_Ship wait", now, input.idempotencyKey)
    if (!spent.ok) return fail(ERROR_CODES.insufficientFunds, { cityCash: String(cost) })
    const stored = await persistCity(client, synced.stored, spent.state, "cargo_ship_skip")
    const arrived = await insertArrival(client, stored, now)
    await writeAudit(client, input.accountId, "cargo_ship_skipped", { shipId: arrived.id, cost })
    return { ok: true as const, stored, ship: arrived, nextArrivalAt: null }
  })
}
