import { describe, expect, it } from "vitest"
import { checkContributeForm, eventRowView, projectRowView } from "./ui-logic"

describe("projectRowView (Req 22.7)", () => {
  const p = {
    id: "p1",
    required: { wood: 10, nails: 5 },
    contributed: { wood: 4 },
    contributors: { a: { wood: 1 }, b: { wood: 3 } },
    deadline: 10_500,
  }
  it("shows per-item progress, contributors largest first and seconds left", () => {
    const v = projectRowView(p, 0)
    expect(v.items).toEqual([
      { itemId: "nails", contributed: 0, required: 5 },
      { itemId: "wood", contributed: 4, required: 10 },
    ])
    expect(v.contributors.map((c) => [c.accountId, c.total])).toEqual([["b", 3], ["a", 1]])
    expect(v.secondsLeft).toBe(11)
    expect(projectRowView(p, 99_999).secondsLeft).toBe(0)
  })
  it("validates the contribute form", () => {
    const v = projectRowView(p, 0)
    expect(checkContributeForm(v, { itemId: "wood", quantity: 2, held: 5 })).toEqual({ ok: true, quantity: 2 })
    expect(checkContributeForm(v, { itemId: "gold", quantity: 2, held: 5 }).ok).toBe(false)
    expect(checkContributeForm(v, { itemId: "wood", quantity: 0, held: 5 }).ok).toBe(false)
    expect(checkContributeForm(v, { itemId: "wood", quantity: 1.5, held: 5 }).ok).toBe(false)
    expect(checkContributeForm(v, { itemId: "wood", quantity: 6, held: 5 }).ok).toBe(false)
  })
})

describe("eventRowView (Req 23.5, 23.8)", () => {
  it("keeps only scores above zero, ordered by rank, at most 10", () => {
    const top = Array.from({ length: 12 }, (_, i) => ({ rank: i + 1, accountId: `acc${i}`, score: i === 3 ? 0 : 100 - i }))
    const v = eventRowView({ id: "e", name: "Race", endsAt: 5_000, ownScore: 7, top: [...top].reverse() }, 1_000)
    expect(v.top).toHaveLength(10)
    expect(v.top.every((t) => t.score > 0)).toBe(true)
    expect(v.top.map((t) => t.rank)).toEqual([...v.top.map((t) => t.rank)].sort((a, b) => a - b))
    expect(v.secondsLeft).toBe(4)
    expect(v.ownScore).toBe(7)
  })
  it("shows fewer entries when fewer participants scored", () => {
    const v = eventRowView({ id: "e", name: "Race", endsAt: 0, ownScore: 0, top: [{ rank: 1, accountId: "a", score: 5 }] }, 9_000)
    expect(v.top).toHaveLength(1)
    expect(v.secondsLeft).toBe(0)
  })
})
