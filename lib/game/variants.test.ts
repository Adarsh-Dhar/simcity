import { describe, it, expect } from "vitest"
import { RESIDENTIAL_DEFINITION_IDS } from "./residential.catalogue"
import {
  COMMERCIAL_TYPE_IDS,
  MIN_VARIANTS,
  commercialVariants,
  residentialVariants,
  variantCountFor,
  variantIndex,
} from "./variants"

describe("variantIndex", () => {
  it("is deterministic", () => {
    expect(variantIndex("b-123", 5)).toBe(variantIndex("b-123", 5))
  })
  it("stays in range for many ids and counts", () => {
    for (let c = 1; c <= 7; c++) {
      for (let i = 0; i < 300; i++) {
        const v = variantIndex(`building-${i}`, c)
        expect(Number.isInteger(v)).toBe(true)
        expect(v).toBeGreaterThanOrEqual(0)
        expect(v).toBeLessThanOrEqual(c - 1)
      }
    }
  })
  it("returns 0 for a single variant and handles empty id", () => {
    expect(variantIndex("x", 1)).toBe(0)
    expect(variantIndex("", 3)).toBeLessThan(3)
  })
  it("spreads ids across variants", () => {
    const seen = new Set<number>()
    for (let i = 0; i < 100; i++) seen.add(variantIndex(`id${i}`, 3))
    expect(seen.size).toBe(3)
  })
})

describe("variant definitions", () => {
  it("has at least 3 distinct variants per residential tier", () => {
    for (const tier of RESIDENTIAL_DEFINITION_IDS) {
      const vs = residentialVariants(tier)
      expect(vs.length).toBeGreaterThanOrEqual(MIN_VARIANTS)
      const keys = new Set(vs.map((v) => `${v.color}|${v.roofColor}|${v.roofStyle}|${v.heightScale}`))
      expect(keys.size).toBe(vs.length)
      expect(variantCountFor(tier)).toBe(vs.length)
    }
  })
  it("has at least 3 distinct variants per commercial type", () => {
    expect(COMMERCIAL_TYPE_IDS.length).toBeGreaterThan(0)
    for (const id of COMMERCIAL_TYPE_IDS) {
      const vs = commercialVariants(id)
      expect(vs.length).toBeGreaterThanOrEqual(MIN_VARIANTS)
      const keys = new Set(vs.map((v) => `${v.color}|${v.roofColor}|${v.roofStyle}|${v.heightScale}`))
      expect(keys.size).toBe(vs.length)
      expect(variantCountFor(id)).toBe(vs.length)
    }
  })
})
