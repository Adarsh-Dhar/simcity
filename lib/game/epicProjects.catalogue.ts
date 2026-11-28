/**
 * Epic Projects catalogue (buildit-parity-audit-remediation, Requirement 16).
 *
 * Sourced: the Department of Epic Projects unlocks at level 16 and a project needs level 24
 * (https://simcity-buildit.fandom.com/wiki/Epic_Projects).
 * Unsourced placeholders: project ids, stage counts, material quantities and rewards. No reviewed
 * page lists them. Each is recorded in docs/parity-sources.md.
 */

export interface EpicProjectStageDef {
  /** itemId -> quantity (1..999_999). */
  materials: Readonly<Record<string, number>>
}

export interface EpicProjectDef {
  id: string
  unlockLevel: number
  /** Minimum 1 stage. */
  stages: readonly EpicProjectStageDef[]
  reward: { resource: string; amount: number }
}

/** Level at which the Department of Epic Projects unlocks (sourced). */
export const EPIC_DEPARTMENT_UNLOCK_LEVEL = 16

/** Level a player needs to start an Epic Project (sourced). */
export const EPIC_PROJECT_UNLOCK_LEVEL = 24

/** Inclusive bounds for a stage material quantity (Requirement 16.14). */
export const EPIC_MATERIAL_QTY_MIN = 1
export const EPIC_MATERIAL_QTY_MAX = 999_999

/** Placeholder projects: ids, stages, quantities and rewards are unsourced. */
export const EPIC_PROJECTS: readonly EpicProjectDef[] = [
  {
    id: "epic_landmark_a",
    unlockLevel: EPIC_PROJECT_UNLOCK_LEVEL,
    stages: [
      { materials: { metal: 20, wood: 20 } },
      { materials: { plastic: 30, minerals: 30 } },
      { materials: { metal: 50, wood: 50, chemicals: 25 } },
    ],
    reward: { resource: "simoleons", amount: 50_000 },
  },
  {
    id: "epic_landmark_b",
    unlockLevel: EPIC_PROJECT_UNLOCK_LEVEL,
    stages: [
      { materials: { seeds: 40, minerals: 40 } },
      { materials: { plastic: 60, chemicals: 40 } },
    ],
    reward: { resource: "cityCash", amount: 20 },
  },
]
