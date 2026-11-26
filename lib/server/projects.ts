import type { PoolClient } from "pg"
import { CURRENCY } from "../game/config"
import { settle } from "../game/engine"
import {
  applyContribution,
  computeRewards,
  isProjectComplete,
  isValidRequirement,
  PROJECT_MAX_ACTIVE,
  type ProjectProgress,
  type ProjectReward,
} from "../game/projects"
import { isStorableId } from "../game/trade"
import type { CityState, StorableId } from "../game/types"
import { ERROR_CODES, type ErrorCode } from "../shared/errorCodes"
import { writeAudit } from "./audit"
import { loadCity, updateCity, type StoredCity } from "./cities"
import { query, withTransaction } from "./db"
import { writeLedger } from "./ledger"

/**
 * Regional_Projects (Req 22). A contribution moves items from the Inventory
 * into the project in one transaction. A project that reaches its required
 * quantities is completed in the same transaction (well inside 1 s) and pays
 * each contributor in proportion to their share, at least the minimum. Due
 * projects are failed by `settleDueProjects` (run by a sub-second sweep and
 * lazily before reads); contributed items go to each contributor's
 * `tradeReturnQueue`.
 *
 * Lock order: project row, then City rows in ascending account id (the
 * contributor's own City first).
 */

export type ProjectStatus = "active" | "completed" | "failed" | "expired"

export interface RegionProject extends ProjectProgress {
  id: string
  regionId: string
  reward: ProjectReward
  status: ProjectStatus
  /** Server_Time in ms. */
  deadline: number
  /** Seconds left until the deadline (0 when past or not active). */
  remainingSeconds: number
}

export type ProjectFailure = { ok: false; error: ErrorCode; fields?: Record<string, string> }

export interface ContributeSuccess {
  ok: true
  accepted: number
  completed: boolean
  project: RegionProject
  city: CityState
  cityVersion: number
  serverTime: number
}
export type ContributeResult = ContributeSuccess | ProjectFailure

const fail = (error: ErrorCode, fields?: Record<string, string>): ProjectFailure => ({ ok: false, error, fields })
const ts = (n: string) => `to_timestamp(${n}::float8 / 1000.0)`

const COLUMNS = `id, region_id, required, contributed, contributors, status, reward,
  floor(extract(epoch FROM deadline) * 1000)::text AS deadline_ms`

interface ProjectRow {
  id: string
  region_id: string
  required: Record<string, number>
  contributed: Record<string, number>
  contributors: Record<string, Record<string, number>>
  status: ProjectStatus
  reward: ProjectReward
  deadline_ms: string
}

function toProject(r: ProjectRow, now: number): RegionProject {
  const deadline = Number(r.deadline_ms)
  return {
    id: r.id,
    regionId: r.region_id,
    required: r.required,
    contributed: r.contributed,
    contributors: r.contributors,
    reward: r.reward,
    status: r.status,
    deadline,
    remainingSeconds: r.status === "active" ? Math.max(0, Math.ceil((deadline - now) / 1000)) : 0,
  }
}

const progressOf = (p: RegionProject): ProjectProgress => ({
  required: p.required,
  contributed: p.contributed,
  contributors: p.contributors,
})

async function saveProgress(client: PoolClient, id: string, p: ProjectProgress): Promise<void> {
  await client.query("UPDATE region_projects SET contributed = $2::jsonb, contributors = $3::jsonb WHERE id = $1", [
    id,
    JSON.stringify(p.contributed),
    JSON.stringify(p.contributors),
  ])
}

async function setStatus(client: PoolClient, id: string, status: ProjectStatus, now: number): Promise<void> {
  await client.query(`UPDATE region_projects SET status = $2, settled_at = ${ts("$3")} WHERE id = $1`, [id, status, now])
}

// ---------------------------------------------------------------------------
// Create (Req 22.1)
// ---------------------------------------------------------------------------

export interface CreateProjectInput {
  regionId: string
  required: Record<string, number>
  reward: ProjectReward
  /** Server_Time (ms) of the deadline. */
  deadline: number
  now?: number
}

/** Adds an active project to a Region unless it already has 3 (Req 22.1). */
export async function createProject(input: CreateProjectInput): Promise<{ ok: true; project: RegionProject } | ProjectFailure> {
  const now = input.now ?? Date.now()
  const { required, reward } = input
  const rewardOk =
    Number.isInteger(reward.simoleons) && reward.simoleons >= 0 && Number.isInteger(reward.minimum) && reward.minimum >= 0
  if (!isValidRequirement(required) || !Object.keys(required).every(isStorableId) || !rewardOk || !(input.deadline > now)) {
    return fail(ERROR_CODES.invalidRequest)
  }
  return withTransaction(async (client) => {
    const region = await client.query("SELECT id FROM regions WHERE id = $1 FOR UPDATE", [input.regionId])
    if (region.rows.length === 0) return fail(ERROR_CODES.notFound)
    const active = await client.query(
      `SELECT count(*)::int AS n FROM region_projects WHERE region_id = $1 AND status = 'active'`,
      [input.regionId],
    )
    if (active.rows[0].n >= PROJECT_MAX_ACTIVE) return fail(ERROR_CODES.limitExceeded, { projects: "region_full" })
    const res = await client.query(
      `INSERT INTO region_projects (region_id, required, reward, deadline)
       VALUES ($1, $2::jsonb, $3::jsonb, ${ts("$4")}) RETURNING ${COLUMNS}`,
      [input.regionId, JSON.stringify(required), JSON.stringify(reward), input.deadline],
    )
    const project = toProject(res.rows[0], now)
    await writeAudit(client, null, "region_project_created", { projectId: project.id, regionId: input.regionId })
    return { ok: true as const, project }
  })
}

// ---------------------------------------------------------------------------
// Completion and failure (Req 22.5, 22.6)
// ---------------------------------------------------------------------------

/** Loads and locks the given Cities in ascending account id order, skipping `skip`. */
async function lockCities(client: PoolClient, ids: string[], skip?: string): Promise<Map<string, StoredCity>> {
  const out = new Map<string, StoredCity>()
  for (const id of [...ids].sort()) {
    if (id === skip) continue
    const loaded = await loadCity(id, { db: client, forUpdate: true })
    if (loaded.ok) out.set(id, loaded.city)
  }
  return out
}

/** Pays rewards inside the caller's transaction. `own` is the caller's already-updated City. */
async function payRewards(
  client: PoolClient,
  project: RegionProject,
  now: number,
  own?: { accountId: string; state: CityState; version: number; cityId: string },
): Promise<{ own?: { state: CityState; version: number }; paid: Record<string, number> }> {
  const rewards = computeRewards(project.contributors, project.reward)
  const others = await lockCities(client, Object.keys(rewards), own?.accountId)
  let ownResult: { state: CityState; version: number } | undefined
  const credit = (s: CityState, amount: number): CityState => ({
    ...s,
    simoleons: Math.min(CURRENCY.cap, s.simoleons + amount),
  })
  for (const [accountId, amount] of Object.entries(rewards)) {
    if (own && accountId === own.accountId) {
      const next = credit(own.state, amount)
      const updated = await updateCity(accountId, next, own.version, { db: client })
      if (!updated.ok) throw new Error(`city update rejected: ${updated.error}`)
      await writeLedger(client, accountId, own.cityId, own.state, next, "region_project_reward")
      ownResult = { state: updated.city.state, version: updated.city.version }
      continue
    }
    const stored = others.get(accountId)
    if (!stored) continue
    const next = credit(stored.state, amount)
    const updated = await updateCity(accountId, next, stored.version, { db: client })
    if (!updated.ok) throw new Error(`city update rejected: ${updated.error}`)
    await writeLedger(client, accountId, stored.id, stored.state, next, "region_project_reward")
  }
  await writeAudit(client, null, "region_project_completed", { projectId: project.id, rewards })
  return { own: ownResult, paid: rewards }
}

/** Marks a due, incomplete project failed and queues each contributor's items for return (Req 22.6). */
async function failProject(client: PoolClient, project: RegionProject, now: number): Promise<void> {
  const cities = await lockCities(client, Object.keys(project.contributors))
  for (const [accountId, items] of Object.entries(project.contributors)) {
    const stored = cities.get(accountId)
    if (!stored) continue
    const queue = { ...(stored.state.tradeReturnQueue ?? {}) }
    for (const [itemId, q] of Object.entries(items)) if (q > 0) queue[itemId] = (queue[itemId] ?? 0) + q
    const updated = await updateCity(accountId, { ...stored.state, tradeReturnQueue: queue }, stored.version, { db: client })
    if (!updated.ok) throw new Error(`city update rejected: ${updated.error}`)
  }
  await setStatus(client, project.id, "failed", now)
  await writeAudit(client, null, "region_project_failed", { projectId: project.id, returned: project.contributors })
}

/**
 * Fails every active project whose deadline has passed. Returns how many were
 * failed. Safe to call from a scheduler or lazily before reads.
 */
export async function settleDueProjects(now: number = Date.now(), filter: { regionId?: string } = {}): Promise<number> {
  const due = await query<{ id: string }>(
    `SELECT id FROM region_projects
      WHERE status = 'active' AND deadline <= ${ts("$1")} AND ($2::uuid IS NULL OR region_id = $2)
      ORDER BY id`,
    [now, filter.regionId ?? null],
  )
  let n = 0
  for (const { id } of due.rows) {
    n += await withTransaction(async (client) => {
      const res = await client.query(`SELECT ${COLUMNS} FROM region_projects WHERE id = $1 FOR UPDATE`, [id])
      const row = res.rows[0] as ProjectRow | undefined
      if (!row || row.status !== "active" || Number(row.deadline_ms) > now) return 0
      await failProject(client, toProject(row, now), now)
      return 1
    })
  }
  return n
}

// ---------------------------------------------------------------------------
// List (Req 22.7)
// ---------------------------------------------------------------------------

/** Active projects of the Account's Region, with per-item progress, contributors and time left. */
export async function listProjects(accountId: string, now: number = Date.now()): Promise<{ ok: true; projects: RegionProject[]; serverTime: number } | ProjectFailure> {
  const peek = await query<{ region_id: string | null }>("SELECT region_id FROM cities WHERE account_id = $1", [accountId])
  const regionId = peek.rows[0]?.region_id
  if (!regionId) return fail(ERROR_CODES.notFound, { region: "no_region" })
  await settleDueProjects(now, { regionId })
  const res = await query<ProjectRow>(
    `SELECT ${COLUMNS} FROM region_projects WHERE region_id = $1 AND status = 'active' ORDER BY deadline, id`,
    [regionId],
  )
  return { ok: true, projects: res.rows.map((r) => toProject(r, now)), serverTime: now }
}

// ---------------------------------------------------------------------------
// Contribute (Req 22.2, 22.3, 22.4)
// ---------------------------------------------------------------------------

export interface ContributeInput {
  accountId: string
  projectId: string
  itemId: string
  quantity: number
  clock?: () => number
}

export async function contribute(input: ContributeInput): Promise<ContributeResult> {
  const now = (input.clock ?? Date.now)()
  const { accountId, projectId, itemId, quantity } = input
  return withTransaction(async (client): Promise<ContributeResult> => {
    const res = await client.query(`SELECT ${COLUMNS} FROM region_projects WHERE id = $1 FOR UPDATE`, [projectId])
    const row = res.rows[0] as ProjectRow | undefined
    if (!row) return fail(ERROR_CODES.notFound)
    const project = toProject(row, now)
    const loaded = await loadCity(accountId, { db: client, forUpdate: true })
    if (!loaded.ok) return fail(ERROR_CODES.notFound)
    // Only Cities of the project's Region may contribute.
    if (loaded.city.regionId !== project.regionId) return fail(ERROR_CODES.notFound)
    if (project.status === "active" && project.deadline <= now) {
      // Past due: fail it now (committed), then reject this contribution.
      await failProject(client, project, now)
      return fail(ERROR_CODES.invalidRequest, { project: "not_active" })
    }
    const city = settle(loaded.city.state, now).state
    const held = isStorableId(itemId) ? (city.inventory[itemId as StorableId] ?? 0) : 0
    const applied = applyContribution(progressOf(project), accountId, itemId, quantity, held, project.status === "active")
    if (!applied.ok) {
      // Nothing has been written: the transaction commits no change.
      switch (applied.error) {
        case "insufficient_input":
          return fail(ERROR_CODES.insufficientInput, { quantity: "insufficient" })
        case "project_inactive":
          return fail(ERROR_CODES.invalidRequest, { project: "not_active" })
        case "item_not_required":
          return fail(ERROR_CODES.invalidRequest, { itemId: "not_required" })
        default:
          return fail(ERROR_CODES.invalidRequest, { quantity: "invalid" })
      }
    }
    const nextCity: CityState = {
      ...city,
      inventory: { ...city.inventory, [itemId]: held - applied.accepted },
    }
    await saveProgress(client, projectId, applied.project)
    const updatedProject: RegionProject = { ...project, ...applied.project }
    await writeAudit(client, accountId, "region_project_contribution", {
      projectId,
      itemId,
      requested: quantity,
      accepted: applied.accepted,
    })
    const completed = isProjectComplete(applied.project)
    let finalState = nextCity
    let version: number
    {
      const updated = await updateCity(accountId, nextCity, loaded.city.version, { db: client, lastSettledAt: new Date(now) })
      if (!updated.ok) throw new Error(`city update rejected: ${updated.error}`)
      await writeLedger(client, accountId, loaded.city.id, loaded.city.state, nextCity, "region_project_contribute")
      finalState = updated.city.state
      version = updated.city.version
    }
    if (completed) {
      await setStatus(client, projectId, "completed", now)
      updatedProject.status = "completed"
      updatedProject.remainingSeconds = 0
      const paid = await payRewards(client, updatedProject, now, {
        accountId,
        state: finalState,
        version,
        cityId: loaded.city.id,
      })
      if (paid.own) {
        finalState = paid.own.state
        version = paid.own.version
      }
    }
    return {
      ok: true,
      accepted: applied.accepted,
      completed,
      project: updatedProject,
      city: finalState,
      cityVersion: version,
      serverTime: now,
    }
  })
}
