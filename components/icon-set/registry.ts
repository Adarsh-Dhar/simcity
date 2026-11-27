/**
 * Original icon set registry (Requirement 23.1).
 *
 * Every icon is generated from vector primitives defined in this file. No
 * external artwork is used. An icon's look is a pure function of its id, so the
 * set is deterministic and each id maps to one distinct drawing.
 */
import {
  BUILDINGS,
  ITEM_IDS,
  MATERIAL_IDS,
  RESOURCES,
  SERVICE_NETWORK_IDS,
  SPECIAL_ITEM_IDS,
} from "@/lib/game/config"

export const ICON_SIZES = [32, 64] as const
export type IconSize = (typeof ICON_SIZES)[number]

export type IconKind = "currency" | "token" | "resource" | "material" | "item" | "special" | "building" | "service"

export type FrameShape = "circle" | "hexagon" | "square" | "diamond" | "shield" | "octagon" | "house" | "tile"
export type MarkShape = "dot" | "triangle" | "square" | "cross" | "bars" | "chevrons" | "ring" | "wave"

export interface IconSpec {
  /** Unique id, `<kind>.<name>`. */
  id: string
  kind: IconKind
  /** Accessible name announced by assistive technology. */
  label: string
  frame: FrameShape
  mark: MarkShape
  /** Frame hue 0-359; the mark colour is derived from it. */
  hue: number
  /** Number of small pips (0-3) along the bottom edge; disambiguates look-alikes. */
  pips: number
}

export const FRAME_BY_KIND: Record<IconKind, FrameShape> = {
  currency: "circle",
  token: "hexagon",
  resource: "tile",
  material: "diamond",
  item: "square",
  special: "octagon",
  building: "house",
  service: "shield",
}

export const MARK_SHAPES: readonly MarkShape[] = [
  "dot",
  "triangle",
  "square",
  "cross",
  "bars",
  "chevrons",
  "ring",
  "wave",
]

function fnv1a(text: string, seed = 0x811c9dc5): number {
  let h = seed >>> 0
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i)
    h = Math.imul(h, 0x01000193) >>> 0
  }
  return h >>> 0
}

function humanize(id: string): string {
  const words = id.replace(/([a-z])([A-Z])/g, "$1 $2").replace(/[_-]+/g, " ").trim()
  return words.replace(/\b\w/g, (c) => c.toUpperCase())
}

interface Seed {
  kind: IconKind
  name: string
  label: string
}

function seeds(): Seed[] {
  const out: Seed[] = []
  const add = (kind: IconKind, name: string, label = humanize(name)) => out.push({ kind, name, label })

  add("currency", "simoleons", "Simoleons")
  add("currency", "cityCash", "SimCash")
  add("currency", "neoSimoleons", "NeoSimoleons")
  add("currency", "neoCredits", "Neo Credits")
  add("currency", "vuPoints", "Vu Points")
  add("token", "railToken", "Rail Token")
  add("token", "festivalToken", "Festival Token")
  add("token", "contestToken", "Contest Token")
  add("token", "passToken", "Mayor's Pass Token")
  add("token", "vipPoints", "VIP Points")

  for (const id of RESOURCES) add("resource", id)
  for (const id of MATERIAL_IDS) add("material", id)
  for (const id of ITEM_IDS) add("item", id)
  for (const id of SPECIAL_ITEM_IDS) add("special", id)
  for (const id of SERVICE_NETWORK_IDS) add("service", id, `${humanize(id)} service`)
  for (const b of BUILDINGS) add("building", b.id, b.name)
  return out
}

function buildRegistry(): readonly IconSpec[] {
  const taken = new Set<string>()
  const specs: IconSpec[] = []
  const seen = new Set<string>()
  for (const s of seeds()) {
    const id = `${s.kind}.${s.name}`
    if (seen.has(id)) continue
    seen.add(id)
    // Probe until the drawing differs from every earlier icon of the same kind.
    for (let attempt = 0; ; attempt++) {
      const h = fnv1a(id, 0x811c9dc5 + attempt)
      const spec: IconSpec = {
        id,
        kind: s.kind,
        label: s.label,
        frame: FRAME_BY_KIND[s.kind],
        mark: MARK_SHAPES[h % MARK_SHAPES.length],
        hue: Math.floor(h / 8) % 360,
        pips: Math.floor(h / 2880) % 4,
      }
      const key = `${spec.frame}|${spec.mark}|${spec.hue}|${spec.pips}`
      if (!taken.has(key)) {
        taken.add(key)
        specs.push(spec)
        break
      }
    }
  }
  return specs
}

export const ICON_SET: readonly IconSpec[] = buildRegistry()
export const ICON_IDS: readonly string[] = ICON_SET.map((i) => i.id)

const BY_ID: ReadonlyMap<string, IconSpec> = new Map(ICON_SET.map((i) => [i.id, i]))

export function getIconSpec(id: string): IconSpec | undefined {
  return BY_ID.get(id)
}

export function hasIcon(id: string): boolean {
  return BY_ID.has(id)
}

/** Ids from `ids` that are not in the icon set (for panel checks, Requirement 23.8). */
export function missingIconIds(ids: readonly string[]): string[] {
  return ids.filter((id) => !BY_ID.has(id))
}

/** Icon id helpers for callers that hold a raw game id. */
export const iconId = {
  currency: (name: string) => `currency.${name}`,
  token: (name: string) => `token.${name}`,
  resource: (name: string) => `resource.${name}`,
  material: (name: string) => `material.${name}`,
  item: (name: string) => `item.${name}`,
  special: (name: string) => `special.${name}`,
  building: (name: string) => `building.${name}`,
  service: (name: string) => `service.${name}`,
}
