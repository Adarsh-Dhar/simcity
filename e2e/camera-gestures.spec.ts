import { test, expect } from "./fixtures"
import { openScreen, touchGesture, waitForGame } from "./layout-helpers"

// Req 24.8: touch gestures at 390x844. The scene exposes no camera state in the DOM, so camera values
// are asserted through `window.__simcityCamera` when the app provides it; without it the spec still
// drives each gesture and checks the canvas survives with no page errors.
test.use({ viewport: { width: 390, height: 844 }, hasTouch: true })

type CamProbe = { zoom: number; tiltDeg: number; rotationDeg: number; center: { x: number; y: number } }
const probe = (page: import("@playwright/test").Page) =>
  page.evaluate(() => (window as unknown as { __simcityCamera?: () => CamProbe }).__simcityCamera?.() ?? null)

test("pan, pinch beyond limits, pan beyond bounds and double-tap keep the camera valid", async ({ accounts }) => {
  const { page } = accounts.a
  const errors: string[] = []
  page.on("pageerror", (e) => errors.push(e.message))
  await waitForGame(page)
  await openScreen(page, "My City")

  const canvas = page.locator("canvas").first()
  await canvas.waitFor({ state: "visible" })
  test.skip((await canvas.count()) === 0, "city canvas not rendered on this screen")
  const box = (await canvas.boundingBox())!
  test.skip(!box, "city canvas has no layout box on this screen")
  const cx = box.x + box.width / 2
  const cy = box.y + box.height / 2
  const line = (from: [number, number], to: [number, number], n = 6) =>
    Array.from({ length: n + 1 }, (_, i) => [{ x: from[0] + ((to[0] - from[0]) * i) / n, y: from[1] + ((to[1] - from[1]) * i) / n }])
  const pinch = (d0: number, d1: number, n = 8) =>
    Array.from({ length: n + 1 }, (_, i) => {
      const d = d0 + ((d1 - d0) * i) / n
      return [{ x: cx - d / 2, y: cy }, { x: cx + d / 2, y: cy }]
    })

  const before = await probe(page)
  await touchGesture(page, line([cx, cy], [cx + 60, cy + 40]))
  // Pinch out far past the maximum zoom, then in far past the minimum.
  await touchGesture(page, pinch(40, 360, 12))
  const zoomedIn = await probe(page)
  await touchGesture(page, pinch(360, 20, 12))
  const zoomedOut = await probe(page)
  // Drag far beyond the city edge several times.
  for (let i = 0; i < 4; i++) await touchGesture(page, line([box.x + 20, cy], [box.x + box.width - 20, cy], 10))
  const panned = await probe(page)
  // Double-tap on the centre.
  await touchGesture(page, [[{ x: cx, y: cy }]])
  await touchGesture(page, [[{ x: cx, y: cy }]])
  await page.waitForTimeout(600)
  const after = await probe(page)

  await expect(canvas).toBeVisible()
  expect(errors).toEqual([])
  if (before && zoomedIn && zoomedOut && panned && after) {
    expect(zoomedIn.zoom).toBeLessThanOrEqual(2)
    expect(zoomedOut.zoom).toBeGreaterThanOrEqual(0.5)
    for (const c of [zoomedIn, zoomedOut, panned, after]) {
      expect(c.tiltDeg).toBeGreaterThanOrEqual(30)
      expect(c.tiltDeg).toBeLessThanOrEqual(60)
      expect(c.rotationDeg % 90).toBe(0)
    }
  }
})
