"use client"

import { useEffect, useMemo, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent } from "react"
import CityScene, { BuildingPreview, useWebGLSupport } from "@/components/city-scene"
import { categoryOrder, canPlaceAt, catalogByKind, cityCatalog, cityLevelForPopulation, citySections, createCityObject, expansionZoneAt, expansionZones, initialCityObjects, isRoadKind, isTileLocked, MAP_HEIGHT, MAP_WIDTH, populationForLevel, requiresRoadAccess, sectionAt, simulateCity, zoneCenter, type BuildingKind, type CityObject, type Overlay, type Tool } from "@/lib/city-model"
import { saveCity, type SavedCity } from "@/lib/accounts"
import { Bell, Building2, Check, ChevronDown, ChevronLeft, ChevronRight, CloudRain, Coins, Eye, Gauge, Hammer, Home, Info, Lock, MapPin, Minus, Moon, Move, Pause, Play, Plus, RotateCw, Search, Settings2, Shield, Shovel, Sparkles, Sun, Trees, Users, Wallet, X, Zap } from "lucide-react"

const colors = ["#f2b183", "#9fd8b4", "#8fb7df", "#e6c878", "#9b8bd1", "#6fb7bd", "#d98868", "#6f8f5f", "#c9707a", "#d7b56d"]

function BuildingSprite({ kind, level = 1, selected = false }: { kind: BuildingKind; level?: number; selected?: boolean }) {
  if (isRoadKind(kind)) return <div className="road-sprite"><span className="road-dash" /><span className="road-dash second" /></div>
  if (kind === "tree") return <div className="tree-sprite"><span className="tree-shadow" /><span className="tree-trunk" /><span className="tree-crown crown-back" /><span className="tree-crown crown-front" /><span className="tree-crown crown-top" /></div>
  const design = catalogByKind.get(kind)
  const color = design?.color ?? "blue"
  return <div className={`generic-building sprite-${color} ${selected ? "is-selected" : ""}`}><span className="generic-roof"/><span className="generic-body"><i/><i/><i/></span><b>{design?.icon ?? "⌂"}</b><em>{level}</em></div>
}

function MapTile({ x, y, object, tool, selected, overlay, sectionColor, locked, zoneLabel, onClick, onDragStart, onDragEnter, onDragEnd }: { x: number; y: number; object?: CityObject; tool: Tool; selected: boolean; overlay: string; sectionColor?: string; locked?: boolean; zoneLabel?: string; onClick: () => void; onDragStart: () => void; onDragEnter: () => void; onDragEnd: () => void }) {
  const road = object ? isRoadKind(object.kind) : false
  return <button className={`map-tile ${object ? `tile-${object.kind}` : ""} ${road ? "tile-road" : ""} ${selected ? "tile-selected" : ""} ${locked ? "tile-locked" : ""} ${overlay ? `overlay-${overlay}` : ""} ${tool === "zone" || tool === "build" || tool === "road" || tool === "utilities" || tool === "services" || tool === "terrain" ? "tile-buildable" : ""}`} style={{ gridColumn: x + 1, gridRow: y + 1, touchAction: "none", backgroundColor: locked ? "#9aa88d" : sectionColor }} onPointerDown={onDragStart} onPointerEnter={onDragEnter} onPointerUp={onDragEnd} onClick={onClick} aria-label={object ? `${object.name}, tile ${x + 1} ${y + 1}` : locked ? `Locked tile ${x + 1} ${y + 1}` : `Empty tile ${x + 1} ${y + 1}`}>
    {object && <BuildingSprite kind={object.kind} level={object.level} selected={selected} />}
    {locked && !object && <span className="tile-lock"><Lock size={13} /></span>}
    {zoneLabel && <span className="zone-lock-label">{zoneLabel}</span>}
  </button>
}

function ToolButton({ label, icon: Icon, active, onClick }: { label: string; icon: typeof Home; active: boolean; onClick: () => void }) {
  return <button className={`tool-button ${active ? "tool-active" : ""}`} onClick={onClick} title={label} aria-label={label}><Icon size={18} /><span>{label}</span></button>
}

function useFloatingPanel() {
  const ref = useRef<HTMLElement | null>(null)
  const [box, setBox] = useState<{ x: number; y: number; w: number; h: number } | null>(null)
  const dragRef = useRef<{ px: number; py: number; ox: number; oy: number; w: number; h: number; pw: number; ph: number } | null>(null)
  const onPointerDown = (event: ReactPointerEvent<HTMLElement>) => {
    if ((event.target as HTMLElement).closest("button")) return
    const element = ref.current
    const parent = element?.offsetParent as HTMLElement | null
    if (!element || !parent) return
    const parentRect = parent.getBoundingClientRect()
    const rect = element.getBoundingClientRect()
    const w = rect.width
    const h = rect.height
    const ox = rect.left - parentRect.left
    const oy = rect.top - parentRect.top
    setBox({ x: ox, y: oy, w, h })
    dragRef.current = { px: event.clientX, py: event.clientY, ox, oy, w, h, pw: parentRect.width, ph: parentRect.height }
    const move = (ev: PointerEvent) => {
      const drag = dragRef.current
      if (!drag) return
      const x = Math.min(Math.max(0, drag.ox + ev.clientX - drag.px), Math.max(0, drag.pw - drag.w))
      const y = Math.min(Math.max(0, drag.oy + ev.clientY - drag.py), Math.max(0, drag.ph - drag.h))
      setBox({ x, y, w: drag.w, h: drag.h })
    }
    const up = () => {
      dragRef.current = null
      window.removeEventListener("pointermove", move)
      window.removeEventListener("pointerup", up)
    }
    window.addEventListener("pointermove", move)
    window.addEventListener("pointerup", up)
  }
  const style: CSSProperties | undefined = box ? { left: box.x, top: box.y, width: box.w, height: box.h, right: "auto", bottom: "auto" } : undefined
  return { ref, style, onPointerDown }
}

function Meter({ label, value, max = 100 }: { label: string; value: number; max?: number }) {
  const pct = Math.max(0, Math.min(100, (value / Math.max(1, max)) * 100))
  return <div className="sim-meter"><span>{label}</span><div><i style={{ width: `${pct}%` }} /></div><b>{Math.round(value)}</b></div>
}

export default function MayorsDashboard({ username = "demo_account", initialCity, onLogout }: { username?: string; initialCity?: SavedCity; onLogout?: () => void }) {
  const [objects, setObjects] = useState<CityObject[]>(() => initialCity?.objects ?? initialCityObjects())
  const [tool, setTool] = useState<Tool>("select")
  const [selected, setSelected] = useState<number | null>(null)
  const [chosen, setChosen] = useState<BuildingKind>("residential-low")
  const roadKind = isRoadKind(chosen) ? chosen : "avenue"
  const [category, setCategory] = useState<string>("All")
  const [query, setQuery] = useState("")
  const [coins, setCoins] = useState(() => initialCity?.coins ?? 24800)
  const [drawer, setDrawer] = useState(true)
  const [toast, setToast] = useState("")
  const [night, setNight] = useState(false)
  const [zoom, setZoom] = useState(1)
  const [rotate, setRotate] = useState(0)
  const [speed, setSpeed] = useState<0 | 1 | 2 | 3>(1)
  const [taxRate, setTaxRate] = useState(() => initialCity?.taxRate ?? 8)
  const [budgetOpen, setBudgetOpen] = useState(false)
  const [overlay, setOverlay] = useState<Overlay>("")
  const [disaster, setDisaster] = useState<string | null>(null)
  const selectedObject = objects.find((item) => item.id === selected)
  const selectedDesign = selectedObject ? catalogByKind.get(selectedObject.kind) : undefined
  const webgl = useWebGLSupport()
  const drawerPanel = useFloatingPanel()
  const budgetPanel = useFloatingPanel()
  const inspectorPanel = useFloatingPanel()
  const snapshot = useMemo(() => simulateCity(objects, taxRate), [objects, taxRate])
  const cityLevel = cityLevelForPopulation(snapshot.population)
  const nextZone = expansionZones.find((zone) => zone.unlockLevel > cityLevel)
  const districtCount = citySections.length + expansionZones.filter((zone) => cityLevel >= zone.unlockLevel).length
  const dragRef = useRef<{ type: "building"; id: number; fromX: number; fromY: number; moved: boolean } | { type: "paint"; buildingKind: BuildingKind; painted: Set<string> } | null>(null)
  const draggedRef = useRef(false)
  const toastTimer = useRef<number | null>(null)

  useEffect(() => {
    if (speed === 0) return
    const interval = window.setInterval(() => {
      setObjects((current) => current.map((object) => {
        if (object.kind === "tree" || object.kind === "terrain" || isRoadKind(object.kind) || object.kind === "traffic-light") return object
        const design = catalogByKind.get(object.kind)
        const operating = object.operating && snapshot.powerSupply >= snapshot.powerDemand * 0.75 && snapshot.waterSupply >= snapshot.waterDemand * 0.75
        const level = operating ? Math.min(5, object.level + (Math.random() > 0.82 ? 1 : 0)) : Math.max(1, object.level - (Math.random() > 0.7 ? 1 : 0))
        return { ...object, level, operating, happiness: snapshot.happiness, population: design?.population ?? object.population, jobs: design?.jobs ?? object.jobs }
      }))
    }, speed === 3 ? 2200 : speed === 2 ? 3600 : 5200)
    return () => window.clearInterval(interval)
  }, [speed, snapshot.powerSupply, snapshot.powerDemand, snapshot.waterSupply, snapshot.waterDemand])

  useEffect(() => {
    if (!disaster) return
    const timer = window.setTimeout(() => {
      setObjects((current) => current.map((object) => ({ ...object, operating: true })))
      setDisaster(null)
    }, 7000)
    return () => window.clearTimeout(timer)
  }, [disaster])

  const showToast = (message: string) => {
    setToast(message)
    if (toastTimer.current) window.clearTimeout(toastTimer.current)
    toastTimer.current = window.setTimeout(() => setToast(""), 2400)
  }

  // Persist the city to the signed-in account whenever it changes.
  useEffect(() => {
    saveCity(username, { objects, coins, taxRate })
  }, [username, objects, coins, taxRate])

  // Celebrate level-ups and newly unlocked districts.
  const prevLevelRef = useRef(cityLevel)
  useEffect(() => {
    if (cityLevel > prevLevelRef.current) {
      const names = expansionZones.filter((zone) => zone.unlockLevel <= cityLevel && zone.unlockLevel > prevLevelRef.current).map((zone) => zone.name)
      showToast(`City level ${cityLevel} reached!${names.length ? ` ${names.join(", ")} unlocked.` : " New districts unlocked."}`)
    }
    prevLevelRef.current = cityLevel
  }, [cityLevel])

  const lockMessage = (x: number, y: number) => {
    const zone = expansionZoneAt(x, y)
    return zone ? `${zone.name} unlocks at city level ${zone.unlockLevel} — reach ${populationForLevel(zone.unlockLevel).toLocaleString()} residents first.` : "That area is still locked."
  }

  const filteredCatalog = cityCatalog.filter((entry) => {
    const zoneKinds: BuildingKind[] = ["residential-low", "residential-medium", "residential-high", "commercial-low", "commercial-medium", "commercial-high", "industrial-clean", "industrial-dirty", "industrial-tech", "farm"]
    const inCategory = category === "All" || entry.category === category || (tool === "zone" && category === "Zones" && zoneKinds.includes(entry.kind))
    const inQuery = entry.name.toLowerCase().includes(query.toLowerCase()) || entry.description.toLowerCase().includes(query.toLowerCase())
    return inCategory && inQuery
  })

  const beginTileDrag = (x: number, y: number) => {
    if (isTileLocked(x, y, cityLevel)) return
    const item = objects.find((entry) => entry.x === x && entry.y === y)
    if ((tool === "zone" || tool === "build" || tool === "utilities" || tool === "services" || tool === "terrain") && !item) {
      dragRef.current = { type: "paint", buildingKind: chosen, painted: new Set() }
      return
    }
    if (tool === "road" && !item) {
      dragRef.current = { type: "paint", buildingKind: roadKind, painted: new Set() }
      return
    }
    if (item && !(isRoadKind(item.kind) || ["rail-station", "airport", "bus-depot", "traffic-light", "tree", "terrain"].includes(item.kind))) {
      dragRef.current = { type: "building", id: item.id, fromX: x, fromY: y, moved: false }
      draggedRef.current = false
    }
  }

  const paintTile = (x: number, y: number) => {
    const drag = dragRef.current
    if (!drag || drag.type !== "paint") return
    const key = `${x}:${y}`
    if (drag.painted.has(key) || isTileLocked(x, y, cityLevel) || !canPlaceAt(objects, drag.buildingKind, x, y, cityLevel)) return
    const design = catalogByKind.get(drag.buildingKind)
    if (!design) return
    if (coins < design.cost) {
      showToast(`You need ${design.cost.toLocaleString()} coins for ${design.name}.`)
      return
    }
    drag.painted.add(key)
    setCoins((value) => value - design.cost)
    setObjects((current) => [...current, createCityObject(drag.buildingKind, x, y)])
  }

  const enterTileDrag = (x: number, y: number) => {
    const drag = dragRef.current
    if (!drag) return
    if (drag.type === "paint") {
      draggedRef.current = true
      paintTile(x, y)
      return
    }
    if ((x === drag.fromX && y === drag.fromY) || drag.moved) return
    draggedRef.current = true
    drag.moved = true
  }

  const endTileDrag = (x: number, y: number) => {
    const drag = dragRef.current
    if (!drag) return
    if (drag.type === "building" && draggedRef.current) {
      const target = objects.find((item) => item.x === x && item.y === y)
      const building = objects.find((item) => item.id === drag.id)
      if (!target && building) {
        if (isTileLocked(x, y, cityLevel)) { showToast(lockMessage(x, y)); dragRef.current = null; window.setTimeout(() => { draggedRef.current = false }, 0); return }
        if (!canPlaceAt(objects, building.kind, x, y, cityLevel)) { showToast(requiresRoadAccess(building.kind) ? `${building.name} needs an adjacent road.` : "That tile is occupied."); dragRef.current = null; window.setTimeout(() => { draggedRef.current = false }, 0); return }
        setObjects((current) => current.map((item) => item.id === drag.id ? { ...item, x, y } : item))
        setSelected(null)
        showToast(`${building.name} moved.`)
      } else if (target && target.id !== drag.id) showToast("Drop the building on an empty plot.")
    }
    dragRef.current = null
    window.setTimeout(() => { draggedRef.current = false }, 0)
  }

  const tileClick = (x: number, y: number) => {
    if (draggedRef.current) { draggedRef.current = false; return }
    const item = objects.find((entry) => entry.x === x && entry.y === y)
    if (!item && isTileLocked(x, y, cityLevel)) { showToast(lockMessage(x, y)); return }
    if (tool === "select" || tool === "query") {
      setSelected(item?.id ?? null)
      if (tool === "query" && item) showToast(`Query: ${item.name} is ${item.operating ? "operating" : "offline"}.`)
      return
    }
    if (tool === "demolish") {
      if (item) {
        setObjects((current) => current.filter((entry) => entry.id !== item.id))
        setSelected(null)
        showToast(`${item.name} removed from your city.`)
      }
      return
    }
    if (tool === "move") {
      if (selectedObject && !item) {
        if (!canPlaceAt(objects, selectedObject.kind, x, y, cityLevel)) { showToast(requiresRoadAccess(selectedObject.kind) ? `${selectedObject.name} needs an adjacent road.` : "That tile is occupied."); return }
        setObjects((current) => current.map((entry) => entry.id === selectedObject.id ? { ...entry, x, y } : entry))
        setTool("select")
        setSelected(null)
        showToast(`${selectedObject.name} moved to a new plot.`)
      } else if (item) {
        setSelected(item.id)
        showToast("Now choose an open plot for this building.")
      }
      return
    }
    if (tool === "zone" || tool === "build" || tool === "utilities" || tool === "services" || tool === "terrain") {
      if (item) { showToast("That tile is occupied. Choose an open plot."); return }
      const design = catalogByKind.get(chosen)
      if (!design) return
      if (!canPlaceAt(objects, chosen, x, y, cityLevel)) { showToast(requiresRoadAccess(chosen) ? `${design.name} needs an adjacent road.` : "That tile is occupied."); return }
      if (coins < design.cost) { showToast(`You need ${design.cost.toLocaleString()} coins.`); return }
      setCoins((value) => value - design.cost)
      setObjects((current) => [...current, createCityObject(chosen, x, y)])
      setSelected(null)
      showToast(`${design.name} placed!`)
      return
    }
    if (tool === "road") {
      const design = catalogByKind.get(roadKind)
      if (item && isRoadKind(item.kind)) {
        setObjects((current) => current.filter((entry) => entry.id !== item.id))
        showToast(`${item.name} removed.`)
      } else if (!item) {
        if (!design) return
        if (coins < design.cost) { showToast(`You need ${design.cost.toLocaleString()} coins to lay ${design.name}.`); return }
        setCoins((value) => value - design.cost)
        setObjects((current) => [...current, createCityObject(roadKind, x, y)])
        showToast(`${design.name} connected!`)
      } else showToast("Clear this plot before laying a road.")
    }
  }

  const startBuild = (kind: BuildingKind) => {
    setChosen(kind)
    const category = cityCatalog.find((entry) => entry.kind === kind)?.category
    setTool(isRoadKind(kind) ? "road" : kind === "tree" || kind === "terrain" ? "terrain" : category === "Zones" ? "zone" : category === "Power" || category === "Water & Waste" ? "utilities" : category === "Public Safety" || category === "Health & Education" || category === "Parks & Culture" || category === "Landmarks" || category === "Transportation" ? "services" : "build")
    setSelected(null)
    setDrawer(true)
    showToast(`Choose an open tile to place ${catalogByKind.get(kind)?.name}.`)
  }

  const toggleObject = (id: number) => {
    setObjects((current) => current.map((object) => object.id === id ? { ...object, operating: !object.operating } : object))
    showToast("Building status toggled.")
  }

  const upgradeSelected = () => {
    if (!selectedObject) return
    if (selectedObject.level >= 5) { showToast("Maximum level reached."); return }
    const cost = 500 * selectedObject.level
    if (coins < cost) { showToast(`You need ${cost.toLocaleString()} coins.`); return }
    setCoins((value) => value - cost)
    setObjects((current) => current.map((item) => item.id === selectedObject.id ? { ...item, level: item.level + 1 } : item))
    showToast(`${selectedObject.name} upgraded to level ${selectedObject.level + 1}.`)
  }

  const demolishSelected = () => {
    if (!selectedObject) return
    setObjects((current) => current.filter((item) => item.id !== selectedObject.id))
    setSelected(null)
    setTool("select")
    showToast(`${selectedObject.name} demolished.`)
  }

  const collectTaxes = () => {
    setCoins((value) => value + snapshot.taxIncome)
    showToast(`+${snapshot.taxIncome.toLocaleString()} coins collected.`)
  }

  const triggerDisaster = (kind: string) => {
    setDisaster(kind)
    setObjects((current) => current.map((object) => object.kind === "fire-station" || object.kind === "police-station" || object.kind === "hospital" ? object : { ...object, operating: false }))
    showToast(`${kind} disaster reported! Emergency services are responding.`)
  }

  return <main className={`game-shell ${night ? "night-mode" : ""} ${overlay ? `has-overlay overlay-${overlay}` : ""}`}>
    <header className="game-hud">
      <div className="game-brand"><span className="game-logo"><Building2 size={22} /></span><div><b>Mayor&apos;s Network</b><small>GREEN VALLEY · SEASON 04</small></div></div>
      <div className="hud-city-name"><span className="city-pin">⌂</span><div><b>Greenfield</b><small>@{username}</small></div><ChevronDown size={15} /></div>
      <div className="hud-metrics">
        <div className="hud-stat"><span className="hud-stat-icon population-icon"><Users size={15} /></span><div><small>POPULATION</small><b>{snapshot.population.toLocaleString()}</b></div></div>
        <div className="hud-stat"><span className="hud-stat-icon happiness-icon">♥</span><div><small>HAPPINESS</small><b>{snapshot.happiness}%</b></div></div>
        <div className="hud-stat"><span className="hud-stat-icon"><Gauge size={15} /></span><div><small>R/C/I DEMAND</small><b>{snapshot.residentialDemand}/{snapshot.commercialDemand}/{snapshot.industrialDemand}</b></div></div>
        <div className="hud-stat coin-stat"><span className="hud-stat-icon coins-icon"><Coins size={15} /></span><div><small>TREASURY</small><b>{coins.toLocaleString()}</b></div><button onClick={collectTaxes} aria-label="Collect city taxes"><Plus size={14} /></button></div>
        <button className="hud-icon-button" aria-label="Notifications" onClick={() => showToast("You’re all caught up, Mayor!")}><Bell size={19} /><i /></button>
        <button className="hud-icon-button budget-button" onClick={() => setBudgetOpen((value) => !value)} aria-label="Open budget"><Wallet size={18} /></button>
        <button className="mayor-avatar-game" aria-label="Sign out" title={`Signed in as ${username} — click to sign out`} onClick={onLogout}>{username.slice(0, 1).toUpperCase()}</button>
      </div>
    </header>

    <div className="game-body">
      <aside className="game-toolbar">
        <div className="tool-heading"><span>TOOLS</span><button onClick={() => showToast("Your city tools are ready.")} aria-label="Tool help"><Info size={15} /></button></div>
        <ToolButton label="Select" icon={Home} active={tool === "select"} onClick={() => { setTool("select"); setSelected(null) }} />
        <ToolButton label="Zones" icon={Sparkles} active={tool === "zone"} onClick={() => { setTool("zone"); setCategory("Zones"); setDrawer(true); setSelected(null) }} />
        <ToolButton label="Build" icon={Hammer} active={tool === "build"} onClick={() => { setTool("build"); setCategory("All"); setDrawer((value) => !value) }} />
        <ToolButton label="Roads" icon={Move} active={tool === "road"} onClick={() => { setTool("road"); setChosen((value) => (isRoadKind(value) ? value : "avenue")); setDrawer(false); setSelected(null) }} />
        <ToolButton label="Services" icon={Shield} active={tool === "services"} onClick={() => { setTool("services"); setCategory("Public Safety"); setDrawer(true); setSelected(null) }} />
        <ToolButton label="Utilities" icon={Zap} active={tool === "utilities"} onClick={() => { setTool("utilities"); setCategory("Power"); setDrawer(true); setSelected(null) }} />
        <ToolButton label="Terrain" icon={Trees} active={tool === "terrain"} onClick={() => { setTool("terrain"); setCategory("Nature"); setDrawer(true); setSelected(null) }} />
        <ToolButton label="Query" icon={Eye} active={tool === "query"} onClick={() => { setTool("query"); setDrawer(false); setSelected(null) }} />
        <ToolButton label="Move" icon={Move} active={tool === "move"} onClick={() => { setTool("move"); setSelected(null); showToast("Drag a building onto an empty plot to move it.") }} />
        <ToolButton label="Clear" icon={Shovel} active={tool === "demolish"} onClick={() => setTool("demolish")} />
        <div className="toolbar-rule" />
        <ToolButton label="Budget" icon={Wallet} active={budgetOpen} onClick={() => setBudgetOpen((value) => !value)} />
        <ToolButton label="Disaster" icon={CloudRain} active={Boolean(disaster)} onClick={() => triggerDisaster(disaster ? "Rebuild" : "Fire")} />
        <ToolButton label="Rotate" icon={RotateCw} active={false} onClick={() => setRotate((value) => value + 90)} />
        <ToolButton label={night ? "Day" : "Night"} icon={night ? Sun : Moon} active={night} onClick={() => setNight((value) => !value)} />
        <div className="toolbar-spacer" />
        <div className="speed-control"><button className={speed === 0 ? "speed-active" : ""} onClick={() => setSpeed(0)} aria-label="Pause"><Pause size={13} /></button><button className={speed === 1 ? "speed-active" : ""} onClick={() => setSpeed(1)} aria-label="Normal speed"><Play size={13} /></button><button className={speed === 2 ? "speed-active" : ""} onClick={() => setSpeed(2)} aria-label="Fast speed">2×</button><button className={speed === 3 ? "speed-active" : ""} onClick={() => setSpeed(3)} aria-label="Very fast speed">3×</button></div>
        <div className="zoom-control"><button aria-label="Zoom out" onClick={() => setZoom((value) => Math.max(.8, value - .1))}><Minus size={14} /></button><span>{Math.round(zoom * 100)}%</span><button aria-label="Zoom in" onClick={() => setZoom((value) => Math.min(1.2, value + .1))}><Plus size={14} /></button></div>
      </aside>

      <section className="city-world" aria-label="Interactive Greenfield city map">
        <div className="world-sky">
          <div className="sun-disk" /><div className="world-cloud cloud-left" /><div className="world-cloud cloud-right" /><div className="mountain mountain-one" /><div className="mountain mountain-two" /><div className="hill hill-one" /><div className="hill hill-two" />
          <div className="world-label"><span className="world-live" /> GREENFIELD · LEVEL {cityLevel} · {snapshot.population.toLocaleString()} RESIDENTS</div>
          <div className="world-weather">☀️ <span>22°</span></div>
          <div className="world-actions"><button aria-label="Rotate view left" onClick={() => setRotate((value) => value - 90)}><ChevronLeft size={17} /></button><button aria-label="Rotate view right" onClick={() => setRotate((value) => value + 90)}><ChevronRight size={17} /></button></div>
          {webgl === false && <div className={`map-stage ${drawer || selectedObject || budgetOpen ? "map-stage-panel-open" : ""}`} style={{ transform: `translate(-50%,-50%) scale(${zoom}) rotate(${rotate}deg)` }}>
            <div className="map-plate">
              <div className="map-grid" style={{ gridTemplateColumns: `repeat(${MAP_WIDTH}, minmax(0, 1fr))`, gridTemplateRows: `repeat(${MAP_HEIGHT}, minmax(0, 1fr))` }}>{Array.from({ length: MAP_WIDTH * MAP_HEIGHT }, (_, index) => { const x = index % MAP_WIDTH, y = Math.floor(index / MAP_WIDTH), item = objects.find((entry) => entry.x === x && entry.y === y), section = sectionAt(x, y), locked = isTileLocked(x, y, cityLevel), zone = locked ? expansionZoneAt(x, y) : undefined, center = zone ? zoneCenter(zone) : null, isCenter = Boolean(zone && center && center.x === x && center.y === y), sectionColor = locked ? "#9aa88d" : section ? ((x + y) % 2 === 0 ? section.color : section.alt) : undefined; return <MapTile key={`${x}-${y}`} x={x} y={y} object={item} tool={tool} selected={item?.id === selected} overlay={overlay} sectionColor={sectionColor} locked={locked} zoneLabel={isCenter && zone ? `${zone.name} · LV ${zone.unlockLevel}` : ""} onClick={() => tileClick(x, y)} onDragStart={() => beginTileDrag(x, y)} onDragEnter={() => enterTileDrag(x, y)} onDragEnd={() => endTileDrag(x, y)} /> })}</div>
              <div className="map-edge edge-front" /><div className="map-edge edge-right" />
            </div>
            <div className="water-pond"><span /></div>
          </div>}
          <div className="world-coordinates">GRID {MAP_WIDTH} × {MAP_HEIGHT} <span>·</span> {districtCount} DISTRICTS <span>·</span> {nextZone ? `NEXT: ${nextZone.name.toUpperCase()} @ LV ${nextZone.unlockLevel}` : "ALL DISTRICTS UNLOCKED"}</div>
          <div className="overlay-picker" role="group" aria-label="Map overlays">
            <button className={overlay === "" ? "overlay-active" : ""} onClick={() => setOverlay("")}>Base</button>
            <button className={overlay === "power" ? "overlay-active" : ""} onClick={() => setOverlay("power")}>Power</button>
            <button className={overlay === "water" ? "overlay-active" : ""} onClick={() => setOverlay("water")}>Water</button>
            <button className={overlay === "garbage" ? "overlay-active" : ""} onClick={() => setOverlay("garbage")}>Waste</button>
            <button className={overlay === "pollution" ? "overlay-active" : ""} onClick={() => setOverlay("pollution")}>Pollution</button>
            <button className={overlay === "crime" ? "overlay-active" : ""} onClick={() => setOverlay("crime")}>Crime</button>
            <button className={overlay === "fire" ? "overlay-active" : ""} onClick={() => setOverlay("fire")}>Fire</button>
            <button className={overlay === "health" ? "overlay-active" : ""} onClick={() => setOverlay("health")}>Health</button>
            <button className={overlay === "education" ? "overlay-active" : ""} onClick={() => setOverlay("education")}>Education</button>
            <button className={overlay === "traffic" ? "overlay-active" : ""} onClick={() => setOverlay("traffic")}>Traffic</button>
            <button className={overlay === "noise" ? "overlay-active" : ""} onClick={() => setOverlay("noise")}>Noise</button>
            <button className={overlay === "land" ? "overlay-active" : ""} onClick={() => setOverlay("land")}>Land</button>
            <button className={overlay === "density" ? "overlay-active" : ""} onClick={() => setOverlay("density")}>Density</button>
            <button className={overlay === "happiness" ? "overlay-active" : ""} onClick={() => setOverlay("happiness")}>Happy</button>
            <button className={overlay === "zones" ? "overlay-active" : ""} onClick={() => setOverlay("zones")}>Zones</button>
          </div>
          <div className="city-toastline">
            {tool === "zone" ? <><Sparkles size={14} /> Paint <b>{catalogByKind.get(chosen)?.name}</b> beside roads <button onClick={() => setTool("select")} aria-label="Cancel zoning"><X size={14} /></button></> : tool === "build" ? <><Hammer size={14} /> Choose a building below, then click a plot <button onClick={() => setTool("select")} aria-label="Cancel building placement"><X size={14} /></button></> : tool === "road" ? <><Move size={14} /> Drag across open tiles to lay <b>{catalogByKind.get(roadKind)?.name}</b> <button onClick={() => setTool("select")} aria-label="Exit road tool"><X size={14} /></button></> : tool === "terrain" ? <><Trees size={14} /> Paint <b>{catalogByKind.get(chosen)?.name}</b> on open tiles <button onClick={() => setTool("select")} aria-label="Cancel terrain tool"><X size={14} /></button></> : tool === "query" ? <><Eye size={14} /> Click any building for statistics <button onClick={() => setTool("select")} aria-label="Exit query tool"><X size={14} /></button></> : tool === "demolish" ? <><Shovel size={14} /> Select something to clear <button onClick={() => setTool("select")} aria-label="Exit demolition tool"><X size={14} /></button></> : <><Sparkles size={14} /> Your city is looking lovely, Mayor.</>}
          </div>
          {disaster && <div className="disaster-banner"><CloudRain size={18} /><div><b>{disaster} emergency</b><small>Fire, police, and medical crews are responding.</small></div><span>ACTIVE</span></div>}
        </div>
        <CityScene objects={objects} tool={tool} chosen={chosen} selected={selected} rotation={rotate} zoom={zoom} overlay={overlay} cityLevel={cityLevel} onTileClick={tileClick} onTilePointerDown={beginTileDrag} onTilePointerEnter={enterTileDrag} onTilePointerUp={endTileDrag} />
      </section>

      {drawer && <aside className="build-drawer" ref={drawerPanel.ref} style={drawerPanel.style}>
        <div className="drawer-header" onPointerDown={drawerPanel.onPointerDown}><div><span className="drawer-kicker">MAKE YOUR MARK</span><h2>Build your city</h2></div><button onClick={() => setDrawer(false)} aria-label="Close build menu"><X size={18} /></button></div>
        <div className="drawer-search"><Search size={15} /><input value={query} onChange={(event) => setQuery(event.target.value)} aria-label="Search buildings" placeholder="Find a building..." /></div>
        <div className="build-categories">{["All", ...categoryOrder].map((entry) => <button key={entry} className={category === entry ? "category-active" : ""} onClick={() => setCategory(entry)}>{entry}</button>)}</div>
        <div className="build-grid">{filteredCatalog.map((building) => <button key={building.kind} draggable onDragStart={(event) => { event.dataTransfer.setData("text/plain", building.kind); startBuild(building.kind) }} className={`build-card ${chosen === building.kind && (tool === "build" || tool === "zone" || tool === "utilities" || tool === "services" || tool === "terrain") ? "building-chosen" : ""}`} onClick={() => startBuild(building.kind)}><span className={`build-card-art art-${building.color}`}><BuildingPreview kind={building.kind} /></span><span className="build-card-name">{building.name}</span><span className="build-card-meta">{building.size} <span>·</span> <Coins size={11} /> {building.cost.toLocaleString()}</span><span className="card-place">Place <ChevronRight size={12} /></span></button>)}</div>
        <div className="drawer-hint"><span><Info size={14} /></span><p><b>Tip: every home needs a road.</b><br />Connect buildings to roads to keep your city thriving.</p></div>
      </aside>}

      {budgetOpen && <aside className="budget-panel" ref={budgetPanel.ref} style={budgetPanel.style}>
        <div className="budget-head" onPointerDown={budgetPanel.onPointerDown}><div><span className="drawer-kicker">FINANCE</span><h2>City budget</h2></div><button onClick={() => setBudgetOpen(false)} aria-label="Close budget"><X size={18} /></button></div>
        <div className="budget-summary"><div><small>TAX INCOME</small><b>+{snapshot.taxIncome.toLocaleString()}</b></div><div><small>SERVICE COSTS</small><b>-{snapshot.serviceCosts.toLocaleString()}</b></div><div><small>OPERATING COSTS</small><b>-{snapshot.operatingCosts.toLocaleString()}</b></div><div className={snapshot.netCashflow >= 0 ? "positive" : "negative"}><small>NET CASHFLOW</small><b>{snapshot.netCashflow >= 0 ? "+" : ""}{snapshot.netCashflow.toLocaleString()}</b></div></div>
        <label className="tax-slider"><span>Residential tax rate</span><b>{taxRate}%</b><input type="range" min="0" max="20" value={taxRate} onChange={(event) => setTaxRate(Number(event.target.value))} /></label>
        <div className="budget-meter-grid"><Meter label="Power" value={snapshot.powerDemand} max={Math.max(snapshot.powerDemand, snapshot.powerSupply)} /><Meter label="Water" value={snapshot.waterDemand} max={Math.max(snapshot.waterDemand, snapshot.waterSupply)} /><Meter label="Sewage" value={snapshot.sewageDemand} max={Math.max(snapshot.sewageDemand, snapshot.sewageCapacity)} /><Meter label="Waste" value={snapshot.wasteDemand} max={Math.max(snapshot.wasteDemand, snapshot.wasteCapacity)} /></div>
        <div className="advisor-box"><b>Finance advisor</b><p>{snapshot.netCashflow < 0 ? "Raise taxes slightly or add revenue buildings before expanding utilities." : snapshot.taxIncome > snapshot.serviceCosts * 3 ? "You have healthy cash reserves. Invest in education and transit." : "Keep service coverage balanced with residential growth."}</p></div>
      </aside>}

      {selectedObject && <aside className="building-inspector" ref={inspectorPanel.ref} style={inspectorPanel.style}>
        <div className="inspector-head" onPointerDown={inspectorPanel.onPointerDown}><div><span className="drawer-kicker">CITY BUILDING</span><button className="inspector-close" onClick={() => setSelected(null)} aria-label="Close details"><X size={17} /></button></div><h2>{selectedObject.name}</h2><span className="level-badge">LEVEL {selectedObject.level}</span></div>
        <div className="inspector-art"><BuildingPreview kind={selectedObject.kind} level={selectedObject.level} /></div>
        <p className="inspector-desc">{selectedDesign?.description}</p>
        <div className="building-stats">
          <div><Users size={15} /><b>{selectedObject.population ? `+${selectedObject.population * selectedObject.level}` : `+${selectedObject.jobs * selectedObject.level}`}</b><small>{selectedObject.population ? "residents" : "jobs"}</small></div>
          <div><Sparkles size={15} /><b>{selectedObject.service === "none" ? "—" : selectedObject.service}</b><small>service</small></div>
        </div>
        <div className="road-status"><span className={`road-status-dot ${selectedObject.operating ? "" : "offline"}`} /> {selectedObject.operating ? "Connected and operating" : "Offline or unpowered"} <span>{selectedObject.operating ? "ACTIVE" : "PAUSED"}</span></div>
        <div className="inspector-actions"><button className="upgrade-button" onClick={upgradeSelected}><Sparkles size={16} /> Upgrade <span><Coins size={12} /> {500 * selectedObject.level}</span></button><button className="secondary-button" onClick={() => toggleObject(selectedObject.id)}>{selectedObject.operating ? "Pause building" : "Resume building"}</button><button className="demolish-link" onClick={demolishSelected}>Demolish building</button></div>
      </aside>}

      <div className="objective-float"><div className="objective-medal">✦</div><div className="objective-copy"><small>LIVE SIMULATION</small><b>{snapshot.population.toLocaleString()} residents · {snapshot.jobs} jobs</b><span><i /> Power {snapshot.powerSupply}/{snapshot.powerDemand} · Water {snapshot.waterSupply}/{snapshot.waterDemand}</span></div><div className="objective-reward"><Coins size={13} /> {snapshot.netCashflow >= 0 ? "+" : ""}{snapshot.netCashflow.toLocaleString()}</div><button onClick={() => setBudgetOpen(true)} aria-label="Open budget"><ChevronRight size={17} /></button></div>
    </div>
    <footer className="game-footer"><div className="footer-location"><span className="location-pin">⌖</span><div><b>Greenfield</b><small>Peaceful Meadow · {MAP_WIDTH} × {MAP_HEIGHT} plots</small></div></div><div className="footer-city-stats"><span><Trees size={16} /> <b>{objects.filter((item) => item.kind === "tree" || item.kind === "park" || item.kind === "playground").length}</b> green spaces</span><i /><span><Building2 size={16} /> <b>{objects.filter((item) => !isRoadKind(item.kind) && item.kind !== "tree" && item.kind !== "traffic-light" && item.kind !== "terrain").length}</b> buildings</span><i /><span><Wallet size={15} /> Daily income <b>+{snapshot.taxIncome.toLocaleString()}</b></span></div><button className="footer-expand" onClick={() => setBudgetOpen(true)}><span>City management</span><ChevronRight size={15} /></button></footer>
    {toast && <div className="game-toast" role="status"><Check size={16} />{toast}<button onClick={() => setToast("")} aria-label="Dismiss notification"><X size={14} /></button></div>}
  </main>
}
