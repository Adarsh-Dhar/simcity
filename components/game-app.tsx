"use client"

import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { CURRENCY_LABELS, BUILDING_BY_ID, ESSENTIAL_SERVICES, ESSENTIAL_SERVICE_GROUPS, FACTORY_RECIPES, ITEM_RECIPES, GRID, PLOTS, ROAD_TYPES, ROAD_TYPE_ORDER, SPECIAL_ITEMS, SPECIAL_ITEM_IDS, HOUSING_CAPACITY, HOUSING_UPGRADES, RESOURCES, serviceEntries, xpNeededForLevel, type BuildingCategory, type BuildingDef, type Cost, type NetKind } from "@/lib/game/config"
import { computeCoverage, computeServiceCoverage, diagnose, isOperational, NET_KINDS, type Coverage } from "@/lib/game/coverage"
import { simulateVehicles } from "@/lib/game/vehicles"
import { ownsOmegaBuilding } from "@/lib/game/omega"
import { COMPLAINT_TYPES } from "@/lib/game/config"
import { nextExpansionCost } from "@/lib/game/plots"
import { residentialStageCapacity } from "@/lib/game/residential.catalogue"
import { exportHqRegionId } from "@/lib/game/regions"
import { specializationFor } from "@/lib/game/specializations"
import {
  BUILD_MENU_CATEGORIES,
  PANEL_IDS,
  PANEL_LABEL,
  activeTimers,
  buildingStateInfo,
  buildItemState,
  buildMenuGroups,
  bulldozePromptText,
  complaintRows,
  errorToastMessage,
  findPanelBuilding,
  menuCategoryForComplaint,
  materialSourceHint,
  networkPills,
  planStageView,
  formatTotalBonus,
  specializationBuildingInfo,
  specializationGroups,
  togglePanel,
  unlockNamesForLevel,
  type BuildMenuCategoryId,
  type PanelId,
} from "./ui-logic"
import InventoryPanel from "./inventory-panel"
import TradeDepotPanel from "./trade-depot-panel"
import GlobalTradeHQPanel from "./global-trade-hq-panel"
import AchievementsPanel from "./achievements-panel"
import EventsPanel from "./events-panel"
import {
  planRoadPath,
  isTierZone,
  residentialDefinitionIdForType,
  storageCapacity,
  footprintTiles,
  isWorking,
  settle,
  simulate,
  validPlacementTiles,
  validateMove,
  validatePlacement,
} from "@/lib/game/engine"
import type { ActionResult, Building, CityState, Complaint, GameEvent, Objective } from "@/lib/game/types"
import type { RoadPathPlan, RoadTile } from "@/lib/game/engine"
import type { RoadTypeId } from "@/lib/game/config"
import CityScene3D from "./city-scene-3d"
import RegionPanel from "./region-panel"
import { VisitBanner, VisitDepotPanel } from "./visit-banner"
import { isVisiting, visitBuildingsToScene, visitErrorMessage } from "./visit-logic"
import { marketErrorMessage } from "./ui-logic"
import { layoutFeatures, resolveTilePlacementTap } from "./layout-logic"
import { useLayoutMode } from "./use-layout-mode"
import { VisualEffectsLayer, hudEffectClass, useVisualEffects } from "./visual-effects"
import type { RegionListingView, VisitSnapshotView } from "@/lib/client/api"
import { RANK_LABEL, rankForCityLevel } from "@/lib/shared/reputation"
import type { CommunityMe } from "@/lib/shared/community"
import RankingsPanel from "./rankings-panel"
import CommunityPanel from "./community-panel"
import ShowcasePanel from "./showcase-panel"
import EconomyPanel from "./economy-panel"
import ShipmentsPanel from "./shipments-panel"
import ExportHqPanel from "./export-hq-panel"
import PortPanel from "./port-panel"
import RailPanel from "./rail-panel"
import TrainShopPanel from "./train-shop-panel"
import DeliveryTasksPanel from "./delivery-tasks-panel"
import OmegaPanel from "./omega-panel"
import { NeoBankPanel, NeoMallPanel, SkyBridgePanel } from "./neo-panels"
import DisasterPanel from "./disaster-panel"
import VuTowerPanel from "./vu-tower-panel"
import SatellitePanel from "./satellite-panel"
import CompetitionsPanel from "./competitions-panel"
import SeasonPanel from "./season-panel"
import DesignChallengePanel from "./design-challenge-panel"
import MayorsPassPanel from "./mayors-pass-panel"
import ContestPanel from "./contest-panel"
import AirportPanel from "./airport-panel"
import EpicProjectsPanel from "./epic-projects-panel"
import ManorPanel from "./manor-panel"
import TimeOfDayControl from "./time-of-day-control"
import { CAPITAL_REGION_ID, regionTimeOfDay } from "@/lib/game/lighting"
import { Icon, iconId } from "./icon-set"
import ArchitectShopPanel from "./architect-shop-panel"
import MeteorologyPanel from "./meteorology-panel"
import VipClubPanel from "./vip-club-panel"
import PremiumStorePanel from "./premium-store-panel"
import WorldPanel from "./world-panel"
import CitySearch from "./city-search"
import { grantedDesignBuildings } from "./ui-logic"
import { api, type ActionKind, type ActionPayload } from "@/lib/client/api"
import { serverClock } from "@/lib/client/clock"
import { useConnectionStatus } from "@/lib/client/connection"
import {
  ArrowUp,
  Building2,
  Check,
  ChevronRight,
  Coins,
  Factory,
  Gauge,
  Globe,
  Hammer,
  Gem,
  Heart,
  Home,
  Lock,
  Map as MapIcon,
  Move,
  Anchor,
  Maximize2,
  Minimize2,
  Package,
  RotateCw,
  Search,
  Store,
  Timer,
  Car,
  Trash2,
  Trophy,
  User,
  Users,
  Wallet,
  X,
  Zap,
} from "lucide-react"

// ---------------------------------------------------------------------------
// formatting helpers

const fmt = (n: number, digits = 0) => n.toLocaleString(undefined, { maximumFractionDigits: digits })

function fmtDuration(ms: number): string {
  const s = Math.max(0, Math.ceil(ms / 1000))
  if (s < 60) return `${s}s`
  const m = Math.floor(s / 60)
  if (m < 60) return `${m}m ${s % 60}s`
  const h = Math.floor(m / 60)
  return `${h}h ${m % 60}m`
}

function costLabel(cost: Cost): string {
  const parts: string[] = []
  if (cost.coins) parts.push(`${fmt(cost.coins)} Simoleons`)
  for (const r of RESOURCES) if (cost[r]) parts.push(`${fmt(cost[r])} ${r}`)
  return parts.length ? parts.join(" + ") : "Free"
}

const CATEGORY_LABEL: Record<BuildingCategory, string> = {
  housing: "Housing",
  resource: "Resources",
  commercial: "Shops",
  industry: "Industry",
  utility: "Utilities",
  service: "Services",
  park: "Parks",
  storage: "Storage",
  road: "Roads",
}

const GLYPH: Record<string, string> = {
  dirt_road: "▬",
  street: "▬",
  avenue: "▤",
  roundabout: "◉",
  cottage: "⌂",
  small_house: "⌂",
  townhouse: "⌂",
  apartment_block: "▥",
  highrise: "▯",
  farm: "♧",
  forestry_camp: "♣",
  quarry: "◆",
  iron_mine: "⚒",
  lumber_mill: "⚙",
  brickworks: "▦",
  factory: "⚙",
  general_store: "▤",
  grocery: "❋",
  cafe: "☕",
  market_square: "▦",
  bank: "¤",
  mall: "▣",
  wind_turbine: "✳",
  power_plant: "⚡",
  solar_farm: "☀",
  water_tower: "◉",
  water_pump: "≈",
  park: "♧",
  playground: "⚐",
  plaza: "⛲",
  sports_field: "⚑",
  lake_park: "≈",
  fire_station: "▲",
  police_station: "★",
  clinic: "✚",
  school: "✎",
  city_hall: "⌂",
  warehouse: "▣",
}

const NET_LABEL: Record<NetKind, string> = {
  power: "Power",
  water: "Water",
  fire: "Fire",
  police: "Police",
  clinic: "Clinic",
  school: "School",
  sewage: "Sewage",
  garbage: "Garbage",
  transport: "Transport",
  control: "Control",
}

const NET_ICON: Record<NetKind, string> = {
  power: "⚡",
  water: "💧",
  fire: "🔥",
  police: "👮",
  clinic: "✚",
  school: "🏫",
  sewage: "🚽",
  garbage: "🗑️",
  transport: "🚌",
  control: "🛰",
}

type ScreenId = "overview" | "city" | "community" | "build" | "production" | "region" | "rankings" | "showcase" | "economy" | "shipments" | "port" | "rail" | "trainShop" | "deliveries" | "omega" | "neomall" | "neobank" | "skybridge" | "disasters" | "vu" | "meteorology" | "satellite" | "airport" | "epic" | "manor" | "contests" | "pass" | "store" | "world" | "profile"

const SCREENS: { id: ScreenId; label: string; icon: typeof Gauge }[] = [
  { id: "overview", label: "Overview", icon: Gauge },
  { id: "city", label: "My City", icon: MapIcon },
  { id: "community", label: "Community", icon: Users },
  { id: "build", label: "Build", icon: Hammer },
  { id: "production", label: "Production", icon: Factory },
  { id: "region", label: "Region", icon: Globe },
  { id: "rankings", label: "Rankings", icon: Trophy },
  { id: "showcase", label: "Showcase", icon: Globe },
  { id: "economy", label: "Economy", icon: Wallet },
  { id: "shipments", label: "Shipments", icon: Package },
  { id: "port", label: "Port", icon: Anchor },
  { id: "rail", label: "Rail", icon: MapIcon },
  { id: "trainShop", label: "Train Shop", icon: MapIcon },
  { id: "deliveries", label: "Deliveries", icon: Package },
  { id: "omega", label: "OMEGA", icon: Building2 },
  { id: "disasters", label: "Disasters (legacy)", icon: Zap },
  { id: "vu", label: "Vu Tower", icon: Zap },
  { id: "meteorology", label: "Meteorology", icon: Globe },
  { id: "satellite", label: "Satellite", icon: Building2 },
  { id: "airport", label: "Airport", icon: Package },
  { id: "epic", label: "Epic Projects", icon: Building2 },
  { id: "manor", label: "Manor", icon: Building2 },
  { id: "contests", label: "Contests", icon: Trophy },
  { id: "pass", label: "Mayor's Pass", icon: Trophy },
  { id: "store", label: "Store", icon: Gem },
  { id: "world", label: "World", icon: Globe },
  { id: "profile", label: "Profile", icon: User },
]

const PRIMARY_SCREENS: ScreenId[] = ["overview", "city", "build", "production", "community"]
const SCREEN_GROUPS: { label: string; ids: ScreenId[] }[] = [
  { label: "Your city", ids: ["region", "economy", "epic", "manor", "profile"] },
  { label: "Trade & transport", ids: ["shipments", "port", "rail", "trainShop", "deliveries", "airport"] },
  { label: "Explore", ids: ["rankings", "showcase", "world", "contests", "pass", "store"] },
  { label: "Special features", ids: ["omega", "disasters", "vu", "meteorology", "satellite"] },
]

// ---------------------------------------------------------------------------
// small components

function Card({ title, children, className = "" }: { title?: string; children: React.ReactNode; className?: string }) {
  return (
    <section className={`mn-card ${className}`}>
      {title && <h3 className="mn-card-title">{title}</h3>}
      {children}
    </section>
  )
}

function Meter({ label, value, max, suffix = "" }: { label: string; value: number; max: number; suffix?: string }) {
  const pct = max > 0 ? Math.max(0, Math.min(100, (value / max) * 100)) : 0
  return (
    <div className="mn-meter">
      <span className="mn-meter-label">{label}</span>
      <div className="mn-meter-track">
        <i style={{ width: `${pct}%` }} />
      </div>
      <b>
        {fmt(value)}
        {suffix}
      </b>
    </div>
  )
}

function ObjectiveRow({ objective, onClaim }: { objective: Objective; onClaim: () => void }) {
  const pct = Math.min(100, (objective.progress / objective.goal) * 100)
  return (
    <div className={`mn-objective ${objective.completed ? "is-complete" : ""} ${objective.claimed ? "is-claimed" : ""}`}>
      <div className="mn-objective-main">
        <b>{objective.description}</b>
        <div className="mn-meter-track slim">
          <i style={{ width: `${pct}%` }} />
        </div>
        <small>
          {fmt(objective.progress)}/{fmt(objective.goal)}
        </small>
      </div>
      {objective.claimed ? (
        <span className="mn-claimed">Claimed</span>
      ) : objective.completed ? (
        <button className="mn-btn primary" onClick={onClaim}>
          Claim +{fmt(objective.rewardCoins)}c
        </button>
      ) : (
        <span className="mn-reward">
          +{fmt(objective.rewardCoins)}c · +{fmt(objective.rewardXp)}xp
        </span>
      )}
    </div>
  )
}

// ---------------------------------------------------------------------------
// building map cell

function BuildingMarker({ building, def, selected, now, onSelect }: { building: Building; def: BuildingDef; selected: boolean; now: number; onSelect: () => void }) {
  const swap = building.rotation === 1 || building.rotation === 3
  const w = swap ? def.height : def.width
  const h = swap ? def.width : def.height
  const underConstruction = building.status === "under_construction"
  const upgrading = building.pendingLevel !== undefined
  const remaining = building.endsAt !== null ? building.endsAt - now : 0
  const progress = building.endsAt !== null && def.buildSeconds > 0 ? Math.min(1, 1 - remaining / (def.buildSeconds * 1000)) : 1
  const bufferPct = def.produces ? Math.min(100, (building.buffer / def.produces.bufferSize) * 100) : 0

  return (
    <button
      className={`mn-building cat-${def.category} ${underConstruction ? "is-building" : ""} ${selected ? "is-selected" : ""} ${building.connected ? "" : "is-unconnected"}`}
      style={{
        left: `${(building.x / GRID.width) * 100}%`,
        top: `${(building.y / GRID.height) * 100}%`,
        width: `${(w / GRID.width) * 100}%`,
        height: `${(h / GRID.height) * 100}%`,
      }}
      onClick={(e) => {
        e.stopPropagation()
        onSelect()
      }}
      title={`${def.name}${underConstruction ? " (under construction)" : ""}`}
      aria-label={def.name}
    >
      {def.category === "road" ? (
        <span className="mn-road-mark" />
      ) : (
        <>
          <span className="mn-glyph">{GLYPH[def.id] ?? "⌂"}</span>
          {building.level > 1 && <span className="mn-level">{building.level}</span>}
          {def.produces && !underConstruction && <span className="mn-buffer-track"><i style={{ width: `${bufferPct}%` }} /></span>}
        </>
      )}
      {underConstruction && (
        <span className="mn-progress">
          <i style={{ width: `${progress * 100}%` }} />
          <em>{fmtDuration(remaining)}</em>
        </span>
      )}
      {upgrading && <span className="mn-progress upgrade"><em>L{building.pendingLevel} · {fmtDuration(remaining)}</em></span>}
      {!building.connected && <span className="mn-unconnected-flag" title="Not connected to the road network">!</span>}
    </button>
  )
}

// ---------------------------------------------------------------------------
// main component

export default function GameApp({ username, initialCity, subredditName: subredditNameProp, onLogout }: { username: string; initialCity: CityState; subredditName?: string; onLogout?: () => void }) {
  // The City is owned by the Game_Server. The client only displays it and replaces it from API responses.
  const [city, setCity] = useState<CityState>(initialCity)
  const [now, setNow] = useState(() => serverClock.now())
  const [screen, setScreen] = useState<ScreenId>("overview")
  const layoutMode = useLayoutMode()
  const { effects: visualEffects } = useVisualEffects(city)
  const compact = layoutFeatures(layoutMode).bottomNav
  const [placing, setPlacing] = useState<string | null>(null)
  const [placingRotation, setPlacingRotation] = useState<0 | 1 | 2 | 3>(0)
  const [ghost, setGhost] = useState<{ x: number; y: number } | null>(null)
  const [moveGhost, setMoveGhost] = useState<{ x: number; y: number } | null>(null)
  const [moving, setMoving] = useState<{ id: string; rotation: 0 | 1 | 2 | 3 } | null>(null)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [demolishing, setDemolishing] = useState(false)
  const [overlay, setOverlay] = useState<NetKind | null>(null)
  const [levelUps, setLevelUps] = useState<{ level: number; unlocked: string[] }[]>([])
  const [openPanel, setOpenPanel] = useState<PanelId | null>(null)
  const [exportHqOpen, setExportHqOpen] = useState<string | null>(null)
  const [showTraffic, setShowTraffic] = useState(false)
  const [cityFullscreen, setCityFullscreen] = useState(false)
  const [mapTouchEnabled, setMapTouchEnabled] = useState(false)
  // Visit_Mode (Req 5): set while another Player's City is shown; every mutating action is refused.
  const [visit, setVisit] = useState<{ snapshot: VisitSnapshotView; listings: RegionListingView[] } | null>(null)
  const [depotOpen, setDepotOpen] = useState(false)
  const [depotBusy, setDepotBusy] = useState(false)
  const [depotMessage, setDepotMessage] = useState<string | null>(null)
  const visitedCityId = visit?.snapshot.cityId ?? null
  const visitScene = useMemo(() => (visit ? visitBuildingsToScene(visit.snapshot.buildings) : null), [visit])
  // Pending Citizen_Deals anchored round-robin to active craft shops; tapping
  // a bubble opens the Shipments screen's deals section.
  const dealBubbles = useMemo(() => {
    const pending = (city.citizenDeals ?? []).filter(
      (d) => !d.completed && (d.status === undefined || d.status === "pending") && d.expiresAt > now,
    )
    const anchors = city.buildings.filter((b) => b.status === "active" && ITEM_RECIPES[b.type] && !ITEM_RECIPES[b.type].retired)
    if (pending.length === 0 || anchors.length === 0) return undefined
    const map = new Map<string, string[]>()
    pending.forEach((d, i) => {
      const b = anchors[(d.index ?? i) % anchors.length]
      const list = map.get(b.id) ?? []
      list.push(d.id)
      map.set(b.id, list)
    })
    return map
  }, [city, now])
  // Design_Challenge reward buildings (deco_*, bp_*) granted to the Account; listed in the Build_Menu (Req 14.9).
  const [grantedDesigns, setGrantedDesigns] = useState<string[]>([])
  const [subredditName, setSubredditName] = useState<string | null>(subredditNameProp || null)
  const [communityMe, setCommunityMe] = useState<CommunityMe | null>(null)
  useEffect(() => {
    let live = true
    void api.getDesignChallenge().then((r) => {
      if (live && r.ok) setGrantedDesigns(grantedDesignBuildings(r.challenge))
    })
    void api.communityMe().then((r) => {
      if (!live || !r.ok) return
      setCommunityMe(r.me)
      if (r.me.subredditName) setSubredditName(r.me.subredditName)
    })
    return () => { live = false }
  }, [])
  const [bulldozeTarget, setBulldozeTarget] = useState<string | null>(null)
  const [upgradingRoad, setUpgradingRoad] = useState(false)
  const [roadDrag, setRoadDrag] = useState<{ start: RoadTile; end: RoadTile } | null>(null)
  const [selectedPlotId, setSelectedPlotId] = useState<string | null>(null)
  const [highlightCategory, setHighlightCategory] = useState<BuildMenuCategoryId | null>(null)
  const [buildQuery, setBuildQuery] = useState("")
  const [toast, setToast] = useState("")
  const toastTimer = useRef<number | null>(null)
  const paintLast = useRef<{ x: number; y: number } | null>(null)
  const paintedTiles = useRef<Set<string>>(new Set())
  // Building ids already demolished in the current demolish gesture — a
  // footprint spans many tiles, so tile dedupe alone isn't enough.
  const demolishedIds = useRef<Set<string>>(new Set())
  // Latest city state for action handlers — paint batches update this
  // synchronously so back-to-back pointer events never derive from stale state.
  const cityRef = useRef(city)
  cityRef.current = city
  // Latest road drag (start/end tiles); the pointer-up commit reads this ref.
  const roadDragRef = useRef<{ start: RoadTile; end: RoadTile } | null>(null)

  // Escape leaves My City full screen.
  useEffect(() => {
    if (!cityFullscreen) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setCityFullscreen(false)
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [cityFullscreen])

  // Forget paint/demolish progress whenever the tool changes.
  useEffect(() => {
    paintLast.current = null
    paintedTiles.current = new Set()
    demolishedIds.current = new Set()
    roadDragRef.current = null
    setRoadDrag(null)
  }, [placing, demolishing, upgradingRoad])

  // Time passes only through settle(). A 1s tick keeps timers/countdowns live.
  useEffect(() => {
    const timer = window.setInterval(() => {
      const t = serverClock.now()
      setNow(t)
      // Display-only prediction between server responses; the next response replaces it.
      const result = settle(cityRef.current, t)
      cityRef.current = result.state
      setCity(result.state)
      notifyEventsRef.current(result.events, result.state)
    }, 1000)
    return () => window.clearInterval(timer)
  }, [])

  /** Replaces the displayed City with the one the API client holds. */
  const adoptHeldCity = () => {
    const held = api.getCity()
    if (!held) return
    cityRef.current = held
    setCity(held)
  }

  /** Stable callback for the pass and store panels: shows the City the Server returned. */
  const adoptStoreCity = useCallback((c: CityState) => {
    cityRef.current = c
    setCity(c)
  }, [])

  // Connection-lost banner (Req 11.4). On restore the City is reloaded from the server before the banner clears.
  const connection = useConnectionStatus({
    onRestore: async () => {
      const r = await api.loadCity()
      if (!r.ok) throw new Error(r.error)
      cityRef.current = r.city
      setCity(r.city)
    },
  })

  // Community city: other players build while this screen is open, so poll cheaply for new commits.
  // The server answers `unchanged` (no city payload) when nothing was committed since our version.
  useEffect(() => {
    const id = window.setInterval(async () => {
      if (document.visibilityState !== "visible") return
      const r = await api.pollCommunity()
      if (r.ok) {
        if (r.me) setCommunityMe(r.me)
        if (r.changed) adoptHeldCity()
      }
    }, 8000)
    return () => window.clearInterval(id)
    // adoptHeldCity only touches refs and a state setter, so the first-render closure is safe.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const notifyEventsRef = useRef<(events: GameEvent[] | undefined, state: CityState) => void>(() => {})

  const showToast = (message: string) => {
    setToast(message)
    if (toastTimer.current) window.clearTimeout(toastTimer.current)
    toastTimer.current = window.setTimeout(() => setToast(""), 2600)
  }

  const notifyEvents = (events: GameEvent[] | undefined, state: CityState) => {
    for (const event of events ?? []) {
      if (event.type === "level_up") {
        setLevelUps((queue) => [...queue, { level: event.level ?? state.level, unlocked: event.unlocked ?? [] }])
      } else if (event.type === "construction_complete") {
        const name = state.buildings.find((b) => b.id === event.buildingId)
        showToast(`${name ? BUILDING_BY_ID.get(name.type)?.name ?? "A building" : "A building"} finished construction.`)
      } else if (event.type === "job_ready") {
        const name = state.buildings.find((b) => b.id === event.buildingId)
        showToast(`${name ? BUILDING_BY_ID.get(name.type)?.name ?? "A building" : "A building"} finished a job.`)
      } else if (event.type === "objective_complete") {
        showToast("Objective complete — claim your reward!")
      }
    }
  }

  notifyEventsRef.current = notifyEvents

  /** Show an engine error right away (well inside 300 ms), naming the reason and the missing requirement. */
  const showError = (error: Parameters<typeof errorToastMessage>[0]) => showToast(errorToastMessage(error))

  /** Sends one Action to the server and shows the City it returns. Resolves true when the server applied it. */
  const act = async <K extends ActionKind>(kind: K, payload: ActionPayload<K>, okMessage?: string, opts?: { silent?: boolean }): Promise<boolean> => {
    // Visit_Mode is read-only: no build, move, upgrade, collect, demolish or spend (Req 5.2).
    if (isVisiting(visitedCityId)) {
      if (!opts?.silent) showToast("You are visiting. Return to your city to make changes.")
      return false
    }
    const r = await api.sendAction(kind, payload)
    if (r.ok) {
      cityRef.current = r.city
      setCity(r.city)
      notifyEvents(r.events, r.city)
      if (okMessage) showToast(okMessage)
      return true
    }
    if (r.error === "version_conflict") {
      adoptHeldCity()
      showToast("Your city changed elsewhere and was reloaded. Try again.")
    } else if (r.error === "connection_lost" || r.error === "action_failed") {
      showToast(r.message ?? connection.rejectionMessage)
    } else if (!opts?.silent) {
      showError({ code: r.error, message: r.message ?? "" } as unknown as Parameters<typeof errorToastMessage>[0])
    }
    return false
  }

  const stats = useMemo(() => simulate(city), [city])
  // Happiness is only simulated for legacy houses; tier zones are tracked via
  // complaints instead. When a city has residents but no legacy housing,
  // happiness shows the share of zone residents in complaint-free zones —
  // the same condition that earns the happy-resident tax bonus.
  const hasLegacyHousing = useMemo(
    () => city.buildings.some((b) => BUILDING_BY_ID.get(b.type)?.category === "housing" && !isTierZone(b)),
    [city.buildings],
  )
  const zoneResidentStats = useMemo(() => {
    let total = 0
    let happy = 0
    for (const b of city.buildings) {
      if (!isTierZone(b) || b.abandoned) continue
      const r = b.residents ?? 0
      if (r <= 0) continue
      total += r
      if ((b.complaints ?? []).length === 0) happy += r
    }
    return { total, happy }
  }, [city.buildings])
  const happinessLabel = hasLegacyHousing
    ? `${stats.happiness}%`
    : zoneResidentStats.total > 0
      ? `${Math.round((zoneResidentStats.happy / zoneResidentStats.total) * 100)}%`
      : stats.population > 0
        ? "—"
        : "0%"
  const vehicleSim = useMemo(() => simulateVehicles({ buildings: city.buildings, population: city.population, elapsedMs: 0, seed: 1 }), [city.buildings, city.population])
  const cov = useMemo(() => computeCoverage(city.buildings), [city])
  const servicePercent = useMemo(() => computeServiceCoverage(city.buildings), [city.buildings])
  const capacity = useMemo(() => storageCapacity(city), [city])
  const selected = city.buildings.find((b) => b.id === selectedId) ?? null
  const selectedDef = selected ? BUILDING_BY_ID.get(selected.type) : undefined
  const placingDef = placing ? BUILDING_BY_ID.get(placing) : undefined
  const movingBuilding = moving ? city.buildings.find((b) => b.id === moving.id) ?? null : null
  const movingDef = movingBuilding ? BUILDING_BY_ID.get(movingBuilding.type) : undefined
  const hasCityHall = city.buildings.some((b) => b.type === "city_hall")

  // Unrestricted accounts (admins/testers) skip work orders server-side, so
  // plan materials they hold in storage are delivered automatically — the
  // delivered tally always matches inventory without extra taps. Regular
  // players keep the manual Deliver button since each delivery spends a work
  // order.
  const autoDeliverRef = useRef<Set<string>>(new Set())
  const [autoDeliverTick, setAutoDeliverTick] = useState(0)
  const canAutoDeliver = Boolean(communityMe && communityMe.adminMode && (communityMe.allowance.unlimited || communityMe.isModerator))
  useEffect(() => {
    if (!canAutoDeliver || !selected?.plan) {
      autoDeliverRef.current.clear()
      return
    }
    const view = planStageView(selected)
    if (!view || view.started) return
    for (const row of view.rows) {
      const remaining = row.required - row.delivered
      const held = Math.floor(city.inventory[row.material as keyof typeof city.inventory] ?? 0)
      const qty = Math.min(remaining, held)
      if (qty <= 0) continue
      const key = `${selected.id}:${row.material}:${row.delivered}`
      if (autoDeliverRef.current.has(key)) continue
      autoDeliverRef.current.add(key)
      void act("deliverMaterial", { buildingId: selected.id, material: row.material as never, qty }).then((ok) => {
        if (!ok) {
          // Surface the rejection once, then retry on the next tick.
          autoDeliverRef.current.delete(key)
          window.setTimeout(() => setAutoDeliverTick((t) => t + 1), 4000)
        }
      })
    }
    // act is a plain closure; the ref guards against repeat sends.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canAutoDeliver, selected, city, autoDeliverTick])

  /** Moderator/unrestricted: instantly complete all construction and plan stages. */
  const finishConstructionNow = async () => {
    const r = await api.communityAdmin({ finish: true })
    if (r.ok) {
      showToast("Construction finished.")
      void api.loadCity().then((res) => res.ok && adoptHeldCity())
    } else {
      showToast(r.message ?? "Could not finish construction.")
    }
  }

  const xpIntoLevel = city.xp
  const xpForNext = xpNeededForLevel(city.level)
  const xpProgress = xpForNext > 0 ? Math.min(100, (xpIntoLevel / xpForNext) * 100) : 100

  // ---- map interactions ----

  const buildingAtIn = (buildings: Building[], x: number, y: number): Building | undefined =>
    buildings.find((b) => {
      const def = BUILDING_BY_ID.get(b.type)
      if (!def) return false
      return footprintTiles(def, b.x, b.y, b.rotation).some((t) => t.x === x && t.y === y)
    })

  // Reads cityRef so handlers always see the latest state, including batches
  // applied earlier in the same pointer gesture.
  const buildingAt = (x: number, y: number): Building | undefined => buildingAtIn(cityRef.current.buildings, x, y)

  const enterVisit = (snapshot: VisitSnapshotView, listings: RegionListingView[]) => {
    setPlacing(null)
    setMoving(null)
    setMoveGhost(null)
    setGhost(null)
    setDemolishing(false)
    setUpgradingRoad(false)
    setBulldozeTarget(null)
    setSelectedId(null)
    setOpenPanel(null)
    setDepotOpen(false)
    setDepotMessage(null)
    setVisit({ snapshot, listings })
    setScreen("city")
  }
  const leaveVisit = () => {
    setVisit(null)
    setDepotOpen(false)
    setDepotMessage(null)
  }
  const refreshVisit = async (cityId: string) => {
    const r = await api.getVisit(cityId)
    if (r.ok) setVisit({ snapshot: r.snapshot, listings: r.listings })
    else {
      // The visited City is gone or unavailable: say so and go back to the own City (Req 5.7).
      showToast(visitErrorMessage(r.error, "visit"))
      leaveVisit()
    }
  }
  const buyFromVisitedDepot = async (l: RegionListingView) => {
    if (!visit) return
    setDepotBusy(true)
    const quantity = Math.min(l.quantity, 50)
    const r = await api.placeOrder({ side: "buy", itemId: l.itemId, quantity, unitPrice: l.unitPrice, listingId: l.id })
    setDepotBusy(false)
    if (r.ok) {
      cityRef.current = r.city
      setCity(r.city)
      setDepotMessage("Purchase completed.")
    } else {
      setDepotMessage(marketErrorMessage(r))
    }
    await refreshVisit(visit.snapshot.cityId)
  }
  const giftVisited = async () => {
    if (!visit) return
    const r = await api.giftFriend(visit.snapshot.ownerId)
    if (r.ok) {
      adoptHeldCity()
      showToast(`Gift sent: +${r.reward} Simoleons for you and ${visit.snapshot.ownerName}.`)
    } else showToast(visitErrorMessage(r.error, "gift"))
  }

  const handleTileClick = (tile: { x: number; y: number }, forceCommit = false) => {
    if (visitScene) {
      const target = buildingAtIn(visitScene, tile.x, tile.y)
      setDepotOpen(target?.type === "trade_depot")
      return
    }
    if (demolishing) {
      // Roads are bulldozed by dragging (see handleTilePaintEnd); other buildings ask for confirmation first.
      const target = buildingAt(tile.x, tile.y)
      const targetDef = target ? BUILDING_BY_ID.get(target.type) : undefined
      if (target && targetDef && targetDef.category !== "road" && target.type !== "city_hall") setBulldozeTarget(target.id)
      return
    }
    const hit = buildingAt(tile.x, tile.y)
    if (upgradingRoad) {
      if (hit && BUILDING_BY_ID.get(hit.type)?.category === "road") {
        void act("upgradeRoad", { segmentId: hit.id }, "Road upgraded.")
      }
      return
    }
    if (moving) {
      // Touch: a tap previews the move; Confirm commits it (Req 21.3).
      if (!forceCommit && resolveTilePlacementTap(compact, tile).kind === "preview") {
        setMoveGhost(tile)
        return
      }
      void act("moveBuilding", { buildingId: moving.id, x: tile.x, y: tile.y, rotation: moving.rotation }, "Building moved.").then((ok) => {
        if (ok) {
          setMoving(null)
          setMoveGhost(null)
        }
      })
      return
    }
    if (placing && placingDef) {
      // Roads are instant and cheap — failures (occupied, unaffordable) stay
      // silent because the ghost already shows validity and drags paint runs.
      const isRoad = placingDef.category === "road"
      // Drag-drawn road types are committed on pointer release as one atomic path.
      if (isRoad && roadTypeOfDef(placingDef.id)) return
      // Touch: a tap previews the placement; Confirm commits it (Req 21.3).
      if (!forceCommit && resolveTilePlacementTap(compact, tile, isRoad).kind === "preview") {
        setGhost(tile)
        return
      }
      void act("placeBuilding", { type: placing, x: tile.x, y: tile.y, rotation: placingRotation }, isRoad ? undefined : `${placingDef.name} placed.`, { silent: isRoad }).then((ok) => {
        // Roads stay in paint mode so you can lay a run; everything else exits on success.
        if (!isRoad && ok) setPlacing(null)
      })
      return
    }
    if (hit) {
      setSelectedId(hit.id)
      setScreen("city")
    } else {
      setSelectedId(null)
    }
  }

  const handleTileHover = (tile: { x: number; y: number } | null) => {
    // No hover on touch: the preview moves only on tap (Req 21.5).
    if (compact) return
    if (placing) setGhost(tile)
    if (moving) setMoveGhost(tile)
  }

  /**
   * Drag-painting: lay roads on every snapped tile along the pointer path.
   * Each new tile is sent as one Action; the API client sends them in order,
   * so every Action carries the version returned by the previous one.
   */
  const handleTilePaint = (tile: { x: number; y: number }) => {
    if (demolishing) {
      paintDemolish(tile)
      return
    }
    if (!placing || !placingDef || placingDef.category !== "road") return
    if (roadTypeOfDef(placingDef.id)) {
      const drag = { start: roadDragRef.current?.start ?? tile, end: tile }
      roadDragRef.current = drag
      setRoadDrag(drag)
      return
    }
    const last = paintLast.current
    if (last && last.x === tile.x && last.y === tile.y) return
    paintLast.current = { x: tile.x, y: tile.y }

    const points: { x: number; y: number }[] = []
    if (!last) {
      points.push(tile)
    } else {
      const steps = Math.max(Math.abs(tile.x - last.x), Math.abs(tile.y - last.y))
      for (let i = 1; i <= steps; i++) {
        points.push({
          x: Math.round(last.x + ((tile.x - last.x) * i) / steps),
          y: Math.round(last.y + ((tile.y - last.y) * i) / steps),
        })
      }
    }

    // One Action per new tile (the API client sends them in order). Failures stay silent: the ghost already shows validity.
    const even = (n: number) => n - (((n % 2) + 2) % 2)
    for (const p of points) {
      const dedupe = `${even(p.x)}:${even(p.y)}`
      if (paintedTiles.current.has(dedupe)) continue
      paintedTiles.current.add(dedupe)
      void act("placeBuilding", { type: placing, x: p.x, y: p.y, rotation: placingRotation }, undefined, { silent: true })
    }
  }

  /** Bulldoze drag: starts on a road piece and removes the path between the first and last tile (Req 11.10-11.12). */
  const paintDemolish = (tile: { x: number; y: number }) => {
    const current = roadDragRef.current
    if (!current) {
      const hit = buildingAt(tile.x, tile.y)
      if (!hit || BUILDING_BY_ID.get(hit.type)?.category !== "road") return
    }
    const drag = { start: current?.start ?? tile, end: tile }
    roadDragRef.current = drag
    setRoadDrag(drag)
  }

  const handleTilePaintEnd = () => {
    const drag = roadDragRef.current
    paintLast.current = null
    paintedTiles.current = new Set()
    demolishedIds.current = new Set()
    roadDragRef.current = null
    setRoadDrag(null)
    if (!drag) return
    if (demolishing) {
      void act("bulldozeRoadPath", { tiles: planRoadPath(cityRef.current, drag.start, drag.end).tiles }, "Road removed.")
      return
    }
    const roadType = placingDef ? roadTypeOfDef(placingDef.id) : null
    if (placing && roadType) {
      void act("placeRoadPath", { tiles: planRoadPath(cityRef.current, drag.start, drag.end, roadType).tiles, roadType }, "Road built.")
    }
  }

  // Drag preview with blocked tiles (Req 11.6).
  const roadPreview = useMemo(() => {
    if (!roadDrag) return null
    const roadType = (placingDef && roadTypeOfDef(placingDef.id)) || "dirt"
    const plan: RoadPathPlan = planRoadPath(city, roadDrag.start, roadDrag.end, roadType)
    return { tiles: plan.tiles, blocked: plan.blocked }
  }, [roadDrag, placingDef, city])

  const ghostTiles = useMemo(() => {
    if (!placing || !placingDef || !ghost) return null
    // Roads snap to even coordinates, same as placement.
    const gx = placingDef.category === "road" ? ghost.x - (((ghost.x % 2) + 2) % 2) : ghost.x
    const gy = placingDef.category === "road" ? ghost.y - (((ghost.y % 2) + 2) % 2) : ghost.y
    const tiles = footprintTiles(placingDef, gx, gy, placingRotation)
    const ok = !validatePlacement(city, { type: placing, x: ghost.x, y: ghost.y, rotation: placingRotation })
    return { tiles, ok }
  }, [placing, placingDef, ghost, placingRotation, city])

  // Tiles that could legally hold the current placement — the "buildable zone"
  // glow. Only positional rules count (bounds, occupancy, road adjacency);
  // cost/level are city-wide and shown by the ghost + catalog instead.
  const placeTiles = useMemo(() => {
    if (!placing || !placingDef || placingDef.category === "road" || placingDef.id === "city_hall") return null
    return validPlacementTiles(city, placing, placingRotation)
  }, [placing, placingDef, placingRotation, city])

  const moveGhostTiles = useMemo(() => {
    if (!moving || !movingBuilding || !movingDef || !moveGhost) return null
    const tiles = footprintTiles(movingDef, moveGhost.x, moveGhost.y, moving.rotation)
    const ok = !validateMove(city, { buildingId: moving.id, x: moveGhost.x, y: moveGhost.y, rotation: moving.rotation })
    return { tiles, ok }
  }, [moving, movingBuilding, movingDef, moveGhost, city])

  const startPlacing = (type: string) => {
    setUpgradingRoad(false)
    setHighlightCategory(null)
    setPlacing(type)
    setPlacingRotation(0)
    setMoving(null)
    setMoveGhost(null)
    setDemolishing(false)
    setSelectedId(null)
    setScreen("city")
    const def = BUILDING_BY_ID.get(type)
    showToast(`Placing ${def?.name ?? "building"} — ${def?.category === "road" ? "click or drag on the map" : "click a tile on the map"}.`)
  }

  const startMoving = (buildingId: string) => {
    const building = city.buildings.find((b) => b.id === buildingId)
    if (!building) return
    setUpgradingRoad(false)
    setMoving({ id: building.id, rotation: building.rotation })
    setMoveGhost(null)
    setPlacing(null)
    setGhost(null)
    setDemolishing(false)
    setSelectedId(building.id)
    setScreen("city")
    showToast(`Moving ${BUILDING_BY_ID.get(building.type)?.name ?? "building"} — click a new top-left tile.`)
  }

  const startUpgradingRoad = () => {
    setUpgradingRoad(true)
    setDemolishing(false)
    setPlacing(null)
    setGhost(null)
    setMoving(null)
    setMoveGhost(null)
    setSelectedId(null)
    setScreen("city")
    showToast("Upgrade tool — click a road piece to upgrade it to the next road type.")
  }

  const startDemolishing = () => {
    setUpgradingRoad(false)
    setDemolishing(true)
    setPlacing(null)
    setGhost(null)
    setMoving(null)
    setMoveGhost(null)
    setSelectedId(null)
    setScreen("city")
    showToast("Bulldoze mode — click a building (you will be asked to confirm) or drag along a road. City Hall is protected.")
  }

  // ---- panels, plots, bubbles ----

  const handlePanelToggle = (panel: PanelId) => {
    const result = togglePanel(openPanel, panel, cityRef.current)
    setOpenPanel(result.open)
    if (result.message) showToast(result.message)
  }

  const handlePlotSelect = (plotId: string) => {
    setSelectedPlotId(plotId)
    setSelectedId(null)
  }

  const handleBubbleTap = (_buildingId: string, complaint: Complaint) => {
    const category = menuCategoryForComplaint(complaint.type)
    setHighlightCategory(category)
    showToast(`${COMPLAINT_TYPES[complaint.type].message} Check the ${BUILD_MENU_CATEGORIES.find((c) => c.id === category)?.label ?? ""} menu.`)
  }

  const renderOpenPanel = () => {
    switch (openPanel) {
      case "inventory":
        return <InventoryPanel city={city} onDiscard={(id, qty) => act("discardItem", { itemId: id, qty })} />
      case "trade_depot": {
        const depot = findPanelBuilding(city, "trade_depot")
        if (!depot) return null
        return (
          <TradeDepotPanel
            city={city}
            buildingId={depot.id}
            now={now}
            onCity={(c) => {
              cityRef.current = c
              setCity(c)
            }}
            onCollect={(id) => act("collectListingProceeds", { listingId: id }, "Proceeds collected.")}
            onCancel={(id) => act("cancelListing", { listingId: id }, "Listing cancelled.")}
            onCollectReturn={(itemId) => act("collectReturnQueue", { itemId })}
            onPurchaseSlot={() => act("purchaseDepotSlot", { buildingId: depot.id }, "Listing slot purchased.")}
          />
        )
      }
      case "global_trade_hq":
        return <GlobalTradeHQPanel
            city={city}
            onVisitCity={(cityId) => {
              void api.getVisit(cityId).then((r) => {
                if (r.ok) enterVisit(r.snapshot, r.listings)
                else showToast(visitErrorMessage(r.error, "visit"))
              })
            }}
          />
      case "achievements":
        return <AchievementsPanel city={city} onClaim={(id, tier) => act("claimAchievementTier", { achievementId: id, tierIndex: tier }, "Reward claimed.")} />
      case "events":
        return <EventsPanel city={city} onClaim={() => act("claimEventReward", {}, "Event reward claimed.")} />
      default:
        return null
    }
  }

  const renderPlotCard = () => {
    const plot = selectedPlotId ? PLOTS.find((p) => p.id === selectedPlotId) : undefined
    if (!plot || city.unlockedPlots.includes(plot.id)) return null
    const cost = nextExpansionCost(city)
    return (
      <Card title={`Locked plot ${plot.gx + 1},${plot.gy + 1}`}>
        <p className="mn-muted">Expanding needs these special items:</p>
        <div className="mn-stat-list" data-testid="plot-cost">
          {SPECIAL_ITEM_IDS.filter((id) => (cost[id] ?? 0) > 0).map((id) => (
            <div key={id}>
              <Gem size={15} />
              <span>{SPECIAL_ITEMS[id].name}</span>
              <b className={(city.specialItems[id] ?? 0) >= (cost[id] ?? 0) ? "mn-ok" : "mn-bad"}>
                {fmt(city.specialItems[id] ?? 0)} / {fmt(cost[id] ?? 0)}
              </b>
            </div>
          ))}
        </div>
        <div className="mn-inspector-actions">
          <button className="mn-btn primary" onClick={() => act("expandPlot", { plotId: plot.id }, "Plot unlocked.")}>
            Expand
          </button>
          <button className="mn-btn" onClick={() => setSelectedPlotId(null)}>Close</button>
        </div>
      </Card>
    )
  }

  // ---- renderers per screen ----

  const renderOverview = () => (
    <div className="mn-grid cols-3 mn-overview-grid">
      <Card title="Mayor's standing" className="mn-standing-card">
        <div className="mn-level-row">
          <div>
            <span className="mn-kicker">CITY LEVEL</span>
            <b className="mn-big">{city.level}</b>
          </div>
          <div className="mn-xp">
            <div className="mn-meter-track slim"><i style={{ width: `${xpProgress}%` }} /></div>
            <small>
              {fmt(xpIntoLevel)} / {fmt(xpForNext)} XP to level {city.level + 1}
            </small>
          </div>
        </div>
      </Card>
      <Card title="City vitals">
        <div className="mn-stat-list">
          <div><Users size={15} /><span>Population</span><b>{fmt(stats.population)}</b></div>
          <div><Home size={15} /><span>Housing</span><b>{fmt(stats.housingCapacity)}</b></div>
          <div><Heart size={15} /><span>Happiness</span><b>{happinessLabel}</b></div>
          <div><Zap size={15} /><span>Jobs</span><b>{fmt(stats.jobs)}</b></div>
          <div><Gauge size={15} /><span>Employment</span><b>{Math.round(stats.employment * 100)}%</b></div>
          <div><MapIcon size={15} /><span>Connectivity</span><b>{stats.connectedBuildings}/{stats.totalBuildings}</b></div>
        </div>
      </Card>
      <Card title="Treasury">
        <div className="mn-stat-list">
          <div><Coins size={15} /><span>Coins</span><b>{fmt(Math.floor(city.simoleons))}</b></div>
          <div><Wallet size={15} /><span>Pending taxes</span><b>{fmt(city.pendingTaxes, 1)}</b></div>
          <div><Timer size={15} /><span>Tax income</span><b>{fmt(stats.taxPerHour, 1)}/h</b></div>
        </div>
        <button className="mn-btn primary block" onClick={() => act("collectTaxes", {}, "Taxes collected.")} disabled={city.pendingTaxes < 1}>
          Collect taxes
        </button>
      </Card>
      <Card title="Utilities" className="span-2">
        <Meter label="Power" value={stats.powerSupply} max={Math.max(stats.powerDemand, stats.powerSupply)} suffix={` / ${fmt(stats.powerDemand)} demand`} />
        <Meter label="Water" value={stats.waterSupply} max={Math.max(stats.waterDemand, stats.waterSupply)} suffix={` / ${fmt(stats.waterDemand)} demand`} />
        <div className="mn-stat-list">
          {NET_KINDS.map((kind) => {
            const c = stats.coverage[kind]
            if (!c.total) return null
            return (
              <div key={kind}>
                <span>{NET_ICON[kind]} {NET_LABEL[kind]}</span>
                <b className={c.served === c.total ? "mn-ok" : "mn-bad"}>{c.served}/{c.total} served</b>
              </div>
            )
          })}
          {stats.unservedHouses > 0 && <div><Zap size={15} /><span>Unserved houses</span><b className="mn-bad">{stats.unservedHouses}</b></div>}
        </div>
      </Card>
      <Card title="Warehouse">
        {RESOURCES.map((r) => (
          <Meter key={r} label={r[0].toUpperCase() + r.slice(1)} value={city.inventory[r]} max={capacity} />
        ))}
        <small className="mn-muted">Cap {fmt(capacity)} per resource (Warehouses add +{fmt(100)} each).</small>
      </Card>
      <Card title="Daily objectives" className="span-3">
        <div className="mn-objectives">
          {city.objectives.map((o) => (
            <ObjectiveRow key={o.id} objective={o} onClaim={() => act("claimObjective", { objectiveId: o.id })} />
          ))}
        </div>
        <div className="mn-objectives-foot">
          <small className="mn-muted">Resets daily (UTC). {PROGRESSION_FREE_REROLLS - city.rerollsUsed} free reroll{PROGRESSION_FREE_REROLLS - city.rerollsUsed === 1 ? "" : "s"} left.</small>
          <button className="mn-btn" onClick={() => act("rerollObjectives", {}, "Objectives rerolled.")} disabled={city.rerollsUsed >= PROGRESSION_FREE_REROLLS}>
            Reroll
          </button>
        </div>
      </Card>
    </div>
  )

  const renderMap = () => {
    const sceneGhost = placing ? ghostTiles?.tiles ?? null : moveGhostTiles?.tiles ?? null
    const sceneGhostOk = placing ? ghostTiles?.ok ?? true : moveGhostTiles?.ok ?? true
    // Range preview when placing a utility or municipal service.
    let ghostNet: NetKind | null = null
    let ghostRange = 0
    if (placingDef) {
      if (placingDef.provides?.power) { ghostNet = "power"; ghostRange = placingDef.provides.range }
      else if (placingDef.provides?.water) { ghostNet = "water"; ghostRange = placingDef.provides.range }
      else {
        const svc = serviceEntries(placingDef).find((s) => ["fire", "police", "clinic", "school", "sewage", "garbage", "transport"].includes(s.kind))
        if (svc) {
          ghostNet = svc.kind as NetKind
          ghostRange = svc.radius
        } else {
          // Req 11.8: draw the coverage radius of the selected Specialization building.
          const spec = specializationFor(placingDef.id)
          if (spec && spec.def.radius > 0) { ghostNet = "transport"; ghostRange = spec.def.radius }
        }
      }
    }
    // Drag-painted road types (dirt/street/avenue/highway) commit on pointer release;
    // there is no single-tile Confirm for them.
    const dragRoadPlacing = placing !== null && roadTypeOfDef(placing) !== null
    return (
      <div className="mn-map-wrap">
        {placing && (
          <div className="mn-placing-bar">
            <Hammer size={15} />
            <span>
              Placing <b>{placingDef?.name}</b>
              {placingDef && placingDef.buildSeconds > 0 && ` · ${fmtDuration(placingDef.buildSeconds * 1000)}`}
            </span>
            <button className="mn-btn small" onClick={() => setPlacingRotation((r) => ((r + 1) % 4) as 0 | 1 | 2 | 3)} title="Rotate footprint">
              <RotateCw size={13} /> Rotate
            </button>
            {compact && !dragRoadPlacing && (
              <button className="mn-btn small primary" disabled={!ghost} onClick={() => ghost && handleTileClick(ghost, true)}>
                <Check size={13} /> Confirm
              </button>
            )}
            <button className="mn-btn small" onClick={() => { setPlacing(null); setGhost(null) }}>
              <X size={13} /> Cancel
            </button>
          </div>
        )}
        {upgradingRoad && (
          <div className="mn-placing-bar">
            <ArrowUp size={15} />
            <span>Upgrade tool — click a road piece to upgrade it</span>
            <button className="mn-btn small" onClick={() => setUpgradingRoad(false)}>
              <X size={13} /> Cancel
            </button>
          </div>
        )}
        {demolishing && (
          <div className="mn-placing-bar demolish">
            <Trash2 size={15} />
            <span>
              Bulldozing — click a building to confirm, or <b>drag</b> along a road
            </span>
            <button className="mn-btn small" onClick={() => setDemolishing(false)}>
              <X size={13} /> Cancel
            </button>
          </div>
        )}
        {moving && movingDef && (
          <div className="mn-placing-bar move">
            <Move size={15} />
            <span>
              Moving <b>{movingDef.name}</b>
            </span>
            <button className="mn-btn small" onClick={() => setMoving((m) => (m ? { ...m, rotation: ((m.rotation + 1) % 4) as 0 | 1 | 2 | 3 } : m))} title="Rotate footprint">
              <RotateCw size={13} /> Rotate
            </button>
            {compact && (
              <button className="mn-btn small primary" disabled={!moveGhost} onClick={() => moveGhost && handleTileClick(moveGhost, true)}>
                <Check size={13} /> Confirm
              </button>
            )}
            <button className="mn-btn small" onClick={() => { setMoving(null); setMoveGhost(null) }}>
              <X size={13} /> Cancel
            </button>
          </div>
        )}
        {visit && <VisitBanner snapshot={visit.snapshot} onReturn={leaveVisit} onGift={visit.snapshot.ownerId.startsWith("global:") ? undefined : () => void giftVisited()} />}
        <div className={`mn-map is-3d${compact && !cityFullscreen && !mapTouchEnabled && !placing && !moving && !demolishing && !upgradingRoad ? " allows-page-scroll" : ""}`}>
          <CityScene3D
            buildings={visitScene ?? city.buildings}
            visiting={visitScene !== null}
            publishProjection
            selectedId={visitScene ? null : selectedId}
            ghostTiles={visitScene ? null : sceneGhost}
            ghostOk={sceneGhostOk}
            placeTiles={visitScene ? null : placeTiles}
            now={now}
            timeOfDay={
              visit
                ? regionTimeOfDay(
                    { timeOfDay: visit.snapshot.timeOfDay, regionTimeSettings: visit.snapshot.regionTimeSettings },
                    visit.snapshot.satelliteTheme ?? CAPITAL_REGION_ID,
                  )
                : regionTimeOfDay(city, city.satelliteTheme ?? CAPITAL_REGION_ID)
            }
            coverage={visitScene ? null : cov}
            overlay={visitScene ? null : overlay ?? (selected ? cov.load[selected.id]?.kind ?? null : null)}
            ghostNet={ghostNet}
            ghostRange={ghostRange}
            painting={placingDef?.category === "road" || demolishing}
            unlockedPlots={visitScene ? undefined : city.unlockedPlots}
            vehicles={vehicleSim.vehicles}
            congestion={vehicleSim.congestion}
            omega={visitScene ? undefined : city.omega}
            regionId={city.satelliteTheme ?? CAPITAL_REGION_ID}
            rail={visitScene ? undefined : city.rail}
            showTraffic={showTraffic && !visitScene}
            roadPreview={visitScene ? null : roadPreview}
            onPlotSelect={handlePlotSelect}
            onBubbleTap={handleBubbleTap}
            dealBubbles={visitScene ? undefined : dealBubbles}
            onDealTap={() => setScreen("shipments")}
            onTileClick={handleTileClick}
            onTileHover={handleTileHover}
            onTilePaint={handleTilePaint}
            onTilePaintEnd={handleTilePaintEnd}
          />
          {!visitScene && <VisualEffectsLayer effects={visualEffects} buildings={city.buildings} />}
          {compact && !cityFullscreen && !placing && !moving && !demolishing && !upgradingRoad && (
            <button type="button" className="mn-map-touch-mode" aria-pressed={mapTouchEnabled} onClick={() => setMapTouchEnabled((enabled) => !enabled)}>
              {mapTouchEnabled ? "Done moving map" : "Move map"}
            </button>
          )}
          <button
            type="button"
            className="mn-map-fs"
            onClick={() => setCityFullscreen((v) => !v)}
            aria-label={cityFullscreen ? "Exit full screen" : "Full screen"}
            title={cityFullscreen ? "Exit full screen (Esc)" : "Full screen"}
          >
            {cityFullscreen ? <Minimize2 size={16} /> : <Maximize2 size={16} />}
          </button>
        </div>
        {!visitScene && <TimeOfDayControl city={city} act={(kind, payload, msg) => act(kind, payload as never, msg)} />}
        <div className="mn-overlay-bar">
          <span className="mn-overlay-label">Coverage</span>
          {[
            ...ESSENTIAL_SERVICE_GROUPS.map((g) => ({ heading: g.label, key: g.id, kinds: ESSENTIAL_SERVICES.filter((s) => s.group === g.id).map((s) => s.net as NetKind) })),
            { heading: "Other", key: "other", kinds: NET_KINDS.filter((k) => !ESSENTIAL_SERVICES.some((s) => s.net === k)) },
          ].map((grp) => (
            <span key={grp.key} className="mn-overlay-group" data-testid={`coverage-group-${grp.key}`}>
              <span className="mn-overlay-label">{grp.heading}</span>
          {grp.kinds.map((kind) => {
            const svc = ESSENTIAL_SERVICES.find((s) => s.net === kind)
            const pct = svc ? Math.round(servicePercent[svc.id]) : null
            return (
              <button
                key={kind}
                className={`mn-btn small ${overlay === kind ? "primary" : ""}`}
                onClick={() => setOverlay((o) => (o === kind ? null : kind))}
                title={`Show ${NET_LABEL[kind]} coverage${pct !== null ? ` (${pct}% of zones covered)` : ""}`}
              >
                {NET_ICON[kind]} {NET_LABEL[kind]}
                {pct !== null && <b data-testid={`service-coverage-${svc!.id}`}> {pct}%</b>}
              </button>
            )
          })}
            </span>
          ))}
        </div>
        <div className="mn-map-foot">
          <span>
            GRID {GRID.width} × {GRID.height} · {fmt(stats.population)} residents · {hasLegacyHousing || zoneResidentStats.total > 0 ? `${happinessLabel} happy` : stats.population > 0 ? "happiness n/a" : "0% happy"}
          </span>
          <span className="mn-muted">
            {placingDef?.category === "road" ? "Drag to paint roads · " : demolishing ? "Drag to demolish · " : ""}{compact ? (cityFullscreen || mapTouchEnabled || placing || moving || demolishing || upgradingRoad ? "Drag pans · pinch zooms · tap selects" : "Swipe to scroll · tap Move map to pan") : "Left-drag pans · right-drag rotates · scroll zooms"}
          </span>
          {placing && placeTiles && placeTiles.length === 0 && <span className="mn-bad">No valid spots — it must touch a road connected to City Hall.</span>}
          {dragRoadPlacing
            ? "Drag across the map to lay the road"
            : (placing || moving) && (sceneGhost ? (sceneGhostOk ? (compact ? "Tap Confirm to place" : "Click to confirm") : "Can't place here") : compact ? "Tap the map" : "Hover the map")}
        </div>
      </div>
    )
  }

  const renderInspector = () => {
    if (!selected || !selectedDef) {
      return (
        <Card title={hasCityHall ? "City hall" : "Found your city"}>
          <p className="mn-muted">
            {hasCityHall
              ? "Click a building on the map to inspect it. Roads connect your city to City Hall — buildings touching the network work, the rest sit idle."
              : city.buildings.length === 0
                ? "Blank canvas! Open the Build menu and place your City Hall first — it anchors the road network. Then lay roads and everything else follows."
                : "You have roads but no City Hall yet — place City Hall next to the road network; it anchors connectivity."}
          </p>
          {!hasCityHall && (
            <button className="mn-btn primary" onClick={() => startPlacing("city_hall")}>
              <Building2 size={15} /> Place City Hall
            </button>
          )}
          <div className="mn-stat-list">
            <div><MapIcon size={15} /><span>Connected</span><b>{stats.connectedBuildings}/{stats.totalBuildings}</b></div>
            <div><Factory size={15} /><span>Buildings</span><b>{city.buildings.length}</b></div>
          </div>
        </Card>
      )
    }
    const working = isWorking(selected)
    const operational = selectedDef ? isOperational(selected, selectedDef, cov) : false
    const diag = selectedDef ? diagnose(selected, selectedDef, cov, city) : null
    const load = cov.load[selected.id]
    const upgradeCost = selectedDef.category === "housing" && !isTierZone(selected) && selected.level < HOUSING_UPGRADES.maxLevel ? scaledCost(selectedDef, selected.level + 1) : null
    const upgradeSeconds = selectedDef.category === "housing" ? selectedDef.buildSeconds * (HOUSING_UPGRADES.timeScale[selected.level + 1] ?? 1) : 0
    const readyJobs = selected.jobs.filter((j) => j.status === "ready").length
    const runningJobs = selected.jobs.filter((j) => j.status === "running").length
    const isAutoRun = selected.autoRun ?? selectedDef.autoRun ?? false
    const stateInfo = buildingStateInfo(selected)
    const timers = activeTimers(selected, now)
    const planView = planStageView(selected)
    const complaints = complaintRows(selected)
    const zoneDefId = isTierZone(selected) ? (selected.tier ?? residentialDefinitionIdForType(selected.type)) : undefined
    const zoneCapacity = zoneDefId ? residentialStageCapacity(zoneDefId, selected.evolutionStage ?? 0) : null
    const factoryDef = FACTORY_RECIPES[selected.type]
    const craftDef = ITEM_RECIPES[selected.type]
    const canUpgradeZone = isTierZone(selected) && !selected.plan && selected.status === "active" && selected.residents !== undefined

    return (
      <Card title={selectedDef.name}>
        <div className="mn-inspector-meta">
          <span className="mn-chip">{CATEGORY_LABEL[selectedDef.category]}</span>
          <span className="mn-chip">{selectedDef.width}×{selectedDef.height}</span>
          {selected.level > 1 && <span className="mn-chip">Level {selected.level}</span>}
          {selectedDef.unlockLevel > 1 && <span className="mn-chip">Unlocks L{selectedDef.unlockLevel}</span>}
        </div>
        <p className="mn-muted">
          {selectedDef.produces && `${fmt(selectedDef.produces.perHour, 1)} ${selectedDef.produces.resource}/h into a buffer of ${fmt(selectedDef.produces.bufferSize)}.`}
          {selectedDef.sells && `Sells ${selectedDef.sells.resources.join(" & ")} to residents within ${selectedDef.sells.customerRadius} cells — up to ${fmt(selectedDef.sells.maxPerHour, 0)}/h at ${fmt(selectedDef.sells.pricePerUnit)}c each.`}
          {selectedDef.recipe && `Recipe: ${costLabel(selectedDef.recipe.inputs)} → ${Object.entries(selectedDef.recipe.outputs).map(([r, n]) => `${fmt(n ?? 0)} ${r}`).join(", ")} in ${fmtDuration(selectedDef.recipe.durationSeconds * 1000)}.`}
          {selectedDef.provides && [`Provides ${[selectedDef.provides.power ? `${fmt(selectedDef.provides.power)} power` : "", selectedDef.provides.water ? `${fmt(selectedDef.provides.water)} water` : ""].filter(Boolean).join(" + ")}`, `range ${fmt(selectedDef.provides.range)}`].join(" · ") + "."}
          {selectedDef.needs && (selectedDef.needs.power || selectedDef.needs.water) && `Needs ${[selectedDef.needs.power ? `${fmt(selectedDef.needs.power)} power` : "", selectedDef.needs.water ? `${fmt(selectedDef.needs.water)} water` : ""].filter(Boolean).join(" + ")}.`}
          {serviceEntries(selectedDef).map((s) => `Service ${s.kind}: radius ${fmt(s.radius)}${s.capacity ? `, covers ${fmt(s.capacity)} households` : ""}.`).join(" ")}
          {selectedDef.category === "housing" &&
            (zoneCapacity !== null
              ? `Houses ${fmt(selected.residents ?? 0)} residents at stage ${(selected.evolutionStage ?? 0) + 1} (capacity ${fmt(zoneCapacity)}).`
              : `Houses ${fmt(HOUSING_CAPACITY[selectedDef.id] ?? 0)} people at level 1.`)}
          {selectedDef.taxBonus ? `Adds +${Math.round(selectedDef.taxBonus * 100)}% to city taxes.` : ""}
          {!selectedDef.produces && !selectedDef.sells && !selectedDef.recipe && !selectedDef.provides && !selectedDef.needs && serviceEntries(selectedDef).length === 0 && selectedDef.category !== "housing" && !selectedDef.taxBonus && "A civic building."}
        </p>
        <div className="mn-inspector-meta" data-testid="building-state">
          <span className={`mn-chip ${stateInfo.kind === "abandoned" ? "bad" : stateInfo.kind === "complete" ? "ok" : ""}`}>{stateInfo.label}</span>
          {!stateInfo.connected && <span className="mn-chip bad">connected: false</span>}
          {diag && diag !== "Under construction" && <span className="mn-chip bad">{diag}</span>}
        </div>
        {isTierZone(selected) && (
          <div className="mn-pill-row" data-testid="network-pills">
            {networkPills(cov, selected.id).map((pill) => (
              <span key={pill.kind} className={`mn-pill ${pill.state}`} data-net={pill.kind} data-state={pill.state}>
                {NET_ICON[pill.kind]} {NET_LABEL[pill.kind]} · {pill.state === "served" ? "served" : pill.state === "unserved" ? "unserved" : "n/a"}
              </span>
            ))}
          </div>
        )}
        {complaints.length > 0 && (
          <div className="mn-complaints" data-testid="complaint-list">
            <h5>{selected.abandoned ? "Why residents left" : "Resident complaints"}</h5>
            {complaints.map((c) => (
              <button key={c.id} className="mn-complaint" onClick={() => { setHighlightCategory(c.menuCategory); setScreen("build") }}>
                <span>{c.message}</span>
                <small>Fix: {c.menuLabel}</small>
              </button>
            ))}
          </div>
        )}
        {planView && (
          <div className="mn-plan" data-testid="plan-stage">
            <h5>Building plan · stage {planView.stage}/{planView.stageCount}</h5>
            {planView.rows.map((row) => {
              const held = Math.floor(city.inventory[row.material as keyof typeof city.inventory] ?? 0)
              const remaining = row.required - row.delivered
              const canDeliver = !planView.started && remaining > 0 && held > 0
              return (
                <div key={row.material} className="mn-plan-row">
                  <span className="mn-plan-name">{row.material.replace(/_/g, " ")}</span>
                  <b className={row.delivered >= row.required ? "mn-ok" : ""}>{fmt(row.delivered)} / {fmt(row.required)}</b>
                  <button
                    className="mn-btn small"
                    disabled={!canDeliver}
                    title={canDeliver ? `Deliver ${Math.min(remaining, held)} from inventory` : planView.started ? "Stage already running" : remaining <= 0 ? "Fully delivered" : "None in inventory"}
                    onClick={() => act("deliverMaterial", { buildingId: selected.id, material: row.material as never, qty: Math.min(remaining, held) }, "Delivered.")}
                  >
                    Deliver
                  </button>
                  {!planView.started && remaining > 0 && held < remaining && (
                    <small className="mn-plan-hint mn-muted">Have {held} · {materialSourceHint(row.material)}</small>
                  )}
                </div>
              )
            })}
            {!planView.started && (
              <button
                className="mn-btn primary"
                data-testid="start-plan-stage"
                disabled={!planView.ready}
                title={planView.ready ? "Start this stage's construction" : "Deliver every required material first"}
                onClick={() => act("startPlanStage", { buildingId: selected.id }, "Construction started.")}
              >
                <ArrowUp size={14} /> Start upgrade{planView.durationSeconds > 0 ? ` · ${fmtDuration(planView.durationSeconds * 1000)}` : ""}
              </button>
            )}
            {planView.started && <small className="mn-muted">All materials delivered — stage in progress.</small>}
          </div>
        )}
        {load && (
          <div className="mn-stat-list">
            <div><Gauge size={15} /><span>{NET_LABEL[load.kind]} load</span><b>{fmt(load.used)}/{fmt(load.capacity)} · range {fmt(load.range)}</b></div>
          </div>
        )}
        <div className="mn-stat-list">
          <div><Check size={15} /><span>Status</span><b>{selected.abandoned ? "Abandoned" : selected.status === "under_construction" ? "Under construction" : operational ? "Working" : working ? "Idle (no coverage)" : "Idle (no road)"}</b></div>
          {isTierZone(selected) && (
            <div data-testid="zone-residents"><Users size={15} /><span>Residents</span><b>{fmt(selected.residents ?? 0)}{selected.abandoned ? " (left)" : ""}</b></div>
          )}
          {selectedDef.produces && (
            <div><Package size={15} /><span>Buffer</span><b>{fmt(selected.buffer, 1)}/{fmt(selectedDef.produces.bufferSize)}</b></div>
          )}
          {selectedDef.recipe && (
            <div><Factory size={15} /><span>Jobs</span><b>{runningJobs} running · {readyJobs} ready</b></div>
          )}
        </div>
        {timers.length > 0 && (
          <div className="mn-timer-list" data-testid="timers">
            {timers.map((tm) => (
              <div key={tm.key} className="mn-timer">
                <Timer size={15} />
                <span>{tm.label}</span>
                <b>{fmtDuration(tm.remainingMs)}</b>
              </div>
            ))}
          </div>
        )}
        {(factoryDef || craftDef) && selected.status === "active" && (
          <div className="mn-job-panel" data-testid="job-panel">
            <h5>Jobs</h5>
            {selected.jobs.map((job) => (
              <div key={job.id} className={`mn-job ${job.status}`}>
                <small className="mn-job-name">{(job.recipeId ?? "job").replace(/_/g, " ")}</small>
                <small>{job.status === "ready" ? "Ready" : fmtDuration(job.endsAt - now)}</small>
                {job.startedByUsername ? <small className="mn-muted">by {job.startedByUsername}</small> : null}
                {job.status === "ready" ? (
                  <button className="mn-btn small primary" onClick={() => act(factoryDef ? "collectFactoryJob" : "collectCraftJob", { buildingId: selected.id, jobId: job.id }, "Collected.")}>Collect</button>
                ) : (
                  <button className="mn-btn small" onClick={() => act(factoryDef ? "cancelFactoryJob" : "cancelCraftJob", { buildingId: selected.id, jobId: job.id }, "Job cancelled.")}>Cancel</button>
                )}
              </div>
            ))}
            {!selected.jobs.length && <small className="mn-muted">No jobs yet.</small>}
            <div className="mn-inspector-actions">
              {(factoryDef?.recipes ?? craftDef?.recipes ?? []).map((r) => {
                const locked = city.level < r.unlockLevel
                const inputs = ("inputs" in r ? Object.entries(r.inputs ?? {}) : []) as [string, number | undefined][]
                const inputText = inputs.length ? `uses ${inputs.map(([k, v]) => `${v ?? 0} ${k.replace(/_/g, " ")}`).join(", ")}` : "no inputs needed"
                const missing = inputs.some(([k, v]) => (v ?? 0) > 0 && (city.inventory[k as keyof typeof city.inventory] ?? 0) < (v ?? 0))
                return (
                  <div key={r.id} className="mn-recipe">
                    <button
                      className="mn-btn small"
                      disabled={locked || missing}
                      title={locked ? `Unlocks at city level ${r.unlockLevel}` : `${inputText} · ${fmtDuration(r.durationSeconds * 1000)}`}
                      onClick={() => act(factoryDef ? "startFactoryJob" : "startCraftJob", { buildingId: selected.id, recipeId: r.id as never }, "Job started.")}
                    >
                      Start {r.id.replace(/^craft_/, "").replace(/_/g, " ")}
                    </button>
                    <small className="mn-muted">
                      {inputText} · {fmtDuration(r.durationSeconds * 1000)}
                      {locked ? ` · unlocks L${r.unlockLevel}` : missing ? " · missing materials" : ""}
                    </small>
                  </div>
                )
              })}
            </div>
          </div>
        )}
        <div className="mn-inspector-actions">
          {selected.type === "city_hall" && (
            <button className="mn-btn primary" onClick={() => act("collectTaxes", {}, "Taxes collected.")} disabled={city.pendingTaxes < 1}>
              Collect {fmt(city.pendingTaxes, 0)} pending taxes
            </button>
          )}
          {(selectedDef.produces || selectedDef.sells) && (
            <button className="mn-btn primary" onClick={() => act("collectBuildingOutput", { buildingId: selected.id })} disabled={Math.floor(selected.buffer) < 1}>
              Collect {selectedDef.sells ? `${fmt(Math.floor(selected.buffer))} coins` : `${fmt(Math.floor(selected.buffer))} ${selectedDef.produces?.resource ?? ""}`}
            </button>
          )}
          {selectedDef.recipe && readyJobs > 0 && (
            <button className="mn-btn primary" onClick={() => act("collectBuildingOutput", { buildingId: selected.id })}>
              Collect {readyJobs} job{readyJobs === 1 ? "" : "s"}
            </button>
          )}
          {selectedDef.recipe && (
            <button
              className="mn-btn"
              onClick={() => act("setBuildingAutoRun", { buildingId: selected.id, autoRun: !isAutoRun }, isAutoRun ? "Auto-run off — start jobs manually." : "Auto-run on.")}
            >
              {isAutoRun ? "Auto-run: ON" : "Auto-run: OFF"}
            </button>
          )}
          {canAutoDeliver && planView && (
            <button className="mn-btn primary" onClick={() => void finishConstructionNow()}>
              <Zap size={14} /> Finish now
            </button>
          )}
          {canUpgradeZone && (
            <button className="mn-btn" onClick={() => act("requestResidentialUpgrade", { buildingId: selected.id }, "Upgrade plan started.")}>
              <ArrowUp size={14} /> Request upgrade
            </button>
          )}
          {(() => {
            const hqRegion = exportHqRegionId(selected.type)
            if (!hqRegion) return null
            return (
              <button
                className="mn-btn"
                data-testid="open-export-hq"
                onClick={() => setExportHqOpen(exportHqOpen === selected.id ? null : selected.id)}
              >
                {exportHqOpen === selected.id ? "Close Export HQ" : "Open Export HQ"}
              </button>
            )
          })()}
          {selectedDef.category === "road" && (
            <button className="mn-btn" onClick={() => act("upgradeRoad", { segmentId: selected.id }, "Road upgraded.")}>
              <ArrowUp size={14} /> Upgrade road
            </button>
          )}
          {upgradeCost && (
            <button className="mn-btn" onClick={() => act("upgradeBuilding", { buildingId: selected.id }, "Upgrade started.")} disabled={!canAffordUpgrade(city, upgradeCost)}>
              <ArrowUp size={14} /> Upgrade to L{selected.level + 1} · {costLabel(upgradeCost)} · {fmtDuration(upgradeSeconds * 1000)}
            </button>
          )}
          {!selectedDef.fixed && (
            <>
              <button className="mn-btn" onClick={() => startMoving(selected.id)} disabled={moving?.id === selected.id}>
                <Move size={14} /> {moving?.id === selected.id ? "Moving…" : "Move"}
              </button>
              <button
                className="mn-btn danger"
                onClick={() =>
                  selectedDef.category === "road"
                    ? act("bulldozeRoadPath", { tiles: [{ x: selected.x, y: selected.y }] }, "Road removed.")
                    : setBulldozeTarget(selected.id)
                }
              >
                <Trash2 size={14} /> Bulldoze
              </button>
            </>
          )}
        </div>
      </Card>
    )
  }

  const renderCity = () => (
    <div className="mn-city-layout">
      {renderMap()}
      <div className="mn-side">
        {visit ? (
          depotOpen && <VisitDepotPanel listings={visit.listings} city={city} busy={depotBusy} message={depotMessage} onBuy={(l) => void buyFromVisitedDepot(l)} onClose={() => setDepotOpen(false)} />
        ) : (
          <>
            {exportHqOpen && selected?.id === exportHqOpen && exportHqRegionId(selected.type) && (
              <ExportHqPanel
                city={city}
                buildingId={selected.id}
                now={now}
                act={(kind, payload, msg) => act(kind, payload as never, msg)}
              />
            )}
            {openPanel && renderOpenPanel()}
            {renderPlotCard()}
            {renderInspector()}
          </>
        )}
      </div>
    </div>
  )

  const renderBuild = () => {
    const q = buildQuery.trim().toLowerCase()
    const defMatches = (def: BuildingDef) => !q || def.name.toLowerCase().includes(q)
    // Specialization items render through spec groups, so filter those too: a query matching
    // the spec or sub-group name keeps all of its items, otherwise match on building name.
    const specGroups = specializationGroups(city)
      .map((g) => {
        if (!q) return g
        const specMatch = g.spec.name.toLowerCase().includes(q)
        const items = g.items.filter((d) => specMatch || defMatches(d))
        const subGroups = g.subGroups
          .map((sg) => ({
            ...sg,
            items: sg.items.filter((d) => specMatch || sg.name.toLowerCase().includes(q) || defMatches(d)),
          }))
          .filter((sg) => sg.items.length > 0)
        return { ...g, items: g.subGroups.length ? [] : items, subGroups }
      })
      .filter((g) => !q || g.items.length > 0 || g.subGroups.some((sg) => sg.items.length > 0))
    const groups = buildMenuGroups(undefined, grantedDesigns)
    const noResults =
      q.length > 0 &&
      !groups.some((g) => (g.id === "specializations" ? specGroups.length > 0 : g.items.some(defMatches)))
    return (
    <div className="mn-build-layout">
      <Card title="Build menu" className={`mn-build-list${compact ? " mn-bottom-sheet" : ""}`}>
        <div className="mn-build-tools">
          {!hasCityHall && (
            <button className="mn-btn small primary" onClick={() => startPlacing("city_hall")}>
              <Building2 size={13} /> Place City Hall
            </button>
          )}
          <button className={`mn-btn small ${upgradingRoad ? "primary" : ""}`} onClick={startUpgradingRoad}>
            <ArrowUp size={13} /> Upgrade road
          </button>
          <button className={`mn-btn small ${demolishing ? "primary" : ""}`} onClick={startDemolishing}>
            <Trash2 size={13} /> Bulldoze
          </button>
        </div>
        <div className="mn-build-search">
          <Search size={14} />
          <input
            className="mn-panel-input"
            type="search"
            aria-label="Search buildings"
            placeholder="Search buildings…"
            value={buildQuery}
            onChange={(e) => setBuildQuery(e.target.value)}
          />
          {buildQuery && (
            <button type="button" className="mn-btn small" aria-label="Clear search" onClick={() => setBuildQuery("")}>
              <X size={13} />
            </button>
          )}
        </div>
        {noResults && <p className="mn-muted" data-testid="build-search-empty">No buildings match “{buildQuery.trim()}”.</p>}
        {groups.map((group) => {
          const items = q ? group.items.filter(defMatches) : group.items
          if (!items.length) return null
          const renderItem = (def: BuildingDef) => {
            const item = buildItemState(city, def)
            return (
              <button key={def.id} className={`mn-build-item ${item.locked ? "is-locked" : ""}`} onClick={() => !item.locked && startPlacing(def.id)} disabled={item.locked}>
                <span className="mn-glyph-lg">{GLYPH[def.id] ?? "⌂"}</span>
                <span className="mn-build-info">
                  <b>{def.name}</b>
                  <small>
                    {def.width}×{def.height}
                    {def.buildSeconds > 0 ? ` · ${fmtDuration(def.buildSeconds * 1000)}` : " · instant"}
                  </small>
                  {specializationBuildingInfo(def.id) && <small className="mn-muted">{specializationBuildingInfo(def.id)}</small>}
                  <small className="mn-cost">{costLabel(def.cost)}</small>
                </span>
                {item.locked ? (
                  <span className="mn-lock"><Lock size={13} /> {item.lockReason}</span>
                ) : !item.affordable ? (
                  <span className="mn-lock">Can't afford</span>
                ) : (
                  <ChevronRight size={15} />
                )}
              </button>
            )
          }
          return (
            <div key={group.id} className={`mn-build-group ${highlightCategory === group.id ? "is-highlighted" : ""}`} data-category={group.id}>
              <h4>{group.label}</h4>
              {group.id === "specializations"
                ? specGroups.map((g) => (
                    <div key={g.spec.id} className="mn-spec-group" data-spec={g.spec.id}>
                      <h5>
                        {g.spec.name}{" "}
                        {g.locked ? (
                          <span className="mn-lock"><Lock size={12} /> Locked · unlocks at Population {fmt(g.threshold)} (now {fmt(g.population)})</span>
                        ) : (
                          <span className="mn-chip ok">Unlocked</span>
                        )}
                      </h5>
                      <small className="mn-muted" data-testid={`spec-summary-${g.spec.id}`}>
                        Unlock Population {fmt(g.threshold)} · Owned {g.owned} · Total bonus {formatTotalBonus(g.totalBonus)}
                      </small>
                      {g.subGroups.length
                        ? g.subGroups.map((sg) => (
                            <div key={sg.id} className="mn-worship-group" data-worship={sg.id}>
                              <h6>{sg.icon} {sg.name}</h6>
                              {sg.items.map(renderItem)}
                            </div>
                          ))
                        : g.items.map(renderItem)}
                    </div>
                  ))
                : items.map(renderItem)}
            </div>
          )
        })}
      </Card>
      <Card title="How building works">
        <ul className="mn-tips">
          <li>Everything sits on a {GRID.width}×{GRID.height} grid with a wild border you can't build on. Houses take 2×2 cells; roads are 2 cells wide and snap together.</li>
          <li>Select a road and drag across the map to paint a run — or click tile by tile. Construction takes time; roads are instant.</li>
          <li>Buildings only work when they touch a road connected to City Hall.</li>
          <li>Power, water, fire, police, clinic and school coverage is limited — build enough providers and keep them in range.</li>
          <li>Farms, mines and factories run automatically when connected and supplied; shops sell stock for coins.</li>
          <li>Houses level up to 3 for more residents — clinics and schools are needed for levels above 2.</li>
          <li>Spend coins to earn XP and unlock bigger buildings.</li>
        </ul>
      </Card>
    </div>
    )
  }

  const renderProduction = () => {
    const producers = city.buildings
      .map((b) => ({ b, def: BUILDING_BY_ID.get(b.type) }))
      .filter((e): e is { b: Building; def: BuildingDef } => Boolean(e.def && (e.def.produces || e.def.recipe || e.def.sells)))
    if (!producers.length) {
      return (
        <Card title="Production">
          <p className="mn-muted">No production buildings yet. Build a Farm, Forestry Camp, or Quarry to start producing resources — factories and shops turn them into goods and coins automatically.</p>
          <button className="mn-btn primary" onClick={() => { setScreen("build"); }}>Open the build catalog</button>
        </Card>
      )
    }
    return (
      <div className="mn-prod-list">
        {producers.map(({ b, def }) => {
          const working = isWorking(b)
          const operational = isOperational(b, def, cov)
          const diag = diagnose(b, def, cov, city)
          const autoRun = b.autoRun ?? def.autoRun ?? false
          return (
            <Card key={b.id} title={def.name}>
              <div className="mn-prod-meta">
                <span className={`mn-chip ${operational ? "ok" : "bad"}`}>{operational ? "Working" : b.status === "under_construction" ? "Building…" : diag ?? "Idle"}</span>
                {def.recipe && <span className={`mn-chip ${autoRun ? "ok" : ""}`}>{autoRun ? "Auto" : "Manual"}</span>}
              </div>
              {def.sells && (
                <>
                  <p className="mn-muted">
                    Sells {def.sells.resources.join(" & ")} within {def.sells.customerRadius} cells · up to {fmt(def.sells.maxPerHour, 0)}/h · {fmt(def.sells.pricePerUnit)}c/unit
                  </p>
                  <Meter label="Coins earned" value={b.buffer} max={SHOP_BUFFER_PREVIEW} suffix=" in buffer" />
                  <button className="mn-btn primary" onClick={() => act("collectBuildingOutput", { buildingId: b.id })} disabled={Math.floor(b.buffer) < 1}>
                    Collect {fmt(Math.floor(b.buffer))} coins
                  </button>
                </>
              )}
              {def.produces && (
                <>
                  <Meter label="Buffer" value={b.buffer} max={def.produces.bufferSize} suffix={` · ${fmt(def.produces.perHour, 1)}/h`} />
                  <button className="mn-btn primary" onClick={() => act("collectBuildingOutput", { buildingId: b.id })} disabled={Math.floor(b.buffer) < 1}>
                    Collect {fmt(Math.floor(b.buffer))} {def.produces.resource}
                  </button>
                </>
              )}
              {def.recipe && (
                <>
                  <p className="mn-muted">
                    {costLabel(def.recipe.inputs)} → {Object.entries(def.recipe.outputs).map(([r, n]) => `${fmt(n ?? 0)} ${r}`).join(", ")} · {fmtDuration(def.recipe.durationSeconds * 1000)} per job · {def.recipe.jobSlots} slot{def.recipe.jobSlots === 1 ? "" : "s"}
                  </p>
                  <div className="mn-job-list">
                    {b.jobs.map((job) => {
                      const pct = job.status === "ready" ? 100 : Math.min(100, ((now - job.startedAt) / (job.endsAt - job.startedAt)) * 100)
                      return (
                        <div key={job.id} className={`mn-job ${job.status}`}>
                          <div className="mn-meter-track slim"><i style={{ width: `${pct}%` }} /></div>
                          <small>{job.status === "ready" ? "Ready" : fmtDuration(job.endsAt - now)}</small>
                          {job.startedByUsername ? <small className="mn-muted">by {job.startedByUsername}</small> : null}
                          {job.status === "running" && (
                            <button className="mn-btn small" onClick={() => act("cancelProductionJob", { jobId: job.id }, "Job cancelled (50% refund).")}>Cancel</button>
                          )}
                        </div>
                      )
                    })}
                    {!b.jobs.length && <small className="mn-muted">No jobs yet.</small>}
                  </div>
                  <div className="mn-prod-actions">
                    {!autoRun && (
                      <button className="mn-btn primary" onClick={() => act("startProductionJob", { buildingId: b.id }, "Job started.")} disabled={!canStartJob(city, b, cov)}>
                        Start job
                      </button>
                    )}
                    {autoRun && <small className="mn-muted">Runs automatically — outputs go straight to the warehouse.</small>}
                    <button className="mn-btn" onClick={() => act("setBuildingAutoRun", { buildingId: b.id, autoRun: !autoRun })}>
                      {autoRun ? "Switch to manual" : "Switch to auto"}
                    </button>
                    {b.jobs.some((j) => j.status === "ready") && (
                      <button className="mn-btn" onClick={() => act("collectBuildingOutput", { buildingId: b.id })}>Collect outputs</button>
                    )}
                  </div>
                  {!autoRun && !canStartJob(city, b, cov) && <small className="mn-muted">{diag ?? "Needs inputs in the warehouse and a free slot."}</small>}
                </>
              )}
            </Card>
          )
        })}
      </div>
    )
  }

  const placeholder = (title: string, body: string) => (
    <Card title={title} className="mn-placeholder">
      <div className="mn-placeholder-icon"><Store size={34} /></div>
      <h3>{title}</h3>
      <p>{body}</p>
      <span className="mn-chip">Release 2</span>
    </Card>
  )

  const renderProfile = () => (
    <div className="mn-grid cols-2">
      <Card title="Profile">
        <div className="mn-profile">
          <span className="mn-avatar">{username.slice(0, 1).toUpperCase()}</span>
          <div>
            <b>{username}</b>
            <small>City: {city.id}</small>
            <small>Level {city.level} · {fmt(xpIntoLevel)}/{fmt(xpForNext)} XP</small>
          </div>
        </div>
        <div className="mn-stat-list">
          <div><Building2 size={15} /><span>Buildings</span><b>{city.buildings.length}</b></div>
          <div><Users size={15} /><span>Population</span><b>{fmt(stats.population)}</b></div>
          <div><Coins size={15} /><span>Coins earned (ledger)</span><b>{fmt(ledgerNet(city))}</b></div>
        </div>
        {onLogout && <button className="mn-btn danger" onClick={onLogout}>Sign out</button>}
      </Card>
      <Card title="Recent ledger" className="mn-ledger">
        {[...city.ledger].reverse().slice(0, 30).map((entry) => (
          <div key={entry.id} className="mn-ledger-row">
            <span className="mn-ledger-kind">{entry.kind.replace(/_/g, " ")}</span>
            <span className="mn-ledger-reason">{entry.reason}</span>
            <b className={entry.delta >= 0 ? "pos" : "neg"}>
              {entry.delta >= 0 ? "+" : ""}
              {fmt(entry.delta)} {entry.resource}
            </b>
          </div>
        ))}
        {!city.ledger.length && <p className="mn-muted">No transactions yet.</p>}
      </Card>
    </div>
  )

  const screens: Partial<Record<ScreenId, () => React.ReactNode>> = {
    overview: renderOverview,
    build: renderBuild,
    production: renderProduction,
    region: () => <RegionPanel onVisit={enterVisit} />,
    rankings: () => <RankingsPanel />,
    community: () => <CommunityPanel />,
    showcase: () => <ShowcasePanel onVisit={enterVisit} />,
    world: () => <WorldPanel onVisit={enterVisit} />,
    economy: () => <EconomyPanel city={city} now={now} act={(kind, payload, msg) => act(kind as never, payload as never, msg)} />,
    // Phase E panels
    shipments: () => <ShipmentsPanel city={city} act={(kind, payload, msg) => act(kind, payload as never, msg)} now={now} />,
    port: () => (
      <PortPanel
        onCity={(c) => {
          cityRef.current = c
          setCity(c)
        }}
      />
    ),
    rail: () => <RailPanel city={city} act={(kind, payload, msg) => act(kind, payload as never, msg)} />,
    trainShop: () => <TrainShopPanel city={city} act={(kind, payload, msg) => act(kind as never, payload as never, msg)} />,
    deliveries: () => <DeliveryTasksPanel city={city} now={now} act={(kind, payload, msg) => act(kind as never, payload as never, msg)} />,
    omega: () => <OmegaPanel city={city} now={now} act={(kind, payload, msg) => act(kind as never, payload as never, msg)} onOpen={setScreen} />,
    neomall: () => <NeoMallPanel city={city} act={(kind, payload, msg) => act(kind as never, payload as never, msg)} />,
    neobank: () => <NeoBankPanel city={city} act={(kind, payload, msg) => act(kind as never, payload as never, msg)} />,
    skybridge: () => <SkyBridgePanel city={city} act={(kind, payload, msg) => act(kind as never, payload as never, msg)} />,
    vu: () => <VuTowerPanel city={city} now={now} act={(kind, payload, msg) => act(kind, payload as never, msg)} />,
    meteorology: () => <MeteorologyPanel city={city} act={(kind, payload, msg) => act(kind, payload as never, msg)} />,
    disasters: () => <DisasterPanel city={city} act={(kind, payload, msg) => act(kind, payload as never, msg)} />,
    satellite: () => (
      <SatellitePanel
        city={city}
        onCity={(c) => {
          cityRef.current = c
          setCity(c)
        }}
      />
    ),
    contests: () => (
      <div className="mn-grid cols-2">
        <CompetitionsPanel />
        <SeasonPanel onClaimed={() => void api.loadCity().then((r) => r.ok && adoptHeldCity())} />
        <DesignChallengePanel onGranted={setGrantedDesigns} city={city} act={(kind, payload, msg) => act(kind, payload as never, msg)} />
        <ContestPanel onCity={adoptStoreCity} />
      </div>
    ),
    airport: () => <AirportPanel onCity={adoptStoreCity} />,
    epic: () => <EpicProjectsPanel onCity={adoptStoreCity} />,
    manor: () => <ManorPanel onChanged={() => void api.loadCity().then((r) => r.ok && adoptHeldCity())} />,
    pass: () => <MayorsPassPanel onCity={adoptStoreCity} />,
    store: () => (
      <div className="mn-grid cols-2">
        <PremiumStorePanel city={city} onCity={adoptStoreCity} />
        <ArchitectShopPanel city={city} now={now} act={(kind, payload, msg) => act(kind, payload as never, msg)} />
        <VipClubPanel onCity={adoptStoreCity} />
      </div>
    ),
    profile: renderProfile,
  }

  // One screen navigation, shown on whichever page is visible (header on My City, page bar elsewhere;
  // the bottom bar on Compact_Layout, Req 21.1).
  const renderScreenButton = ({ id, label, icon: ScreenIcon }: (typeof SCREENS)[number]) => (
    <button key={id} disabled={isVisiting(visitedCityId) && id !== "city"} aria-current={screen === id ? "page" : undefined} className={`mn-nav-btn ${screen === id ? "active" : ""}`} onClick={(event) => { setScreen(id); if (id !== "city") { setPlacing(null); setDemolishing(false) }; event.currentTarget.closest("details")?.removeAttribute("open") }}>
      <ScreenIcon size={15} />
      {label}
    </button>
  )
  const screenNav = (
    <nav className="mn-header-nav" aria-label="City navigation" data-hud="build-bar">
      {SCREENS.filter((item) => PRIMARY_SCREENS.includes(item.id)).map(renderScreenButton)}
      <details className="mn-more-nav">
        <summary className={`mn-nav-btn ${!PRIMARY_SCREENS.includes(screen) ? "active" : ""}`}>
          <Globe size={15} /> More <ChevronRight size={13} className="mn-more-chevron" />
        </summary>
        <div className="mn-more-menu">
          {SCREEN_GROUPS.map((group) => (
            <div className="mn-more-group" key={group.label}>
              <span>{group.label}</span>
              {SCREENS.filter((item) => group.ids.includes(item.id)).map(renderScreenButton)}
            </div>
          ))}
        </div>
      </details>
    </nav>
  )
  const cityName = subredditName ?? "Your city"
  const cityNameCap = cityName.charAt(0).toUpperCase() + cityName.slice(1)
  const header = (
    <header className="mn-city-header" data-hud="currency-bar">
      <div className="mn-brand">
        <span className="mn-logo"><Home size={20} /></span>
        <div>
          <b>Mayor's Network</b>
          <small>{subredditName ? `r/${subredditName} · ${username}` : username}</small>
        </div>
      </div>
      {screen === "city" && screenNav}
      <CitySearch onVisit={(snap) => enterVisit(snap, [])} onError={showToast} />
      <div className="mn-topstats">
        <span className={`mn-stat-chip coins${hudEffectClass(visualEffects, "currency")}`} title="Simoleons"><Icon id={iconId.currency("simoleons")} size={32} className="mn-chip-icon" /> {fmt(Math.floor(city.simoleons))}</span>
        <span className="mn-stat-chip" title={CURRENCY_LABELS.cityCash}><Icon id={iconId.currency("cityCash")} size={32} className="mn-chip-icon" /> {fmt(city.cityCash)}</span>
        {ownsOmegaBuilding(city) && (
          <span className="mn-stat-chip" title="NeoSimoleons" data-testid="neo-simoleons"><Icon id={iconId.currency("neoSimoleons")} size={32} className="mn-chip-icon" /> N {fmt(Math.floor(city.omega?.neoSimoleons ?? 0))}</span>
        )}
        <span className="mn-stat-chip" title="City level"><b>L{city.level}</b></span>
        <span className="mn-stat-chip" title="XP toward next level">XP {fmt(xpIntoLevel)} / {fmt(xpForNext)}</span>
        <span className="mn-stat-chip" title="City rank"><b>{RANK_LABEL[rankForCityLevel(city.level)]}</b></span>
        <span className="mn-stat-chip" title="Population"><Users size={13} /> {fmt(stats.population)}</span>
        <span className="mn-stat-chip" title="Happiness"><Heart size={13} /> {happinessLabel}</span>
        <span className="mn-stat-chip taxes" title="Pending taxes"><Wallet size={13} /> {fmt(city.pendingTaxes, 0)}</span>
        <button className={`mn-btn small ${showTraffic ? "primary" : ""}`} aria-pressed={showTraffic} onClick={() => setShowTraffic((v) => !v)} title="Toggle traffic overlay">
          <Car size={14} /> Traffic
        </button>
      </div>
      <div className="mn-panel-toggles">
        {PANEL_IDS.map((id) => (
          <button key={id} disabled={isVisiting(visitedCityId)} className={`mn-btn small ${openPanel === id ? "primary" : ""}`} aria-pressed={openPanel === id} onClick={() => handlePanelToggle(id)}>
            {PANEL_LABEL[id]}
          </button>
        ))}
      </div>
    </header>
  )

  return (
    <div className={`mn-shell layout-${layoutMode}${screen === "city" && cityFullscreen ? " city-fullscreen" : ""}`}>
      {!connection.online && (
        <div role="alert" data-testid="connection-lost-banner" style={{ position: "fixed", top: 0, left: 0, right: 0, zIndex: 1000, background: "#7a1f1f", color: "#fff", padding: "8px 12px", textAlign: "center" }}>
          {connection.restoring ? "Connection restored. Reloading your city…" : "Connection lost. Actions are paused until the connection returns."}
        </div>
      )}
      {/* The city view stays mounted (hidden) so the WebGL canvas isn't torn down and recreated on every screen switch. */}
      <div className="mn-city-page" style={{ display: screen === "city" ? "flex" : "none" }}>
        {header}
        <div className="mn-city-body">{renderCity()}</div>
      </div>
      {screen !== "city" && (
        <div className="mn-page">
          <div className="mn-page-bar">
            <div className="mn-page-brand"><span className="mn-logo"><Home size={19} /></span><span><b>Mayor&apos;s Network</b><small>{subredditName ? `r/${subredditName}` : "YOUR CITY, YOUR STORY"}</small></span></div>
            {screenNav}
            <CitySearch onVisit={(snap) => enterVisit(snap, [])} onError={showToast} />
            <div className="mn-page-stats">
              <span className="mn-stat-chip" title="City level"><b>L{city.level}</b></span>
              <span className="mn-stat-chip" title="City rank"><b>{RANK_LABEL[rankForCityLevel(city.level)]}</b></span>
            </div>
          </div>
          <main className="mn-main">
            <div className="mn-page-heading">
              <div><span className="mn-page-eyebrow">MAYOR&apos;S NETWORK / {screen === "overview" ? "CITY DASHBOARD" : "CITY DIRECTORY"}</span><h1>{screen === "overview" ? `${cityNameCap} at a glance` : SCREENS.find((item) => item.id === screen)?.label ?? "City"}</h1><p>{screen === "overview" ? `Welcome back, ${username}. Here’s how ${subredditName ?? "your city"} is doing.` : "Everything you need to keep your city moving."}</p></div>
              <button className="mn-btn primary mn-heading-city" onClick={() => setScreen("city")}><MapIcon size={15} /> Go to my city <ChevronRight size={15} /></button>
            </div>
            {screens[screen]?.()}
          </main>
        </div>
      )}
      {toast && (
        <div className="mn-toast" role="status" data-hud="notification-area">
          <Check size={15} />
          {toast}
          <button onClick={() => setToast("")} aria-label="Dismiss"><X size={13} /></button>
        </div>
      )}
      {bulldozeTarget && (() => {
        const target = city.buildings.find((b) => b.id === bulldozeTarget)
        const targetDef = target ? BUILDING_BY_ID.get(target.type) : undefined
        if (!target || !targetDef) return null
        return (
          <div className="mn-modal-backdrop" role="dialog" aria-modal="true" aria-label="Confirm bulldoze">
            <div className="mn-modal">
              <span className="mn-modal-kicker">BULLDOZE</span>
              <p data-testid="bulldoze-prompt">{bulldozePromptText(targetDef)}</p>
              <div className="mn-inspector-actions">
                <button
                  className="mn-btn danger"
                  onClick={() => {
                    act("bulldozeBuilding", { buildingId: target.id }, `${targetDef.name} bulldozed.`)
                    setBulldozeTarget(null)
                    setSelectedId(null)
                  }}
                >
                  Confirm
                </button>
                <button className="mn-btn" onClick={() => setBulldozeTarget(null)}>Cancel</button>
              </div>
            </div>
          </div>
        )
      })()}
      {levelUps.length > 0 && (
        <div className="mn-modal-backdrop" role="dialog" aria-modal="true">
          <div className="mn-modal">
            <span className="mn-modal-kicker">LEVEL UP</span>
            <h2>City level {levelUps[0].level}</h2>
            {(() => {
              const names = unlockNamesForLevel(levelUps[0].level)
              return names.length > 0 ? <p>Unlocked: {names.join(", ")}</p> : null
            })()}
            {levelUps.length > 1 && <small>{levelUps.length - 1} more level-up{levelUps.length - 1 === 1 ? "" : "s"} queued.</small>}
            <button className="mn-btn primary" onClick={() => setLevelUps((queue) => queue.slice(1))}>Continue</button>
          </div>
        </div>
      )}
    </div>
  )
}

// ---------------------------------------------------------------------------
// small helpers used above

/** Road type of a Build_Menu road building, or null for pieces without a type (roundabout). */
function roadTypeOfDef(id: string): RoadTypeId | null {
  return ROAD_TYPE_ORDER.find((t) => ROAD_TYPES[t].buildingId === id) ?? null
}

const PROGRESSION_FREE_REROLLS = 1
const SHOP_BUFFER_PREVIEW = 2000

function canAffordCost(city: CityState, cost: Cost): boolean {
  if ((cost.coins ?? 0) > city.simoleons) return false
  for (const r of RESOURCES) if ((cost[r] ?? 0) > city.inventory[r]) return false
  return true
}

function scaledCost(def: BuildingDef, targetLevel: number): Cost {
  const scale = HOUSING_UPGRADES.costScale[targetLevel] ?? 1
  const cost: Cost = {}
  for (const [k, v] of Object.entries(def.cost)) {
    if (typeof v === "number") (cost as Record<string, number>)[k] = Math.ceil(v * scale)
  }
  return cost
}

function canAffordUpgrade(city: CityState, cost: Cost): boolean {
  return canAffordCost(city, cost)
}

function canStartJob(city: CityState, building: Building, cov: Coverage): boolean {
  const def = BUILDING_BY_ID.get(building.type)
  if (!def?.recipe || !isWorking(building)) return false
  if (!isOperational(building, def, cov)) return false
  const running = building.jobs.filter((j) => j.status === "running").length
  if (running >= def.recipe.jobSlots) return false
  for (const r of RESOURCES) if ((def.recipe.inputs[r] ?? 0) > city.inventory[r]) return false
  return true
}

function ledgerNet(city: CityState): number {
  return city.ledger.reduce((sum, e) => (e.resource === "simoleons" ? sum + e.delta : sum), 0)
}
