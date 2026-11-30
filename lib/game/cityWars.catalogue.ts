// City Wars Disaster Card roster (community reference pack buildit-supplemental-2026-11-30/city_wars/disaster_cards.csv).
//
// Data only: names, size class, rarity and reported target counts. The pack explicitly
// forbids inventing energy costs, War Supply requirements, damage points or War Point
// values — those fields are absent here until in-game captures supply them. The active
// combat cards remain DISASTER_CARDS in tuning.ts; this roster is the reported live
// catalogue for mapping and future captures.

export type WarCardClassSize = "S" | "M" | "L" | "XL" | "XXL" | "A+"
export type WarCardRarity = "common" | "rare" | "legendary" | "unknown"

export interface WarCardRosterEntry {
  id: string
  name: string
  classSize: WarCardClassSize
  rarity: WarCardRarity
  /** Reported target description (free text from the community table). */
  reportedTarget: string
}

/** The 24 reported Disaster Cards. community_reference; runtime_eligible false in the pack. */
export const CITY_WARS_CARD_ROSTER: readonly WarCardRosterEntry[] = [
  { id: "comic-hand", name: "Comic Hand", classSize: "S", rarity: "common", reportedTarget: "up to 1" },
  { id: "shrink-ray", name: "Shrink Ray", classSize: "S", rarity: "rare", reportedTarget: "3" },
  { id: "giant-rock-monster", name: "Giant Rock Monster", classSize: "S", rarity: "rare", reportedTarget: "2" },
  { id: "not-in-kansas", name: "Not In Kansas", classSize: "S", rarity: "legendary", reportedTarget: "3" },
  { id: "magnetism", name: "Magnetism", classSize: "M", rarity: "common", reportedTarget: "3" },
  { id: "tentacle-vortex", name: "Tentacle Vortex", classSize: "M", rarity: "common", reportedTarget: "2" },
  { id: "flying-vu-robot", name: "Flying Vu Robot", classSize: "M", rarity: "rare", reportedTarget: "4" },
  { id: "disco-twister", name: "Disco Twister", classSize: "M", rarity: "legendary", reportedTarget: "6" },
  { id: "plant-monster", name: "Plant Monster", classSize: "L", rarity: "common", reportedTarget: "4" },
  { id: "blizzaster", name: "Blizzaster", classSize: "L", rarity: "rare", reportedTarget: "6" },
  { id: "fishaster", name: "Fishaster", classSize: "L", rarity: "rare", reportedTarget: "7" },
  { id: "ancient-curse", name: "Ancient Curse", classSize: "L", rarity: "legendary", reportedTarget: "8" },
  { id: "hands-of-doom", name: "Hands Of Doom", classSize: "XL", rarity: "common", reportedTarget: "8" },
  { id: "16-tons", name: "16 Tons", classSize: "XL", rarity: "common", reportedTarget: "6" },
  { id: "spiders", name: "Spiders", classSize: "XL", rarity: "rare", reportedTarget: "9" },
  { id: "dance-shoes", name: "Dance Shoes", classSize: "XL", rarity: "legendary", reportedTarget: "10" },
  { id: "building-portal", name: "Building Portal", classSize: "XXL", rarity: "common", reportedTarget: "8" },
  { id: "b-movie-monster", name: "B Movie Monster", classSize: "XXL", rarity: "legendary", reportedTarget: "10" },
  { id: "hissy-fit", name: "Hissy Fit", classSize: "XXL", rarity: "rare", reportedTarget: "8" },
  { id: "mellow-bellow", name: "Mellow Bellow", classSize: "XXL", rarity: "rare", reportedTarget: "11" },
  { id: "doomsday-quack", name: "Doomsday Quack", classSize: "A+", rarity: "unknown", reportedTarget: "all enemy cities" },
  { id: "electric-deity", name: "Electric Deity", classSize: "A+", rarity: "unknown", reportedTarget: "3 neighboring enemy cities" },
  { id: "shield-buster", name: "Shield Buster", classSize: "A+", rarity: "unknown", reportedTarget: "removes shielded status" },
  { id: "zest-from-above", name: "Zest From Above", classSize: "A+", rarity: "unknown", reportedTarget: "random 4 to 12" },
]
