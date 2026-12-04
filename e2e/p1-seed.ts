import { grantDesignCurrency, seedCityState, setPassPoints } from "./db"

/**
 * Direct-state seeding for P1 workflows whose preconditions cannot be reached in a
 * few clicks (Capital level, Design_Currency, Pass points, Crate inputs). Backed by
 * the e2e server's /internal/e2e/* admin endpoints (in-memory Redis).
 */
export function seedAvailable(): boolean {
  return true
}

/** Sets the Capital City level (unlocks the first Themed_Region). */
export async function seedCapitalLevel(username: string, level: number): Promise<void> {
  await seedCityState(username, { level })
}

/** Merges item quantities into the Capital City inventory. */
export async function seedInventory(username: string, items: Record<string, number>): Promise<void> {
  await seedCityState(username, {}, items)
}

/** Gives the Account Design_Currency. */
export async function seedDesignCurrency(username: string, amount: number): Promise<void> {
  await grantDesignCurrency(username, amount)
}

/** Sets Pass points in the current season (the season row is created on demand). */
export async function seedPassPoints(username: string, points: number): Promise<void> {
  await setPassPoints(username, points)
}
