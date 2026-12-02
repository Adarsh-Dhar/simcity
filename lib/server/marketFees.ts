import type { PoolClient } from "pg"
import { economyModifiers, sellFeeFractionFor, type EconomyState } from "../game/economyModifiers"
import { canonicalPair, linkedFee } from "../game/regionLinks"
import { linkKindsAmong } from "./regionLinks"

/**
 * Resolves the seller fee for a trade: the base fee lowered by the seller's economic focus and technologies,
 * then lowered again when the seller and buyer are joined by a road or rail link. Read inside the caller's
 * transaction so the fee a trade pays is the one in force when it executes.
 */
export async function loadSellFeeResolver(
  client: Pick<PoolClient, "query">,
  accountIds: string[],
  now: number,
): Promise<(sellerAccountId: string, buyerAccountId: string) => number> {
  const ids = [...new Set(accountIds)]
  const res = await client.query<{ account_id: string; focus: string | null; tech: EconomyState["tech"] | null }>(
    `SELECT account_id, state->>'economicFocus' AS focus, state->'tech' AS tech FROM cities WHERE account_id = ANY($1::uuid[])`,
    [ids],
  )
  const base = new Map<string, number>()
  for (const r of res.rows) {
    const state: EconomyState = { economicFocus: (r.focus ?? undefined) as EconomyState["economicFocus"], tech: r.tech ?? undefined }
    base.set(r.account_id, sellFeeFractionFor(economyModifiers(state, now)))
  }
  const links = await linkKindsAmong(client as never, ids)
  return (seller, buyer) => {
    const [a, b] = canonicalPair(seller, buyer)
    return linkedFee(base.get(seller) ?? sellFeeFractionFor(economyModifiers({}, now)), links.get(`${a}|${b}`))
  }
}
