import { test, expect } from "./fixtures"
import { createSignedInDevice } from "./helpers"
import { VIEWPORT_WIDTHS, expectNoOverflow, fitsViewportWidth, navButton, openScreen, touchGesture, waitForGame } from "./layout-helpers"

const SCREENS = ["Overview", "My City", "Build", "Production", "Marketplace", "Region", "Clubs", "Profile"] as const

// Feature: buildit-parity-completion, Property 71: No horizontal overflow across the supported viewport range
// **Validates: Requirements 21.8, 26.5, 27.1, 27.2, 27.3**
test.describe("Property 71: no horizontal overflow", () => {
  test("every main screen fits at 320, 390, 768, 1024 and 1440 px", async ({ accounts }, testInfo) => {
    test.skip(testInfo.project.name !== "desktop", "The width sweep resizes one context; run it once.")
    const { page } = accounts.a
    await waitForGame(page)
    for (const width of VIEWPORT_WIDTHS) {
      await page.setViewportSize({ width, height: 844 })
      for (const screen of SCREENS) {
        await openScreen(page, screen)
        expect(await expectNoOverflow(page), `${screen} overflows at ${width}px`).toBe(true)
      }
    }
  })
})

// **Validates: Requirements 21.8, 27.1, 27.2, 27.4**
test.describe("panel usability on the active layout", () => {
  test("Marketplace and Contracts panels fit and respond", async ({ accounts }) => {
    const { page } = accounts.a
    await waitForGame(page)
    await openScreen(page, "Marketplace")
    const market = page.getByTestId("marketplace-panel")
    await expect(market).toBeVisible()
    expect(await fitsViewportWidth(page, market)).toBe(true)
    const contracts = page.getByTestId("contracts-panel")
    await expect(contracts).toBeVisible()
    expect(await fitsViewportWidth(page, contracts)).toBe(true)
    const tabs = contracts.getByRole("tab")
    expect(await tabs.count()).toBeGreaterThan(1)
    await tabs.nth(1).click()
    await expect(tabs.nth(1)).toHaveAttribute("aria-selected", "true")
    expect(await expectNoOverflow(page)).toBe(true)
  })

  test("Friends and City Wars panels fit and the search box accepts input", async ({ accounts }) => {
    const { page } = accounts.a
    await waitForGame(page)
    await openScreen(page, "Clubs")
    const search = page.getByPlaceholder(/Search by username/)
    await expect(search).toBeVisible()
    expect(await fitsViewportWidth(page, search)).toBe(true)
    await search.fill("e2e")
    await expect(search).toHaveValue("e2e")
    await expect(page.getByText("Friends", { exact: true }).first()).toBeVisible()
    await expect(page.getByText(/City Wars/i).first()).toBeVisible()
    expect(await expectNoOverflow(page)).toBe(true)
  })

  test("Visit_Mode shows the banner, disables build navigation and fits the layout", async ({ accounts }) => {
    const { a, b } = accounts
    await waitForGame(a.page)
    await openScreen(a.page, "Region")
    const row = a.page.locator(".mn-row, .mn-panel-row", { hasText: b.account.username }).filter({ has: a.page.getByRole("button", { name: "Visit" }) })
    // The Visit list loads after the screen opens; give it time before deciding B is not listed.
    await row.first().waitFor({ state: "visible", timeout: 10_000 }).catch(() => undefined)
    test.skip((await row.count()) === 0, "The other account is not listed for visiting in this region.")
    await row.first().getByRole("button", { name: "Visit" }).click()
    await expect(a.page.getByTestId("visit-banner")).toBeVisible()
    await expect(navButton(a.page, "Marketplace")).toBeDisabled()
    expect(await fitsViewportWidth(a.page, a.page.getByTestId("visit-banner"))).toBe(true)
    expect(await expectNoOverflow(a.page)).toBe(true)
    await a.page.getByTestId("visit-return").click()
    await expect(a.page.getByTestId("visit-banner")).toHaveCount(0)
  })
})

// **Validates: Requirements 21.8, 26.5, 27.1, 27.2**
test.describe("touch input on the city map", () => {
  test("tap, drag and pinch keep the page stable and unzoomed", async ({ accounts }, testInfo) => {
    test.skip(testInfo.project.name !== "mobile", "Touch gestures apply to the mobile project.")
    const { page } = accounts.a
    const errors: string[] = []
    page.on("pageerror", (e) => errors.push(e.message))
    await waitForGame(page)
    await openScreen(page, "My City")
    const canvas = page.locator("canvas").first()
    await expect(canvas).toBeVisible()
    const box = (await canvas.boundingBox())!
    const cx = box.x + box.width / 2
    const cy = box.y + box.height / 2

    await canvas.tap({ position: { x: box.width / 2, y: box.height / 2 } })

    const drag = Array.from({ length: 6 }, (_, i) => [{ x: cx - 40 + i * 16, y: cy }])
    await touchGesture(page, drag)

    const pinch = Array.from({ length: 6 }, (_, i) => [
      { x: cx - 20 - i * 12, y: cy },
      { x: cx + 20 + i * 12, y: cy },
    ])
    await touchGesture(page, pinch)

    await expect(canvas).toBeVisible()
    const scale = await page.evaluate(() => window.visualViewport?.scale ?? 1)
    expect(scale).toBe(1)
    expect(await expectNoOverflow(page)).toBe(true)
    expect(errors).toEqual([])
  })
})

// **Validates: Requirements 27.1, 27.2, 27.5**
test.describe("cross-device consistency", () => {
  test("an action on device A is visible on device B after refresh", async ({ accounts, browser, baseURL, viewport, hasTouch, isMobile }) => {
    const a = accounts.a
    await waitForGame(a.page)
    const deviceB = await createSignedInDevice(browser, baseURL, a.account, { viewport: viewport ?? undefined, hasTouch, isMobile })
    try {
      await waitForGame(deviceB.page)
      const origin = new URL(baseURL!).origin

      const before = await a.context.request.get("/api/city")
      expect(before.ok()).toBe(true)
      const { city, cityVersion } = await before.json()
      const rerolls: number = city.rerollsUsed

      const act = await a.context.request.post("/api/city/action", {
        headers: { origin },
        data: { kind: "rerollObjectives", payload: {}, cityVersion, idempotencyKey: `e2e-${Date.now()}-${Math.random().toString(36).slice(2)}` },
      })
      expect(act.ok(), await act.text()).toBe(true)

      await deviceB.page.reload()
      await deviceB.page.locator(".mn-nav-btn").first().waitFor({ state: "visible" })
      await openScreen(deviceB.page, "Overview")
      const left = await deviceB.page.getByText(/free reroll/).first().textContent()
      const afterRes = await deviceB.context.request.get("/api/city")
      expect((await afterRes.json()).city.rerollsUsed).toBe(rerolls + 1)
      expect(left).toBeTruthy()
    } finally {
      await deviceB.context.close()
    }
  })
})
