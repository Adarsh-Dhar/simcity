import { test, expect } from "./fixtures"
import { hasHorizontalOverflow } from "./helpers"

test("two accounts load the app in separate contexts", async ({ accounts }) => {
  const { a, b } = accounts
  expect(a.account.username).not.toBe(b.account.username)
  for (const s of [a, b]) {
    await s.page.goto("/")
    await expect(s.page.locator("body")).toBeVisible()
    expect(await hasHorizontalOverflow(s.page)).toBe(false)
  }
})
