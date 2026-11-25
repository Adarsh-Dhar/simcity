"use client"

import { useEffect, useMemo, useRef, useState } from "react"
import { BUILDING_BY_ID, FACTORY_RECIPES, ITEM_RECIPES, GRID, PLOTS, ROAD_TYPES, ROAD_TYPE_ORDER, SPECIAL_ITEMS, SPECIAL_ITEM_IDS, HOUSING_CAPACITY, HOUSING_UPGRADES, MARKET, MARKET_REFERENCE_PRICES, RESOURCES, xpNeededForLevel, type BuildingCategory, type BuildingDef, type Cost, type NetKind } from "@/lib/game/config"
import { computeCoverage, diagnose, isOperational, NET_KINDS, type Coverage } from "@/lib/game/coverage"
import { computeTraffic } from "@/lib/game/traffic"
import { COMPLAINT_TYPES } from "@/lib/game/config"
import { nextExpansionCost } from "@/lib/game/plots"
import { claimAchievementTier } from "@/lib/game/achievements"
import { claimEventReward } from "@/lib/game/events"
import { buyGlobalOffer, cancelListing, collectListingProceeds, collectReturnQueue, createListing } from "@/lib/game/trade"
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
  networkPills,
  planStageView,
  specializationGroups,
  speedupButtonState,
  togglePanel,
  unlockNamesForLevel,
  type BuildMenuCategoryId,
  type InfoTimer,
  type PanelId,
} from "./ui-logic"
import InventoryPanel from "./inventory-panel"
import TradeDepotPanel from "./trade-depot-panel"
import GlobalTradeHQPanel from "./global-trade-hq-panel"
import AchievementsPanel from "./achievements-panel"
import EventsPanel from "./events-panel"
import {
  bulldozeBuilding,
  bulldozeRoadPath,
  discardItem,
  expandPlot,
  placeRoadPath,
  planRoadPath,
  spendCityCashSpeedup,
  upgradeRoad,
  cancelCraftJob,
  cancelFactoryJob,
  cancelProductionJob,
  claimObjective,
  collectCraftJob,
  collectFactoryJob,
  deliverMaterial,
  isTierZone,
  requestResidentialUpgrade,
  startCraftJob,
  startFactoryJob,
  collectBuildingOutput,
  collectTaxes,
  createInitialCity,
  storageCapacity,
  footprintTiles,
  isWorking,
  moveBuilding,
  placeBuilding,
  rerollObjectives,
  setBuildingAutoRun,
  settle,
  simulate,
  startProductionJob,
  upgradeBuilding,
  validPlacementTiles,
  validateMove,
  validatePlacement,
} from "@/lib/game/engine"
import type { ActionResult, Building, CityState, Complaint, GameEvent, MarketPrice, Objective, TrafficState } from "@/lib/game/types"
import type { RoadPathPlan, RoadTile } from "@/lib/game/engine"
import type { RoadTypeId } from "@/lib/game/config"
import CityScene3D from "./city-scene-3d"
import { saveCity, type SavedCity } from "@/lib/accounts"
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
  Package,
  Redo2,
  RotateCw,
  Store,
  Timer,
  Car,
  Trash2,
  Trophy,
  Undo2,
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
}

type ScreenId = "overview" | "city" | "build" | "production" | "marketplace" | "region" | "rankings" | "profile"

const SCREENS: { id: ScreenId; label: string; icon: typeof Gauge }[] = [
  { id: "overview", label: "Overview", icon: Gauge },
  { id: "city", label: "My City", icon: MapIcon },
  { id: "build", label: "Build", icon: Hammer },
  { id: "production", label: "Production", icon: Factory },
  { id: "marketplace", label: "Marketplace", icon: Store },
  { id: "region", label: "Region", icon: Globe },
  { id: "rankings", label: "Rankings", icon: Trophy },
  { id: "profile", label: "Profile", icon: User },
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

export default function GameApp({ username, initialCity, onLogout }: { username: string; initialCity?: SavedCity; onLogout?: () => void }) {
  const [city, setCity] = useState<CityState>(() => {
    const saved = initialCity?.city
    const base = saved && Array.isArray(saved.buildings) ? saved : createInitialCity(`city-${username}`)
    // Offline progress: settle everything that happened while away (24h cap).
    return settle(base, Date.now()).state
  })
  const [now, setNow] = useState(() => Date.now())
  const [screen, setScreen] = useState<ScreenId>("overview")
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
  const [showTraffic, setShowTraffic] = useState(false)
  const [traffic, setTraffic] = useState<TrafficState | null>(null)
  const [bulldozeTarget, setBulldozeTarget] = useState<string | null>(null)
  const [upgradingRoad, setUpgradingRoad] = useState(false)
  const [roadDrag, setRoadDrag] = useState<{ start: RoadTile; end: RoadTile } | null>(null)
  const [selectedPlotId, setSelectedPlotId] = useState<string | null>(null)
  const [highlightCategory, setHighlightCategory] = useState<BuildMenuCategoryId | null>(null)
  const [toast, setToast] = useState("")
  const toastTimer = useRef<number | null>(null)
  const lastSave = useRef(0)
  const paintLast = useRef<{ x: number; y: number } | null>(null)
  const paintedTiles = useRef<Set<string>>(new Set())
  // Snapshot captured at the start of a road-paint gesture; pushed to history
  // on the first successful placement so the whole drag is one undo step.
  const paintPending = useRef<CityState | null>(null)
  // Building ids already demolished in the current demolish gesture — a
  // footprint spans many tiles, so tile dedupe alone isn't enough.
  const demolishedIds = useRef<Set<string>>(new Set())
  // Latest city state for action handlers — paint batches update this
  // synchronously so back-to-back pointer events never derive from stale state.
  const cityRef = useRef(city)
  cityRef.current = city
  // Latest road drag (start/end tiles); the pointer-up commit reads this ref.
  const roadDragRef = useRef<{ start: RoadTile; end: RoadTile } | null>(null)
  // Snapshot history for undo/redo. `historyVersion` forces a re-render so the
  // toolbar buttons reflect past/future lengths (refs alone don't).
  const pastRef = useRef<CityState[]>([])
  const futureRef = useRef<CityState[]>([])
  const [, setHistoryVersion] = useState(0)
  const bumpHistory = () => setHistoryVersion((v) => v + 1)

  // Forget paint/demolish progress whenever the tool changes.
  useEffect(() => {
    paintLast.current = null
    paintedTiles.current = new Set()
    paintPending.current = null
    demolishedIds.current = new Set()
    roadDragRef.current = null
    setRoadDrag(null)
  }, [placing, demolishing, upgradingRoad])

  // Time passes only through settle(). A 1s tick keeps timers/countdowns live.
  useEffect(() => {
    const timer = window.setInterval(() => {
      const t = Date.now()
      setNow(t)
      const result = settle(cityRef.current, t)
      cityRef.current = result.state
      setCity(result.state)
      setTraffic(result.traffic)
      notifyEventsRef.current(result.events, result.state)
    }, 1000)
    return () => window.clearInterval(timer)
  }, [])

  // Persist periodically; actions save immediately.
  useEffect(() => {
    const t = Date.now()
    if (t - lastSave.current < 4000) return
    lastSave.current = t
    saveCity(username, { city })
  }, [city, username])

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

  /** Run an action against a freshly-settled state, then persist. */
  const apply = (fn: (base: CityState, t: number, key: string) => ActionResult, okMessage?: string, opts?: { silent?: boolean }): boolean => {
    const t = Date.now()
    const key = typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `${t}-${Math.random()}`
    const { state: base, events: settleEvents, traffic: settledTraffic } = settle(cityRef.current, t)
    const result = fn(base, t, key)
    notifyEvents(settleEvents, base)
    setTraffic(settledTraffic)
    if (!result.ok) {
      if (!opts?.silent) showError(result.error)
      return false
    }
    pastRef.current.push(base)
    if (pastRef.current.length > HISTORY_LIMIT) pastRef.current.shift()
    futureRef.current = []
    bumpHistory()
    cityRef.current = result.state
    setCity(result.state)
    notifyEvents(result.events, result.state)
    if (okMessage) showToast(okMessage)
    lastSave.current = 0
    saveCity(username, { city: result.state })
    return true
  }

  /**
   * Restore a snapshot, then re-settle to now so passive accrual (production,
   * taxes, job progress) for the elapsed window is preserved rather than
   * double-counted or lost.
   */
  const restoreSnapshot = (snapshot: CityState, direction: "undo" | "redo") => {
    const { state } = settle(snapshot, Date.now())
    cityRef.current = state
    setCity(state)
    lastSave.current = 0
    saveCity(username, { city: state })
    bumpHistory()
    showToast(direction === "undo" ? "Undone." : "Redone.")
  }

  const undo = () => {
    const prev = pastRef.current.pop()
    if (!prev) return
    futureRef.current.push(cityRef.current)
    restoreSnapshot(prev, "undo")
  }

  const redo = () => {
    const next = futureRef.current.pop()
    if (!next) return
    pastRef.current.push(cityRef.current)
    restoreSnapshot(next, "redo")
  }

  // Cmd/Ctrl+Z undo, Cmd/Ctrl+Shift+Z or Cmd/Ctrl+Y redo.
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const mod = e.metaKey || e.ctrlKey
      if (!mod || e.key.toLowerCase() !== "z" && e.key.toLowerCase() !== "y") return
      const target = e.target as HTMLElement | null
      if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable)) return
      e.preventDefault()
      if (e.key.toLowerCase() === "y" || e.shiftKey) redo()
      else undo()
    }
    window.addEventListener("keydown", onKeyDown)
    return () => window.removeEventListener("keydown", onKeyDown)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const stats = useMemo(() => simulate(city), [city])
  const fallbackTraffic = useMemo(() => computeTraffic(city.buildings, city.population), [city])
  const cov = useMemo(() => computeCoverage(city.buildings), [city])
  const capacity = useMemo(() => storageCapacity(city), [city])
  const selected = city.buildings.find((b) => b.id === selectedId) ?? null
  const selectedDef = selected ? BUILDING_BY_ID.get(selected.type) : undefined
  const placingDef = placing ? BUILDING_BY_ID.get(placing) : undefined
  const movingBuilding = moving ? city.buildings.find((b) => b.id === moving.id) ?? null : null
  const movingDef = movingBuilding ? BUILDING_BY_ID.get(movingBuilding.type) : undefined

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

  const handleTileClick = (tile: { x: number; y: number }) => {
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
        apply((s, t, k) => upgradeRoad(s, hit.id, t, k), "Road upgraded.")
      }
      return
    }
    if (moving) {
      const ok = apply(
        (s, t, k) => moveBuilding(s, moving.id, tile.x, tile.y, moving.rotation, t, k),
        "Building moved.",
      )
      if (ok) {
        setMoving(null)
        setMoveGhost(null)
      }
      return
    }
    if (placing && placingDef) {
      // Roads are instant and cheap — failures (occupied, unaffordable) stay
      // silent because the ghost already shows validity and drags paint runs.
      const isRoad = placingDef.category === "road"
      // Drag-drawn road types are committed on pointer release as one atomic path.
      if (isRoad && roadTypeOfDef(placingDef.id)) return
      const ok = apply(
        (s, t, k) => placeBuilding(s, { type: placing, x: tile.x, y: tile.y, rotation: placingRotation }, t, k),
        isRoad ? undefined : `${placingDef.name} placed.`,
        { silent: isRoad },
      )
      // Roads stay in paint mode so you can lay a run; everything else exits on success.
      if (!isRoad && ok) setPlacing(null)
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
    if (placing) setGhost(tile)
    if (moving) setMoveGhost(tile)
  }

  /**
   * Drag-painting: lay roads on every snapped tile along the pointer path.
   * All tiles are folded into ONE state update — separate apply() calls would
   * each derive from the same stale city and overwrite each other.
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

    const t = Date.now()
    const { state: base, events: settleEvents } = settle(cityRef.current, t)
    notifyEvents(settleEvents, base)
    // First tile of a paint gesture captures the pre-drag snapshot; it becomes
    // one undo step when the first tile actually places.
    if (!last && !paintPending.current) {
      paintPending.current = base
    }
    let state = base
    const events: GameEvent[] = []
    const even = (n: number) => n - (((n % 2) + 2) % 2)
    for (const p of points) {
      const dedupe = `${even(p.x)}:${even(p.y)}`
      if (paintedTiles.current.has(dedupe)) continue
      paintedTiles.current.add(dedupe)
      const key = typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `${t}-${Math.random()}`
      const result = placeBuilding(state, { type: placing, x: p.x, y: p.y, rotation: placingRotation }, t, key)
      if (result.ok) {
        state = result.state
        events.push(...(result.events ?? []))
      }
    }
    if (state === base) return
    if (paintPending.current) {
      pastRef.current.push(paintPending.current)
      if (pastRef.current.length > HISTORY_LIMIT) pastRef.current.shift()
      futureRef.current = []
      paintPending.current = null
      bumpHistory()
    }
    cityRef.current = state
    setCity(state)
    notifyEvents(events, state)
    lastSave.current = 0
    saveCity(username, { city: state })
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
    paintPending.current = null
    demolishedIds.current = new Set()
    roadDragRef.current = null
    setRoadDrag(null)
    if (!drag) return
    if (demolishing) {
      apply((s, t, k) => bulldozeRoadPath(s, planRoadPath(s, drag.start, drag.end).tiles, t, k), "Road removed.")
      return
    }
    const roadType = placingDef ? roadTypeOfDef(placingDef.id) : null
    if (placing && roadType) {
      apply((s, t, k) => placeRoadPath(s, planRoadPath(s, drag.start, drag.end, roadType).tiles, t, k, roadType), "Road built.")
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
        return <InventoryPanel city={city} onDiscard={(id, qty) => apply((s, t, k) => discardItem(s, id, qty, t, k))} />
      case "trade_depot": {
        const depot = findPanelBuilding(city, "trade_depot")
        if (!depot) return null
        return (
          <TradeDepotPanel
            city={city}
            buildingId={depot.id}
            now={now}
            onCreateListing={(buildingId, itemId, qty, price) => apply((s, t, k) => createListing(s, buildingId, itemId, qty, price, t, k), "Listing created.")}
            onCollect={(id) => apply((s, t, k) => collectListingProceeds(s, id, t, k), "Proceeds collected.")}
            onCancel={(id) => apply((s, t, k) => cancelListing(s, id, t, k), "Listing cancelled.")}
            onCollectReturn={(itemId) => apply((s, t, k) => collectReturnQueue(s, itemId, t, k))}
          />
        )
      }
      case "global_trade_hq":
        return <GlobalTradeHQPanel city={city} now={now} onBuy={(id) => apply((s, t, k) => buyGlobalOffer(s, id, t, k), "Purchased.")} />
      case "achievements":
        return <AchievementsPanel city={city} onClaim={(id, tier) => apply((s, t, k) => claimAchievementTier(s, id, tier, t, k), "Reward claimed.")} />
      case "events":
        return <EventsPanel city={city} onClaim={() => apply((s, t, k) => claimEventReward(s, t, k), "Event reward claimed.")} />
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
          <button className="mn-btn primary" onClick={() => apply((s, t, k) => expandPlot(s, plot.id, t, k), "Plot unlocked.")}>
            Expand
          </button>
          <button className="mn-btn" onClick={() => setSelectedPlotId(null)}>Close</button>
        </div>
      </Card>
    )
  }

  // ---- renderers per screen ----

  const renderOverview = () => (
    <div className="mn-grid cols-3">
      <Card title="Mayor's standing">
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
          <div><Heart size={15} /><span>Happiness</span><b>{stats.happiness}%</b></div>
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
        <button className="mn-btn primary block" onClick={() => apply((s, t, k) => collectTaxes(s, t, k), "Taxes collected.")} disabled={city.pendingTaxes < 1}>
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
            <ObjectiveRow key={o.id} objective={o} onClaim={() => apply((s, t, k) => claimObjective(s, o.id, t, k))} />
          ))}
        </div>
        <div className="mn-objectives-foot">
          <small className="mn-muted">Resets daily (UTC). {PROGRESSION_FREE_REROLLS - city.rerollsUsed} free reroll{PROGRESSION_FREE_REROLLS - city.rerollsUsed === 1 ? "" : "s"} left.</small>
          <button className="mn-btn" onClick={() => apply((s, t, k) => rerollObjectives(s, t, k), "Objectives rerolled.")} disabled={city.rerollsUsed >= PROGRESSION_FREE_REROLLS}>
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
      else if (placingDef.service?.kind && ["fire", "police", "clinic", "school", "sewage", "garbage", "transport"].includes(placingDef.service.kind)) {
        ghostNet = placingDef.service.kind as NetKind
        ghostRange = placingDef.service.radius
      }
    }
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
            <button className="mn-btn small" onClick={() => { setMoving(null); setMoveGhost(null) }}>
              <X size={13} /> Cancel
            </button>
          </div>
        )}
        <div className="mn-map is-3d">
          <CityScene3D
            buildings={city.buildings}
            selectedId={selectedId}
            ghostTiles={sceneGhost}
            ghostOk={sceneGhostOk}
            placeTiles={placeTiles}
            now={now}
            coverage={cov}
            overlay={overlay ?? (selected ? cov.load[selected.id]?.kind ?? null : null)}
            ghostNet={ghostNet}
            ghostRange={ghostRange}
            painting={placingDef?.category === "road" || demolishing}
            unlockedPlots={city.unlockedPlots}
            traffic={traffic ?? fallbackTraffic}
            showTraffic={showTraffic}
            roadPreview={roadPreview}
            onPlotSelect={handlePlotSelect}
            onBubbleTap={handleBubbleTap}
            onTileClick={handleTileClick}
            onTileHover={handleTileHover}
            onTilePaint={handleTilePaint}
            onTilePaintEnd={handleTilePaintEnd}
          />
        </div>
        <div className="mn-overlay-bar">
          <span className="mn-overlay-label">Coverage</span>
          {NET_KINDS.map((kind) => (
            <button
              key={kind}
              className={`mn-btn small ${overlay === kind ? "primary" : ""}`}
              onClick={() => setOverlay((o) => (o === kind ? null : kind))}
              title={`Show ${NET_LABEL[kind]} coverage`}
            >
              {NET_ICON[kind]} {NET_LABEL[kind]}
            </button>
          ))}
        </div>
        <div className="mn-map-foot">
          <span>
            GRID {GRID.width} × {GRID.height} · {fmt(stats.population)} residents · {stats.happiness}% happy
          </span>
          <span className="mn-muted">
            {placingDef?.category === "road" ? "Drag to paint roads · " : demolishing ? "Drag to demolish · " : ""}Left-drag pans · right-drag rotates · scroll zooms
          </span>
          {placing && placeTiles && placeTiles.length === 0 && <span className="mn-bad">No valid spots — it must touch a road connected to City Hall.</span>}
          {(placing || moving) && (sceneGhost ? (sceneGhostOk ? "Click to confirm" : "Can't place here") : "Hover the map")}
        </div>
      </div>
    )
  }

  const renderInspector = () => {
    if (!selected || !selectedDef) {
      return (
        <Card title={city.buildings.length === 0 ? "Found your city" : "City hall"}>
          <p className="mn-muted">
            {city.buildings.length === 0
              ? "Blank canvas! Open the Build menu and place your City Hall first — it anchors the road network. Then lay roads and everything else follows."
              : "Click a building on the map to inspect it. Roads connect your city to City Hall — buildings touching the network work, the rest sit idle."}
          </p>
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
    const upgradeCost = selectedDef.category === "housing" && selected.level < HOUSING_UPGRADES.maxLevel ? scaledCost(selectedDef, selected.level + 1) : null
    const upgradeSeconds = selectedDef.category === "housing" ? selectedDef.buildSeconds * (HOUSING_UPGRADES.timeScale[selected.level + 1] ?? 1) : 0
    const readyJobs = selected.jobs.filter((j) => j.status === "ready").length
    const runningJobs = selected.jobs.filter((j) => j.status === "running").length
    const isAutoRun = selected.autoRun ?? selectedDef.autoRun ?? true
    const stateInfo = buildingStateInfo(selected)
    const timers = activeTimers(selected, now)
    const planView = planStageView(selected)
    const complaints = complaintRows(selected)
    const factoryDef = FACTORY_RECIPES[selected.type]
    const craftDef = ITEM_RECIPES[selected.type]
    const canUpgradeZone = isTierZone(selected) && !selected.abandoned && !selected.plan && selected.status === "active" && selected.residents !== undefined
    // Plan-stage speed-ups settle straight away so the stage advances within the 300 ms budget (Req 19.8).
    const speedUp = (tm: InfoTimer) =>
      apply((s, t, k) => {
        const r = spendCityCashSpeedup(s, selected.id, t, k, tm.timer)
        if (!r.ok || tm.timer.kind !== "plan") return r
        const after = settle(r.state, t)
        return { ...r, state: after.state, events: [...(r.events ?? []), ...after.events] }
      }, "Timer finished.")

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
          {selectedDef.service && `Service ${selectedDef.service.kind}: radius ${fmt(selectedDef.service.radius)}${selectedDef.service.capacity ? `, covers ${fmt(selectedDef.service.capacity)} households` : ""}.`}
          {selectedDef.category === "housing" && `Houses ${fmt(HOUSING_CAPACITY[selectedDef.id] ?? 0)} people at level 1.`}
          {selectedDef.taxBonus ? `Adds +${Math.round(selectedDef.taxBonus * 100)}% to city taxes.` : ""}
          {!selectedDef.produces && !selectedDef.sells && !selectedDef.recipe && !selectedDef.provides && !selectedDef.needs && !selectedDef.service && selectedDef.category !== "housing" && !selectedDef.taxBonus && "A civic building."}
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
                    onClick={() => apply((s, t, k) => deliverMaterial(s, selected.id, row.material as Parameters<typeof deliverMaterial>[2], Math.min(remaining, held), t, k), "Delivered.")}
                  >
                    Deliver
                  </button>
                </div>
              )
            })}
            {planView.started && <small className="mn-muted">All materials delivered — stage in progress.</small>}
          </div>
        )}
        {load && (
          <div className="mn-stat-list">
            <div><Gauge size={15} /><span>{NET_LABEL[load.kind]} load</span><b>{fmt(load.used)}/{fmt(load.capacity)} · range {fmt(load.range)}</b></div>
          </div>
        )}
        <div className="mn-stat-list">
          <div><Check size={15} /><span>Status</span><b>{selected.status === "under_construction" ? "Under construction" : operational ? "Working" : working ? "Idle (no coverage)" : "Idle (no road)"}</b></div>
          {selectedDef.produces && (
            <div><Package size={15} /><span>Buffer</span><b>{fmt(selected.buffer, 1)}/{fmt(selectedDef.produces.bufferSize)}</b></div>
          )}
          {selectedDef.recipe && (
            <div><Factory size={15} /><span>Jobs</span><b>{runningJobs} running · {readyJobs} ready</b></div>
          )}
        </div>
        {timers.length > 0 && (
          <div className="mn-timer-list" data-testid="timers">
            {timers.map((tm) => {
              const speedup = speedupButtonState(city.cityCash, tm.remainingMs)
              return (
                <div key={tm.key} className="mn-timer">
                  <Timer size={15} />
                  <span>{tm.label}</span>
                  <b>{fmtDuration(tm.remainingMs)}</b>
                  <button
                    className="mn-btn small"
                    disabled={speedup.disabled}
                    title={speedup.disabled ? `Needs ${speedup.cost} City Cash (you have ${fmt(city.cityCash)})` : "Finish this timer now"}
                    onClick={() => speedUp(tm)}
                  >
                    <Gem size={14} /> {speedup.label}
                  </button>
                </div>
              )
            })}
          </div>
        )}
        {(factoryDef || craftDef) && selected.status === "active" && (
          <div className="mn-job-panel" data-testid="job-panel">
            <h5>Jobs</h5>
            {selected.jobs.map((job) => (
              <div key={job.id} className={`mn-job ${job.status}`}>
                <small className="mn-job-name">{(job.recipeId ?? "job").replace(/_/g, " ")}</small>
                <small>{job.status === "ready" ? "Ready" : fmtDuration(job.endsAt - now)}</small>
                {job.status === "ready" ? (
                  <button className="mn-btn small primary" onClick={() => apply((s, t, k) => (factoryDef ? collectFactoryJob : collectCraftJob)(s, selected.id, job.id, t, k), "Collected.")}>Collect</button>
                ) : (
                  <button className="mn-btn small" onClick={() => apply((s, t, k) => (factoryDef ? cancelFactoryJob : cancelCraftJob)(s, selected.id, job.id, t, k), "Job cancelled.")}>Cancel</button>
                )}
              </div>
            ))}
            {!selected.jobs.length && <small className="mn-muted">No jobs yet.</small>}
            <div className="mn-inspector-actions">
              {(factoryDef?.recipes ?? craftDef?.recipes ?? []).map((r) => (
                <button
                  key={r.id}
                  className="mn-btn small"
                  disabled={city.level < r.unlockLevel}
                  title={city.level < r.unlockLevel ? `Unlocks at level ${r.unlockLevel}` : `${fmtDuration(r.durationSeconds * 1000)}`}
                  onClick={() => apply((s, t, k) => (factoryDef ? startFactoryJob : startCraftJob)(s, selected.id, r.id, t, k), "Job started.")}
                >
                  Start {r.id.replace(/^craft_/, "").replace(/_/g, " ")}
                </button>
              ))}
            </div>
          </div>
        )}
        <div className="mn-inspector-actions">
          {selected.type === "city_hall" && (
            <button className="mn-btn primary" onClick={() => apply((s, t, k) => collectTaxes(s, t, k), "Taxes collected.")} disabled={city.pendingTaxes < 1}>
              Collect {fmt(city.pendingTaxes, 0)} pending taxes
            </button>
          )}
          {(selectedDef.produces || selectedDef.sells) && (
            <button className="mn-btn primary" onClick={() => apply((s, t, k) => collectBuildingOutput(s, selected.id, t, k))} disabled={Math.floor(selected.buffer) < 1}>
              Collect {selectedDef.sells ? `${fmt(Math.floor(selected.buffer))} coins` : `${fmt(Math.floor(selected.buffer))} ${selectedDef.produces?.resource ?? ""}`}
            </button>
          )}
          {selectedDef.recipe && readyJobs > 0 && (
            <button className="mn-btn primary" onClick={() => apply((s, t, k) => collectBuildingOutput(s, selected.id, t, k))}>
              Collect {readyJobs} job{readyJobs === 1 ? "" : "s"}
            </button>
          )}
          {selectedDef.recipe && (
            <button
              className="mn-btn"
              onClick={() => apply((s, t, k) => setBuildingAutoRun(s, selected.id, !isAutoRun, t, k), isAutoRun ? "Auto-run off — start jobs manually." : "Auto-run on.")}
            >
              {isAutoRun ? "Auto-run: ON" : "Auto-run: OFF"}
            </button>
          )}
          {canUpgradeZone && (
            <button className="mn-btn" onClick={() => apply((s, t, k) => requestResidentialUpgrade(s, selected.id, t, k), "Upgrade plan started.")}>
              <ArrowUp size={14} /> Request upgrade
            </button>
          )}
          {selectedDef.category === "road" && (
            <button className="mn-btn" onClick={() => apply((s, t, k) => upgradeRoad(s, selected.id, t, k), "Road upgraded.")}>
              <ArrowUp size={14} /> Upgrade road
            </button>
          )}
          {upgradeCost && (
            <button className="mn-btn" onClick={() => apply((s, t, k) => upgradeBuilding(s, selected.id, t, k), "Upgrade started.")} disabled={!canAffordUpgrade(city, upgradeCost)}>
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
                    ? apply((s, t, k) => bulldozeRoadPath(s, [{ x: selected.x, y: selected.y }], t, k), "Road removed.")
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
        {openPanel && renderOpenPanel()}
        {renderPlotCard()}
        {renderInspector()}
      </div>
    </div>
  )

  const renderBuild = () => (
    <div className="mn-build-layout">
      <Card title="Build menu" className="mn-build-list">
        <div className="mn-build-tools">
          <button className={`mn-btn small ${upgradingRoad ? "primary" : ""}`} onClick={startUpgradingRoad}>
            <ArrowUp size={13} /> Upgrade road
          </button>
          <button className={`mn-btn small ${demolishing ? "primary" : ""}`} onClick={startDemolishing}>
            <Trash2 size={13} /> Bulldoze
          </button>
        </div>
        {buildMenuGroups().map((group) => {
          if (!group.items.length) return null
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
                ? specializationGroups(city).map((g) => (
                    <div key={g.spec.id} className="mn-spec-group" data-spec={g.spec.id}>
                      <h5>
                        {g.spec.name}{" "}
                        {g.locked ? (
                          <span className="mn-lock"><Lock size={12} /> Locked · needs Population {fmt(g.threshold)} (now {fmt(g.population)})</span>
                        ) : (
                          <span className="mn-chip ok">Unlocked</span>
                        )}
                      </h5>
                      {g.items.map(renderItem)}
                    </div>
                  ))
                : group.items.map(renderItem)}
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
          const autoRun = b.autoRun ?? def.autoRun ?? true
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
                  <button className="mn-btn primary" onClick={() => apply((s, t, k) => collectBuildingOutput(s, b.id, t, k))} disabled={Math.floor(b.buffer) < 1}>
                    Collect {fmt(Math.floor(b.buffer))} coins
                  </button>
                </>
              )}
              {def.produces && (
                <>
                  <Meter label="Buffer" value={b.buffer} max={def.produces.bufferSize} suffix={` · ${fmt(def.produces.perHour, 1)}/h`} />
                  <button className="mn-btn primary" onClick={() => apply((s, t, k) => collectBuildingOutput(s, b.id, t, k))} disabled={Math.floor(b.buffer) < 1}>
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
                          {job.status === "running" && (
                            <button className="mn-btn small" onClick={() => apply((s, t, k) => cancelProductionJob(s, job.id, t, k), "Job cancelled (50% refund).")}>Cancel</button>
                          )}
                        </div>
                      )
                    })}
                    {!b.jobs.length && <small className="mn-muted">No jobs yet.</small>}
                  </div>
                  <div className="mn-prod-actions">
                    {!autoRun && (
                      <button className="mn-btn primary" onClick={() => apply((s, t, k) => startProductionJob(s, b.id, t, k), "Job started.")} disabled={!canStartJob(city, b, cov)}>
                        Start job
                      </button>
                    )}
                    {autoRun && <small className="mn-muted">Runs automatically — outputs go straight to the warehouse.</small>}
                    <button className="mn-btn" onClick={() => apply((s, t, k) => setBuildingAutoRun(s, b.id, !autoRun, t, k))}>
                      {autoRun ? "Switch to manual" : "Switch to auto"}
                    </button>
                    {b.jobs.some((j) => j.status === "ready") && (
                      <button className="mn-btn" onClick={() => apply((s, t, k) => collectBuildingOutput(s, b.id, t, k))}>Collect outputs</button>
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

  const marketPrices = useMemo<MarketPrice[]>(
    () =>
      RESOURCES.map((resource) => {
        const referenceCoins = MARKET_REFERENCE_PRICES[resource]
        return {
          resource,
          referenceCoins,
          lowCoins: Math.floor(referenceCoins * (1 - MARKET.priceBandFraction)),
          highCoins: Math.ceil(referenceCoins * (1 + MARKET.priceBandFraction)),
          municipalBuyCoins: Math.ceil(referenceCoins * (1 + MARKET.municipalExchangeSpread)),
          municipalSellCoins: Math.floor(referenceCoins * (1 - MARKET.municipalExchangeSpread)),
          lastPriceCoins: referenceCoins,
          volume24h: 0,
          updatedAt: now,
        }
      }),
    [now],
  )

  const renderMarketplace = () => (
    <div className="mn-grid cols-2">
      <Card title="Municipal exchange">
        <div className="mn-table-wrap">
          <table className="mn-table">
            <thead><tr><th>Resource</th><th>Reference</th><th>Band</th><th>Municipal buy</th><th>Municipal sell</th><th>In warehouse</th></tr></thead>
            <tbody>
              {marketPrices.map((price) => (
                <tr key={price.resource}>
                  <td>{price.resource}</td>
                  <td>{fmt(price.referenceCoins)}c</td>
                  <td>{fmt(price.lowCoins)}–{fmt(price.highCoins)}c</td>
                  <td>{fmt(price.municipalBuyCoins)}c</td>
                  <td>{fmt(price.municipalSellCoins)}c</td>
                  <td>{fmt(city.inventory[price.resource])}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mn-muted">Player listings and contracts are stored server-side in Release 2; this table is the agreed schema.</p>
      </Card>
      <Card title="Open market">
        <div className="mn-table-wrap">
          <table className="mn-table">
            <thead><tr><th>Side</th><th>City</th><th>Resource</th><th>Qty</th><th>Price</th><th>Expires</th></tr></thead>
            <tbody><tr><td colSpan={6} className="mn-empty">No listings yet. The marketplace opens when the network has other cities.</td></tr></tbody>
          </table>
        </div>
      </Card>
    </div>
  )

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
    marketplace: renderMarketplace,
    region: () => placeholder("Region", "Cooperative regional projects need at least 100 cities — yours will count toward the map once the network grows."),
    rankings: () => placeholder("Rankings", "City leaderboards arrive with the regional release."),
    profile: renderProfile,
  }

  const historyControls = (
    <div className="mn-history">
      <button className="mn-btn small" onClick={undo} disabled={pastRef.current.length === 0} title="Undo (⌘Z)">
        <Undo2 size={14} /> Undo
      </button>
      <button className="mn-btn small" onClick={redo} disabled={futureRef.current.length === 0} title="Redo (⌘⇧Z)">
        <Redo2 size={14} /> Redo
      </button>
    </div>
  )

  const header = (
    <header className="mn-city-header">
      <div className="mn-brand">
        <span className="mn-logo"><Home size={20} /></span>
        <div>
          <b>Mayor's Network</b>
          <small>{username}</small>
        </div>
      </div>
      <nav className="mn-header-nav">
        {SCREENS.map(({ id, label, icon: Icon }) => (
          <button key={id} className={`mn-nav-btn ${screen === id ? "active" : ""}`} onClick={() => { setScreen(id); if (id !== "city") { setPlacing(null); setDemolishing(false) } }}>
            <Icon size={15} />
            {label}
          </button>
        ))}
      </nav>
      {historyControls}
      <div className="mn-topstats">
        <span className="mn-stat-chip coins" title="Simoleons"><Coins size={13} /> {fmt(Math.floor(city.simoleons))}</span>
        <span className="mn-stat-chip" title="City Cash"><Gem size={13} /> {fmt(city.cityCash)}</span>
        <span className="mn-stat-chip" title="City level"><b>L{city.level}</b></span>
        <span className="mn-stat-chip" title="XP toward next level">XP {fmt(xpIntoLevel)} / {fmt(xpForNext)}</span>
        <span className="mn-stat-chip" title="Population"><Users size={13} /> {fmt(stats.population)}</span>
        <span className="mn-stat-chip" title="Happiness"><Heart size={13} /> {stats.happiness}%</span>
        <span className="mn-stat-chip taxes" title="Pending taxes"><Wallet size={13} /> {fmt(city.pendingTaxes, 0)}</span>
        <button className={`mn-btn small ${showTraffic ? "primary" : ""}`} aria-pressed={showTraffic} onClick={() => setShowTraffic((v) => !v)} title="Toggle traffic overlay">
          <Car size={14} /> Traffic
        </button>
      </div>
      <div className="mn-panel-toggles">
        {PANEL_IDS.map((id) => (
          <button key={id} className={`mn-btn small ${openPanel === id ? "primary" : ""}`} aria-pressed={openPanel === id} onClick={() => handlePanelToggle(id)}>
            {PANEL_LABEL[id]}
          </button>
        ))}
      </div>
    </header>
  )

  return (
    <div className="mn-shell">
      {/* The city view stays mounted (hidden) so the WebGL canvas isn't torn down and recreated on every screen switch. */}
      <div className="mn-city-page" style={{ display: screen === "city" ? "flex" : "none" }}>
        {header}
        <div className="mn-city-body">{renderCity()}</div>
      </div>
      {screen !== "city" && (
        <div className="mn-page">
          <div className="mn-page-bar">
            <button className="mn-btn small" onClick={() => setScreen("city")}>
              <MapIcon size={14} /> My City
            </button>
            {historyControls}
          </div>
          <main className="mn-main">{screens[screen]?.()}</main>
        </div>
      )}
      {toast && (
        <div className="mn-toast" role="status">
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
                    apply((s, t, k) => bulldozeBuilding(s, target.id, t, k), `${targetDef.name} bulldozed.`)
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
const HISTORY_LIMIT = 50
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
