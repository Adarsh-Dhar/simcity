import * as config from "../lib/game/config"
import * as tuning from "../lib/game/tuning"
import * as regionsCatalogue from "../lib/game/regions.catalogue"
import * as trainsCatalogue from "../lib/game/trains.catalogue"
import * as massTransitCatalogue from "../lib/game/massTransit.catalogue"
import * as omegaCatalogue from "../lib/game/omega.catalogue"
import * as vuCatalogue from "../lib/game/vu.catalogue"
import * as contestCatalogue from "../lib/game/contest.catalogue"
import * as mayorsPassCatalogue from "../lib/game/mayorsPass.catalogue"
import * as festivalCatalogue from "../lib/game/festival.catalogue"
import * as vipCatalogue from "../lib/game/vip.catalogue"
import * as hotspotsCatalogue from "../lib/game/hotspots.catalogue"
import * as architectCatalogue from "../lib/game/architect.catalogue"
import * as airportCatalogue from "../lib/game/airport.catalogue"
import * as epicCatalogue from "../lib/game/epicProjects.catalogue"
import * as manorCatalogue from "../lib/game/maxisManor.catalogue"
import * as residentialCatalogue from "../lib/game/residential.catalogue"
import * as serviceLevelsCatalogue from "../lib/game/serviceLevels.catalogue"
import { DELIVERY } from "../lib/game/railDispatch"
import { CONTEST_WEEK_MS, CONTEST_EPOCH_MS, MIN_LEAGUE, MAX_LEAGUE } from "../lib/game/contest"
import { CITY_WARS_POINTS } from "../lib/game/cityWars"
import { UNVERIFIED_PROVENANCE, type GameDataProvenance } from "../lib/game/dataProvenance"
import { loadParityLedger } from "./parity-ledger"

// Builds the structured game-data documents under data/buildit/. The live
// catalogues in lib/game remain the runtime source until the definitions are
// moved into these files; the JSON snapshots exist so every value carries
// machine-readable provenance and can be validated independently.

export interface BuilditDataFile {
  /** Path relative to the repository root, e.g. "data/buildit/buildings.json". */
  file: string
  /** The JSON document (already plain data; Maps are converted to objects). */
  data: unknown
}

function plain<T>(value: T): T {
  if (typeof value === "function") throw new Error("buildit-data: function value is not serializable")
  if (value instanceof Map) return Object.fromEntries(value) as T
  if (Array.isArray(value)) return value.map(plain) as T
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {}
    for (const [k, v] of Object.entries(value)) out[k] = plain(v)
    return out as T
  }
  return value
}

function doc(entries: Record<string, unknown>, provenance: Record<string, GameDataProvenance>): Record<string, unknown> {
  return { $provenance: provenance, ...plain(entries) }
}

/** Provenance lookup for a named export; falls back to the ledger, then unverified. */
function namedProv(ledger: ReturnType<typeof loadParityLedger>, ...names: string[]): GameDataProvenance {
  for (const n of names) {
    const p = ledger.named.get(n)
    if (p) return p
  }
  return { ...UNVERIFIED_PROVENANCE }
}

function provMap(ledger: ReturnType<typeof loadParityLedger>, names: readonly string[]): Record<string, GameDataProvenance> {
  const out: Record<string, GameDataProvenance> = {}
  for (const n of names) out[n] = namedProv(ledger, n)
  return out
}

/**
 * Adds `prefix.<key>` (record) or `prefix[<index>]` (array) provenance entries
 * to `out` for every entry of a catalogue container. Every gameplay-data
 * entry gets a provenance path; entries without ledger evidence are emitted
 * as `unverified` rather than skipped, so the validator can require coverage.
 */
function addEntryProvs(
  ledger: ReturnType<typeof loadParityLedger>,
  out: Record<string, GameDataProvenance>,
  prefix: string,
  entries: Record<string, unknown> | readonly unknown[],
): void {
  if (Array.isArray(entries)) {
    entries.forEach((_, i) => {
      out[`${prefix}[${i}]`] = namedProv(ledger, `${prefix}[${i}]`)
    })
    return
  }
  for (const k of Object.keys(entries)) out[`${prefix}.${k}`] = namedProv(ledger, `${prefix}.${k}`)
}

/** Adds `prefix.<field>` provenance for each named field of one entry. */
function addFieldProvs(
  ledger: ReturnType<typeof loadParityLedger>,
  out: Record<string, GameDataProvenance>,
  prefix: string,
  fields: readonly string[],
): void {
  for (const f of fields) out[`${prefix}.${f}`] = namedProv(ledger, `${prefix}.${f}`)
}

export function builditDataFiles(root: string = process.cwd()): BuilditDataFile[] {
  const ledger = loadParityLedger(root)
  const b = config.BUILDINGS

  const files: BuilditDataFile[] = []

  // ---- buildings.json ----
  const buildingProvenance: Record<string, GameDataProvenance> = {}
  for (const def of b) {
    // Every gameplay attribute of every building gets a provenance path,
    // whether or not the parity ledger currently has a row for it.
    const attrs: readonly string[] = ["cost", "buildTime", "footprint", "unlockLevel"]
    const hasCapacity = (config.HOUSING_CAPACITY[def.id] ?? def.storageCapacity ?? def.service?.capacity) !== undefined
    for (const attr of hasCapacity ? [...attrs, "capacity"] : attrs) {
      buildingProvenance[`${def.id}.${attr}`] =
        ledger.buildingAttributes.get(`${def.id}.${attr}`) ?? namedProv(ledger, `${def.id}.${attr}`)
    }
  }
  files.push({
    file: "data/buildit/buildings.json",
    data: doc(
      {
        buildings: b,
        housingCapacity: config.HOUSING_CAPACITY,
      },
      buildingProvenance,
    ),
  })

  // ---- residential.json ----
  const residentialProv = provMap(ledger, ["HOUSING_CAPACITY", "HOUSING_UPGRADES", "RESIDENTIAL_DEFINITIONS", "RESIDENTIAL_SERVICE_DEMAND_UNITS", "RESIDENTIAL_ZONE_MOVE_COOLDOWN_MS", "RESIDENTIAL_PLAN_TTL_MS", "RESIDENTIAL_DEMAND_PROFILES"])
  addEntryProvs(ledger, residentialProv, "HOUSING_CAPACITY", config.HOUSING_CAPACITY)
  addEntryProvs(ledger, residentialProv, "HOUSING_UPGRADES", config.HOUSING_UPGRADES)
  for (const [id, zoneDef] of Object.entries(residentialCatalogue.RESIDENTIAL_DEFINITIONS)) {
    addFieldProvs(ledger, residentialProv, `RESIDENTIAL_DEFINITIONS.${id}`, ["name", "regionId", "unlockLevel", "serviceDemand", "taxPerResidentPerHour", "taxMultiplier"])
    zoneDef.stages.forEach((_, i) => {
      const p = `RESIDENTIAL_DEFINITIONS.${id}.stages[${i}]`
      addFieldProvs(ledger, residentialProv, p, ["buildingTypeId", "appearanceId", "materials", "simoleonCost", "constructionSeconds", "populationCapacity", "unlockLevel", "regionalStyleId"])
    })
  }
  // Demand profiles resolve provenance per definition: a definition-specific
  // ledger row wins (e.g. RESIDENTIAL_DEMAND_PROFILES.cozy_homes, unsourced),
  // otherwise the parent RESIDENTIAL_DEMAND_PROFILES row applies.
  for (const id of residentialCatalogue.RESIDENTIAL_DEFINITION_IDS) {
    residentialProv[`RESIDENTIAL_DEMAND_PROFILES.${id}`] = namedProv(ledger, `RESIDENTIAL_DEMAND_PROFILES.${id}`, "RESIDENTIAL_DEMAND_PROFILES")
  }
  residentialProv["RESIDENTIAL_ROSTER_RECONCILIATION"] = namedProv(ledger, "RESIDENTIAL_ROSTER_RECONCILIATION")
  addFieldProvs(ledger, residentialProv, "RESIDENTIAL_SERVICE_DEMAND_UNITS", ["low", "medium", "high"])
  files.push({
    file: "data/buildit/residential.json",
    data: doc(
      {
        housingCapacity: config.HOUSING_CAPACITY,
        housingUpgrades: config.HOUSING_UPGRADES,
        residentialDefinitions: residentialCatalogue.RESIDENTIAL_DEFINITIONS,
        residentialDefinitionIds: residentialCatalogue.RESIDENTIAL_DEFINITION_IDS,
        serviceDemandUnits: residentialCatalogue.RESIDENTIAL_SERVICE_DEMAND_UNITS,
        demandProfiles: residentialCatalogue.RESIDENTIAL_DEMAND_PROFILES,
        rosterReconciliation: residentialCatalogue.RESIDENTIAL_ROSTER_RECONCILIATION,
        moveCooldownMs: residentialCatalogue.RESIDENTIAL_ZONE_MOVE_COOLDOWN_MS,
        planTtlMs: residentialCatalogue.RESIDENTIAL_PLAN_TTL_MS,
      },
      residentialProv,
    ),
  })

  // ---- production.json ----
  const productionProv = provMap(ledger, ["FACTORY_RECIPES", "ITEM_RECIPES", "ITEM_SALE_PRICES", "SIMULATED_RESOURCE_REFERENCE_PRICES", "SIMULATED_SIMULATED_RESOURCE_REFERENCE_PRICES", "STORAGE", "STORAGE_EXPANSION"])
  addEntryProvs(ledger, productionProv, "RESOURCES", config.RESOURCES)
  addEntryProvs(ledger, productionProv, "MATERIAL_IDS", config.MATERIAL_IDS)
  addEntryProvs(ledger, productionProv, "ITEM_IDS", config.ITEM_IDS)
  for (const [key, def] of Object.entries(config.FACTORY_RECIPES)) {
    addFieldProvs(ledger, productionProv, `FACTORY_RECIPES.${key}`, ["buildingId", "name", "slots"])
    def.recipes.forEach((r, i) => {
      addFieldProvs(ledger, productionProv, `FACTORY_RECIPES.${key}.recipes[${i}]`, ["id", "output", "outputQty", "durationSeconds", "unlockLevel"])
      void r
    })
    def.upgrades.forEach((u) => {
      addFieldProvs(ledger, productionProv, `FACTORY_RECIPES.${key}.upgrades[${u.level}]`, ["level", "timeReduction", "extraSlots", "unlockLevel"])
    })
  }
  for (const [key, def] of Object.entries(config.ITEM_RECIPES)) {
    addFieldProvs(ledger, productionProv, `ITEM_RECIPES.${key}`, ["buildingId", "name", "slots"])
    def.recipes.forEach((r, i) => {
      addFieldProvs(ledger, productionProv, `ITEM_RECIPES.${key}.recipes[${i}]`, ["id", "inputs", "output", "outputs", "outputQty", "durationSeconds", "unlockLevel"])
      void r
    })
  }
  addEntryProvs(ledger, productionProv, "SIMULATED_RESOURCE_REFERENCE_PRICES", config.SIMULATED_RESOURCE_REFERENCE_PRICES)
  addEntryProvs(ledger, productionProv, "SIMULATED_SIMULATED_RESOURCE_REFERENCE_PRICES", config.SIMULATED_SIMULATED_RESOURCE_REFERENCE_PRICES)
  addEntryProvs(ledger, productionProv, "STORAGE", config.STORAGE)
  addEntryProvs(ledger, productionProv, "STORAGE_EXPANSION", config.STORAGE_EXPANSION)
  files.push({
    file: "data/buildit/production.json",
    data: doc(
      {
        resources: config.RESOURCES,
        materialIds: config.MATERIAL_IDS,
        itemIds: config.ITEM_IDS,
        factoryRecipes: config.FACTORY_RECIPES,
        itemRecipes: config.ITEM_RECIPES,
        marketReferencePrices: config.SIMULATED_RESOURCE_REFERENCE_PRICES,
        tradeReferencePrices: config.SIMULATED_SIMULATED_RESOURCE_REFERENCE_PRICES,
        storage: config.STORAGE,
        storageExpansion: config.STORAGE_EXPANSION,
      },
      productionProv,
    ),
  })

  // ---- services.json ----
  const servicesProv = provMap(ledger, ["SERVICE_NETWORKS", "SERVICE_PENALTIES", "ESSENTIAL_SERVICES", "SPECIALIZATION_CAPS", "SERVICE_LEVEL_DATA"])
  addEntryProvs(ledger, servicesProv, "SERVICE_NETWORKS", config.SERVICE_NETWORKS)
  addEntryProvs(ledger, servicesProv, "SERVICE_PENALTIES", config.SERVICE_PENALTIES)
  addEntryProvs(ledger, servicesProv, "ESSENTIAL_SERVICES", config.ESSENTIAL_SERVICES)
  addEntryProvs(ledger, servicesProv, "SPECIALIZATION_CAPS", config.SPECIALIZATION_CAPS)
  serviceLevelsCatalogue.SERVICE_LEVEL_DATA.forEach((d, i) => {
    addFieldProvs(ledger, servicesProv, `SERVICE_LEVEL_DATA[${i}]`, ["buildingId", "displayName", "maxLevel", "maxLevelSource", "source"])
  })
  files.push({
    file: "data/buildit/services.json",
    data: doc(
      {
        serviceNetworkIds: config.SERVICE_NETWORK_IDS,
        serviceNetworks: config.SERVICE_NETWORKS,
        servicePenalties: config.SERVICE_PENALTIES,
        essentialServices: config.ESSENTIAL_SERVICES,
        specializationCaps: config.SPECIALIZATION_CAPS,
        serviceLevelData: serviceLevelsCatalogue.SERVICE_LEVEL_DATA,
      },
      servicesProv,
    ),
  })

  // ---- specializations.json (incl. Hot Spots) ----
  const specProv = provMap(ledger, ["SPECIALIZATIONS", "WORSHIP_CATEGORIES", "HOT_SPOT_UPGRADE_COST_BY_LEVEL", "HOT_SPOT_BOOST_BY_LEVEL", "HOT_SPOT_AREA_BY_LEVEL", "HOT_SPOT_UPGRADE_POPULATION"])
  addEntryProvs(ledger, specProv, "SPECIALIZATIONS", config.SPECIALIZATIONS)
  addEntryProvs(ledger, specProv, "WORSHIP_CATEGORIES", config.WORSHIP_CATEGORIES)
  addEntryProvs(ledger, specProv, "HOT_SPOT_UPGRADE_COST_BY_LEVEL", hotspotsCatalogue.HOT_SPOT_UPGRADE_COST_BY_LEVEL)
  addEntryProvs(ledger, specProv, "HOT_SPOT_UPGRADE_COST_2X3_BY_LEVEL", hotspotsCatalogue.HOT_SPOT_UPGRADE_COST_2X3_BY_LEVEL)
  addEntryProvs(ledger, specProv, "HOT_SPOT_BOOST_BY_LEVEL", hotspotsCatalogue.HOT_SPOT_BOOST_BY_LEVEL)
  addEntryProvs(ledger, specProv, "HOT_SPOT_AREA_BY_LEVEL", hotspotsCatalogue.HOT_SPOT_AREA_BY_LEVEL)
  addEntryProvs(ledger, specProv, "HOT_SPOT_EPIC_POINTS_BY_LEVEL", hotspotsCatalogue.HOT_SPOT_EPIC_POINTS_BY_LEVEL)
  addEntryProvs(ledger, specProv, "HOT_SPOT_UPGRADE_POPULATION", hotspotsCatalogue.HOT_SPOT_UPGRADE_POPULATION)
  addEntryProvs(ledger, specProv, "HOT_SPOT_NATIVE_REGIONS", hotspotsCatalogue.HOT_SPOT_NATIVE_REGIONS)
  files.push({
    file: "data/buildit/specializations.json",
    data: doc(
      {
        specializations: config.SPECIALIZATIONS,
        worshipCategories: config.WORSHIP_CATEGORIES,
        hotSpots: {
          maxLevel: hotspotsCatalogue.HOT_SPOT_MAX_LEVEL,
          placementRule: hotspotsCatalogue.HOT_SPOT_PLACEMENT_RULE,
          upgradeCurrency: hotspotsCatalogue.HOT_SPOT_UPGRADE_CURRENCY,
          nativeRegions: hotspotsCatalogue.HOT_SPOT_NATIVE_REGIONS,
          upgradeCostByLevel: hotspotsCatalogue.HOT_SPOT_UPGRADE_COST_BY_LEVEL,
          upgradeCost2x3ByLevel: hotspotsCatalogue.HOT_SPOT_UPGRADE_COST_2X3_BY_LEVEL,
          boostByLevel: hotspotsCatalogue.HOT_SPOT_BOOST_BY_LEVEL,
          areaByLevel: hotspotsCatalogue.HOT_SPOT_AREA_BY_LEVEL,
          epicPointsByLevel: hotspotsCatalogue.HOT_SPOT_EPIC_POINTS_BY_LEVEL,
          upgradePopulation: hotspotsCatalogue.HOT_SPOT_UPGRADE_POPULATION,
        },
      },
      specProv,
    ),
  })

  // ---- progression.json ----
  const progressionProv = provMap(ledger, ["MAX_LEVEL", "LEVEL_XP_REQUIREMENTS", "XP_AWARDS", "LEVEL_REWARD", "CITY_CASH_REWARDS", "CURRENCY", "STARTING_CITY", "SPEEDUP"])
  addEntryProvs(ledger, progressionProv, "XP_AWARDS", config.XP_AWARDS)
  addEntryProvs(ledger, progressionProv, "LEVEL_REWARD", config.LEVEL_REWARD)
  addEntryProvs(ledger, progressionProv, "CITY_CASH_REWARDS", config.CITY_CASH_REWARDS)
  addEntryProvs(ledger, progressionProv, "CURRENCY", config.CURRENCY)
  addEntryProvs(ledger, progressionProv, "STARTING_CITY", config.STARTING_CITY)
  addEntryProvs(ledger, progressionProv, "SPEEDUP", config.SPEEDUP)
  files.push({
    file: "data/buildit/progression.json",
    data: doc(
      {
        maxLevel: config.MAX_LEVEL,
        levelXpRequirements: config.LEVEL_XP_REQUIREMENTS,
        xpAwards: config.XP_AWARDS,
        levelReward: config.LEVEL_REWARD,
        cityCashRewards: config.CITY_CASH_REWARDS,
        currency: config.CURRENCY,
        startingCity: config.STARTING_CITY,
        speedup: config.SPEEDUP,
      },
      progressionProv,
    ),
  })

  // ---- regions.json ----
  const regionsProv = provMap(ledger, ["OFFICIAL_REGIONS", "REGIONAL_STORE_ITEMS", "REGIONAL_GOOD_PRICE", "FIRST_REGION_CAPITAL_LEVEL", "REGION_POPULATION_MILESTONES", "RETIRED_REGIONS", "ALL_REGION_DEFS"])
  for (const r of regionsCatalogue.OFFICIAL_REGIONS) {
    addFieldProvs(ledger, regionsProv, `OFFICIAL_REGIONS.${r.id}`, ["id", "name", "order", "currency", "gate"])
    r.regionalGoods?.forEach((g) => {
      addFieldProvs(ledger, regionsProv, `OFFICIAL_REGIONS.${r.id}.regionalGoods.${g.id}`, ["id", "currencyId", "price"])
    })
  }
  addEntryProvs(ledger, regionsProv, "RETIRED_REGIONS", config.RETIRED_REGIONS)
  addEntryProvs(ledger, regionsProv, "RETIRED_REGION_MAP", regionsCatalogue.RETIRED_REGION_MAP)
  addEntryProvs(ledger, regionsProv, "ALL_REGION_DEFS", config.ALL_REGION_DEFS)
  addEntryProvs(ledger, regionsProv, "OFFICIAL_REGION_PRESENTATION", config.OFFICIAL_REGION_PRESENTATION)
  addEntryProvs(ledger, regionsProv, "REGIONAL_STORE_ITEMS", config.REGIONAL_STORE_ITEMS)
  files.push({
    file: "data/buildit/regions.json",
    data: doc(
      {
        officialRegions: regionsCatalogue.OFFICIAL_REGIONS,
        retiredRegions: config.RETIRED_REGIONS,
        retiredRegionMap: regionsCatalogue.RETIRED_REGION_MAP,
        allRegionDefs: config.ALL_REGION_DEFS,
        officialRegionPresentation: config.OFFICIAL_REGION_PRESENTATION,
        regionalStoreItems: config.REGIONAL_STORE_ITEMS,
        regionalGoodPrice: regionsCatalogue.OFFICIAL_REGIONS[0]?.regionalGoods[0]?.price ?? null,
        firstRegionCapitalLevel: tuning.FIRST_REGION_CAPITAL_LEVEL,
        regionPopulationMilestones: tuning.REGION_POPULATION_MILESTONES,
      },
      regionsProv,
    ),
  })

  // ---- trains.json ----
  const trainsProv = provMap(ledger, ["TRAINS", "STREETCARS", "TRAIN_CARS", "MAX_CARS_PER_TRAIN", "TRAIN_SHOP_TRAIN", "RANK_THRESHOLDS", "DELIVERY_AWARDS", "TRAIN_PASS_TIERS", "DELIVERY"])
  addEntryProvs(ledger, trainsProv, "TRAINS", tuning.TRAINS)
  addEntryProvs(ledger, trainsProv, "STREETCARS", tuning.STREETCARS)
  trainsCatalogue.TRAIN_CARS.forEach((c, i) => {
    addFieldProvs(ledger, trainsProv, `TRAIN_CARS[${i}]`, ["id", "kind", "capacity", "price", "currencyId", "unlock"])
    void c
  })
  addFieldProvs(ledger, trainsProv, "TRAIN_SHOP_TRAIN", ["id", "price", "currencyId", "unlock"])
  addEntryProvs(ledger, trainsProv, "RANK_THRESHOLDS", massTransitCatalogue.RANK_THRESHOLDS)
  addEntryProvs(ledger, trainsProv, "DELIVERY_AWARDS", massTransitCatalogue.DELIVERY_AWARDS)
  addEntryProvs(ledger, trainsProv, "TRAIN_PASS_TIERS", massTransitCatalogue.TRAIN_PASS_TIERS)
  addEntryProvs(ledger, trainsProv, "DELIVERY", DELIVERY)
  files.push({
    file: "data/buildit/trains.json",
    data: doc(
      {
        trains: tuning.TRAINS,
        streetcars: tuning.STREETCARS,
        trainCars: trainsCatalogue.TRAIN_CARS,
        maxCarsPerTrain: trainsCatalogue.MAX_CARS_PER_TRAIN,
        trainShopTrain: trainsCatalogue.TRAIN_SHOP_TRAIN,
        rankThresholds: massTransitCatalogue.RANK_THRESHOLDS,
        maxRank: massTransitCatalogue.MAX_RANK,
        deliveryAwards: massTransitCatalogue.DELIVERY_AWARDS,
        trainPassTiers: massTransitCatalogue.TRAIN_PASS_TIERS,
        delivery: DELIVERY,
      },
      trainsProv,
    ),
  })

  // ---- omega.json ----
  const omegaProv = provMap(ledger, ["OMEGA_COMPONENTS", "OMEGA_RESEARCH_ITEMS", "OMEGA_RESEARCH_RECIPES", "NEO_MALL_PRICE_FACTOR", "NEO_BANK_CAPACITY", "NEO_STORAGE_CAPACITY", "NEO_BANK_KEY_LIMIT", "SKY_BRIDGE_QUALIFYING_LEVEL", "SKY_BRIDGE_MAX_SPAN", "SKY_BRIDGE_COST", "SKY_BRIDGE_REFUND", "DRONES_PER_OMEGA_BUILDING", "DRONE_FLEET_MAX", "DRONE_RESPONSE_SECONDS"])
  addEntryProvs(ledger, omegaProv, "OMEGA_RESIDENTIAL_TYPES", omegaCatalogue.OMEGA_RESIDENTIAL_TYPES)
  addEntryProvs(ledger, omegaProv, "OMEGA_BUILDING_TYPES", omegaCatalogue.OMEGA_BUILDING_TYPES)
  omegaCatalogue.OMEGA_COMPONENTS.forEach((c, i) => addFieldProvs(ledger, omegaProv, `OMEGA_COMPONENTS[${i}]`, ["id", "name"]))
  omegaCatalogue.OMEGA_RESEARCH_ITEMS.forEach((c, i) => addFieldProvs(ledger, omegaProv, `OMEGA_RESEARCH_ITEMS[${i}]`, ["id", "name"]))
  omegaProv["OMEGA_LAB_PRODUCTION_COST"] = namedProv(ledger, "OMEGA_LAB_PRODUCTION_COST")
  for (const [key, seconds] of Object.entries(omegaCatalogue.OMEGA_LAB_DURATION_SECONDS)) {
    omegaProv[`OMEGA_LAB_DURATION_SECONDS.${key}`] = namedProv(ledger, `OMEGA_LAB_DURATION_SECONDS.${key}`)
    void seconds
  }
  for (const [key, r] of Object.entries(omegaCatalogue.OMEGA_RESEARCH_RECIPES)) {
    addFieldProvs(ledger, omegaProv, `OMEGA_RESEARCH_RECIPES.${key}`, ["durationSeconds"])
    void r
  }
  addEntryProvs(ledger, omegaProv, "OMEGA_UPGRADE_LEVELS", omegaCatalogue.OMEGA_UPGRADE_LEVELS)
  files.push({
    file: "data/buildit/omega.json",
    data: doc(
      {
        residentialTypes: omegaCatalogue.OMEGA_RESIDENTIAL_TYPES,
        labType: omegaCatalogue.OMEGA_LAB_TYPE,
        researchCenterType: omegaCatalogue.OMEGA_RESEARCH_CENTER_TYPE,
        neoMallType: omegaCatalogue.NEO_MALL_TYPE,
        neoBankType: omegaCatalogue.NEO_BANK_TYPE,
        neoStorageType: omegaCatalogue.NEO_STORAGE_TYPE,
        buildingTypes: omegaCatalogue.OMEGA_BUILDING_TYPES,
        neoMallPriceFactor: omegaCatalogue.NEO_MALL_PRICE_FACTOR,
        neoBankCapacity: omegaCatalogue.NEO_BANK_CAPACITY,
        neoStorageCapacity: omegaCatalogue.NEO_STORAGE_CAPACITY,
        neoBankKeyLimit: omegaCatalogue.NEO_BANK_KEY_LIMIT,
        components: omegaCatalogue.OMEGA_COMPONENTS,
        researchItems: omegaCatalogue.OMEGA_RESEARCH_ITEMS,
        labProductionCost: omegaCatalogue.OMEGA_LAB_PRODUCTION_COST,
        labSlots: omegaCatalogue.OMEGA_LAB_SLOTS,
        researchSlots: omegaCatalogue.OMEGA_RESEARCH_SLOTS,
        labDurationSeconds: omegaCatalogue.OMEGA_LAB_DURATION_SECONDS,
        researchRecipes: omegaCatalogue.OMEGA_RESEARCH_RECIPES,
        maxLevel: omegaCatalogue.OMEGA_MAX_LEVEL,
        upgradeLevels: omegaCatalogue.OMEGA_UPGRADE_LEVELS,
        skyBridgeQualifyingLevel: omegaCatalogue.SKY_BRIDGE_QUALIFYING_LEVEL,
        skyBridgeMaxSpan: omegaCatalogue.SKY_BRIDGE_MAX_SPAN,
        skyBridgeCost: omegaCatalogue.SKY_BRIDGE_COST,
        skyBridgeRefund: omegaCatalogue.SKY_BRIDGE_REFUND,
        dronesPerOmegaBuilding: omegaCatalogue.DRONES_PER_OMEGA_BUILDING,
        droneFleetMax: omegaCatalogue.DRONE_FLEET_MAX,
        droneResponseSeconds: omegaCatalogue.DRONE_RESPONSE_SECONDS,
      },
      omegaProv,
    ),
  })

  // ---- vu.json ----
  const vuProv = provMap(ledger, ["VU_TOWER", "DISASTER_CATALOGUE", "VU_DISASTER_IDS", "VU_UPGRADE_POINTS"])
  vuCatalogue.DISASTER_CATALOGUE.forEach((d, i) => {
    addFieldProvs(ledger, vuProv, `DISASTER_CATALOGUE[${i}]`, ["id", "family", "tier", "requiredItems", "requiredTowerLevel", "radius", "cooldownMs", "rewards", "recoveryReward", "recoveryLoop"])
    void d
  })
  addEntryProvs(ledger, vuProv, "VU_UPGRADE_POINTS", vuCatalogue.VU_UPGRADE_POINTS)
  addEntryProvs(ledger, vuProv, "VU_TOWER", tuning.VU_TOWER)
  files.push({
    file: "data/buildit/vu.json",
    data: doc(
      {
        vuTower: tuning.VU_TOWER,
        vuMaxLevel: vuCatalogue.VU_MAX_LEVEL,
        disasterCatalogue: vuCatalogue.DISASTER_CATALOGUE,
        disasterIds: vuCatalogue.VU_DISASTER_IDS,
        upgradePoints: vuCatalogue.VU_UPGRADE_POINTS,
      },
      vuProv,
    ),
  })

  // ---- contest.json ----
  const contestProv = provMap(ledger, ["CONTEST", "STANDARD_ASSIGNMENTS", "FESTIVAL_ASSIGNMENTS", "ASSIGNMENT_SLOTS", "STANDARD_CHOICES_PER_SLOT", "FESTIVAL_CHOICES_PER_SLOT", "STANDARD_REROLLS_PER_WEEK", "REROLL_COST_SIMOLEONS", "WEEKLY_CONTEST_POINT_CAP", "LEAGUE_REWARD_TABLE", "LEAGUE_PROMOTION_POSITIONS", "LEAGUE_DEMOTION_POSITIONS"])
  contestCatalogue.ASSIGNMENT_CATALOGUE.forEach((a, i) => {
    addFieldProvs(ledger, contestProv, `ASSIGNMENT_CATALOGUE[${i}]`, ["id", "name", "festival", "durationMs", "target", "points", "passPoints", "rewards", "qualifyingAction"])
    void a
  })
  addEntryProvs(ledger, contestProv, "LEAGUE_REWARD_TABLE", contestCatalogue.LEAGUE_REWARD_TABLE)
  addEntryProvs(ledger, contestProv, "LEAGUE_PROMOTION_POSITIONS", contestCatalogue.LEAGUE_PROMOTION_POSITIONS)
  addEntryProvs(ledger, contestProv, "LEAGUE_DEMOTION_POSITIONS", contestCatalogue.LEAGUE_DEMOTION_POSITIONS)
  addEntryProvs(ledger, contestProv, "CONTEST", tuning.CONTEST)
  files.push({
    file: "data/buildit/contest.json",
    data: doc(
      {
        contest: tuning.CONTEST,
        contestWeekMs: CONTEST_WEEK_MS,
        contestEpochMs: CONTEST_EPOCH_MS,
        minLeague: MIN_LEAGUE,
        maxLeague: MAX_LEAGUE,
        assignmentCatalogue: contestCatalogue.ASSIGNMENT_CATALOGUE,
        standardAssignments: contestCatalogue.STANDARD_ASSIGNMENTS,
        festivalAssignments: contestCatalogue.FESTIVAL_ASSIGNMENTS,
        assignmentSlots: contestCatalogue.ASSIGNMENT_SLOTS,
        standardChoicesPerSlot: contestCatalogue.STANDARD_CHOICES_PER_SLOT,
        festivalChoicesPerSlot: contestCatalogue.FESTIVAL_CHOICES_PER_SLOT,
        standardRerollsPerWeek: contestCatalogue.STANDARD_REROLLS_PER_WEEK,
        festivalRerollMultiplier: contestCatalogue.FESTIVAL_REROLL_MULTIPLIER,
        rerollCostSimoleons: contestCatalogue.REROLL_COST_SIMOLEONS,
        weeklyContestPointCap: contestCatalogue.WEEKLY_CONTEST_POINT_CAP,
        leagueGroupSize: contestCatalogue.LEAGUE_GROUP_SIZE,
        leaguePromotionPositions: contestCatalogue.LEAGUE_PROMOTION_POSITIONS,
        leagueDemotionPositions: contestCatalogue.LEAGUE_DEMOTION_POSITIONS,
        leagueRewardTable: contestCatalogue.LEAGUE_REWARD_TABLE,
        festivalAssignmentTokens: contestCatalogue.FESTIVAL_ASSIGNMENT_TOKENS,
      },
      contestProv,
    ),
  })

  // ---- mayors-pass.json ----
  const passProv = provMap(ledger, ["MAYORS_PASS", "MAYORS_PASS_THRESHOLDS", "MAYORS_PASS_REWARDS", "SEASON_CALENDAR", "PASS_WEEKLY_POINT_CAP"])
  config.PASS_TRACKS.forEach((track) => {
    config.MAYORS_PASS_REWARDS[track].forEach((reward, i) => {
      addEntryProvs(ledger, passProv, `MAYORS_PASS_REWARDS.${track}[${i}]`, reward as unknown as Record<string, unknown>)
    })
  })
  addEntryProvs(ledger, passProv, "MAYORS_PASS_THRESHOLDS", config.MAYORS_PASS_THRESHOLDS)
  addEntryProvs(ledger, passProv, "PASS_TRACKS", config.PASS_TRACKS)
  addEntryProvs(ledger, passProv, "SEASON_CALENDAR", mayorsPassCatalogue.SEASON_CALENDAR)
  addEntryProvs(ledger, passProv, "MAYORS_PASS", tuning.MAYORS_PASS)
  files.push({
    file: "data/buildit/mayors-pass.json",
    data: doc(
      {
        mayorsPass: tuning.MAYORS_PASS,
        passTracks: config.PASS_TRACKS,
        passThresholds: config.MAYORS_PASS_THRESHOLDS,
        passRewards: config.MAYORS_PASS_REWARDS,
        seasonCalendar: mayorsPassCatalogue.SEASON_CALENDAR,
        weeklyPointCap: mayorsPassCatalogue.PASS_WEEKLY_POINT_CAP,
        weekMs: mayorsPassCatalogue.PASS_WEEK_MS,
      },
      passProv,
    ),
  })

  // ---- festival.json ----
  const festivalProv = provMap(ledger, ["FESTIVAL_SEASON", "FESTIVAL_UPGRADES", "FESTIVAL_REWARD_TIERS", "FESTIVAL_SEASONAL_BUILDINGS"])
  festivalCatalogue.FESTIVAL_REWARD_TIERS.forEach((t, i) => {
    addEntryProvs(ledger, festivalProv, `FESTIVAL_REWARD_TIERS[${i}].reward`, t.reward)
    festivalProv[`FESTIVAL_REWARD_TIERS[${i}].threshold`] = namedProv(ledger, `FESTIVAL_REWARD_TIERS[${i}].threshold`)
  })
  for (const [id, steps] of Object.entries(festivalCatalogue.FESTIVAL_UPGRADES)) {
    addEntryProvs(ledger, festivalProv, `FESTIVAL_UPGRADES.${id}`, steps)
  }
  for (const [id, app] of Object.entries(festivalCatalogue.FESTIVAL_BASE_APPEARANCE)) {
    festivalProv[`FESTIVAL_BASE_APPEARANCE.${id}`] = namedProv(ledger, `FESTIVAL_BASE_APPEARANCE.${id}`)
    void app
  }
  festivalCatalogue.FESTIVAL_SEASONAL_BUILDINGS.forEach((d, i) => {
    addFieldProvs(ledger, festivalProv, `FESTIVAL_SEASONAL_BUILDINGS[${i}]`, ["id", "name", "category", "width", "height", "cost", "buildSeconds", "unlockLevel", "seasonal"])
    void d
  })
  festivalCatalogue.FESTIVAL_RENAMED_BUILDINGS.forEach((r, i) => {
    addEntryProvs(ledger, festivalProv, `FESTIVAL_RENAMED_BUILDINGS[${i}]`, r as unknown as Record<string, unknown>)
  })
  addEntryProvs(ledger, festivalProv, "FESTIVAL_SEASON", festivalCatalogue.FESTIVAL_SEASON)
  files.push({
    file: "data/buildit/festival.json",
    data: doc(
      {
        festivalSeason: festivalCatalogue.FESTIVAL_SEASON,
        festivalCountdownRefreshMs: festivalCatalogue.FESTIVAL_COUNTDOWN_REFRESH_MS,
        festivalTokenExpiry: festivalCatalogue.FESTIVAL_TOKEN_EXPIRY,
        serenityShoreId: festivalCatalogue.SERENITY_SHORE_ID,
        smallCanalId: festivalCatalogue.SMALL_CANAL_ID,
        renamedBuildings: festivalCatalogue.FESTIVAL_RENAMED_BUILDINGS,
        festivalMaxLevel: festivalCatalogue.FESTIVAL_MAX_LEVEL,
        festivalUpgrades: festivalCatalogue.FESTIVAL_UPGRADES,
        festivalBaseAppearance: festivalCatalogue.FESTIVAL_BASE_APPEARANCE,
        festivalRewardTiers: festivalCatalogue.FESTIVAL_REWARD_TIERS,
        seasonalBuildings: festivalCatalogue.FESTIVAL_SEASONAL_BUILDINGS,
      },
      festivalProv,
    ),
  })

  // ---- vip.json ----
  const vipProv = provMap(ledger, ["VIP_MONTHLY_TIERS", "VIP_PURCHASE_POINTS", "VIP_PERMANENT_CONVERSION_DIVISOR"])
  vipCatalogue.VIP_MONTHLY_TIERS.forEach((t, i) => {
    addEntryProvs(ledger, vipProv, `VIP_MONTHLY_TIERS[${i}].reward`, t.reward as unknown as Record<string, unknown>)
    vipProv[`VIP_MONTHLY_TIERS[${i}].threshold`] = namedProv(ledger, `VIP_MONTHLY_TIERS[${i}].threshold`)
  })
  addEntryProvs(ledger, vipProv, "VIP_PURCHASE_POINTS", vipCatalogue.VIP_PURCHASE_POINTS)
  files.push({
    file: "data/buildit/vip.json",
    data: doc(
      {
        monthlyTiers: vipCatalogue.VIP_MONTHLY_TIERS,
        purchasePoints: vipCatalogue.VIP_PURCHASE_POINTS,
        permanentConversionDivisor: vipCatalogue.VIP_PERMANENT_CONVERSION_DIVISOR,
      },
      vipProv,
    ),
  })

  // ---- city-wars.json ----
  const warsProv = provMap(ledger, ["CITY_WARS_CONFIG", "ATTACK_ACTIONS", "DISASTER_CARDS"])
  addEntryProvs(ledger, warsProv, "CITY_WARS_CONFIG", tuning.CITY_WARS_CONFIG as unknown as Record<string, unknown>)
  addEntryProvs(ledger, warsProv, "ATTACK_ACTIONS", tuning.ATTACK_ACTIONS)
  addEntryProvs(ledger, warsProv, "DISASTER_CARDS", tuning.DISASTER_CARDS)
  addEntryProvs(ledger, warsProv, "CITY_WARS_POINTS", CITY_WARS_POINTS)
  files.push({
    file: "data/buildit/city-wars.json",
    data: doc(
      {
        cityWarsConfig: tuning.CITY_WARS_CONFIG,
        attackActions: tuning.ATTACK_ACTIONS,
        disasterCards: tuning.DISASTER_CARDS,
        cityWarsPoints: CITY_WARS_POINTS,
      },
      warsProv,
    ),
  })

  // ---- port.json ----
  const portProv = provMap(ledger, ["PORT"])
  addEntryProvs(ledger, portProv, "PORT", tuning.PORT as unknown as Record<string, unknown>)
  files.push({
    file: "data/buildit/port.json",
    data: doc({ port: tuning.PORT }, portProv),
  })

  // ---- airport.json ----
  const airportProv = provMap(ledger, ["AIRPORT_BUILDING_ID", "AIRPORT_COST", "AIRPORT_BUILD_SECONDS", "AIRPORT_SKIP_PRICE_SIMCASH", "AIRPORT_UNLOCK_POPULATION", "AIRPORT_FOOTPRINT", "AIRPORT_JOBS", "AIRLINE_DESTINATIONS"])
  airportCatalogue.AIRLINE_DESTINATIONS.forEach((d, i) => {
    addFieldProvs(ledger, airportProv, `AIRLINE_DESTINATIONS[${i}]`, ["id", "name", "requirements", "durationSeconds", "reward"])
    void d
  })
  files.push({
    file: "data/buildit/airport.json",
    data: doc(
      {
        buildingId: airportCatalogue.AIRPORT_BUILDING_ID,
        cost: airportCatalogue.AIRPORT_COST,
        buildSeconds: airportCatalogue.AIRPORT_BUILD_SECONDS,
        skipPriceSimCash: airportCatalogue.AIRPORT_SKIP_PRICE_SIMCASH,
        unlockPopulation: airportCatalogue.AIRPORT_UNLOCK_POPULATION,
        footprint: airportCatalogue.AIRPORT_FOOTPRINT,
        jobs: airportCatalogue.AIRPORT_JOBS,
        airlineDestinations: airportCatalogue.AIRLINE_DESTINATIONS,
      },
      airportProv,
    ),
  })

  // ---- epic-projects.json ----
  const epicProv = provMap(ledger, [
    "EPIC_DEPARTMENT_UNLOCK_LEVEL",
    "EPIC_PROJECT_UNLOCK_LEVEL",
    "EPIC_PROJECT_DURATION_MS",
    "EPIC_POPULATION_MULTIPLIER",
    "EPIC_FIRST_START_COST",
    "EPIC_REPEAT_START_COST_STEP",
    "EPIC_COOLDOWN_MS",
    "EPIC_TOKEN_PERIOD_MS",
    "EPIC_CAPABLE_SPECIALIZATIONS",
    "EPIC_HAT_MOVE_COST_EARLY",
    "EPIC_HAT_MOVE_COST_LATE",
    "EPIC_HAT_MOVE_FULL_PRICE_MOVES",
    "EPIC_TASKS_PER_BUILDING",
    "EPIC_TASK_QTY_MIN",
    "EPIC_TASK_QTY_MAX",
    "EPIC_TASK_POINTS_MIN",
    "EPIC_TASK_POINTS_MAX",
    "EPIC_TIERS",
  ])
  epicCatalogue.EPIC_TIERS.forEach((t, i) => {
    addFieldProvs(ledger, epicProv, `EPIC_TIERS[${i}]`, ["id", "name", "pointsRequired", "tokenItemId"])
    void t
  })
  epicCatalogue.EPIC_CAPABLE_SPECIALIZATIONS.forEach((s) => {
    epicProv[`EPIC_CAPABLE_SPECIALIZATIONS.${s}`] = namedProv(ledger, `EPIC_CAPABLE_SPECIALIZATIONS.${s}`)
  })
  files.push({
    file: "data/buildit/epic-projects.json",
    data: doc(
      {
        departmentBuildingId: "epic_department",
        departmentUnlockLevel: epicCatalogue.EPIC_DEPARTMENT_UNLOCK_LEVEL,
        projectUnlockLevel: epicCatalogue.EPIC_PROJECT_UNLOCK_LEVEL,
        projectDurationMs: epicCatalogue.EPIC_PROJECT_DURATION_MS,
        populationMultiplier: epicCatalogue.EPIC_POPULATION_MULTIPLIER,
        firstStartCost: epicCatalogue.EPIC_FIRST_START_COST,
        repeatStartCostStep: epicCatalogue.EPIC_REPEAT_START_COST_STEP,
        cooldownMs: epicCatalogue.EPIC_COOLDOWN_MS,
        tokenPeriodMs: epicCatalogue.EPIC_TOKEN_PERIOD_MS,
        capableSpecializations: epicCatalogue.EPIC_CAPABLE_SPECIALIZATIONS,
        hatMoveCostEarly: epicCatalogue.EPIC_HAT_MOVE_COST_EARLY,
        hatMoveCostLate: epicCatalogue.EPIC_HAT_MOVE_COST_LATE,
        hatMoveFullPriceMoves: epicCatalogue.EPIC_HAT_MOVE_FULL_PRICE_MOVES,
        tasksPerBuilding: epicCatalogue.EPIC_TASKS_PER_BUILDING,
        taskQtyMin: epicCatalogue.EPIC_TASK_QTY_MIN,
        taskQtyMax: epicCatalogue.EPIC_TASK_QTY_MAX,
        taskPointsMin: epicCatalogue.EPIC_TASK_POINTS_MIN,
        taskPointsMax: epicCatalogue.EPIC_TASK_POINTS_MAX,
        tiers: epicCatalogue.EPIC_TIERS,
      },
      epicProv,
    ),
  })

  // ---- maxis-manor.json ----
  const manorProv = provMap(ledger, ["MAXIS_MANOR_BUILDING_ID", "MAXIS_MANOR_UNLOCK_LEVEL", "MAXIS_MANOR_REQUIRED_BUILDING", "MAXIS_MANOR_SIMCASH_COSTS", "MAXIS_MANOR_MAX_COUNT", "MAXIS_MANOR_RANGE", "MAXIS_MANOR_FOOTPRINT"])
  addEntryProvs(ledger, manorProv, "MAXIS_MANOR_SIMCASH_COSTS", manorCatalogue.MAXIS_MANOR_SIMCASH_COSTS)
  files.push({
    file: "data/buildit/maxis-manor.json",
    data: doc(
      {
        buildingId: manorCatalogue.MAXIS_MANOR_BUILDING_ID,
        unlockLevel: manorCatalogue.MAXIS_MANOR_UNLOCK_LEVEL,
        requiredBuilding: manorCatalogue.MAXIS_MANOR_REQUIRED_BUILDING,
        simCashCosts: manorCatalogue.MAXIS_MANOR_SIMCASH_COSTS,
        maxCount: manorCatalogue.MAXIS_MANOR_MAX_COUNT,
        range: manorCatalogue.MAXIS_MANOR_RANGE,
        footprint: manorCatalogue.MAXIS_MANOR_FOOTPRINT,
      },
      manorProv,
    ),
  })

  // ---- architect.json ----
  const architectProv = provMap(ledger, ["ARCHITECT_SLOT_COUNT", "ARCHITECT_ROTATION_MS", "ARCHITECT_POOL"])
  addEntryProvs(ledger, architectProv, "ARCHITECT_POOL", architectCatalogue.ARCHITECT_POOL)
  files.push({
    file: "data/buildit/architect.json",
    data: doc(
      {
        slotCount: architectCatalogue.ARCHITECT_SLOT_COUNT,
        rotationMs: architectCatalogue.ARCHITECT_ROTATION_MS,
        pool: architectCatalogue.ARCHITECT_POOL,
      },
      architectProv,
    ),
  })

  // ---- visual-assets.json ----
  files.push({
    file: "data/buildit/visual-assets.json",
    data: doc(
      {
        // Filled by the exporter test which can import the .tsx registry;
        // here we record the catalogue side only.
        buildingIds: b.map((d) => d.id),
        buildingCount: b.length,
      },
      provMap(ledger, ["BUILDING_MODEL_REGISTRY"]),
    ),
  })

  return files
}

