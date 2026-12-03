import { canonicalPair, isLinkKind, linkCost, linkSlots, REGION_LINKS, type LinkKind } from "../game/regionLinks"
import { economyModifiers } from "../game/economyModifiers"
import { settle, spendCurrency } from "../game/engine"
import { ERROR_CODES } from "../shared/errorCodes"
import { writeAudit } from "./audit"
import { allCityMeta, loadCity, cityMeta, commitCity } from "./cities"
import { docGet, docSet, getRedis, tableAll, tablePut, type RedisLike } from "./db"
import { writeLedger } from "./ledger"
import type { CityMeta } from "./cities"

/**
 * Region links (Redis). Links live in `tbl:region_links` rows
 * {a, b, kind, builtBy}; cityId lookups go through `tbl:citymeta`.
 */

const LINKS_TABLE = "region_links"

interface LinkRow {
  id: string
  a: string
  b: string
  kind: LinkKind
  builtBy: string
  createdAt: number
}

const linkId = (a: string, b: string) => `${a}|${b}`

async function allLinks(r: RedisLike = getRedis()): Promise<LinkRow[]> {
  return tableAll<LinkRow>(LINKS_TABLE, r)
}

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

type LinkError =
  | typeof ERROR_CODES.invalidRequest
  | typeof ERROR_CODES.notFound
  | typeof ERROR_CODES.limitExceeded
  | typeof ERROR_CODES.insufficientFunds
  | typeof ERROR_CODES.versionConflict
type Fail = { ok: false; error: LinkError; fields?: Record<string, string> }
const fail = (error: LinkError, fields?: Record<string, string>): Fail => ({ ok: false, error, ...(fields ? { fields } : {}) })

async function metaByCityId(cityId: string, r: RedisLike): Promise<CityMeta | undefined> {
  const metas = await allCityMeta(r)
  return metas.find((m) => m.id === cityId)
}

/** Every link inside the caller's Region, plus what a new link would cost the caller. */
export async function listRegionLinks(accountId: string, now: number = Date.now()): Promise<({ ok: true } & RegionLinksView) | Fail> {
  const r = getRedis()
  const own = await loadCity(accountId, { redis: r })
  if (!own.ok || !own.city.regionId) return fail(ERROR_CODES.notFound)
  const metas = await allCityMeta(r)
  const links = (await allLinks(r))
    .filter((l) => isLinkKind(l.kind))
    .map((l) => {
      const ma = metas.find((m) => m.accountId === l.a)
      const mb = metas.find((m) => m.accountId === l.b)
      return ma && mb ? { cityA: ma.id, cityB: mb.id, kind: l.kind, builtByMe: l.builtBy === accountId } : null
    })
    .filter((x): x is RegionLinkView => x !== null)
  const mods = economyModifiers(own.city.state, now)
  return {
    ok: true,
    ownCityId: own.city.id,
    links,
    slots: { used: links.filter((l) => l.builtByMe).length, max: linkSlots(mods.linkSlots) },
    costs: { road: linkCost("road", mods.linkCost), rail: linkCost("rail", mods.linkCost) },
    minLevels: { road: REGION_LINKS.road.minLevel, rail: REGION_LINKS.rail.minLevel },
  }
}

/** Builds (or upgrades road to rail) a link between the caller's City and another City of the same Region. */
export async function buildLink(accountId: string, targetCityId: string, kind: LinkKind, now: number = Date.now()): Promise<{ ok: true; cost: number } | Fail> {
  const r = getRedis()
  const targetMeta = await metaByCityId(targetCityId, r)
  if (!targetMeta) return fail(ERROR_CODES.notFound)
  if (targetMeta.accountId === accountId) return fail(ERROR_CODES.invalidRequest, { target: "self" })
  const own = await loadCity(accountId, { redis: r })
  if (!own.ok) return fail(ERROR_CODES.notFound)
  if (!own.city.regionId || own.city.regionId !== targetMeta.regionId) return fail(ERROR_CODES.invalidRequest, { target: "different_region" })
  const target = await cityMeta(targetMeta.accountId, r)
  const minLevel = REGION_LINKS[kind].minLevel
  if (own.city.state.level < minLevel || (target?.level ?? 1) < minLevel) return fail(ERROR_CODES.invalidRequest, { level: `both_cities_need_level_${minLevel}` })

  const [a, b] = canonicalPair(accountId, targetMeta.accountId)
  const links = await allLinks(r)
  const existing = links.find((l) => l.id === linkId(a, b))
  if (existing && (existing.kind === kind || (existing.kind === "rail" && kind === "road"))) {
    return fail(ERROR_CODES.invalidRequest, { link: "already_linked" })
  }

  const settled = settle(own.city.state, now).state
  const mods = economyModifiers(settled, now)
  if (!existing) {
    const used = links.filter((l) => l.builtBy === accountId).length
    if (used >= linkSlots(mods.linkSlots)) return fail(ERROR_CODES.limitExceeded, { links: "no_free_slots" })
  }
  const cost = linkCost(kind, mods.linkCost)
  const spent = spendCurrency(settled, "simoleons", cost, "upgrade_cost", `Built a ${kind} link`, now)
  if (!spent.ok) return fail(ERROR_CODES.insufficientFunds)
  const row: LinkRow = { id: linkId(a, b), a, b, kind, builtBy: accountId, createdAt: now }
  const committed = await commitCity(accountId, spent.state, own.city.version, {
    redis: r,
    extra: async (txn) => {
      await writeLedger(txn, accountId, own.city.id, own.city.state, spent.state, "region_link_cost", now)
      await writeAudit(txn, accountId, "region_link_built", { with: targetMeta.accountId, kind, cost }, now)
      await tablePut(LINKS_TABLE, row, r)
    },
  })
  if (!committed.ok) return fail(committed.error === "not_found" ? ERROR_CODES.notFound : ERROR_CODES.versionConflict)
  return { ok: true, cost }
}

/** Removes the link between the caller's City and `targetCityId`. Either side may remove it; no refund. */
export async function removeLink(accountId: string, targetCityId: string): Promise<{ ok: true; removed: boolean } | Fail> {
  const r = getRedis()
  const targetMeta = await metaByCityId(targetCityId, r)
  if (!targetMeta) return fail(ERROR_CODES.notFound)
  if (targetMeta.accountId === accountId) return fail(ERROR_CODES.invalidRequest, { target: "self" })
  const [a, b] = canonicalPair(accountId, targetMeta.accountId)
  const id = linkId(a, b)
  const links = await allLinks(r)
  const existing = links.find((l) => l.id === id)
  if (!existing) return { ok: true, removed: false }
  await r.hDel(`tbl:${LINKS_TABLE}`, [id])
  return { ok: true, removed: true }
}

/** Link kinds among a set of accounts, keyed "a|b" in canonical order (for the market fee). */
export async function linkKindsAmong(_client: unknown, accountIds: string[]): Promise<Map<string, LinkKind>> {
  const out = new Map<string, LinkKind>()
  if (accountIds.length < 2) return out
  const links = await allLinks()
  const set = new Set(accountIds)
  for (const l of links) {
    if (isLinkKind(l.kind) && set.has(l.a) && set.has(l.b)) out.set(`${l.a}|${l.b}`, l.kind)
  }
  return out
}
