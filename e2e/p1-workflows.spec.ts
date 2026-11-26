import { test, expect } from "./fixtures"
import { openScreen, waitForGame } from "./layout-helpers"
import { seedAvailable, seedCapitalLevel, seedDesignCurrency, seedInventory, seedPassPoints } from "./p1-seed"

// P1 workflows (Req 24.6). Steps that need state a new account cannot reach by clicking
// (Capital level, Crate inputs, Design_Currency, Pass points) are seeded directly in the
// disposable database, so those tests need E2E_DATABASE_URL and skip without it.
const NEEDS_SEED = "Needs E2E_DATABASE_URL to seed account state in the disposable database."

test.describe("P1 workflows", () => {
  test("Satellite_City founding and production", async ({ accounts }) => {
    test.skip(!seedAvailable(), NEEDS_SEED)
    const { page, account, context } = accounts.a
    await seedCapitalLevel(account.username, 100)
    await waitForGame(page)
    await openScreen(page, "Satellite")

    const found = page.locator("[data-region] button", { hasText: "Found here" }).first()
    await expect(found).toBeEnabled()
    const regionId = await found.locator("xpath=ancestor::*[@data-region][1]").getAttribute("data-region")
    await found.click()
    await expect(page.getByRole("status")).toHaveText("Satellite city founded.")
    await expect(page.locator(`[data-region="${regionId}"]`)).toContainText("Founded")
    await expect(page.getByLabel("City preview")).toBeVisible()

    // The Satellite_City is stored server-side and settled to Server_Time, with its Themed_Region production profile.
    const res = await context.request.get("/api/city/satellite")
    expect(res.ok()).toBe(true)
    const body = (await res.json()) as {
      satellites: { theme: string; city: { simoleons: number; lastSettledAt: number | null } }[]
      themes: { id: string; outputMultipliers: Record<string, number> }[]
      serverTime: number
    }
    const sat = body.satellites.find((s) => s.theme === regionId)
    expect(sat).toBeTruthy()
    expect(sat!.city.simoleons).toBeGreaterThanOrEqual(0)
    expect(Object.keys(body.themes.find((t) => t.id === regionId)!.outputMultipliers).length).toBeGreaterThan(0)
    expect(sat!.city.lastSettledAt).toBeLessThanOrEqual(body.serverTime)

    // Survives a reload.
    await page.reload()
    await openScreen(page, "Satellite")
    await expect(page.locator(`[data-region="${regionId}"]`)).toContainText("Founded")
  })

  test("Cargo_Ship loading", async ({ accounts }) => {
    test.skip(!seedAvailable(), NEEDS_SEED)
    const { page, account, context } = accounts.a
    await waitForGame(page)
    await openScreen(page, "Port")
    const skip = page.getByRole("button", { name: /Skip the wait/ })
    const crates = page.getByTestId("port-crate")
    await expect(skip.or(crates.first())).toBeVisible()
    if (await skip.isVisible()) {
      await skip.click()
      await expect(crates.first()).toBeVisible()
    }

    const res = await context.request.get("/api/port")
    expect(res.ok()).toBe(true)
    const body = (await res.json()) as { port: { ship: { crates: { itemId: string; quantity: number; loaded: boolean }[] } | null } }
    const ship = body.port.ship
    expect(ship).not.toBeNull()
    const need: Record<string, number> = {}
    for (const c of ship!.crates.filter((x) => !x.loaded)) need[c.itemId] = (need[c.itemId] ?? 0) + c.quantity
    await seedInventory(account.username, need)

    await page.reload()
    await openScreen(page, "Port")
    const pending = page.locator('[data-testid="port-crate"][data-state="pending"]')
    await expect(pending.first()).toBeVisible()
    const before = await pending.count()
    expect(before).toBeGreaterThan(0)
    await pending.first().getByRole("button", { name: "Load" }).click()
    await expect(page.getByRole("status")).toHaveText("Crate loaded.")
    await expect(pending).toHaveCount(before - 1)
    await expect(page.locator('[data-testid="port-crate"][data-state="loaded"]').first()).toBeVisible()
  })

  test("Design_Challenge claiming", async ({ accounts }) => {
    test.skip(!seedAvailable(), NEEDS_SEED)
    const { page, account, context } = accounts.a
    expect((await context.request.get("/api/design-challenges")).ok()).toBe(true)
    await seedDesignCurrency(account.username, 1_000_000)
    await waitForGame(page)
    await openScreen(page, "Contests")

    const rewards = page.getByTestId("design-reward")
    await expect(rewards.first()).toBeVisible()
    const claim = rewards.getByRole("button", { name: /^Claim \(/ }).first()
    await expect(claim).toBeEnabled()
    await claim.click()
    await expect(page.getByRole("status").filter({ hasText: "Reward claimed." })).toBeVisible()
    await expect(rewards.getByRole("button", { name: "Claimed" }).first()).toBeDisabled()

    await page.reload()
    await openScreen(page, "Contests")
    await expect(page.getByTestId("design-reward").getByRole("button", { name: "Claimed" }).first()).toBeVisible()
  })

  test("Mayors_Pass claiming", async ({ accounts }) => {
    test.skip(!seedAvailable(), NEEDS_SEED)
    const { page, account, context } = accounts.a
    expect((await context.request.get("/api/mayors-pass")).ok()).toBe(true)
    await seedPassPoints(account.username, 1_000_000)
    await waitForGame(page)
    await openScreen(page, "Mayor's Pass")

    const tier = page.locator('[data-testid="pass-tier"][data-track="free"][data-state="claimable"]').first()
    await expect(tier).toBeVisible()
    const tierText = await tier.locator("span").first().innerText()
    await tier.getByRole("button", { name: "Claim" }).click()
    await expect(page.getByRole("status").filter({ hasText: "Reward claimed." })).toBeVisible()
    const claimed = page.locator('[data-testid="pass-tier"][data-track="free"][data-state="claimed"]', { hasText: new RegExp(`${tierText.split("\n")[0].trim()}\\b`) })
    await expect(claimed.first()).toBeVisible()
    await expect(claimed.first().getByRole("button", { name: "Claimed" })).toBeDisabled()
  })

  test("Premium_Store purchase", async ({ accounts }) => {
    const { page } = accounts.a
    await waitForGame(page)
    await openScreen(page, "Store")
    await expect(page.getByText("Simulated").first()).toBeVisible()
    await expect(page.getByTestId("store-item").first()).toBeVisible()

    const cash = async () => Number((await page.locator("p", { hasText: /City Cash\s*\d+\s*·\s*Storage/ }).locator("b").first().innerText()).trim())
    const start = await cash()
    expect(start).toBeGreaterThan(0)

    // Pick an item priced in City Cash that the starting balance covers.
    const buttons = page.getByTestId("store-item").getByRole("button")
    const texts = await buttons.allInnerTexts()
    const index = texts.findIndex((t) => {
      const m = /Buy · (\d+) City Cash/.exec(t)
      return !!m && Number(m[1]) > 0 && Number(m[1]) <= start
    })
    test.skip(index < 0, "No City Cash item is affordable at the starting balance.")
    const price = Number(/Buy · (\d+) City Cash/.exec(texts[index])![1])
    await buttons.nth(index).click()
    await expect(page.getByRole("status").filter({ hasText: /^Bought / })).toBeVisible()
    await expect.poll(cash).toBe(start - price)

    await page.reload()
    await openScreen(page, "Store")
    await expect.poll(cash).toBe(start - price)
  })
})
