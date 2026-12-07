import { context, settings } from "@devvit/web/server"
import { COMMUNITY_CITY_ID } from "../shared/community"
import type { CityState } from "../game/types"
import { simulate } from "../game/engine"

/**
 * Public snapshot published to the Mayor's World shared service.
 *
 * ALLOWLIST — only these fields leave the installation. No wallets, member
 * records, sessions, inventories of special items, ledger entries, or any
 * per-player data. The shared service additionally rejects non-allowlisted
 * keys, so this is defence in depth.
 */

export const GLOBAL_SNAPSHOT_SCHEMA_VERSION = 1

const MAX_BUILDINGS = 2000
const MAX_ACTIVITY = 50
const MAX_MILESTONES = 100

function publicBuilding(b: CityState["buildings"][number]) {
  return {
    id: b.id,
    type: b.type,
    x: b.x,
    y: b.y,
    level: b.level ?? 1,
    rotation: b.rotation ?? 0,
  }
}

/** Recent community activity, already public in the local feed. */
function publicActivity(entries: { at: number; kind: string; summary: string }[]) {
  return entries.slice(-MAX_ACTIVITY).map((e) => ({ at: e.at, kind: e.kind, summary: e.summary }))
}

export function buildGlobalSnapshot(
  state: CityState,
  opts: { cityName: string; category?: string; activity?: { at: number; kind: string; summary: string }[] },
): Record<string, unknown> {
  const stats = simulate(state)
  const buildings = state.buildings.slice(0, MAX_BUILDINGS).map(publicBuilding)

  // Milestones: derived only from public progression state.
  const milestones: string[] = []
  if (state.level >= 5) milestones.push(`level_${Math.floor(state.level / 5) * 5}`)
  for (const [id, progress] of Object.entries(state.achievements ?? {})) {
    const p = progress as { claimedTiers?: number[] }
    if ((p.claimedTiers ?? []).length > 0) milestones.push(`achievement:${id}`)
  }

  return {
    schemaVersion: GLOBAL_SNAPSHOT_SCHEMA_VERSION,
    cityName: opts.cityName.slice(0, 100),
    level: Math.floor(state.level),
    population: Math.floor(stats.population),
    happiness: Math.round(stats.happiness),
    specialisation: state.economicFocus ?? null,
    category: opts.category ?? null,
    stats: {
      buildingCount: state.buildings.length,
      roadCount: state.buildings.filter((b) => b.type.startsWith("road_")).length,
      unlockedPlots: state.unlockedPlots.length,
      achievementsUnlocked: milestones.filter((m) => m.startsWith("achievement:")).length,
    },
    buildings,
    milestones: milestones.slice(0, MAX_MILESTONES),
    activity: publicActivity(opts.activity ?? []),
  }
}

/** Loads the local COMMUNITY_CITY_ID shared city and builds its snapshot. */
export async function buildCommunitySnapshot(now: number = Date.now()) {
  const { loadCity } = await import("./cities")
  const { getActivity } = await import("./community")
  const loaded = await loadCity(COMMUNITY_CITY_ID)
  if (!loaded.ok) return null
  const activity = await getActivity(50).catch(() => [])
  const subredditName = safeSubredditName()
  return buildGlobalSnapshot(loaded.city.state, {
    cityName: subredditName,
    category: undefined,
    activity: activity.map((a) => ({ at: a.at, kind: a.kind, summary: a.summary })),
  })
}

function safeSubredditName(): string {
  try {
    return context.subredditName ?? "Community City"
  } catch {
    return "Community City"
  }
}

export async function globalSettingsConfigured(): Promise<boolean> {
  try {
    return Boolean((await settings.get("mayors_world_api_url")) && (await settings.get("mayors_world_secret")))
  } catch {
    return false
  }
}
