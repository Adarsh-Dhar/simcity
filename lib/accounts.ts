import { createInitialCity } from "./game/engine"
import { GRID } from "./game/config"
import type { CityState } from "./game/types"

// Client-side account store. Accounts and city saves live in localStorage —
// this is a local demo, not a secure backend. Passwords are stored as a
// salted FNV-1a hash so they aren't plaintext, but treat this as cosmetic.
// The spec calls for server-side authoritative state; this stands in for it.

const ACCOUNTS_KEY = "mayors-network:accounts:v2"
const SESSION_KEY = "mayors-network:session:v1"

// Save format version. v1 grids were 16x16, v2 was 160x160 tiles; the current
// grid is GRID-sized cells (one old tile ≈ five cells of map space).
const SAVE_VERSION = 3
const GRID_V1 = 16
const GRID_V2 = 160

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

function defaultCity(username: string): SavedCity {
  return { city: createInitialCity(`city-${username}`), v: SAVE_VERSION }
}

// Older saves used bigger grids and fewer building types. Rescale positions
// into the current cell grid, rename retired ids, and fill new inventory keys.
function migrateCity(saved: SavedCity): SavedCity {
  if (saved.v === SAVE_VERSION) return saved
  const v = saved.v ?? 1
  // v1: 16-grid -> 32 cells is x2. v2: 160-grid -> 32 cells is x0.2.
  const scale = v < 2 ? GRID.width / GRID_V1 : GRID.width / GRID_V2
  const buildings = saved.city.buildings.map((b) => {
    const type = b.type === "road" ? "street" : b.type
    const x = Math.min(GRID.width - 1, Math.max(0, Math.round(b.x * scale)))
    const y = Math.min(GRID.height - 1, Math.max(0, Math.round(b.y * scale)))
    return { ...b, type, x, y }
  })
  const inventory = { ...saved.city.inventory, goods: saved.city.inventory.goods ?? 0 }
  return {
    city: { ...saved.city, buildings, inventory },
    v: SAVE_VERSION,
  }
}

function isCityState(value: unknown): value is CityState {
  const v = value as CityState | null
  return Boolean(v && typeof v === "object" && Array.isArray(v.buildings) && typeof v.inventory === "object" && typeof v.lastSettledAt === "number")
}

// Seeds the store with the original demo account on first run.
function seedStore(): AccountStore {
  const store: AccountStore = {}
  store["demo_account"] = {
    username: "demo_account",
    passwordHash: hashPassword("demo_account", "demo"),
    createdAt: Date.now(),
    city: defaultCity("demo_account"),
  }
  return store
}

export function getAccounts(): AccountStore {
  if (typeof window === "undefined") return {}
  try {
    const raw = window.localStorage.getItem(ACCOUNTS_KEY)
    if (!raw) {
      const seeded = seedStore()
      window.localStorage.setItem(ACCOUNTS_KEY, JSON.stringify(seeded))
      return seeded
    }
    const parsed = JSON.parse(raw) as AccountStore
    // v1 saves used a different shape ({objects, coins, taxRate}); drop them.
    for (const record of Object.values(parsed)) {
      if (record.city && !isCityState(record.city.city)) record.city = null
    }
    return parsed
  } catch {
    return {}
  }
}

function writeAccounts(store: AccountStore) {
  window.localStorage.setItem(ACCOUNTS_KEY, JSON.stringify(store))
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
  writeAccounts(store)
  return { ok: true }
}

export function login(username: string, password: string): AuthResult {
  const store = getAccounts()
  const record = store[username.trim()]
  if (!record || record.passwordHash !== hashPassword(record.username, password)) {
    return { ok: false, error: "Invalid username or password." }
  }
  return { ok: true }
}

export function loadCity(username: string): SavedCity {
  const record = getAccounts()[username]
  if (record?.city && isCityState(record.city.city)) return migrateCity(record.city)
  return defaultCity(username)
}

export function saveCity(username: string, city: SavedCity) {
  const store = getAccounts()
  const record = store[username]
  if (!record) return
  record.city = { ...city, v: SAVE_VERSION }
  writeAccounts(store)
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
