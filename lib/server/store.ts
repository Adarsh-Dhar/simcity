import type { PoolClient } from "pg"
import { REGIONAL_EXCHANGE, SPECIAL_ITEMS, STORAGE_EXPANSION, STORE_ITEMS, ALL_REGION_DEFS, type KeyTierId, type StoreItemDef } from "../game/config"
import { storageCapacity } from "../game/engine"
import {
  creditRegionalCurrency as creditRegional,
  exchangeRegionalCurrency,
  exchangeRemainingToday,
  purchaseStoreItem,
  regionalCurrencyBalance,
  spendKey,
  storePrice,
  useLandExpansion,
  useStorageExpansion,
  type StoreLedgerLine,
} from "../game/store"
import type { CityState, PlacementError } from "../game/types"
import { addEligiblePurchasePoints } from "../game/vip"
import { ERROR_CODES, type ErrorCode } from "../shared/errorCodes"
import { writeAudit } from "./audit"
import { loadCity, updateCity, type StoredCity } from "./cities"
import { withTransaction } from "./db"
import { checkReplay, IdempotencyMismatchError, recordApplied } from "./idempotency"
import { insertLedgerEntries, writeLedger } from "./ledger"

/**
 * Premium_Store, keys, expansion items and Regional_Currency orchestration
 * (Req 16, 17). Every mutation locks the City row, applies the pure Engine
 * transition, then writes the City, the generic ledger rows, the store ledger
 * rows and the idempotency record in one transaction, so a purchase or exchange
 * commits completely or not at all (Req 17.3, 17.4, 17.9). Purchases are
 * Simulated: they only spend in-game currency.
 */

type Db = PoolClient

export interface StoreBody {
  city: CityState
  cityVersion: number
  serverTime: number
  [key: string]: unknown
}

export type StoreOutcome =
  | { ok: true; replayed: boolean; body: StoreBody }
  | { ok: false; error: ErrorCode; fields?: Record<string, string>; conflict?: StoreBody }

export const storeFail = (error: ErrorCode, fields?: Record<string, string>): StoreOutcome => ({
  ok: false,
  error,
  ...(fields ? { fields } : {}),
})

/** Maps an Engine rejection to the shared error codes. */
export function placementErrorOutcome(error: PlacementError): StoreOutcome {
  switch (error.code) {
    case "not_found":
      return storeFail(ERROR_CODES.notFound, { reason: error.code })
    case "insufficient_funds":
    case "unaffordable":
    case "insufficient_input":
      return storeFail(ERROR_CODES.insufficientFunds, { reason: error.code })
    case "limit_reached":
      return storeFail(ERROR_CODES.limitExceeded, { reason: error.code })
    case "storage_full":
      return storeFail(ERROR_CODES.storageFull, { reason: error.code })
    default:
      return storeFail(ERROR_CODES.invalidRequest, { reason: error.code })
  }
}

export interface MutationInput {
  accountId: string
  cityVersion: number
  idempotencyKey: string
  requestHash: string
  clock?: () => number
}

export type StepResult =
  | {
      ok: true
      state: CityState
      /** Ledger reason written with every generic ledger row. */
      reason: string
      /** Regional_Currency lines of this step, written to `ledger_entries` as `regional:<id>`. */
      lines: StoreLedgerLine[]
      /** Store ledger rows (purchases only). */
      storeRows?: { itemId: string; currency: string; amount: number }[]
      audit?: { type: string; details: Record<string, unknown> }
      /** Extra body fields built from the committed City. */
      extra?: (stored: StoredCity) => Promise<Record<string, unknown>> | Record<string, unknown>
    }
  | StoreOutcome

/** Writes the City and its ledger rows with the transaction client. Regional balances are ledgered here too. */
async function persist(db: Db, stored: StoredCity, next: CityState, reason: string): Promise<StoredCity> {
  const updated = await updateCity(stored.accountId, next, stored.version, { db })
  if (!updated.ok) throw new Error("city update rejected")
  await writeLedger(db, stored.accountId, stored.id, stored.state, next, reason)
  const regional = new Set([...Object.keys(stored.state.regionalCurrency ?? {}), ...Object.keys(next.regionalCurrency ?? {})])
  const drafts = [...regional]
    .sort()
    .flatMap((id) => {
      const before = regionalCurrencyBalance(stored.state, id)
      const after = regionalCurrencyBalance(next, id)
      return before === after ? [] : [{ resource: `regional:${id}`, delta: after - before, balance: after }]
    })
  await insertLedgerEntries(db, stored.accountId, stored.id, drafts, reason)
  return updated.city
}

function bodyOf(stored: StoredCity, now: number, extra: Record<string, unknown> = {}): StoreBody {
  return { city: stored.state, cityVersion: stored.version, serverTime: now, ...extra }
}

/** Shared replay check, version check, City lock and commit for every mutating store operation. */
export async function mutateStore(
  input: MutationInput,
  step: (db: Db, stored: StoredCity, now: number) => Promise<StepResult>,
): Promise<StoreOutcome> {
  const clock = input.clock ?? Date.now
  return withTransaction(async (client): Promise<StoreOutcome> => {
    const loaded = await loadCity(input.accountId, { db: client, forUpdate: true })
    if (!loaded.ok) return storeFail(loaded.error)
    let replay
    try {
      replay = await checkReplay(input.accountId, input.idempotencyKey, input.requestHash, client)
    } catch (e) {
      if (e instanceof IdempotencyMismatchError) return storeFail(ERROR_CODES.invalidRequest, { idempotencyKey: "key_reused_with_different_content" })
      throw e
    }
    if (replay) return { ok: true, replayed: true, body: replay.result as StoreBody }
    const now = clock()
    if (loaded.city.version !== input.cityVersion) {
      return { ok: false, error: ERROR_CODES.versionConflict, conflict: bodyOf(loaded.city, now) }
    }
    const result = await step(client, loaded.city, now)
    if (!result.ok) return result as StoreOutcome
    const done = result as Extract<StepResult, { ok: true; state: CityState }>
    const stored = await persist(client, loaded.city, done.state, done.reason)
    for (const row of done.storeRows ?? []) {
      await client.query("INSERT INTO store_ledger (account_id, item_id, price_currency, price_amount) VALUES ($1, $2, $3, $4)", [
        input.accountId,
        row.itemId,
        row.currency,
        row.amount,
      ])
    }
    if (done.audit) await writeAudit(client, input.accountId, done.audit.type, done.audit.details)
    const body = bodyOf(stored, now, done.extra ? await done.extra(stored) : {})
    await recordApplied(input.accountId, input.idempotencyKey, input.requestHash, body, client)
    return { ok: true, replayed: false, body }
  })
}

// ---------------------------------------------------------------------------
// reads

export interface StoreItemView extends StoreItemDef {
  /** "Simulated" label source for the client: no real payment happens (Req 17.2). */
  simulated: true
  priceResource: string
}

const utcDay = (now: number) => new Date(now).toISOString().slice(0, 10)

async function exchangedToday(db: Pick<Db, "query">, accountId: string, themeId: string, now: number): Promise<number> {
  const res = await db.query(
    "SELECT COALESCE(sum(amount_exchanged), 0)::int AS n FROM regional_currency_exchanges WHERE account_id = $1 AND theme_id = $2 AND exchanged_on = $3::date",
    [accountId, themeId, utcDay(now)],
  )
  return res.rows[0].n as number
}

/** Catalogue, balances and exchange limits (Req 17.1, 17.7, 17.8). */
export async function getStore(accountId: string, clock: () => number = Date.now): Promise<StoreOutcome> {
  return withTransaction(async (client): Promise<StoreOutcome> => {
    const loaded = await loadCity(accountId, { db: client })
    if (!loaded.ok) return storeFail(loaded.error)
    const now = clock()
    const city = loaded.city.state
    const regions = await Promise.all(
      ALL_REGION_DEFS.map(async (r) => ({
        regionId: r.id,
        currency: r.regionalCurrency.name,
        balance: regionalCurrencyBalance(city, r.id),
        remainingToday: exchangeRemainingToday(await exchangedToday(client, accountId, r.id, now)),
      })),
    )
    return {
      ok: true,
      replayed: false,
      body: bodyOf(loaded.city, now, {
        simulated: true,
        items: STORE_ITEMS.map((i): StoreItemView => ({ ...i, simulated: true, priceResource: storePrice(i).resource })),
        exchange: { simoleonsPerUnit: REGIONAL_EXCHANGE.simoleonsPerUnit, dailyLimit: REGIONAL_EXCHANGE.dailyLimit, regions },
        storage: {
          used: city.storageExpansionsUsed ?? 0,
          maxUses: STORAGE_EXPANSION.maxUses,
          amountPerUse: STORAGE_EXPANSION.amountPerUse,
          capacity: storageCapacity(city),
        },
        specialItems: city.specialItems,
      }),
    }
  })
}

// ---------------------------------------------------------------------------
// mutations

/** Simulated purchase of a store item: price and grant commit together, with ledger rows (Req 17.3, 17.4). */
export function purchaseItem(input: MutationInput & { itemId: string }): Promise<StoreOutcome> {
  return mutateStore(input, async (_db, stored, now) => {
    const item = STORE_ITEMS.find((i) => i.id === input.itemId)
    if (!item) return storeFail(ERROR_CODES.notFound, { itemId: "unknown_item" })
    if (item.passTrack) return storeFail(ERROR_CODES.invalidRequest, { itemId: "use_mayors_pass_purchase" })
    const r = purchaseStoreItem(stored.state, item.id, now, input.idempotencyKey)
    if (!r.ok) return placementErrorOutcome(r.error)
    const price = storePrice(item)
    // Eligible_Purchases award VIP points in the purchase transaction (Req 14.1, 14.2).
    const vip = addEligiblePurchasePoints(r.state, item.id, now)
    return {
      ok: true,
      state: vip.city,
      reason: `store_purchase:${item.id}`,
      lines: r.lines,
      storeRows: [{ itemId: item.id, currency: price.resource, amount: price.amount }],
      audit: { type: "store_purchase", details: { itemId: item.id, price } },
      extra: () => ({ itemId: item.id }),
    }
  })
}

/** Exchanges Regional_Currency of one region for Simoleons within the daily limit (Req 17.8). */
export function exchangeCurrency(input: MutationInput & { regionId: string; amount: number }): Promise<StoreOutcome> {
  return mutateStore(input, async (db, stored, now) => {
    const used = await exchangedToday(db, input.accountId, input.regionId, now)
    const r = exchangeRegionalCurrency(stored.state, input.regionId, input.amount, used, now, input.idempotencyKey)
    if (!r.ok) return placementErrorOutcome(r.error)
    await db.query(
      "INSERT INTO regional_currency_exchanges (account_id, theme_id, amount_exchanged, simoleons_granted, exchanged_on) VALUES ($1, $2, $3, $4, $5::date)",
      [input.accountId, input.regionId, input.amount, r.simoleonsGranted, utcDay(now)],
    )
    return {
      ok: true,
      state: r.state,
      reason: `regional_exchange:${input.regionId}`,
      lines: r.lines,
      audit: { type: "regional_exchange", details: { regionId: input.regionId, amount: input.amount, simoleons: r.simoleonsGranted } },
      extra: () => ({ regionId: input.regionId, simoleonsGranted: r.simoleonsGranted, remainingToday: exchangeRemainingToday(used + input.amount) }),
    }
  })
}

/** Spends one key for a reward from its tier table; without a key nothing changes (Req 16.2, 16.3). */
export function openKey(input: MutationInput & { tier: KeyTierId }): Promise<StoreOutcome> {
  return mutateStore(input, async (_db, stored, now) => {
    const r = spendKey(stored.state, input.tier, `${input.accountId}:${input.idempotencyKey}`, now, input.idempotencyKey)
    if (!r.ok) return placementErrorOutcome(r.error)
    return {
      ok: true,
      state: r.state,
      reason: `keyed_reward:${input.tier}`,
      lines: r.lines,
      audit: { type: "keyed_reward", details: { tier: input.tier, rewardId: r.reward.id } },
      extra: () => ({ reward: r.reward, keyName: SPECIAL_ITEMS[input.tier].name }),
    }
  })
}

/** Uses one Storage_Expansion_Item (Req 16.5, 16.6). */
export function expandStorage(input: MutationInput): Promise<StoreOutcome> {
  return mutateStore(input, async (_db, stored, now) => {
    const r = useStorageExpansion(stored.state, now, input.idempotencyKey)
    if (!r.ok) return placementErrorOutcome(r.error)
    return {
      ok: true,
      state: r.state,
      reason: "storage_expansion",
      lines: r.lines,
      audit: { type: "storage_expansion", details: { capacityAdded: r.capacityAdded } },
      extra: () => ({ capacityAdded: r.capacityAdded, capacity: storageCapacity(r.state) }),
    }
  })
}

/** Uses one Land_Expansion_Item on a Plot adjacent to unlocked land (Req 16.7, 16.8). */
export function expandLand(input: MutationInput & { plotId: string }): Promise<StoreOutcome> {
  return mutateStore(input, async (_db, stored, now) => {
    const r = useLandExpansion(stored.state, input.plotId, now, input.idempotencyKey)
    if (!r.ok) return placementErrorOutcome(r.error)
    return {
      ok: true,
      state: r.state,
      reason: `land_expansion:${input.plotId}`,
      lines: r.lines,
      audit: { type: "land_expansion", details: { plotId: input.plotId } },
      extra: () => ({ plotId: input.plotId }),
    }
  })
}

/**
 * Credits Regional_Currency earned in `regionId` to that region's balance only (Req 17.6).
 * Runs inside the caller's transaction with the City row already locked (`stored` from a
 * `forUpdate` load); returns the updated stored City.
 */
export async function creditRegionalCurrency(db: Db, stored: StoredCity, regionId: string, amount: number, reason = "regional_earn"): Promise<StoredCity | { error: PlacementError }> {
  const r = creditRegional(stored.state, regionId, amount)
  if (!r.ok) return { error: r.error }
  return persist(db, stored, r.state, `${reason}:${regionId}`)
}
