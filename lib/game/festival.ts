// Festival of Lights content as data (gap-closure Req 14.8). Original names; costs are unsourced placeholders.
// Weekly Assignment templates live in contest.ts (FESTIVAL_OF_LIGHTS_ASSIGNMENTS).
// These definitions are not yet part of BUILDINGS, so they do not appear in the Build_Menu.

import type { BuildingDef } from "./config"

/** Upgradeable shore building. */
export const FESTIVAL_SHORE_BUILDING: BuildingDef & { maxLevel: number } = {
  id: "lantern_pier",
  name: "Lantern Pier",
  category: "park",
  width: 4,
  height: 2,
  cost: { coins: 4000 },
  buildSeconds: 1200,
  unlockLevel: 10,
  maxLevel: 3,
}

/** Small canal landscape item. */
export const FESTIVAL_CANAL_ITEM: BuildingDef = {
  id: "glimmer_canal",
  name: "Glimmer Canal",
  category: "park",
  width: 2,
  height: 2,
  cost: { coins: 500 },
  buildSeconds: 60,
  unlockLevel: 10,
}

/** Light-themed buildings. */
export const FESTIVAL_LIGHT_BUILDINGS: readonly BuildingDef[] = [
  { id: "lantern_garden", name: "Lantern Garden", category: "park", width: 2, height: 2, cost: { coins: 1500 }, buildSeconds: 300, unlockLevel: 10 },
  { id: "aurora_pavilion", name: "Aurora Pavilion", category: "park", width: 4, height: 4, cost: { coins: 5000 }, buildSeconds: 1500, unlockLevel: 12 },
  { id: "beacon_arch", name: "Beacon Arch", category: "park", width: 2, height: 2, cost: { coins: 2500 }, buildSeconds: 600, unlockLevel: 11 },
]
