import { describe, expect, it } from "vitest"
import { rerollsPerWeek } from "@/lib/game/contest"
import { formatCountdown, formatHour, initialContestSlots, pickSlot, rerollSlot, rerollsRemaining, TIME_PRESETS } from "./mechanics-panels-logic"

describe("mechanics panel logic", () => {
  it("formats countdowns and hours", () => {
    expect(formatCountdown(3_723_000)).toBe("1h 02m 03s")
    expect(formatCountdown(-5)).toBe("0m 00s")
    expect(formatHour(0)).toBe("00:00")
    expect(formatHour(23.99)).toBe("23:59")
  })
  it("lists the five presets", () => {
    expect(TIME_PRESETS.map((p) => p.id)).toEqual(["cycle", "sunrise", "noon", "sunset", "midnight"])
  })
  it("picks once per slot and rejects a second pick or foreign choice", () => {
    const s = initialContestSlots(10, 0, false, 3)
    const id = s.slots[0].offered[0]
    const picked = pickSlot(s, 0, id, 1000)
    expect(picked.state.slots[0].status).toBe("active")
    expect(pickSlot(picked.state, 0, id, 2000).error).toBeTruthy()
    expect(pickSlot(s, 0, "nope", 1000).error).toBeTruthy()
  })
  it("rerolls decrement by one and reject at zero", () => {
    let s = initialContestSlots(10, 0, false, 3)
    const total = rerollsPerWeek(false)
    for (let i = 0; i < total; i++) s = rerollSlot(s, 0).state
    expect(rerollsRemaining(s)).toBe(0)
    const r = rerollSlot(s, 0)
    expect(r.error).toBeTruthy()
    expect(r.state).toBe(s)
  })
})
