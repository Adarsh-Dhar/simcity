import { randomUUID } from "node:crypto"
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
import { cityMeta, commitCity, loadCity, allCityMeta } from "./cities"
import { docGet, docSet, getRedis, tableAll, type RedisLike } from "./db"
import { writeLedger } from "./ledger"

/**
 * Regional_Projects (Req 22), Redis port. Each project is a doc
 * `doc:project:{id}`. Contributions commit the contributor's City and the
 * project progress together via `commitCity`'s extra writes; concurrent
 * contributions to the same project serialize on the City commit and a
 * lost-update on the project doc is retried by re-reading inside the loop.
 */

export type ProjectStatus = "active" | "completed" | "failed" | "expired"

export interface RegionProject extends ProjectProgress {
  id: string
  regionId: string
  reward: ProjectReward
  status: ProjectStatus
  deadline: number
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
const TABLE = "project"

interface ProjectDoc {
  id: string
  regionId: string
  required: Record<string, number>
  contributed: Record<string, number>
  contributors: Record<string, Record<string, number>>
  reward: ProjectReward
  status: ProjectStatus
  deadline: number
  rev: number
}

function toProject(d: ProjectDoc, now: number): RegionProject {
  return {
    id: d.id,
    regionId: d.regionId,
    required: d.required,
    contributed: d.contributed,
    contributors: d.contributors,
    reward: d.reward,
    status: d.status,
    deadline: d.deadline,
    remainingSeconds: d.status === "active" ? Math.max(0, Math.ceil((d.deadline - now) / 1000)) : 0,
  }
}

const progressOf = (p: RegionProject): ProjectProgress => ({
  required: p.required,
  contributed: p.contributed,
  contributors: p.contributors,
})

async function saveProject(d: ProjectDoc, r: RedisLike): Promise<void> {
  d.rev += 1
  await docSet(TABLE, d.id, d, r)
}

async function setStatus(d: ProjectDoc, status: ProjectStatus, now: number, r: RedisLike): Promise<void> {
  d.status = status
  await saveProject(d, r)
  await writeAudit(r, null, `region_project_${status}`, { projectId: d.id }, now)
}

async function allProjects(r: RedisLike = getRedis()): Promise<ProjectDoc[]> {
  return tableAll<ProjectDoc>(TABLE, r)
}

// ---------------------------------------------------------------------------
// Create (Req 22.1)
// ---------------------------------------------------------------------------

export interface CreateProjectInput {
  regionId: string
  required: Record<string, number>
  reward: ProjectReward
  deadline: number
  now?: number
}

/** Adds an active project to a Region unless it already has 3 (Req 22.1). */
export async function createProject(input: CreateProjectInput): Promise<{ ok: true; project: RegionProject } | ProjectFailure> {
  const now = input.now ?? Date.now()
  const r = getRedis()
  const { required, reward } = input
  const rewardOk =
    Number.isInteger(reward.simoleons) && reward.simoleons >= 0 && Number.isInteger(reward.minimum) && reward.minimum >= 0
  if (!isValidRequirement(required) || !Object.keys(required).every(isStorableId) || !rewardOk || !(input.deadline > now)) {
    return fail(ERROR_CODES.invalidRequest)
  }
  // Region must exist: at least one city meta carries it.
  const metas = await allCityMeta(r)
  if (!metas.some((m) => m.regionId === input.regionId)) return fail(ERROR_CODES.notFound)
  const active = (await allProjects(r)).filter((p) => p.regionId === input.regionId && p.status === "active").length
  if (active >= PROJECT_MAX_ACTIVE) return fail(ERROR_CODES.limitExceeded, { projects: "region_full" })
  const doc: ProjectDoc = {
    id: randomUUID(),
    regionId: input.regionId,
    required: { ...required },
    contributed: {},
    contributors: {},
    reward: { ...reward },
    status: "active",
    deadline: input.deadline,
    rev: 0,
  }
  await docSet(TABLE, doc.id, doc, r)
  await writeAudit(r, null, "region_project_created", { projectId: doc.id, regionId: input.regionId }, now)
  return { ok: true as const, project: toProject(doc, now) }
}

// ---------------------------------------------------------------------------
// Completion and failure (Req 22.5, 22.6)
// ---------------------------------------------------------------------------

/** Pays rewards to every contributor in proportion to their share (Req 22.4). */
async function payRewards(project: RegionProject, now: number): Promise<Record<string, number>> {
  const r = getRedis()
  const rewards = computeRewards(project.contributors, project.reward)
  const metas = await allCityMeta(r)
  for (const [accountId, amount] of Object.entries(rewards)) {
    const meta = metas.find((m) => m.accountId === accountId)
    if (!meta) continue
    for (let attempt = 0; attempt < 3; attempt++) {
      const loaded = await loadCity(accountId, { redis: r })
      if (!loaded.ok) break
      const next = { ...loaded.city.state, simoleons: Math.min(CURRENCY.cap, loaded.city.state.simoleons + amount) }
      const committed = await commitCity(accountId, next, loaded.city.version, {
        redis: r,
        extra: async (txn) => {
          await writeLedger(txn, accountId, loaded.city.id, loaded.city.state, next, "region_project_reward", now)
        },
      })
      if (committed.ok) break
      if (committed.error !== ERROR_CODES.versionConflict) break
    }
  }
  await writeAudit(r, null, "region_project_completed", { projectId: project.id, rewards }, now)
  return rewards
}

/** Marks a due, incomplete project failed and queues each contributor's items for return (Req 22.6). */
async function failProject(project: RegionProject, now: number): Promise<void> {
  const r = getRedis()
  const doc = await docGet<ProjectDoc>(TABLE, project.id, r)
  if (!doc || doc.status !== "active") return
  for (const [accountId, items] of Object.entries(project.contributors)) {
    for (let attempt = 0; attempt < 3; attempt++) {
      const loaded = await loadCity(accountId, { redis: r })
      if (!loaded.ok) break
      const queue = [...(loaded.city.state.tradeReturnQueue ?? [])]
      for (const [itemId, qty] of Object.entries(items)) {
        queue.push({ itemId: itemId as StorableId, quantity: qty, at: now, reason: "project_failed" } as never)
      }
      const next = { ...loaded.city.state, tradeReturnQueue: queue }
      const committed = await commitCity(accountId, next, loaded.city.version, {
        redis: r,
        extra: async (txn) => {
          await writeLedger(txn, accountId, loaded.city.id, loaded.city.state, next, "region_project_return", now)
        },
      })
      if (committed.ok || committed.error !== ERROR_CODES.versionConflict) break
    }
  }
  await setStatus(doc, "failed", now, r)
}

/** Fails every active project past its deadline. Returns the number failed. */
export async function settleDueProjects(now: number = Date.now(), filter: { regionId?: string } = {}): Promise<number> {
  const r = getRedis()
  let n = 0
  for (const doc of await allProjects(r)) {
    if (doc.status !== "active" || doc.deadline > now) continue
    if (filter.regionId && doc.regionId !== filter.regionId) continue
    await failProject(toProject(doc, now), now)
    n++
  }
  return n
}

export async function listProjects(accountId: string, now: number = Date.now()): Promise<{ ok: true; projects: RegionProject[]; serverTime: number } | ProjectFailure> {
  const r = getRedis()
  const meta = await cityMeta(accountId, r)
  if (!meta?.regionId) return fail(ERROR_CODES.notFound)
  await settleDueProjects(now, { regionId: meta.regionId })
  const projects = (await allProjects(r))
    .filter((p) => p.regionId === meta.regionId)
    .sort((a, b) => a.deadline - b.deadline)
    .map((p) => toProject(p, now))
  return { ok: true, projects, serverTime: now }
}

export interface ContributeInput {
  accountId: string
  projectId: string
  itemId: string
  quantity: number
  clock?: () => number
}

/** Contributes items to a project; completes and pays rewards atomically when finished (Req 22.2-22.5). */
export async function contribute(input: ContributeInput): Promise<ContributeResult> {
  const now = (input.clock ?? Date.now)()
  const { accountId, projectId, itemId, quantity } = input
  const r = getRedis()
  for (let attempt = 0; attempt < 4; attempt++) {
    const doc = await docGet<ProjectDoc>(TABLE, projectId, r)
    if (!doc) return fail(ERROR_CODES.notFound)
    const project = toProject(doc, now)
    const loaded = await loadCity(accountId, { redis: r })
    if (!loaded.ok) return fail(ERROR_CODES.notFound)
    const meta = await cityMeta(accountId, r)
    if (meta?.regionId !== project.regionId) return fail(ERROR_CODES.notFound)
    if (project.status === "active" && project.deadline <= now) {
      await failProject(project, now)
      return fail(ERROR_CODES.invalidRequest, { project: "not_active" })
    }
    const city = settle(loaded.city.state, now).state
    const held = isStorableId(itemId) ? (city.inventory[itemId as StorableId] ?? 0) : 0
    const applied = applyContribution(progressOf(project), accountId, itemId, quantity, held, project.status === "active")
    if (!applied.ok) {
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
    const completed = isProjectComplete(applied.project)
    const nextDoc: ProjectDoc = {
      ...doc,
      contributed: { ...applied.project.contributed },
      contributors: { ...applied.project.contributors },
      status: completed ? "completed" : doc.status,
    }

    let finalState = nextCity
    let version = loaded.city.version + 1
    const committed = await commitCity(accountId, nextCity, loaded.city.version, {
      redis: r,
      lastSettledAt: new Date(now),
      extra: async (txn) => {
        await writeLedger(txn, accountId, loaded.city.id, loaded.city.state, nextCity, "region_project_contribute", now)
        await docSet(TABLE, projectId, nextDoc, r)
        await writeAudit(txn, accountId, "region_project_contribution", {
          projectId,
          itemId,
          requested: quantity,
          accepted: applied.accepted,
        }, now)
      },
    })
    if (!committed.ok) {
      if (committed.error === ERROR_CODES.versionConflict) continue
      return fail(committed.error)
    }
    finalState = committed.city.state
    version = committed.city.version
    const updatedProject: RegionProject = { ...project, ...applied.project, status: completed ? "completed" : project.status, remainingSeconds: completed ? 0 : project.remainingSeconds }
    if (completed) {
      await payRewards(updatedProject, now)
      // The contributor's reward lands in a second commit.
      const again = await loadCity(accountId, { redis: r })
      if (again.ok) {
        const reward = computeRewards(updatedProject.contributors, updatedProject.reward)[accountId] ?? 0
        if (reward > 0) {
          const credited = { ...again.city.state, simoleons: Math.min(CURRENCY.cap, again.city.state.simoleons + reward) }
          const c2 = await commitCity(accountId, credited, again.city.version, {
            redis: r,
            extra: async (txn) => {
              await writeLedger(txn, accountId, again.city.id, again.city.state, credited, "region_project_reward", now)
            },
          })
          if (c2.ok) {
            finalState = c2.city.state
            version = c2.city.version
          }
        }
      }
    }
    return { ok: true, accepted: applied.accepted, completed, project: updatedProject, city: finalState, cityVersion: version, serverTime: now }
  }
  return fail(ERROR_CODES.versionConflict)
}
