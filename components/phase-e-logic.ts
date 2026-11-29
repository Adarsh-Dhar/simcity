// Pure logic for the Phase E panels (shipments and deals, repair, satellite
// transfers, competitions, Season track, Clubs chat, City_Wars). No React, no DOM.
import { CURRENCY_LABELS } from "@/lib/game/config"
import { repairCostNow } from "@/lib/game/disasters"
import type { CargoShipment, CitizenDeal, CityState, ShipmentReward } from "@/lib/game/types"

export function itemName(id: string): string {
  return id.replace(/_/g, " ")
}

// --- Shipments and deals (Req 24.1) ---

export interface ShipmentRowView {
  id: string
  items: { id: string; label: string; need: number; have: number }[]
  rewardText: string
  secondsLeft: number
  /** Everything needed is held, the shipment is not fulfilled and has not expired. */
  canFulfill: boolean
  status: "open" | "fulfilled" | "expired"
}

export function rewardText(r: ShipmentReward): string {
  const parts = [`${r.simoleons} Simoleons`]
  if (r.cityCash) parts.push(`${r.cityCash} ${CURRENCY_LABELS.cityCash}`)
  if (r.xp) parts.push(`${r.xp} XP`)
  return parts.join(", ")
}

function rowFor(
  city: Pick<CityState, "inventory">,
  id: string,
  items: Partial<Record<string, number>>,
  reward: ShipmentReward,
  expiresAt: number,
  done: boolean,
  now: number,
): ShipmentRowView {
  const inv = city.inventory as unknown as Record<string, number | undefined>
  const rows = Object.entries(items)
    .filter(([, q]) => (q ?? 0) > 0)
    .map(([item, q]) => ({ id: item, label: itemName(item), need: q ?? 0, have: Math.floor(inv[item] ?? 0) }))
  const expired = !done && now >= expiresAt
  const status = done ? "fulfilled" : expired ? "expired" : "open"
  return {
    id,
    items: rows,
    rewardText: rewardText(reward),
    secondsLeft: Math.max(0, Math.ceil((expiresAt - now) / 1000)),
    canFulfill: status === "open" && rows.every((r) => r.have >= r.need),
    status,
  }
}

export function shipmentRows(city: Pick<CityState, "inventory" | "cargoShipments">, now: number): ShipmentRowView[] {
  return [...(city.cargoShipments ?? [])]
    .sort((a: CargoShipment, b: CargoShipment) => a.index - b.index)
    .map((s) => rowFor(city, s.id, s.items, s.reward, s.expiresAt, s.fulfilledAt !== undefined, now))
}

export function dealRows(city: Pick<CityState, "inventory" | "citizenDeals">, now: number): ShipmentRowView[] {
  return [...(city.citizenDeals ?? [])]
    .filter((d) => d.status !== "declined" && d.status !== "accepted" && d.status !== "expired")
    .sort((a: CitizenDeal, b: CitizenDeal) => a.index - b.index)
    .map((d) => rowFor(city, d.id, d.items, d.reward, d.expiresAt, d.completed === true || d.status === "accepted", now))
}

// --- Disaster repair (Req 28.8) ---

export interface DamagedBuildingView {
  id: string
  type: string
  label: string
  cost: number
  canAfford: boolean
}

export function damagedBuildings(city: Pick<CityState, "buildings" | "simoleons">): DamagedBuildingView[] {
  return city.buildings
    .filter((b) => b.damage)
    .map((b) => {
      const cost = repairCostNow(city, b)
      return { id: b.id, type: b.type, label: itemName(b.type), cost, canAfford: city.simoleons >= cost }
    })
    .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
}

// --- Satellite transfers (Req 26.1, 26.6) ---

/** Parses quantity inputs into a transfer map; blank entries are skipped, anything else must be a positive integer. */
export function parseTransferItems(inputs: Record<string, string>): { ok: true; items: Record<string, number> } | { ok: false; message: string } {
  const items: Record<string, number> = {}
  for (const [id, raw] of Object.entries(inputs)) {
    const text = raw.trim()
    if (text === "") continue
    if (!/^\d+$/.test(text) || Number(text) < 1) return { ok: false, message: `Enter a whole number of 1 or more for ${itemName(id)}.` }
    items[id] = Number(text)
  }
  if (Object.keys(items).length === 0) return { ok: false, message: "Choose at least one item to move." }
  return { ok: true, items }
}

// --- Competitions and Season track (Req 27.1, 27.9) ---

export function competitionPhaseLabel(phase: string): string {
  switch (phase) {
    case "open":
      return "Submissions open"
    case "voting":
      return "Voting open"
    case "ended":
      return "Finished"
    default:
      return "Starting soon"
  }
}

export type SeasonTierState = "claimed" | "claimable" | "locked"

export function seasonTierState(t: { claimable: boolean; claimed: boolean }): SeasonTierState {
  return t.claimed ? "claimed" : t.claimable ? "claimable" : "locked"
}

/** Share of the highest tier threshold reached, 0..1, for a progress bar. */
export function seasonProgressFraction(progress: number, tiers: { threshold: number }[]): number {
  const top = tiers.reduce((m, t) => Math.max(m, t.threshold), 0)
  if (top <= 0) return 0
  return Math.min(1, Math.max(0, progress / top))
}

// --- Clubs chat (Req 29.7) ---

export const CHAT_POLL_MS = 1000
export const CHAT_DISPLAY_LIMIT = 200

export interface ChatMessageLike {
  id: string
}

function cursorLess(a: string, b: string): boolean {
  return a.length !== b.length ? a.length < b.length : a < b
}

/** Latest cursor held, or undefined when there are no messages (then the full history is requested). */
export function chatCursor(messages: readonly ChatMessageLike[]): string | undefined {
  let best: string | undefined
  for (const m of messages) if (best === undefined || cursorLess(best, m.id)) best = m.id
  return best
}

/** Appends new messages in cursor order, dropping duplicates and keeping the newest `limit`. */
export function mergeChatMessages<T extends ChatMessageLike>(existing: readonly T[], incoming: readonly T[], limit = CHAT_DISPLAY_LIMIT): T[] {
  const byId = new Map<string, T>()
  for (const m of existing) byId.set(m.id, m)
  for (const m of incoming) if (!byId.has(m.id)) byId.set(m.id, m)
  const all = [...byId.values()].sort((a, b) => (a.id === b.id ? 0 : cursorLess(a.id, b.id) ? -1 : 1))
  return all.length > limit ? all.slice(all.length - limit) : all
}

// --- City_Wars (Req 30.3) ---

export function cityWarStatus(war: { active: boolean; settled: boolean; phase?: string; result: "win" | "tie" | null; winnerClubId: string | null; ownClubId: string }): string {
  if (war.phase === "preparing") return "Preparing"
  if (war.active || war.phase === "attack") return "In progress"
  if (!war.settled) return "Awaiting results"
  if (war.result === "tie") return "Tie"
  return war.winnerClubId === war.ownClubId ? "Your Club won" : "Your Club lost"
}

// --- Error text ---

const PHASE_E_ERRORS: Record<string, string> = {
  insufficient_input: "You don't have enough of the required items.",
  insufficient_funds: "Not enough Simoleons.",
  not_found: "That item no longer exists.",
  invalid_state: "That can't be done right now.",
  already_exists: "That was already done.",
  forbidden: "You are not allowed to do that.",
  already_in_club: "You are already in a Club.",
  club_full: "That Club is full.",
  rate_limited: "You are sending messages too fast. Wait a moment.",
  invalid_message: "That message can't be sent.",
  invalid_name: "That Club name isn't allowed.",
  version_conflict: "Your city changed elsewhere and was reloaded. Try again.",
  connection_lost: "Connection lost. Try again when it returns.",
  action_failed: "The server could not be reached.",
}

export function phaseEErrorMessage(failure: { error: string; message?: string }): string {
  return PHASE_E_ERRORS[failure.error] ?? failure.message ?? "That request was rejected."
}
