import { initialCityObjects, type CityObject } from "./city-model"

// Client-side account store. Accounts and city saves live in localStorage —
// this is a local demo, not a secure backend. Passwords are stored as a
// salted FNV-1a hash so they aren't plaintext, but treat this as cosmetic.

const ACCOUNTS_KEY = "mayors-network:accounts:v1"
const SESSION_KEY = "mayors-network:session:v1"

export interface SavedCity {
  objects: CityObject[]
  coins: number
  taxRate: number
}

export interface AccountRecord {
  username: string
  passwordHash: string
  createdAt: number
  city: SavedCity | null
}

type AccountStore = Record<string, AccountRecord>

function defaultCity(): SavedCity {
  return { objects: initialCityObjects(), coins: 24800, taxRate: 8 }
}

// Seeds the store with the original demo account on first run.
function seedStore(): AccountStore {
  const store: AccountStore = {}
  store["demo_account"] = {
    username: "demo_account",
    passwordHash: hashPassword("demo_account", "demo"),
    createdAt: Date.now(),
    city: defaultCity(),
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
    return JSON.parse(raw) as AccountStore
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
  store[name] = { username: name, passwordHash: hashPassword(name, password), createdAt: Date.now(), city: defaultCity() }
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
  return record?.city ?? defaultCity()
}

export function saveCity(username: string, city: SavedCity) {
  const store = getAccounts()
  const record = store[username]
  if (!record) return
  record.city = city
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
