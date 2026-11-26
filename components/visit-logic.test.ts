// Unit tests for the Visit view logic. Requirements: 20.3, 20.11
import { describe, expect, it } from "vitest"
import { GIFT_UNAVAILABLE_MESSAGE, VISIT_UNAVAILABLE_MESSAGE, visitActionControls, visitErrorMessage } from "./visit-logic"

describe("visit logic", () => {
  it("disables every Action control", () => {
    const controls = visitActionControls()
    expect(controls.length).toBeGreaterThan(0)
    expect(controls.every((c) => c.disabled)).toBe(true)
  })
  it("maps error codes to messages", () => {
    expect(visitErrorMessage("gift_unavailable", "gift")).toBe(GIFT_UNAVAILABLE_MESSAGE)
    expect(visitErrorMessage("not_found", "visit")).toBe(VISIT_UNAVAILABLE_MESSAGE)
    expect(visitErrorMessage("x", "visit")).toMatch(/visit/)
  })
})
