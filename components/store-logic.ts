import { CURRENCY_LABELS, SPECIAL_ITEMS, SPECIAL_ITEM_IDS, type PassReward, type SpecialItemDef, type SpecialItemId } from "@/lib/game/config"
import { phaseEErrorMessage } from "./phase-e-logic"

/** Every store and pass price is paid with in-game currency only. This label is shown beside each purchase (Req 17.2). */
export const SIMULATED_LABEL = "Simulated"

const CLAIM_REASONS: Record<string, string> = {
  tier_not_reached: "That tier has not been reached yet.",
  locked_track: "Unlock this track first.",
  already_claimed: "That reward was already claimed.",
  season_ended: "The season has ended, so new claims are closed.",
  invalid_tier: "Unknown tier.",
}

/** Text for a rejected pass or store request. */
export function storeErrorMessage(f: { error: string; message?: string; fields?: Record<string, string> }): string {
  const claim = f.fields?.claim
  if (claim && CLAIM_REASONS[claim]) return CLAIM_REASONS[claim]
  if (f.error === "version_conflict") return "Your city changed. It has been refreshed, try again."
  const reason = f.fields?.reason
  if (reason === "insufficient_input") return "You do not hold that item."
  if (reason === "insufficient_funds" || reason === "unaffordable") return "You cannot afford that."
  if (reason === "limit_reached") return "You reached the limit for that."
  if (f.fields?.track === "already_unlocked") return "That track is already unlocked."
  return phaseEErrorMessage(f)
}

/** One-line summary of a pass tier reward. */
export function describePassReward(r: PassReward | null | undefined): string {
  if (!r) return "No reward"
  const parts: string[] = []
  if (r.simoleons) parts.push(`${r.simoleons.toLocaleString()} §`)
  if (r.cityCash) parts.push(`${r.cityCash} ${CURRENCY_LABELS.cityCash}`)
  for (const [id, q] of Object.entries(r.materials ?? {})) parts.push(`${q} × ${id.replace(/_/g, " ")}`)
  for (const [id, q] of Object.entries(r.specialItems ?? {})) parts.push(`${q} × ${SPECIAL_ITEMS[id as SpecialItemId]?.name ?? id}`)
  if (r.seasonalBuilding) parts.push(`Seasonal building: ${r.seasonalBuilding.replace(/_/g, " ")}`)
  if (r.decoration) parts.push(`Decoration: ${r.decoration.replace(/_/g, " ")}`)
  return parts.join(", ") || "No reward"
}

/** Special_Items the City holds, with definition, in catalogue order (Req 16.9). */
export function heldSpecialItems(held: Partial<Record<string, number>>): { def: SpecialItemDef; count: number }[] {
  return SPECIAL_ITEM_IDS.flatMap((id) => {
    const count = held[id] ?? 0
    return count > 0 ? [{ def: SPECIAL_ITEMS[id], count }] : []
  })
}

/**
 * Keeps one idempotency key per pending operation so a user-driven retry after a
 * lost response reuses the same key. The key is dropped once the Server answered.
 */
export function createKeyBook(newKey: () => string) {
  const keys = new Map<string, string>()
  return {
    keyFor(op: string): string {
      let k = keys.get(op)
      if (!k) {
        k = newKey()
        keys.set(op, k)
      }
      return k
    },
    /** Call with the result: keeps the key only when the request never got an answer. */
    settle(op: string, result: { ok: boolean; error?: string }) {
      if (result.ok || (result.error !== "connection_lost" && result.error !== "action_failed")) keys.delete(op)
    },
  }
}
