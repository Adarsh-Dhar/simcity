# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: p1-workflows.spec.ts >> P1 workflows >> Satellite_City founding and production
- Location: e2e/p1-workflows.spec.ts:11:3

# Error details

```
Error: expect(locator).toContainText(expected) failed

Locator: locator('[data-region="green_valley"]')
Expected substring: "Founded"
Received string:    "Green Valley (forest)Eco-friendly valley with beaches and organic serviceswood ×2, planks ×2, seeds ×2, timber ×2Unlocked (Capital City level 25)Found here"
Timeout: 10000ms

Call log:
  - Expect "toContainText" locator('[data-region="green_valley"]') with timeout 10000ms
  - waiting for locator('[data-region="green_valley"]')
    22 × locator resolved to <div class="mn-row" data-locked="false" data-region="green_valley">…</div>
       - unexpected value "Green Valley (forest)Eco-friendly valley with beaches and organic serviceswood ×2, planks ×2, seeds ×2, timber ×2Unlocked (Capital City level 25)Found here"

```

```yaml
- text: Green Valley (forest) Eco-friendly valley with beaches and organic services wood ×2, planks ×2, seeds ×2, timber ×2 Unlocked (Capital City level 25)
- button "Found here"
```

# Test source

```ts
  1   | import { test, expect } from "./fixtures"
  2   | import { openScreen, waitForGame } from "./layout-helpers"
  3   | import { seedAvailable, seedCapitalLevel, seedDesignCurrency, seedInventory, seedPassPoints } from "./p1-seed"
  4   | 
  5   | // P1 workflows (Req 24.6). Steps that need state a new account cannot reach by clicking
  6   | // (Capital level, Crate inputs, Design_Currency, Pass points) are seeded directly in the
  7   | // disposable database, so those tests need E2E_DATABASE_URL and skip without it.
  8   | const NEEDS_SEED = "Needs E2E_DATABASE_URL to seed account state in the disposable database."
  9   | 
  10  | test.describe("P1 workflows", () => {
  11  |   test("Satellite_City founding and production", async ({ accounts }) => {
  12  |     test.skip(!seedAvailable(), NEEDS_SEED)
  13  |     const { page, account, context } = accounts.a
  14  |     await seedCapitalLevel(account.username, 100)
  15  |     await waitForGame(page)
  16  |     await openScreen(page, "Satellite")
  17  | 
  18  |     const found = page.locator("[data-region] button", { hasText: "Found here" }).first()
  19  |     await expect(found).toBeEnabled()
  20  |     const regionId = await found.locator("xpath=ancestor::*[@data-region][1]").getAttribute("data-region")
  21  |     await found.click()
  22  |     await expect(page.getByRole("status")).toHaveText("Satellite city founded.")
> 23  |     await expect(page.locator(`[data-region="${regionId}"]`)).toContainText("Founded")
      |                                                               ^ Error: expect(locator).toContainText(expected) failed
  24  |     await expect(page.getByLabel("City preview")).toBeVisible()
  25  | 
  26  |     // The Satellite_City is stored server-side and settled to Server_Time, with its Themed_Region production profile.
  27  |     const res = await context.request.get("/api/city/satellite")
  28  |     expect(res.ok()).toBe(true)
  29  |     const body = (await res.json()) as {
  30  |       satellites: { theme: string; city: { simoleons: number; lastSettledAt: number | null } }[]
  31  |       themes: { id: string; outputMultipliers: Record<string, number> }[]
  32  |       serverTime: number
  33  |     }
  34  |     const sat = body.satellites.find((s) => s.theme === regionId)
  35  |     expect(sat).toBeTruthy()
  36  |     expect(sat!.city.simoleons).toBeGreaterThanOrEqual(0)
  37  |     expect(Object.keys(body.themes.find((t) => t.id === regionId)!.outputMultipliers).length).toBeGreaterThan(0)
  38  |     expect(sat!.city.lastSettledAt).toBeLessThanOrEqual(body.serverTime)
  39  | 
  40  |     // Survives a reload.
  41  |     await page.reload()
  42  |     await openScreen(page, "Satellite")
  43  |     await expect(page.locator(`[data-region="${regionId}"]`)).toContainText("Founded")
  44  |   })
  45  | 
  46  |   test("Cargo_Ship loading", async ({ accounts }) => {
  47  |     test.skip(!seedAvailable(), NEEDS_SEED)
  48  |     const { page, account, context } = accounts.a
  49  |     await waitForGame(page)
  50  |     await openScreen(page, "Port")
  51  |     const skip = page.getByRole("button", { name: /Skip the wait/ })
  52  |     const crates = page.getByTestId("port-crate")
  53  |     await expect(skip.or(crates.first())).toBeVisible()
  54  |     if (await skip.isVisible()) {
  55  |       await skip.click()
  56  |       await expect(crates.first()).toBeVisible()
  57  |     }
  58  | 
  59  |     const res = await context.request.get("/api/port")
  60  |     expect(res.ok()).toBe(true)
  61  |     const body = (await res.json()) as { port: { ship: { crates: { itemId: string; quantity: number; loaded: boolean }[] } | null } }
  62  |     const ship = body.port.ship
  63  |     expect(ship).not.toBeNull()
  64  |     const need: Record<string, number> = {}
  65  |     for (const c of ship!.crates.filter((x) => !x.loaded)) need[c.itemId] = (need[c.itemId] ?? 0) + c.quantity
  66  |     await seedInventory(account.username, need)
  67  | 
  68  |     await page.reload()
  69  |     await openScreen(page, "Port")
  70  |     const pending = page.locator('[data-testid="port-crate"][data-state="pending"]')
  71  |     await expect(pending.first()).toBeVisible()
  72  |     const before = await pending.count()
  73  |     expect(before).toBeGreaterThan(0)
  74  |     await pending.first().getByRole("button", { name: "Load" }).click()
  75  |     await expect(page.getByRole("status")).toHaveText("Crate loaded.")
  76  |     await expect(pending).toHaveCount(before - 1)
  77  |     await expect(page.locator('[data-testid="port-crate"][data-state="loaded"]').first()).toBeVisible()
  78  |   })
  79  | 
  80  |   test("Design_Challenge claiming", async ({ accounts }) => {
  81  |     test.skip(!seedAvailable(), NEEDS_SEED)
  82  |     const { page, account, context } = accounts.a
  83  |     expect((await context.request.get("/api/design-challenges")).ok()).toBe(true)
  84  |     await seedDesignCurrency(account.username, 1_000_000)
  85  |     await waitForGame(page)
  86  |     await openScreen(page, "Contests")
  87  | 
  88  |     const rewards = page.getByTestId("design-reward")
  89  |     await expect(rewards.first()).toBeVisible()
  90  |     const claim = rewards.getByRole("button", { name: /^Claim \(/ }).first()
  91  |     await expect(claim).toBeEnabled()
  92  |     await claim.click()
  93  |     await expect(page.getByRole("status").filter({ hasText: "Reward claimed." })).toBeVisible()
  94  |     await expect(rewards.getByRole("button", { name: "Claimed" }).first()).toBeDisabled()
  95  | 
  96  |     await page.reload()
  97  |     await openScreen(page, "Contests")
  98  |     await expect(page.getByTestId("design-reward").getByRole("button", { name: "Claimed" }).first()).toBeVisible()
  99  |   })
  100 | 
  101 |   test("Mayors_Pass claiming", async ({ accounts }) => {
  102 |     test.skip(!seedAvailable(), NEEDS_SEED)
  103 |     const { page, account, context } = accounts.a
  104 |     expect((await context.request.get("/api/mayors-pass")).ok()).toBe(true)
  105 |     await seedPassPoints(account.username, 1_000_000)
  106 |     await waitForGame(page)
  107 |     await openScreen(page, "Mayor's Pass")
  108 | 
  109 |     const tier = page.locator('[data-testid="pass-tier"][data-track="free"][data-state="claimable"]').first()
  110 |     await expect(tier).toBeVisible()
  111 |     const tierText = await tier.locator("span").first().innerText()
  112 |     await tier.getByRole("button", { name: "Claim" }).click()
  113 |     await expect(page.getByRole("status").filter({ hasText: "Reward claimed." })).toBeVisible()
  114 |     const claimed = page.locator('[data-testid="pass-tier"][data-track="free"][data-state="claimed"]', { hasText: new RegExp(`${tierText.split("\n")[0].trim()}\\b`) })
  115 |     await expect(claimed.first()).toBeVisible()
  116 |     await expect(claimed.first().getByRole("button", { name: "Claimed" })).toBeDisabled()
  117 |   })
  118 | 
  119 |   test("Premium_Store purchase", async ({ accounts }) => {
  120 |     const { page } = accounts.a
  121 |     await waitForGame(page)
  122 |     await openScreen(page, "Store")
  123 |     await expect(page.getByText("Simulated").first()).toBeVisible()
```