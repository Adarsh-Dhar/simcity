import { addCurrency, addSpecialItem, spendCurrency } from "../game/engine"
import {
  arriveShip,
  canRequestNewShip,
  departureGoldenKeys,
  departureReward,
  generateCargoShip,
  isActive,
  isExpired,
  loadCrate,
  missingFor,
  settleTimeout,
  skipCost,
  type CargoShipState,
  type Crate,
} from "../game/port"
import { PORT } from "../game/tuning"
import type { CityState, StorableId } from "../game/types"
import { ERROR_CODES, type ErrorCode } from "../shared/errorCodes"
import { writeAudit } from "./audit"
import { loadCity, commitCity, type StoredCity } from "./cities"
import { docGet, docSet, getRedis, type RedisLike, type TxLike } from "./db"
import { checkReplay, IdempotencyMismatchError, recordAppliedInTxn, type KvStore } from "./idempotency"
import { writeLedger } from "./ledger"
import { mutateStore, type MutationInput, type StoreBody } from "./store"

/**
 * Port, Cargo_Ship and Crate orchestration (Req 13), Redis port.
 * The active ship + crates live in `doc:cargo_ship:{accountId}`; departed
 * ships keep a small history doc for cooldown checks.
 */

export interface PortView {
  ship: (CargoShipState & { crates: Crate[] }) | null
  config: typeof PORT
  serverTime: number
}

export interface PortBody extends StoreBody {
  port: PortView
}

export type PortOutcome =
  | { ok: true; replayed: boolean; body: PortBody }
  | { ok: false; error: ErrorCode; fields?: Record<string, string>; conflict?: PortBody }

interface ShipDoc {
  ship: CargoShipState
  crates: Crate[]
  departedAt: number | null
}

const shipKey = (accountId: string) => `cargo_ship:${accountId}`

async function loadShipDoc(accountId: string, r: RedisLike = getRedis()): Promise<ShipDoc | null> {
  return (await docGet<ShipDoc>("cargo_ship", shipKey(accountId), r)) ?? null
}

async function saveShipDoc(accountId: string, doc: ShipDoc | null, r: RedisLike = getRedis()): Promise<void> {
  if (doc === null) await r.del(`doc:cargo_ship:${shipKey(accountId)}`)
  else await docSet("cargo_ship", shipKey(accountId), doc, r)
}

/** Syncs ship state with the clock: arrivals become active, expired ships depart with rewards. */
async function syncShip(accountId: string, stored: StoredCity, now: number, r: RedisLike): Promise<{ state: CityState; doc: ShipDoc | null }> {
  let doc = await loadShipDoc(accountId, r)
  let state = stored.state
  if (!doc) {
    // First visit: generate an arrival if cooldown allows.
    const last = await lastDeparture(accountId, r)
    if (canRequestNewShip(null) && (last === null || now - last >= PORT.arrivalWaitMs)) {
      const ship = generateCargoShip(accountId, state.level, 0, now)
      doc = { ship, crates: ship.crates, departedAt: null }
      await saveShipDoc(accountId, doc, r)
    }
    return { state, doc }
  }
  const ship = doc.ship
  if (ship.status === "loading" && now >= ship.arrivedAt && ship.arrivedAt > 0 && doc.crates.every((c) => !c.loaded) && ship.crates.length === 0) {
    // already generated
  }
  if (ship.status === "loading" && isExpired(ship, now)) {
    const t = settleTimeout(ship, now)
    if (t.departed) {
      const reward = departureReward(t.ship)
      const keys = departureGoldenKeys(t.ship)
      state = addSpecialItem(
        addCurrency(state, "simoleons", reward, "cargo_ship_departure", now).state,
        "golden_key",
        keys,
        "cargo_ship_departure",
        now,
      ).state
      doc = null
      await saveShipDoc(accountId, doc, r)
    } else {
      doc.ship = t.ship
      await saveShipDoc(accountId, doc, r)
    }
  }
  return { state, doc }
}

async function lastDeparture(accountId: string, r: RedisLike): Promise<number | null> {
  const doc = await loadShipDoc(accountId, r)
  return doc?.departedAt ?? null
}

function viewOf(doc: ShipDoc | null, state: CityState, now: number): PortView {
  const ship = doc && doc.ship.status === "loading" ? { ...doc.ship, crates: doc.crates } : doc ? { ...doc.ship, crates: doc.crates } : null
  return { ship, config: PORT, serverTime: now }
}

/** Loads the Port view with the ship synced to Server_Time. */
export async function getPort(accountId: string, clock: () => number = Date.now): Promise<PortOutcome> {
  const r = getRedis()
  const loaded = await loadCity(accountId, { redis: r })
  if (!loaded.ok) return { ok: false, error: loaded.error }
  const now = clock()
  const synced = await syncShip(accountId, loaded.city, now, r)
  return {
    ok: true,
    replayed: false,
    body: {
      city: synced.state,
      cityVersion: loaded.city.version,
      serverTime: now,
      port: viewOf(synced.doc, synced.state, now),
    },
  }
}

interface MutationStep {
  (ctx: { stored: StoredCity; doc: ShipDoc | null; now: number; r: RedisLike }): Promise<
    | { ok: true; state: CityState; doc: ShipDoc | null; reason: string; audit?: Record<string, unknown>; extra?: Record<string, unknown> }
    | { ok: false; error: ErrorCode; fields?: Record<string, string> }
  >
}

type MutationStepResult = Awaited<ReturnType<MutationStep>>

async function mutate(input: MutationInput, step: MutationStep): Promise<PortOutcome> {
  const r = getRedis()
  const loaded = await loadCity(input.accountId, { redis: r })
  if (!loaded.ok) return { ok: false, error: loaded.error }
  const now = (input.clock ?? Date.now)()
  const kv: KvStore = r
  let replay
  try {
    replay = await checkReplay(input.accountId, input.idempotencyKey, input.requestHash, kv)
  } catch (e) {
    if (e instanceof IdempotencyMismatchError) return { ok: false, error: ERROR_CODES.invalidRequest, fields: { idempotencyKey: "key_reused_with_different_content" } }
    throw e
  }
  if (replay) return { ok: true, replayed: true, body: replay.result as PortBody }
  if (loaded.city.version !== input.cityVersion) {
    return { ok: false, error: ERROR_CODES.versionConflict, conflict: { city: loaded.city.state, cityVersion: loaded.city.version, serverTime: now, port: viewOf(await loadShipDoc(input.accountId, r), loaded.city.state, now) } }
  }
  const synced = await syncShip(input.accountId, loaded.city, now, r)
  const result = await step({ stored: { ...loaded.city, state: synced.state }, doc: synced.doc, now, r })
  if (!result.ok) return { ok: false, error: result.error, fields: result.fields }

  let body: PortBody | undefined
  const committed = await commitCity(input.accountId, result.state, loaded.city.version, {
    redis: r,
    lastSettledAt: new Date(now),
    extra: async (txn) => {
      await writeLedger(txn, input.accountId, loaded.city.id, loaded.city.state, result.state, result.reason, now)
      await saveShipDoc(input.accountId, result.doc, r)
      if (result.audit) await writeAudit(txn, input.accountId, result.reason.split(":")[0], result.audit, now)
      body = { city: result.state, cityVersion: loaded.city.version + 1, serverTime: now, port: viewOf(result.doc, result.state, now), ...result.extra }
      await recordAppliedInTxn(input.accountId, input.idempotencyKey, input.requestHash, body, txn)
    },
  })
  if (committed.ok) return { ok: true, replayed: false, body: body! }
  if (committed.error === ERROR_CODES.versionConflict) {
    const again = await loadCity(input.accountId, { redis: r })
    return {
      ok: false,
      error: ERROR_CODES.versionConflict,
      conflict: { city: again.ok ? again.city.state : result.state, cityVersion: again.ok ? again.city.version : loaded.city.version, serverTime: now, port: viewOf(result.doc, result.state, now) },
    }
  }
  return { ok: false, error: committed.error }
}

export interface LoadCrateInput extends MutationInput {
  crateId: string
}

/** Loads one Crate into the ship: all-or-nothing inventory transition (Req 13.4-13.6). */
export function loadCargoCrate(input: LoadCrateInput): Promise<PortOutcome> {
  return mutate(input, async ({ stored, doc, now, r }): Promise<MutationStepResult> => {
    if (!doc || doc.ship.status !== "loading") return { ok: false, error: ERROR_CODES.notFound, fields: { ship: "no_active_ship" } }
    const crate = doc.crates.find((c) => c.id === input.crateId)
    if (!crate) return { ok: false, error: ERROR_CODES.notFound, fields: { crate: "unknown" } }
    const res = loadCrate(doc.ship, stored.state.inventory, crate.id, now)
    if (!res.ok) {
      if (res.error.code === "not_found") return { ok: false, error: ERROR_CODES.notFound }
      if (res.error.code === "already_loaded") return { ok: false, error: ERROR_CODES.invalidRequest, fields: { crate: "already_loaded" } }
      if (res.error.code === "insufficient_input") return { ok: false, error: ERROR_CODES.insufficientFunds, fields: { missing: JSON.stringify(res.error.missing) } }
      return { ok: false, error: ERROR_CODES.invalidRequest }
    }
    const nextState: CityState = { ...stored.state, inventory: { ...stored.state.inventory, ...res.inventory } as CityState["inventory"] }
    const nextDoc: ShipDoc = { ...doc, ship: res.ship, crates: doc.crates.map((c) => (c.id === crate.id ? { ...c, loaded: true, loadedAt: now } : c)) }
    if (res.departed) {
      nextDoc.ship = { ...res.ship, status: "departed" }
      nextDoc.departedAt = now
      const keys = departureGoldenKeys(res.ship)
      const state = addSpecialItem(
        addCurrency(nextState, "simoleons", res.reward, "cargo_ship_departure", now).state,
        "golden_key",
        keys,
        "cargo_ship_departure",
        now,
      ).state
      return { ok: true, state, doc: nextDoc, reason: "cargo_ship_depart", audit: { shipId: doc.ship.id, reward: res.reward, keys } }
    }
    return { ok: true, state: nextState, doc: nextDoc, reason: "cargo_crate_loaded", audit: { crateId: crate.id } }
  })
}

/** Requests the next Cargo_Ship arrival after the previous one departed (Req 13.2, 13.3). */
export function requestCargoShip(input: MutationInput): Promise<PortOutcome> {
  return mutate(input, async ({ stored, doc, now, r }): Promise<MutationStepResult> => {
    const last = await lastDeparture(input.accountId, r)
    if (doc && doc.ship.status === "loading") {
      if (canRequestNewShip(doc.ship) && now >= doc.ship.departsAt) {
        // Auto-depart handled by sync; request next.
      } else {
        return { ok: false, error: ERROR_CODES.invalidRequest, fields: { ship: "still_loading" } }
      }
    }
    if (last !== null && now - last < PORT.arrivalWaitMs) {
      return { ok: false, error: ERROR_CODES.limitExceeded, fields: { cooldown: String(PORT.arrivalWaitMs - (now - last)) } }
    }
    const ship = generateCargoShip(input.accountId, stored.state.level, 0, now)
    const nextDoc: ShipDoc = { ship, crates: ship.crates, departedAt: last }
    return { ok: true, state: stored.state, doc: nextDoc, reason: "cargo_ship_requested", audit: { shipId: ship.id } }
  })
}

/** Pays Simoleons to skip the remaining wait of the active ship (Req 13.7). */
export function skipCargoWait(input: MutationInput): Promise<PortOutcome> {
  return mutate(input, async ({ stored, doc, now }): Promise<MutationStepResult> => {
    if (!doc || doc.ship.status !== "loading") return { ok: false, error: ERROR_CODES.notFound, fields: { ship: "no_active_ship" } }
    const remaining = doc.ship.departsAt - now
    if (remaining <= 0) return { ok: false, error: ERROR_CODES.invalidRequest, fields: { ship: "already_departing" } }
    const cost = skipCost(remaining)
    const spent = spendCurrency(stored.state, "cityCash", cost, "adjustment", "Port wait skip", now, input.idempotencyKey)
    if (!spent.ok) return { ok: false, error: ERROR_CODES.insufficientFunds }
    const nextDoc: ShipDoc = { ...doc, ship: { ...doc.ship, departsAt: now } }
    return { ok: true, state: spent.state, doc: nextDoc, reason: "cargo_ship_skip", audit: { cost } }
  })
}

export { missingFor, isActive, arriveShip }
