// Feature: mayors-network-online, Property 19: Regional_Project contributions are capped and conserved
// **Validates: Requirements 22.8, 22.9**
import { describe, expect, it } from "vitest"
import fc from "fast-check"
import { applyContribution, type ProjectProgress } from "../projects"

const ITEMS = ["a", "b", "c", "d"]
const ACCOUNTS = ["p1", "p2", "p3"]

const arbRequired = fc
  .uniqueArray(fc.constantFrom(...ITEMS), { minLength: 1, maxLength: 4 })
  .chain((ids) =>
    fc.tuple(...ids.map(() => fc.integer({ min: 1, max: 200 }))).map((qs) => {
      const r: Record<string, number> = {}
      ids.forEach((id, i) => (r[id] = qs[i]))
      return r
    }),
  )

const arbOp = fc.record({
  account: fc.constantFrom(...ACCOUNTS),
  item: fc.constantFrom(...ITEMS),
  quantity: fc.integer({ min: -5, max: 300 }),
  held: fc.integer({ min: 0, max: 400 }),
})

describe("Property 19: Regional_Project contributions are capped and conserved", () => {
  it("never exceeds required and conserves quantities across contributors and inventories", () => {
    fc.assert(
      fc.property(arbRequired, fc.array(arbOp, { maxLength: 40 }), (required, ops) => {
        let project: ProjectProgress = { required, contributed: {}, contributors: {} }
        const inventories: Record<string, number> = {}
        for (const a of ACCOUNTS) inventories[a] = 0
        let removedTotal = 0

        for (const op of ops) {
          const res = applyContribution(project, op.account, op.item, op.quantity, op.held)
          if (res.ok) {
            // Quantity removed from the contributor equals quantity added to the project.
            const before = project.contributed[op.item] ?? 0
            const after = res.project.contributed[op.item] ?? 0
            expect(after - before).toBe(res.accepted)
            expect(res.accepted).toBeGreaterThan(0)
            expect(res.accepted).toBeLessThanOrEqual(op.quantity)
            inventories[op.account] += res.accepted
            removedTotal += res.accepted
            project = res.project
          } else {
            // Rejected contributions leave nothing changed.
            expect("project" in res).toBe(false)
          }
          for (const id of Object.keys(required)) {
            expect(project.contributed[id] ?? 0).toBeLessThanOrEqual(required[id])
          }
        }

        let sumAll = 0
        for (const id of Object.keys(project.contributed)) {
          expect(project.contributed[id]).toBeLessThanOrEqual(required[id])
          const perItem = Object.values(project.contributors).reduce((n, items) => n + (items[id] ?? 0), 0)
          expect(perItem).toBe(project.contributed[id])
          sumAll += project.contributed[id]
        }
        expect(sumAll).toBe(removedTotal)
        for (const a of ACCOUNTS) {
          const mine = Object.values(project.contributors[a] ?? {}).reduce((n, q) => n + q, 0)
          expect(mine).toBe(inventories[a])
        }
      }),
      { numRuns: 200 },
    )
  })
})
