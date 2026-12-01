import { createInitialCity, residentialDefinitionIdForType } from "./game/engine"
import {
  BUILDING_BY_ID,
  BUILD_MARGIN,
  CURRENCY,
  GRID,
  HOUR_MS,
  PLOTS,
  RESOURCES,
  SPECIAL_ITEM_IDS,
} from "./game/config"
import { residentialDefinition, residentialStageCapacity } from "./game/residential.catalogue"
import { migrateManualProduction, migrateOmegaResearch, migrateResidentialZones, migrateTimeOfDay } from "./game/auditMigration"
import { migrateFutureDistrict } from "./game/omegaMigration"
import { migrateRegion } from "./game/regions"
import { referencePrice, TRADE_DEPOT_ID } from "./game/trade"
import { migrateTrains } from "./game/trainMigration"
import type { Building, BuildingPlan, CityState, MigrationFailure } from "./game/types"
import { convertPermanentVipPoints } from "./game/vip"
// Local_Save reader (Req 12.1, 12.2, 12.8, 12.9).
//
// Before the game went online, accounts and city saves lived in localStorage.
// That data is now only a source for the one-time upload to the Game_Server.
// Nothing here is read for live play: the City comes from `lib/client/api.ts`.
// Reading never writes. The only writes are `archiveLocalSave` (after a
// successful upload) and `purgeExpiredBackups`.
export const ACCOUNTS_KEY = "mayors-network:accounts:v2"
/** Single key holding the backups of uploaded Local_Saves, by username. */
export const LOCAL_SAVE_BACKUP_KEY = "mayors-network:local-save-backup:v1"
/** Backups are kept at least this long (Req 12.9); they are purged after it. */
export const LOCAL_SAVE_BACKUP_DAYS = 30
const DAY_MS = 24 * 60 * 60 * 1000
// Save format version. v1 grids were 16x16, v2 was 160x160 tiles, v3 was the
// first 32x32 cell grid, v4 the 48x48 cell grid; v5 adds the SimCity BuildIt
// parity state (plots, building plans, trade, achievements, events).
// v6 adds the mechanics-parity-rebuild fields (steps registered in task 13.2).
// v7 is the current release; v6 saves are accepted and upgraded through the
// same guarded chain below, so saves written by the previous release keep working.
export const SAVE_VERSION = 7
const GRID_V1 = 16
const GRID_V2 = 160
const GRID_V3 = 32

export const MESSAGES = {
  coinsReset: "Your saved balance was invalid and has been reset to the starting amount.",
  newerVersion: "This save comes from a newer version of the game and was not loaded.",
  migrationFailed: "Migrating your save failed. Your original save was left unchanged and was not loaded.",
} as const

export interface SavedCity {
  city: CityState
  v?: number
}
export interface AccountRecord {
  username: string
  passwordHash?: string
  createdAt?: number
  city: SavedCity | null
}
type AccountStore = Record<string, AccountRecord>
/** The subset of the Web Storage API the save layer uses (injectable for tests). */
export type StorageLike = Pick<Storage, "getItem" | "setItem" | "removeItem">

function defaultStorage(): StorageLike | null {
  try {
    return typeof window === "undefined" ? null : window.localStorage
  } catch {
    return null
  }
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
  const zoneDef = residentialDefinition("residential_zone")!
  const stages = zoneDef.stages.slice(1).map((s, i) => ({
    materials: { ...s.materials },
    delivered: i === 0 ? { ...s.materials } : {},
    durationSeconds: s.constructionSeconds,
    startedAt: i === 0 ? now - 10_000 : null,
    endsAt: i === 0 ? now - 10_000 + s.constructionSeconds * 1000 : null,
    remainingMs: null,
    populationCapacity: s.populationCapacity,
    stageIndex: s.stage,
  }))
  const plan: BuildingPlan = { tier: "residential_zone", stage: 1, stages }
  // The starting City Hall sits at the grid centre (tiles 22-25). The demo
  // cluster shifts west so its street row touches the hall's west edge and the
  // whole layout keeps the same relative geometry as before.
  const streets = Array.from({ length: 7 }, (_, i) => base(`street-${i}`, "street", 8 + i * 2, 22))
  const planZone: Building = { ...base("plan", "residential_zone", 8, 24), status: "under_construction", plan, residents: 0, tier: "residential_zone" }
  const maxPop = residentialStageCapacity("residential_zone", zoneDef.stages.length - 1)
  const complaintZone: Building = {
    ...base("complaint", "residential_zone", 12, 24),
    residents: maxPop,
    tier: "residential_zone",
    evolutionStage: zoneDef.stages.length - 1,
    complaints: [{ id: "demo-complaint-1", type: "no_power", buildingId: "demo-complaint", createdAt: now }],
  }
  const abandonedZone: Building = {
    ...base("abandoned", "residential_zone", 16, 24),
    residents: maxPop,
    tier: "residential_zone",
    evolutionStage: zoneDef.stages.length - 1,
    abandoned: true,
    complaints: [{ id: "demo-complaint-2", type: "no_water", buildingId: "demo-abandoned", createdAt: now - 12 * HOUR_MS }],
  }
  const factory: Building = {
    ...base("factory", "metal_factory", 8, 26),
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
    ...base("shop", "hardware_store", 14, 26),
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
  const depot = base("depot", TRADE_DEPOT_ID, 18, 26)
  const buildings = [...streets, planZone, complaintZone, abandonedZone, factory, shop, depot]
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

// ---------------------------------------------------------------------------
// validation + migration

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v)

export function isCityState(value: unknown): value is CityState {
  const v = value as CityState | null
  return Boolean(v && typeof v === "object" && Array.isArray(v.buildings) && typeof v.inventory === "object" && v.inventory !== null && typeof v.lastSettledAt === "number")
}

/** Strict shape check for a current-version (v5) city (Req 17.5). */
export function isCurrentCityState(value: unknown): value is CityState {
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
  /** One entry per conversion the mechanics-parity chain performed (Req 2.4, 3.10, 6.9, 14.10). */
  changeLog?: MigrationLogEntry[]
}

/** The mechanics-parity migration steps, in the order they run. */
export const MIGRATION_CHAIN_ORDER = ["region", "train", "future_district", "vip"] as const
/** Audit-remediation steps (task 11.6); they run after the steps above and log only when they change something. */
export const AUDIT_MIGRATION_STEPS = ["omega_research", "time_of_day", "manual_production", "residential_zones"] as const
export type MigrationStepName = (typeof MIGRATION_CHAIN_ORDER)[number] | (typeof AUDIT_MIGRATION_STEPS)[number]
export const ALL_MIGRATION_STEPS: readonly MigrationStepName[] = [...MIGRATION_CHAIN_ORDER, ...AUDIT_MIGRATION_STEPS]

/** One Change_Log conversion; the server writes one audit row for each. */
export interface MigrationLogEntry {
  step: MigrationStepName
  detail: Record<string, unknown>
}

export interface MigrationChainOptions {
  now?: number
  /** Permanent VIP points (the `vip_points` table, read by the server layer); 0 when unknown. */
  permanentVipPoints?: number
}

export type MigrationChainResult = { ok: true; city: CityState; log: MigrationLogEntry[] } | (MigrationFailure & { step: MigrationStepName })

/**
 * Runs region, train, Future District and VIP migration in that order. Pure: it stops at the first failing
 * step and returns that step's typed failure, so the caller never sees a partially migrated city and can
 * leave the stored save untouched (Req 3.11, 6.10). Each step is guarded by its own marker, so re-running is a no-op.
 */
export function runMigrationChain(input: CityState, opts: MigrationChainOptions = {}): MigrationChainResult {
  const now = opts.now ?? Date.now()
  const log: MigrationLogEntry[] = []

  const region = migrateRegion(input, now)
  if (region.changeLogEntry) log.push({ step: "region", detail: { ...region.changeLogEntry } })

  const train = migrateTrains(region.city, now)
  if (!train.ok) return { ...train, step: "train" }
  for (const r of train.refunds) log.push({ step: "train", detail: { ...r } })

  const omega = migrateFutureDistrict(train.city, now)
  if (!omega.ok) return { ...omega, step: "future_district" }
  for (const c of omega.conversions) log.push({ step: "future_district", detail: { ...c } })
  for (const u of omega.unconvertible) log.push({ step: "future_district", detail: { ...u } })

  const vip = convertPermanentVipPoints(omega.city, opts.permanentVipPoints ?? 0, now)
  if (omega.city.vipMigratedAt === undefined && vip.permanentPoints > 0) {
    log.push({ step: "vip", detail: { permanentPoints: vip.permanentPoints, convertedPoints: vip.convertedPoints } })
  }

  // Audit remediation (task 11.6). Pure and non-throwing per item: a bad item stays as it was.
  const research = migrateOmegaResearch(vip.city, now)
  for (const e of research.entries) log.push({ step: "omega_research", detail: { ...e } })

  const time = migrateTimeOfDay(research.city, now)
  for (const e of time.entries) log.push({ step: "time_of_day", detail: { ...e } })

  const manual = migrateManualProduction(time.city, now)
  for (const e of manual.entries) log.push({ step: "manual_production", detail: { ...e } })

  const residential = migrateResidentialZones(manual.city, now)
  for (const e of residential.entries) log.push({ step: "residential_zones", detail: { ...e } })
  return { ok: true, city: residential.city, log }
}

/** Wrap an in-progress legacy housing upgrade in the Building Plan shape (Req 17.3). */
function upgradeToPlan(b: Building): Building {
  const { pendingLevel, ...rest } = b
  const defId = residentialDefinitionIdForType(b.type) ?? "residential_zone"
  const def = residentialDefinition(defId)!
  const lastIndex = def.stages.length - 1
  const stageIndex = Math.min(lastIndex, Math.max(1, pendingLevel ?? 1))
  const stages = def.stages.slice(stageIndex).map((s) => {
    const active = s.stage === stageIndex
    return {
      materials: { ...s.materials },
      delivered: s.stage <= stageIndex ? { ...s.materials } : {},
      durationSeconds: s.constructionSeconds,
      startedAt: active && rest.endsAt !== null ? rest.endsAt - s.constructionSeconds * 1000 : null,
      endsAt: active ? rest.endsAt : null,
      remainingMs: null,
      populationCapacity: s.populationCapacity,
      stageIndex: s.stage,
    }
  })
  return {
    ...rest,
    status: "under_construction",
    endsAt: null,
    plan: { tier: defId, stage: 1, stages },
    residents: b.residents ?? 0,
    tier: defId,
    type: defId,
    evolutionStage: stageIndex - 1,
  }
}

/**
 * Upgrade a saved city to SAVE_VERSION. Throws on malformed input; callers
 * must treat a throw as "leave the original save alone and load nothing".
 */
export function migrateCity(input: SavedCity, opts: MigrationChainOptions = {}): MigrationResult {
  const messages: string[] = []
  const v = input.v ?? 1
  const legacy = input.city as CityState & { coins?: unknown }
  if (v === SAVE_VERSION) {
    // Current-version saves still run the guarded migration chain: audit steps added after v6
    // (manual production, OMEGA research timing, Time_Setting) have their own markers, so this
    // is a no-op for cities that already migrated and applies them exactly once otherwise.
    const current = { ...input.city, schemaVersion: SAVE_VERSION } as CityState
    const chain = runMigrationChain(current, opts)
    if (!chain.ok) throw new Error(`${chain.step} migration failed: ${chain.reason}`)
    return { saved: { city: chain.city, v: SAVE_VERSION }, messages, changeLog: chain.log }
  }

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
  // createInitialCity stamps manualProductionMigratedAt for brand-new cities; a save
  // written before that marker existed must still run the one-time migration below.
  if (legacy.manualProductionMigratedAt === undefined) delete city.manualProductionMigratedAt
  const chain = runMigrationChain(city, opts)
  if (!chain.ok) throw new Error(`${chain.step} migration failed: ${chain.reason}`)
  return { saved: { city: chain.city, v: SAVE_VERSION }, messages, changeLog: chain.log }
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
// reading Local_Saves

/** A Local_Save found in the browser, exactly as stored (the server migrates it). */
export interface LocalSaveEntry {
  username: string
  /** The stored save: `{ v, city }`. Sent unchanged to `POST /api/city/migrate`. */
  save: SavedCity
  /** Schema_Version the save was written with (1 when absent). */
  version: number
}

/**
 * Reads the legacy account store without modifying storage. An unparseable
 * store or an entry that is not an object yields no entries.
 */
export function readAccounts(storage: StorageLike | null = defaultStorage()): AccountStore {
  if (!storage) return {}
  try {
    const raw = storage.getItem(ACCOUNTS_KEY)
    if (!raw) return {}
    const parsed: unknown = JSON.parse(raw)
    return isRecord(parsed) ? (parsed as AccountStore) : {}
  } catch {
    return {}
  }
}

interface BackupRecord {
  savedAt: number
  save: SavedCity
}
type BackupStore = Record<string, BackupRecord>

function readBackups(storage: StorageLike | null): BackupStore {
  if (!storage) return {}
  try {
    const raw = storage.getItem(LOCAL_SAVE_BACKUP_KEY)
    if (!raw) return {}
    const parsed: unknown = JSON.parse(raw)
    return isRecord(parsed) ? (parsed as unknown as BackupStore) : {}
  } catch {
    return {}
  }
}

/**
 * Local_Saves that can be offered for upload: stored cities with a building list that
 * have not been uploaded before (no backup under their username). Never writes.
 */
export function findLocalSaves(storage: StorageLike | null = defaultStorage()): LocalSaveEntry[] {
  const backups = readBackups(storage)
  const entries: LocalSaveEntry[] = []
  for (const [name, record] of Object.entries(readAccounts(storage))) {
    const saved = record?.city
    if (!saved || !isRecord(saved) || !isCityState(saved.city)) continue
    if (backups[name]) continue
    entries.push({ username: name, save: saved, version: typeof saved.v === "number" ? saved.v : 1 })
  }
  return entries
}

export type ArchiveResult = { ok: true } | { ok: false; error: string }

/**
 * After a successful upload: keeps the Local_Save under the backup key (Req 12.9) and
 * removes it from the legacy store so it can never be loaded as the active City. If the
 * backup cannot be written, nothing else changes.
 */
export function archiveLocalSave(entry: LocalSaveEntry, storage: StorageLike | null = defaultStorage(), now: number = Date.now()): ArchiveResult {
  if (!storage) return { ok: false, error: "Browser storage is not available." }
  try {
    const backups = readBackups(storage)
    backups[entry.username] = { savedAt: now, save: entry.save }
    storage.setItem(LOCAL_SAVE_BACKUP_KEY, JSON.stringify(backups))
  } catch {
    return { ok: false, error: "The backup of your local save could not be written." }
  }
  try {
    const raw = storage.getItem(ACCOUNTS_KEY)
    const parsed: unknown = raw ? JSON.parse(raw) : null
    if (isRecord(parsed) && isRecord(parsed[entry.username])) {
      ;(parsed[entry.username] as Record<string, unknown>).city = null
      storage.setItem(ACCOUNTS_KEY, JSON.stringify(parsed))
    }
  } catch {
    // The backup exists, so `findLocalSaves` already stops offering this save.
  }
  return { ok: true }
}

/** Removes backups older than `LOCAL_SAVE_BACKUP_DAYS`. */
export function purgeExpiredBackups(storage: StorageLike | null = defaultStorage(), now: number = Date.now()): void {
  if (!storage) return
  try {
    const backups = readBackups(storage)
    let changed = false
    for (const [name, b] of Object.entries(backups)) {
      if (!b || typeof b.savedAt !== "number" || now - b.savedAt > LOCAL_SAVE_BACKUP_DAYS * DAY_MS) {
        delete backups[name]
        changed = true
      }
    }
    if (!changed) return
    if (Object.keys(backups).length === 0) storage.removeItem(LOCAL_SAVE_BACKUP_KEY)
    else storage.setItem(LOCAL_SAVE_BACKUP_KEY, JSON.stringify(backups))
  } catch {
    // Best effort; a backup that stays a little longer is harmless.
  }
}
