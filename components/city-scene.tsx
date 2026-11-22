"use client"

import { Canvas, useThree, type ThreeEvent } from "@react-three/fiber"
import { ContactShadows, Environment, OrbitControls, PerspectiveCamera } from "@react-three/drei"
import * as THREE from "three"
import { Component, type ReactNode, useEffect, useMemo, useRef, useState } from "react"
import { catalogByKind, expansionZones, isRoadKind, isTileLocked, MAP_HEIGHT, MAP_WIDTH, sectionAt, zoneCenter, type BuildingKind, type CityObject, type Overlay, type RoadKind, type Tool } from "@/lib/city-model"

const GRID_OFFSET_X = (MAP_WIDTH - 1) / 2
const GRID_OFFSET_Z = (MAP_HEIGHT - 1) / 2

type Props = { objects: CityObject[]; tool: Tool; chosen: BuildingKind; selected: number | null; rotation: number; zoom: number; overlay: Overlay; cityLevel: number; onTileClick: (x: number, y: number) => void; onTilePointerDown: (x: number, y: number) => void; onTilePointerEnter: (x: number, y: number) => void; onTilePointerUp: (x: number, y: number) => void }

const palette: Record<string, string> = {
  peach: "#f1b183", mint: "#9fd8b4", blue: "#8fb7df", gold: "#e6c878", violet: "#9b8bd1", teal: "#6fb7bd", slate: "#7f8b96", green: "#6f8f5f", cyan: "#62b8c9", charcoal: "#59616b", sun: "#e4b95f", nuclear: "#8fd0c2", aqua: "#6fb7d8", indigo: "#7f8fd0", brown: "#9b7654", emerald: "#62b983", red: "#d8736a", navy: "#5f7190", rose: "#d78b96", orange: "#df9a58", purple: "#9b78c9", magenta: "#c9789b", sand: "#d9c48a", crimson: "#b94f63", ocean: "#5fa8c9", lavender: "#a98fc9", sky: "#79b8df", forest: "#5f9a63", earth: "#a98a67", amber: "#d9a44f", steel: "#8d99a5",
}

function Box({ position, size, color, castShadow = true }: { position: [number, number, number]; size: [number, number, number]; color: string; castShadow?: boolean }) {
  return <mesh position={position} castShadow={castShadow} receiveShadow><boxGeometry args={size}/><meshStandardMaterial color={color} roughness={0.9} metalness={0.05}/></mesh>
}

function Tree({ position, scale = 1, pine = false }: { position: [number, number, number]; scale?: number; pine?: boolean }) {
  return <group position={position} scale={scale}><mesh position={[0, 0.24, 0]} castShadow><cylinderGeometry args={[0.075, 0.1, 0.5, 6]}/><meshStandardMaterial color="#896043"/></mesh>{pine ? <><mesh position={[0, 0.69, 0]} castShadow><coneGeometry args={[0.36, 0.65, 7]}/><meshStandardMaterial color="#347d57" flatShading/></mesh><mesh position={[0, 1.02, 0]} castShadow><coneGeometry args={[0.27, 0.56, 7]}/><meshStandardMaterial color="#469466" flatShading/></mesh></> : <><mesh position={[0, 0.72, 0]} castShadow><icosahedronGeometry args={[0.39, 1]}/><meshStandardMaterial color="#5da86c" flatShading/></mesh><mesh position={[-0.15, 0.89, 0.08]} castShadow><icosahedronGeometry args={[0.25, 1]}/><meshStandardMaterial color="#86c979" flatShading/></mesh><mesh position={[0.19, 0.63, 0.1]} castShadow><icosahedronGeometry args={[0.25, 1]}/><meshStandardMaterial color="#3f925c" flatShading/></mesh></>}</group>
}

function Road({ kind }: { kind: RoadKind }) {
  const color = kind === "highway" ? "#46566b" : kind === "dirt-road" ? "#a98a67" : "#8d99a5"
  const stripe = kind === "highway" ? "#f2d57c" : "#eaddaa"
  return <group><Box position={[0, 0.09, 0]} size={[0.98, 0.14, 0.98]} color={color}/><Box position={[0, 0.166, 0]} size={[kind === "highway" ? 0.88 : 0.07, 0.01, 0.97]} color={stripe} castShadow={false}/>{kind === "highway" && <Box position={[0, 0.166, 0]} size={[0.07, 0.01, 0.97]} color={stripe} castShadow={false}/>}</group>
}

function GenericBuilding({ object }: { object: CityObject }) {
  const design = catalogByKind.get(object.kind)
  const color = palette[design?.color ?? "blue"] ?? "#8fb7df"
  const height = object.kind.includes("high") || object.kind.includes("tower") || object.kind === "eiffel-tower" ? 1.25 + object.level * 0.08 : object.kind.includes("plant") || object.kind.includes("station") || object.kind === "airport" || object.kind === "stadium" ? 0.68 : 0.48 + object.level * 0.05
  const windowed = !["farm", "tree", "solar-farm", "stadium", "eiffel-tower", "terrain", "traffic-light"].includes(object.kind)
  const winY = height * 0.52 + 0.06
  const winH = Math.max(0.14, height * 0.4)
  return <group>
    <Box position={[0, height / 2 + 0.06, 0]} size={[0.78, height, 0.72]} color={color}/>
    <Box position={[0, height + 0.12, 0]} size={[0.88, 0.12, 0.82]} color="#f0e5cf" castShadow={false}/>
    {windowed && <>
      <Box position={[0, winY, 0.362]} size={[0.56, winH, 0.012]} color="#d9ecf9" castShadow={false}/>
      <Box position={[0, winY, -0.362]} size={[0.56, winH, 0.012]} color="#bfdcf0" castShadow={false}/>
      <Box position={[0.392, winY, 0]} size={[0.012, winH, 0.48]} color="#cfe5f4" castShadow={false}/>
      <Box position={[-0.392, winY, 0]} size={[0.012, winH, 0.48]} color="#cfe5f4" castShadow={false}/>
    </>}
    {object.kind === "eiffel-tower" && <mesh position={[0, height + 0.45, 0]} castShadow><coneGeometry args={[0.18, 0.8, 4]}/><meshStandardMaterial color="#c98f63" flatShading/></mesh>}
    {object.kind === "stadium" && <mesh position={[0, height + 0.18, 0]} castShadow><cylinderGeometry args={[0.5, 0.58, 0.22, 18]}/><meshStandardMaterial color="#f0e5cf"/></mesh>}
    {object.kind === "solar-farm" && <group>{[-0.24, 0, 0.24].map((x) => <Box key={x} position={[x, 0.28, 0]} size={[0.38, 0.05, 0.5]} color="#284b73" castShadow={false}/>)}</group>}
    {object.kind === "tree" && <Tree position={[0, 0, 0]} scale={0.9} pine={object.name.toLowerCase().includes("pine")}/>} 
    {object.kind === "farm" && <><Box position={[-0.15, 0.2, 0.15]} size={[0.45, 0.32, 0.3]} color="#b95e49"/><Box position={[0.25, 0.16, -0.1]} size={[0.3, 0.22, 0.24]} color="#ded5a4"/></>}
    {object.kind === "park" || object.kind === "playground" || object.kind === "library" || object.kind === "museum" ? <Tree position={[-0.2, 0.1, -0.18]} scale={0.55}/> : null}
  </group>
}

function TerrainFeature() {
  return <group><mesh position={[0, 0.12, 0]} castShadow><cylinderGeometry args={[0.34, 0.44, 0.24, 10]} /><meshStandardMaterial color="#8fbf6f" roughness={1} /></mesh><mesh position={[0, 0.34, 0]} castShadow><coneGeometry args={[0.24, 0.34, 8]} /><meshStandardMaterial color="#6f9a58" flatShading /></mesh><Tree position={[0.18, 0.1, 0.08]} scale={0.45} /></group>
}

function PlacedBuilding({ object, selected, onClick, onPointerDown, onPointerUp }: { object: CityObject; objects: CityObject[]; selected: boolean; onClick: () => void; onPointerDown: () => void; onPointerUp: () => void }) {
  const kind = object.kind
  return <group position={[object.x - GRID_OFFSET_X, 0.13, object.y - GRID_OFFSET_Z]} onPointerDown={(event) => { event.stopPropagation(); onPointerDown() }} onPointerUp={(event) => { event.stopPropagation(); onPointerUp() }} onClick={(event) => { event.stopPropagation(); onClick() }} onPointerOver={() => { document.body.style.cursor = "grab" }} onPointerOut={() => { document.body.style.cursor = "default" }}>
    {selected && <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.012, 0]}><ringGeometry args={[0.48, 0.54, 32]} /><meshBasicMaterial color="#ffe37e" /></mesh>}
    {isRoadKind(kind) ? <Road kind={kind} /> : kind === "terrain" ? <TerrainFeature /> : <GenericBuilding object={object} />}
    {!isRoadKind(kind) && kind !== "tree" && kind !== "terrain" && <mesh position={[0, 0.015, 0]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow><circleGeometry args={[0.42, 24]} /><meshBasicMaterial color={selected ? "#ffe889" : "#4e735244"} transparent opacity={selected ? 0.32 : 0.16} /></mesh>}
  </group>
}

const coverageServices: Partial<Record<Overlay, string>> = { fire: "fire", crime: "police", health: "health", education: "education" }

type OverlayTile = { x: number; y: number; color: string }

function overlayObjectColor(object: CityObject, overlay: Overlay): string | null {
  const kind = object.kind
  switch (overlay) {
    case "power": return object.service === "power" ? "#ffd166" : object.powerUse > 0 ? "#8fb7df" : null
    case "water": return object.service === "water" ? "#6fb7d8" : object.service === "sewage" ? "#7f8fd0" : object.waterUse > 0 ? "#9fd8ff" : null
    case "garbage": return object.service === "waste" ? "#62b983" : object.population + object.jobs > 0 ? "#d9a44f" : null
    case "pollution": return kind.includes("dirty") || kind.includes("coal") || kind === "landfill" ? "#e07856" : kind.includes("solar") || kind === "recycling-center" || kind === "tree" || kind === "park" ? "#8fd0a0" : null
    case "crime": return object.service === "police" ? "#7ed3a5" : object.service === "parks" || object.service === "health" || object.service === "education" ? "#9fd8b4" : isRoadKind(kind) || kind.includes("industrial") ? "#e07856" : null
    case "traffic": return kind === "highway" ? "#46566b" : kind === "dirt-road" ? "#a98a67" : isRoadKind(kind) ? "#8d99a5" : kind === "traffic-light" ? "#d9a44f" : kind === "rail-station" || kind === "airport" || kind === "bus-depot" ? "#6f8f5f" : null
    case "land": return object.service === "parks" || kind === "tree" || kind === "terrain" || kind === "playground" ? "#8fd0a0" : kind === "city-hall" || kind === "eiffel-tower" || kind === "stadium" || kind === "museum" ? "#c9a0dc" : kind.startsWith("residential") ? "#f1d38a" : kind.startsWith("commercial") ? "#e6c878" : null
    case "zones": return kind.startsWith("residential") ? "#f1b183" : kind.startsWith("commercial") ? "#e6c878" : kind.startsWith("industrial") || kind === "farm" ? "#7f8b96" : kind === "tree" || kind === "terrain" || kind === "park" || kind === "playground" ? "#5f9a63" : kind === "coal-plant" || kind === "solar-farm" || kind === "nuclear-plant" ? "#ffd166" : kind === "water-tower" || kind === "pump-station" ? "#6fb7d8" : kind === "sewage-plant" ? "#7f8fd0" : kind === "landfill" || kind === "recycling-center" ? "#9b7654" : kind === "fire-station" || kind === "police-station" || kind === "hospital" || kind === "school" || kind === "university" || kind === "library" || kind === "museum" || kind === "city-hall" || kind === "stadium" || kind === "aquarium" || kind === "theatre" || kind === "eiffel-tower" ? "#9b8bd1" : isRoadKind(kind) || kind === "rail-station" || kind === "airport" || kind === "bus-depot" || kind === "traffic-light" ? "#8d99a5" : null
    case "noise": return kind === "industrial-dirty" || kind === "coal-plant" || isRoadKind(kind) ? "#e07856" : kind === "tree" || kind === "terrain" || kind === "park" || kind === "playground" ? "#8fd0a0" : null
    case "density": { const load = object.population + object.jobs; return load <= 0 ? null : load < 25 ? "#d9f0d0" : load < 55 ? "#e6c878" : "#e07856" }
    case "happiness": return object.operating === false ? "#e07856" : object.happiness >= 70 ? "#8fd0a0" : object.happiness >= 45 ? "#e6c878" : "#e07856"
    default: return null
  }
}

function baseTileColor(x: number, y: number, cityLevel: number): string {
  if (isTileLocked(x, y, cityLevel)) return "#77836c"
  const section = sectionAt(x, y)
  if (section) return (x + y) % 2 === 0 ? section.color : section.alt
  return (x + y) % 2 === 0 ? "#a6d78d" : "#9fd184"
}

function buildTileGeometry(cityLevel: number): THREE.BufferGeometry {
  const tileCount = MAP_WIDTH * MAP_HEIGHT
  const positions = new Float32Array(tileCount * 4 * 3)
  const colors = new Float32Array(tileCount * 4 * 3)
  const index = new Uint32Array(tileCount * 6)
  const color = new THREE.Color()
  const half = 0.47
  const y = 0.16
  let v = 0
  let ii = 0
  for (let ty = 0; ty < MAP_HEIGHT; ty++) {
    for (let tx = 0; tx < MAP_WIDTH; tx++) {
      const cx = tx - GRID_OFFSET_X
      const cz = ty - GRID_OFFSET_Z
      const corners: [number, number][] = [[cx - half, cz - half], [cx + half, cz - half], [cx + half, cz + half], [cx - half, cz + half]]
      color.set(baseTileColor(tx, ty, cityLevel))
      for (const [px, pz] of corners) {
        positions[v * 3] = px
        positions[v * 3 + 1] = y
        positions[v * 3 + 2] = pz
        colors[v * 3] = color.r
        colors[v * 3 + 1] = color.g
        colors[v * 3 + 2] = color.b
        v++
      }
      index[ii++] = v - 4
      index[ii++] = v - 2
      index[ii++] = v - 3
      index[ii++] = v - 4
      index[ii++] = v - 1
      index[ii++] = v - 2
    }
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3))
  geometry.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3))
  geometry.setIndex(new THREE.Uint32BufferAttribute(index, 1))
  return geometry
}

function computeOverlayTiles(objects: CityObject[], objectAt: Map<string, CityObject>, overlay: Overlay): OverlayTile[] {
  if (!overlay) return []
  const tiles: OverlayTile[] = []
  const service = coverageServices[overlay]
  if (service) {
    const servers = objects.filter((object) => object.service === service && object.operating !== false)
    for (let y = 0; y < MAP_HEIGHT; y++) {
      for (let x = 0; x < MAP_WIDTH; x++) {
        const covered = servers.some((object) => Math.hypot(object.x - x, object.y - y) <= (object.coverage || 3) + 0.6)
        tiles.push({ x, y, color: covered ? "#7ed3a5" : "#f0a58f" })
      }
    }
    return tiles
  }
  for (let y = 0; y < MAP_HEIGHT; y++) {
    for (let x = 0; x < MAP_WIDTH; x++) {
      const object = objectAt.get(`${x}:${y}`)
      if (!object) continue
      const color = overlayObjectColor(object, overlay)
      if (color) tiles.push({ x, y, color })
    }
  }
  return tiles
}

function buildOverlayMesh(tiles: OverlayTile[]): THREE.InstancedMesh | null {
  if (!tiles.length) return null
  const geometry = new THREE.PlaneGeometry(0.94, 0.94)
  const material = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.4, depthWrite: false })
  const mesh = new THREE.InstancedMesh(geometry, material, tiles.length)
  const matrix = new THREE.Matrix4()
  const position = new THREE.Vector3()
  const quaternion = new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.PI / 2, 0, 0))
  const scale = new THREE.Vector3(1, 1, 1)
  const tint = new THREE.Color()
  tiles.forEach((tile, index) => {
    position.set(tile.x - GRID_OFFSET_X, 0.18, tile.y - GRID_OFFSET_Z)
    matrix.compose(position, quaternion, scale)
    mesh.setMatrixAt(index, matrix)
    mesh.setColorAt(index, tint.set(tile.color))
  })
  mesh.instanceMatrix.needsUpdate = true
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
  mesh.frustumCulled = false
  return mesh
}

function CameraZoomRig({ zoom }: { zoom: number }) {
  const camera = useThree((state) => state.camera)
  useEffect(() => {
    const perspective = camera as { zoom: number; updateProjectionMatrix: () => void }
    perspective.zoom = zoom
    perspective.updateProjectionMatrix()
  }, [camera, zoom])
  return null
}

function LockMark({ position }: { position: [number, number, number] }) {
  return <group position={position}>
    <mesh position={[0, 0.17, 0]} castShadow><boxGeometry args={[0.2, 0.15, 0.07]} /><meshStandardMaterial color="#46543f" roughness={0.9} /></mesh>
    <mesh position={[0, 0.26, 0]} castShadow><torusGeometry args={[0.055, 0.014, 8, 20]} /><meshStandardMaterial color="#46543f" roughness={0.9} /></mesh>
    <mesh position={[0, 0.13, 0.045]}><boxGeometry args={[0.05, 0.07, 0.02]} /><meshStandardMaterial color="#dfe8d2" /></mesh>
  </group>
}

function World({ objects, tool, selected, rotation, zoom, overlay, cityLevel, onTileClick, onTilePointerDown, onTilePointerEnter, onTilePointerUp }: Props) {
  const groupRef = useRef<THREE.Group>(null)
  const lastTileRef = useRef<{ x: number; y: number } | null>(null)
  const lastEnterRef = useRef<{ x: number; y: number } | null>(null)
  const [hoverTile, setHoverTile] = useState<{ x: number; y: number } | null>(null)
  const lockedZones = useMemo(() => expansionZones.filter((zone) => cityLevel < zone.unlockLevel), [cityLevel])
  const objectAt = useMemo(() => {
    const map = new Map<string, CityObject>()
    for (const object of objects) map.set(`${object.x}:${object.y}`, object)
    return map
  }, [objects])
  const tileGeometry = useMemo(() => buildTileGeometry(cityLevel), [cityLevel])
  useEffect(() => () => tileGeometry.dispose(), [tileGeometry])
  const overlayTiles = useMemo(() => computeOverlayTiles(objects, objectAt, overlay), [objects, objectAt, overlay])
  const overlayMesh = useMemo(() => buildOverlayMesh(overlayTiles), [overlayTiles])
  useEffect(() => () => {
    if (!overlayMesh) return
    overlayMesh.dispose()
    overlayMesh.geometry.dispose()
    ;(overlayMesh.material as THREE.Material).dispose()
  }, [overlayMesh])

  const tileFromPoint = (point: THREE.Vector3) => {
    const group = groupRef.current
    if (!group) return null
    const local = group.worldToLocal(point.clone())
    const x = Math.round(local.x + GRID_OFFSET_X)
    const y = Math.round(local.z + GRID_OFFSET_Z)
    return x >= 0 && y >= 0 && x < MAP_WIDTH && y < MAP_HEIGHT ? { x, y } : null
  }

  const handlePointerMove = (event: ThreeEvent<PointerEvent>) => {
    const tile = tileFromPoint(event.point)
    lastTileRef.current = tile
    setHoverTile((previous) => (previous === null && tile === null) || (previous && tile && previous.x === tile.x && previous.y === tile.y) ? previous : tile)
    if (tile && (!lastEnterRef.current || lastEnterRef.current.x !== tile.x || lastEnterRef.current.y !== tile.y)) {
      lastEnterRef.current = tile
      onTilePointerEnter(tile.x, tile.y)
    }
  }

  const handlePointerDown = (event: ThreeEvent<PointerEvent>) => {
    const tile = tileFromPoint(event.point)
    lastTileRef.current = tile
    lastEnterRef.current = tile
    if (tile) onTilePointerDown(tile.x, tile.y)
  }

  const handlePointerUp = (event: ThreeEvent<PointerEvent>) => {
    const tile = lastTileRef.current ?? tileFromPoint(event.point)
    lastTileRef.current = null
    lastEnterRef.current = null
    if (tile) onTilePointerUp(tile.x, tile.y)
  }

  const handleClick = (event: ThreeEvent<MouseEvent>) => {
    const tile = tileFromPoint(event.point)
    if (tile) onTileClick(tile.x, tile.y)
  }

  const handlePointerOut = () => {
    setHoverTile(null)
    lastEnterRef.current = null
  }

  const hoverObject = hoverTile ? objectAt.get(`${hoverTile.x}:${hoverTile.y}`) : undefined
  const showGhost = Boolean(hoverTile && !hoverObject && !isTileLocked(hoverTile.x, hoverTile.y, cityLevel) && ["build", "zone", "utilities", "services", "terrain"].includes(tool))

  return <>
    <color attach="background" args={["#b9e4f0"]} />
    <fog attach="fog" args={["#b9e4f0", 320, 1100]} />
    <ambientLight intensity={1.1} /><hemisphereLight args={["#eefaff", "#668b57", 1.45]} /><directionalLight position={[-70, 120, 80]} intensity={2.4} castShadow shadow-mapSize-width={2048} shadow-mapSize-height={2048} shadow-camera-left={-170} shadow-camera-right={170} shadow-camera-top={170} shadow-camera-bottom={-170} />
    <group ref={groupRef} rotation={[0, rotation * Math.PI / 180, 0]}>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.25, 0]} receiveShadow><planeGeometry args={[MAP_WIDTH + 60, MAP_HEIGHT + 60]} /><meshStandardMaterial color="#9dd08c" roughness={1} /></mesh>
      <mesh position={[0, -0.04, 0]} receiveShadow castShadow><boxGeometry args={[MAP_WIDTH + 0.42, 0.34, MAP_HEIGHT + 0.42]} /><meshStandardMaterial color="#79a86e" roughness={1} /></mesh>
      <mesh geometry={tileGeometry} receiveShadow onPointerDown={handlePointerDown} onPointerMove={handlePointerMove} onPointerUp={handlePointerUp} onClick={handleClick} onPointerOut={handlePointerOut}>
        <meshStandardMaterial vertexColors roughness={1} side={THREE.DoubleSide} />
      </mesh>
      {overlayMesh && <primitive object={overlayMesh} />}
      {showGhost && hoverTile && <mesh position={[hoverTile.x - GRID_OFFSET_X, 0.2, hoverTile.y - GRID_OFFSET_Z]}><boxGeometry args={[0.9, 0.02, 0.9]} /><meshBasicMaterial color="#d8ffad" transparent opacity={0.25} /></mesh>}
      {objects.map((object) => <PlacedBuilding key={object.id} object={object} objects={objects} selected={object.id === selected} onClick={() => onTileClick(object.x, object.y)} onPointerDown={() => onTilePointerDown(object.x, object.y)} onPointerUp={() => onTilePointerUp(object.x, object.y)} />)}
      {lockedZones.map((zone) => { const center = zoneCenter(zone); return <LockMark key={zone.id} position={[center.x - GRID_OFFSET_X, 0.3, center.y - GRID_OFFSET_Z]} /> })}
      <group position={[-GRID_OFFSET_X - 3, 0, -GRID_OFFSET_Z - 3]}><Tree position={[0, 0, 0]} scale={1.25} /><Tree position={[1.1, 0, 0.4]} scale={1.05} pine /></group>
      <group position={[GRID_OFFSET_X + 3, 0, -GRID_OFFSET_Z - 3]}><Tree position={[0, 0, 0]} scale={1.15} pine /><Tree position={[-0.9, 0, 0.5]} scale={1.25} /></group>
      <group position={[GRID_OFFSET_X + 3, 0, GRID_OFFSET_Z + 3]}><Tree position={[0, 0, 0]} scale={1.2} /><Tree position={[-1, 0, -0.4]} scale={1.05} pine /></group>
      <group position={[-GRID_OFFSET_X - 3, 0, GRID_OFFSET_Z + 3]}><Tree position={[0, 0, 0]} scale={1.1} pine /><Tree position={[0.9, 0, -0.3]} scale={1.2} /></group>
      <group position={[0, 0.01, 0]}><mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.01, 0]}><circleGeometry args={[0.62, 32]} /><meshStandardMaterial color="#65c5d0" /></mesh><mesh position={[0, 0.16, 0]}><torusGeometry args={[0.57, 0.07, 8, 32]} /><meshStandardMaterial color="#a8d58c" /></mesh></group>
    </group>
    <ContactShadows position={[0, -0.24, 0]} opacity={0.25} scale={420} blur={2.5} far={60} />
    <Environment preset="park" />
    <PerspectiveCamera makeDefault position={[130, 165, 165]} fov={40} near={0.1} far={2000} />
    <CameraZoomRig zoom={zoom} />
    <OrbitControls makeDefault target={[0, 0, 0]} enablePan={false} enableRotate minPolarAngle={0.22} maxPolarAngle={1.42} minDistance={30} maxDistance={800} zoomSpeed={0.7} rotateSpeed={0.55} mouseButtons={{ LEFT: THREE.MOUSE.ROTATE, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.PAN }} touches={{ ONE: THREE.TOUCH.ROTATE, TWO: THREE.TOUCH.DOLLY_ROTATE }} />
  </>
}

let graphicsCapability: Promise<boolean> | undefined

function checkGraphicsCapability() {
  if (!graphicsCapability) {
    graphicsCapability = new Promise((resolve) => {
      let available = false
      try {
        const canvas = document.createElement("canvas")
        const context = canvas.getContext("webgl2", { failIfMajorPerformanceCaveat: false }) ?? canvas.getContext("webgl", { failIfMajorPerformanceCaveat: false })
        available = Boolean(context)
        context?.getExtension("WEBGL_lose_context")?.loseContext()
      } catch { available = false }
      window.setTimeout(() => resolve(available), 60)
    })
  }
  return graphicsCapability
}

export function useWebGLSupport(): boolean | undefined {
  const [supported, setSupported] = useState<boolean | undefined>(undefined)
  useEffect(() => { void checkGraphicsCapability().then(setSupported) }, [])
  return supported
}

type BoundaryProps = { fallback: ReactNode; children: ReactNode }
class SceneErrorBoundary extends Component<BoundaryProps, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() { return { failed: true } }
  render() { return this.state.failed ? this.props.fallback : this.props.children }
}

export default function CityScene(props: Props) {
  const graphicsAvailable = useWebGLSupport()
  const fallback = <div className="webgl-fallback" role="status">3D graphics are unavailable in this browser. A playable map view is shown instead.</div>
  if (graphicsAvailable === false) return fallback
  return <SceneErrorBoundary fallback={fallback}>
    <div className="city-3d-scene" role="application" aria-label="Interactive 3D city map. Drag to orbit, scroll to zoom, and select plots or buildings to build and manage your city.">
      <Canvas shadows dpr={[1, 1.75]} gl={{ antialias: true, alpha: false }} camera={{ position: [130, 165, 165], fov: 40, near: 0.1, far: 2000 }}><World {...props} /></Canvas>
    </div>
  </SceneErrorBoundary>
}

export function BuildingPreview({ kind, level = 1 }: { kind: BuildingKind; level?: number }) {
  const design = catalogByKind.get(kind)
  const symbol = design?.icon ?? "⌂"
  return <span className={`preview-fallback preview-${design?.color ?? "blue"} preview-level-${Math.min(level, 3)}`} aria-hidden="true"><i /><b /><em>{symbol}</em></span>
}
