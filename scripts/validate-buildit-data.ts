import { existsSync, readFileSync } from "node:fs"
import { join } from "node:path"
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
import * as airportCatalogue from "../lib/game/airport.catalogue"
import * as epicCatalogue from "../lib/game/epicProjects.catalogue"
import * as manorCatalogue from "../lib/game/maxisManor.catalogue"
import { DELIVERY } from "../lib/game/railDispatch"
import { KNOWN_FALLBACKS } from "../components/building-models"
import { hasProvenanceEvidence, isVerifiedProvenance, type GameDataProvenance } from "../lib/game/dataProvenance"
import { builditDataFiles } from "./buildit-data"

// Validates the structured data files under data/buildit/ against the live
// catalogues and the provenance rules from the implementation plan:
//   - duplicate building ids
//   - missing building attributes
//   - missing recipe inputs
//   - invalid unlock levels
//   - invalid reward references
//   - invalid region references
//   - missing visual-model references
//   - values marked verified without provenance
//   - placeholder values incorrectly marked as original-game values
//   - data/buildit/*.json out of sync with the code catalogues

export interface ValidationProblem {
  /** data/buildit file the problem belongs to, when applicable. */
  file?: string
  /** Rule that failed. */
  check: string
  message: string
}

const problem = (check: string, message: string, file?: string): ValidationProblem => ({ check, message, file })

function isInt(n: unknown): n is number {
  return typeof n === "number" && Number.isInteger(n)
}

function isPosInt(n: unknown): n is number {
  return isInt(n) && (n as number) > 0
}

const RESOURCE_IDS = new Set<string>([...config.RESOURCES])
const MATERIAL_IDS = new Set<string>(config.MATERIAL_IDS)
const ITEM_IDS = new Set<string>(config.ITEM_IDS)
const SPECIAL_ITEM_IDS = new Set<string>(config.SPECIAL_ITEM_ID_LIST)
const BUILDING_IDS = new Set<string>(config.BUILDINGS.map((d) => d.id))
const CURRENCIES = new Set(["simoleons", "cityCash", "railTokens", "festivalTokens", "designCurrency", "regional"])
const REGION_IDS = new Set<string>([
  ...regionsCatalogue.OFFICIAL_REGIONS.map((r) => r.id),
  ...config.RETIRED_REGIONS.map((r) => r.id),
])
const VALID_CATEGORIES = new Set([
  "housing", "resource", "commercial", "industry", "utility", "service", "park", "storage", "road",
])

function validRewardResource(id: string): boolean {
  return RESOURCE_IDS.has(id) || MATERIAL_IDS.has(id) || ITEM_IDS.has(id) || SPECIAL_ITEM_IDS.has(id) || CURRENCIES.has(id)
}

function checkProvenance(prov: unknown, where: string, problems: ValidationProblem[]): void {
  if (!prov || typeof prov !== "object") {
    problems.push(problem("provenance", `${where}: missing $provenance record`))
    return
  }
  const p = prov as GameDataProvenance
  if (p.confidence === "verified" || p.confidence === "corroborated") {
    if (!isVerifiedProvenance(p)) problems.push(problem("provenance", `${where}: inconsistent confidence`))
    if (!hasProvenanceEvidence(p)) problems.push(problem("verified-without-provenance", `${where}: marked ${p.confidence} but carries no sourceUrl/captureId/observedGameVersion+observedAt`))
  }
  if (p.sourceType === "approximation" && p.confidence !== "unverified") {
    problems.push(problem("placeholder-marked-verified", `${where}: approximation sourceType with confidence ${p.confidence}`))
  }
  if (p.confidence === "unverified" && p.sourceType !== "approximation") {
    problems.push(problem("placeholder-marked-verified", `${where}: unverified confidence with sourceType ${p.sourceType}`))
  }
}

export function validateBuilditData(root: string = process.cwd()): ValidationProblem[] {
  const problems: ValidationProblem[] = []

  // ---------- catalogue checks ----------

  // Duplicate building ids.
  const seen = new Set<string>()
  for (const d of config.BUILDINGS) {
    if (seen.has(d.id)) problems.push(problem("duplicate-building-id", `duplicate building id ${d.id}`))
    seen.add(d.id)
    // Missing building attributes.
    if (!d.id || !d.name) problems.push(problem("missing-attribute", `${d.id || "(no id)"}: missing id/name`))
    if (!VALID_CATEGORIES.has(d.category)) problems.push(problem("missing-attribute", `${d.id}: invalid category ${d.category}`))
    if (!isPosInt(d.width) || !isPosInt(d.height)) problems.push(problem("missing-attribute", `${d.id}: invalid footprint ${d.width}x${d.height}`))
    if (!d.cost || typeof d.cost !== "object") problems.push(problem("missing-attribute", `${d.id}: missing cost`))
    if (typeof d.buildSeconds !== "number" || d.buildSeconds < 0) problems.push(problem("missing-attribute", `${d.id}: invalid buildSeconds ${d.buildSeconds}`))
    // Invalid unlock levels.
    if (!isPosInt(d.unlockLevel)) problems.push(problem("invalid-unlock-level", `${d.id}: unlockLevel ${d.unlockLevel} is not a positive integer`))
    if (d.unlockPopulation !== undefined && (!isInt(d.unlockPopulation) || d.unlockPopulation < 0)) {
      problems.push(problem("invalid-unlock-level", `${d.id}: unlockPopulation ${d.unlockPopulation} is invalid`))
    }
  }

  // Missing recipe inputs / invalid recipe references.
  for (const [key, def] of Object.entries(config.FACTORY_RECIPES)) {
    if (!def.buildingId || !BUILDING_IDS.has(def.buildingId)) problems.push(problem("recipe", `FACTORY_RECIPES.${key}: unknown buildingId ${def.buildingId}`))
    if (!def.recipes?.length) problems.push(problem("recipe", `FACTORY_RECIPES.${key}: no recipes`))
    for (const r of def.recipes ?? []) {
      if (!r.id) problems.push(problem("recipe", `FACTORY_RECIPES.${key}: recipe missing id`))
      if (!MATERIAL_IDS.has(r.output) && !ITEM_IDS.has(r.output)) problems.push(problem("recipe", `FACTORY_RECIPES.${key}.${r.id}: output ${r.output} is not a material/item id`))
      if (!isPosInt(r.outputQty)) problems.push(problem("recipe", `FACTORY_RECIPES.${key}.${r.id}: invalid outputQty`))
      if (!(r.durationSeconds > 0)) problems.push(problem("recipe", `FACTORY_RECIPES.${key}.${r.id}: invalid durationSeconds`))
      if (!isPosInt(r.unlockLevel)) problems.push(problem("invalid-unlock-level", `FACTORY_RECIPES.${key}.${r.id}: invalid unlockLevel`))
    }
    for (const u of def.upgrades ?? []) {
      if (!isPosInt(u.level)) problems.push(problem("invalid-unlock-level", `FACTORY_RECIPES.${key}: upgrade level ${u.level} invalid`))
    }
  }
  for (const [key, def] of Object.entries(config.ITEM_RECIPES)) {
    if (!def.buildingId || !BUILDING_IDS.has(def.buildingId)) problems.push(problem("recipe", `ITEM_RECIPES.${key}: unknown buildingId ${def.buildingId}`))
    if (!def.recipes?.length) problems.push(problem("recipe", `ITEM_RECIPES.${key}: no recipes`))
    for (const r of def.recipes ?? []) {
      if (!r.inputs || typeof r.inputs !== "object") {
        problems.push(problem("missing-recipe-inputs", `ITEM_RECIPES.${key}.${r.id}: inputs missing`))
      } else {
        for (const [inputId, qty] of Object.entries(r.inputs)) {
          if (!MATERIAL_IDS.has(inputId) && !ITEM_IDS.has(inputId)) problems.push(problem("recipe", `ITEM_RECIPES.${key}.${r.id}: input ${inputId} is not a material/item id`))
          if (!isPosInt(qty)) problems.push(problem("recipe", `ITEM_RECIPES.${key}.${r.id}: input ${inputId} qty ${qty} invalid`))
        }
      }
      if (!ITEM_IDS.has(r.output)) problems.push(problem("recipe", `ITEM_RECIPES.${key}.${r.id}: output ${r.output} is not an item id`))
      for (const [outId] of Object.entries(r.outputs ?? {})) {
        if (!ITEM_IDS.has(outId)) problems.push(problem("recipe", `ITEM_RECIPES.${key}.${r.id}: extra output ${outId} is not an item id`))
      }
      if (!isPosInt(r.outputQty)) problems.push(problem("recipe", `ITEM_RECIPES.${key}.${r.id}: invalid outputQty`))
      if (!(r.durationSeconds > 0)) problems.push(problem("recipe", `ITEM_RECIPES.${key}.${r.id}: invalid durationSeconds`))
      if (!isPosInt(r.unlockLevel)) problems.push(problem("invalid-unlock-level", `ITEM_RECIPES.${key}.${r.id}: invalid unlockLevel`))
    }
  }

  // Price tables only reference real ids.
  for (const [id, price] of Object.entries(config.ITEM_SALE_PRICES)) {
    if (!ITEM_IDS.has(id)) problems.push(problem("reward-reference", `ITEM_SALE_PRICES.${id}: not an item id`))
    if (typeof price !== "number" || price < 0) problems.push(problem("reward-reference", `ITEM_SALE_PRICES.${id}: invalid price`))
  }
  for (const id of Object.keys(config.TRADE_REFERENCE_PRICES)) {
    if (!MATERIAL_IDS.has(id) && !ITEM_IDS.has(id)) problems.push(problem("reward-reference", `TRADE_REFERENCE_PRICES.${id}: not a material/item id`))
  }
  for (const id of Object.keys(config.MARKET_REFERENCE_PRICES)) {
    if (!RESOURCE_IDS.has(id)) problems.push(problem("reward-reference", `MARKET_REFERENCE_PRICES.${id}: not a resource id`))
  }

  // ---------- reward references ----------

  const checkRewardMap = (where: string, items: Record<string, number> | undefined, allowed: Set<string>) => {
    for (const [id, qty] of Object.entries(items ?? {})) {
      if (!allowed.has(id)) problems.push(problem("reward-reference", `${where}: unknown item ${id}`))
      if (!isPosInt(qty)) problems.push(problem("reward-reference", `${where}: ${id} qty ${qty} invalid`))
    }
  }

  // Mayor's Pass rewards.
  for (const [track, tiers] of Object.entries(config.MAYORS_PASS_REWARDS)) {
    tiers.forEach((reward, i) => {
      const where = `MAYORS_PASS_REWARDS.${track}[${i + 1}]`
      checkRewardMap(where, reward.materials as Record<string, number> | undefined, MATERIAL_IDS)
      checkRewardMap(where, reward.specialItems as Record<string, number> | undefined, SPECIAL_ITEM_IDS)
      if (reward.seasonalBuilding && !BUILDING_IDS.has(reward.seasonalBuilding)) {
        problems.push(problem("reward-reference", `${where}: seasonalBuilding ${reward.seasonalBuilding} is not a building id`))
      }
      if (reward.decoration && !BUILDING_IDS.has(reward.decoration)) {
        problems.push(problem("reward-reference", `${where}: decoration ${reward.decoration} is not a building id`))
      }
    })
  }
  if (config.MAYORS_PASS_THRESHOLDS.length !== config.MAYORS_PASS.tiers) {
    problems.push(problem("reward-reference", `MAYORS_PASS_THRESHOLDS (${config.MAYORS_PASS_THRESHOLDS.length}) != MAYORS_PASS.tiers (${config.MAYORS_PASS.tiers})`))
  }

  // Festival reward tiers only grant simoleons/cityCash.
  for (const t of festivalCatalogue.FESTIVAL_REWARD_TIERS) {
    for (const [k, v] of Object.entries(t.reward)) {
      if (k !== "simoleons" && k !== "cityCash") problems.push(problem("reward-reference", `FESTIVAL_REWARD_TIERS tier ${t.tier}: unknown reward key ${k}`))
      if (typeof v !== "number" || v < 0) problems.push(problem("reward-reference", `FESTIVAL_REWARD_TIERS tier ${t.tier}: invalid ${k}`))
    }
  }

  // Contest assignments: unique ids, sane durations/targets, known reward kinds.
  const assignmentIds = new Set<string>()
  for (const a of contestCatalogue.ASSIGNMENT_CATALOGUE) {
    if (assignmentIds.has(a.id)) problems.push(problem("reward-reference", `duplicate assignment id ${a.id}`))
    assignmentIds.add(a.id)
    if (!(a.durationMs > 0)) problems.push(problem("reward-reference", `assignment ${a.id}: invalid durationMs`))
    if (!isPosInt(a.target)) problems.push(problem("reward-reference", `assignment ${a.id}: invalid target`))
    if (!isPosInt(a.points)) problems.push(problem("reward-reference", `assignment ${a.id}: invalid points`))
    for (const r of a.rewards) {
      if (r.kind !== "festivalTokens") problems.push(problem("reward-reference", `assignment ${a.id}: unknown reward kind ${r.kind}`))
      if (!isPosInt(r.amount)) problems.push(problem("reward-reference", `assignment ${a.id}: invalid token amount`))
    }
  }

  // VIP rewards: only simoleons/cityCash.
  for (const t of vipCatalogue.VIP_MONTHLY_TIERS) {
    for (const [k, v] of Object.entries(t.reward)) {
      if (k !== "simoleons" && k !== "cityCash") problems.push(problem("reward-reference", `VIP tier ${t.threshold}: unknown reward key ${k}`))
      if (typeof v !== "number" || v < 0) problems.push(problem("reward-reference", `VIP tier ${t.threshold}: invalid ${k}`))
    }
  }

  // Epic projects and airline destinations.
  for (const p of epicCatalogue.EPIC_PROJECTS) {
    if (!isPosInt(p.unlockLevel)) problems.push(problem("invalid-unlock-level", `EPIC_PROJECTS.${p.id}: invalid unlockLevel`))
    if (!p.stages?.length) problems.push(problem("recipe", `EPIC_PROJECTS.${p.id}: no stages`))
    for (const [si, s] of (p.stages ?? []).entries()) {
      for (const [itemId, qty] of Object.entries(s.materials)) {
        if (!validRewardResource(itemId)) problems.push(problem("reward-reference", `EPIC_PROJECTS.${p.id}.stage${si + 1}: unknown material ${itemId}`))
        if (qty < epicCatalogue.EPIC_MATERIAL_QTY_MIN || qty > epicCatalogue.EPIC_MATERIAL_QTY_MAX) {
          problems.push(problem("reward-reference", `EPIC_PROJECTS.${p.id}.stage${si + 1}: ${itemId} qty ${qty} out of range`))
        }
      }
    }
    if (!validRewardResource(p.reward.resource)) problems.push(problem("reward-reference", `EPIC_PROJECTS.${p.id}: reward resource ${p.reward.resource} unknown`))
    if (!isPosInt(p.reward.amount)) problems.push(problem("reward-reference", `EPIC_PROJECTS.${p.id}: invalid reward amount`))
  }
  const airlineIds = new Set<string>()
  for (const d of airportCatalogue.AIRLINE_DESTINATIONS) {
    if (airlineIds.has(d.id)) problems.push(problem("reward-reference", `duplicate airline id ${d.id}`))
    airlineIds.add(d.id)
    for (const [itemId, qty] of Object.entries(d.requirements)) {
      if (!ITEM_IDS.has(itemId) && !MATERIAL_IDS.has(itemId)) problems.push(problem("reward-reference", `AIRLINE_DESTINATIONS.${d.id}: requirement ${itemId} is not an item/material id`))
      if (!isPosInt(qty)) problems.push(problem("reward-reference", `AIRLINE_DESTINATIONS.${d.id}: ${itemId} qty ${qty} invalid`))
    }
    if (!(d.durationSeconds > 0)) problems.push(problem("reward-reference", `AIRLINE_DESTINATIONS.${d.id}: invalid durationSeconds`))
    if (!validRewardResource(d.reward.resource)) problems.push(problem("reward-reference", `AIRLINE_DESTINATIONS.${d.id}: reward resource ${d.reward.resource} unknown`))
    if (!isPosInt(d.reward.amount)) problems.push(problem("reward-reference", `AIRLINE_DESTINATIONS.${d.id}: invalid reward amount`))
  }

  // Train cars.
  const carIds = new Set<string>()
  for (const c of trainsCatalogue.TRAIN_CARS) {
    if (carIds.has(c.id)) problems.push(problem("reward-reference", `duplicate train car id ${c.id}`))
    carIds.add(c.id)
    if (c.kind !== "passenger" && c.kind !== "cargo") problems.push(problem("reward-reference", `TRAIN_CARS.${c.id}: invalid kind ${c.kind}`))
    if (!isPosInt(c.capacity) || c.capacity > 9999) problems.push(problem("reward-reference", `TRAIN_CARS.${c.id}: invalid capacity ${c.capacity}`))
    if (!isPosInt(c.price)) problems.push(problem("reward-reference", `TRAIN_CARS.${c.id}: invalid price ${c.price}`))
    if (!["simoleons", "cityCash", "railTokens"].includes(c.currencyId)) problems.push(problem("reward-reference", `TRAIN_CARS.${c.id}: invalid currency ${c.currencyId}`))
    if (c.unlock?.kind !== "rank" || !isPosInt(c.unlock.rank)) problems.push(problem("invalid-unlock-level", `TRAIN_CARS.${c.id}: invalid unlock ${JSON.stringify(c.unlock)}`))
  }
  // Mass Transit rank thresholds: positive, strictly increasing.
  let prevThreshold = 0
  for (const t of massTransitCatalogue.RANK_THRESHOLDS) {
    if (!isPosInt(t) || t <= prevThreshold) problems.push(problem("invalid-unlock-level", `RANK_THRESHOLDS: ${t} not a positive increasing threshold`))
    prevThreshold = t
  }
  if (massTransitCatalogue.MAX_RANK !== massTransitCatalogue.RANK_THRESHOLDS.length + 1) {
    problems.push(problem("invalid-unlock-level", `MAX_RANK ${massTransitCatalogue.MAX_RANK} inconsistent with ${massTransitCatalogue.RANK_THRESHOLDS.length} thresholds`))
  }
  if (!(DELIVERY.minSlots >= 1 && DELIVERY.maxSlots >= DELIVERY.minSlots && DELIVERY.maxSlots <= 6)) {
    problems.push(problem("reward-reference", `DELIVERY slot bounds ${DELIVERY.minSlots}..${DELIVERY.maxSlots} invalid`))
  }

  // OMEGA research recipes reference real components/items.
  const omegaIds = new Set([...omegaCatalogue.OMEGA_COMPONENTS, ...omegaCatalogue.OMEGA_RESEARCH_ITEMS].map((i) => i.id))
  for (const [key, r] of Object.entries(omegaCatalogue.OMEGA_RESEARCH_RECIPES)) {
    if (!omegaIds.has(r.outputId)) problems.push(problem("reward-reference", `OMEGA_RESEARCH_RECIPES.${key}: output ${r.outputId} unknown`))
    if (!(r.durationSeconds > 0)) problems.push(problem("reward-reference", `OMEGA_RESEARCH_RECIPES.${key}: invalid duration`))
  }
  for (const [key, seconds] of Object.entries(omegaCatalogue.OMEGA_LAB_DURATION_SECONDS)) {
    if (!omegaIds.has(key)) problems.push(problem("reward-reference", `OMEGA_LAB_DURATION_SECONDS.${key}: unknown item`))
    if (!(seconds > 0)) problems.push(problem("reward-reference", `OMEGA_LAB_DURATION_SECONDS.${key}: invalid duration`))
  }

  // Vu disasters.
  for (const d of vuCatalogue.DISASTER_CATALOGUE) {
    if (!isPosInt(d.requiredTowerLevel) || d.requiredTowerLevel > vuCatalogue.VU_MAX_LEVEL) {
      problems.push(problem("invalid-unlock-level", `DISASTER_CATALOGUE.${d.id}: requiredTowerLevel ${d.requiredTowerLevel} out of range`))
    }
    checkRewardMap(`DISASTER_CATALOGUE.${d.id}.requiredItems`, d.requiredItems as Record<string, number>, SPECIAL_ITEM_IDS)
    checkRewardMap(`DISASTER_CATALOGUE.${d.id}.rewards.items`, d.rewards.items as Record<string, number>, SPECIAL_ITEM_IDS)
    if (!(d.rewards.vuPoints >= 0)) problems.push(problem("reward-reference", `DISASTER_CATALOGUE.${d.id}: invalid vuPoints`))
    if (!(d.cooldownMs >= 0)) problems.push(problem("reward-reference", `DISASTER_CATALOGUE.${d.id}: invalid cooldownMs`))
  }

  // ---------- region references ----------

  for (const item of config.REGIONAL_STORE_ITEMS) {
    if (item.regionId && !REGION_IDS.has(item.regionId)) {
      problems.push(problem("region-reference", `REGIONAL_STORE_ITEMS.${item.id}: unknown regionId ${item.regionId}`))
    }
  }
  for (const [oldId, newId] of Object.entries(regionsCatalogue.RETIRED_REGION_MAP)) {
    if (newId !== null && !REGION_IDS.has(newId)) {
      problems.push(problem("region-reference", `RETIRED_REGION_MAP.${oldId}: maps to unknown region ${newId}`))
    }
    void oldId
  }
  for (const [hotspotId, regionId] of Object.entries(hotspotsCatalogue.HOT_SPOT_NATIVE_REGIONS)) {
    if (!REGION_IDS.has(regionId)) problems.push(problem("region-reference", `HOT_SPOT_NATIVE_REGIONS.${hotspotId}: unknown region ${regionId}`))
  }
  const regionOrders = new Set<number>()
  for (const r of regionsCatalogue.OFFICIAL_REGIONS) {
    if (regionOrders.has(r.order)) problems.push(problem("region-reference", `OFFICIAL_REGIONS.${r.id}: duplicate order ${r.order}`))
    regionOrders.add(r.order)
    const g = r.gate
    if (!g) {
      problems.push(problem("invalid-unlock-level", `OFFICIAL_REGIONS.${r.id}: missing gate`))
    } else if (g.kind === "capital_level" && !isPosInt(g.level)) {
      problems.push(problem("invalid-unlock-level", `OFFICIAL_REGIONS.${r.id}: invalid capital_level gate`))
    } else if (g.kind === "population" && !isPosInt(g.threshold)) {
      problems.push(problem("invalid-unlock-level", `OFFICIAL_REGIONS.${r.id}: invalid population gate`))
    } else if (g.kind !== "capital_level" && g.kind !== "population") {
      problems.push(problem("region-reference", `OFFICIAL_REGIONS.${r.id}: unknown gate kind ${(g as { kind: string }).kind}`))
    }
    if (!r.regionalGoods?.length) problems.push(problem("region-reference", `OFFICIAL_REGIONS.${r.id}: no regional goods`))
    for (const good of r.regionalGoods ?? []) {
      if (good.currencyId !== r.currency.id) problems.push(problem("region-reference", `OFFICIAL_REGIONS.${r.id}: good ${good.id} currencyId ${good.currencyId} != region currency ${r.currency.id}`))
      if (!isPosInt(good.price)) problems.push(problem("region-reference", `OFFICIAL_REGIONS.${r.id}: good ${good.id} invalid price`))
    }
  }
  for (const [regionId, def] of Object.entries(config.OFFICIAL_REGION_PRESENTATION)) {
    if (!REGION_IDS.has(regionId)) problems.push(problem("region-reference", `OFFICIAL_REGION_PRESENTATION.${regionId}: unknown region`))
    void def
  }

  // ---------- visual model references ----------
  // Every BUILDINGS id must resolve to a dedicated model or archetype (enforced
  // here as well as in components/building-models.test.ts).
  for (const id of KNOWN_FALLBACKS) {
    problems.push(problem("visual-model", `building ${id} has no model (KNOWN_FALLBACKS)`))
  }

  // ---------- data/buildit freshness + provenance ----------

  const files = builditDataFiles(root)
  for (const f of files) {
    const abs = join(root, f.file)
    if (!existsSync(abs)) {
      problems.push(problem("data-file", `${f.file}: missing (run BUILDIT_WRITE=1 vitest run scripts/buildit-data.gen.test.ts)`))
      continue
    }
    let disk: unknown
    try {
      disk = JSON.parse(readFileSync(abs, "utf8"))
    } catch (e) {
      problems.push(problem("data-file", `${f.file}: invalid JSON: ${(e as Error).message}`))
      continue
    }
    if (JSON.stringify(disk) !== JSON.stringify(f.data)) {
      problems.push(problem("data-file", `${f.file}: out of sync with code catalogues; regenerate`))
    }
    // Provenance rules on every $provenance entry.
    const prov = (disk as Record<string, unknown>).$provenance
    if (prov && typeof prov === "object") {
      for (const [key, p] of Object.entries(prov as Record<string, GameDataProvenance>)) {
        checkProvenance(p, `${f.file}#${key}`, problems)
      }
    }
  }

  return problems
}
