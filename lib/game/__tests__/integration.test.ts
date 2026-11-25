// Task 15.9: persistence + offline settle integration tests
// **Validates: Requirements 3.11, 14.8, 17.2, 17.6, 17.11**
import { describe, expect, it } from "vitest"
import {
  ACCOUNTS_KEY,
  MESSAGES,
  SAVE_VERSION,
  WRITE_RETRY_DELAY_MS,
  loadCityResult,
  readAccounts,
  saveCity,
  seedDemoFixtures,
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
  setCalls = 0
  getItem(key: string) {
    return this.data.get(key) ?? null
  }
  setItem(key: string, value: string) {
    this.setCalls++
    if (this.failWrites) throw new Error("QuotaExceededError")
    this.data.set(key, value)
  }
  removeItem(key: string) {
    this.data.delete(key)
  }
}

/** Scheduler stub that records callbacks so a test can fire them on demand. */
function manualScheduler() {
  const queue: { fn: () => void; ms: number }[] = []
  return { queue, schedule: (fn: () => void, ms: number) => void queue.push({ fn, ms }) }
}

describe("write retry then error (Req 17.2)", () => {
  it("keeps the caller's city, retries once within 5s, then reports the failure", () => {
    const storage = new MemoryStorage()
    readAccounts(storage) // seeds demo_account
    const city: SavedCity = { city: createInitialCity("c1", BASE_TIME), v: SAVE_VERSION }
    const frozen = JSON.stringify(city)
    storage.failWrites = true
    const sched = manualScheduler()
    const failures: string[] = []

    const res = saveCity("demo_account", city, storage, { schedule: sched.schedule, onFailure: (m) => failures.push(m) })

    expect(res.ok).toBe(false)
    expect(JSON.stringify(city)).toBe(frozen) // in-memory city untouched
    expect(sched.queue).toHaveLength(1)
    expect(sched.queue[0].ms).toBe(WRITE_RETRY_DELAY_MS)
    expect(sched.queue[0].ms).toBeLessThanOrEqual(5000)
    expect(failures).toEqual([]) // no message until the retry fails

    const before = storage.setCalls
    sched.queue[0].fn()
    expect(storage.setCalls).toBe(before + 1) // exactly one retry
    expect(failures).toEqual([MESSAGES.saveFailed])
  })

  it("shows no error when the retry succeeds", () => {
    const storage = new MemoryStorage()
    readAccounts(storage)
    const city: SavedCity = { city: createInitialCity("c2", BASE_TIME), v: SAVE_VERSION }
    storage.failWrites = true
    const sched = manualScheduler()
    const failures: string[] = []
    saveCity("demo_account", city, storage, { schedule: sched.schedule, onFailure: (m) => failures.push(m) })
    storage.failWrites = false
    sched.queue[0].fn()
    expect(failures).toEqual([])
    const stored = JSON.parse(storage.getItem(ACCOUNTS_KEY)!)
    expect(stored.demo_account.city.city.id).toBe("c2")
  })
})

describe("migration failure (Req 17.6)", () => {
  it("leaves the stored save byte-identical and loads nothing", () => {
    const storage = new MemoryStorage()
    // A v3 save passes the shape check but throws during migration (null building).
    const broken = {
      username: "alice",
      passwordHash: "x",
      createdAt: 1,
      city: { v: 3, city: { id: "a", buildings: [null], inventory: { goods: 0 }, lastSettledAt: BASE_TIME } },
    }
    storage.data.set(ACCOUNTS_KEY, JSON.stringify({ alice: broken }))
    const before = storage.getItem(ACCOUNTS_KEY)

    const result = loadCityResult("alice", storage, BASE_TIME)

    expect(result.status).toBe("migration_failed")
    expect(result.saved).toBeNull()
    expect(result.messages).toEqual([MESSAGES.migrationFailed])
    expect(storage.getItem(ACCOUNTS_KEY)).toBe(before)

    // A later autosave must not overwrite the refused save either.
    const attempt = saveCity("alice", { city: createInitialCity("new", BASE_TIME), v: SAVE_VERSION }, storage)
    expect(attempt.ok).toBe(false)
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
