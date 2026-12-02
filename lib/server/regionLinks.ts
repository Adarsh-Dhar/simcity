import { canonicalPair, isLinkKind, linkCost, linkSlots, REGION_LINKS, type LinkKind } from "../game/regionLinks"
import { economyModifiers } from "../game/economyModifiers"
import { settle, spendCurrency } from "../game/engine"
import { ERROR_CODES } from "../shared/errorCodes"
import { writeAudit } from "./audit"
import { loadCity, updateCity } from "./cities"
import { query, withTransaction } from "./db"
import { writeLedger } from "./ledger"

type LinkError =
  | typeof ERROR_CODES.invalidRequest
  | typeof ERROR_CODES.notFound
  | typeof ERROR_CODES.limitExceeded
  | typeof ERROR_CODES.insufficientFunds
  | typeof ERROR_CODES.versionConflict
type Fail = { ok: false; error: LinkError; fields?: Record<string, string> }
const fail = (error: LinkError, fields?: Record<string, string>): Fail => ({ ok: false, error, ...(fields ? { fields } : {}) })

export interface RegionLinkView {
  cityA: string
  cityB: string
  kind: LinkKind
  builtByMe: boolean
}
export interface RegionLinksView {
  ownCityId: string
  links: RegionLinkView[]
  slots: { used: number; max: number }
  costs: Record<LinkKind, number>
  minLevels: Record<LinkKind, number>
}

/** Every link inside the caller's Region, plus what a new link would cost the caller. */
export async function listRegionLinks(accountId: string, now: number = Date.now()): Promise<({ ok: true } & RegionLinksView) | Fail> {
  const own = await loadCity(accountId)
  if (!own.ok || !own.city.regionId) return fail(ERROR_CODES.notFound)
  const rows = await query<{ a: string; b: string; kind: string; built_by: string; city_a: string; city_b: string }>(
    `SELECT l.account_a AS a, l.account_b AS b, l.kind, l.built_by, ca.id AS city_a, cb.id AS city_b
       FROM region_links l
       JOIN cities ca ON ca.account_id = l.account_a
       JOIN cities cb ON cb.account_id = l.account_b
      WHERE ca.region_id = $1 AND cb.region_id = $1
      ORDER BY l.created_at, l.account_a, l.account_b`,
    [own.city.regionId],
  )
  const mods = economyModifiers(own.city.state, now)
  const links = rows.rows.filter((r) => isLinkKind(r.kind)).map((r) => ({ cityA: r.city_a, cityB: r.city_b, kind: r.kind as LinkKind, builtByMe: r.built_by === accountId }))
  return {
    ok: true,
    ownCityId: own.city.id,
    links,
    slots: { used: links.filter((l) => l.builtByMe).length, max: linkSlots(mods.linkSlots) },
    costs: { road: linkCost("road", mods.linkCost), rail: linkCost("rail", mods.linkCost) },
    minLevels: { road: REGION_LINKS.road.minLevel, rail: REGION_LINKS.rail.minLevel },
  }
}

/**
 * Builds (or upgrades road to rail) a link between the caller's City and another City of the same Region.
 * The caller pays; nothing is refunded if the link is later removed. The charge and the link commit together.
 */
export async function buildLink(accountId: string, targetCityId: string, kind: LinkKind, now: number = Date.now()): Promise<{ ok: true; cost: number } | Fail> {
  return withTransaction(async (client): Promise<{ ok: true; cost: number } | Fail> => {
    const target = await client.query<{ account_id: string; region_id: string | null; level: string | null }>(
      "SELECT account_id, region_id, state->>'level' AS level FROM cities WHERE id = $1",
      [targetCityId],
    )
    const t = target.rows[0]
    if (!t) return fail(ERROR_CODES.notFound)
    if (t.account_id === accountId) return fail(ERROR_CODES.invalidRequest, { target: "self" })
    // Lock order: the pair's link row is keyed by accounts; the caller's City row is the only City written.
    const own = await loadCity(accountId, { db: client, forUpdate: true })
    if (!own.ok) return fail(ERROR_CODES.notFound)
    if (!own.city.regionId || own.city.regionId !== t.region_id) return fail(ERROR_CODES.invalidRequest, { target: "different_region" })
    const minLevel = REGION_LINKS[kind].minLevel
    if (own.city.state.level < minLevel || Number(t.level ?? 1) < minLevel) return fail(ERROR_CODES.invalidRequest, { level: `both_cities_need_level_${minLevel}` })

    const [a, b] = canonicalPair(accountId, t.account_id)
    const existing = await client.query<{ kind: string }>("SELECT kind FROM region_links WHERE account_a = $1 AND account_b = $2 FOR UPDATE", [a, b])
    const current = existing.rows[0]?.kind
    if (current === kind || (current === "rail" && kind === "road")) return fail(ERROR_CODES.invalidRequest, { link: "already_linked" })

    const settled = settle(own.city.state, now).state
    const mods = economyModifiers(settled, now)
    if (!current) {
      const used = await client.query<{ n: number }>("SELECT count(*)::int AS n FROM region_links WHERE built_by = $1", [accountId])
      if ((used.rows[0]?.n ?? 0) >= linkSlots(mods.linkSlots)) return fail(ERROR_CODES.limitExceeded, { links: "no_free_slots" })
    }
    const cost = linkCost(kind, mods.linkCost)
    const spent = spendCurrency(settled, "simoleons", cost, "upgrade_cost", `Built a ${kind} link`, now)
    if (!spent.ok) return fail(ERROR_CODES.insufficientFunds)
    const updated = await updateCity(accountId, spent.state, own.city.version, { db: client })
    if (!updated.ok) return fail(ERROR_CODES.versionConflict)
    await writeLedger(client, accountId, own.city.id, own.city.state, spent.state, "region_link_cost")
    await client.query(
      `INSERT INTO region_links (account_a, account_b, kind, built_by) VALUES ($1, $2, $3, $4)
       ON CONFLICT (account_a, account_b) DO UPDATE SET kind = EXCLUDED.kind, built_by = EXCLUDED.built_by, created_at = now()`,
      [a, b, kind, accountId],
    )
    await writeAudit(client, accountId, "region_link_built", { with: t.account_id, kind, cost })
    return { ok: true as const, cost }
  })
}

/** Removes the link between the caller's City and `targetCityId`. Either side may remove it; no refund. */
export async function removeLink(accountId: string, targetCityId: string): Promise<{ ok: true; removed: boolean } | Fail> {
  const target = await query<{ account_id: string }>("SELECT account_id FROM cities WHERE id = $1", [targetCityId])
  const t = target.rows[0]
  if (!t) return fail(ERROR_CODES.notFound)
  if (t.account_id === accountId) return fail(ERROR_CODES.invalidRequest, { target: "self" })
  const [a, b] = canonicalPair(accountId, t.account_id)
  const res = await query("DELETE FROM region_links WHERE account_a = $1 AND account_b = $2", [a, b])
  return { ok: true, removed: (res.rowCount ?? 0) > 0 }
}

/** Link kinds among a set of accounts, keyed "a|b" in canonical order (for the market fee). */
export async function linkKindsAmong(client: { query: (sql: string, params: unknown[]) => Promise<{ rows: { account_a: string; account_b: string; kind: string }[] }> }, accountIds: string[]): Promise<Map<string, LinkKind>> {
  const out = new Map<string, LinkKind>()
  if (accountIds.length < 2) return out
  const res = await client.query("SELECT account_a, account_b, kind FROM region_links WHERE account_a = ANY($1::uuid[]) AND account_b = ANY($1::uuid[])", [accountIds])
  for (const r of res.rows) if (isLinkKind(r.kind)) out.set(`${r.account_a}|${r.account_b}`, r.kind)
  return out
}
