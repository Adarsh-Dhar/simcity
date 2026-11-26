import type { Locator, Page } from "@playwright/test"
import { hasHorizontalOverflow } from "./helpers"

/** Widths required by Property 71 (Req 21.8, 26.5, 27.3). */
export const VIEWPORT_WIDTHS = [320, 390, 768, 1024, 1440] as const

export type NavLabel = "Overview" | "My City" | "Marketplace" | "Region" | "Clubs" | "Profile" | "Build" | "Production"

/** Waits for the signed-in game shell (the navigation exists on both layouts). */
export async function waitForGame(page: Page): Promise<void> {
  await page.goto("/")
  await page.locator(".mn-nav-btn").first().waitFor({ state: "visible" })
}

export function navButton(page: Page, label: string): Locator {
  const escaped = label.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
  return page.locator(".mn-nav-btn", { hasText: new RegExp(`^\\s*${escaped}\\s*$`) })
}

/** Opens a screen through the nav (header on desktop, bottom bar on mobile; the buttons are shared). */
export async function openScreen(page: Page, label: string): Promise<void> {
  const btn = navButton(page, label)
  await btn.scrollIntoViewIfNeeded()
  await btn.click()
}

/** Overflow check that tolerates a frame of layout settling. */
export async function expectNoOverflow(page: Page): Promise<boolean> {
  await page.waitForTimeout(150)
  return !(await hasHorizontalOverflow(page))
}

/** True when the element's box lies inside the viewport horizontally (1px tolerance). */
export async function fitsViewportWidth(page: Page, el: Locator): Promise<boolean> {
  const box = await el.boundingBox()
  const vw = await page.evaluate(() => document.documentElement.clientWidth)
  return !!box && box.x >= -1 && box.x + box.width <= vw + 1
}

/** Dispatches a touch sequence through CDP (Chromium) so multi-touch gestures can be exercised. */
export async function touchGesture(
  page: Page,
  steps: { x: number; y: number }[][],
): Promise<void> {
  const cdp = await page.context().newCDPSession(page)
  const send = (type: "touchStart" | "touchMove" | "touchEnd", points: { x: number; y: number }[]) =>
    cdp.send("Input.dispatchTouchEvent", { type, touchPoints: points.map((p, id) => ({ x: p.x, y: p.y, id })) })
  await send("touchStart", steps[0])
  for (const pts of steps.slice(1)) await send("touchMove", pts)
  await send("touchEnd", [])
  await cdp.detach()
}
