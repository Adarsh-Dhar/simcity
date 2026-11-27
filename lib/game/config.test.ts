// Config shape unit tests (task 15.8) — static balance-data invariants.
import { describe, expect, it } from "vitest"
import { seedDemoFixtures } from "../accounts"
import {
  ACHIEVEMENTS,
  BUILDINGS,
  CITY_CASH_REWARDS,
  EVENT_TEMPLATES,
  FACTORY_RECIPES,
  ITEM_RECIPES,
  MATERIAL_IDS,
  OBJECTIVE_TEMPLATES,
  PLOTS,
  PLOT_GRID,
  RESIDENTIAL_TIERS,
  RESIDENTIAL_TIER_ORDER,
  ROAD_TYPES,
  ROAD_TYPE_ORDER,
  SERVICE_NETWORKS,
  SERVICE_NETWORK_IDS,
  SPECIALIZATIONS,
  STORAGE,
  XP_AWARDS,
  COMPLAINT_TYPES,
} from "./config"
import { createInitialCity } from "./engine"

const sum = (o: Record<string, number | undefined>) => Object.values(o).reduce<number>((a, b) => a + (b ?? 0), 0)

describe("plots (Req 1.1, 1.8)", () => {
  const starting = PLOTS.filter((p) => p.startsUnlocked)
  const locked = PLOTS.filter((p) => !p.startsUnlocked).sort((a, b) => a.rank - b.rank)

  it("starts with exactly the 9 central plots unlocked", () => {
    expect(starting).toHaveLength(9)
    const cx0 = Math.floor((PLOT_GRID.width - 3) / 2)
    const cy0 = Math.floor((PLOT_GRID.height - 3) / 2)
    for (const p of starting) {
      expect(p.gx).toBeGreaterThanOrEqual(cx0)
      expect(p.gx).toBeLessThan(cx0 + 3)
      expect(p.gy).toBeGreaterThanOrEqual(cy0)
      expect(p.gy).toBeLessThan(cy0 + 3)
    }
    expect(createInitialCity("c", 0).unlockedPlots).toHaveLength(9)
  })

  it("expansion costs are positive integers, non-decreasing, and the first is strictly lowest", () => {
    expect(locked.length).toBeGreaterThan(1)
    let prev = 0
    for (const p of locked) {
      const entries = Object.entries(p.expansionCost)
      expect(entries.length).toBeGreaterThan(0)
      for (const [, q] of entries) {
        expect(Number.isInteger(q)).toBe(true)
        expect(q).toBeGreaterThan(0)
      }
      const total = sum(p.expansionCost)
      expect(total).toBeGreaterThanOrEqual(prev)
      prev = total
    }
    const first = sum(locked[0].expansionCost)
    for (const p of locked.slice(1)) expect(sum(p.expansionCost)).toBeGreaterThan(first)
  })

  it("every plot has an integer unlock level >= 1", () => {
    for (const p of PLOTS) {
      expect(Number.isInteger(p.unlockLevel)).toBe(true)
      expect(p.unlockLevel).toBeGreaterThanOrEqual(1)
    }
  })
})

describe("residential tiers (Req 2.11)", () => {
  it("defines low/medium/high with valid stages and tier fields", () => {
    for (const id of RESIDENTIAL_TIER_ORDER) {
      const t = RESIDENTIAL_TIERS[id]
      expect(t.stages.length).toBeGreaterThanOrEqual(1)
      expect(t.stages.length).toBeLessThanOrEqual(10)
      for (const s of t.stages) {
        expect(s.durationSeconds).toBeGreaterThanOrEqual(1)
        expect(s.durationSeconds).toBeLessThanOrEqual(604_800)
        expect(Object.keys(s.materials).length).toBeGreaterThan(0)
        for (const q of Object.values(s.materials)) {
          expect(Number.isInteger(q)).toBe(true)
          expect(q).toBeGreaterThanOrEqual(1)
        }
      }
      expect(t.residentCapacity).toBeGreaterThan(0)
      expect(t.taxPerResidentPerHour).toBeGreaterThan(0)
      expect(t.taxMultiplier).toBeGreaterThan(0)
      expect(Number.isInteger(t.unlockLevel)).toBe(true)
      expect(t.unlockLevel).toBeGreaterThanOrEqual(1)
    }
    expect(RESIDENTIAL_TIERS.low.unlockLevel).toBeLessThan(RESIDENTIAL_TIERS.medium.unlockLevel)
    expect(RESIDENTIAL_TIERS.medium.unlockLevel).toBeLessThan(RESIDENTIAL_TIERS.high.unlockLevel)
  })
})

describe("raw factories (Req 3.1, 3.2)", () => {
  it("defines the six raw factory types with 2..10 recipes each", () => {
    const outputs = Object.values(FACTORY_RECIPES).map((f) => f.recipes[0].output)
    expect([...outputs].sort()).toEqual([...MATERIAL_IDS].sort())
    for (const f of Object.values(FACTORY_RECIPES)) {
      expect(f.recipes.length).toBeGreaterThanOrEqual(2)
      expect(f.recipes.length).toBeLessThanOrEqual(10)
      expect(f.slots).toBeGreaterThanOrEqual(1)
      expect(f.slots).toBeLessThanOrEqual(6)
      for (const u of f.upgrades) expect(f.slots + u.extraSlots).toBeLessThanOrEqual(6)
    }
  })

  it("recipe quantities, durations and unlock levels are in range", () => {
    for (const f of Object.values(FACTORY_RECIPES)) {
      for (const r of f.recipes) {
        expect(Number.isInteger(r.outputQty)).toBe(true)
        expect(r.outputQty).toBeGreaterThanOrEqual(1)
        expect(r.outputQty).toBeLessThanOrEqual(99)
        expect(r.durationSeconds).toBeGreaterThanOrEqual(1)
        expect(r.durationSeconds).toBeLessThanOrEqual(86_400)
        expect(r.unlockLevel).toBeGreaterThanOrEqual(1)
      }
    }
  })
})

describe("commercial item recipes (Req 4.1, 4.10)", () => {
  const all = Object.values(ITEM_RECIPES).flatMap((c) => c.recipes.map((r) => ({ c, r })))

  it("every recipe has valid inputs, output, time, level and slots", () => {
    expect(Object.keys(ITEM_RECIPES).length).toBeGreaterThanOrEqual(1)
    for (const { c, r } of all) {
      expect(Object.keys(r.inputs).length).toBeGreaterThan(0)
      for (const q of Object.values(r.inputs)) {
        expect(Number.isInteger(q)).toBe(true)
        expect(q).toBeGreaterThanOrEqual(1)
      }
      expect(Number.isInteger(r.outputQty)).toBe(true)
      expect(r.outputQty).toBeGreaterThanOrEqual(1)
      expect(r.durationSeconds).toBeGreaterThanOrEqual(1)
      expect(r.durationSeconds).toBeLessThanOrEqual(86_400)
      expect(r.unlockLevel).toBeGreaterThanOrEqual(1)
      expect(c.slots).toBeGreaterThanOrEqual(1)
      expect(c.slots).toBeLessThanOrEqual(10)
    }
  })

  it("item recipe outputs cover every material used by building plan stages", () => {
    const outputs = new Set<string>(all.map(({ r }) => r.output))
    for (const tier of Object.values(RESIDENTIAL_TIERS)) {
      for (const s of tier.stages) {
        for (const m of Object.keys(s.materials)) expect(outputs.has(m), `missing recipe for ${m}`).toBe(true)
      }
    }
  })
})

describe("omega recipes (gap-closure Req 8.9, 8.16)", () => {
  const itemRecipes = Object.values(ITEM_RECIPES).flatMap((c) => c.recipes)
  const factoryRecipes = Object.values(FACTORY_RECIPES).flatMap((f) => f.recipes)

  it("omega_alloy and omega_crystal resolve through FACTORY_RECIPES with valid recipes", () => {
    for (const id of ["omega_alloy", "omega_crystal"] as const) {
      expect(MATERIAL_IDS).toContain(id)
      const matching = factoryRecipes.filter((r) => r.output === id)
      expect(matching.length, id).toBeGreaterThanOrEqual(1)
      for (const r of matching) {
        expect(Number.isInteger(r.outputQty)).toBe(true)
        expect(r.outputQty).toBeGreaterThanOrEqual(1)
        expect(r.durationSeconds).toBeGreaterThanOrEqual(1)
        expect(r.unlockLevel).toBeGreaterThanOrEqual(1)
      }
    }
  })

  it("omega_cell and omega_core resolve through ITEM_RECIPES with valid, craftable inputs", () => {
    const known = new Set<string>([...MATERIAL_IDS, ...itemRecipes.map((r) => r.output)])
    for (const id of ["omega_cell", "omega_core"] as const) {
      const matching = itemRecipes.filter((r) => r.output === id)
      expect(matching.length, id).toBeGreaterThanOrEqual(1)
      for (const r of matching) {
        expect(Object.keys(r.inputs).length).toBeGreaterThan(0)
        for (const [input, q] of Object.entries(r.inputs)) {
          expect(Number.isInteger(q)).toBe(true)
          expect(q as number).toBeGreaterThanOrEqual(1)
          expect(known.has(input), `unknown input ${input}`).toBe(true)
        }
        expect(r.unlockLevel).toBeGreaterThanOrEqual(1)
      }
    }
  })

  it("omega producers are future-only buildings", () => {
    for (const id of ["omega_alloy_factory", "omega_crystal_factory", "omega_workshop"]) {
      expect(BUILDINGS.find((b) => b.id === id)?.futureOnly, id).toBe(true)
    }
  })
})

describe("storage (Req 5.9)", () => {
  it("starting capacity covers the starting inventory", () => {
    const city = createInitialCity("c", 0)
    expect(sum(city.inventory as Record<string, number>)).toBeLessThanOrEqual(city.warehouseCapacity)
    expect(sum(STORAGE.startingMaterials as Record<string, number>)).toBeLessThanOrEqual(STORAGE.startingCapacity)
  })
})

describe("service networks (Req 6.1)", () => {
  it("every network has at least one fully specified building", () => {
    expect(Object.keys(SERVICE_NETWORKS).sort()).toEqual([...SERVICE_NETWORK_IDS].sort())
    for (const id of SERVICE_NETWORK_IDS) {
      const net = SERVICE_NETWORKS[id]
      expect(net.buildings.length).toBeGreaterThanOrEqual(1)
      for (const b of net.buildings) {
        expect(b.cost).toBeGreaterThan(0)
        expect(b.unlockLevel).toBeGreaterThanOrEqual(1)
        expect(b.maintenancePerHour).toBeGreaterThan(0)
        expect(b.capacity).toBeGreaterThan(0)
        expect(b.range).toBeGreaterThan(0)
      }
    }
  })
})

describe("specializations (Req 7.1, 7.6)", () => {
  it("defines the six specializations with valid thresholds and 1..20 buildings", () => {
    expect(Object.keys(SPECIALIZATIONS).sort()).toEqual(
      ["education", "entertainment", "gambling", "hot_spots", "landmarks", "parks", "transportation", "worship"].sort(),
    )
    for (const s of Object.values(SPECIALIZATIONS)) {
      expect(Number.isInteger(s.unlockPopulation)).toBe(true)
      expect(s.unlockPopulation).toBeGreaterThanOrEqual(1)
      expect(s.unlockPopulation).toBeLessThanOrEqual(1_000_000)
      expect(s.buildings.length).toBeGreaterThanOrEqual(1)
      expect(s.buildings.length).toBeLessThanOrEqual(20)
    }
  })

  it("has 8 specializations with >= 6 buildings, 7 worship categories x >= 2, and >= 6 hot spots (Req 11.1, 11.2, 11.4)", () => {
    expect(Object.keys(SPECIALIZATIONS)).toHaveLength(8)
    for (const s of Object.values(SPECIALIZATIONS)) expect(s.buildings.length).toBeGreaterThanOrEqual(6)
    const cats = new Map<string, number>()
    for (const b of SPECIALIZATIONS.worship.buildings) cats.set(b.worshipCategory!, (cats.get(b.worshipCategory!) ?? 0) + 1)
    expect(cats.size).toBe(7)
    for (const n of cats.values()) expect(n).toBeGreaterThanOrEqual(2)
    expect(SPECIALIZATIONS.hot_spots.buildings.length).toBeGreaterThanOrEqual(6)
  })

  it("each building defines level, cost, time, bonus and radius in range", () => {
    for (const s of Object.values(SPECIALIZATIONS)) {
      for (const b of s.buildings) {
        expect(b.unlockLevel).toBeGreaterThanOrEqual(1)
        expect(b.cost).toBeGreaterThan(0)
        expect(b.buildSeconds).toBeGreaterThan(0)
        expect(["happiness", "taxMultiplier", "populationCapacity"]).toContain(b.bonusType)
        expect(b.bonusValue).toBeGreaterThan(0)
        expect(b.radius).toBeGreaterThanOrEqual(0)
        expect(b.radius).toBeLessThanOrEqual(24)
        if (b.trafficReduction !== undefined) {
          expect(b.trafficReduction).toBeGreaterThanOrEqual(0)
          expect(b.trafficReduction).toBeLessThanOrEqual(1)
        }
      }
    }
  })
})

describe("complaint types (Req 8.3)", () => {
  it("defines the 11 complaint types each with a fix category and icon", () => {
    const types = Object.keys(COMPLAINT_TYPES)
    expect(types).toHaveLength(11)
    for (const t of Object.values(COMPLAINT_TYPES)) {
      expect(t.fixCategory).toBeTruthy()
      expect(t.icon).toBeTruthy()
    }
  })
})

describe("road types (Req 10.2, 11.12)", () => {
  it("capacity ordering: avenue > street > dirt, highway >= avenue", () => {
    expect(ROAD_TYPES.avenue.trafficCapacity).toBeGreaterThan(ROAD_TYPES.street.trafficCapacity)
    expect(ROAD_TYPES.street.trafficCapacity).toBeGreaterThan(ROAD_TYPES.dirt.trafficCapacity)
    expect(ROAD_TYPES.highway.trafficCapacity).toBeGreaterThanOrEqual(ROAD_TYPES.avenue.trafficCapacity)
  })

  it("defines all four road types with cost, unlock level and refund fraction", () => {
    expect([...ROAD_TYPE_ORDER]).toEqual(["dirt", "street", "avenue", "highway"])
    for (const id of ROAD_TYPE_ORDER) {
      const r = ROAD_TYPES[id]
      expect(r.cost).toBeGreaterThan(0)
      expect(r.trafficCapacity).toBeGreaterThan(0)
      expect(r.unlockLevel).toBeGreaterThanOrEqual(1)
      expect(r.bulldozeRefundFraction).toBeGreaterThan(0)
      expect(r.bulldozeRefundFraction).toBeLessThan(1)
    }
  })
})

describe("unlock levels and XP (Req 14.4, 14.5, 14.11)", () => {
  const isLevel = (n: number) => Number.isInteger(n) && n >= 1

  it("every building, recipe, plot and road type has an integer unlock level >= 1", () => {
    for (const b of BUILDINGS) expect(isLevel(b.unlockLevel), b.id).toBe(true)
    for (const f of Object.values(FACTORY_RECIPES)) for (const r of f.recipes) expect(isLevel(r.unlockLevel), r.id).toBe(true)
    for (const c of Object.values(ITEM_RECIPES)) for (const r of c.recipes) expect(isLevel(r.unlockLevel), r.id).toBe(true)
    for (const p of PLOTS) expect(isLevel(p.unlockLevel), p.id).toBe(true)
    for (const r of Object.values(ROAD_TYPES)) expect(isLevel(r.unlockLevel), r.id).toBe(true)
  })

  it("every specialization has an integer population threshold >= 0", () => {
    for (const s of Object.values(SPECIALIZATIONS)) {
      expect(Number.isInteger(s.unlockPopulation)).toBe(true)
      expect(s.unlockPopulation).toBeGreaterThanOrEqual(0)
    }
  })

  it("XP awards are non-negative integers", () => {
    for (const k of ["buildingComplete", "jobCollect", "objectiveClaim"] as const) {
      expect(Number.isInteger(XP_AWARDS[k])).toBe(true)
      expect(XP_AWARDS[k]).toBeGreaterThanOrEqual(0)
    }
    expect(CITY_CASH_REWARDS.levelUp).toBeGreaterThanOrEqual(0)
  })

  it("has a daily objective for deliver, craft, trade and plot unlock", () => {
    const kinds = new Set(OBJECTIVE_TEMPLATES.map((o) => o.kind))
    for (const k of ["deliver_material", "craft_item", "complete_trade", "unlock_plot"] as const) expect(kinds.has(k), k).toBe(true)
  })
})

describe("achievements (Req 15.1, 15.2)", () => {
  it("each achievement has 1..5 strictly increasing integer tiers and one non-negative integer reward per tier", () => {
    for (const a of ACHIEVEMENTS) {
      expect(a.name).toBeTruthy()
      expect(a.tiers.length).toBeGreaterThanOrEqual(1)
      expect(a.tiers.length).toBeLessThanOrEqual(5)
      a.tiers.forEach((t, i) => {
        expect(Number.isInteger(t)).toBe(true)
        if (i > 0) expect(t).toBeGreaterThan(a.tiers[i - 1])
      })
      expect(a.rewards).toHaveLength(a.tiers.length)
      for (const r of a.rewards) {
        const nums = [r.simoleons, r.cityCash, r.xp, ...Object.values(r.specialItems ?? {})]
        for (const n of nums) if (n !== undefined) expect(Number.isInteger(n) && n >= 0).toBe(true)
      }
    }
  })

  it("covers the six required metrics", () => {
    const metrics = new Set(ACHIEVEMENTS.map((a) => a.metric))
    for (const m of ["population", "buildings_placed", "items_crafted", "trades_completed", "roads_built", "plots_unlocked"]) {
      expect(metrics.has(m as never), m).toBe(true)
    }
  })
})

describe("event templates (Req 16.1)", () => {
  it("durations, task counts and targets are in range with a reward", () => {
    expect(EVENT_TEMPLATES.length).toBeGreaterThanOrEqual(1)
    for (const e of EVENT_TEMPLATES) {
      expect(e.durationHours).toBeGreaterThanOrEqual(1)
      expect(e.durationHours).toBeLessThanOrEqual(336)
      expect(e.tasks.length).toBeGreaterThanOrEqual(1)
      expect(e.tasks.length).toBeLessThanOrEqual(10)
      for (const t of e.tasks) {
        expect(Number.isInteger(t.target)).toBe(true)
        expect(t.target).toBeGreaterThanOrEqual(1)
        expect(t.target).toBeLessThanOrEqual(100_000)
      }
      const r = e.reward
      expect((r.simoleons ?? 0) + (r.cityCash ?? 0) + sum(r.specialItems ?? {})).toBeGreaterThan(0)
    }
  })
})

describe("demo account fixtures (Req 17.10)", () => {
  const now = 1_700_000_000_000
  const city = seedDemoFixtures(createInitialCity("demo", now), now)
  const demo = city.buildings.filter((b) => b.id.startsWith("demo-"))

  it("seeds a plan zone, complaint zone, abandoned zone, factory job, shop job, depot listing and event", () => {
    expect(demo.some((b) => b.plan && b.status === "under_construction")).toBe(true)
    expect(demo.some((b) => b.complaints?.length && !b.abandoned)).toBe(true)
    expect(demo.some((b) => b.abandoned)).toBe(true)
    expect(demo.some((b) => b.type in FACTORY_RECIPES && b.jobs.length > 0)).toBe(true)
    expect(demo.some((b) => b.type in ITEM_RECIPES && b.jobs.length > 0)).toBe(true)
    expect(city.tradeListings.length).toBeGreaterThan(0)
    expect(city.event).not.toBeNull()
    expect(city.achievements.ach_population).toBeDefined()
  })

  it("is idempotent", () => {
    expect(seedDemoFixtures(city, now)).toBe(city)
  })

  it("places every fixture building on an unlocked plot", () => {
    const unlocked = new Set(city.unlockedPlots)
    expect(unlocked.size).toBe(9)
    const plotOf = (x: number, y: number) => PLOTS.find((p) => p.gx === Math.floor(x / 8) && p.gy === Math.floor(y / 8))!.id
    for (const b of demo) expect(unlocked.has(plotOf(b.x, b.y)), b.id).toBe(true)
  })
})
