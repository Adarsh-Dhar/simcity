import type { Page } from "@playwright/test"
import { test, expect } from "./fixtures"
import { api } from "./helpers"
import { openScreen, waitForGame } from "./layout-helpers"
import { withE2eDb, e2eDatabaseUrl } from "./db"
import { ALL_REGION_DEFS } from "../lib/game/config"
import { OFFICIAL_REGIONS, RETIRED_REGION_MAP } from "../lib/game/regions.catalogue"

// Visual regression baselines (gap-closure Req 16.2-16.5): one fixed scene per Themed_Region and
// one night scene of the Capital City. Baselines live in e2e/visual.spec.ts-snapshots/ per project
// (desktop, mobile) and are generated with `playwright test visual --update-snapshots`.
// Only screenshots of this game are stored; no EA imagery.
//
// Determinism: reduced motion, animations disabled, a frozen browser clock, a fixed viewport from
// the project, and a state seeded straight into the disposable database (fixed level/population and,
// for the night scene, a paused midnight Time_Of_Day). Only the scene canvas element is captured,
// so HUD text that changes (timers, balances) is not part of the image.
const NEEDS_DB = "Needs a disposable database (E2E_DATABASE_URL or a running e2e server) to seed fixed city state."
const FROZEN_TIME = new Date("2025-01-15T12:00:00Z")

test.use({ colorScheme: "light", reducedMotion: "reduce" })

async function seedFixedCapital(username: string, extra: Record<string, unknown> = {}): Promise<void> {
  await withE2eDb(async (q) => {
    await q(
      `UPDATE cities
          SET state = state || jsonb_build_object('level', 100, 'population', 10000000) || $2::jsonb,
              version = version + 1
        WHERE account_id = (SELECT id FROM accounts WHERE username_lower = lower($1))`,
      [username, JSON.stringify(extra)],
    )
  })
}

/**
 * The Satellite preview derives its (cycle) lighting from the city's lastSettledAt, and GET
 * /api/city/satellite settles to Server_Time, so the value changes per run. Pin it in the response.
 */
async function pinSettleClock(page: Page): Promise<void> {
  await page.route("**/api/city/satellite", async (route) => {
    if (route.request().method() !== "GET") return route.continue()
    const res = await route.fetch()
    const body = await res.json()
    for (const sat of body.satellites ?? []) sat.city.lastSettledAt = FROZEN_TIME.getTime()
    await route.fulfill({ response: res, json: body })
  })
}

const SHOT = { animations: "disabled", maxDiffPixelRatio: 0.02 } as const

test.describe("Visual baselines", () => {
  test.beforeEach(() => {
    test.skip(!e2eDatabaseUrl(), NEEDS_DB)
  })

  for (const region of ALL_REGION_DEFS.filter((d) => OFFICIAL_REGIONS.some((o) => o.id === d.id))) {
    // Baseline files keep the previous region id, so the captured images stay valid.
    const baseline = Object.entries(RETIRED_REGION_MAP).find(([, v]) => v === region.id)?.[0] ?? region.id
    test(`region scene: ${baseline}`, async ({ accounts }) => {
      const { page, account } = accounts.a
      await page.clock.install({ time: FROZEN_TIME })
      await seedFixedCapital(account.username)
      const res = await api(accounts.a, "POST", "/api/city/satellite", { themeId: region.id })
      expect(res.status).toBe(200)
      await pinSettleClock(page)
      await waitForGame(page)
      await openScreen(page, "Satellite")
      await page.getByRole("button", { name: region.name, exact: true }).click()
      const preview = page.getByLabel("City preview")
      await expect(preview.locator("canvas")).toBeVisible()
      await page.clock.runFor(2000)
      await expect(preview).toHaveScreenshot(`region-${baseline}.png`, SHOT)
    })
  }

  test("night scene: capital city at midnight", async ({ accounts }) => {
    const { page, account } = accounts.a
    await page.clock.install({ time: FROZEN_TIME })
    await seedFixedCapital(account.username, {
      timeOfDay: { mode: "midnight", paused: true, pausedAt: FROZEN_TIME.getTime() },
    })
    await waitForGame(page)
    await openScreen(page, "My City")
    const canvas = page.locator("canvas").first()
    await expect(canvas).toBeVisible()
    await page.clock.runFor(2000)
    await expect(canvas).toHaveScreenshot("night-capital.png", SHOT)
  })
})
