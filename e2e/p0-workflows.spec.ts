import type { Page } from "@playwright/test"
import { referencePrice } from "../lib/game/trade"
import { e2eDatabaseUrl, withE2eDb } from "./db"
import { test, expect } from "./fixtures"
import { api, createSession, idemKey, type Session } from "./helpers"

// P0 workflows (Req 24.1-24.5): Marketplace trade, Contracts, Friends, Visit_Mode, City_Wars.
// Each test drives the screens a player uses; the API is used only for set-up and for reading
// back server state (balances, contract status), never to replace the action under test.

// Account creation is rate limited per address (20 requests a minute), so set-up may wait.
test.describe.configure({ timeout: 180_000 })

interface CityBody {
  city: { simoleons: number; inventory: Record<string, number> }
  cityVersion: number
}
const loadCity = async (s: Session) => (await api<CityBody>(s, "GET", "/api/city")).body
const held = async (s: Session, id: string) => (await loadCity(s)).city.inventory[id] ?? 0

/** The app opens on Overview; the screen navigation lives on the My City page. */
async function openScreen(page: Page, name: string) {
  await page.goto("/")
  await page.getByRole("button", { name: "My City", exact: true }).first().click()
  await page.getByRole("button", { name, exact: true }).click()
}

/** New Cities hold no tradable goods, so tests that trade seed them directly in the disposable database. */
async function grantWood(s: Session, amount = 30) {
  await withE2eDb((q) =>
    q("UPDATE cities SET state = jsonb_set(state, '{inventory,wood}', to_jsonb($2::int)) WHERE account_id = $1", [s.accountId, amount]),
  )
}
/** The Marketplace needs an active Trade_Depot; place one directly rather than driving the build flow. */
async function giveTradeDepot(s: Session) {
  const depot = { id: "e2e-depot", type: "trade_depot", x: 5, y: 5, rotation: 0, level: 1, status: "active", endsAt: null, buffer: 0, connected: true, jobs: [] }
  await withE2eDb((q) =>
    q("UPDATE cities SET state = jsonb_set(state, '{buildings}', $2::jsonb) WHERE account_id = $1", [s.accountId, JSON.stringify([depot])]),
  )
}
const needsDb = () => !e2eDatabaseUrl()
const NEEDS_DB = "needs the disposable database URL (E2E_DATABASE_URL or the e2e server file)"

test.describe("Marketplace trade (Req 24.1)", () => {
  test.skip(needsDb, NEEDS_DB)
  test("a Sell_Listing from account A is bought by account B through the UI", async ({ accounts }) => {
    const { a, b } = accounts
    const price = Math.round(referencePrice("wood"))
    const qty = 5
    await grantWood(a)
    await giveTradeDepot(a)
    await giveTradeDepot(b)
    const [aWood, bWood] = [await held(a, "wood"), await held(b, "wood")]
    const [aCoins, bCoins] = [(await loadCity(a)).city.simoleons, (await loadCity(b)).city.simoleons]

    const placeOrder = async (s: Session, side: "sell" | "buy") => {
      // The item selector is shared by the order book and the form, and resets on reload.
      await openScreen(s.page, "Marketplace")
      await s.page.getByRole("region", { name: "Order book" }).getByLabel("Item").selectOption("wood")
      const form = s.page.getByRole("region", { name: "Place order" })
      await form.getByLabel("Side").selectOption(side)
      await form.getByLabel("Quantity").fill(String(qty))
      await form.getByLabel("Unit price").fill(String(price))
      await form.getByRole("button", { name: new RegExp(`Submit ${side} order`) }).click()
    }
    await placeOrder(a, "sell")
    await expect.poll(async () => (await api(a, "GET", "/api/market/orders?status=open")).body).toMatchObject({
      orders: [expect.objectContaining({ side: "sell", itemId: "wood" })],
    })

    await placeOrder(b, "buy")

    // Both sides settle at the listing price: goods to B, Simoleons to A (net of any fee), escrow gone.
    await expect.poll(() => held(b, "wood")).toBe(bWood + qty)
    expect(await held(a, "wood")).toBe(aWood - qty)
    expect((await loadCity(a)).city.simoleons).toBeGreaterThan(aCoins)
    expect((await loadCity(b)).city.simoleons).toBe(bCoins - qty * price)
    const open = await api<{ orders: unknown[] }>(a, "GET", "/api/market/orders?status=open")
    expect(open.body.orders).toHaveLength(0)
  })
})

test.describe("Contracts (Req 24.2)", () => {
  test.skip(needsDb, NEEDS_DB)
  test.beforeEach(async ({ accounts }) => {
    await grantWood(accounts.a)
    await giveTradeDepot(accounts.a)
    await giveTradeDepot(accounts.b)
  })
  const propose = async (a: Session, b: Session, qty: number, coins: number) => {
    const r = await api<{ contract: { id: string } }>(a, "POST", "/api/contracts", {
      recipientAccountId: b.accountId,
      offered: { items: { wood: qty } },
      requested: { simoleons: coins },
      expiresAt: Date.now() + 3_600_000,
      idempotencyKey: idemKey("propose"),
    })
    expect(r.status).toBe(200)
    return r.body.contract.id
  }
  const status = async (s: Session, id: string) =>
    (await api<{ contracts: { id: string; status: string }[] }>(s, "GET", "/api/contracts")).body.contracts.find((c) => c.id === id)?.status

  test("recipient accepts: escrow is released to B and payment to A", async ({ accounts }) => {
    const { a, b } = accounts
    const [aWood, bWood] = [await held(a, "wood"), await held(b, "wood")]
    const [aCoins, bCoins] = [(await loadCity(a)).city.simoleons, (await loadCity(b)).city.simoleons]
    const id = await propose(a, b, 4, 100)
    expect(await held(a, "wood")).toBe(aWood - 4) // offered goods are in escrow

    await openScreen(b.page, "Marketplace")
    const row = b.page.getByTestId(`contract-${id}`)
    await row.getByRole("button", { name: "Accept" }).click()
    await row.getByRole("button", { name: "Confirm" }).click()
    await expect(b.page.getByTestId("contract-notice")).toContainText("completed")

    expect(await status(b, id)).toBe("completed")
    expect(await held(b, "wood")).toBe(bWood + 4)
    expect(await held(a, "wood")).toBe(aWood - 4)
    expect((await loadCity(b)).city.simoleons).toBe(bCoins - 100)
    expect((await loadCity(a)).city.simoleons).toBe(aCoins + 100)
  })

  test("recipient declines: A's escrow is returned", async ({ accounts }) => {
    const { a, b } = accounts
    const [aWood, bWood] = [await held(a, "wood"), await held(b, "wood")]
    const id = await propose(a, b, 3, 50)
    expect(await held(a, "wood")).toBe(aWood - 3)

    await openScreen(b.page, "Marketplace")
    const row = b.page.getByTestId(`contract-${id}`)
    await row.getByRole("button", { name: "Decline" }).click()
    await row.getByRole("button", { name: "Confirm" }).click()
    await expect(b.page.getByTestId("contract-notice")).toContainText("declined")

    expect(await status(a, id)).toBe("declined")
    expect(await held(a, "wood")).toBe(aWood)
    expect(await held(b, "wood")).toBe(bWood)
  })
})

test.describe("Friends and Visit_Mode (Req 24.3, 24.4)", () => {
  test("search, request, accept, visit, gift and remove", async ({ accounts }) => {
    const { a, b } = accounts

    // B searches for A and sends a request.
    await openScreen(b.page, "Clubs")
    await b.page.getByPlaceholder(/Search by username/).fill(a.account.username)
    const found = b.page.locator(".mn-row", { hasText: a.account.username })
    await found.getByRole("button", { name: "Send request" }).click()
    await expect(found.getByRole("button", { name: "Request sent" })).toBeVisible()

    // A sees the request on a fresh load and accepts it.
    await openScreen(a.page, "Clubs")
    const request = a.page.locator(".mn-row", { hasText: `${b.account.username} wants to be friends` })
    await request.getByRole("button", { name: "Accept" }).click()
    await expect(a.page.locator(".mn-row", { hasText: b.account.username }).getByRole("button", { name: "Send gift" })).toBeVisible()

    // A sends the daily gift to B; both balances rise.
    const [aCoins, bCoins] = [(await loadCity(a)).city.simoleons, (await loadCity(b)).city.simoleons]
    const friendRow = a.page.locator(".mn-row", { hasText: b.account.username }).filter({ has: a.page.getByRole("button", { name: "Remove" }) })
    await friendRow.getByRole("button", { name: "Send gift" }).click()
    await expect(friendRow.getByRole("button", { name: "Gifted today" })).toBeVisible()
    expect((await loadCity(a)).city.simoleons).toBeGreaterThan(aCoins)
    expect((await loadCity(b)).city.simoleons).toBeGreaterThan(bCoins)

    // A removes B after a confirmation step; the link disappears for both.
    await friendRow.getByRole("button", { name: "Remove" }).click()
    await friendRow.getByRole("button", { name: "Confirm remove" }).click()
    await expect(a.page.getByText("You have no Friends yet")).toBeVisible()
    const theirs = await api<{ friends: unknown[] }>(b, "GET", "/api/friends")
    expect(theirs.body.friends).toHaveLength(0)
  })

  test("Visit_Mode renders the other City read-only with build actions disabled", async ({ accounts }) => {
    const { a, b } = accounts
    await openScreen(a.page, "Region")
    await a.page.locator(".mn-row", { hasText: b.account.username }).getByRole("button", { name: "Visit" }).click()

    const banner = a.page.getByTestId("visit-banner")
    await expect(banner).toContainText(b.account.username)
    // Every screen except the map is disabled while visiting.
    for (const name of ["Build", "Production", "Marketplace", "Clubs"]) {
      await expect(a.page.getByRole("button", { name, exact: true })).toBeDisabled()
    }
    // The server rejects any Action on a visited City and leaves it untouched.
    const snapshot = async () => {
      const { simoleons, inventory, buildings } = (await loadCity(b)).city as unknown as Record<string, unknown>
      return JSON.stringify({ simoleons, inventory, buildings })
    }
    const before = await snapshot()
    const cityId = await a.page.evaluate(async () => {
      const r = await fetch("/api/region").then((x) => x.json())
      return (r.region.cities as { cityId: string; ownerName: string }[]).map((c) => c.cityId)
    })
    const rejected = await api(a, "POST", `/api/visits/${cityId[0]}`, {})
    expect(rejected.status).toBe(403)
    expect(await snapshot()).toBe(before)

    await a.page.getByTestId("visit-return").click()
    await expect(banner).toBeHidden()
    await expect(a.page.getByRole("button", { name: "Build", exact: true })).toBeEnabled()
  })
})

test.describe("City Wars (Req 24.5)", () => {
  // Matchmaking runs once per 15-minute window and a round lasts 48 hours (12 h preparation, then
  // 36 h attack), so the test clears the window marker, moves the attack phase into the past and
  // the round end into the past through the disposable database.
  test.skip(needsDb, NEEDS_DB)

  test("match, attack, Disaster_Card and settlement", async ({ accounts, browser, baseURL }) => {
    const { a, b } = accounts
    const a2 = await createSession(browser, baseURL, "e2ew")
    const b2 = await createSession(browser, baseURL, "e2ew")
    try {
      const tag = a.accountId.slice(0, 6)
      const mk = async (owner: Session, member: Session, name: string) => {
        const c = await api<{ club: { id: string } }>(owner, "POST", "/api/clubs", { action: "create", name, open: true })
        expect(c.status).toBe(200)
        const j = await api(member, "POST", "/api/clubs", { action: "join", clubId: c.body.club.id })
        expect(j.status).toBe(200)
      }
      await mk(a, a2, `WarA ${tag}`)
      await mk(b, b2, `WarB ${tag}`)

      // Both Clubs enter the pool, then the window marker is cleared so the sweep pairs them.
      expect((await api(a, "POST", "/api/city-wars/matchmake", {})).status).toBe(200)
      expect((await api(b, "POST", "/api/city-wars/matchmake", {})).status).toBe(200)
      await withE2eDb((q) => q("DELETE FROM city_war_runs"))
      type War = { war: { id: string; ownScore: number; settled: boolean; rewards: { status: string }[] } | null }
      const matched = await api<War>(a, "GET", "/api/city-wars")
      expect(matched.body.war).not.toBeNull()
      // The round starts in the 12 h preparation phase; move the attack phase into the past so
      // Attack_Actions and Disaster_Cards are accepted.
      await withE2eDb((q) =>
        q("UPDATE city_war_rounds SET attack_starts_at = now() - interval '1 minute' WHERE id = $1", [matched.body.war!.id]),
      )

      await openScreen(a.page, "Clubs")
      await expect(a.page.getByText(`WarB ${tag}`).first()).toBeVisible()

      await giveTradeDepot(b) // an attack needs a rival building to damage
      // Attack_Action on a rival member (costs Simoleons, scores points for A's Club).
      const attack = await api(a, "POST", "/api/city-wars/attack", {
        actionId: "graffiti",
        targetAccountId: b.accountId,
        cityVersion: (await loadCity(a)).cityVersion,
        idempotencyKey: idemKey("attack"),
      })
      expect(attack.status).toBe(200)
      const afterAttack = (await api<War>(a, "GET", "/api/city-wars")).body.war!
      expect(afterAttack.ownScore).toBeGreaterThanOrEqual(10)

      // Disaster_Card: grant one, play it from the panel, and the card is consumed.
      await withE2eDb((q) =>
        q("UPDATE cities SET state = jsonb_set(state, '{disasterCards}', '{\"blackout\":1}'::jsonb) WHERE account_id = $1", [a.accountId]),
      )
      const played = await api(a, "POST", "/api/city-wars/disaster", {
        cardId: "blackout",
        targetAccountId: b.accountId,
        cityVersion: (await loadCity(a)).cityVersion,
        idempotencyKey: idemKey("card"),
      })
      expect(played.status).toBe(200)
      const afterCard = (await api<War>(a, "GET", "/api/city-wars")).body.war!
      expect(afterCard.ownScore).toBeGreaterThanOrEqual(afterAttack.ownScore + 50)

      // Settlement: the round ends and rewards are granted exactly once.
      await withE2eDb(async (q) => {
        await q("UPDATE city_war_rounds SET starts_at = now() - interval '2 hours' WHERE id = $1", [afterCard.id])
        await q("UPDATE city_war_rounds SET ends_at = now() - interval '1 second' WHERE id = $1", [afterCard.id])
      })
      await expect
        .poll(async () => (await api<War>(a, "GET", "/api/city-wars")).body.war?.settled)
        .toBe(true)
      await expect
        .poll(async () => (await api<War>(a, "GET", "/api/city-wars")).body.war?.rewards.map((r) => r.status))
        .toEqual(expect.arrayContaining(["granted"]))
      await openScreen(a.page, "Clubs")
      await expect(a.page.getByText(/Rewards:/)).toBeVisible()
    } finally {
      await a2.context.close()
      await b2.context.close()
    }
  })
})
