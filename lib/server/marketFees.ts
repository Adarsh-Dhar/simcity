import { economyModifiers, sellFeeFractionFor, type EconomyState } from "../game/economyModifiers"
import { canonicalPair, linkedFee } from "../game/regionLinks"
import { cityMeta } from "./cities"
import { getRedis } from "./db"
import { linkKindsAmong } from "./regionLinks"

/**
 * Resolves the seller fee for a trade (Devvit port): base fee from the
 * seller's economic focus and technologies, lowered by road/rail links.
 */
export async function loadSellFeeResolver(
  _client: unknown,
  accountIds: string[],
  now: number,
): Promise<(sellerAccountId: string, buyerAccountId: string) => number> {
  const r = getRedis()
  const ids = [...new Set(accountIds)]
  const { loadCity } = await import("./cities")
  const base = new Map<string, number>()
  for (const id of ids) {
    const loaded = await loadCity(id, { redis: r })
    const s = loaded.ok ? loaded.city.state : undefined
    const state: EconomyState = {
      economicFocus: (s as { economicFocus?: EconomyState["economicFocus"] } | undefined)?.economicFocus,
      tech: (s as { tech?: EconomyState["tech"] } | undefined)?.tech,
    }
    base.set(id, sellFeeFractionFor(economyModifiers(state, now)))
  }
  const links = await linkKindsAmong(null, ids)
  return (seller, buyer) => {
    const [a, b] = canonicalPair(seller, buyer)
    return linkedFee(base.get(seller) ?? sellFeeFractionFor(economyModifiers({}, now)), links.get(`${a}|${b}`))
  }
}
