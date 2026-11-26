import { test as base, expect } from "@playwright/test"
import { createTwoAccounts, type Session } from "./helpers"

interface Fixtures {
  /** Two registered, signed-in accounts, each in its own browser context. */
  accounts: { a: Session; b: Session }
}

// Contexts inherit the project's viewport and touch settings (desktop 1440x900, mobile 390x844).
export const test = base.extend<Fixtures>({
  accounts: async ({ browser, baseURL, viewport, hasTouch, isMobile }, use) => {
    const pair = await createTwoAccounts(browser, baseURL, {
      viewport: viewport ?? undefined,
      hasTouch,
      isMobile,
    })
    await use(pair)
    await pair.a.context.close()
    await pair.b.context.close()
  },
})

export { expect }
