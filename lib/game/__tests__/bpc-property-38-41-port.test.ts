import { describe, it, expect } from "vitest"
import fc from "fast-check"
import { arriveShip, canRequestNewShip, generateCargoShip, isActive, loadCrate, loadedReward, PORT, settleTimeout, skipCost, type CargoShipState, type Inventory } from "../port"
import { ITEM_IDS, MATERIAL_IDS } from "../config"

const RUNS = { numRuns: 100 }
const KNOWN_IDS = new Set<string>([...MATERIAL_IDS, ...ITEM_IDS])
const COMMERCIAL_IDS = new Set<string>(ITEM_IDS)

const arbShip = fc
  .record({
    account: fc.string({ minLength: 1, maxLength: 12 }),
    level: fc.integer({ min: 1, max: 100 }),
    index: fc.integer({ min: 0, max: 1000 }),
    at: fc.integer({ min: 0, max: 2_000_000_000 }),
  })
  .map((r) => generateCargoShip(r.account, r.level, r.index, r.at))

describe("Port properties", () => {
  // Feature: buildit-parity-completion, Property 38: At most one active Cargo_Ship per Port
  // **Validates: Requirements 13.1**
  it("Property 38: arrival never produces a second active ship", () => {
    fc.assert(
      fc.property(fc.array(fc.constantFrom("arrive", "depart"), { minLength: 1, maxLength: 30 }), arbShip, (events, seed) => {
        let current = null as CargoShipState | null
        let n = 0
        for (const ev of events) {
          if (ev === "arrive") {
            const before = current
            current = arriveShip(current, { ...seed, id: `ship-${n++}` })
            if (isActive(before)) expect(current).toBe(before)
          } else if (current) {
            current = { ...current, status: "departed" }
          }
          const active = [current].filter(isActive)
          expect(active.length).toBeLessThanOrEqual(1)
        }
      }),
      RUNS,
    )
  })

  // Feature: buildit-parity-completion, Property 39: Generated Cargo_Ships have well-formed Crates
  // **Validates: Requirements 13.2**
  it("Property 39: 3 Crates with valid item, positive integer quantity, non-negative reward", () => {
    fc.assert(
      fc.property(arbShip, (ship) => {
        expect(ship.crates.length).toBe(PORT.minCrates)
        expect(ship.crates.length).toBe(PORT.maxCrates)
        for (const c of ship.crates) {
          expect(KNOWN_IDS.has(c.itemId)).toBe(true)
          // Cargo requests commercial goods only; raw factory materials are
          // never shipment items. `glass` is dual-typed (raw material AND
          // legacy crafted item) since the Milestone 3 supply-data pack, so
          // only ids that are exclusively materials are rejected here.
          expect(COMMERCIAL_IDS.has(c.itemId)).toBe(true)
          const pureMaterial = MATERIAL_IDS.includes(c.itemId as (typeof MATERIAL_IDS)[number]) && !ITEM_IDS.includes(c.itemId as (typeof ITEM_IDS)[number])
          expect(pureMaterial).toBe(false)
          expect(Number.isInteger(c.quantity) && c.quantity > 0).toBe(true)
          expect(c.rewardSimoleons).toBeGreaterThanOrEqual(0)
          expect(c.loaded).toBe(false)
        }
      }),
      RUNS,
    )
  })

  // Feature: buildit-parity-completion, Property 40: Loading a Crate is an all-or-nothing inventory transition
  // **Validates: Requirements 13.4, 13.5**
  it("Property 40: load deducts exactly the requirement, or rejects leaving inventory unchanged", () => {
    fc.assert(
      fc.property(arbShip, fc.nat({ max: 11 }), fc.integer({ min: -3, max: 6 }), (ship, idx, delta) => {
        const crate = ship.crates[idx % ship.crates.length]
        const held = Math.max(0, crate.quantity + delta)
        const inventory: Inventory = { [crate.itemId]: held }
        const snapshot = JSON.stringify(inventory)
        const res = loadCrate(ship, inventory, crate.id, 1000)
        if (held >= crate.quantity) {
          expect(res.ok).toBe(true)
          if (!res.ok) return
          expect(res.inventory[crate.itemId]).toBe(held - crate.quantity)
          expect(res.ship.crates.find((c) => c.id === crate.id)?.loaded).toBe(true)
        } else {
          expect(res.ok).toBe(false)
          if (res.ok) return
          expect(res.error.code).toBe("insufficient_input")
          if (res.error.code === "insufficient_input") expect(res.error.missing[crate.itemId]).toBe(crate.quantity - held)
          expect(JSON.stringify(inventory)).toBe(snapshot)
        }
      }),
      RUNS,
    )
  })

  // Feature: buildit-parity-completion, Property 41: Full and partial Cargo_Ship departure rewards
  // **Validates: Requirements 13.6, 13.7**
  it("Property 41: full load pays crates plus bonus; timeout pays only loaded crates", () => {
    fc.assert(
      fc.property(arbShip, fc.array(fc.boolean(), { minLength: 12, maxLength: 12 }), (ship, flags) => {
        // Full load via the engine.
        let cur: CargoShipState = ship
        const inv: Inventory = {}
        for (const c of ship.crates) inv[c.itemId] = (inv[c.itemId] ?? 0) + c.quantity
        let payout = 0
        for (const c of ship.crates) {
          const r = loadCrate(cur, inv, c.id, 5)
          expect(r.ok).toBe(true)
          if (!r.ok) return
          cur = r.ship
          Object.assign(inv, r.inventory)
          payout += r.reward
        }
        const sum = ship.crates.reduce((s, c) => s + c.rewardSimoleons, 0)
        expect(payout).toBe(sum + ship.bonusSimoleons)

        // Partial load then timeout.
        const crates = ship.crates.map((c, i) => ({ ...c, loaded: flags[i] }))
        const partial = { ...ship, crates }
        const settled = settleTimeout(partial, ship.departsAt + 1)
        const loadedSum = crates.filter((c) => c.loaded).reduce((s, c) => s + c.rewardSimoleons, 0)
        expect(settled.departed).toBe(true)
        if (crates.every((c) => c.loaded)) expect(settled.reward).toBe(loadedSum + ship.bonusSimoleons)
        else expect(settled.reward).toBe(loadedSum)
        expect(loadedReward(partial)).toBe(loadedSum)
        expect(PORT.minCrates).toBe(3)
      }),
      RUNS,
    )
  })
  it("allows a replacement request only before any Crate is loaded", () => {
    fc.assert(
      fc.property(arbShip, fc.array(fc.boolean(), { minLength: 3, maxLength: 3 }), (ship, flags) => {
        const crates = ship.crates.map((c, i) => ({ ...c, loaded: flags[i] }))
        const s = { ...ship, crates }
        expect(canRequestNewShip(s)).toBe(crates.every((c) => !c.loaded))
        expect(canRequestNewShip({ ...s, status: "departed" })).toBe(false)
        expect(canRequestNewShip(null)).toBe(false)
      }),
      RUNS,
    )
  })
  it("uses the sourced Cargo Ship Dock timings and a flat 10 City_Cash skip cost", () => {
    expect(PORT.shipDurationMs).toBe(18 * 3_600_000)
    expect(PORT.arrivalWaitMs).toBe(6 * 3_600_000)
    for (const ms of [1, 3_600_000, 6 * 3_600_000]) expect(skipCost(ms)).toBe(10)
  })
})
