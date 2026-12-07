import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it } from "vitest"
import { MarketplaceRankNotice, WorldMarketplace } from "./world-panel"
import { marketplaceCanTrade } from "@/lib/shared/marketplace"
import type { CommunityRank } from "@/lib/shared/reputation"

const notice = (rank: CommunityRank | null, rankState: "loading" | "ok" | "error") =>
  renderToStaticMarkup(<MarketplaceRankNotice rank={rank} rankState={rankState} />)

describe("MarketplaceRankNotice", () => {
  it.each(["newcomer", "resident", "contributor"] as const)("tells %s that trading unlocks at Proven Member", (rank) => {
    const html = notice(rank, "ok")
    expect(html).toContain(`Your rank:`)
    expect(html).toContain("Trading unlocks at Proven Member")
    expect(html).toContain("you can still browse")
    expect(marketplaceCanTrade(rank)).toBe(false)
  })

  it.each(["proven", "steward"] as const)("tells %s that buying and selling is enabled", (rank) => {
    const html = notice(rank, "ok")
    expect(html).toContain("You can buy and sell here")
    expect(marketplaceCanTrade(rank)).toBe(true)
  })

  it("fails closed while loading and on verification error, keeping browse available", () => {
    expect(notice(null, "loading")).toContain("Checking your rank")
    const err = notice(null, "error")
    expect(err).toContain("verify your rank")
    expect(err).toContain("Browsing stays available")
  })
})

describe("WorldMarketplace (SSR loading state)", () => {
  const html = renderToStaticMarkup(<WorldMarketplace />)

  it("renders browse controls while the rank is unverified", () => {
    expect(html).toContain('data-testid="world-marketplace"')
    expect(html).toContain("Browse")
    expect(html).toContain("Search marketplace")
    expect(html).toContain("Checking your rank")
  })
})
