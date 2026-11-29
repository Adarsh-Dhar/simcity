// Epic Projects (Epic Projects rebuild). Pure state transitions; data lives in
// epicProjects.catalogue.ts.
//
// Model (EA Help "Epic Projects" + SimCity BuildIt wiki, retrieved 2026-11-29):
// the Department of Epic Projects unlocks at level 16; at level 24 a winged
// helmet can be placed on a fully upgraded residential zone covered by an
// Epic-capable Specialization. Starting a project costs Simoleons (1,000 the
// first time per Specialization, more after), runs at most 24 hours, and lets
// the covering Specialization buildings offer Epic Tasks that pay Epic
// Points. Turtle/Llama/Cheetah tiers (40/100/200 points) decide the Speed-Up
// Token Part type the finished Epic Building produces daily (+31% population).
// One project at a time; a cooldown follows each project.
//
// Every function returns an ActionResult, honours the Idempotency_Key and
// rejects without changing the city.
import { ITEM_IDS, SPECIAL_ITEMS, type SpecializationBuildingDef } from "./config"
import { addSpecialItem, duplicateAction, spendCurrency, withIdempotencyKey } from "./engine"
import { residentialDefinition, residentialDefinitionForType } from "./residential.catalogue"
import { coveringSpecializationBuildings } from "./specializations"
import {
  EPIC_CAPABLE_SPECIALIZATIONS,
  EPIC_COOLDOWN_MS,
  EPIC_FIRST_START_COST,
  EPIC_HAT_MOVE_COST_EARLY,
  EPIC_HAT_MOVE_COST_LATE,
  EPIC_HAT_MOVE_FULL_PRICE_MOVES,
  EPIC_POPULATION_MULTIPLIER,
  EPIC_PROJECT_DURATION_MS,
  EPIC_PROJECT_UNLOCK_LEVEL,
  EPIC_REPEAT_START_COST_STEP,
  EPIC_TASK_POINTS_MAX,
  EPIC_TASK_POINTS_MIN,
  EPIC_TASK_QTY_MAX,
  EPIC_TASK_QTY_MIN,
  EPIC_TASKS_PER_BUILDING,
  EPIC_TIERS,
  EPIC_TOKEN_PERIOD_MS,
  type EpicCapableSpecializationId,
} from "./epicProjects.catalogue"
import type {
  ActionResult,
  Building,
  CityState,
  EpicProjectState,
  EpicTask,
  LedgerEntry,
  LedgerResource,
  PlacementError,
  StorableId,
} from "./types"

export * from "./epicProjects.catalogue"

const LEDGER_LIMIT = 300

function fail(code: PlacementError["code"], message: string, extra: Partial<PlacementError> = {}): ActionResult {
  return { ok: false, error: { code, message, ...extra } }
}

function err(code: PlacementError["code"], message: string): PlacementError {
  return { code, message }
}

function withEntry(state: CityState, entry: LedgerEntry): CityState {
  return { ...state, ledger: [...state.ledger, entry].slice(-LEDGER_LIMIT) }
}

// ---------------------------------------------------------------------------
// eligibility
// ---------------------------------------------------------------------------

/** Building id of the Department of Epic Projects (placed in BUILDINGS). */
export const EPIC_DEPARTMENT_BUILDING_ID = "epic_department"

/** True when a finished Department of Epic Projects stands in the city. */
export function epicDepartmentBuilt(city: Pick<CityState, "buildings">): boolean {
  return city.buildings.some((b) => b.type === EPIC_DEPARTMENT_BUILDING_ID && b.status === "active")
}

/** Residential definition id of a zone building, or undefined for non-zones. */
function zoneTierOf(b: Building): string | undefined {
  if (b.tier && residentialDefinition(b.tier)) return b.tier
  const byType = residentialDefinitionForType(b.type)
  return byType && (b.plan !== undefined || b.residents !== undefined) ? byType.id : undefined
}

/**
 * A "regular fully upgraded residential zone": a residential zone with no
 * active plan, no pending upgrade, no damage and every evolution stage of its
 * definition complete. Approximation — the exact in-game definition is unsourced.
 */
export function isEpicEligibleZone(b: Building): boolean {
  if (b.epic) return false
  if (b.status !== "active" || b.abandoned || b.plan || b.pendingLevel !== undefined || b.damage) return false
  if (b.residents === undefined) return false
  const defId = zoneTierOf(b)
  if (!defId) return false
  const stageCount = residentialDefinition(defId)!.stages.length
  return (b.evolutionStage ?? 0) >= stageCount - 1
}

export interface EpicEligibleTarget {
  buildingId: string
  /** Epic-capable Specialization ids whose operational buildings cover the zone. */
  specializationIds: EpicCapableSpecializationId[]
}

const CAPABLE = new Set<string>(EPIC_CAPABLE_SPECIALIZATIONS)

/**
 * Residential zones that can host an Epic Project right now: fully upgraded,
 * not already Epic, and covered by at least one operational Epic-capable
 * Specialization building.
 */
export function epicEligibleTargets(city: CityState): EpicEligibleTarget[] {
  const out: EpicEligibleTarget[] = []
  for (const b of city.buildings) {
    if (!isEpicEligibleZone(b)) continue
    const covering = coveringSpecializationBuildings(b, city.buildings)
    const ids = [...new Set(covering.filter((c) => CAPABLE.has(c.spec.id)).map((c) => c.spec.id as EpicCapableSpecializationId))]
    if (ids.length > 0) out.push({ buildingId: b.id, specializationIds: ids })
  }
  return out
}

// ---------------------------------------------------------------------------
// hat selection (relocation fee)
// ---------------------------------------------------------------------------

/** Simoleons charged to move the helmet onto a different target. */
export function epicHatMoveCost(moves: number): number {
  return moves < EPIC_HAT_MOVE_FULL_PRICE_MOVES ? EPIC_HAT_MOVE_COST_EARLY : EPIC_HAT_MOVE_COST_LATE
}

/**
 * Places or moves the winged helmet onto `buildingId` under `specializationId`.
 * The first selection is free; each relocation charges `epicHatMoveCost`.
 * The move counter resets when an Epic Project completes.
 */
export function selectEpicTarget(
  city: CityState,
  buildingId: string,
  specializationId: string,
  now = Date.now(),
  idempotencyKey?: string,
): ActionResult {
  const duplicate = duplicateAction(city, idempotencyKey)
  if (duplicate) return duplicate
  if (!CAPABLE.has(specializationId)) return fail("invalid_state", "That Specialization cannot host Epic Projects.")
  const target = city.buildings.find((b) => b.id === buildingId)
  if (!target) return fail("not_found", "Building not found.")
  if (!isEpicEligibleZone(target)) {
    return fail("invalid_state", "The helmet only lands on a fully upgraded residential zone.")
  }
  const covering = coveringSpecializationBuildings(target, city.buildings)
  if (!covering.some((c) => c.spec.id === specializationId)) {
    return fail("invalid_state", "That Specialization does not cover the zone.")
  }
  const prev = city.epic?.selection
  if (prev && prev.buildingId === buildingId && prev.specializationId === specializationId) {
    return { ok: true, state: city }
  }
  const moves = prev ? prev.moves + 1 : 0
  const cost = prev ? epicHatMoveCost(prev.moves) : 0
  let state = city
  if (cost > 0) {
    const spent = spendCurrency(city, "simoleons", cost, "construction_cost", "Moved the Epic Project helmet", now, idempotencyKey)
    if (!spent.ok) return { ok: false, error: spent.error }
    state = spent.state
  }
  state = {
    ...state,
    epic: { ...(state.epic ?? {}), selection: { buildingId, specializationId, moves } },
  }
  return { ok: true, state: withIdempotencyKey(state, idempotencyKey) }
}

// ---------------------------------------------------------------------------
// project lifecycle
// ---------------------------------------------------------------------------

function activeProject(city: CityState): EpicProjectState | undefined {
  const p = city.epic?.project
  return p && p.upgradedAt === undefined ? p : undefined
}

/** Simoleons to start a project in `specializationId` given past starts. */
export function epicStartCost(specializationStarts: Readonly<Record<string, number>>, specializationId: string): number {
  const starts = specializationStarts[specializationId] ?? 0
  return starts === 0 ? EPIC_FIRST_START_COST : EPIC_FIRST_START_COST + EPIC_REPEAT_START_COST_STEP * starts
}

// Deterministic 32-bit hash + PRNG (same approach as residential.catalogue).
function hashSeed(key: string): number {
  let h = 2166136261 >>> 0
  for (let i = 0; i < key.length; i++) {
    h ^= key.charCodeAt(i)
    h = Math.imul(h, 16777619) >>> 0
  }
  return h >>> 0
}
function mulberry32(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** Epic Points a task pays: derived from the offering building's cost (approximation). */
export function epicTaskPoints(def: SpecializationBuildingDef): number {
  const raw = Math.round(def.cost / 5000)
  return Math.min(EPIC_TASK_POINTS_MAX, Math.max(EPIC_TASK_POINTS_MIN, raw))
}

/** Storable, non-special, non-OMEGA items Epic Tasks may ask for. */
const EPIC_TASK_ITEM_POOL: readonly StorableId[] = ITEM_IDS.filter(
  (id) => !String(id).startsWith("omega"),
)

/**
 * Generate the Epic Tasks offered by the Epic-capable Specialization
 * buildings covering `zone`. Deterministic per (zone, specialization,
 * startedAt) so saves replay identically. Quantities and points are
 * approximations pending in-game capture.
 */
export function generateEpicTasks(
  zone: Building,
  buildings: readonly Building[],
  specializationId: string,
  startedAt: number,
): EpicTask[] {
  const covering = coveringSpecializationBuildings(zone, buildings).filter((c) => c.spec.id === specializationId)
  const rand = mulberry32(hashSeed(`${zone.id}:${specializationId}:${startedAt}`))
  const tasks: EpicTask[] = []
  let n = 0
  for (const { b, def } of covering) {
    for (let i = 0; i < EPIC_TASKS_PER_BUILDING; i++) {
      const itemId = EPIC_TASK_ITEM_POOL[Math.floor(rand() * EPIC_TASK_ITEM_POOL.length)]
      tasks.push({
        id: `epic-task-${zone.id}-${n++}`,
        buildingId: b.id,
        specializationId,
        itemId,
        quantity: EPIC_TASK_QTY_MIN + Math.floor(rand() * (EPIC_TASK_QTY_MAX - EPIC_TASK_QTY_MIN + 1)),
        points: epicTaskPoints(def),
      })
    }
  }
  return tasks
}

/** Tier index (0-3) reached at `points`. */
export function epicTierForPoints(points: number): number {
  let tier = 0
  for (let i = 0; i < EPIC_TIERS.length; i++) {
    if (points >= EPIC_TIERS[i].pointsRequired) tier = i + 1
  }
  return tier
}

/**
 * Starts an Epic Project on `buildingId` sponsored by `specializationId`.
 * Requires the Department of Epic Projects, city level 24, no active project,
 * no running cooldown, an eligible zone and coverage by the chosen
 * Specialization. Charges the per-Specialization start cost.
 */
export function startEpicProject(
  city: CityState,
  buildingId: string,
  specializationId: string,
  now = Date.now(),
  idempotencyKey?: string,
): ActionResult {
  const duplicate = duplicateAction(city, idempotencyKey)
  if (duplicate) return duplicate
  if (!epicDepartmentBuilt(city)) {
    return fail("locked", "Build the Department of Epic Projects first.")
  }
  if (city.level < EPIC_PROJECT_UNLOCK_LEVEL) {
    return fail("locked", `Epic Projects unlock at city level ${EPIC_PROJECT_UNLOCK_LEVEL}.`, {
      details: { requiredLevel: EPIC_PROJECT_UNLOCK_LEVEL, currentLevel: city.level },
    })
  }
  if (activeProject(city)) return fail("invalid_state", "An Epic Project is already running.")
  const cooldownUntil = city.epic?.cooldownUntil ?? 0
  if (now < cooldownUntil) {
    return fail("invalid_state", "The city is still on Epic Project cooldown.", {
      details: { cooldownUntil },
    })
  }
  if (!CAPABLE.has(specializationId)) return fail("invalid_state", "That Specialization cannot host Epic Projects.")
  const target = city.buildings.find((b) => b.id === buildingId)
  if (!target) return fail("not_found", "Building not found.")
  if (!isEpicEligibleZone(target)) {
    return fail("invalid_state", "Epic Projects need a fully upgraded residential zone.")
  }
  const covering = coveringSpecializationBuildings(target, city.buildings)
  if (!covering.some((c) => c.spec.id === specializationId)) {
    return fail("invalid_state", "That Specialization does not cover the zone.")
  }

  const starts = city.epic?.specializationStarts ?? {}
  const cost = epicStartCost(starts, specializationId)
  const spent = spendCurrency(city, "simoleons", cost, "construction_cost", `Started an Epic Project (${specializationId})`, now, idempotencyKey)
  if (!spent.ok) return { ok: false, error: spent.error }

  const project: EpicProjectState = {
    buildingId,
    specializationId,
    startedAt: now,
    endsAt: now + EPIC_PROJECT_DURATION_MS,
    points: 0,
    tier: 0,
    tasks: generateEpicTasks(target, city.buildings, specializationId, now),
  }
  const state: CityState = {
    ...spent.state,
    epic: {
      ...(spent.state.epic ?? {}),
      project,
      specializationStarts: { ...starts, [specializationId]: (starts[specializationId] ?? 0) + 1 },
    },
  }
  return { ok: true, state: withIdempotencyKey(state, idempotencyKey) }
}

/**
 * Completes one Epic Task: deducts the requested item quantity from the
 * Inventory and awards the task's Epic Points. Reaching the Cheetah tier
 * finishes the project early.
 */
export function completeEpicTask(
  city: CityState,
  taskId: string,
  now = Date.now(),
  idempotencyKey?: string,
): ActionResult {
  const duplicate = duplicateAction(city, idempotencyKey)
  if (duplicate) return duplicate
  const project = activeProject(city)
  if (!project) return fail("invalid_state", "No Epic Project is running.")
  if (project.finishedAt !== undefined || now >= project.endsAt) {
    return fail("invalid_state", "The Epic Project has ended.")
  }
  const task = project.tasks.find((t) => t.id === taskId)
  if (!task) return fail("not_found", "Epic Task not found.")
  if (task.completedAt !== undefined) return fail("invalid_state", "That Epic Task is already done.")
  const itemId = task.itemId as keyof CityState["inventory"]
  const held = city.inventory[itemId] ?? 0
  if (held < task.quantity) {
    return fail("unaffordable", "Not enough materials.", { details: { shortfall: task.quantity - held } })
  }

  const points = project.points + task.points
  const tier = epicTierForPoints(points)
  const finishedAt = tier >= EPIC_TIERS.length ? now : project.finishedAt
  const nextProject: EpicProjectState = {
    ...project,
    points,
    tier,
    finishedAt,
    tasks: project.tasks.map((t) => (t.id === taskId ? { ...t, completedAt: now } : t)),
  }
  const state: CityState = {
    ...city,
    inventory: { ...city.inventory, [itemId]: held - task.quantity },
    epic: { ...(city.epic ?? {}), project: nextProject },
  }
  const entry: LedgerEntry = {
    id: `led-epic-${now.toString(36)}-${(city.ledger.length + 1).toString(36)}`,
    at: now,
    kind: "production_input",
    resource: task.itemId as LedgerResource,
    delta: -task.quantity,
    reason: `Epic Task ${taskId}`,
    balance: held - task.quantity,
    idempotencyKey,
  }
  return { ok: true, state: withIdempotencyKey(withEntry(state, entry), idempotencyKey) }
}

/**
 * Settle hook: ends projects whose 24-hour timer ran out and accrues daily
 * Speed-Up Token Parts on every Epic Building. Called from engine `settle`.
 */
export function settleEpic(city: CityState, now: number): CityState {
  let state = city
  const project = state.epic?.project
  if (project && project.upgradedAt === undefined && project.finishedAt === undefined && now >= project.endsAt) {
    state = { ...state, epic: { ...(state.epic ?? {}), project: { ...project, finishedAt: project.endsAt } } }
  }

  let buildingsChanged = false
  const buildings = state.buildings.map((b) => {
    const epic = b.epic
    if (!epic || epic.tier <= 0) return b
    const periods = Math.floor(Math.max(0, now - epic.lastTokenAt) / EPIC_TOKEN_PERIOD_MS)
    if (periods <= 0) return b
    const tierId = EPIC_TIERS[epic.tier - 1]?.id
    if (!tierId) return b
    buildingsChanged = true
    const pendingParts = { ...epic.pendingParts, [tierId]: (epic.pendingParts[tierId] ?? 0) + periods }
    return { ...b, epic: { ...epic, lastTokenAt: epic.lastTokenAt + periods * EPIC_TOKEN_PERIOD_MS, pendingParts } }
  })
  if (buildingsChanged) state = { ...state, buildings }
  return state
}

/**
 * Converts the project's residential zone into an Epic Building once the
 * project has finished (timer ended or Cheetah reached). Grants +31%
 * population, starts daily Token Part generation and opens the cooldown.
 */
export function upgradeEpicProject(city: CityState, now = Date.now(), idempotencyKey?: string): ActionResult {
  const duplicate = duplicateAction(city, idempotencyKey)
  if (duplicate) return duplicate
  const project = city.epic?.project
  if (!project || project.upgradedAt !== undefined) return fail("invalid_state", "No finished Epic Project is waiting.")
  if (project.finishedAt === undefined) return fail("invalid_state", "The Epic Project is still running.")
  const target = city.buildings.find((b) => b.id === project.buildingId)
  if (!target) return fail("not_found", "The residential zone is gone.")
  if (target.epic) return fail("invalid_state", "That zone is already an Epic Building.")

  const epic = {
    tier: project.tier,
    specializationId: project.specializationId,
    lastTokenAt: now,
    pendingParts: {} as Record<string, number>,
  }
  const residents = target.residents === undefined ? undefined : Math.ceil(target.residents * EPIC_POPULATION_MULTIPLIER)
  const buildings = city.buildings.map((b) => (b.id === project.buildingId ? { ...b, epic, ...(residents !== undefined ? { residents } : {}) } : b))

  const selection = city.epic?.selection
  const state: CityState = {
    ...city,
    buildings,
    epic: {
      ...(city.epic ?? {}),
      project: { ...project, upgradedAt: now },
      cooldownUntil: now + EPIC_COOLDOWN_MS,
      // The helmet price resets after the Epic Project.
      selection: selection ? { ...selection, moves: 0 } : selection,
    },
  }
  return { ok: true, state: withIdempotencyKey(state, idempotencyKey) }
}

/**
 * Collects the Speed-Up Token Parts waiting on an Epic Building into the
 * Special_Item inventory (capped at each item's maxHeld; the overflow stays
 * on the building).
 */
export function collectEpicTokens(city: CityState, buildingId: string, now = Date.now(), idempotencyKey?: string): ActionResult {
  const duplicate = duplicateAction(city, idempotencyKey)
  if (duplicate) return duplicate
  const target = city.buildings.find((b) => b.id === buildingId)
  if (!target?.epic) return fail("not_found", "That building is not an Epic Building.")
  const pending = target.epic.pendingParts
  const total = Object.values(pending).reduce<number>((s, n) => s + (n ?? 0), 0)
  if (total <= 0) return fail("invalid_state", "No Speed-Up Token Parts are ready.")

  let state = city
  const remaining: Record<string, number> = {}
  for (const [tierId, qty] of Object.entries(pending)) {
    if (!qty) continue
    const tier = EPIC_TIERS.find((t) => t.id === tierId)
    if (!tier) continue
    const itemId = tier.tokenItemId as keyof typeof SPECIAL_ITEMS
    const held = state.specialItems[itemId] ?? 0
    const room = Math.max(0, SPECIAL_ITEMS[itemId].maxHeld - held)
    const moved = Math.min(qty, room)
    if (moved > 0) {
      const r = addSpecialItem(state, itemId, moved, `Collected ${tier.name} Speed-Up Token Parts`, now, idempotencyKey)
      state = r.state
    }
    const left = qty - moved
    if (left > 0) remaining[tierId] = left
  }
  state = {
    ...state,
    buildings: state.buildings.map((b) =>
      b.id === buildingId && b.epic ? { ...b, epic: { ...b.epic, pendingParts: remaining } } : b,
    ),
  }
  return { ok: true, state: withIdempotencyKey(state, idempotencyKey) }
}

