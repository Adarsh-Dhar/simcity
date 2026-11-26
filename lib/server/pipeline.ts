import { CURRENCY, SPECIAL_ITEMS, type SpecialItemId } from "../game/config"
import { grantedRewardBuildings } from "../game/designChallenges"
import { settle, storageCapacity, storageUsed } from "../game/engine"
import type { ActionResult, CityState, GameEvent } from "../game/types"
import { ERROR_CODES, type ErrorCode } from "../shared/errorCodes"
import { loadCity, updateCity } from "./cities"
import { withTransaction } from "./db"
import { errorResponse, logRejection, type RequestContext } from "./http"
import { checkReplay, IdempotencyMismatchError, recordApplied } from "./idempotency"
import { writeLedger } from "./ledger"
import { recordCityWarAction } from "./cityWars"
import { recordEventAction } from "./regionEvents"
import { recordSeasonAction } from "./seasons"

/**
 * The single Action pipeline (Req 9.4, 9.7, 9.10, 10.3, 10.4, 8.11, 8.12).
 *
 *   BEGIN; SELECT city FOR UPDATE;
 *   replay check (Idempotency_Key) -> version check -> settle(Server_Time)
 *   -> Engine action -> limit check -> UPDATE city + INSERT ledger + INSERT key;
 *   COMMIT
 *
 * The row lock serializes concurrent Actions for one City. Anything that
 * rejects the Action returns without writing, so the City, Ledger and key are
 * untouched; a thrown error rolls the whole transaction back.
 *
 * The idempotency lookup runs before the version check on purpose: a client
 * retrying an Action that already committed carries a now-stale version and
 * must receive the stored result (Req 10.7), not `version_conflict`.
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

/** Applies one Action to an Account's City inside a single transaction. */
export async function runAction(input: ActionInput): Promise<PipelineResult> {
  const clock = input.clock ?? Date.now
  return withTransaction(async (client) => {
    const loaded = await loadCity(input.accountId, { db: client, forUpdate: true })
    if (!loaded.ok) return loaded.error === ERROR_CODES.newerVersion ? { kind: "newer_version" } : { kind: "not_found" }
    const stored = loaded.city
    const now = clock()

    let replay
    try {
      replay = await checkReplay(input.accountId, input.idempotencyKey, input.requestHash, client)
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
    const claims = await client.query("SELECT reward_id FROM design_challenge_track_claims WHERE account_id = $1", [input.accountId])
    const granted = grantedRewardBuildings(claims.rows.map((r: { reward_id: string }) => r.reward_id))
    const result = input.apply(settled, now, input.idempotencyKey, granted)
    if (!result.ok) {
      return { kind: "engine_rejected", code: result.error.code, message: result.error.message, serverTime: now }
    }
    const next = result.state

    const violation = findLimitViolation(stored.state, next)
    if (violation) return { kind: "limit_exceeded", code: violation, serverTime: now }

    const updated = await updateCity(input.accountId, next, stored.version, {
      db: client,
      lastSettledAt: new Date(now),
    })
    if (!updated.ok) {
      // Cannot happen while the row is locked; roll back rather than guess.
      throw new Error(`city update rejected: ${updated.error}`)
    }
    await writeLedger(client, input.accountId, stored.id, stored.state, next, input.reason)
    // Regional_Events scoring in the same transaction as the Action (Req 23.2).
    if (stored.regionId) await recordEventAction(client, input.accountId, stored.regionId, input.reason, now)
    // Season progress in the same transaction (Req 27.9).
    await recordSeasonAction(client, input.accountId, input.reason, now)

    // City_Wars scoring in the same transaction (Req 30.3).
    await recordCityWarAction(client, input.accountId, input.reason, now)

    const body: ActionSuccessBody = {
      city: updated.city.state,
      cityVersion: updated.city.version,
      serverTime: now,
      events: result.events ?? [],
    }
    await recordApplied(input.accountId, input.idempotencyKey, input.requestHash, body, client)
    return { kind: "applied", body }
  })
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
