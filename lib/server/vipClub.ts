import { applyVipReward, checkVipClaim, vipPointsForSpend, VIP_MILESTONES, VIP_RATE } from "../game/vip"
import { ERROR_CODES } from "../shared/errorCodes"
import { withTransaction } from "./db"
import { loadCity } from "./cities"
import type { Queryable } from "./idempotency"
import { mutateStore, storeFail, type MutationInput, type StoreOutcome } from "./store"

/**
 * VIP Club orchestration (Req 14.5 to 14.7). Points accrue from City Cash spent
 * (`recordVipSpend`, called from the ledger writer in the spending transaction).
 * A claim inserts its `vip_claims` row (primary key = once per account and milestone)
 * in the same transaction as the reward grant, so a repeated claim grants nothing.
 */

type Db = Queryable

/** Adds `spent * VIP_RATE` points for City Cash spent. Runs in the caller's transaction. Returns the points added. */
export async function recordVipSpend(db: Db, accountId: string, cityCashSpent: number): Promise<number> {
  const add = vipPointsForSpend(cityCashSpent)
  if (add <= 0) return 0
  await db.query(
    `INSERT INTO vip_points (account_id, points) VALUES ($1, $2)
     ON CONFLICT (account_id) DO UPDATE SET points = vip_points.points + EXCLUDED.points`,
    [accountId, add],
  )
  return add
}

async function loadPoints(db: Db, accountId: string): Promise<number> {
  const res = await db.query("SELECT points FROM vip_points WHERE account_id = $1", [accountId])
  return Number((res.rows[0] as { points: string | number } | undefined)?.points ?? 0)
}

async function loadClaimed(db: Db, accountId: string): Promise<string[]> {
  const res = await db.query("SELECT milestone_id FROM vip_claims WHERE account_id = $1 ORDER BY milestone_id", [accountId])
  return (res.rows as { milestone_id: string }[]).map((r) => r.milestone_id)
}

function vipView(points: number, claimed: string[]) {
  return {
    simulated: true,
    rate: VIP_RATE,
    points,
    milestones: VIP_MILESTONES.map((m) => ({
      id: m.id,
      points: m.points,
      reward: m.reward,
      claimed: claimed.includes(m.id),
      claimable: !claimed.includes(m.id) && points >= m.points,
    })),
  }
}

/** The Account's VIP points and milestone states (Req 14.5). */
export async function getVipClub(accountId: string, clock: () => number = Date.now): Promise<StoreOutcome> {
  return withTransaction(async (client): Promise<StoreOutcome> => {
    const loaded = await loadCity(accountId, { db: client })
    if (!loaded.ok) return storeFail(loaded.error)
    const now = clock()
    return {
      ok: true,
      replayed: false,
      body: {
        city: loaded.city.state,
        cityVersion: loaded.city.version,
        serverTime: now,
        vip: vipView(await loadPoints(client, accountId), await loadClaimed(client, accountId)),
      },
    }
  })
}

/** Claims one VIP milestone once; a repeated claim is rejected and grants nothing (Req 14.7). */
export function claimVipMilestone(input: MutationInput & { milestoneId: string }): Promise<StoreOutcome> {
  return mutateStore(input, async (db, stored, now) => {
    const points = await loadPoints(db, input.accountId)
    const claimed = await loadClaimed(db, input.accountId)
    const check = checkVipClaim(points, claimed, input.milestoneId)
    if (!check.ok) {
      return storeFail(check.code === "unknown_milestone" ? ERROR_CODES.notFound : ERROR_CODES.invalidRequest, { claim: check.code })
    }
    const ins = await db.query("INSERT INTO vip_claims (account_id, milestone_id) VALUES ($1, $2) ON CONFLICT DO NOTHING", [input.accountId, input.milestoneId])
    if (ins.rowCount !== 1) return storeFail(ERROR_CODES.invalidRequest, { claim: "already_claimed" })
    const state = applyVipReward(stored.state, check.milestone, now, input.idempotencyKey)
    return {
      ok: true,
      state,
      reason: `vip_claim:${input.milestoneId}`,
      lines: [],
      audit: { type: "vip_claim", details: { milestoneId: input.milestoneId, reward: check.milestone.reward } },
      extra: async () => ({ reward: check.milestone.reward, vip: vipView(points, [...claimed, input.milestoneId]) }),
    }
  })
}
