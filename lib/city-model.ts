export type ZoneKind = "residential" | "commercial" | "industrial" | "agriculture" | "power" | "water" | "sewage" | "waste" | "fire" | "police" | "health" | "education" | "parks" | "landmark"
export type Tool = "select" | "zone" | "build" | "road" | "utilities" | "services" | "move" | "demolish" | "query" | "terrain"
export type Overlay = "power" | "water" | "garbage" | "pollution" | "crime" | "fire" | "health" | "education" | "traffic" | "land" | "zones" | "noise" | "density" | "happiness" | ""
export type BuildingKind = "residential-low" | "residential-medium" | "residential-high" | "commercial-low" | "commercial-medium" | "commercial-high" | "industrial-clean" | "industrial-dirty" | "industrial-tech" | "farm" | "coal-plant" | "solar-farm" | "nuclear-plant" | "water-tower" | "pump-station" | "sewage-plant" | "landfill" | "recycling-center" | "fire-station" | "police-station" | "hospital" | "school" | "university" | "library" | "museum" | "city-hall" | "park" | "playground" | "stadium" | "aquarium" | "theatre" | "eiffel-tower" | "tree" | "terrain" | "dirt-road" | "avenue" | "highway" | "rail-station" | "airport" | "bus-depot" | "traffic-light"
export type RoadKind = "dirt-road" | "avenue" | "highway"

export function isRoadKind(kind: BuildingKind): kind is RoadKind {
  return kind === "dirt-road" || kind === "avenue" || kind === "highway"
}

export type CityObject = {
  id: number
  kind: BuildingKind
  x: number
  y: number
  name: string
  level: number
  operating: boolean
  coverage: number
  population: number
  jobs: number
  capacity: number
  service: "power" | "water" | "sewage" | "waste" | "fire" | "police" | "health" | "education" | "parks" | "none"
  powerUse: number
  waterUse: number
  happiness: number
}

export type CityCatalogItem = {
  kind: BuildingKind
  name: string
  category: "Zones" | "Residential" | "Commercial" | "Industrial" | "Power" | "Water & Waste" | "Public Safety" | "Health & Education" | "Parks & Culture" | "Landmarks" | "Transportation" | "Nature"
  zone: ZoneKind
  cost: number
  size: string
  icon: string
  color: string
  power: number
  water: number
  jobs: number
  population: number
  capacity: number
  service: CityObject["service"]
  coverage: number
  description: string
}

export type SimulationSnapshot = {
  population: number
  jobs: number
  powerDemand: number
  powerSupply: number
  waterDemand: number
  waterSupply: number
  sewageDemand: number
  sewageCapacity: number
  wasteDemand: number
  wasteCapacity: number
  residentialDemand: number
  commercialDemand: number
  industrialDemand: number
  happiness: number
  crime: number
  pollution: number
  traffic: number
  landValue: number
  taxIncome: number
  serviceCosts: number
  operatingCosts: number
  netCashflow: number
  uninsuredBuildings: number
  fireRisk: number
  educationScore: number
  healthScore: number
}

const item = (partial: Omit<CityCatalogItem, "power" | "water" | "jobs" | "population" | "capacity" | "service" | "coverage"> & Partial<Pick<CityCatalogItem, "power" | "water" | "jobs" | "population" | "capacity" | "service" | "coverage">>): CityCatalogItem => ({ power: 0, water: 0, jobs: 0, population: 0, capacity: 0, service: "none", coverage: 0, ...partial })

export const cityCatalog: CityCatalogItem[] = [
  item({kind:"residential-low",name:"Low-Density Housing",category:"Zones",zone:"residential",cost:90,size:"1 × 1",icon:"⌂",color:"peach",population:12,description:"Affordable starter homes that grow into a stable neighborhood."}),
  item({kind:"residential-medium",name:"Medium-Density Housing",category:"Zones",zone:"residential",cost:220,size:"1 × 1",icon:"⌂",color:"mint",population:30,description:"Compact family housing with stronger tax value."}),
  item({kind:"residential-high",name:"High-Density Housing",category:"Zones",zone:"residential",cost:520,size:"1 × 1",icon:"▥",color:"blue",population:65,description:"Apartments and towers for a dense city core."}),
  item({kind:"commercial-low",name:"Neighborhood Shops",category:"Zones",zone:"commercial",cost:180,size:"1 × 1",icon:"▤",color:"yellow",jobs:10,description:"Local retail that serves nearby residents."}),
  item({kind:"commercial-medium",name:"Business District",category:"Zones",zone:"commercial",cost:430,size:"1 × 1",icon:"▦",color:"gold",jobs:24,description:"Offices and shops with higher employment density."}),
  item({kind:"commercial-high",name:"Downtown Towers",category:"Zones",zone:"commercial",cost:980,size:"1 × 1",icon:"▥",color:"violet",jobs:48,description:"High-rise offices, hotels, and premium retail."}),
  item({kind:"industrial-clean",name:"Light Manufacturing",category:"Zones",zone:"industrial",cost:260,size:"1 × 1",icon:"⚙",color:"teal",jobs:18,power:4,water:3,description:"Clean factories with modest utility demand."}),
  item({kind:"industrial-dirty",name:"Heavy Industry",category:"Zones",zone:"industrial",cost:340,size:"1 × 1",icon:"♨",color:"slate",jobs:22,power:8,water:7,description:"Factories and freight hubs with pollution risk."}),
  item({kind:"industrial-tech",name:"Technology Campus",category:"Zones",zone:"industrial",cost:760,size:"1 × 1",icon:"✦",color:"cyan",jobs:38,power:6,water:3,description:"Research and advanced manufacturing jobs."}),
  item({kind:"farm",name:"Agricultural District",category:"Zones",zone:"agriculture",cost:210,size:"1 × 1",icon:"♧",color:"green",jobs:9,power:1,water:2,description:"Farms that feed residents and export goods."}),
  item({kind:"coal-plant",name:"Coal Power Plant",category:"Power",zone:"power",cost:1450,size:"1 × 1",icon:"♨",color:"charcoal",power:-90,service:"power",capacity:90,description:"Reliable baseload power with higher emissions."}),
  item({kind:"solar-farm",name:"Solar Farm",category:"Power",zone:"power",cost:1250,size:"1 × 1",icon:"☀",color:"sun",power:-55,service:"power",capacity:55,description:"Clean renewable energy for the city grid."}),
  item({kind:"nuclear-plant",name:"Nuclear Plant",category:"Power",zone:"power",cost:2400,size:"1 × 1",icon:"☢",color:"nuclear",power:-120,service:"power",capacity:120,description:"High-capacity low-carbon electricity."}),
  item({kind:"water-tower",name:"Water Tower",category:"Water & Waste",zone:"water",cost:650,size:"1 × 1",icon:"◉",color:"aqua",service:"water",capacity:55,coverage:3,description:"Stores and distributes clean municipal water."}),
  item({kind:"pump-station",name:"Pumping Station",category:"Water & Waste",zone:"water",cost:900,size:"1 × 1",icon:"⌁",color:"blue",service:"water",capacity:90,coverage:4,power:2,water:0,description:"Moves groundwater into neighborhoods."}),
  item({kind:"sewage-plant",name:"Sewage Treatment",category:"Water & Waste",zone:"sewage",cost:1200,size:"1 × 1",icon:"≈",color:"indigo",service:"sewage",capacity:70,coverage:4,power:4,description:"Treats wastewater before discharge."}),
  item({kind:"landfill",name:"Landfill",category:"Water & Waste",zone:"waste",cost:520,size:"1 × 1",icon:"▨",color:"brown",service:"waste",capacity:60,coverage:2,description:"Stores city garbage with pollution tradeoffs."}),
  item({kind:"recycling-center",name:"Recycling Center",category:"Water & Waste",zone:"waste",cost:780,size:"1 × 1",icon:"↻",color:"emerald",service:"waste",capacity:80,coverage:2,jobs:8,power:2,description:"Cleaner waste processing and recycling jobs."}),
  item({kind:"fire-station",name:"Fire Station",category:"Public Safety",zone:"fire",cost:720,size:"1 × 1",icon:"▲",color:"red",service:"fire",capacity:40,coverage:4,jobs:12,power:2,description:"Fights fires and reduces fire risk nearby."}),
  item({kind:"police-station",name:"Police Station",category:"Public Safety",zone:"police",cost:820,size:"1 × 1",icon:"✚",color:"navy",service:"police",capacity:45,coverage:4,jobs:14,power:2,description:"Lowers crime and responds to emergencies."}),
  item({kind:"hospital",name:"Hospital",category:"Health & Education",zone:"health",cost:1500,size:"1 × 1",icon:"✚",color:"rose",service:"health",capacity:60,coverage:4,jobs:20,power:5,water:5,description:"Provides healthcare and emergency response."}),
  item({kind:"school",name:"Public School",category:"Health & Education",zone:"education",cost:1050,size:"1 × 1",icon:"▤",color:"orange",service:"education",capacity:45,coverage:3,jobs:14,power:3,water:2,description:"Raises education and employment quality."}),
  item({kind:"university",name:"University",category:"Health & Education",zone:"education",cost:2100,size:"1 × 1",icon:"♛",color:"purple",service:"education",capacity:85,coverage:5,jobs:26,power:8,water:6,description:"Advanced education for a skilled workforce."}),
  item({kind:"library",name:"Library",category:"Health & Education",zone:"parks",cost:460,size:"1 × 1",icon:"❏",color:"sand",service:"parks",capacity:18,coverage:2,jobs:4,power:1,description:"A quiet civic space that raises happiness."}),
  item({kind:"museum",name:"Museum",category:"Parks & Culture",zone:"parks",cost:1350,size:"1 × 1",icon:"◈",color:"magenta",service:"parks",capacity:34,coverage:3,jobs:10,power:3,description:"Cultural landmark that attracts visitors."}),
  item({kind:"city-hall",name:"City Hall",category:"Landmarks",zone:"landmark",cost:2600,size:"1 × 1",icon:"⌂",color:"gold",service:"parks",capacity:50,coverage:5,jobs:18,power:6,water:3,description:"Civic headquarters and administrative services."}),
  item({kind:"park",name:"Neighborhood Park",category:"Parks & Culture",zone:"parks",cost:320,size:"1 × 1",icon:"♧",color:"green",service:"parks",capacity:25,coverage:2,description:"Green space that improves nearby land value."}),
  item({kind:"playground",name:"Playground",category:"Parks & Culture",zone:"parks",cost:210,size:"1 × 1",icon:"▲",color:"lime",service:"parks",capacity:15,coverage:1,description:"Small recreation space for families."}),
  item({kind:"stadium",name:"Stadium",category:"Parks & Culture",zone:"parks",cost:2900,size:"1 × 1",icon:"◉",color:"crimson",service:"parks",capacity:90,coverage:4,jobs:22,power:8,water:5,description:"Major sports venue with regional draw."}),
  item({kind:"aquarium",name:"Aquarium",category:"Parks & Culture",zone:"parks",cost:1900,size:"1 × 1",icon:"≈",color:"ocean",service:"parks",capacity:55,coverage:3,jobs:14,power:4,water:4,description:"Marine attraction and education center."}),
  item({kind:"theatre",name:"Theatre District",category:"Parks & Culture",zone:"parks",cost:1450,size:"1 × 1",icon:"♪",color:"lavender",service:"parks",capacity:40,coverage:3,jobs:11,power:3,description:"Performing arts venue for entertainment."}),
  item({kind:"eiffel-tower",name:"City Landmark Tower",category:"Landmarks",zone:"landmark",cost:3400,size:"1 × 1",icon:"♛",color:"sky",service:"parks",capacity:70,coverage:5,jobs:12,power:5,description:"Iconic skyline landmark and tourist magnet."}),
  item({kind:"tree",name:"Tree Planting",category:"Nature",zone:"parks",cost:70,size:"1 × 1",icon:"♣",color:"forest",service:"parks",capacity:4,coverage:1,description:"Adds greenery, shade, and environmental value."}),
  item({kind:"terrain",name:"Terraform",category:"Nature",zone:"parks",cost:120,size:"1 × 1",icon:"⛰",color:"earth",description:"Placeholder terrain brush for future landscape editing."}),
  item({kind:"dirt-road",name:"Dirt Road",category:"Transportation",zone:"residential",cost:30,size:"1 × 1",icon:"▰",color:"earth",description:"Low-cost road for rural access."}),
  item({kind:"avenue",name:"Avenue",category:"Transportation",zone:"residential",cost:65,size:"1 × 1",icon:"▰",color:"slate",description:"Reliable city street with stronger connectivity."}),
  item({kind:"highway",name:"Highway",category:"Transportation",zone:"residential",cost:190,size:"1 × 1",icon:"▰",color:"navy",description:"High-capacity road for regional traffic."}),
  item({kind:"rail-station",name:"Rail Station",category:"Transportation",zone:"commercial",cost:1250,size:"1 × 1",icon:"♢",color:"steel",jobs:12,power:4,water:2,description:"Passenger and freight rail connection."}),
  item({kind:"airport",name:"Regional Airport",category:"Transportation",zone:"commercial",cost:4200,size:"1 × 1",icon:"✈",color:"sky",jobs:30,power:10,water:8,description:"Connects the city to national trade."}),
  item({kind:"bus-depot",name:"Bus Depot",category:"Transportation",zone:"commercial",cost:820,size:"1 × 1",icon:"▣",color:"teal",jobs:10,power:2,description:"Public transit hub for residents."}),
  item({kind:"traffic-light",name:"Traffic Light",category:"Transportation",zone:"residential",cost:140,size:"1 × 1",icon:"◉",color:"amber",power:1,description:"Improves traffic flow at intersections."}),
]

export const categoryOrder = ["Zones", "Residential", "Commercial", "Industrial", "Power", "Water & Waste", "Public Safety", "Health & Education", "Parks & Culture", "Landmarks", "Transportation", "Nature"] as const
export const catalogByKind = new Map(cityCatalog.map((entry) => [entry.kind, entry]))

export const MAP_WIDTH = 240
export const MAP_HEIGHT = 180

export type CitySectionKind = "residential" | "commercial" | "industrial" | "civic" | "green" | "utilities"
export type CitySection = { id: string; name: string; kind: CitySectionKind; x: number; y: number; width: number; height: number; color: string; alt: string }

export const citySections: CitySection[] = [
  { id: "maple-row", name: "Maple Row", kind: "residential", x: 0, y: 0, width: 30, height: 30, color: "#f7dca6", alt: "#f2d193" },
  { id: "cedar-court", name: "Cedar Court", kind: "residential", x: 40, y: 0, width: 30, height: 30, color: "#f6e7b8", alt: "#efdc9f" },
  { id: "birch-bend", name: "Birch Bend", kind: "green", x: 80, y: 0, width: 20, height: 30, color: "#dcebc4", alt: "#cfe0ae" },
  { id: "willow-walk", name: "Willow Walk", kind: "green", x: 0, y: 40, width: 30, height: 20, color: "#d3e6b6", alt: "#c3d9a2" },
  { id: "market-square", name: "Market Square", kind: "commercial", x: 40, y: 40, width: 30, height: 20, color: "#f4d98d", alt: "#eccf74" },
  { id: "harbor-point", name: "Harbor Point", kind: "civic", x: 80, y: 40, width: 20, height: 20, color: "#cfe0ee", alt: "#bdd3e8" },
  { id: "greenfield-park", name: "Greenfield Park", kind: "green", x: 0, y: 70, width: 30, height: 20, color: "#c6df9f", alt: "#b4d18b" },
  { id: "foundry-quarter", name: "Foundry Quarter", kind: "industrial", x: 40, y: 70, width: 30, height: 20, color: "#dcc9ae", alt: "#cbb894" },
  { id: "northgate", name: "Northgate", kind: "civic", x: 80, y: 70, width: 20, height: 20, color: "#c9d6e8", alt: "#b6c8de" },
]

export function sectionAt(x: number, y: number): CitySection | undefined {
  return citySections.find((section) => x >= section.x && x < section.x + section.width && y >= section.y && y < section.y + section.height)
}

// ---- City level & locked expansion zones ----
// Level is derived from population. Zones outside the starter district stay
// locked until the city reaches the required level.

export type CityLevelTier = { level: number; populationRequired: number; title: string }

export const CITY_LEVELS: readonly CityLevelTier[] = [
  { level: 1, populationRequired: 0, title: "Hamlet" },
  { level: 2, populationRequired: 200, title: "Town" },
  { level: 3, populationRequired: 600, title: "City" },
  { level: 4, populationRequired: 1400, title: "Metropolis" },
  { level: 5, populationRequired: 3000, title: "Capital" },
] as const

export type ExpansionZone = {
  id: string
  name: string
  x: number
  y: number
  width: number
  height: number
  unlockLevel: number
  blurb: string
}

// The starter district is x 0-99, y 0-89 (the 9 named citySections above).
// Everything else on the 240x180 map is blank land gated behind these zones.
export const expansionZones: readonly ExpansionZone[] = [
  { id: "east-expansion", name: "East Expansion", x: 100, y: 0, width: 140, height: 90, unlockLevel: 2, blurb: "Open land east of the old town." },
  { id: "south-meadows", name: "South Meadows", x: 0, y: 90, width: 100, height: 90, unlockLevel: 3, blurb: "Rolling meadows south of Maple Row." },
  { id: "south-ridge", name: "South Ridge", x: 100, y: 90, width: 140, height: 90, unlockLevel: 4, blurb: "High ground with room for a second downtown." },
] as const

export function cityLevelForPopulation(population: number): number {
  let level = 1
  for (const tier of CITY_LEVELS) if (population >= tier.populationRequired) level = tier.level
  return level
}

export function populationForLevel(level: number): number {
  const tier = CITY_LEVELS.find((entry) => entry.level === level)
  return tier?.populationRequired ?? 0
}

export function expansionZoneAt(x: number, y: number): ExpansionZone | undefined {
  return expansionZones.find((zone) => x >= zone.x && x < zone.x + zone.width && y >= zone.y && y < zone.y + zone.height)
}

export function isTileLocked(x: number, y: number, cityLevel: number): boolean {
  const zone = expansionZoneAt(x, y)
  return Boolean(zone && cityLevel < zone.unlockLevel)
}

export function zoneCenter(zone: ExpansionZone): { x: number; y: number } {
  return { x: zone.x + Math.floor(zone.width / 2), y: zone.y + Math.floor(zone.height / 2) }
}

export function requiresRoadAccess(kind: BuildingKind): boolean {
  return catalogByKind.get(kind)?.category === "Zones"
}

export function initialCityObjects(): CityObject[] {
  return []
}

export function createCityObject(kind: BuildingKind, x: number, y: number, id = Date.now() + Math.floor(Math.random() * 1000)): CityObject {
  const design = catalogByKind.get(kind) ?? cityCatalog[0]
  return { id, kind, x, y, name: design.name, level: 1, operating: true, coverage: design.coverage, population: design.population, jobs: design.jobs, capacity: design.capacity, service: design.service, powerUse: design.power, waterUse: design.water, happiness: 72 }
}

export function canPlaceAt(objects: CityObject[], kind: BuildingKind, x: number, y: number, cityLevel = Number.MAX_SAFE_INTEGER): boolean {
  if (isTileLocked(x, y, cityLevel)) return false
  if (objects.some((object) => object.x === x && object.y === y)) return false
  if (!requiresRoadAccess(kind)) return true
  return [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => objects.some((object) => isRoadKind(object.kind) && object.x === x + dx && object.y === y + dy))
}

export function simulateCity(objects: CityObject[], taxRate = 8): SimulationSnapshot {
  const active = objects.filter((object) => object.operating)
  const population = active.reduce((sum, object) => sum + object.population * object.level, 0)
  const jobs = active.reduce((sum, object) => sum + object.jobs * object.level, 0)
  const powerDemand = active.reduce((sum, object) => sum + Math.max(0, object.powerUse) * object.level, 0)
  const powerSupply = active.reduce((sum, object) => sum + Math.max(0, -object.powerUse) * object.level, 0)
  const waterDemand = active.reduce((sum, object) => sum + Math.max(0, object.waterUse) * object.level, 0)
  const waterSupply = active.reduce((sum, object) => sum + (object.service === "water" ? object.capacity * object.level : 0), 0)
  const sewageDemand = Math.max(0, population * 0.08 + jobs * 0.04)
  const sewageCapacity = active.reduce((sum, object) => sum + (object.service === "sewage" ? object.capacity * object.level : 0), 0)
  const wasteDemand = Math.max(0, population * 0.05 + jobs * 0.03)
  const wasteCapacity = active.reduce((sum, object) => sum + (object.service === "waste" ? object.capacity * object.level : 0), 0)
  const serviceCoverage = (service: CityObject["service"]) => active.some((object) => object.service === service)
  const insured = serviceCoverage("fire") && serviceCoverage("police") && serviceCoverage("health")
  const powerRatio = powerSupply > 0 ? Math.min(1, powerSupply / Math.max(1, powerDemand)) : 0
  const waterRatio = waterSupply > 0 ? Math.min(1, waterSupply / Math.max(1, waterDemand)) : 0
  const sewageRatio = sewageCapacity > 0 ? Math.min(1, sewageCapacity / Math.max(1, sewageDemand)) : 0
  const wasteRatio = wasteCapacity > 0 ? Math.min(1, wasteCapacity / Math.max(1, wasteDemand)) : 0
  const utilityHealth = (powerRatio + waterRatio + sewageRatio + wasteRatio) / 4
  const services = (serviceCoverage("fire") ? 1 : 0) + (serviceCoverage("police") ? 1 : 0) + (serviceCoverage("health") ? 1 : 0) + (serviceCoverage("education") ? 1 : 0) + (serviceCoverage("parks") ? 1 : 0)
  const happiness = Math.round(Math.min(99, Math.max(18, utilityHealth * 42 + services * 9 + taxRate * 0.8)))
  const crime = Math.max(0, Math.min(100, 72 - (serviceCoverage("police") ? 38 : 0) - (serviceCoverage("parks") ? 8 : 0) + Math.max(0, taxRate - 8) * 2))
  const pollution = Math.round(Math.min(100, active.reduce((sum, object) => sum + (object.kind.includes("dirty") || object.kind.includes("coal") || object.kind.includes("landfill") ? 9 : object.kind.includes("solar") || object.kind.includes("recycling") || object.kind === "tree" ? -3 : 0), 0) + 18))
  const traffic = Math.round(Math.min(100, Math.max(12, jobs * 0.9 - (serviceCoverage("parks") ? 8 : 0) - objects.filter((object) => object.kind === "traffic-light").length * 5)))
  const landValue = Math.round(Math.min(100, 42 + happiness * 0.32 + (serviceCoverage("parks") ? 10 : 0) + (serviceCoverage("education") ? 7 : 0) - pollution * 0.18))
  const taxIncome = Math.round((population * taxRate * 0.09) + (jobs * taxRate * 0.06))
  const serviceCosts = active.reduce((sum, object) => sum + (object.service !== "none" ? 18 * object.level : 0), 0)
  const operatingCosts = active.reduce((sum, object) => sum + (isRoadKind(object.kind) ? 0 : object.level * (object.service === "none" ? 8 : 14)), 0)
  const educationScore = Math.min(100, active.reduce((sum, object) => sum + (object.service === "education" ? object.capacity * object.level : 0), 0) * 1.2)
  const healthScore = Math.min(100, active.reduce((sum, object) => sum + (object.service === "health" ? object.capacity * object.level : 0), 0) * 1.4)
  const residentialDemand = Math.max(0, Math.round(50 + happiness * 0.4 - landValue * 0.12 - (powerRatio < 0.8 ? 18 : 0)))
  const commercialDemand = Math.max(0, Math.round(35 + jobs * 0.25 - traffic * 0.15))
  const industrialDemand = Math.max(0, Math.round(30 + waterRatio * 30 + powerRatio * 20 - pollution * 0.12))
  return { population, jobs, powerDemand, powerSupply, waterDemand, waterSupply, sewageDemand, sewageCapacity, wasteDemand, wasteCapacity, residentialDemand, commercialDemand, industrialDemand, happiness, crime, pollution, traffic, landValue, taxIncome, serviceCosts, operatingCosts, netCashflow: taxIncome - serviceCosts - operatingCosts, uninsuredBuildings: insured ? 0 : active.filter((object) => !["power","water","sewage","waste","fire","police","health","education","parks","none"].includes(object.service)).length, fireRisk: Math.max(0, Math.round(70 - (serviceCoverage("fire") ? 45 : 0) - pollution * 0.15)), educationScore, healthScore }
}
