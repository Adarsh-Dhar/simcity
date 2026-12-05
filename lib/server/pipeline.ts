import { CURRENCY, SPECIAL_ITEMS, type SpecialItemId } from "../game/config"
import { grantedRewardBuildings } from "../game/designChallenges"
import { settle, storageCapacity, storageUsed } from "../game/engine"
import type { ActionResult, CityState, GameEvent } from "../game/types"
import { ERROR_CODES, type ErrorCode } from "../shared/errorCodes"
import { commitCity, loadCity, type StoredCity } from "./cities"
import { getRedis } from "./db"
import { claimedRewardIds } from "./designClaims"
import { errorResponse, logRejection, type RequestContext } from "./http"
import { checkReplay, IdempotencyMismatchError, recordAppliedInTxn } from "./idempotency"
import { writeLedger, type ZWriter } from "./ledger"
import { writeAudit, type AuditWriter } from "./audit"

/**
 * The single Action pipeline (Req 9.4, 9.7, 9.10, 10.3, 10.4, 8.11, 8.12).
 *
 * Devvit port: instead of a SQL transaction, the City document and its
 * metadata row are WATCHed; the Engine action, ledger entries, side-table
 * scoring writes and the idempotency record all commit inside the same
 * MULTI/EXEC as the City write (see `commitCity`). On a watched-key conflict
 * the whole attempt is retried.
 */

/** Successful body, also what is stored against the Idempotency_Key. */
export interface ActionSuccessBody {
  city: CityState
  cityVersion: number
  serverTime: number
  events: GameEvent[]
}

export type PipelineResult =
  | { kind: "applied"; body: ActionSuccessBody }
  | { kind: "replayed"; body: unknown }
  | { kind: "version_conflict"; city: CityState; cityVersion: number; serverTime: number }
  | { kind: "engine_rejected"; code: string; message: string; serverTime: number }
  | { kind: "limit_exceeded"; code: typeof ERROR_CODES.limitExceeded | typeof ERROR_CODES.storageFull; serverTime: number }
  | { kind: "key_reuse" }
  | { kind: "not_found" }
  | { kind: "newer_version" }

export interface ActionInput {
  accountId: string
  cityVersion: number
  idempotencyKey: string
  /** Hash of the normalized request content (see `hashRequest`). */
  requestHash: string
  /** Ledger cause, e.g. the Action kind. */
  reason: string
  /** Engine call. Receives the settled City, Server_Time, the key and the account's granted Design_Challenge buildings. */
  apply: (city: CityState, now: number, key: string, grantedDesignBuildings: ReadonlySet<string>) => ActionResult
  /** Server_Time source; tests may inject one. */
  clock?: () => number
}

/** Returns the violated limit, or null when every balance and quantity is in range (Req 10.2, 10.3). */
export function findLimitViolation(
  before: CityState,
  after: CityState,
): typeof ERROR_CODES.limitExceeded | typeof ERROR_CODES.storageFull | null {
  for (const c of ["simoleons", "cityCash"] as const) {
    const v = after[c]
    if (!Number.isFinite(v) || v < 0) return ERROR_CODES.limitExceeded
    if (v > CURRENCY.cap && v > before[c]) return ERROR_CODES.limitExceeded
  }
  for (const qty of Object.values(after.inventory ?? {})) {
    if (typeof qty === "number" && (!Number.isFinite(qty) || qty < 0)) return ERROR_CODES.limitExceeded
  }
  for (const [id, qty] of Object.entries(after.specialItems ?? {})) {
    const max = SPECIAL_ITEMS[id as SpecialItemId]?.maxHeld ?? Infinity
    if (typeof qty !== "number" || !Number.isFinite(qty) || qty < 0) return ERROR_CODES.limitExceeded
    if (qty > max && qty > (before.specialItems?.[id as SpecialItemId] ?? 0)) return ERROR_CODES.limitExceeded
  }
  const used = storageUsed(after.inventory)
  if (used > storageCapacity(after) && used > storageUsed(before.inventory)) return ERROR_CODES.storageFull
  return null
}

const MAX_ATTEMPTS = 4

/** Applies one Action to an Account's City with optimistic concurrency. */
export async function runAction(input: ActionInput): Promise<PipelineResult> {
  const clock = input.clock ?? Date.now
  const r = getRedis()
  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
    const loaded = await loadCity(input.accountId, { redis: r })
    if (!loaded.ok) return loaded.error === ERROR_CODES.newerVersion ? { kind: "newer_version" } : { kind: "not_found" }
    const stored = loaded.city
    const now = clock()

    let replay
    try {
      replay = await checkReplay(input.accountId, input.idempotencyKey, input.requestHash, r)
    } catch (e) {
      if (e instanceof IdempotencyMismatchError) return { kind: "key_reuse" }
      throw e
    }
    if (replay) return { kind: "replayed", body: replay.result }

    if (stored.version !== input.cityVersion) {
      const settled = settle(stored.state, now).state
      return { kind: "version_conflict", city: settled, cityVersion: stored.version, serverTime: now }
    }

    const settled = settle(stored.state, now).state
    const claims = await claimedRewardIds(input.accountId, r)
    const granted = grantedRewardBuildings(claims)
    const result = input.apply(settled, now, input.idempotencyKey, granted)
    if (!result.ok) {
      return { kind: "engine_rejected", code: result.error.code, message: result.error.message, serverTime: now }
    }
    const next = result.state

    const violation = findLimitViolation(stored.state, next)
    if (violation) return { kind: "limit_exceeded", code: violation, serverTime: now }

    let body: ActionSuccessBody | undefined
    const committed = await commitCity(input.accountId, next, stored.version, {
      redis: r,
      lastSettledAt: new Date(now),
      extra: async (txn) => {
        const writer: ZWriter & AuditWriter = txn
        await writeLedger(writer, input.accountId, stored.id, stored.state, next, input.reason, now)
        // Regional_Events, Season and City_Wars scoring share the commit (Req 23.2, 27.9, 30.3).
        const { recordEventAction } = await import("./regionEvents")
        const { recordSeasonAction } = await import("./seasons")
        const { recordCityWarAction } = await import("./cityWars")
        if (stored.regionId) await recordEventAction(txn, input.accountId, stored.regionId, input.reason, now)
        await recordSeasonAction(txn, input.accountId, input.reason, now)
        await recordCityWarAction(txn, input.accountId, input.reason, now)
        body = {
          city: next,
          cityVersion: stored.version + 1,
          serverTime: now,
          events: result.events ?? [],
        }
        await recordAppliedInTxn(input.accountId, input.idempotencyKey, input.requestHash, body, txn)
      },
    })
    if (committed.ok) {
      return { kind: "applied", body: body! }
    }
    if (committed.error === ERROR_CODES.versionConflict) continue // concurrent writer; retry
    return committed.error === ERROR_CODES.notFound ? { kind: "not_found" } : { kind: "version_conflict", city: stored.state, cityVersion: stored.version, serverTime: now }
  }
  // Exhausted retries: report a conflict so the client reloads.
  const loaded = await loadCity(input.accountId, { redis: r })
  if (!loaded.ok) return { kind: "not_found" }
  return {
    kind: "version_conflict",
    city: settle(loaded.city.state, clock()).state,
    cityVersion: loaded.city.version,
    serverTime: clock(),
  }
}

/** Maps a pipeline result to the HTTP response (design: Engine rejections are 200 with `ok: false`). */
export function toActionResponse(ctx: RequestContext, r: PipelineResult): Response {
  switch (r.kind) {
    case "applied":
      return Response.json({ ok: true, ...r.body })
    case "replayed":
      return Response.json(r.body)
    case "version_conflict":
      logRejection(ctx.requestId, ctx.accountId, ERROR_CODES.versionConflict)
      return Response.json(
        { ok: false, error: ERROR_CODES.versionConflict, city: r.city, cityVersion: r.cityVersion, serverTime: r.serverTime },
        { status: 409 },
      )
    case "engine_rejected":
      logRejection(ctx.requestId, ctx.accountId, r.code)
      return Response.json({ ok: false, error: r.code, message: r.message, serverTime: r.serverTime })
    case "limit_exceeded":
      logRejection(ctx.requestId, ctx.accountId, r.code)
      return Response.json({ ok: false, error: r.code as ErrorCode, serverTime: r.serverTime })
    case "key_reuse":
      logRejection(ctx.requestId, ctx.accountId, "idempotency_key_reuse")
      return errorResponse(409, ERROR_CODES.invalidRequest, { idempotencyKey: "key_reused_with_different_content" })
    case "newer_version":
      return errorResponse(409, ERROR_CODES.newerVersion)
    case "not_found":
      return errorResponse(404, ERROR_CODES.notFound)
  }
}

/** Loads the City settled to Server_Time without persisting the settlement (Req 9.5, 11.8). */
export async function loadSettledCity(
  accountId: string,
  clock: () => number = Date.now,
): Promise<
  | { ok: true; city: CityState; cityVersion: number; serverTime: number }
  | { ok: false; error: typeof ERROR_CODES.notFound | typeof ERROR_CODES.newerVersion }
> {
  const loaded = await loadCity(accountId)
  if (!loaded.ok) return loaded
  const serverTime = clock()
  return {
    ok: true,
    city: settle(loaded.city.state, serverTime).state,
    cityVersion: loaded.city.version,
    serverTime,
  }
}
