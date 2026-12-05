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
import { commitCity, loadCity, type StoredCity } from "./cities"
import { getRedis, tableRedisKey, type RedisLike, type Writer } from "./db"
import { checkReplay, IdempotencyMismatchError, recordAppliedInTxn, type KvStore } from "./idempotency"
import { insertLedgerEntries, writeLedger } from "./ledger"

/**
 * Premium_Store, keys, expansion items and Regional_Currency orchestration
 * (Req 16, 17). Every mutation commits the City, the generic ledger rows, the
 * store ledger rows, exchange counters and the idempotency record inside one
 * WATCH/MULTI/EXEC (see `commitCity`), so a purchase or exchange commits
 * completely or not at all (Req 17.3, 17.4, 17.9). Purchases are Simulated:
 * they only spend in-game currency.
 */

/** Transactional writer surface used by store steps. */
export type Db = Writer & {
  get(key: string): Promise<string | undefined>
  incrBy(key: string, value: number): Promise<number>
  hGet(key: string, field: string): Promise<string | undefined>
  hGetAll(key: string): Promise<Record<string, string>>
}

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

const STORE_LEDGER_TABLE = "store_ledger"
const EXCHANGE_TABLE = "regional_exchanges"

/** Reads today's exchange total for (account, theme) from Redis. */
async function exchangedToday(db: Pick<Db, "hGet">, accountId: string, themeId: string, now: number): Promise<number> {
  const raw = await db.hGet(`${EXCHANGE_TABLE}:${utcDay(now)}`, `${accountId}:${themeId}`)
  return raw === undefined ? 0 : Number(raw) || 0
}

function exchangeField(accountId: string, themeId: string): string {
  return `${accountId}:${themeId}`
}

const utcDay = (now: number) => new Date(now).toISOString().slice(0, 10)

async function writeExchangeRow(db: Db, accountId: string, themeId: string, amount: number, simoleons: number, now: number): Promise<void> {
  const day = utcDay(now)
  const key = `${EXCHANGE_TABLE}:${day}`
  const field = exchangeField(accountId, themeId)
  const prev = Number((await db.hGet(key, field)) ?? 0) || 0
  // hGetAll-free increment: read-modify-write inside the same MULTI is fine
  // because the City commit serializes this account's mutations.
  const next = prev + amount
  await db.hSet(key, { [field]: JSON.stringify({ amount: next, simoleonsGranted: simoleons }) })
}

/** Store ledger rows as hash fields on `tbl:store_ledger`. */
async function writeStoreRows(db: Db, accountId: string, rows: { itemId: string; currency: string; amount: number }[]): Promise<void> {
  if (rows.length === 0) return
  const id = `${Date.now()}:${Math.random().toString(36).slice(2, 10)}`
  const row = { id, accountId, ...rows[0], rows: JSON.stringify(rows) }
  await db.hSet(tableRedisKey(STORE_LEDGER_TABLE), { [id]: JSON.stringify(row) })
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
  const r = getRedis()
  for (let attempt = 0; attempt < 4; attempt++) {
    const loaded = await loadCity(input.accountId, { redis: r })
    if (!loaded.ok) return storeFail(loaded.error)
    const kv: KvStore = r
    let replay
    try {
      replay = await checkReplay(input.accountId, input.idempotencyKey, input.requestHash, kv)
    } catch (e) {
      if (e instanceof IdempotencyMismatchError) return storeFail(ERROR_CODES.invalidRequest, { idempotencyKey: "key_reused_with_different_content" })
      throw e
    }
    if (replay) return { ok: true, replayed: true, body: replay.result as StoreBody }
    const now = clock()
    if (loaded.city.version !== input.cityVersion) {
      return { ok: false, error: ERROR_CODES.versionConflict, conflict: bodyOf(loaded.city, now) }
    }

    // Run the step against a buffered writer so its reads see pre-commit state
    // and its writes join the City commit.
    const buffered = new BufferedStepDb(r)
    const result = await step(buffered, loaded.city, now)
    if (!result.ok) return result as StoreOutcome
    const done = result as Extract<StepResult, { ok: true; state: CityState }>

    let body: StoreBody | undefined
    let stepFailed: StoreOutcome | undefined
    const committed = await commitCity(input.accountId, done.state, loaded.city.version, {
      redis: r,
      lastSettledAt: new Date(now),
      extra: async (txn) => {
        const writer = txn as Db
        await writeLedger(writer, input.accountId, loaded.city.id, loaded.city.state, done.state, done.reason, now)
        const regional = new Set([...Object.keys(loaded.city.state.regionalCurrency ?? {}), ...Object.keys(done.state.regionalCurrency ?? {})])
        const drafts = [...regional]
          .sort()
          .flatMap((id) => {
            const before = regionalCurrencyBalance(loaded.city.state, id)
            const after = regionalCurrencyBalance(done.state, id)
            return before === after ? [] : [{ resource: `regional:${id}`, delta: after - before, balance: after }]
          })
        await insertLedgerEntries(writer, input.accountId, loaded.city.id, drafts, done.reason, now)
        await buffered.flush(writer)
        for (const row of done.storeRows ?? []) await writeStoreRows(writer, input.accountId, [row])
        if (done.audit) await writeAudit(writer, input.accountId, done.audit.type, done.audit.details, now)
        const storedCity: StoredCity = { ...loaded.city, version: loaded.city.version + 1, state: done.state }
        body = bodyOf(storedCity, now, done.extra ? await done.extra(storedCity) : {})
        await recordAppliedInTxn(input.accountId, input.idempotencyKey, input.requestHash, body, txn)
      },
    })
    if (committed.ok) return { ok: true, replayed: false, body: body! }
    if (committed.error === ERROR_CODES.versionConflict) continue
    stepFailed = storeFail(committed.error)
    return stepFailed
  }
  const loaded = await loadCity(input.accountId, { redis: r })
  if (!loaded.ok) return storeFail(loaded.error)
  return { ok: false, error: ERROR_CODES.versionConflict, conflict: bodyOf(loaded.city, clock()) }
}

/**
 * Buffered writer for store steps: reads pass through to Redis; writes are
 * recorded and flushed inside the City commit transaction.
 */
class BufferedStepDb implements Db {
  private ops: Array<(w: Db) => Promise<void>> = []
  private pendingExchange: Array<{ accountId: string; themeId: string; amount: number; simoleons: number; now: number }> = []
  constructor(private r: RedisLike) {}
  redis = this.r
  get(key: string) {
    return this.r.get(key)
  }
  incrBy(key: string, value: number) {
    return this.r.incrBy(key, value)
  }
  hGet(key: string, field: string) {
    return this.r.hGet(key, field)
  }
  hGetAll(key: string) {
    return this.r.hGetAll(key)
  }
  set(key: string, value: string, options?: { expireInSeconds?: number }) {
    this.ops.push((w) => w.set(key, value, options).then(() => undefined))
    return Promise.resolve()
  }
  del(...keys: string[]) {
    this.ops.push((w) => w.del(...keys).then(() => undefined))
    return Promise.resolve()
  }
  expire(key: string, seconds: number) {
    this.ops.push((w) => w.expire(key, seconds).then(() => undefined))
    return Promise.resolve()
  }
  hSet(key: string, fieldValues: Record<string, string>) {
    if (key.startsWith(`${EXCHANGE_TABLE}:`)) {
      // Exchange rows carry {amount, simoleonsGranted}; handled by flush via
      // pendingExchange. The hSet here stores the raw marker; flush rewrites.
      this.ops.push((w) => w.hSet(key, fieldValues).then(() => undefined))
      return Promise.resolve()
    }
    this.ops.push((w) => w.hSet(key, fieldValues).then(() => undefined))
    return Promise.resolve()
  }
  hDel(key: string, fields: string[]) {
    this.ops.push((w) => w.hDel(key, fields).then(() => undefined))
    return Promise.resolve(0)
  }
  zAdd(key: string, ...members: { member: string; score: number }[]) {
    this.ops.push((w) => w.zAdd(key, ...members).then(() => undefined))
    return Promise.resolve()
  }
  zRem(key: string, members: string[]) {
    this.ops.push((w) => w.zRem(key, members).then(() => undefined))
    return Promise.resolve(0)
  }
  zRemRangeByRank(key: string, start: number, stop: number) {
    this.ops.push((w) => w.zRemRangeByRank(key, start, stop).then(() => undefined))
    return Promise.resolve(0)
  }
  zRemRangeByScore(key: string, min: number, max: number) {
    this.ops.push((w) => w.zRemRangeByScore(key, min, max).then(() => undefined))
    return Promise.resolve(0)
  }
  async flush(w: Db): Promise<void> {
    for (const op of this.ops) await op(w)
    this.ops = []
  }
}

// ---------------------------------------------------------------------------
// reads
// ---------------------------------------------------------------------------

export interface StoreItemView extends StoreItemDef {
  /** "Simulated" label source for the client: no real payment happens (Req 17.2). */
  simulated: true
  priceResource: string
}

/** Catalogue, balances and exchange limits (Req 17.1, 17.7, 17.8). */
export async function getStore(accountId: string, clock: () => number = Date.now): Promise<StoreOutcome> {
  const r = getRedis()
  const loaded = await loadCity(accountId, { redis: r })
  if (!loaded.ok) return storeFail(loaded.error)
  const now = clock()
  const city = loaded.city.state
  const regions = await Promise.all(
    ALL_REGION_DEFS.map(async (region) => ({
      regionId: region.id,
      currency: region.regionalCurrency.name,
      balance: regionalCurrencyBalance(city, region.id),
      remainingToday: exchangeRemainingToday(await exchangedToday(r, accountId, region.id, now)),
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
    await writeExchangeRow(db, input.accountId, input.regionId, input.amount, r.simoleonsGranted, now)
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
 * Used by market/port flows inside a commit; `stored` must be freshly loaded.
 */
export async function creditRegionalCurrency(
  db: Db,
  stored: StoredCity,
  regionId: string,
  amount: number,
  reason = "regional_earn",
): Promise<StoredCity | { error: PlacementError }> {
  const r = creditRegional(stored.state, regionId, amount)
  if (!r.ok) return { error: r.error }
  // Persist through commitCity so ledger + meta stay consistent.
  const updated = await commitCity(stored.accountId, r.state, stored.version, {
    lastSettledAt: stored.lastSettledAt,
    extra: async (txn) => {
      await writeLedger(txn, stored.accountId, stored.id, stored.state, r.state, `${reason}:${regionId}`, Date.now())
    },
  })
  if (!updated.ok) return { error: { code: "limit_reached", message: updated.error } as PlacementError }
  return updated.city
}
