"use client"

import { useRef, useState } from "react"
import CityScene, { BuildingPreview } from "@/components/city-scene"
import { Bell, Building2, Check, ChevronDown, ChevronLeft, ChevronRight, Coins, Hammer, Home, Info, Minus, Moon, Move, Plus, RotateCw, Search, Settings2, Shovel, Sparkles, Sun, Trees, Users, Wallet, X } from "lucide-react"

type Kind = "cottage" | "house" | "apartments" | "farm" | "park" | "road" | "tree" | "shop"
type PlacedObject = { id: number; kind: Kind; x: number; y: number; name: string; level: number }
type Tool = "select" | "build" | "road" | "move" | "demolish"

const catalog: { kind: Kind; name: string; cost: number; size: string; color: string; icon: string; category: string }[] = [
  { kind: "cottage", name: "Cozy Cottage", cost: 240, size: "1 × 1", color: "peach", icon: "⌂", category: "Homes" },
  { kind: "house", name: "Family Home", cost: 520, size: "1 × 1", color: "mint", icon: "⌂", category: "Homes" },
  { kind: "apartments", name: "Apartment Block", cost: 1800, size: "2 × 2", color: "blue", icon: "▥", category: "Homes" },
  { kind: "farm", name: "Sunrise Farm", cost: 950, size: "2 × 2", color: "green", icon: "♧", category: "Industry" },
  { kind: "shop", name: "Corner Market", cost: 760, size: "1 × 1", color: "yellow", icon: "▤", category: "Shops" },
  { kind: "park", name: "Pocket Park", cost: 420, size: "1 × 1", color: "lime", icon: "♧", category: "Nature" },
]
const initialObjects: PlacedObject[] = [
  {id:1,kind:"cottage",x:2,y:2,name:"Maple Cottage",level:13},{id:2,kind:"house",x:6,y:2,name:"Willow House",level:1},{id:3,kind:"apartments",x:4,y:0,name:"Skyview Apartments",level:2},
  {id:4,kind:"farm",x:0,y:5,name:"Sunrise Farm",level:1},{id:5,kind:"shop",x:7,y:5,name:"Little Acorn Market",level:1},{id:6,kind:"park",x:5,y:6,name:"Meadow Park",level:1},
  {id:7,kind:"cottage",x:2,y:7,name:"Clover Cottage",level:1},{id:8,kind:"house",x:7,y:8,name:"Bluebell House",level:1},{id:9,kind:"tree",x:1,y:1,name:"Oak tree",level:1},{id:10,kind:"tree",x:8,y:1,name:"Pine tree",level:1},
  {id:11,kind:"tree",x:3,y:5,name:"Oak tree",level:1},{id:12,kind:"tree",x:8,y:7,name:"Pine tree",level:1},{id:13,kind:"tree",x:1,y:8,name:"Oak tree",level:1},{id:14,kind:"tree",x:6,y:4,name:"Pine tree",level:1},
  ...Array.from({length:10},(_,i)=>({id:20+i,kind:"road" as Kind,x:[1,2,3,4,5,6,7,2,3,4][i],y:[4,4,4,4,4,4,4,5,5,5][i],name:"Neighborhood road",level:1})),
]

function BuildingSprite({ kind, level = 1, selected = false }: { kind: Kind; level?: number; selected?: boolean }) {
  if (kind === "road") return <div className="road-sprite"><span className="road-dash"/><span className="road-dash second"/></div>
  if (kind === "tree") return <div className="tree-sprite"><span className="tree-shadow"/><span className="tree-trunk"/><span className="tree-crown crown-back"/><span className="tree-crown crown-front"/><span className="tree-crown crown-top"/></div>
  if (kind === "park") return <div className="park-sprite"><span className="park-tree">♣</span><span className="park-tree second">♣</span><span className="park-path"/><span className="park-bench"/></div>
  const type = kind === "cottage" ? "cottage" : kind === "house" ? "family" : kind === "apartments" ? "apartment" : kind === "farm" ? "farm" : "shop"
  return <div className={`building-sprite ${type} ${kind === "cottage" && level >= 4 ? "cottage-tower" : ""} ${selected ? "is-selected" : ""}`}>
    {kind === "cottage" && <><div className="build-body"><span className="window w1"/><span className="window w2"/><span className="door"/></div><div className="roof"><i/></div><div className="chimney"/></>}
    {kind === "house" && <><div className="build-body"><span className="window w1"/><span className="window w2"/><span className="door"/></div><div className="roof"><i/></div><div className="awning"/></>}
    {kind === "apartments" && <><div className="build-body"><div className="window-grid">{Array.from({length: level > 1 ? 12 : 9},(_,i)=><i key={i}/>)}</div><span className="door"/></div><div className="roof apartment-roof"><i/></div><div className="roof-cap"/></>}
    {kind === "farm" && <><div className="barn-body"><span className="barn-door"/><span className="barn-window"/></div><div className="barn-roof"/><div className="silo"/><div className="field-lines"><i/><i/><i/></div></>}
    {kind === "shop" && <><div className="build-body"><span className="shop-sign"/><span className="window w1"/><span className="door"/></div><div className="shop-awning"/></>}
    <span className="building-shadow"/><span className="level-tag">{level}</span>
  </div>
}

function MapTile({x,y,object,tool,onClick,selected,ghost,onDragStart,onDragEnter,onDragEnd}: {x:number;y:number;object?:PlacedObject;tool:Tool;onClick:()=>void;selected:boolean;ghost:boolean;onDragStart:()=>void;onDragEnter:()=>void;onDragEnd:()=>void}) {
  return <button className={`map-tile ${object ? `tile-${object.kind}` : ""} ${selected ? "tile-selected" : ""} ${ghost ? "tile-ghost" : ""} ${tool === "build" || tool === "road" ? "tile-buildable" : ""}`} style={{gridColumn:x+1,gridRow:y+1,touchAction:"none"}} onPointerDown={onDragStart} onPointerEnter={onDragEnter} onPointerUp={onDragEnd} onClick={onClick} aria-label={object ? `${object.name}, tile ${x+1} ${y+1}` : `Empty tile ${x+1} ${y+1}`}>
    {object && <BuildingSprite kind={object.kind} level={object.level} selected={selected}/>}{ghost && <BuildingSprite kind={tool === "road" ? "road" : "cottage"}/>}
  </button>
}

function ToolButton({label, icon:Icon, active, onClick}: {label:string;icon:typeof Home;active:boolean;onClick:()=>void}) {return <button className={`tool-button ${active ? "tool-active" : ""}`} onClick={onClick} title={label} aria-label={label}><Icon size={18}/><span>{label}</span></button>}

export default function MayorsDashboard() {
  const [objects,setObjects] = useState(initialObjects)
  const [tool,setTool] = useState<Tool>("select")
  const [selected,setSelected] = useState<number | null>(null)
  const [chosen,setChosen] = useState<Kind>("cottage")
  const [coins,setCoins] = useState(12840)
  const [drawer,setDrawer] = useState(true)
  const [toast,setToast] = useState("")
  const [night,setNight] = useState(false)
  const [zoom,setZoom] = useState(1)
  const [rotate,setRotate] = useState(0)
  const selectedObject = objects.find((item)=>item.id===selected)
  const dragRef = useRef<{kind:"building";id:number;fromX:number;fromY:number}|{kind:"road";fromX:number;fromY:number}|null>(null)
  const draggedRef = useRef(false)
  const paintedRoadsRef = useRef(new Set<string>())
  const showToast=(message:string)=>{setToast(message);window.setTimeout(()=>setToast(""),2200)}
  const beginTileDrag=(x:number,y:number)=>{
    const item=objects.find((entry)=>entry.x===x&&entry.y===y)
    if(tool==="road"&&!item){dragRef.current={kind:"road",fromX:x,fromY:y};paintedRoadsRef.current.clear();draggedRef.current=false;return}
    if(item&&item.kind!=="road"&&item.kind!=="tree"){dragRef.current={kind:"building",id:item.id,fromX:x,fromY:y};draggedRef.current=false}
  }
  const enterTileDrag=(x:number,y:number)=>{
    const drag=dragRef.current
    if(!drag||(x===drag.fromX&&y===drag.fromY))return
    draggedRef.current=true
    if(drag.kind==="road"){
      const key=`${x}:${y}`
      const occupied=objects.some((item)=>item.x===x&&item.y===y)
      if(occupied||paintedRoadsRef.current.has(key))return
      if(coins<25){showToast("You need 25 coins to lay each road tile.");return}
      paintedRoadsRef.current.add(key)
      setCoins((value)=>value-25)
      setObjects((current)=>[...current,{id:Date.now()+x*10+y,kind:"road",x,y,name:"Neighborhood road",level:1}])
    }
  }
  const endTileDrag=(x:number,y:number)=>{
    const drag=dragRef.current
    if(!drag)return
    if(drag.kind==="building"&&draggedRef.current){
      const target=objects.find((item)=>item.x===x&&item.y===y)
      const building=objects.find((item)=>item.id===drag.id)
      if(!target&&building){setObjects((current)=>current.map((item)=>item.id===drag.id?{...item,x,y}:item));setSelected(null);showToast(`${building.name} moved.`)}
      else if(target&&target.id!==drag.id)showToast("Drop the building on an empty plot.")
    }
    dragRef.current=null
    window.setTimeout(()=>{draggedRef.current=false},0)
  }
  const tileClick=(x:number,y:number)=>{
    if(draggedRef.current){draggedRef.current=false;return}
    const item=objects.find((entry)=>entry.x===x&&entry.y===y)
    if(tool==="build"){
      if(item){showToast("That tile is occupied. Choose an open plot.");return}
      const design=catalog.find((entry)=>entry.kind===chosen)!
      if(coins<design.cost){showToast("Not enough coins for this building yet.");return}
      setObjects((current)=>[...current,{id:Date.now(),kind:chosen,x,y,name:design.name,level:1}]);setCoins((current)=>current-design.cost);setSelected(null);setTool("select");showToast(`${design.name} placed! Your neighborhood is growing.`);return
    }
    if(tool==="road"){
      if(item?.kind==="road"){setObjects((current)=>current.filter((entry)=>entry.id!==item.id));showToast("Road tile removed.")}else if(!item){if(coins<25){showToast("You need 25 coins to lay a road.");return}setCoins((value)=>value-25);setObjects((current)=>[...current,{id:Date.now(),kind:"road",x,y,name:"Neighborhood road",level:1}]);showToast("Road connected! (−25 coins)")}else{showToast("Clear this plot before laying a road.")}return
    }
    if(tool==="demolish"){
      if(item){setObjects((current)=>current.filter((entry)=>entry.id!==item.id));setSelected(null);showToast(`${item.name} removed from your city.`)}return
    }
    if(tool==="move"){
      if(selectedObject && !item){setObjects((current)=>current.map((entry)=>entry.id===selectedObject.id?{...entry,x,y}:entry));setTool("select");setSelected(null);showToast(`${selectedObject.name} moved to a new plot.`);return}
      if(item){setSelected(item.id);showToast("Now choose an open plot for this building.")}return
    }
    if(item){setSelected(item.id);setTool("select")}else setSelected(null)
  }
  const startBuild=(kind:Kind)=>{setChosen(kind);setTool("build");setSelected(null);showToast("Choose an open tile on your map to place it.")}
  const collectTaxes=()=>{setCoins((current)=>current+240);showToast("+240 coins collected from your neighborhood!")}
  const demolishSelected=()=>{if(!selectedObject)return;setObjects((current)=>current.filter((item)=>item.id!==selectedObject.id));setSelected(null);setTool("select");showToast(`${selectedObject.name} demolished.`)}
  return <main className={`game-shell ${night ? "night-mode" : ""}`}>
    <header className="game-hud"><div className="game-brand"><span className="game-logo"><Building2 size={22}/></span><div><b>Mayor&apos;s Network</b><small>GREEN VALLEY · SEASON 04</small></div></div><div className="hud-city-name"><span className="city-pin">⌂</span><div><b>Greenfield</b><small>Mayor Mason’s city</small></div><ChevronDown size={15}/></div><div className="hud-metrics"><div className="hud-stat"><span className="hud-stat-icon population-icon"><Users size={15}/></span><div><small>POPULATION</small><b>24,680</b></div></div><div className="hud-stat"><span className="hud-stat-icon happiness-icon">♥</span><div><small>HAPPINESS</small><b>92%</b></div></div><div className="hud-stat coin-stat"><span className="hud-stat-icon coins-icon"><Coins size={15}/></span><div><small>TREASURY</small><b>{coins.toLocaleString()}</b></div><button onClick={collectTaxes} aria-label="Collect city taxes"><Plus size={14}/></button></div><button className="hud-icon-button" aria-label="Notifications" onClick={()=>showToast("You’re all caught up, Mayor!")}><Bell size={19}/><i/></button><button className="mayor-avatar-game" aria-label="Mayor profile">M</button></div></header>
    <div className="game-body"><aside className="game-toolbar"><div className="tool-heading"><span>TOOLS</span><button onClick={()=>showToast("Your city tools are ready.")} aria-label="Tool help"><Info size={15}/></button></div><ToolButton label="Select" icon={Home} active={tool==="select"} onClick={()=>{setTool("select");setSelected(null)}}/><ToolButton label="Build" icon={Hammer} active={tool==="build"} onClick={()=>setDrawer((current)=>!current)}/><ToolButton label="Roads" icon={Move} active={tool==="road"} onClick={()=>{setTool("road");setSelected(null)}}/><ToolButton label="Move" icon={Move} active={tool==="move"} onClick={()=>{setTool("move");setSelected(null);showToast("Drag a building onto an empty plot to move it.")}}/><ToolButton label="Demolish" icon={Shovel} active={tool==="demolish"} onClick={()=>setTool("demolish")}/><div className="toolbar-rule"/><button className="tool-button" onClick={()=>setRotate((current)=>current+90)} aria-label="Rotate map"><RotateCw size={18}/><span>Rotate</span></button><button className="tool-button" onClick={()=>setNight((current)=>!current)} aria-label="Toggle day and night">{night?<Sun size={18}/>:<Moon size={18}/>}<span>{night?"Day":"Night"}</span></button><button className="tool-button" onClick={()=>showToast("City screenshot saved!")} aria-label="Take city screenshot"><Settings2 size={18}/><span>Options</span></button><div className="toolbar-spacer"/><div className="zoom-control"><button aria-label="Zoom out" onClick={()=>setZoom((value)=>Math.max(.8,value-.1))}><Minus size={14}/></button><span>{Math.round(zoom*100)}%</span><button aria-label="Zoom in" onClick={()=>setZoom((value)=>Math.min(1.2,value+.1))}><Plus size={14}/></button></div></aside>
      <section className="city-world" aria-label="Interactive Greenfield city map"><div className="world-sky"><div className="sun-disk"/><div className="world-cloud cloud-left"/><div className="world-cloud cloud-right"/><div className="mountain mountain-one"/><div className="mountain mountain-two"/><div className="hill hill-one"/><div className="hill hill-two"/><div className="world-label"><span className="world-live"/> GREENFIELD · LEVEL 12</div><div className="world-weather">☀️ <span>22°</span></div><div className="world-actions"><button aria-label="Rotate view left" onClick={()=>setRotate((value)=>value-90)}><ChevronLeft size={17}/></button><button aria-label="Rotate view right" onClick={()=>setRotate((value)=>value+90)}><ChevronRight size={17}/></button></div>
        <div className={`map-stage ${drawer||selectedObject?"map-stage-panel-open":""}`} style={{transform:`translate(-50%,-50%) scale(${zoom}) rotate(${rotate}deg)`}}><div className="map-plate"><div className="map-grid">{Array.from({length:90},(_,index)=>{const x=index%10,y=Math.floor(index/10),item=objects.find((entry)=>entry.x===x&&entry.y===y);return <MapTile key={`${x}-${y}`} x={x} y={y} object={item} tool={tool} selected={item?.id===selected} ghost={tool==="build"&&!item&&chosen!=="road"&&selected===null&&x===4&&y===3} onClick={()=>tileClick(x,y)} onDragStart={()=>beginTileDrag(x,y)} onDragEnter={()=>enterTileDrag(x,y)} onDragEnd={()=>endTileDrag(x,y)}/>})}</div><div className="map-edge edge-front"/><div className="map-edge edge-right"/></div><div className="water-pond"><span/></div></div>
        <div className="world-coordinates">GRID 10 × 9 <span>·</span> GREEN VALLEY REGION</div>
        <div className="city-toastline">{tool==="build"?<> <Sparkles size={14}/> Place <b>{catalog.find((item)=>item.kind===chosen)?.name}</b> on an open tile <button onClick={()=>setTool("select")} aria-label="Cancel building placement"><X size={14}/></button></>:tool==="road"?<> <Move size={14}/> Drag across open tiles to lay roads <button onClick={()=>setTool("select")} aria-label="Exit road tool"><X size={14}/></button></>:tool==="demolish"?<> <Shovel size={14}/> Select something to clear <button onClick={()=>setTool("select")} aria-label="Exit demolition tool"><X size={14}/></button></>:<><Sparkles size={14}/> Your city is looking lovely, Mayor.</>}</div>
      </div><CityScene objects={objects} tool={tool} chosen={chosen} selected={selected} rotation={rotate} zoom={zoom} onTileClick={tileClick} onTilePointerDown={beginTileDrag} onTilePointerEnter={enterTileDrag} onTilePointerUp={endTileDrag}/></section>
      {drawer&&<aside className="build-drawer"><div className="drawer-header"><div><span className="drawer-kicker">MAKE YOUR MARK</span><h2>Build your city</h2></div><button onClick={()=>setDrawer(false)} aria-label="Close build menu"><X size={18}/></button></div><div className="drawer-search"><Search size={15}/><input aria-label="Search buildings" placeholder="Find a building..."/></div><div className="build-categories"><button className="category-active">All</button><button>Homes</button><button>Industry</button></div><div className="build-grid">{catalog.map((building)=> <button key={building.kind} className={`build-card ${chosen===building.kind&&tool==="build"?"building-chosen":""}`} onClick={()=>startBuild(building.kind)}><span className={`build-card-art art-${building.color}`}><BuildingPreview kind={building.kind}/></span><span className="build-card-name">{building.name}</span><span className="build-card-meta">{building.size} <span>·</span> <Coins size={11}/> {building.cost.toLocaleString()}</span><span className="card-place">Place <ChevronRight size={12}/></span></button>)}</div><div className="drawer-hint"><span><Info size={14}/></span><p><b>Tip: every home needs a road.</b><br/>Connect buildings to roads to keep your city thriving.</p></div><button className="road-card" onClick={()=>{setTool("road");setDrawer(false)}}><span className="road-swatch"><Move size={15}/></span><span><b>Neighborhood Road</b><small>Connect your community</small></span><span className="road-cost"><Coins size={11}/> 25</span><ChevronRight size={14}/></button></aside>}
      {selectedObject&&<aside className="building-inspector"><div className="inspector-head"><div><span className="drawer-kicker">CITY BUILDING</span><button className="inspector-close" onClick={()=>setSelected(null)} aria-label="Close details"><X size={17}/></button></div><h2>{selectedObject.name}</h2><span className="level-badge">LEVEL {selectedObject.level}</span></div><div className="inspector-art"><BuildingPreview kind={selectedObject.kind} level={selectedObject.level}/></div><div className="building-stats"><div><Users size={15}/><b>{selectedObject.kind==="farm"?"+18 goods":"+240"}</b><small>{selectedObject.kind==="farm"?"daily goods":"residents"}</small></div><div><Sparkles size={15}/><b>+12%</b><small>happiness</small></div></div><div className="road-status"><span className="road-status-dot"/> Connected to road <span>ACTIVE</span></div><button className="upgrade-button" disabled={selectedObject.level>=13} onClick={()=>{if(selectedObject.level>=13){showToast(`${selectedObject.name} has reached the maximum level.`);return}if(coins<500){showToast("You need 500 coins to upgrade.");return}setCoins((value)=>value-500);setObjects((items)=>items.map((item)=>item.id===selectedObject.id?{...item,level:item.level+1}:item));showToast(`${selectedObject.name} upgraded to level ${selectedObject.level+1}!`)}}><Sparkles size={16}/> {selectedObject.level>=13?"Maximum level reached":"Upgrade building"} <span>{selectedObject.level>=13?<Check size={14}/>:<><Coins size={12}/> 500</>}</span></button><button className="demolish-link" onClick={demolishSelected}>Demolish building</button></aside>}
      <div className="objective-float"><div className="objective-medal">✦</div><div className="objective-copy"><small>DAILY OBJECTIVE</small><b>Build one new home</b><span><i/> Progress 0 / 1</span></div><div className="objective-reward"><Coins size={13}/> 120</div><button onClick={()=>showToast("Place a home to complete this objective!")} aria-label="Objective details"><ChevronRight size={17}/></button></div>
    </div><footer className="game-footer"><div className="footer-location"><span className="location-pin">⌖</span><div><b>Greenfield</b><small>Peaceful Meadow · 10 × 9 plots</small></div></div><div className="footer-city-stats"><span><Trees size={16}/> <b>{objects.filter((item)=>item.kind==="tree"||item.kind==="park").length+7}</b> green spaces</span><i/><span><Building2 size={16}/> <b>{objects.filter((item)=>item.kind!=="tree"&&item.kind!=="road").length}</b> buildings</span><i/><span><Wallet size={15}/> Daily income <b>+3,240</b></span></div><button className="footer-expand" onClick={()=>showToast("City management is coming soon.")}><span>City management</span><ChevronRight size={15}/></button></footer>
    {toast&&<div className="game-toast" role="status"><Check size={16}/>{toast}<button onClick={()=>setToast("")} aria-label="Dismiss notification"><X size={14}/></button></div>}
  </main>
}
