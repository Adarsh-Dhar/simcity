/** Runs once at server start (Node runtime only): migrate or exit (Req 8.7, 8.8). */
export async function register(): Promise<void> {
  if (process.env.NEXT_RUNTIME !== "nodejs") return
  // Refuse to start in production when a required variable is missing (Req 28.7).
  const { assertProductionConfig } = await import("./lib/server/config")
  try {
    assertProductionConfig()
  } catch (err) {
    console.error(`[config] FATAL: ${err instanceof Error ? err.message : "invalid configuration"}. Exiting.`)
    throw err instanceof Error ? err : new Error("invalid configuration")
  }
  // Skip when no database is configured (e.g. the offline client build/dev flow).
  if (!process.env.DATABASE_URL) return
  const { migrateOrExit } = await import("./lib/server/migrate")
  await migrateOrExit(process.env.DATABASE_URL)
  const { applyDemoAccountPolicy } = await import("./lib/server/accounts")
  await applyDemoAccountPolicy() // dev: seed demo_account; production: remove it (Req 4.2, 4.3)
  // Expire due Trade_Contracts and return Escrow within 60 s of expiry (Req 16.8).
  const { expireDueContracts } = await import("./lib/server/contracts")
  const sweep = setInterval(() => {
    expireDueContracts().catch((err) => console.warn("contract expiry sweep failed", err instanceof Error ? err.message : err))
  }, 30_000)
  sweep.unref?.()
  // Fail due Regional_Projects within 1 s of their deadline (Req 22.6).
  const { settleDueProjects } = await import("./lib/server/projects")
  const projectSweep = setInterval(() => {
    settleDueProjects().catch((err) => console.warn("project sweep failed", err instanceof Error ? err.message : err))
  }, 500)
  projectSweep.unref?.()
  // Settle ended Regional_Events and grant rewards within 60 s of the end time (Req 23.3).
  const { settleDueEvents } = await import("./lib/server/regionEvents")
  const eventSweep = setInterval(() => {
    settleDueEvents().catch((err) => console.warn("event sweep failed", err instanceof Error ? err.message : err))
  }, 5_000)
  eventSweep.unref?.()
  // Run City_Wars matchmaking, settlement and reward grants on a schedule; each matchmaking window is 15 minutes or less (Req 6.4).
  const { sweepCityWars } = await import("./lib/server/cityWars")
  const warSweep = setInterval(() => {
    sweepCityWars().catch((err) => console.warn("city wars sweep failed", err instanceof Error ? err.message : err))
  }, 60_000)
  warSweep.unref?.()
}
