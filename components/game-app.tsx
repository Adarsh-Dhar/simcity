"use client"

import { useEffect, useMemo, useRef, useState } from "react"
import { BUILDING_BY_ID, BUILDINGS, GRID, HOUSING_CAPACITY, HOUSING_UPGRADES, MARKET, MARKET_REFERENCE_PRICES, RESOURCES, xpNeededForLevel, type BuildingCategory, type BuildingDef, type Cost, type NetKind } from "@/lib/game/config"
import { computeCoverage, diagnose, isOperational, NET_KINDS, type Coverage } from "@/lib/game/coverage"
import {
  cancelProductionJob,
  claimObjective,
  collectBuildingOutput,
  collectTaxes,
  createInitialCity,
  demolishBuilding,
  effectiveWarehouseCapacity,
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
  validateMove,
  validatePlacement,
} from "@/lib/game/engine"
import type { ActionResult, Building, CityState, GameEvent, MarketPrice, Objective } from "@/lib/game/types"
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
  Heart,
  Home,
  Lock,
  Map as MapIcon,
  Move,
  Package,
  RotateCw,
  Store,
  Timer,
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
  if (cost.coins) parts.push(`${fmt(cost.coins)} coins`)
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

const CATEGORY_ORDER: BuildingCategory[] = ["road", "housing", "commercial", "resource", "industry", "utility", "service", "park", "storage"]

const BUILDABLE = BUILDINGS.filter((b) => !b.fixed)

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
}

const NET_ICON: Record<NetKind, string> = {
  power: "⚡",
  water: "💧",
  fire: "🔥",
  police: "👮",
  clinic: "✚",
  school: "🏫",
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
  const [overlay, setOverlay] = useState<NetKind | null>(null)
  const [levelUps, setLevelUps] = useState<{ level: number; unlocked: string[] }[]>([])
  const [toast, setToast] = useState("")
  const toastTimer = useRef<number | null>(null)
  const lastSave = useRef(0)

  // Time passes only through settle(). A 1s tick keeps timers/countdowns live.
  useEffect(() => {
    const timer = window.setInterval(() => {
      const t = Date.now()
      setNow(t)
      setCity((prev) => settle(prev, t).state)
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

  /** Run an action against a freshly-settled state, then persist. */
  const apply = (fn: (base: CityState, t: number, key: string) => ActionResult, okMessage?: string): boolean => {
    const t = Date.now()
    const key = typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `${t}-${Math.random()}`
    const { state: base, events: settleEvents } = settle(city, t)
    const result = fn(base, t, key)
    notifyEvents(settleEvents, base)
    if (!result.ok) {
      showToast(result.error.message)
      return false
    }
    setCity(result.state)
    notifyEvents(result.events, result.state)
    if (okMessage) showToast(okMessage)
    lastSave.current = 0
    saveCity(username, { city: result.state })
    return true
  }

  const stats = useMemo(() => simulate(city), [city])
  const cov = useMemo(() => computeCoverage(city.buildings), [city])
  const capacity = useMemo(() => effectiveWarehouseCapacity(city), [city])
  const selected = city.buildings.find((b) => b.id === selectedId) ?? null
  const selectedDef = selected ? BUILDING_BY_ID.get(selected.type) : undefined
  const placingDef = placing ? BUILDING_BY_ID.get(placing) : undefined
  const movingBuilding = moving ? city.buildings.find((b) => b.id === moving.id) ?? null : null
  const movingDef = movingBuilding ? BUILDING_BY_ID.get(movingBuilding.type) : undefined

  const xpIntoLevel = city.xp
  const xpForNext = xpNeededForLevel(city.level)
  const xpProgress = xpForNext > 0 ? Math.min(100, (xpIntoLevel / xpForNext) * 100) : 100

  // ---- map interactions ----

  const buildingAt = (x: number, y: number): Building | undefined =>
    city.buildings.find((b) => {
      const def = BUILDING_BY_ID.get(b.type)
      if (!def) return false
      return footprintTiles(def, b.x, b.y, b.rotation).some((t) => t.x === x && t.y === y)
    })

  const handleTileClick = (tile: { x: number; y: number }) => {
    const hit = buildingAt(tile.x, tile.y)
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
      const ok = apply(
        (s, t, k) => placeBuilding(s, { type: placing, x: tile.x, y: tile.y, rotation: placingRotation }, t, k),
        `${placingDef.name} placed.`,
      )
      // Roads stay in paint mode so you can lay a run; everything else exits.
      if (placingDef.category !== "road" && ok) setPlacing(null)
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

  const ghostTiles = useMemo(() => {
    if (!placing || !placingDef || !ghost) return null
    // Roads snap to even coordinates, same as placement.
    const gx = placingDef.category === "road" ? ghost.x - (((ghost.x % 2) + 2) % 2) : ghost.x
    const gy = placingDef.category === "road" ? ghost.y - (((ghost.y % 2) + 2) % 2) : ghost.y
    const tiles = footprintTiles(placingDef, gx, gy, placingRotation)
    const ok = !validatePlacement(city, { type: placing, x: ghost.x, y: ghost.y, rotation: placingRotation })
    return { tiles, ok }
  }, [placing, placingDef, ghost, placingRotation, city])

  const moveGhostTiles = useMemo(() => {
    if (!moving || !movingBuilding || !movingDef || !moveGhost) return null
    const tiles = footprintTiles(movingDef, moveGhost.x, moveGhost.y, moving.rotation)
    const ok = !validateMove(city, { buildingId: moving.id, x: moveGhost.x, y: moveGhost.y, rotation: moving.rotation })
    return { tiles, ok }
  }, [moving, movingBuilding, movingDef, moveGhost, city])

  const startPlacing = (type: string) => {
    setPlacing(type)
    setPlacingRotation(0)
    setMoving(null)
    setMoveGhost(null)
    setSelectedId(null)
    setScreen("city")
    const def = BUILDING_BY_ID.get(type)
    showToast(`Placing ${def?.name ?? "building"} — click a tile on the map.`)
  }

  const startMoving = (buildingId: string) => {
    const building = city.buildings.find((b) => b.id === buildingId)
    if (!building) return
    setMoving({ id: building.id, rotation: building.rotation })
    setMoveGhost(null)
    setPlacing(null)
    setGhost(null)
    setSelectedId(building.id)
    setScreen("city")
    showToast(`Moving ${BUILDING_BY_ID.get(building.type)?.name ?? "building"} — click a new top-left tile.`)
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
          <div><Coins size={15} /><span>Coins</span><b>{fmt(Math.floor(city.coins))}</b></div>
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
      else if (placingDef.service?.kind && ["fire", "police", "clinic", "school"].includes(placingDef.service.kind)) {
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
            now={now}
            coverage={cov}
            overlay={overlay}
            ghostNet={ghostNet}
            ghostRange={ghostRange}
            onTileClick={handleTileClick}
            onTileHover={handleTileHover}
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
        {diag && <span className={`mn-chip ${diag === "Under construction" ? "" : "bad"}`}>{diag}</span>}
        {load && (
          <div className="mn-stat-list">
            <div><Gauge size={15} /><span>{NET_LABEL[load.kind]} load</span><b>{fmt(load.used)}/{fmt(load.capacity)} · range {fmt(load.range)}</b></div>
          </div>
        )}
        <div className="mn-stat-list">
          <div><Check size={15} /><span>Status</span><b>{selected.status === "under_construction" ? "Under construction" : operational ? "Working" : working ? "Idle (no coverage)" : "Idle (no road)"}</b></div>
          {selected.endsAt !== null && (
            <div><Timer size={15} /><span>Finishes in</span><b>{fmtDuration(selected.endsAt - now)}</b></div>
          )}
          {selectedDef.produces && (
            <div><Package size={15} /><span>Buffer</span><b>{fmt(selected.buffer, 1)}/{fmt(selectedDef.produces.bufferSize)}</b></div>
          )}
          {selectedDef.recipe && (
            <div><Factory size={15} /><span>Jobs</span><b>{runningJobs} running · {readyJobs} ready</b></div>
          )}
        </div>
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
              <button className="mn-btn danger" onClick={() => apply((s, _t, k) => demolishBuilding(s, selected.id, Date.now(), k), `${selectedDef.name} demolished.`)}>
                <Trash2 size={14} /> Demolish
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
      <div className="mn-side">{renderInspector()}</div>
    </div>
  )

  const renderBuild = () => (
    <div className="mn-build-layout">
      <Card title="Catalog" className="mn-build-list">
        {CATEGORY_ORDER.map((cat) => {
          const items = BUILDABLE.filter((b) => b.category === cat)
          if (!items.length) return null
          return (
            <div key={cat} className="mn-build-group">
              <h4>{CATEGORY_LABEL[cat]}</h4>
              {items.map((def) => {
                const locked = city.level < def.unlockLevel
                const affordable = canAffordCost(city, def.cost)
                return (
                  <button key={def.id} className={`mn-build-item ${locked ? "is-locked" : ""}`} onClick={() => !locked && startPlacing(def.id)} disabled={locked}>
                    <span className="mn-glyph-lg">{GLYPH[def.id] ?? "⌂"}</span>
                    <span className="mn-build-info">
                      <b>{def.name}</b>
                      <small>
                        {def.width}×{def.height}
                        {def.buildSeconds > 0 ? ` · ${fmtDuration(def.buildSeconds * 1000)}` : " · instant"}
                      </small>
                      <small className="mn-cost">{costLabel(def.cost)}</small>
                    </span>
                    {locked ? (
                      <span className="mn-lock"><Lock size={13} /> L{def.unlockLevel}</span>
                    ) : !affordable ? (
                      <span className="mn-lock">Can't afford</span>
                    ) : (
                      <ChevronRight size={15} />
                    )}
                  </button>
                )
              })}
            </div>
          )
        })}
      </Card>
      <Card title="How building works">
        <ul className="mn-tips">
          <li>Everything sits on a {GRID.width}×{GRID.height} grid. Houses take 2×2 cells; roads are 2 cells wide and snap together.</li>
          <li>Construction takes time — watch it rise on the map. Roads are instant.</li>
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

  return (
    <div className="mn-shell">
      <header className="mn-topbar">
        <div className="mn-brand">
          <span className="mn-logo"><Home size={20} /></span>
          <div>
            <b>Mayor's Network</b>
            <small>{username}</small>
          </div>
        </div>
        <nav className="mn-nav">
          {SCREENS.map(({ id, label, icon: Icon }) => (
            <button key={id} className={`mn-nav-btn ${screen === id ? "active" : ""}`} onClick={() => { setScreen(id); if (id !== "city") setPlacing(null) }}>
              <Icon size={15} />
              {label}
            </button>
          ))}
        </nav>
        <div className="mn-topstats">
          <span className="mn-stat-chip" title="City level"><b>L{city.level}</b></span>
          <span className="mn-stat-chip" title="Population"><Users size={13} /> {fmt(stats.population)}</span>
          <span className="mn-stat-chip" title="Happiness"><Heart size={13} /> {stats.happiness}%</span>
          <span className="mn-stat-chip coins" title="Coins"><Coins size={13} /> {fmt(Math.floor(city.coins))}</span>
          <span className="mn-stat-chip taxes" title="Pending taxes"><Wallet size={13} /> {fmt(city.pendingTaxes, 0)}</span>
        </div>
      </header>
      {/* The city view stays mounted (hidden) so the WebGL canvas isn't torn down and recreated on every screen switch. */}
      <main className="mn-main">
        <div style={{ display: screen === "city" ? "contents" : "none" }}>{renderCity()}</div>
        {screen !== "city" && screens[screen]?.()}
      </main>
      {toast && (
        <div className="mn-toast" role="status">
          <Check size={15} />
          {toast}
          <button onClick={() => setToast("")} aria-label="Dismiss"><X size={13} /></button>
        </div>
      )}
      {levelUps.length > 0 && (
        <div className="mn-modal-backdrop" role="dialog" aria-modal="true">
          <div className="mn-modal">
            <span className="mn-modal-kicker">LEVEL UP</span>
            <h2>City level {levelUps[0].level}</h2>
            {levelUps[0].unlocked.length > 0 && (
              <p>
                Unlocked:{" "}
                {levelUps[0].unlocked.map((id) => BUILDING_BY_ID.get(id)?.name).filter(Boolean).join(", ")}
              </p>
            )}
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

const PROGRESSION_FREE_REROLLS = 1
const SHOP_BUFFER_PREVIEW = 2000

function canAffordCost(city: CityState, cost: Cost): boolean {
  if ((cost.coins ?? 0) > city.coins) return false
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
  return city.ledger.reduce((sum, e) => (e.resource === "coins" ? sum + e.delta : sum), 0)
}
