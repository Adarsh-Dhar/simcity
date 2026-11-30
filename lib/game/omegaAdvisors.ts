// OMEGA advisor bubbles (EA_OMEGA saleRules): OMEGA research items can only be
// sold to neighboring Mayors through advisor deal bubbles — never through the
// Trade Depot or the NeoMall. Offers are generated deterministically per time
// slot from the items the city actually holds, like Citizen_Deals.
//
// The real buy price is unpublished, so payouts come from an explicit
// approximation fixture pending in-game captures — never treat it as measured.
import { HOUR_MS } from "./config"
import { duplicateAction, withIdempotencyKey } from "./engine"
import { OMEGA_RESEARCH_ITEM_IDS, omegaResearchItemTier } from "./omega.catalogue"
import { omegaOf } from "./omega"
import type { ActionResult, CityState, PlacementError } from "./types"

/** One advisor bubble offer: a neighboring Mayor wants to buy `qty` of `itemId`. */
export interface OmegaAdvisorOffer {
  id: string
  /** Research item id (named item or legacy `omega_item_N`). */
  itemId: string
  qty: number
  /** NeoSimoleons paid per unit. */
  unitPrice: number
  /** Total NeoSimoleons paid on accept. */
  totalPrice: number
  expiresAt: number
  status: "pending" | "accepted" | "declined" | "expired"
  createdAt: number
  acceptedAt?: number | null
  declinedAt?: number | null
}

/** Advisor offers regenerate on this cadence (approximation; real cadence unpublished). */
export const OMEGA_ADVISOR_SLOT_MS = 12 * HOUR_MS
/** Maximum live advisor bubbles per city. */
export const OMEGA_ADVISOR_MAX_OFFERS = 3

/**
 * DEVELOPMENT-ONLY price fixture. Real advisor prices are unpublished; this
 * approximation pays a flat NeoSimoleon rate per container tier so the sale
 * loop is playable until captures establish the real curve.
 */
export const DEVELOPMENT_ONLY_OMEGA_ADVISOR_PRICE_FIXTURE = {
  mode: "development_simulation" as const,
  provenance: "approximation" as const,
  authoritative: false as const,
  id: "dev-omega-advisor-price-v1",
  unitPriceByTier: { 1: 2_000, 2: 6_000, 3: 18_000 } as Readonly<Record<number, number>>,
} as const

function hashString(text: string): number {
  let h = 0x811c9dc5
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i)
    h = Math.imul(h, 0x01000193)
  }
  return h >>> 0
}

/** mulberry32 seeded from a string (same generator as Citizen_Deals). */
function rngFor(seed: string): () => number {
  let a = hashString(seed)
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** Generation slot containing Server_Time `at`. */
export function omegaAdvisorSlot(at: number): number {
  return Math.floor(at / OMEGA_ADVISOR_SLOT_MS)
}

/** Research items the city holds that an advisor could ask for (named or legacy). */
export function sellableOmegaItems(city: CityState): { itemId: string; held: number }[] {
  const research = omegaOf(city).research ?? {}
  const out: { itemId: string; held: number }[] = []
  for (const [itemId, held] of Object.entries(research)) {
    if (held > 0 && omegaResearchItemTier(itemId) !== null) out.push({ itemId, held })
  }
  return out.sort((a, b) => a.itemId.localeCompare(b.itemId))
}

/** True outside production builds; advisor price fixtures are development-only until measured. */
function advisorFixturesEnabled(): boolean {
  return process.env.NODE_ENV !== "production"
}

function unitPriceFor(itemId: string): number | null {
  if (!advisorFixturesEnabled()) return null
  const tier = omegaResearchItemTier(itemId)
  if (tier === null) return null
  return DEVELOPMENT_ONLY_OMEGA_ADVISOR_PRICE_FIXTURE.unitPriceByTier[tier] ?? null
}

/** The advisor bubbles of the current slot. Pure; deterministic per city+slot. */
export function generateOmegaAdvisorOffers(city: CityState, now: number): OmegaAdvisorOffer[] {
  const slot = omegaAdvisorSlot(now)
  const held = sellableOmegaItems(city)
  if (held.length === 0) return []
  const rng = rngFor(`omega-advisor|${city.id}|${slot}`)
  const offers: OmegaAdvisorOffer[] = []
  const pool = [...held]
  const count = Math.min(OMEGA_ADVISOR_MAX_OFFERS, pool.length)
  for (let i = 0; i < count; i++) {
    const at = Math.floor(rng() * pool.length)
    const { itemId, held: have } = pool.splice(at, 1)[0]
    const unitPrice = unitPriceFor(itemId)
    if (unitPrice === null) continue
    const qty = 1 + Math.floor(rng() * Math.min(have, 3))
    offers.push({
      id: `omega-advisor-${slot}-${i}`,
      itemId,
      qty,
      unitPrice,
      totalPrice: unitPrice * qty,
      expiresAt: (slot + 1) * OMEGA_ADVISOR_SLOT_MS,
      status: "pending",
      createdAt: slot * OMEGA_ADVISOR_SLOT_MS,
      acceptedAt: null,
      declinedAt: null,
    })
  }
  return offers
}

function offersOf(city: CityState): { slot?: number; offers?: OmegaAdvisorOffer[] } {
  return { slot: city.omegaAdvisorSlot, offers: city.omegaAdvisorOffers }
}

/** Replaces the advisor bubbles with the current slot's offers (idempotent per slot). */
export function refreshOmegaAdvisors(city: CityState, now: number): CityState {
  const slot = omegaAdvisorSlot(now)
  const cur = offersOf(city)
  if (cur.slot === slot && cur.offers) return city
  return { ...city, omegaAdvisorSlot: slot, omegaAdvisorOffers: generateOmegaAdvisorOffers(city, now) }
}

function fail(code: PlacementError["code"], message: string): ActionResult {
  return { ok: false, error: { code, message } }
}

/**
 * Accept an advisor bubble: the city gives `qty` of the research item and is
 * paid the offer's NeoSimoleons. Research items live in `omega.research`, not
 * the regular inventory, so this is the ONLY sale path for them.
 */
export function acceptOmegaAdvisorOffer(city: CityState, offerId: string, now: number, idempotencyKey?: string): ActionResult {
  const duplicate = duplicateAction(city, idempotencyKey)
  if (duplicate && duplicate.ok) return { ok: true, state: duplicate.state }
  const refreshed = refreshOmegaAdvisors(city, now)
  const offer = refreshed.omegaAdvisorOffers?.find((o) => o.id === offerId)
  if (!offer) return fail("not_found", "Advisor offer not found.")
  if (offer.status !== "pending" || offer.expiresAt <= now) return fail("expired", "That offer has expired.")
  const omega = omegaOf(refreshed)
  const held = omega.research?.[offer.itemId] ?? 0
  if (held < offer.qty) return fail("insufficient_input", "You no longer hold enough of that item.")

  const research = { ...(omega.research ?? {}) }
  const left = held - offer.qty
  if (left > 0) research[offer.itemId] = left
  else delete research[offer.itemId]

  const withItem = {
    ...refreshed,
    omega: {
      ...omega,
      research,
      neoSimoleons: Math.min(Number.MAX_SAFE_INTEGER, omega.neoSimoleons + offer.totalPrice),
    },
  }
  const state: CityState = {
    ...withItem,
    omegaAdvisorOffers: (withItem.omegaAdvisorOffers ?? []).map((o) =>
      o.id === offerId ? { ...o, status: "accepted" as const, acceptedAt: now } : o,
    ),
  }
  return { ok: true, state: withIdempotencyKey(state, idempotencyKey) }
}

/** Decline a pending advisor bubble. Idempotent; touches nothing else. */
export function declineOmegaAdvisorOffer(city: CityState, offerId: string, now: number, idempotencyKey?: string): ActionResult {
  const duplicate = duplicateAction(city, idempotencyKey)
  if (duplicate && duplicate.ok) return { ok: true, state: duplicate.state }
  const refreshed = refreshOmegaAdvisors(city, now)
  const offer = refreshed.omegaAdvisorOffers?.find((o) => o.id === offerId)
  if (!offer) return fail("not_found", "Advisor offer not found.")
  if (offer.status === "declined") return { ok: true, state: city }
  if (offer.status !== "pending" || offer.expiresAt <= now) return fail("invalid_state", "That offer can no longer be declined.")
  const state: CityState = {
    ...refreshed,
    omegaAdvisorOffers: (refreshed.omegaAdvisorOffers ?? []).map((o) =>
      o.id === offerId ? { ...o, status: "declined" as const, declinedAt: now } : o,
    ),
  }
  return { ok: true, state: withIdempotencyKey(state, idempotencyKey) }
}
