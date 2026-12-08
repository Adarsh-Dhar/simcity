import { z } from "zod"
import {
  BUILDINGS,
  FACTORY_RECIPES,
  ITEM_RECIPES,
  PLOTS,
  RESOURCES,
  ROAD_TYPE_ORDER,
  SPECIAL_ITEM_IDS,
  STORABLE_IDS,
} from "../game/config"
import type { ActionResult, CityState } from "../game/types"
import * as engine from "../game/engine"
import * as trade from "../game/trade"
import { claimAchievementTier } from "../game/achievements"
import { claimEventReward } from "../game/events"
import { completeCitizenDeal, declineCitizenDeal, refreshCargoAndDeals } from "../game/shipments"
import { exportRegionalGood } from "../game/regions"
import { loadExportHqCell, refreshExportHq } from "../game/exportHQ"
import { upgradeHotSpot } from "../game/hotspots"
import { buyTrain, purchaseTrainCar, setTrainConfig } from "../game/trains"
import { dispatchTrain } from "../game/railDispatch"
import { claimTrainPassTier } from "../game/massTransit"
import { collectNeoBank, placeOmegaBuilding, sellToNeoMall, startLabProduction, startResearch, upgradeOmegaBuilding } from "../game/omega"
import { OMEGA_BUILDING_TYPES } from "../game/omega.catalogue"
import { requestSkyBridge } from "../game/omegaServices"
import { acceptOmegaAdvisorOffer, declineOmegaAdvisorOffer, refreshOmegaAdvisors } from "../game/omegaAdvisors"
import { claimFestivalTier, upgradeFestivalBuilding } from "../game/festival"
import { repairBuilding, setDisastersEnabled } from "../game/disasters"
import { VU_DISASTER_IDS } from "../game/vu.catalogue"
import { completeRecoveryAction, launchVuDisaster, upgradeVuTower } from "../game/vu"
import type { VuDisasterType } from "../game/vu"
import { CAPITAL_REGION_ID, TIME_SETTING_MAX, setRegionTimeOfDay, setTimeOfDay } from "../game/lighting"
import { ARCHITECT_POOL, buyArchitectOffer } from "../game/architect"
import { chooseEconomicFocus, municipalTrade, startTech } from "../game/economy"
import { FOCUS_IDS, TECH_IDS } from "../game/economy.catalogue"

/**
 * Zod schemas and Engine dispatch for `POST /api/city/action` (Req 7.1, 9.3,
 * 10.6). Valid ids are derived from `lib/game/config.ts`, so there is no
 * second list to maintain. Every object is strict: a request that carries a
 * balance, quantity override or system price field is rejected, and the only
 * client-supplied time-like keys (see `TIMESTAMP_KEYS`) are dropped before
 * validation so the server always uses Server_Time (Req 9.3).
 */

/** Keys a client might send as a timestamp. They are removed, never used. */
export const TIMESTAMP_KEYS = ["now", "at", "timestamp", "clientTime", "clientTimestamp", "time"] as const

/** Removes client timestamps from the envelope and its payload. */
export function stripClientTimestamps(raw: unknown): unknown {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return raw
  const out: Record<string, unknown> = { ...(raw as Record<string, unknown>) }
  for (const k of TIMESTAMP_KEYS) delete out[k]
  const payload = out.payload
  if (payload && typeof payload === "object" && !Array.isArray(payload)) {
    const p: Record<string, unknown> = { ...(payload as Record<string, unknown>) }
    for (const k of TIMESTAMP_KEYS) delete p[k]
    out.payload = p
  }
  return out
}

function ids(values: readonly string[]): [string, ...string[]] {
  return values as unknown as [string, ...string[]]
}

const buildingType = z.enum(ids(BUILDINGS.map((b) => b.id)))
const plotId = z.enum(ids(PLOTS.map((p) => p.id)))
const storableId = z.enum(ids(STORABLE_IDS))
const discardable = z.enum(ids([...RESOURCES, ...STORABLE_IDS, ...SPECIAL_ITEM_IDS]))
const itemRecipeId = z.enum(
  ids([...new Set(Object.values(ITEM_RECIPES).flatMap((d) => d.recipes.map((r) => r.id)))] as [string, ...string[]]),
)
const factoryRecipeId = z.enum(
  ids([...new Set(Object.values(FACTORY_RECIPES).flatMap((d) => d.recipes.map((r) => r.id)))] as [string, ...string[]]),
)
const roadType = z.enum(ids(ROAD_TYPE_ORDER))

const entityId = z.string().min(1).max(64)
const coord = z.number().int().min(-1024).max(1024)
const quantity = z.number().int().min(1).max(1_000_000)
const rotation = z.union([z.literal(0), z.literal(1), z.literal(2), z.literal(3)])
const tiles = z.array(z.strictObject({ x: coord, y: coord })).min(1).max(512)

const omegaBuildingType = z.enum(ids(OMEGA_BUILDING_TYPES))
const hour = z.number().min(0).max(TIME_SETTING_MAX)

/**
 * Regions whose Time_Setting the city may change (Req 15.1). The city state has no region list, so the
 * owned set is the Capital plus every Region the city holds a Regional_Currency balance or a stored
 * Time_Setting for. Purchased Regions always hold one of those once the player has used them.
 */
export function ownedRegionIdsFor(city: CityState): string[] {
  return [...new Set([CAPITAL_REGION_ID, ...Object.keys(city.regionalCurrency ?? {}), ...Object.keys(city.regionTimeSettings ?? {})])]
}

const none = z.strictObject({}).default({})

const IDEMPOTENCY_KEY = /^[A-Za-z0-9._:-]{8,128}$/

function action<K extends string, P extends z.ZodType>(kind: K, payload: P) {
  return z.strictObject({
    kind: z.literal(kind),
    payload,
    cityVersion: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER),
    idempotencyKey: z.string().regex(IDEMPOTENCY_KEY),
  })
}

const building = z.strictObject({ buildingId: entityId })
const buildingRecipe = z.strictObject({ buildingId: entityId })

/*
 * M5 decision (Req 9.19): contest claims are intentionally NOT City Actions. They mutate the
 * server store (contest progress, Weekly_Pass_Cap) via lib/server/contest.ts through
 * POST /api/contest/claim, whose zod schema requires `idempotencyKey` and `cityVersion`
 * (mutationFields in storeHttp.ts). No CityActionSchema entry or dispatch case is added.
 */
/*
 * Gap-closure Req 14.9 decision: VIP milestone claims are NOT City Actions. They already go through
 * POST /api/vip/claim (mutateStore, idempotent), same as contest claims above.
 * Architect purchases ARE City Actions (`buyArchitectOffer`), since they only spend City_Cash.
 */
export const CityActionSchema = z.discriminatedUnion("kind", [
  action("placeBuilding", z.strictObject({ type: buildingType, x: coord, y: coord, rotation: rotation.optional() })),
  action("expandPlot", z.strictObject({ plotId })),
  action("demolishBuilding", building),
  action("placeRoadPath", z.strictObject({ tiles, roadType: roadType.default("dirt") })),
  action("upgradeRoad", z.strictObject({ segmentId: entityId })),
  action("bulldozeRoadPath", z.strictObject({ tiles })),
  action("bulldozeBuilding", building),
  action("moveBuilding", z.strictObject({ buildingId: entityId, x: coord, y: coord, rotation: rotation.optional() })),
  action("upgradeBuilding", building),
  action("collectTaxes", none),
  action("collectBuildingOutput", building),
  action("startProductionJob", building),
  action("setBuildingAutoRun", z.strictObject({ buildingId: entityId, autoRun: z.boolean() })),
  action("cancelProductionJob", z.strictObject({ jobId: entityId })),
  action("startFactoryJob", buildingRecipe.extend({ recipeId: factoryRecipeId })),
  action("collectFactoryJob", z.strictObject({ buildingId: entityId, jobId: entityId })),
  action("cancelFactoryJob", z.strictObject({ buildingId: entityId, jobId: entityId })),
  action("startCraftJob", buildingRecipe.extend({ recipeId: itemRecipeId })),
  action("collectCraftJob", z.strictObject({ buildingId: entityId, jobId: entityId })),
  action("purchaseCraftSlot", building),
  action("cancelCraftJob", z.strictObject({ buildingId: entityId, jobId: entityId })),
  action("deliverMaterial", z.strictObject({ buildingId: entityId, material: storableId, qty: quantity })),
  action("startPlanStage", building),
  action("requestResidentialUpgrade", building),
  action("discardItem", z.strictObject({ itemId: discardable, qty: quantity })),
  action(
    "spendCityCashSpeedup",
    z.strictObject({
      buildingId: entityId,
      timer: z
        .discriminatedUnion("kind", [
          z.strictObject({ kind: z.literal("building") }),
          z.strictObject({ kind: z.literal("plan") }),
          z.strictObject({ kind: z.literal("job"), jobId: entityId }),
        ])
        .optional(),
    }),
  ),
  action("claimObjective", z.strictObject({ objectiveId: entityId })),
  action("rerollObjectives", z.strictObject({ objectiveId: entityId.optional() }).default({})),
  action("claimAchievementTier", z.strictObject({ achievementId: entityId, tierIndex: z.number().int().min(0).max(50) })),
  action("chooseEconomicFocus", z.strictObject({ focus: z.enum(FOCUS_IDS) })),
  action("startTech", z.strictObject({ techId: z.enum(TECH_IDS) })),
  action("municipalTrade", z.strictObject({ side: z.enum(["buy", "sell"]), itemId: z.enum(STORABLE_IDS as unknown as [string, ...string[]]), qty: quantity })),
  action("claimEventReward", none),
  action("refreshCargoAndDeals", none),
  action("completeCitizenDeal", z.strictObject({ dealId: entityId })),
  action("declineCitizenDeal", z.strictObject({ dealId: entityId })),
  action("exportRegionalGood", z.strictObject({ buildingId: entityId, qty: z.number().int().min(1).max(1000).optional() })),
  action("refreshExportHq", none),
  action(
    "exportHqLoadCell",
    z.strictObject({
      buildingId: entityId,
      row: z.number().int().min(0).max(8),
      cell: z.number().int().min(0).max(8),
    }),
  ),
  action("repairBuilding", building),
  action("setDisastersEnabled", z.strictObject({ enabled: z.boolean() })),
  action(
    "createListing",
    z.strictObject({
      buildingId: entityId,
      itemId: storableId,
      qty: quantity,
      price: z.number().int().min(1).max(999_999_999),
    }),
  ),
  action("collectListingProceeds", z.strictObject({ listingId: entityId })),
  action("cancelListing", z.strictObject({ listingId: entityId })),
  action("collectReturnQueue", z.strictObject({ itemId: storableId })),
  action("purchaseDepotSlot", building),
  action("buyGlobalOffer", z.strictObject({ offerId: entityId })),
  action("buyMunicipalSpecial", z.strictObject({ itemId: z.enum(trade.MUNICIPAL_SPECIAL_IDS as [string, ...string[]]), qty: quantity })),
  action("buyTrain", z.strictObject({ lineId: entityId })),
  action("purchaseTrainCar", z.strictObject({ carId: entityId })),
  action("setTrainConfig", z.strictObject({ lineId: entityId, trainId: entityId, carIds: z.array(entityId).max(32) })),
  action("dispatchTrain", z.strictObject({ lineId: entityId, trainId: entityId, slotIndex: z.number().int().min(0).max(64) })),
  action("claimTrainPassTier", z.strictObject({ tier: z.number().int().min(1).max(100) })),
  action("placeOmegaBuilding", z.strictObject({ type: omegaBuildingType, x: coord, y: coord })),
  action("upgradeOmegaBuilding", building),
  action("collectNeoBank", none),
  action("startLabProduction", z.strictObject({ buildingId: entityId, componentId: entityId })),
  action("startResearch", z.strictObject({ buildingId: entityId, componentId: entityId })),
  action("sellToNeoMall", z.strictObject({ buildingId: entityId, goodId: entityId, qty: quantity })),
  action("requestSkyBridge", z.strictObject({ anchorA: entityId, anchorB: entityId })),
  action("refreshOmegaAdvisors", none),
  action("acceptOmegaAdvisorOffer", z.strictObject({ offerId: entityId })),
  action("declineOmegaAdvisorOffer", z.strictObject({ offerId: entityId })),
  action("completeRecoveryAction", z.strictObject({ buildingId: entityId, actionId: entityId })),
  action("setRegionTimeOfDay", z.strictObject({ regionId: entityId, hour })),
  action("upgradeFestivalBuilding", building),
  action("claimFestivalTier", z.strictObject({ tier: z.number().int().min(1).max(100) })),
  action("upgradeHotSpot", z.strictObject({ buildingId: entityId })),
  action("launchVuDisaster", z.strictObject({ disasterType: z.enum(ids(VU_DISASTER_IDS)), x: coord, y: coord })),
  action("upgradeVuTower", none),
  action(
    "setTimeOfDay",
    z.strictObject({ mode: z.enum(["cycle", "sunrise", "noon", "sunset", "midnight"]), paused: z.boolean() }),
  ),
  action("buyArchitectOffer", z.strictObject({ itemId: z.enum(ids(ARCHITECT_POOL.map((p) => p.itemId))) })),
])

export type CityActionRequest = z.output<typeof CityActionSchema>
export type CityActionKind = CityActionRequest["kind"]

/** Runs one Engine action against an already settled City at Server_Time `now`. */
export type EngineCall = (city: CityState, now: number, key: string, grantedDesignBuildings: ReadonlySet<string>) => ActionResult

/** Maps a validated request to its Engine call. The client never supplies `now`. */
export function engineCallFor(req: CityActionRequest): EngineCall {
  switch (req.kind) {
    case "placeBuilding": {
      const p = req.payload
      return (c, now, k, granted) => engine.placeBuilding(c, { type: p.type, x: p.x, y: p.y, rotation: p.rotation }, now, k, granted)
    }
    case "expandPlot": {
      const p = req.payload
      return (c, now, k) => engine.expandPlot(c, p.plotId, now, k)
    }
    case "demolishBuilding": {
      const p = req.payload
      return (c, now, k) => engine.demolishBuilding(c, p.buildingId, now, k)
    }
    case "placeRoadPath": {
      const p = req.payload
      return (c, now, k) => engine.placeRoadPath(c, p.tiles, now, k, p.roadType as never)
    }
    case "upgradeRoad": {
      const p = req.payload
      return (c, now, k) => engine.upgradeRoad(c, p.segmentId, now, k)
    }
    case "bulldozeRoadPath": {
      const p = req.payload
      return (c, now, k) => engine.bulldozeRoadPath(c, p.tiles, now, k)
    }
    case "bulldozeBuilding": {
      const p = req.payload
      return (c, now, k) => engine.bulldozeBuilding(c, p.buildingId, now, k)
    }
    case "moveBuilding": {
      const p = req.payload
      return (c, now, k) => engine.moveBuilding(c, p.buildingId, p.x, p.y, p.rotation, now, k)
    }
    case "upgradeBuilding": {
      const p = req.payload
      return (c, now, k) => engine.upgradeBuilding(c, p.buildingId, now, k)
    }
    case "collectTaxes":
      return (c, now, k) => engine.collectTaxes(c, now, k)
    case "collectBuildingOutput": {
      const p = req.payload
      return (c, now, k) => engine.collectBuildingOutput(c, p.buildingId, now, k)
    }
    case "startProductionJob": {
      const p = req.payload
      return (c, now, k) => engine.startProductionJob(c, p.buildingId, now, k)
    }
    case "setBuildingAutoRun": {
      const p = req.payload
      return (c, now, k) => engine.setBuildingAutoRun(c, p.buildingId, p.autoRun, now, k)
    }
    case "cancelProductionJob": {
      const p = req.payload
      return (c, now, k) => engine.cancelProductionJob(c, p.jobId, now, k)
    }
    case "startFactoryJob": {
      const p = req.payload
      return (c, now, k) => engine.startFactoryJob(c, p.buildingId, p.recipeId, now, k)
    }
    case "collectFactoryJob": {
      const p = req.payload
      return (c, now, k) => engine.collectFactoryJob(c, p.buildingId, p.jobId, now, k)
    }
    case "cancelFactoryJob": {
      const p = req.payload
      return (c, now, k) => engine.cancelFactoryJob(c, p.buildingId, p.jobId, now, k)
    }
    case "startCraftJob": {
      const p = req.payload
      return (c, now, k) => engine.startCraftJob(c, p.buildingId, p.recipeId, now, k)
    }
    case "collectCraftJob": {
      const p = req.payload
      return (c, now, k) => engine.collectCraftJob(c, p.buildingId, p.jobId, now, k)
    }
    case "purchaseCraftSlot": {
      const p = req.payload
      return (c, now, k) => engine.purchaseCraftSlot(c, p.buildingId, now, k)
    }
    case "cancelCraftJob": {
      const p = req.payload
      return (c, now, k) => engine.cancelCraftJob(c, p.buildingId, p.jobId, now, k)
    }
    case "deliverMaterial": {
      const p = req.payload
      return (c, now, k) => engine.deliverMaterial(c, p.buildingId, p.material as never, p.qty, now, k)
    }
    case "startPlanStage": {
      const p = req.payload
      return (c, now, k) => engine.startPlanStage(c, p.buildingId, now, k)
    }
    case "requestResidentialUpgrade": {
      const p = req.payload
      return (c, now, k) => engine.requestResidentialUpgrade(c, p.buildingId, now, k)
    }
    case "discardItem": {
      const p = req.payload
      return (c, now, k) => engine.discardItem(c, p.itemId as never, p.qty, now, k)
    }
    case "spendCityCashSpeedup": {
      const p = req.payload
      return (c, now, k) => engine.spendCityCashSpeedup(c, p.buildingId, now, k, p.timer ?? { kind: "building" })
    }
    case "claimObjective": {
      const p = req.payload
      return (c, now, k) => engine.claimObjective(c, p.objectiveId, now, k)
    }
    case "rerollObjectives": {
      const p = req.payload
      return (c, now, k) => engine.rerollObjectives(c, now, k, p.objectiveId)
    }
    case "claimAchievementTier": {
      const p = req.payload
      return (c, now, k) => claimAchievementTier(c, p.achievementId, p.tierIndex, now, k)
    }
    case "chooseEconomicFocus": {
      const p = req.payload
      return (c, now, k) => chooseEconomicFocus(c, p.focus, now, k)
    }
    case "startTech": {
      const p = req.payload
      return (c, now, k) => startTech(c, p.techId, now, k)
    }
    case "municipalTrade": {
      const p = req.payload
      return (c, now, k) => municipalTrade(c, p.side, p.itemId, p.qty, now, k)
    }
    case "claimEventReward":
      return (c, now, k) => claimEventReward(c, now, k)
    case "refreshCargoAndDeals":
      return (c, now, k) => refreshCargoAndDeals(c, now, k)
    case "exportRegionalGood": {
      const p = req.payload
      return (c, _now, k) => exportRegionalGood(c, p.buildingId, p.qty ?? 1, k)
    }
    case "refreshExportHq":
      return (c, now, k) => refreshExportHq(c, now, k)
    case "exportHqLoadCell": {
      const p = req.payload
      return (c, now, k) => loadExportHqCell(c, p.buildingId, p.row, p.cell, now, k)
    }
    case "completeCitizenDeal": {
      const p = req.payload
      return (c, now, k) => completeCitizenDeal(c, p.dealId, now, k)
    }
    case "declineCitizenDeal": {
      const p = req.payload
      return (c, now, k) => declineCitizenDeal(c, p.dealId, now, k)
    }
    case "repairBuilding": {
      const p = req.payload
      return (c, now, k) => repairBuilding(c, p.buildingId, now, k)
    }
    case "setDisastersEnabled": {
      const p = req.payload
      return (c, now, k) => setDisastersEnabled(c, p.enabled, now, k)
    }
    case "createListing": {
      const p = req.payload
      return (c, now, k) => trade.createListing(c, p.buildingId, p.itemId as never, p.qty, p.price, now, k)
    }
    case "collectListingProceeds": {
      const p = req.payload
      return (c, now, k) => trade.collectListingProceeds(c, p.listingId, now, k)
    }
    case "cancelListing": {
      const p = req.payload
      return (c, now, k) => trade.cancelListing(c, p.listingId, now, k)
    }
    case "collectReturnQueue": {
      const p = req.payload
      return (c, now, k) => trade.collectReturnQueue(c, p.itemId as never, now, k)
    }
    case "purchaseDepotSlot": {
      const p = req.payload
      return (c, now, k) => trade.purchaseDepotSlot(c, p.buildingId, now, k)
    }
    case "buyGlobalOffer": {
      const p = req.payload
      return (c, now, k) => trade.buyGlobalOffer(c, p.offerId, now, k)
    }
    case "buyMunicipalSpecial": {
      const p = req.payload
      return (c, now, k) => trade.buyMunicipalSpecial(c, p.itemId as never, p.qty, now, k)
    }
    case "buyTrain": {
      const p = req.payload
      return (c, now, k) => buyTrain(c, p.lineId, now, k)
    }
    case "purchaseTrainCar": {
      const p = req.payload
      return (c, now, k) => purchaseTrainCar(c, p.carId, now, k)
    }
    case "setTrainConfig": {
      const p = req.payload
      return (c, now, k) => setTrainConfig(c, p.lineId, p.trainId, p.carIds, now, k)
    }
    case "dispatchTrain": {
      const p = req.payload
      return (c, now, k) => dispatchTrain(c, p.lineId, p.trainId, p.slotIndex, now, k)
    }
    case "claimTrainPassTier": {
      const p = req.payload
      return (c, now, k) => claimTrainPassTier(c, p.tier, now, k)
    }
    case "placeOmegaBuilding": {
      const p = req.payload
      return (c, now, k) => placeOmegaBuilding(c, p.type, p.x, p.y, now, k)
    }
    case "upgradeOmegaBuilding": {
      const p = req.payload
      return (c, now, k) => upgradeOmegaBuilding(c, p.buildingId, now, k)
    }
    case "collectNeoBank":
      return (c, now, k) => collectNeoBank(c, now, k)
    case "startLabProduction": {
      const p = req.payload
      return (c, now, k) => startLabProduction(c, p.buildingId, p.componentId, now, k)
    }
    case "startResearch": {
      const p = req.payload
      return (c, now, k) => startResearch(c, p.buildingId, p.componentId, now, k)
    }
    case "sellToNeoMall": {
      const p = req.payload
      return (c, now, k) => sellToNeoMall(c, p.buildingId, p.goodId, p.qty, now, k)
    }
    case "requestSkyBridge": {
      const p = req.payload
      return (c, now, k) => requestSkyBridge(c, p.anchorA, p.anchorB, now, k)
    }
    case "refreshOmegaAdvisors":
      return (c, now) => ({ ok: true, state: refreshOmegaAdvisors(c, now) })
    case "acceptOmegaAdvisorOffer": {
      const p = req.payload
      return (c, now, k) => acceptOmegaAdvisorOffer(c, p.offerId, now, k)
    }
    case "declineOmegaAdvisorOffer": {
      const p = req.payload
      return (c, now, k) => declineOmegaAdvisorOffer(c, p.offerId, now, k)
    }
    case "completeRecoveryAction": {
      const p = req.payload
      return (c, now, k) => completeRecoveryAction(c, p.buildingId, p.actionId, now, k)
    }
    case "setRegionTimeOfDay": {
      const p = req.payload
      return (c, _now, k) => setRegionTimeOfDay(c, p.regionId, p.hour, ownedRegionIdsFor(c), k)
    }
    case "upgradeFestivalBuilding": {
      const p = req.payload
      return (c, now) => upgradeFestivalBuilding(c, p.buildingId, now)
    }
    case "claimFestivalTier": {
      const p = req.payload
      return (c) => claimFestivalTier(c, p.tier)
    }
    case "upgradeHotSpot": {
      const p = req.payload
      return (c, now, k) => upgradeHotSpot(c, p.buildingId, now, k)
    }
    case "launchVuDisaster": {
      const p = req.payload
      return (c, now, k) => launchVuDisaster(c, p.disasterType as VuDisasterType, p.x, p.y, now, k)
    }
    case "upgradeVuTower":
      return (c, now, k) => upgradeVuTower(c, now, k)
    case "setTimeOfDay": {
      const p = req.payload
      return (c, now, k) => setTimeOfDay(c, p.mode, p.paused, now, k)
    }
    case "buyArchitectOffer": {
      const p = req.payload
      return (c, now, k) => buyArchitectOffer(c, p.itemId, now, k)
    }
  }
}
