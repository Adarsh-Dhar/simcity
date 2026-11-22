"use client"

import { Canvas } from "@react-three/fiber"
import { ContactShadows, Environment, OrbitControls, OrthographicCamera } from "@react-three/drei"
import { Component, type ReactNode, useEffect, useMemo, useState } from "react"

type CityObject = { id: number; kind: "cottage" | "house" | "apartments" | "farm" | "park" | "road" | "tree" | "shop"; x: number; y: number; name: string; level: number }
type Tool = "select" | "build" | "road" | "move" | "demolish"
type Props = { objects: CityObject[]; tool: Tool; chosen: CityObject["kind"]; selected: number | null; rotation: number; zoom: number; onTileClick: (x: number, y: number) => void; onTilePointerDown: (x: number, y: number) => void; onTilePointerEnter: (x: number, y: number) => void; onTilePointerUp: (x: number, y: number) => void }

const palette = {
  plaster: "#f4d69b", cream: "#fff0cc", timber: "#9a6042", redRoof: "#c75d4f", blueRoof: "#527fa4", mint: "#d8e8d1", glass: "#a8dce3", gold: "#dfb657", brick: "#ba7157", green: "#68a96d", darkGreen: "#367954", grass: "#a9d88e", road: "#9ba9a7",
}

function Box({ position, size, color, castShadow = true, material = {} }: { position: [number, number, number]; size: [number, number, number]; color: string; castShadow?: boolean; material?: { roughness?: number; metalness?: number } }) {
  return <mesh position={position} castShadow={castShadow} receiveShadow><boxGeometry args={size}/><meshStandardMaterial color={color} roughness={material.roughness ?? 0.88} metalness={material.metalness ?? 0}/></mesh>
}

function Window({ position, color = "#9bd9e7", size = [0.17, 0.19, 0.035] as [number, number, number] }: { position: [number, number, number]; color?: string; size?: [number, number, number] }) {
  return <group position={position}><Box position={[0, 0, 0]} size={[size[0] + 0.055, size[1] + 0.055, size[2] + 0.02]} color="#fff0ca" castShadow={false}/><Box position={[0, 0, size[2] / 2 + 0.013]} size={size} color={color} castShadow={false}/><Box position={[0, 0, size[2] / 2 + 0.033]} size={[0.018, size[1], 0.009]} color="#fff2ce" castShadow={false}/><Box position={[0, 0, size[2] / 2 + 0.034]} size={[size[0], 0.018, 0.009]} color="#fff2ce" castShadow={false}/></group>
}

function Roof({ position, color, size = 0.57 }: { position: [number, number, number]; color: string; size?: number }) {
  return <mesh position={position} rotation={[0, Math.PI / 4, 0]} castShadow><coneGeometry args={[size, size * 0.72, 4]}/><meshStandardMaterial color={color} flatShading roughness={0.82}/></mesh>
}

function Tree({ position, scale = 1, pine = false }: { position: [number, number, number]; scale?: number; pine?: boolean }) {
  return <group position={position} scale={scale}><mesh position={[0, 0.24, 0]} castShadow><cylinderGeometry args={[0.075, 0.1, 0.5, 6]}/><meshStandardMaterial color="#896043"/></mesh>{pine ? <><mesh position={[0, 0.69, 0]} castShadow><coneGeometry args={[0.36, 0.65, 7]}/><meshStandardMaterial color="#347d57" flatShading/></mesh><mesh position={[0, 1.02, 0]} castShadow><coneGeometry args={[0.27, 0.56, 7]}/><meshStandardMaterial color="#469466" flatShading/></mesh></> : <><mesh position={[0, 0.72, 0]} castShadow><icosahedronGeometry args={[0.39, 1]}/><meshStandardMaterial color="#5da86c" flatShading/></mesh><mesh position={[-0.15, 0.89, 0.08]} castShadow><icosahedronGeometry args={[0.25, 1]}/><meshStandardMaterial color="#86c979" flatShading/></mesh><mesh position={[0.19, 0.63, 0.1]} castShadow><icosahedronGeometry args={[0.25, 1]}/><meshStandardMaterial color="#3f925c" flatShading/></mesh></>}</group>
}

function Cottage({ level }: { level: number }) {
  if (level >= 4) {
    const floors = Math.min(level - 2, 11)
    const floorHeight = 0.27
    const towerHeight = floors * floorHeight
    const towerColor = level >= 10 ? "#8eb8c5" : "#e5d3b0"
    return <group>
      <Box position={[0, 0.16, 0]} size={[0.94, 0.32, 0.82]} color="#c9aa78"/>
      <Box position={[0, 0.32 + towerHeight / 2, 0]} size={[0.76, towerHeight, 0.7]} color={towerColor}/>
      {Array.from({ length: floors }, (_, floor) => <group key={floor}>
        {[-0.24, 0, 0.24].map((x) => <Window key={x} position={[x, 0.32 + floor * floorHeight + 0.15, 0.365]} size={[0.11, 0.13, 0.025]} color={floor % 3 === 0 ? "#f4d47d" : "#a8dce3"}/>) }
        <Box position={[0, 0.32 + (floor + 1) * floorHeight, 0.36]} size={[0.78, 0.025, 0.035]} color="#f3e6cb" castShadow={false}/>
      </group>)}
      <Box position={[0, 0.32 + towerHeight + 0.1, 0]} size={[0.9, 0.16, 0.82]} color={level >= 10 ? "#536f83" : "#8e5960"}/>
      {level >= 10 && <><Box position={[0, 0.32 + towerHeight + 0.25, 0]} size={[0.36, 0.16, 0.35]} color="#748e99"/><Box position={[0, 0.32 + towerHeight + 0.42, 0]} size={[0.035, 0.2, 0.035]} color="#d8b85b"/></>}
      <Box position={[0, 0.31, 0.39]} size={[0.16, 0.34, 0.06]} color={palette.timber}/>
      <Box position={[0, 0.1, 0.56]} size={[0.54, 0.08, 0.28]} color="#cfb27e"/>
    </group>
  }
  const footprint = level >= 3 ? 0.84 : level === 2 ? 0.77 : 0.68
  return <group>
    <Box position={[0, 0.29, 0]} size={[footprint, 0.58, 0.68]} color={level === 3 ? "#e8c982" : palette.plaster}/>
    {level >= 2 && <Box position={[-0.42, 0.2, 0.03]} size={[0.25, 0.39, 0.54]} color="#e7c58a"/>}
    <Roof position={[0, 0.79, 0]} color={level >= 3 ? "#8e5960" : palette.redRoof} size={level >= 2 ? 0.61 : 0.55}/>
    <Window position={[-0.18, 0.35, 0.35]}/><Window position={[0.17, 0.35, 0.35]}/>
    <Box position={[0.015, 0.2, 0.364]} size={[0.14, 0.38, 0.055]} color={palette.timber}/>
    <Box position={[0.22, 0.91, -0.14]} size={[0.11, 0.34, 0.12]} color="#b46b50"/>
    {level >= 2 && <><Box position={[0, 0.05, 0.55]} size={[0.44, 0.08, 0.32]} color="#cfb27e"/><Box position={[-0.16, 0.12, 0.66]} size={[0.05, 0.15, 0.045]} color="#926b49"/><Box position={[0.16, 0.12, 0.66]} size={[0.05, 0.15, 0.045]} color="#926b49"/></>}
    {level >= 3 && <><Roof position={[0.17, 0.93, 0.01]} color="#b96a61" size={0.2}/><Box position={[-0.48, 0.07, -0.02]} size={[0.22, 0.12, 0.16]} color="#dfbf7b"/></>}
  </group>
}

function FamilyHome({ level }: { level: number }) {
  const floors = level === 1 ? 1 : level === 2 ? 2 : 3
  return <group>
    <Box position={[0, 0.27 + (floors - 1) * 0.3, 0]} size={[0.77, 0.54 + (floors - 1) * 0.6, 0.7]} color={level >= 3 ? "#d9e8d0" : "#dce6cd"}/>
    {Array.from({length:floors},(_,floor)=><group key={floor}>{[-0.19,0.19].map((x)=><Window key={x} position={[x,0.33+floor*0.53,0.36]} color={level>=2&&floor===floors-1?"#e4c77a":"#a6d8e2"}/>)}</group>)}
    <Roof position={[0, 0.63 + (floors - 1) * 0.54, 0]} color={level >= 3 ? "#536d87" : palette.blueRoof} size={0.62}/>
    <Box position={[0, 0.2, 0.39]} size={[0.15, 0.37, 0.06]} color="#8c674e"/>
    {level >= 2 && <><Box position={[0,0.59,0.43]} size={[0.9,0.055,0.12]} color="#f6edcc"/><Box position={[-0.38,0.49,0.49]} size={[0.045,0.2,0.045]} color="#7c8c7c"/><Box position={[0.38,0.49,0.49]} size={[0.045,0.2,0.045]} color="#7c8c7c"/></>}
    {level >= 3 && <><Box position={[0.39,0.75,0]} size={[0.21,0.53,0.74]} color="#c9d9c8"/><Roof position={[0.39,1.07,0]} color="#6a798c" size={0.22}/><Box position={[-0.39,0.09,0]} size={[0.18,0.15,0.12]} color="#b1c875"/></>}
  </group>
}

function Apartments({ level }: { level: number }) {
  const floors = 2 + level * 2
  const height = floors * 0.29
  return <group>
    <Box position={[0,height/2+0.05,0]} size={[0.86,height,0.72]} color={level===1?"#94bdc8":level===2?"#83aec2":"#d3d5c8"}/>
    {Array.from({length:floors},(_,floor)=><group key={floor}>{[-0.27,0,0.27].map((x)=><Window key={x} position={[x,0.22+floor*0.29,0.375]} size={[0.14,0.17,0.025]} color={level>=2&&floor%2===0?"#efd58a":"#b9e5e7"}/>)}</group>)}
    <Box position={[0,height+0.11,0]} size={[0.92,0.12,0.78]} color={level>=3?"#e8e1cf":"#758e9b"}/>
    {level>=2&&Array.from({length:floors-1},(_,floor)=><Box key={floor} position={[0,0.29+floor*0.29,0.43]} size={[0.92,0.035,0.12]} color="#e8e1cf"/>)}
    {level>=3&&<><Box position={[-0.35,height+0.3,0]} size={[0.14,0.48,0.15]} color="#b8c5bd"/><Box position={[0.35,height+0.23,0]} size={[0.14,0.34,0.15]} color="#b8c5bd"/></>}
  </group>
}

function Farm({ level }: { level: number }) {
  return <group>
    <Box position={[-0.14,0.28,0]} size={[0.66,0.55,0.62]} color={level>=3?"#c87345":"#b95e49"}/><Roof position={[-0.14,0.71,0]} color={level>=2?"#6e7654":"#894b45"} size={0.55}/>
    <Box position={[-0.14,0.21,0.324]} size={[0.21,0.41,0.055]} color="#e7c78b"/><Box position={[-0.35,0.4,0.328]} size={[0.11,0.13,0.035]} color="#a4dce6"/>
    <mesh position={[0.35,0.43,-0.02]} castShadow><cylinderGeometry args={[0.18,0.18,0.82,10]}/><meshStandardMaterial color="#ded5a4"/></mesh><mesh position={[0.35,0.85,-0.02]} castShadow><coneGeometry args={[0.2,0.13,10]}/><meshStandardMaterial color="#c7bb8e"/></mesh>
    {level>=2&&<group position={[0.05,0,0.55]}><Box position={[0,0.24,0]} size={[0.54,0.46,0.42]} color="#add3b0"/><Box position={[0,0.5,0]} size={[0.58,0.055,0.46]} color="#d8e8cf"/><Box position={[0,0.23,0.22]} size={[0.48,0.32,0.025]} color="#9ed1d2"/></group>}
    {level>=3&&<group position={[0.53,0,0.53]}><mesh position={[0,0.77,0]} castShadow><cylinderGeometry args={[0.025,0.025,0.8,6]}/><meshStandardMaterial color="#705b47"/></mesh>{[0,Math.PI/2,Math.PI,Math.PI*1.5].map((angle)=><Box key={angle} position={[Math.sin(angle)*0.28,0.84,Math.cos(angle)*0.28]} size={[0.08,0.04,0.58]} color="#f0e2b5"/>)}</group>}
  </group>
}

function Shop({ level }: { level: number }) {
  const stories=level===1?1:level===2?2:3
  const height=stories*0.34
  return <group>
    <Box position={[0,height/2+0.04,0]} size={[0.78,height,0.68]} color={level>=3?"#dfc98f":"#e7ca8b"}/>
    <Box position={[0,0.1,0.37]} size={[0.72,0.12,0.08]} color="#9b6952"/>
    <Box position={[0,0.26,0.425]} size={[0.53,0.13,0.045]} color={level>=2?"#558566":"#d97862"}/>
    {Array.from({length:stories},(_,floor)=><group key={floor}><Window position={[-0.21,0.39+floor*0.34,0.35]} size={[0.16,0.17,0.03]}/><Window position={[0.21,0.39+floor*0.34,0.35]} size={[0.16,0.17,0.03]}/></group>)}
    <Box position={[0,0.68,0.44]} size={[0.16,0.48,0.06]} color="#886149"/>
    <Box position={[0,height+0.12,0]} size={[0.88,0.1,0.74]} color={level===1?"#cb6157":level===2?"#4f8872":"#547aa0"}/>
    {level>=2&&<><Box position={[0,0.22,0.5]} size={[0.9,0.055,0.18]} color="#f0d884"/><Box position={[-0.39,0.1,0.53]} size={[0.035,0.21,0.035]} color="#947457"/><Box position={[0.39,0.1,0.53]} size={[0.035,0.21,0.035]} color="#947457"/></>}
    {level>=3&&<><Box position={[0,height+0.3,0]} size={[0.62,0.22,0.52]} color="#f0e5cf"/><Box position={[0,height+0.43,0]} size={[0.28,0.08,0.28]} color="#b7d8d5"/></>}
  </group>
}

function Park({ level }: { level: number }) {
  return <group><Box position={[0,0.055,0]} size={[0.92,0.12,0.92]} color={level>=2?"#8dca7a":"#79bb70"}/><Tree position={[-0.22,0.11,-0.19]} scale={0.63}/><Tree position={[0.27,0.11,0.22]} scale={0.48}/><Box position={[0,0.13,0.11]} size={[0.13,0.045,0.63]} color="#dfcf9a"/>
    <Box position={[0.02,0.17,0.47]} size={[0.3,0.055,0.08]} color="#916849"/><Box position={[-0.09,0.11,0.47]} size={[0.035,0.12,0.035]} color="#715c45"/><Box position={[0.13,0.11,0.47]} size={[0.035,0.12,0.035]} color="#715c45"/>
    {level>=2&&<><mesh position={[0.03,0.3,-0.35]} castShadow><cylinderGeometry args={[0.13,0.17,0.24,8]}/><meshStandardMaterial color="#d2e8e4"/></mesh><mesh position={[0.03,0.43,-0.35]}><cylinderGeometry args={[0.11,0.11,0.035,12]}/><meshStandardMaterial color="#82cbd1"/></mesh></>}
    {level>=3&&<><Tree position={[0.34,0.11,-0.23]} scale={0.38} pine/><Box position={[-0.34,0.17,0.22]} size={[0.12,0.05,0.12]} color="#efc763"/></>}
  </group>
}

function Road({ x, y, objects }: { x:number; y:number; objects:CityObject[] }) {
  const east=objects.some((item)=>item.kind==="road"&&item.x===x+1&&item.y===y)
  const west=objects.some((item)=>item.kind==="road"&&item.x===x-1&&item.y===y)
  const north=objects.some((item)=>item.kind==="road"&&item.x===x&&item.y===y-1)
  const south=objects.some((item)=>item.kind==="road"&&item.x===x&&item.y===y+1)
  const horizontal=east||west
  const vertical=north||south
  return <group><Box position={[0,0.09,0]} size={[0.98,0.14,0.98]} color="#aebbb5"/><Box position={[0,0.166,0]} size={[horizontal?0.97:0.065,0.01,vertical?0.97:0.065]} color="#eaddaa" castShadow={false}/><Box position={[0,0.173,0]} size={[horizontal?0.16:0.035,0.012,vertical?0.16:0.035]} color="#f8efcb" castShadow={false}/></group>
}

function PlacedBuilding({ object, objects, selected, onClick, onPointerDown, onPointerUp }: { object:CityObject; objects:CityObject[]; selected:boolean; onClick:()=>void; onPointerDown:()=>void; onPointerUp:()=>void }) {
  return <group position={[object.x-4.5,0.13,object.y-4]} onPointerDown={(event)=>{event.stopPropagation();onPointerDown()}} onPointerUp={(event)=>{event.stopPropagation();onPointerUp()}} onClick={(event)=>{event.stopPropagation();onClick()}} onPointerOver={()=>{document.body.style.cursor="grab"}} onPointerOut={()=>{document.body.style.cursor="default"}}>
    {selected&&<mesh rotation={[-Math.PI/2,0,0]} position={[0,0.012,0]}><ringGeometry args={[0.48,0.54,32]}/><meshBasicMaterial color="#ffe37e"/></mesh>}
    {object.kind==="road"?<Road x={object.x} y={object.y} objects={objects}/>:object.kind==="tree"?<Tree position={[0,0,0]} pine={object.name.toLowerCase().includes("pine")}/>:<group>{object.kind==="cottage"?<Cottage level={object.level}/>:object.kind==="house"?<FamilyHome level={object.level}/>:object.kind==="apartments"?<Apartments level={object.level}/>:object.kind==="farm"?<Farm level={object.level}/>:object.kind==="shop"?<Shop level={object.level}/>:<Park level={object.level}/>}</group>}
    {object.kind!=="road"&&object.kind!=="tree"&&<mesh position={[0,0.015,0]} rotation={[-Math.PI/2,0,0]} receiveShadow><circleGeometry args={[0.42,24]}/><meshBasicMaterial color={selected?"#ffe889":"#4e735244"} transparent opacity={selected?0.32:0.16}/></mesh>}
  </group>
}

function World({ objects, tool, chosen, selected, rotation, zoom, onTileClick, onTilePointerDown, onTilePointerEnter, onTilePointerUp }: Props) {
  const tiles = useMemo(()=>Array.from({length:90},(_,index)=>({x:index%10,y:Math.floor(index/10)})),[])
  return <>
    <color attach="background" args={["#b9e4f0"]}/>
    <ambientLight intensity={1.35}/><hemisphereLight args={["#eefaff","#668b57",1.6]}/><directionalLight position={[-7,12,8]} intensity={2.3} castShadow shadow-mapSize-width={2048} shadow-mapSize-height={2048} shadow-camera-left={-12} shadow-camera-right={12} shadow-camera-top={12} shadow-camera-bottom={-12}/>
    <group rotation={[0,rotation*Math.PI/180,0]}>
      <mesh rotation={[-Math.PI/2,0,0]} position={[0,-0.25,0]} receiveShadow><planeGeometry args={[80,80]}/><meshStandardMaterial color="#9dd08c" roughness={1}/></mesh>
      <mesh position={[0,-0.04,0]} receiveShadow castShadow><boxGeometry args={[10.42,0.34,9.42]}/><meshStandardMaterial color="#79a86e" roughness={1}/></mesh>
      {tiles.map(({x,y})=>{
        const object=objects.find((entry)=>entry.x===x&&entry.y===y)
        const occupied=Boolean(object)
        const tileColor=(x+y)%2===0?"#a6d78d":"#9fd184"
        const ghost=tool==="build"&&!occupied&&chosen!=="road"&&x===4&&y===3
        return <group key={`${x}-${y}`} position={[x-4.5,0.14,y-4]}>
          <mesh position={[0,0,0]} receiveShadow onPointerDown={(event)=>{event.stopPropagation();onTilePointerDown(x,y)}} onPointerUp={(event)=>{event.stopPropagation();onTilePointerUp(x,y)}} onPointerEnter={()=>onTilePointerEnter(x,y)} onClick={(event)=>{event.stopPropagation();onTileClick(x,y)}} onPointerOver={()=>{document.body.style.cursor=tool==="road"?"crosshair":"pointer"}} onPointerOut={()=>{document.body.style.cursor="default"}}><boxGeometry args={[0.98,0.09,0.98]}/><meshStandardMaterial color={ghost?"#c5ee91":tileColor} roughness={1}/></mesh>
          {tool==="build"&&!occupied&&<mesh position={[0,0.19,0]} onClick={(event)=>{event.stopPropagation();onTileClick(x,y)}}><boxGeometry args={[0.9,0.02,0.9]}/><meshBasicMaterial color="#d8ffad" transparent opacity={0.1}/></mesh>}
        </group>
      })}
      {objects.map((object)=><PlacedBuilding key={object.id} object={object} objects={objects} selected={object.id===selected} onClick={()=>onTileClick(object.x,object.y)} onPointerDown={()=>onTilePointerDown(object.x,object.y)} onPointerUp={()=>onTilePointerUp(object.x,object.y)}/>)}
      <group position={[-5.6,0,-4.5]}><Tree position={[0,0,0]} scale={1.25}/><Tree position={[10.9,0,-0.1]} scale={1.15} pine/><Tree position={[10.7,0,8.2]} scale={1.2}/><Tree position={[0.3,0,8.4]} scale={1.05} pine/></group>
      <group position={[5,0.01,0]}><mesh rotation={[-Math.PI/2,0,0]} position={[0,0.01,0]}><circleGeometry args={[0.62,32]}/><meshStandardMaterial color="#65c5d0"/></mesh><mesh position={[0,0.16,0]}><torusGeometry args={[0.57,0.07,8,32]}/><meshStandardMaterial color="#a8d58c"/></mesh></group>
    </group>
    <ContactShadows position={[0,-0.065,0]} opacity={0.25} scale={16} blur={2.5} far={8}/>
    <Environment preset="park"/>
    <OrthographicCamera makeDefault position={[11,15,14]} zoom={43*zoom} near={0.1} far={100}/>
    <OrbitControls makeDefault target={[0,0,0]} enablePan={false} enableRotate minPolarAngle={0.55} maxPolarAngle={1.23} minDistance={10} maxDistance={26} zoomSpeed={0.6}/>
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
      } catch {
        available = false
      }
      window.setTimeout(() => resolve(available), 60)
    })
  }
  return graphicsCapability
}

function useWebGLSupport() {
  const [supported, setSupported] = useState(false)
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
  const accessiblePlots = <div className="scene-sr-grid" aria-label="City plot controls">{Array.from({length:90},(_,index)=>{const x=index%10,y=Math.floor(index/10),object=props.objects.find((entry)=>entry.x===x&&entry.y===y);return <button key={`${x}-${y}`} type="button" aria-label={object?`${object.name}, level ${object.level}, plot ${x+1}, ${y+1}`:`Empty plot ${x+1}, ${y+1}`} onClick={()=>props.onTileClick(x,y)}/>})}</div>
  const fallback = <div className="webgl-fallback" role="status">3D graphics are unavailable in this browser. A playable map view is shown instead.</div>
  if (!graphicsAvailable) return fallback
  return <SceneErrorBoundary fallback={fallback}>
    <div className="city-3d-scene" role="application" aria-label="Interactive 3D city map. Drag to orbit, scroll to zoom, and select plots or buildings to build and manage your city.">
      <Canvas shadows dpr={[1,1.75]} gl={{antialias:true,alpha:false}} camera={{position:[11,15,14],zoom:43,near:0.1,far:100}}>
        <World {...props}/>
      </Canvas>
      {accessiblePlots}
    </div>
  </SceneErrorBoundary>
}

export function BuildingPreview({ kind, level = 1 }: { kind: CityObject["kind"]; level?: number }) {
  const graphicsAvailable = useWebGLSupport()
  const symbol = kind === "cottage" || kind === "house" ? "⌂" : kind === "apartments" ? "▥" : kind === "farm" || kind === "park" ? "♧" : kind === "shop" ? "▤" : kind === "tree" ? "♣" : "▰"
  const fallback = <span className={`preview-fallback preview-${kind} preview-level-${level}`} aria-hidden="true"><i/><b/><em>{symbol}</em></span>
  if (!graphicsAvailable) return fallback
  return <SceneErrorBoundary fallback={fallback}>
    <div className="building-preview" aria-hidden="true"><Canvas dpr={[1,1.5]} camera={{position:[2.1,2.1,2.8],zoom:1.1}} gl={{antialias:true,alpha:true}}>
      <ambientLight intensity={1.7}/><directionalLight position={[-3,5,4]} intensity={2.2} castShadow/>
      <group position={[0,-0.05,0]}>{kind==="cottage"?<Cottage level={level}/>:kind==="house"?<FamilyHome level={level}/>:kind==="apartments"?<Apartments level={level}/>:kind==="farm"?<Farm level={level}/>:kind==="shop"?<Shop level={level}/>:kind==="park"?<Park level={level}/>:kind==="tree"?<Tree position={[0,0,0]}/>:<Road x={0} y={0} objects={[]}/>}</group>
    </Canvas></div>
  </SceneErrorBoundary>
}
