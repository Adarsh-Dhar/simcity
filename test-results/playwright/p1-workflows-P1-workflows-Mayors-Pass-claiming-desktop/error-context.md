# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: p1-workflows.spec.ts >> P1 workflows >> Mayors_Pass claiming
- Location: e2e/p1-workflows.spec.ts:101:3

# Error details

```
Error: expect(locator).toBeVisible() failed

Locator: getByRole('status').filter({ hasText: 'Reward claimed.' })
Expected: visible
Timeout: 10000ms
Error: element(s) not found

Call log:
  - Expect "toBeVisible" getByRole('status').filter({ hasText: 'Reward claimed.' }) with timeout 10000ms
  - waiting for getByRole('status').filter({ hasText: 'Reward claimed.' })

```

```yaml
- button "My City"
- navigation:
  - button "Overview"
  - button "My City"
  - button "Build"
  - button "Production"
  - button "Region"
  - button "Rankings"
  - button "Showcase"
  - button "Economy"
  - button "Shipments"
  - button "Port"
  - button "Rail"
  - button "Train Shop"
  - button "Deliveries"
  - button "OMEGA"
  - button "Disasters (legacy)"
  - button "Vu Tower"
  - button "Meteorology"
  - button "Satellite"
  - button "Airport"
  - button "Epic Projects"
  - button "Manor"
  - button "Contests"
  - button "Mayor's Pass"
  - button "Store"
  - button "Profile"
- main:
  - dialog "Mayor's Pass":
    - heading "Mayor's Pass" [level=2]
    - button "Close Mayor's Pass": Close
    - status: That request was rejected.
    - heading "Season" [level=3]
    - paragraph: Points 1000000 · Tier 48 / 48 · 9d 2h left
    - button "Unlock Premium (100 SimCash, Simulated)"
    - button "Unlock Premium Plus (250 SimCash, Simulated)"
    - text: "The Free track needs no purchase. Purchases are Simulated: no real money is used."
    - heading "Free track" [level=3]
    - text: Tier 1 5000 pts · 500 §
    - button "Claim"
    - text: Tier 2 13920 pts · 5 × metal, 5 × wood
    - button "Claim"
    - text: Tier 3 22840 pts · 1 SimCash
    - button "Claim"
    - text: Tier 4 31760 pts · 1 × Storage Expansion
    - button "Claim"
    - text: Tier 5 40680 pts · 1 × Golden Key
    - button "Claim"
    - text: Tier 6 49600 pts · 3,000 §
    - button "Claim"
    - text: Tier 7 58520 pts · 5 × metal, 5 × wood
    - button "Claim"
    - text: Tier 8 67440 pts · 1 SimCash
    - button "Claim"
    - text: Tier 9 76360 pts · 1 × Trade Voucher
    - button "Claim"
    - text: Tier 10 85280 pts · 1 × Golden Key
    - button "Claim"
    - text: Tier 11 94200 pts · 5,500 §
    - button "Claim"
    - text: Tier 12 103120 pts · 5 × metal, 5 × wood
    - button "Claim"
    - text: Tier 13 112040 pts · 1 SimCash
    - button "Claim"
    - text: Tier 14 120960 pts · 1 × Storage Expansion
    - button "Claim"
    - text: Tier 15 129880 pts · 1 × Golden Key
    - button "Claim"
    - text: Tier 16 146130 pts · 8,000 §
    - button "Claim"
    - text: Tier 17 162380 pts · 5 × metal, 5 × wood
    - button "Claim"
    - text: Tier 18 178630 pts · 1 SimCash
    - button "Claim"
    - text: Tier 19 194880 pts · 1 × Trade Voucher
    - button "Claim"
    - text: Tier 20 211130 pts · 1 × Golden Key
    - button "Claim"
    - text: Tier 21 227380 pts · 10,500 §
    - button "Claim"
    - text: Tier 22 243630 pts · 5 × metal, 5 × wood
    - button "Claim"
    - text: Tier 23 259880 pts · 1 SimCash
    - button "Claim"
    - text: Tier 24 276130 pts · 1 × Storage Expansion
    - button "Claim"
    - text: Tier 25 292380 pts · 1 × Golden Key
    - button "Claim"
    - text: Tier 26 308630 pts · 13,000 §
    - button "Claim"
    - text: Tier 27 324880 pts · 5 × metal, 5 × wood
    - button "Claim"
    - text: Tier 28 353380 pts · 1 SimCash
    - button "Claim"
    - text: Tier 29 381880 pts · 1 × Trade Voucher
    - button "Claim"
    - text: Tier 30 410380 pts · 15,000 §
    - button "Claim"
    - text: Tier 31 438880 pts · 15,500 §
    - button "Claim"
    - text: Tier 32 467380 pts · 5 × metal, 5 × wood
    - button "Claim"
    - text: Tier 33 495880 pts · 1 SimCash
    - button "Claim"
    - text: Tier 34 524380 pts · 1 × Storage Expansion
    - button "Claim"
    - text: Tier 35 552880 pts · 1 × Golden Key
    - button "Claim"
    - text: Tier 36 585210 pts · 18,000 §
    - button "Claim"
    - text: Tier 37 617540 pts · 5 × metal, 5 × wood
    - button "Claim"
    - text: Tier 38 649870 pts · 1 SimCash
    - button "Claim"
    - text: Tier 39 664870 pts · 1 × Trade Voucher
    - button "Claim"
    - text: Tier 40 679870 pts · 1 × Golden Key
    - button "Claim"
    - text: Tier 41 694870 pts · 20,500 §
    - button "Claim"
    - text: Tier 42 709870 pts · 5 × metal, 5 × wood
    - button "Claim"
    - text: Tier 43 724870 pts · 1 SimCash
    - button "Claim"
    - text: Tier 44 739870 pts · 1 × Storage Expansion
    - button "Claim"
    - text: Tier 45 754870 pts · 1 × Golden Key
    - button "Claim"
    - text: Tier 46 769870 pts · 23,000 §
    - button "Claim"
    - text: Tier 47 784870 pts · 5 × metal, 5 × wood
    - button "Claim"
    - text: Tier 48 799870 pts · 1 SimCash
    - button "Claim"
    - heading "Premium track" [level=3]
    - text: Tier 1 5000 pts · 1,000 §
    - button "Locked" [disabled]
    - text: Tier 2 13920 pts · 10 × metal, 10 × wood
    - button "Locked" [disabled]
    - text: Tier 3 22840 pts · 2 SimCash
    - button "Locked" [disabled]
    - text: Tier 4 31760 pts · 1 × Storage Expansion
    - button "Locked" [disabled]
    - text: Tier 5 40680 pts · 1 × Golden Key
    - button "Locked" [disabled]
    - text: Tier 6 49600 pts · 6,000 §
    - button "Locked" [disabled]
    - text: Tier 7 58520 pts · 10 × metal, 10 × wood
    - button "Locked" [disabled]
    - text: Tier 8 67440 pts · 2 SimCash
    - button "Locked" [disabled]
    - text: Tier 9 76360 pts · 2 × Trade Voucher
    - button "Locked" [disabled]
    - text: Tier 10 85280 pts · 1 × Golden Key
    - button "Locked" [disabled]
    - text: Tier 11 94200 pts · 11,000 §
    - button "Locked" [disabled]
    - text: Tier 12 103120 pts · 10 × metal, 10 × wood
    - button "Locked" [disabled]
    - text: Tier 13 112040 pts · 2 SimCash
    - button "Locked" [disabled]
    - text: Tier 14 120960 pts · 1 × Storage Expansion
    - button "Locked" [disabled]
    - text: Tier 15 129880 pts · 1 × Golden Key
    - button "Locked" [disabled]
    - text: Tier 16 146130 pts · 16,000 §
    - button "Locked" [disabled]
    - text: Tier 17 162380 pts · 10 × metal, 10 × wood
    - button "Locked" [disabled]
    - text: Tier 18 178630 pts · 2 SimCash
    - button "Locked" [disabled]
    - text: Tier 19 194880 pts · 2 × Trade Voucher
    - button "Locked" [disabled]
    - text: Tier 20 211130 pts · 1 × Golden Key
    - button "Locked" [disabled]
    - text: Tier 21 227380 pts · 21,000 §
    - button "Locked" [disabled]
    - text: Tier 22 243630 pts · 10 × metal, 10 × wood
    - button "Locked" [disabled]
    - text: Tier 23 259880 pts · 2 SimCash
    - button "Locked" [disabled]
    - text: Tier 24 276130 pts · 1 × Storage Expansion
    - button "Locked" [disabled]
    - text: Tier 25 292380 pts · 1 × Golden Key
    - button "Locked" [disabled]
    - text: Tier 26 308630 pts · 26,000 §
    - button "Locked" [disabled]
    - text: Tier 27 324880 pts · 10 × metal, 10 × wood
    - button "Locked" [disabled]
    - text: Tier 28 353380 pts · 2 SimCash
    - button "Locked" [disabled]
    - text: Tier 29 381880 pts · 2 × Trade Voucher
    - button "Locked" [disabled]
    - text: Tier 30 410380 pts · 30,000 §
    - button "Locked" [disabled]
    - text: Tier 31 438880 pts · 31,000 §
    - button "Locked" [disabled]
    - text: Tier 32 467380 pts · 10 × metal, 10 × wood
    - button "Locked" [disabled]
    - text: Tier 33 495880 pts · 2 SimCash
    - button "Locked" [disabled]
    - text: Tier 34 524380 pts · 1 × Storage Expansion
    - button "Locked" [disabled]
    - text: Tier 35 552880 pts · 1 × Golden Key
    - button "Locked" [disabled]
    - text: Tier 36 585210 pts · 36,000 §
    - button "Locked" [disabled]
    - text: Tier 37 617540 pts · 10 × metal, 10 × wood
    - button "Locked" [disabled]
    - text: Tier 38 649870 pts · 2 SimCash
    - button "Locked" [disabled]
    - text: Tier 39 664870 pts · 2 × Trade Voucher
    - button "Locked" [disabled]
    - text: Tier 40 679870 pts · 1 × Golden Key
    - button "Locked" [disabled]
    - text: Tier 41 694870 pts · 41,000 §
    - button "Locked" [disabled]
    - text: Tier 42 709870 pts · 10 × metal, 10 × wood
    - button "Locked" [disabled]
    - text: Tier 43 724870 pts · 2 SimCash
    - button "Locked" [disabled]
    - text: Tier 44 739870 pts · 1 × Storage Expansion
    - button "Locked" [disabled]
    - text: Tier 45 754870 pts · 1 × Golden Key
    - button "Locked" [disabled]
    - text: Tier 46 769870 pts · 46,000 §
    - button "Locked" [disabled]
    - text: Tier 47 784870 pts · 10 × metal, 10 × wood
    - button "Locked" [disabled]
    - text: Tier 48 799870 pts · 2 SimCash
    - button "Locked" [disabled]
    - heading "Premium Plus track" [level=3]
    - text: Tier 1 5000 pts · 2,000 §
    - button "Locked" [disabled]
    - text: Tier 2 13920 pts · 20 × metal, 20 × wood
    - button "Locked" [disabled]
    - text: Tier 3 22840 pts · 4 SimCash
    - button "Locked" [disabled]
    - text: Tier 4 31760 pts · 1 × Storage Expansion
    - button "Locked" [disabled]
    - text: Tier 5 40680 pts · 1 × Platinum Key
    - button "Locked" [disabled]
    - text: Tier 6 49600 pts · 12,000 §
    - button "Locked" [disabled]
    - text: Tier 7 58520 pts · 20 × metal, 20 × wood
    - button "Locked" [disabled]
    - text: Tier 8 67440 pts · 4 SimCash
    - button "Locked" [disabled]
    - text: Tier 9 76360 pts · 4 × Trade Voucher
    - button "Locked" [disabled]
    - text: Tier 10 85280 pts · 1 × Platinum Key
    - button "Locked" [disabled]
    - text: Tier 11 94200 pts · 22,000 §
    - button "Locked" [disabled]
    - text: Tier 12 103120 pts · 20 × metal, 20 × wood
    - button "Locked" [disabled]
    - text: Tier 13 112040 pts · 4 SimCash
    - button "Locked" [disabled]
    - text: Tier 14 120960 pts · 1 × Storage Expansion
    - button "Locked" [disabled]
    - text: Tier 15 129880 pts · 1 × Platinum Key
    - button "Locked" [disabled]
    - text: Tier 16 146130 pts · 32,000 §
    - button "Locked" [disabled]
    - text: Tier 17 162380 pts · 20 × metal, 20 × wood
    - button "Locked" [disabled]
    - text: Tier 18 178630 pts · 4 SimCash
    - button "Locked" [disabled]
    - text: Tier 19 194880 pts · 4 × Trade Voucher
    - button "Locked" [disabled]
    - text: Tier 20 211130 pts · 1 × Platinum Key
    - button "Locked" [disabled]
    - text: Tier 21 227380 pts · 42,000 §
    - button "Locked" [disabled]
    - text: Tier 22 243630 pts · 20 × metal, 20 × wood
    - button "Locked" [disabled]
    - text: Tier 23 259880 pts · 4 SimCash
    - button "Locked" [disabled]
    - text: Tier 24 276130 pts · 1 × Storage Expansion
    - button "Locked" [disabled]
    - text: Tier 25 292380 pts · 1 × Platinum Key
    - button "Locked" [disabled]
    - text: Tier 26 308630 pts · 52,000 §
    - button "Locked" [disabled]
    - text: Tier 27 324880 pts · 20 × metal, 20 × wood
    - button "Locked" [disabled]
    - text: Tier 28 353380 pts · 4 SimCash
    - button "Locked" [disabled]
    - text: Tier 29 381880 pts · 4 × Trade Voucher
    - button "Locked" [disabled]
    - text: Tier 30 410380 pts · 60,000 §
    - button "Locked" [disabled]
    - text: Tier 31 438880 pts · 62,000 §
    - button "Locked" [disabled]
    - text: Tier 32 467380 pts · 20 × metal, 20 × wood
    - button "Locked" [disabled]
    - text: Tier 33 495880 pts · 4 SimCash
    - button "Locked" [disabled]
    - text: Tier 34 524380 pts · 1 × Storage Expansion
    - button "Locked" [disabled]
    - text: Tier 35 552880 pts · 1 × Platinum Key
    - button "Locked" [disabled]
    - text: Tier 36 585210 pts · 72,000 §
    - button "Locked" [disabled]
    - text: Tier 37 617540 pts · 20 × metal, 20 × wood
    - button "Locked" [disabled]
    - text: Tier 38 649870 pts · 4 SimCash
    - button "Locked" [disabled]
    - text: Tier 39 664870 pts · 4 × Trade Voucher
    - button "Locked" [disabled]
    - text: Tier 40 679870 pts · 1 × Platinum Key
    - button "Locked" [disabled]
    - text: Tier 41 694870 pts · 82,000 §
    - button "Locked" [disabled]
    - text: Tier 42 709870 pts · 20 × metal, 20 × wood
    - button "Locked" [disabled]
    - text: Tier 43 724870 pts · 4 SimCash
    - button "Locked" [disabled]
    - text: Tier 44 739870 pts · 1 × Storage Expansion
    - button "Locked" [disabled]
    - text: Tier 45 754870 pts · 1 × Platinum Key
    - button "Locked" [disabled]
    - text: Tier 46 769870 pts · 92,000 §
    - button "Locked" [disabled]
    - text: Tier 47 784870 pts · 20 × metal, 20 × wood
    - button "Locked" [disabled]
    - text: Tier 48 799870 pts · 4 SimCash
    - button "Locked" [disabled]
```

# Test source

```ts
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
  23  |     await expect(page.locator(`[data-region="${regionId}"]`)).toContainText("Founded")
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
> 113 |     await expect(page.getByRole("status").filter({ hasText: "Reward claimed." })).toBeVisible()
      |                                                                                   ^ Error: expect(locator).toBeVisible() failed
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
  124 |     await expect(page.getByTestId("store-item").first()).toBeVisible()
  125 | 
  126 |     const cash = async () => Number((await page.locator("p", { hasText: /SimCash\s*\d+\s*·\s*Storage/ }).locator("b").first().innerText()).trim())
  127 |     const start = await cash()
  128 |     expect(start).toBeGreaterThan(0)
  129 | 
  130 |     // Pick an item priced in SimCash that the starting balance covers.
  131 |     const buttons = page.getByTestId("store-item").getByRole("button")
  132 |     const texts = await buttons.allInnerTexts()
  133 |     const index = texts.findIndex((t) => {
  134 |       const m = /Buy · (\d+) SimCash/.exec(t)
  135 |       return !!m && Number(m[1]) > 0 && Number(m[1]) <= start
  136 |     })
  137 |     test.skip(index < 0, "No SimCash item is affordable at the starting balance.")
  138 |     const price = Number(/Buy · (\d+) SimCash/.exec(texts[index])![1])
  139 |     await buttons.nth(index).click()
  140 |     await expect(page.getByRole("status").filter({ hasText: /^Bought / })).toBeVisible()
  141 |     await expect.poll(cash).toBe(start - price)
  142 | 
  143 |     await page.reload()
  144 |     await openScreen(page, "Store")
  145 |     await expect.poll(cash).toBe(start - price)
  146 |   })
  147 | })
  148 | 
```