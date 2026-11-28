import { existsSync } from "node:fs"
import type { Page } from "@playwright/test"
import { test, expect } from "./fixtures"
import { openScreen, waitForGame } from "./layout-helpers"
import { withE2eDb, e2eDatabaseUrl } from "./db"
import { EPIC_PROJECTS } from "../lib/game/epicProjects.catalogue"
import { FIXTURE_LIGHTING, PERFORMANCE_BUDGET, REFERENCE_ANGLES, baselineName, buildCityFixture, type FixtureLighting, type ReferenceAngle } from "../lib/game/city-fixture"

// Full-city visual regression and performance gate (buildit-mechanics-parity-rebuild Req 25.1-25.7,
// 25.10, 25.11). The seeded City_Fixture is rendered at each Reference_Angle in day and night
// lighting (4 x 2 = 8 comparisons per project). Thresholds are recorded in docs/parity-sources.md
// and camera values in docs/camera-reference-sheet.md.
//
// Baselines live in e2e/visual-fullcity.spec.ts-snapshots/ and are NOT created by this spec: a
// missing baseline fails the test (Req 25.7). Baselines are produced only by a deliberate, reviewed
// capture on the reference machine, never by a normal run. Only screenshots of this game are stored.
const NEEDS_DB = "Needs a disposable database (E2E_DATABASE_URL or a running e2e server) to seed the City_Fixture."
const FROZEN_TIME = new Date("2025-01-15T12:00:00Z")

test.use({ colorScheme: "light", reducedMotion: "reduce" })

async function seedFixture(username: string, lighting: FixtureLighting): Promise<void> {
  const fixture = buildCityFixture()
  const timeOfDay = { mode: lighting === "day" ? "noon" : "midnight", paused: true, pausedAt: FROZEN_TIME.getTime() }
  await withE2eDb(async (q) => {
    await q(
      `UPDATE cities
          SET state = state || jsonb_build_object('level', 100, 'population', 10000000) || $2::jsonb,
              version = version + 1
        WHERE account_id = (SELECT id FROM accounts WHERE username_lower = lower($1))`,
      [username, JSON.stringify({ buildings: fixture.buildings, rail: fixture.rail, timeOfDay })],
    )
  })
}

/** Opens the fixture city, waits for the scene's test hook, and returns the scene canvas. */
async function openFixtureScene(page: Page) {
  await page.addInitScript(() => {
    ;(window as unknown as { __SIMCITY_E2E__: boolean }).__SIMCITY_E2E__ = true
  })
  await waitForGame(page)
  await openScreen(page, "My City")
  const canvas = page.locator("canvas").first()
  await expect(canvas).toBeVisible()
  await page.waitForFunction(() => !!(window as unknown as { __simcityE2E?: unknown }).__simcityE2E)
  return canvas
}

async function setCamera(page: Page, angle: ReferenceAngle): Promise<void> {
  await page.evaluate(
    (a) => (window as unknown as { __simcityE2E: { setCamera: (p: number[], t: number[], f: number) => void } }).__simcityE2E.setCamera([...a.position], [...a.target], a.fov),
    { position: angle.position, target: angle.target, fov: angle.fov },
  )
}

test.describe("Full-city visual baselines", () => {
  test.beforeEach(() => {
    test.skip(!e2eDatabaseUrl(), NEEDS_DB)
  })

  for (const angle of REFERENCE_ANGLES) {
    for (const lighting of FIXTURE_LIGHTING) {
      test(`city fixture: ${angle.name} (${lighting})`, async ({ accounts }, testInfo) => {
        const name = baselineName(angle, lighting)
        // Req 25.7: fail on a missing baseline and never create or overwrite one from here.
        const baselinePath = testInfo.snapshotPath(`${name}.png`)
        if (!existsSync(baselinePath) && testInfo.config.updateSnapshots !== "all" && testInfo.config.updateSnapshots !== "changed") {
          throw new Error(`Missing Visual_Baseline "${name}" (angle ${angle.name}, ${lighting} lighting): expected ${baselinePath}. Not created automatically.`)
        }
        const { page, account } = accounts.a
        await page.clock.install({ time: FROZEN_TIME })
        await seedFixture(account.username, lighting)
        const canvas = await openFixtureScene(page)
        await setCamera(page, angle)
        await page.clock.runFor(2000)
        try {
          // Req 25.4/25.5: the threshold is the angle's recorded maximum percentage of differing pixels.
          await expect(canvas).toHaveScreenshot(`${name}.png`, { animations: "disabled", maxDiffPixelRatio: angle.thresholdPercent / 100 })
        } catch (e) {
          const detail = e instanceof Error ? e.message.split("\n")[0] : String(e)
          throw new Error(`Visual diff for angle "${angle.name}", ${lighting} lighting, threshold ${angle.thresholdPercent}%: ${detail}`)
        }
      })
    }
  }
})

test.describe("Full-city performance", () => {
  test.beforeEach(() => {
    test.skip(!e2eDatabaseUrl(), NEEDS_DB)
  })

  test("average frame time stays within budget over 300 frames after a 60-frame warm-up", async ({ accounts }) => {
    const { page, account } = accounts.a
    await seedFixture(account.username, "day")
    await openFixtureScene(page)
    // A frame-time budget is meaningless on software WebGL (SwiftShader); the gate needs a GPU renderer.
    const renderer = await page.evaluate(() => {
      const gl = document.createElement("canvas").getContext("webgl2")
      const ext = gl?.getExtension("WEBGL_debug_renderer_info")
      return gl && ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : "unknown"
    })
    test.skip(/swiftshader|llvmpipe|software/i.test(renderer), `Software WebGL renderer (${renderer}); run the performance gate on a GPU machine.`)
    await setCamera(page, REFERENCE_ANGLES.find((a) => a.name === "isometric") ?? REFERENCE_ANGLES[0])
    const { warmupFrames, measuredFrames, maxAverageMs } = PERFORMANCE_BUDGET
    // Counts frames rendered by the R3F scene (not display refreshes): wait out the warm-up, then time the next 300.
    const averageMs = await page.evaluate(
      ({ warmupFrames, measuredFrames }) =>
        new Promise<number>((resolve) => {
          const hook = (window as unknown as { __simcityE2E: { frames: () => number } }).__simcityE2E
          const start = hook.frames()
          let t0 = 0
          let f0 = 0
          const tick = () => {
            const done = hook.frames() - start
            if (t0 === 0 && done >= warmupFrames) {
              t0 = performance.now()
              f0 = hook.frames()
            } else if (t0 !== 0 && hook.frames() - f0 >= measuredFrames) {
              resolve((performance.now() - t0) / (hook.frames() - f0))
              return
            }
            requestAnimationFrame(tick)
          }
          requestAnimationFrame(tick)
        }),
      { warmupFrames, measuredFrames },
    )
    expect(averageMs, `average frame time ${averageMs.toFixed(2)} ms over ${measuredFrames} frames (budget ${maxAverageMs} ms)`).toBeLessThanOrEqual(maxAverageMs)
  })
})

// New-screen baselines (buildit-parity-audit-remediation Req 18.1-18.4): the Airport, each Epic_Project
// and the Maxis Manor panel. Same rule as the city scenes: a missing baseline fails the test, and
// baselines are only produced by a deliberate capture (`--update-snapshots --grep "new screen"`).
// The threshold is recorded in docs/parity-sources.md (Source_Ledger, "Visual_Baseline thresholds").
export const PANEL_THRESHOLD_PERCENT = 2
async function openPanelScene(page: Page, screenLabel: string, scene: (page: Page) => ReturnType<Page["locator"]>) {
  await waitForGame(page)
  await openScreen(page, screenLabel)
  const target = scene(page)
  await expect(target).toBeVisible()
  await expect(page.getByText("Loading…")).toHaveCount(0)
  return target
}
async function expectPanelBaseline(target: ReturnType<Page["locator"]>, name: string, testInfo: { snapshotPath: (n: string) => string; config: { updateSnapshots: string } }): Promise<void> {
  const baselinePath = testInfo.snapshotPath(`${name}.png`)
  if (!existsSync(baselinePath) && testInfo.config.updateSnapshots !== "all" && testInfo.config.updateSnapshots !== "changed") {
    throw new Error(`Missing Visual_Baseline "${name}": expected ${baselinePath}. Not created automatically.`)
  }
  try {
    await expect(target).toHaveScreenshot(`${name}.png`, { animations: "disabled", maxDiffPixelRatio: PANEL_THRESHOLD_PERCENT / 100 })
  } catch (e) {
    const detail = e instanceof Error ? e.message.split("\n")[0] : String(e)
    throw new Error(`Visual diff for scene "${name}", threshold ${PANEL_THRESHOLD_PERCENT}%: ${detail}`)
  }
}
test.describe("Full-city new screen baselines", () => {
  test.beforeEach(() => {
    test.skip(!e2eDatabaseUrl(), NEEDS_DB)
  })
  test("new screen: airport", async ({ accounts }, testInfo) => {
    const { page, account } = accounts.a
    await page.clock.install({ time: FROZEN_TIME })
    await seedFixture(account.username, "day")
    const target = await openPanelScene(page, "Airport", (p) => p.getByTestId("airport-build"))
    await expectPanelBaseline(target, "fullcity-airport", testInfo)
  })
  for (const project of EPIC_PROJECTS) {
    test(`new screen: epic project ${project.id}`, async ({ accounts }, testInfo) => {
      const { page, account } = accounts.a
      await page.clock.install({ time: FROZEN_TIME })
      await seedFixture(account.username, "day")
      const target = await openPanelScene(page, "Epic Projects", (p) => p.getByTestId(`epic-${project.id}`))
      await expectPanelBaseline(target, `fullcity-epic-${project.id}`, testInfo)
    })
  }
  test("new screen: manor panel", async ({ accounts }, testInfo) => {
    const { page, account } = accounts.a
    await page.clock.install({ time: FROZEN_TIME })
    await seedFixture(account.username, "day")
    const target = await openPanelScene(page, "Manor", (p) => p.getByTestId("manor-state").locator("xpath=.."))
    await expectPanelBaseline(target, "fullcity-manor", testInfo)
  })
})
