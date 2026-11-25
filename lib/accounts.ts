import { createInitialCity, residentialTierForType } from "./game/engine"
import {
  BUILDING_BY_ID,
  BUILD_MARGIN,
  CURRENCY,
  GRID,
  HOUR_MS,
  PLOTS,
  RESIDENTIAL_TIERS,
  RESOURCES,
  SPECIAL_ITEM_IDS,
} from "./game/config"
import { referencePrice, TRADE_DEPOT_ID } from "./game/trade"
import type { Building, BuildingPlan, CityState } from "./game/types"
// Client-side account store. Accounts and city saves live in localStorage —
// this is a local demo, not a secure backend. Passwords are stored as a
// salted FNV-1a hash so they aren't plaintext, but treat this as cosmetic.
// The spec calls for server-side authoritative state; this stands in for it.
export const ACCOUNTS_KEY = "mayors-network:accounts:v2"
const SESSION_KEY = "mayors-network:session:v1"
const COIN_GRANT_KEY = "mayors-network:coin-grant:v2"
const COIN_GRANT_AMOUNT = 10_000_000
const RESOURCE_GRANT_AMOUNT = 10_000
const DEMO_USERNAME = "demo_account"
// Save format version. v1 grids were 16x16, v2 was 160x160 tiles, v3 was the
// first 32x32 cell grid, v4 the 48x48 cell grid; v5 adds the SimCity BuildIt
// parity state (plots, building plans, trade, achievements, events).
export const SAVE_VERSION = 5
const GRID_V1 = 16
const GRID_V2 = 160
const GRID_V3 = 32
/** Retry a failed write once, well inside the 5 second limit (Req 17.2). */
export const WRITE_RETRY_DELAY_MS = 1000
/** Debounce window for change-driven saves; must stay under 2 seconds (Req 17.1). */
export const SAVE_DEBOUNCE_MS = 1000

export const MESSAGES = {
  coinsReset: "Your saved balance was invalid and has been reset to the starting amount.",
  corrupt: "Your save was corrupt. A backup was kept and a new city was started.",
  newerVersion: "This save comes from a newer version of the game and was not loaded.",
  migrationFailed: "Migrating your save failed. Your original save was left unchanged and was not loaded.",
  saveFailed: "Saving your city failed. Your progress is kept in memory; free up browser storage and try again.",
} as const

export interface SavedCity {
  city: CityState
  v?: number
}
export interface AccountRecord {
  username: string
  passwordHash: string
  createdAt: number
  city: SavedCity | null
}
type AccountStore = Record<string, AccountRecord>
/** The subset of the Web Storage API the save layer uses (injectable for tests). */
export type StorageLike = Pick<Storage, "getItem" | "setItem" | "removeItem">

function defaultStorage(): StorageLike | null {
  return typeof window === "undefined" ? null : window.localStorage
}

export function backupKey(now: number = Date.now()): string {
  return `${ACCOUNTS_KEY}:corrupt:${now}`
}

// ---------------------------------------------------------------------------
// demo fixtures (Req 17.10)

/**
 * Adds one example of every parity state kind to `city` (deterministic ids,
 * prefixed `demo-`). Idempotent: a city that already holds the fixtures is
 * returned unchanged. Locked plots exist already; the unlocked ones are the
 * starting 3x3 block.
 */
export function seedDemoFixtures(city: CityState, now: number = city.lastSettledAt): CityState {
  if (city.buildings.some((b) => b.id.startsWith("demo-"))) return city
  const base = (id: string, type: string, x: number, y: number): Building => ({
    id: `demo-${id}`,
    type,
    x,
    y,
    rotation: 0,
    level: 1,
    status: "active",
    endsAt: null,
    buffer: 0,
    connected: false,
    jobs: [],
  })
  const lowTier = RESIDENTIAL_TIERS.low
  const stages = lowTier.stages.map((s, i) => ({
    materials: { ...s.materials },
    delivered: i === 0 ? { ...s.materials } : {},
    durationSeconds: s.durationSeconds,
    startedAt: i === 0 ? now - 10_000 : null,
    endsAt: i === 0 ? now - 10_000 + s.durationSeconds * 1000 : null,
    remainingMs: null,
  }))
  const plan: BuildingPlan = { tier: "low", stage: 1, stages }
  const streets = Array.from({ length: 7 }, (_, i) => base(`street-${i}`, "street", 18 + i * 2, 22))
  const planZone: Building = { ...base("plan", lowTier.buildingId, 18, 24), status: "under_construction", plan, residents: 0, tier: "low" }
  const complaintZone: Building = {
    ...base("complaint", lowTier.buildingId, 22, 24),
    residents: lowTier.residentCapacity,
    tier: "low",
    complaints: [{ id: "demo-complaint-1", type: "no_power", buildingId: "demo-complaint", createdAt: now }],
  }
  const abandonedZone: Building = {
    ...base("abandoned", lowTier.buildingId, 26, 24),
    residents: lowTier.residentCapacity,
    tier: "low",
    abandoned: true,
    complaints: [{ id: "demo-complaint-2", type: "no_water", buildingId: "demo-abandoned", createdAt: now - 12 * HOUR_MS }],
  }
  const factory: Building = {
    ...base("factory", "metal_factory", 18, 26),
    activeRecipeId: "metal_small",
    jobs: [
      {
        id: "demo-job-factory",
        buildingId: "demo-factory",
        recipeId: "metal_small",
        inputs: {},
        outputs: { metal: 1 },
        startedAt: now,
        endsAt: now + 60_000,
        status: "running",
        workDone: 0,
      },
    ],
  }
  const shop: Building = {
    ...base("shop", "hardware_store", 24, 26),
    activeRecipeId: "craft_planks",
    jobs: [
      {
        id: "demo-job-shop",
        buildingId: "demo-shop",
        recipeId: "craft_planks",
        inputs: { wood: 2 } as unknown as Building["jobs"][number]["inputs"],
        outputs: { planks: 1 },
        startedAt: now,
        endsAt: now + 60_000,
        status: "running",
        workDone: 0,
      },
    ],
  }
  const depot = base("depot", TRADE_DEPOT_ID, 28, 26)
  const hall = base("hall", "city_hall", 18, 18)
  const buildings = [hall, ...streets, planZone, complaintZone, abandonedZone, factory, shop, depot]
  const eventStart = now - HOUR_MS
  return {
    ...city,
    level: Math.max(city.level, 12),
    buildings: [...city.buildings, ...buildings],
    tradeListings: [
      ...city.tradeListings,
      { id: "demo-listing-1", buildingId: "demo-depot", itemId: "planks", qty: 5, price: referencePrice("planks"), expiresAt: now + 24 * HOUR_MS, proceeds: 0 },
    ],
    achievements: { ...city.achievements, ach_population: { id: "ach_population", metric: 100, claimedTiers: [] } },
    event: {
      templateId: "weekend_builders",
      startsAt: eventStart,
      endsAt: eventStart + 48 * HOUR_MS,
      tasks: [
        { id: "place", progress: 3, target: 10 },
        { id: "deliver", progress: 0, target: 15 },
      ],
      claimed: false,
      claimable: false,
    },
  }
}

function defaultCity(username: string, now: number = Date.now()): SavedCity {
  let city = createInitialCity(`city-${username}`, now)
  if (username === DEMO_USERNAME) city = seedDemoFixtures(city, now)
  return { city, v: SAVE_VERSION }
}

// ---------------------------------------------------------------------------
// validation + migration

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v)

function isCityState(value: unknown): value is CityState {
  const v = value as CityState | null
  return Boolean(v && typeof v === "object" && Array.isArray(v.buildings) && typeof v.inventory === "object" && v.inventory !== null && typeof v.lastSettledAt === "number")
}

/** Strict shape check for a current-version (v5) city (Req 17.5). */
function isCurrentCityState(value: unknown): value is CityState {
  if (!isCityState(value)) return false
  const c = value as unknown as Record<string, unknown>
  return (
    Number.isInteger(c.schemaVersion) &&
    typeof c.simoleons === "number" &&
    typeof c.cityCash === "number" &&
    typeof c.level === "number" &&
    typeof c.xp === "number" &&
    Array.isArray(c.unlockedPlots) &&
    Array.isArray(c.tradeListings) &&
    Array.isArray(c.globalOffers) &&
    isRecord(c.specialItems) &&
    isRecord(c.achievements) &&
    isRecord(c.tradeReturnQueue)
  )
}

export interface MigrationResult {
  saved: SavedCity
  /** Player-facing notes, e.g. that an invalid balance was reset. */
  messages: string[]
}

/** Wrap an in-progress legacy housing upgrade in the Building Plan shape (Req 17.3). */
function upgradeToPlan(b: Building): Building {
  const { pendingLevel, ...rest } = b
  const tier = residentialTierForType(b.type) ?? "low"
  const def = RESIDENTIAL_TIERS[tier]
  const endsAt = b.endsAt
  const stageIndex = Math.min(def.stages.length, Math.max(1, pendingLevel ?? 1)) - 1
  const stages = def.stages.map((s, i) => {
    const active = i === stageIndex
    return {
      materials: { ...s.materials },
      delivered: i <= stageIndex ? { ...s.materials } : {},
      durationSeconds: s.durationSeconds,
      startedAt: active && endsAt !== null ? endsAt - s.durationSeconds * 1000 : null,
      endsAt: active ? endsAt : null,
      remainingMs: null,
    }
  })
  return { ...rest, status: "under_construction", endsAt: null, plan: { tier, stage: stageIndex + 1, stages }, residents: 0, tier }
}

/**
 * Upgrade a saved city to SAVE_VERSION. Throws on malformed input; callers
 * must treat a throw as "leave the original save alone and load nothing".
 */
export function migrateCity(input: SavedCity): MigrationResult {
  const messages: string[] = []
  const v = input.v ?? 1
  const legacy = input.city as CityState & { coins?: unknown }
  if (v === SAVE_VERSION) return { saved: { ...input, city: { ...input.city, schemaVersion: SAVE_VERSION }, v: SAVE_VERSION }, messages }

  // coins -> simoleons (Req 12.11 / 12.12)
  const { coins, ...rest } = legacy
  let simoleons: number
  if (typeof legacy.simoleons === "number") simoleons = legacy.simoleons
  else if (typeof coins === "number" && Number.isInteger(coins) && coins >= 0) simoleons = coins
  else {
    simoleons = CURRENCY.startingSimoleons
    messages.push(MESSAGES.coinsReset)
  }

  // v1: 16-grid, v2: 160-grid, v3: 32-grid -> current GRID cells. v4+ already use it.
  const scale = v >= 4 ? 1 : v < 2 ? GRID.width / GRID_V1 : v === 2 ? GRID.width / GRID_V2 : GRID.width / GRID_V3
  const buildings = legacy.buildings.map((b0) => {
    let b: Building = { ...b0, jobs: b0.jobs ?? [] }
    if (v < 4) {
      const type = b.type === "road" ? "street" : b.type
      // Clamp inside the buildable area, accounting for the rotated footprint.
      const def = BUILDING_BY_ID.get(type)
      const swap = b.rotation === 1 || b.rotation === 3
      const fw = def ? (swap ? def.height : def.width) : 1
      const fh = def ? (swap ? def.width : def.height) : 1
      const x = Math.min(GRID.width - BUILD_MARGIN - fw, Math.max(BUILD_MARGIN, Math.round(b.x * scale)))
      const y = Math.min(GRID.height - BUILD_MARGIN - fh, Math.max(BUILD_MARGIN, Math.round(b.y * scale)))
      b = { ...b, type, x, y }
    }
    if (!b.plan && b.pendingLevel !== undefined && BUILDING_BY_ID.get(b.type)?.category === "housing") b = upgradeToPlan(b)
    return b
  })
  const inventory = { ...legacy.inventory, goods: legacy.inventory.goods ?? 0 }
  const defaults = createInitialCity(legacy.id, legacy.lastSettledAt)
  const specialItems = { ...defaults.specialItems, ...(isRecord(legacy.specialItems) ? legacy.specialItems : {}) }
  for (const id of SPECIAL_ITEM_IDS) if (typeof specialItems[id] !== "number") specialItems[id] = 0
  const city: CityState = {
    ...defaults,
    ...rest,
    simoleons,
    cityCash: typeof legacy.cityCash === "number" ? legacy.cityCash : CURRENCY.startingCityCash,
    inventory,
    buildings,
    schemaVersion: SAVE_VERSION,
    specialItems,
    unlockedPlots: Array.isArray(legacy.unlockedPlots) ? legacy.unlockedPlots : PLOTS.filter((p) => p.startsUnlocked).map((p) => p.id),
    tradeListings: Array.isArray(legacy.tradeListings) ? legacy.tradeListings : [],
    tradeReturnQueue: isRecord(legacy.tradeReturnQueue) ? (legacy.tradeReturnQueue as Record<string, number>) : {},
    globalOffers: Array.isArray(legacy.globalOffers) ? legacy.globalOffers : [],
    globalOffersRefreshedAt: typeof legacy.globalOffersRefreshedAt === "number" ? legacy.globalOffersRefreshedAt : 0,
    achievements: isRecord(legacy.achievements) ? legacy.achievements : {},
    event: legacy.event ?? null,
    lastEventEndedAt: typeof legacy.lastEventEndedAt === "number" ? legacy.lastEventEndedAt : 0,
    population: typeof legacy.population === "number" ? legacy.population : 0,
    ledger: Array.isArray(legacy.ledger) ? legacy.ledger : [],
    objectives: Array.isArray(legacy.objectives) ? legacy.objectives : [],
  }
  return { saved: { city, v: SAVE_VERSION }, messages }
}

// ---------------------------------------------------------------------------
// serialization (Req 17.7 - 17.9)

/** Serialize a city for storage, stamping the integer schema version inside it. */
export function serializeSavedCity(saved: SavedCity): string {
  return JSON.stringify({ city: { ...saved.city, schemaVersion: SAVE_VERSION }, v: SAVE_VERSION })
}

/** Parse a serialized city. Returns null when the text is not a valid current-version save. */
export function deserializeSavedCity(raw: string): SavedCity | null {
  try {
    const parsed = JSON.parse(raw) as SavedCity
    return isRecord(parsed) && parsed.v === SAVE_VERSION && isCurrentCityState(parsed.city) ? parsed : null
  } catch {
    return null
  }
}

// ---------------------------------------------------------------------------
// account store

function seedStore(): AccountStore {
  const store: AccountStore = {}
  store[DEMO_USERNAME] = {
    username: DEMO_USERNAME,
    passwordHash: hashPassword(DEMO_USERNAME, "demo"),
    createdAt: Date.now(),
    city: defaultCity(DEMO_USERNAME),
  }
  return store
}

export interface StoreLoad {
  store: AccountStore
  /** Usernames whose city was copied to a backup key and replaced (corrupt). */
  corrupt: string[]
}

/**
 * Reads the account store. Unparseable stores and invalid per-account cities
 * are copied to a timestamped backup key before being discarded (Req 17.5).
 * Cities newer than SAVE_VERSION and cities that need migration are kept as-is
 * here; `loadCityResult` decides what to do with them.
 */
export function readAccounts(storage: StorageLike | null = defaultStorage(), now: number = Date.now()): StoreLoad {
  if (!storage) return { store: {}, corrupt: [] }
  const corrupt: string[] = []
  try {
    const raw = storage.getItem(ACCOUNTS_KEY)
    if (!raw) {
      const seeded = seedStore()
      storage.setItem(ACCOUNTS_KEY, JSON.stringify(seeded))
      return { store: seeded, corrupt }
    }
    let parsed: AccountStore
    try {
      parsed = JSON.parse(raw) as AccountStore
      if (!isRecord(parsed)) throw new Error("not an object")
    } catch {
      storage.setItem(backupKey(now), raw)
      const seeded = seedStore()
      storage.setItem(ACCOUNTS_KEY, JSON.stringify(seeded))
      return { store: seeded, corrupt: [DEMO_USERNAME] }
    }
    for (const [name, record] of Object.entries(parsed)) {
      if (!record || !record.city) continue
      const city = record.city
      const version = typeof city.v === "number" ? city.v : 1
      const valid = version > SAVE_VERSION || (version === SAVE_VERSION ? isCurrentCityState(city.city) : isCityState(city.city))
      if (!valid) {
        storage.setItem(`${backupKey(now)}:${name}`, JSON.stringify(record))
        record.city = null
        corrupt.push(name)
      }
    }
    return { store: parsed, corrupt }
  } catch {
    return { store: {}, corrupt }
  }
}

export function getAccounts(): AccountStore {
  return readAccounts().store
}

export interface WriteResult {
  ok: boolean
  error?: string
}
type Scheduler = (fn: () => void, ms: number) => unknown

const writeSeq = new Map<string, number>()

/**
 * Writes `value` under `key`. On failure the caller's in-memory state is
 * untouched; the write is retried once after `retryDelayMs` (unless a newer
 * write to the same key has been attempted), and `onFailure` is called with a
 * player-facing message if the retry also fails (Req 17.2).
 */
export function writeWithRetry(
  storage: StorageLike,
  key: string,
  value: string,
  opts: { retryDelayMs?: number; schedule?: Scheduler; onFailure?: (message: string) => void } = {},
): WriteResult {
  const { retryDelayMs = WRITE_RETRY_DELAY_MS, schedule = (fn, ms) => setTimeout(fn, ms), onFailure } = opts
  const seq = (writeSeq.get(key) ?? 0) + 1
  writeSeq.set(key, seq)
  try {
    storage.setItem(key, value)
    return { ok: true }
  } catch {
    schedule(() => {
      if (writeSeq.get(key) !== seq) return // superseded by a newer write
      try {
        storage.setItem(key, value)
      } catch {
        onFailure?.(MESSAGES.saveFailed)
        saveFailureListeners.forEach((l) => l(MESSAGES.saveFailed))
      }
    }, retryDelayMs)
    return { ok: false, error: MESSAGES.saveFailed }
  }
}

const saveFailureListeners = new Set<(message: string) => void>()
/** Subscribe to "save failed" messages (after the retry also fails). Returns an unsubscribe function. */
export function onSaveFailure(listener: (message: string) => void): () => void {
  saveFailureListeners.add(listener)
  return () => saveFailureListeners.delete(listener)
}

function writeAccounts(store: AccountStore, storage: StorageLike | null = defaultStorage(), opts?: Parameters<typeof writeWithRetry>[3]): WriteResult {
  if (!storage) return { ok: false, error: MESSAGES.saveFailed }
  return writeWithRetry(storage, ACCOUNTS_KEY, JSON.stringify(store), opts)
}

// FNV-1a 32-bit hash, run twice with different seeds for a slightly stronger digest.
function fnv1a(input: string, seed: number): string {
  let hash = seed >>> 0
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i)
    hash = Math.imul(hash, 0x01000193) >>> 0
  }
  return hash.toString(16).padStart(8, "0")
}

export function hashPassword(username: string, password: string): string {
  return `${fnv1a(`${username}:${password}:a`, 0x811c9dc5)}${fnv1a(`${username}:${password}:b`, 0x01000193)}`
}

export function usernameValid(username: string): boolean {
  return /^[a-zA-Z0-9_]{3,16}$/.test(username)
}

export type AuthResult = { ok: true } | { ok: false; error: string }

export function signup(username: string, password: string): AuthResult {
  const name = username.trim()
  if (!usernameValid(name)) return { ok: false, error: "Username must be 3-16 letters, numbers, or underscores." }
  if (password.length < 4) return { ok: false, error: "Password must be at least 4 characters." }
  const store = getAccounts()
  if (store[name]) return { ok: false, error: "That username is already taken." }
  store[name] = { username: name, passwordHash: hashPassword(name, password), createdAt: Date.now(), city: defaultCity(name) }
  const written = writeAccounts(store)
  return written.ok ? { ok: true } : { ok: false, error: MESSAGES.saveFailed }
}

export function login(username: string, password: string): AuthResult {
  const store = getAccounts()
  const record = store[username.trim()]
  if (!record || record.passwordHash !== hashPassword(record.username, password)) {
    return { ok: false, error: "Invalid username or password." }
  }
  return { ok: true }
}

export type LoadStatus = "ok" | "new" | "corrupt" | "newer_version" | "migration_failed"
export interface LoadResult {
  status: LoadStatus
  /** The city to play; null when nothing may be loaded (newer version, failed migration). */
  saved: SavedCity | null
  messages: string[]
}

// Accounts whose stored save must not be overwritten this session.
const protectedSaves = new Set<string>()

/**
 * Loads an account's city with the Req 17 guards: newer-version saves and failed
 * migrations are left untouched and load nothing; corrupt saves are backed up
 * and replaced by a new city.
 */
export function loadCityResult(username: string, storage: StorageLike | null = defaultStorage(), now: number = Date.now()): LoadResult {
  const { store, corrupt } = readAccounts(storage, now)
  const record = store[username]
  protectedSaves.delete(username)
  let saved: SavedCity
  let status: LoadStatus = "ok"
  const messages: string[] = []
  if (record?.city) {
    const stored = record.city
    const version = typeof stored.v === "number" ? stored.v : 1
    if (version > SAVE_VERSION) {
      protectedSaves.add(username)
      return { status: "newer_version", saved: null, messages: [MESSAGES.newerVersion] }
    }
    try {
      const migrated = migrateCity(stored)
      saved = migrated.saved
      messages.push(...migrated.messages)
    } catch {
      protectedSaves.add(username)
      return { status: "migration_failed", saved: null, messages: [MESSAGES.migrationFailed] }
    }
  } else {
    saved = defaultCity(username, now)
    if (corrupt.includes(username)) {
      status = "corrupt"
      messages.push(MESSAGES.corrupt)
    } else status = "new"
  }
  // One-time dev grant: credits coins and stocks resources once, then marks itself done.
  if (storage && !storage.getItem(COIN_GRANT_KEY)) {
    storage.setItem(COIN_GRANT_KEY, "1")
    const inventory = { ...saved.city.inventory }
    for (const r of RESOURCES) inventory[r] = Math.max(inventory[r], RESOURCE_GRANT_AMOUNT)
    saved = {
      ...saved,
      city: { ...saved.city, simoleons: Math.min(CURRENCY.cap, saved.city.simoleons + COIN_GRANT_AMOUNT), inventory },
    }
  }
  if (record && storage) {
    record.city = { city: { ...saved.city, schemaVersion: SAVE_VERSION }, v: SAVE_VERSION }
    writeAccounts(store, storage)
  }
  return { status, saved, messages }
}

/** Loads a city, falling back to an unsaved fresh city when the stored save may not be loaded. */
export function loadCity(username: string): SavedCity {
  return loadCityResult(username).saved ?? defaultCity(username)
}

export function saveCity(
  username: string,
  city: SavedCity,
  storage: StorageLike | null = defaultStorage(),
  opts?: Parameters<typeof writeWithRetry>[3],
): WriteResult {
  if (!storage) return { ok: false, error: MESSAGES.saveFailed }
  // Never overwrite a save that was refused at load time (newer version / failed migration).
  if (protectedSaves.has(username)) return { ok: false, error: MESSAGES.newerVersion }
  const { store } = readAccounts(storage)
  const record = store[username]
  if (!record) return { ok: false }
  if (record.city && typeof record.city.v === "number" && record.city.v > SAVE_VERSION) return { ok: false, error: MESSAGES.newerVersion }
  record.city = { city: { ...city.city, schemaVersion: SAVE_VERSION }, v: SAVE_VERSION }
  return writeAccounts(store, storage, opts)
}

/**
 * Debounced saver: coalesces rapid changes into one write at most
 * `delayMs` (< 2s) after the latest change (Req 17.1).
 */
export function createDebouncedSaver(
  username: string,
  opts: { delayMs?: number; storage?: StorageLike | null; schedule?: Scheduler; cancel?: (handle: unknown) => void } = {},
) {
  const { delayMs = SAVE_DEBOUNCE_MS, storage, schedule = (fn, ms) => setTimeout(fn, ms), cancel = (h) => clearTimeout(h as ReturnType<typeof setTimeout>) } = opts
  let pending: SavedCity | null = null
  let handle: unknown = null
  const flush = () => {
    if (handle !== null) cancel(handle)
    handle = null
    if (!pending) return
    const next = pending
    pending = null
    saveCity(username, next, storage === undefined ? defaultStorage() : storage)
  }
  return {
    save(city: SavedCity) {
      pending = city
      if (handle === null) handle = schedule(() => { handle = null; flush() }, delayMs)
    },
    flush,
  }
}

export function getSession(): string | null {
  if (typeof window === "undefined") return null
  return window.sessionStorage.getItem(SESSION_KEY)
}

export function setSession(username: string) {
  window.sessionStorage.setItem(SESSION_KEY, username)
}

export function clearSession() {
  window.sessionStorage.removeItem(SESSION_KEY)
}
