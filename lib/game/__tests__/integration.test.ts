// Task 15.9: persistence + offline settle integration tests
// **Validates: Requirements 3.11, 14.8, 17.6, 17.11; mayors-network-online 12.8, 12.9**
import { describe, expect, it } from "vitest"
import {
  ACCOUNTS_KEY,
  LOCAL_SAVE_BACKUP_KEY,
  SAVE_VERSION,
  archiveLocalSave,
  findLocalSaves,
  migrateCity,
  purgeExpiredBackups,
  seedDemoFixtures,
  type LocalSaveEntry,
  type SavedCity,
  type StorageLike,
} from "../../accounts"
import { HOUR_MS, OFFLINE_LIMIT_SECONDS } from "../config"
import { createInitialCity, settle } from "../engine"
import { BASE_TIME } from "../test-utils"
import type { Building, CityState } from "../types"

class MemoryStorage implements StorageLike {
  data = new Map<string, string>()
  failWrites = false
  getItem(key: string) {
    return this.data.get(key) ?? null
  }
  setItem(key: string, value: string) {
    if (this.failWrites) throw new Error("QuotaExceededError")
    this.data.set(key, value)
  }
  removeItem(key: string) {
    this.data.delete(key)
  }
}

describe("Local_Save backup (mayors-network-online Req 12.8, 12.9)", () => {
  const entryFor = (username: string): LocalSaveEntry => ({
    username,
    save: { city: createInitialCity("c1", BASE_TIME), v: SAVE_VERSION },
    version: SAVE_VERSION,
  })
  const seed = (storage: MemoryStorage, username: string) =>
    storage.data.set(ACCOUNTS_KEY, JSON.stringify({ [username]: { username, city: entryFor(username).save } }))

  it("offers a save, archives it after success, and stops offering it", () => {
    const storage = new MemoryStorage()
    seed(storage, "alice")
    const [entry] = findLocalSaves(storage)
    expect(entry.username).toBe("alice")
    expect(archiveLocalSave(entry, storage, BASE_TIME)).toEqual({ ok: true })
    expect(findLocalSaves(storage)).toEqual([])
    const backups = JSON.parse(storage.getItem(LOCAL_SAVE_BACKUP_KEY)!)
    expect(backups.alice.savedAt).toBe(BASE_TIME)
  })

  it("keeps the backup for 30 days, then purges it", () => {
    const storage = new MemoryStorage()
    seed(storage, "alice")
    archiveLocalSave(findLocalSaves(storage)[0], storage, BASE_TIME)
    purgeExpiredBackups(storage, BASE_TIME + 30 * 24 * HOUR_MS)
    expect(storage.getItem(LOCAL_SAVE_BACKUP_KEY)).not.toBeNull()
    purgeExpiredBackups(storage, BASE_TIME + 30 * 24 * HOUR_MS + 1)
    expect(storage.getItem(LOCAL_SAVE_BACKUP_KEY)).toBeNull()
  })

  it("leaves the Local_Save intact when the backup cannot be written", () => {
    const storage = new MemoryStorage()
    seed(storage, "alice")
    const before = storage.getItem(ACCOUNTS_KEY)
    const [entry] = findLocalSaves(storage)
    storage.failWrites = true
    expect(archiveLocalSave(entry, storage, BASE_TIME).ok).toBe(false)
    expect(storage.getItem(ACCOUNTS_KEY)).toBe(before)
    expect(findLocalSaves(storage)).toHaveLength(1)
  })

  it("never modifies storage while reading, even for a save that fails migration", () => {
    const storage = new MemoryStorage()
    const broken = { username: "bob", city: { v: 3, city: { id: "a", buildings: [null], inventory: { goods: 0 }, lastSettledAt: BASE_TIME } } }
    storage.data.set(ACCOUNTS_KEY, JSON.stringify({ bob: broken }))
    const before = storage.getItem(ACCOUNTS_KEY)
    expect(findLocalSaves(storage)).toHaveLength(1)
    expect(() => migrateCity(broken.city as unknown as SavedCity)).toThrow()
    expect(storage.getItem(ACCOUNTS_KEY)).toBe(before)
  })
})

/** City with a connected, finished Metal Factory running one long job. */
function cityWithFactoryJob(jobHours: number): { city: CityState; jobId: string } {
  const seeded = seedDemoFixtures(createInitialCity("offline", BASE_TIME), BASE_TIME)
  const jobId = "demo-job-factory"
  // Streets linking the demo factory to the road network so it is operational.
  const link = [22, 24, 26].map(
    (y): Building => ({ id: `link-${y}`, type: "street", x: 16, y, rotation: 0, level: 1, status: "active", endsAt: null, buffer: 0, connected: false, jobs: [] }),
  )
  const city: CityState = {
    ...seeded,
    buildings: [...seeded.buildings, ...link].map(
      (b): Building =>
        b.id === "demo-factory"
          ? { ...b, jobs: b.jobs.map((j) => ({ ...j, startedAt: BASE_TIME, endsAt: BASE_TIME + jobHours * HOUR_MS, workDone: 0 })) }
          : b,
    ),
  }
  return { city, jobId }
}

const jobOf = (city: CityState, id: string) => city.buildings.flatMap((b) => b.jobs).find((j) => j.id === id)

describe("offline factory settle (Req 3.11, 17.11)", () => {
  it("counts at most the offline limit of production time", () => {
    const { city, jobId } = cityWithFactoryJob(OFFLINE_LIMIT_SECONDS / 3600 * 3) // 72h job
    const now = BASE_TIME + 200 * HOUR_MS // far beyond the cap
    const { state } = settle(city, now)
    const job = jobOf(state, jobId)!
    expect(job.status).toBe("running") // a capped gap cannot finish a job longer than the cap
    expect(job.workDone).toBe(OFFLINE_LIMIT_SECONDS * 1000)
  })

  it("finishes a job shorter than the cap", () => {
    const { city, jobId } = cityWithFactoryJob(1)
    const { state } = settle(city, BASE_TIME + 10 * HOUR_MS)
    expect(jobOf(state, jobId)!.status).not.toBe("running")
  })

  it("settles exactly once: a second load at the same timestamp changes nothing", () => {
    const { city } = cityWithFactoryJob(2)
    const now = BASE_TIME + 5 * HOUR_MS
    const first = settle(city, now).state
    const second = settle(first, now).state
    expect(second).toEqual(first)
  })
})

describe("daily objectives on a new day (Req 14.8)", () => {
  it("regenerates objectives and resets rerolls when the UTC day changes, not within a day", () => {
    const day1 = Date.UTC(2024, 0, 1, 10)
    const start = createInitialCity("obj", day1)
    const a = settle(start, day1 + HOUR_MS).state
    expect(a.objectivesDate).toBe("2024-01-01")
    expect(a.objectives.length).toBeGreaterThan(0)

    const sameDay = settle({ ...a, rerollsUsed: 2 }, day1 + 2 * HOUR_MS).state
    expect(sameDay.objectivesDate).toBe("2024-01-01")
    expect(sameDay.objectives).toEqual(a.objectives)
    expect(sameDay.rerollsUsed).toBe(2)

    const nextDay = settle({ ...a, rerollsUsed: 2 }, Date.UTC(2024, 0, 2, 1)).state
    expect(nextDay.objectivesDate).toBe("2024-01-02")
    expect(nextDay.rerollsUsed).toBe(0)
    expect(nextDay.objectives.length).toBeGreaterThan(0)
    expect(nextDay.objectives.every((o) => !o.claimed)).toBe(true)
  })
})
