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
import * as residentialCatalogue from "../lib/game/residential.catalogue"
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

/**
 * A reward object is "empty" when every field is absent, zero, an empty
 * string, or an empty object/array. Reward-bearing catalogue entries must
 * never silently resolve to an empty reward.
 */
export function isEmptyReward(r: unknown): boolean {
  if (r == null) return true
  if (typeof r !== "object" || Array.isArray(r)) return false
  return Object.values(r as Record<string, unknown>).every((v) => {
    if (v == null || v === 0 || v === "") return true
    if (Array.isArray(v)) return v.length === 0
    if (typeof v === "object") return Object.keys(v as object).length === 0
    return false
  })
}

/**
 * Provenance coverage for one generated snapshot: every `$provenance` key the
 * generator emits is required on disk, and every generated record must itself
 * satisfy the provenance rules. Removing a provenance record therefore fails
 * validation with `missing-provenance` even before the snapshot-freshness
 * check reports the file as out of sync.
 */
export function provenanceProblems(file: string, expected: unknown, disk: unknown): ValidationProblem[] {
  const problems: ValidationProblem[] = []
  const expectedProv = (expected as Record<string, unknown> | null | undefined)?.$provenance
  if (!expectedProv || typeof expectedProv !== "object") return problems
  for (const [key, p] of Object.entries(expectedProv as Record<string, GameDataProvenance>)) {
    checkProvenance(p, `${file}#${key}`, problems)
  }
  const diskProv = (disk as Record<string, unknown> | null | undefined)?.$provenance
  for (const key of Object.keys(expectedProv)) {
    if (!diskProv || typeof diskProv !== "object" || !(key in (diskProv as Record<string, unknown>))) {
      problems.push(problem("missing-provenance", `${file}: $provenance.${key} is missing`, file))
    }
  }
  return problems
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

  // Supply-data correction: there is no fixed per-item resident sale price.
  // Commercial recipe outputs must not carry one, and no runtime table may
  // reintroduce ITEM_SALE_PRICES.
  for (const [key, def] of Object.entries(config.ITEM_RECIPES)) {
    for (const r of def.recipes) {
      if ("residentSalePricePerUnit" in r || "residentSalePricePerUnit" in (r as object)) {
        problems.push(problem("reward-reference", `ITEM_RECIPES.${key}.${r.id}: residentSalePricePerUnit must not exist`))
      }
    }
  }
  if ("ITEM_SALE_PRICES" in config) {
    problems.push(problem("reward-reference", "ITEM_SALE_PRICES must not exist: resident sale prices are per-offer citizen deals"))
  }
  for (const id of Object.keys(config.SIMULATED_SIMULATED_RESOURCE_REFERENCE_PRICES)) {
    if (!MATERIAL_IDS.has(id) && !ITEM_IDS.has(id)) problems.push(problem("reward-reference", `SIMULATED_SIMULATED_RESOURCE_REFERENCE_PRICES.${id}: not a material/item id`))
  }
  for (const id of Object.keys(config.SIMULATED_RESOURCE_REFERENCE_PRICES)) {
    if (!RESOURCE_IDS.has(id)) problems.push(problem("reward-reference", `SIMULATED_RESOURCE_REFERENCE_PRICES.${id}: not a resource id`))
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
      if (isEmptyReward(reward)) problems.push(problem("empty-reward", `${where}: empty reward`))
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

  // Festival reward tiers only grant simoleons/cityCash and must be non-empty.
  for (const t of festivalCatalogue.FESTIVAL_REWARD_TIERS) {
    if (isEmptyReward(t.reward)) problems.push(problem("empty-reward", `FESTIVAL_REWARD_TIERS tier ${t.tier}: empty reward`))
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

  // VIP rewards: only simoleons/cityCash, and must be non-empty.
  for (const t of vipCatalogue.VIP_MONTHLY_TIERS) {
    if (isEmptyReward(t.reward)) problems.push(problem("empty-reward", `VIP tier ${t.threshold}: empty reward`))
    for (const [k, v] of Object.entries(t.reward)) {
      if (k !== "simoleons" && k !== "cityCash") problems.push(problem("reward-reference", `VIP tier ${t.threshold}: unknown reward key ${k}`))
      if (typeof v !== "number" || v < 0) problems.push(problem("reward-reference", `VIP tier ${t.threshold}: invalid ${k}`))
    }
  }

  // Epic projects: tier thresholds must be strictly increasing and token items must exist.
  {
    let prev = 0
    for (const t of epicCatalogue.EPIC_TIERS) {
      if (!isPosInt(t.pointsRequired) || t.pointsRequired <= prev) {
        problems.push(problem("invalid-unlock-level", `EPIC_TIERS.${t.id}: pointsRequired must increase`))
      }
      prev = t.pointsRequired
      if (!SPECIAL_ITEM_IDS.has(t.tokenItemId)) {
        problems.push(problem("reward-reference", `EPIC_TIERS.${t.id}: token item ${t.tokenItemId} is not a special item`))
      }
    }
    for (const spec of epicCatalogue.EPIC_CAPABLE_SPECIALIZATIONS) {
      if (!(spec in config.SPECIALIZATIONS)) problems.push(problem("invalid-region", `EPIC_CAPABLE_SPECIALIZATIONS: unknown specialization ${spec}`))
    }
    if (epicCatalogue.EPIC_TASK_QTY_MIN > epicCatalogue.EPIC_TASK_QTY_MAX) {
      problems.push(problem("recipe", "EPIC task quantity bounds are inverted"))
    }
    if (epicCatalogue.EPIC_TASK_POINTS_MIN > epicCatalogue.EPIC_TASK_POINTS_MAX) {
      problems.push(problem("recipe", "EPIC task points bounds are inverted"))
    }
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
    if (isEmptyReward(d.reward)) problems.push(problem("empty-reward", `AIRLINE_DESTINATIONS.${d.id}: empty reward`))
  }
  for (const [i, t] of massTransitCatalogue.TRAIN_PASS_TIERS.entries()) {
    if (isEmptyReward(t.reward)) problems.push(problem("empty-reward", `TRAIN_PASS_TIERS[${i}]: empty reward`))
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

  // OMEGA research recipes consume a real component and produce a random named item.
  const omegaIds = new Set([...omegaCatalogue.OMEGA_COMPONENTS, ...omegaCatalogue.OMEGA_RESEARCH_ITEMS].map((i) => i.id))
  const componentIds = new Set(omegaCatalogue.OMEGA_COMPONENTS.map((i) => i.id))
  for (const [key, r] of Object.entries(omegaCatalogue.OMEGA_RESEARCH_RECIPES)) {
    if (!componentIds.has(key)) problems.push(problem("reward-reference", `OMEGA_RESEARCH_RECIPES.${key}: unknown component`))
    if (!(r.durationSeconds > 0)) problems.push(problem("reward-reference", `OMEGA_RESEARCH_RECIPES.${key}: invalid duration`))
  }
  for (const l of omegaCatalogue.OMEGA_UPGRADE_LEVELS) {
    for (const [id, q] of Object.entries(l.components)) {
      if (!componentIds.has(id)) problems.push(problem("reward-reference", `OMEGA_UPGRADE_LEVELS.${l.level}: unknown component ${id}`))
      if (!(q > 0)) problems.push(problem("reward-reference", `OMEGA_UPGRADE_LEVELS.${l.level}: invalid component quantity`))
    }
    for (const [tier, q] of Object.entries(l.researchTiers)) {
      if (!(Number(tier) >= 1 && Number(tier) <= 3)) problems.push(problem("reward-reference", `OMEGA_UPGRADE_LEVELS.${l.level}: invalid research tier ${tier}`))
      if (q === undefined || !(q > 0)) problems.push(problem("reward-reference", `OMEGA_UPGRADE_LEVELS.${l.level}: invalid research quantity`))
    }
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
    if (isEmptyReward(d.rewards)) problems.push(problem("empty-reward", `DISASTER_CATALOGUE.${d.id}: empty rewards`))
    if (isEmptyReward(d.recoveryReward)) problems.push(problem("empty-reward", `DISASTER_CATALOGUE.${d.id}: empty recoveryReward`))
    if (!(d.rewards.vuPoints >= 0)) problems.push(problem("reward-reference", `DISASTER_CATALOGUE.${d.id}: invalid vuPoints`))
    if (!(d.cooldownMs >= 0)) problems.push(problem("reward-reference", `DISASTER_CATALOGUE.${d.id}: invalid cooldownMs`))
  }

  // ---------- residential catalogue ----------

  for (const [defId, zoneDef] of Object.entries(residentialCatalogue.RESIDENTIAL_DEFINITIONS)) {
    if (!zoneDef.name) problems.push(problem("missing-catalogue-entry", `RESIDENTIAL_DEFINITIONS.${defId}: empty name`))
    if (!["low", "medium", "high"].includes(zoneDef.serviceDemand)) {
      problems.push(problem("invalid-unlock-level", `RESIDENTIAL_DEFINITIONS.${defId}: invalid serviceDemand`))
    }
    const placeable = BUILDING_IDS.has(defId)
    if (placeable) {
      const bdef = config.BUILDING_BY_ID.get(defId)
      if (bdef?.category !== "housing") problems.push(problem("missing-catalogue-entry", `RESIDENTIAL_DEFINITIONS.${defId}: building ${defId} is not category housing`))
    }
    if (zoneDef.stages.length === 0) {
      problems.push(problem("missing-catalogue-entry", `RESIDENTIAL_DEFINITIONS.${defId}: no evolution stages`))
      continue
    }
    let maxCapacity = 0
    zoneDef.stages.forEach((s, i) => {
      const p = `RESIDENTIAL_DEFINITIONS.${defId}.stages[${i}]`
      if (s.stage !== i) problems.push(problem("missing-catalogue-entry", `${p}: stage index ${s.stage} != ${i}`))
      for (const id of Object.keys(s.materials)) {
        if (!MATERIAL_IDS.has(id) && !ITEM_IDS.has(id)) problems.push(problem("recipe", `${p}: material ${id} is not a material/item id`))
      }
      if (!(s.populationCapacity > 0)) problems.push(problem("missing-attribute", `${p}: invalid populationCapacity`))
      maxCapacity = Math.max(maxCapacity, s.populationCapacity)
      if (i > 0 && !(s.constructionSeconds > 0)) problems.push(problem("missing-attribute", `${p}: invalid constructionSeconds`))
      // Catalogue-only definitions (airport/regional gated types) may carry
      // unlockLevel 0 meaning "gated by something other than city level".
      if (placeable ? !isPosInt(s.unlockLevel) : s.unlockLevel < 0) {
        problems.push(problem("invalid-unlock-level", `${p}: invalid unlockLevel`))
      }
    })
    // Population must be non-decreasing across the evolution ladder.
    for (let i = 1; i < zoneDef.stages.length; i++) {
      if (zoneDef.stages[i].populationCapacity < zoneDef.stages[i - 1].populationCapacity) {
        problems.push(problem("missing-attribute", `RESIDENTIAL_DEFINITIONS.${defId}.stages[${i}]: populationCapacity decreases`))
      }
    }
    void maxCapacity
  }

  // ---------- building references for late-game catalogues ----------

  // The Airport is defined by its own catalogue (airport.catalogue.ts), not
  // BUILDINGS; only its identifier must be present and non-empty.
  if (!airportCatalogue.AIRPORT_BUILDING_ID) {
    problems.push(problem("missing-catalogue-entry", "AIRPORT_BUILDING_ID is empty"))
  }
  for (const [name, id] of [
    ["MAXIS_MANOR_BUILDING_ID", manorCatalogue.MAXIS_MANOR_BUILDING_ID],
    ["MAXIS_MANOR_REQUIRED_BUILDING", manorCatalogue.MAXIS_MANOR_REQUIRED_BUILDING],
  ] as const) {
    if (!BUILDING_IDS.has(id)) problems.push(problem("missing-catalogue-entry", `${name}: ${id} is not a building`))
  }
  if (manorCatalogue.MAXIS_MANOR_SIMCASH_COSTS.length === 0) {
    problems.push(problem("missing-catalogue-entry", "MAXIS_MANOR_SIMCASH_COSTS: empty cost table"))
  }
  for (const typeId of [
    omegaCatalogue.OMEGA_LAB_TYPE,
    omegaCatalogue.OMEGA_RESEARCH_CENTER_TYPE,
    omegaCatalogue.NEO_MALL_TYPE,
    omegaCatalogue.NEO_BANK_TYPE,
    omegaCatalogue.NEO_STORAGE_TYPE,
  ]) {
    if (!BUILDING_IDS.has(typeId)) problems.push(problem("missing-catalogue-entry", `OMEGA building type ${typeId} is not a building`))
  }
  for (const [id, steps] of Object.entries(festivalCatalogue.FESTIVAL_UPGRADES)) {
    if (!steps.length) problems.push(problem("missing-catalogue-entry", `FESTIVAL_UPGRADES.${id}: empty upgrade steps`))
    for (const step of steps) {
      for (const [mat, qty] of Object.entries(step.materials)) {
        // Festival upgrade costs use Cost, which allows raw resources as well
        // as storable materials/items.
        if (!RESOURCE_IDS.has(mat) && !MATERIAL_IDS.has(mat) && !ITEM_IDS.has(mat)) {
          problems.push(problem("recipe", `FESTIVAL_UPGRADES.${id}: material ${mat} is not a resource/material/item id`))
        }
        if (!isPosInt(qty)) problems.push(problem("recipe", `FESTIVAL_UPGRADES.${id}: ${mat} qty ${qty} invalid`))
      }
      if (!(step.tokens > 0)) problems.push(problem("missing-attribute", `FESTIVAL_UPGRADES.${id}: invalid token cost`))
    }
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
    // Provenance coverage: every emitted key must exist on disk and every
    // generated record must satisfy the provenance rules.
    problems.push(...provenanceProblems(f.file, f.data, disk))
  }

  return problems
}
