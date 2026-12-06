// Original building geometry for the Visual_Catalogue (buildit-mechanics-parity-rebuild Req 19).
// Every model is a list of code-generated primitives. No EA asset, mesh or texture is used or copied.
// Pure data: no React, so the model-variety test can hash the output in node.

export type Vec3 = [number, number, number]
export type PrimShape = "box" | "cyl" | "cone" | "sphere" | "dome" | "torus"

/** One primitive. `a` holds the shape arguments: box [sx,sy,sz]; cyl [rTop,rBot,height]; cone [r,height]; sphere/dome [r]; torus [R,tube]. */
export interface Prim {
  s: PrimShape
  c: string
  a: number[]
  p: Vec3
  r?: Vec3
  seg?: number
  glow?: boolean
}

export interface Builder {
  parts: Prim[]
  box(c: string, sx: number, sy: number, sz: number, x?: number, y?: number, z?: number, r?: Vec3): Builder
  cyl(c: string, rt: number, rb: number, hgt: number, x?: number, y?: number, z?: number, seg?: number, r?: Vec3): Builder
  cone(c: string, rad: number, hgt: number, x?: number, y?: number, z?: number, seg?: number): Builder
  sphere(c: string, rad: number, x?: number, y?: number, z?: number): Builder
  dome(c: string, rad: number, x?: number, y?: number, z?: number): Builder
  torus(c: string, big: number, tube: number, x?: number, y?: number, z?: number, r?: Vec3): Builder
  /** Marks the most recent primitive as emissive (lamps, signs, lanterns). */
  glow(): Builder
}

export function newBuilder(): Builder {
  const parts: Prim[] = []
  const b: Builder = {
    parts,
    box: (c, sx, sy, sz, x = 0, y = 0, z = 0, r) => (parts.push({ s: "box", c, a: [sx, sy, sz], p: [x, y, z], r }), b),
    cyl: (c, rt, rb, hgt, x = 0, y = 0, z = 0, seg = 10, r) => (parts.push({ s: "cyl", c, a: [rt, rb, hgt], p: [x, y, z], seg, r }), b),
    cone: (c, rad, hgt, x = 0, y = 0, z = 0, seg = 4) => (parts.push({ s: "cone", c, a: [rad, hgt], p: [x, y, z], seg }), b),
    sphere: (c, rad, x = 0, y = 0, z = 0) => (parts.push({ s: "sphere", c, a: [rad], p: [x, y, z] }), b),
    dome: (c, rad, x = 0, y = 0, z = 0) => (parts.push({ s: "dome", c, a: [rad], p: [x, y, z] }), b),
    torus: (c, big, tube, x = 0, y = 0, z = 0, r) => (parts.push({ s: "torus", c, a: [big, tube], p: [x, y, z], r }), b),
    glow: () => {
      const last = parts[parts.length - 1]
      if (last) last.glow = true
      return b
    },
  }
  return b
}

/** Stable structural signature of a primitive list (shape, size, position, rotation, colour). */
export function primSignature(parts: readonly Prim[]): string {
  const f = (n: number) => String(Math.round(n * 1000) / 1000)
  const src = parts.map((q) => [q.s, q.c, q.a.map(f).join(","), q.p.map(f).join(","), (q.r ?? [0, 0, 0]).map(f).join(","), q.seg ?? 0, q.glow ? 1 : 0].join("|")).join(";")
  let h = 2166136261
  for (let i = 0; i < src.length; i++) h = Math.imul(h ^ src.charCodeAt(i), 16777619) >>> 0
  return h.toString(16).padStart(8, "0") + ":" + parts.length
}

function hashStr(id: string): number {
  let h = 0
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) >>> 0
  return h
}

export interface Ctx {
  id: string
  w: number
  h: number
  level: number
  /** Deterministic jitter in [0,1) for this id and salt; gives every id its own proportions. */
  j: (salt: number) => number
  o: Builder
  /** Wall and roof colours from the id-derived variant, when the caller supplies them. */
  wall?: string
  roof?: string
  heightScale?: number
}

export function makeCtx(id: string, w: number, h: number, level: number, extra?: { wall?: string; roof?: string; heightScale?: number }): Ctx {
  const base = hashStr(id)
  const j = (salt: number) => (Math.imul(base ^ Math.imul(salt + 1, 0x9e3779b1), 2654435761) >>> 0) / 4294967296
  return { id, w, h, level, j, o: newBuilder(), ...extra }
}

export interface Spec {
  arch: string
  /** Colours: wall, trim/roof, accent. */
  c: [string, string, string]
  n?: number
  f?: string[]
}

const PI = Math.PI
const GLASS = "#9ad0f5"
const STONE = "#c9c2b4"
const DARK = "#3d4458"

/** Two sloped slabs forming a pitched roof ridge along z. */
function gable(o: Builder, c: string, w: number, d: number, y: number, rise: number) {
  const half = w / 2
  const ang = Math.atan2(rise, half)
  const len = Math.hypot(half, rise) + 0.04
  o.box(c, len, 0.06, d, -half / 2, y + rise / 2, 0, [0, 0, ang])
  o.box(c, len, 0.06, d, half / 2, y + rise / 2, 0, [0, 0, -ang])
}

// ---------------------------------------------------------------------------
// roads

export function highway(x: Ctx) {
  const { o, w, h } = x
  o.box("#3f464e", w * 0.98, 0.12, h * 0.98, 0, 0.06, 0)
  o.box("#e8e4d4", 0.08, 0.13, h * 0.9, -w * 0.15, 0.07, 0)
  o.box("#e8e4d4", 0.08, 0.13, h * 0.9, w * 0.15, 0.07, 0)
  o.box("#f0c24c", 0.06, 0.13, h * 0.9, 0, 0.07, 0)
  for (const s of [-1, 1]) o.box("#9aa5ad", 0.1, 0.22, h * 0.98, s * w * 0.47, 0.11, 0)
}

// ---------------------------------------------------------------------------
// residential: one model per level so a level-up replaces the previous level's look

export type ResidenceKind = "cottage" | "small_house" | "townhouse" | "apartment_block" | "highrise"

export function residence(x: Ctx, kind: ResidenceKind) {
  const { o, w, h, j } = x
  const L = Math.max(1, Math.min(4, Math.floor(x.level)))
  const hs = x.heightScale ?? 1
  const wall = x.wall ?? "#f2c9a4"
  const roof = x.roof ?? "#b85c3e"
  const tall = kind === "apartment_block" || kind === "highrise"
  const baseFloors = kind === "highrise" ? 5 : kind === "apartment_block" ? 3 : 1
  const floorH = (kind === "highrise" ? 0.34 : tall ? 0.32 : 0.34) * (0.95 + 0.1 * j(1)) * hs
  const floors = baseFloors + (tall ? L - 1 : L >= 3 ? 1 : 0)
  const bodyH = floors * floorH
  const bw = w * (kind === "highrise" ? 0.62 : kind === "apartment_block" ? 0.84 : kind === "townhouse" ? 0.88 : kind === "small_house" ? 0.7 : 0.62) * (0.96 + 0.06 * j(2))
  const bd = h * (kind === "highrise" ? 0.62 : tall ? 0.8 : 0.64)
  const units = kind === "townhouse" ? 3 : 1
  const uw = bw / units
  o.box("#8d8a80", w * 0.94, 0.05, h * 0.94, 0, 0.025, 0)
  for (let i = 0; i < units; i++) {
    const ox = (i - (units - 1) / 2) * uw
    const tone = units > 1 && i === 1 ? "#e8b896" : wall
    o.box(tone, uw * 0.94, bodyH, bd, ox, 0.05 + bodyH / 2, 0)
    o.box("#5b7d99", uw * 0.26, floorH * 0.7, 0.05, ox, 0.05 + floorH * 0.5, bd / 2 + 0.01)
    if (!tall) {
      if (kind === "cottage") gable(o, roof, uw * 0.98, bd * 1.05, 0.05 + bodyH, 0.3 + 0.05 * L)
      else o.cone(roof, Math.max(uw, bd) * 0.62, 0.34 + 0.04 * L, ox, 0.05 + bodyH + 0.17, 0, 4)
      o.box("#6d4c33", 0.12, 0.28, 0.12, ox + uw * 0.22, 0.05 + bodyH + 0.22, -bd * 0.2)
    }
  }
  if (tall) {
    o.box("#8a6f55", bw * 1.02, 0.1, bd * 1.02, 0, 0.05 + bodyH + 0.05, 0)
    if (kind === "highrise") {
      o.box("#7aa8d4", bw * 0.7, floorH * 1.5, bd * 0.7, 0, 0.1 + bodyH + floorH * 0.75, 0)
      for (const s of [-1, 1]) o.box("#eaf4ff", 0.1, bodyH * 0.85, 0.06, s * bw * 0.34, 0.05 + bodyH / 2, bd / 2 + 0.02)
    } else {
      o.cyl("#7d8a94", 0.18, 0.18, 0.3, bw * 0.28, 0.2 + bodyH, -bd * 0.2, 8)
    }
  }
  // cumulative per-level additions
  if (L >= 2) {
    // porch / balconies
    if (tall) for (let f = 1; f < floors; f += 2) o.box("#d9d2c2", bw * 0.7, 0.04, 0.16, 0, 0.05 + f * floorH, bd / 2 + 0.08)
    else {
      o.box("#d9d2c2", bw * 0.5, 0.05, 0.28, 0, 0.1, bd / 2 + 0.14)
      for (const s of [-1, 1]) o.cyl("#f5f0e0", 0.03, 0.03, 0.3, s * bw * 0.22, 0.2, bd / 2 + 0.26, 6)
    }
  }
  if (L >= 3) {
    // dormer or roof garden
    if (tall) o.box("#6fae58", bw * 0.5, 0.1, bd * 0.5, 0, 0.2 + bodyH + (kind === "highrise" ? floorH * 1.5 : 0), 0)
    else o.box(wall, 0.2, 0.2, 0.2, -uw * 0.2, 0.05 + bodyH + 0.18, bd * 0.1)
  }
  if (L >= 4) {
    // solar array or penthouse and a perimeter fence
    if (tall) {
      o.box("#2e4a6b", bw * 0.3, 0.05, bd * 0.3, bw * 0.2, 0.3 + bodyH + (kind === "highrise" ? floorH * 1.5 : 0), bd * 0.1, [-0.4, 0, 0])
      o.cyl("#cfd6da", 0.02, 0.02, 0.5, -bw * 0.25, 0.5 + bodyH + (kind === "highrise" ? floorH * 1.5 : 0), -bd * 0.2, 5)
    } else {
      o.box("#2e4a6b", uw * 0.4, 0.04, bd * 0.3, uw * 0.1, 0.05 + bodyH + 0.3, bd * 0.15, [-0.5, 0, 0])
      for (const s of [-1, 1]) o.box("#b09a78", 0.04, 0.16, h * 0.9, s * w * 0.47, 0.1, 0)
    }
  }
}

/** OMEGA residential line: levels 1 to 6, each adds a tier or fitting. */
export function omegaResidence(x: Ctx, kind: "omega_pod" | "omega_loft" | "omega_spire") {
  const { o, w, h, j } = x
  const L = Math.max(1, Math.min(6, Math.floor(x.level)))
  const accent = kind === "omega_pod" ? "#4ad9c5" : kind === "omega_loft" ? "#7a5cff" : "#ffb347"
  const towers = kind === "omega_loft" ? 2 : 1
  o.box(DARK, w * 0.96, 0.1, h * 0.96, 0, 0.05, 0)
  for (let t = 0; t < towers; t++) {
    const ox = towers === 2 ? (t === 0 ? -w * 0.22 : w * 0.22) : 0
    const base = Math.min(w / towers, h) * (0.62 + 0.06 * j(1))
    let y = 0.1
    for (let i = 0; i < L; i++) {
      const sh = (kind === "omega_spire" ? 0.42 : 0.34) * (0.95 + 0.1 * j(2))
      const s = base * (1 - i * 0.1)
      o.box(i % 2 === 0 ? "#566079" : "#6a7590", s, sh, s, ox, y + sh / 2, 0)
      o.box(accent, s * 1.02, 0.04, s * 1.02, ox, y + sh, 0).glow()
      y += sh + 0.04
    }
    if (L >= 2) o.torus(accent, base * 0.62, 0.03, ox, 0.3, 0, [PI / 2, 0, 0]).glow()
    if (L >= 4) o.cyl("#cfd6da", 0.02, 0.03, 0.7, ox, y + 0.35, 0, 5)
    if (L >= 5) o.dome("#9ad0f5", base * 0.28, ox, y, 0)
    if (L >= 6) o.torus(accent, base * 0.5, 0.025, ox, y + 0.5, 0, [PI / 2, 0, 0]).glow()
    if (kind === "omega_spire") o.cone(accent, 0.1, 0.5 + 0.1 * L, ox, y + 0.25 + (L >= 5 ? base * 0.28 : 0), 0, 6)
  }
  if (L >= 3) o.box("#8fa3c4", 0.12, 0.08, h * 0.5, w * 0.45, 0.7, 0) // Sky_Bridge landing
  if (towers === 2 && L >= 2) o.box("#8fa3c4", w * 0.36, 0.1, 0.16, 0, 0.45, 0)
}

// ---------------------------------------------------------------------------
// industry

export function industrial(x: Ctx, s: Spec) {
  const { o, w, h, j } = x
  const [wall, roof, acc] = s.c
  const f = s.f ?? []
  const cnt = (k: string) => f.filter((t) => t === k).length
  const sc = 0.82 + 0.12 * j(1)
  const hh = 0.55 + 0.25 * j(2)
  o.box("#8a8478", w * 0.96, 0.08, h * 0.96, 0, 0.04, 0)
  o.box(wall, w * sc, hh, h * 0.46, 0, 0.08 + hh / 2, -h * 0.2)
  if (cnt("saw")) {
    for (let i = 0; i < 3; i++) o.box(roof, w * sc * 0.3, 0.05, h * 0.5, (i - 1) * w * sc * 0.32, 0.08 + hh + 0.12, -h * 0.2, [0, 0, 0.5])
  } else o.box(roof, w * sc * 1.03, 0.1, h * 0.5, 0, 0.08 + hh + 0.05, -h * 0.2)
  if (cnt("dome")) o.dome(acc, 0.3 + 0.1 * j(3), -w * 0.2, 0.18 + hh, -h * 0.2)
  const stacks = s.n ?? 0
  for (let i = 0; i < stacks; i++) {
    const sx = (i - (stacks - 1) / 2) * w * 0.2 + w * 0.12
    const sh = 0.7 + 0.15 * i + 0.2 * j(4)
    o.cyl("#8d99a5", 0.1, 0.15, sh, sx, 0.08 + hh + sh / 2, -h * 0.32, 8)
    o.cyl(acc, 0.11, 0.11, 0.08, sx, 0.08 + hh + sh, -h * 0.32, 8)
  }
  for (let k = 0; k < cnt("tank"); k++) o.cyl("#cfd6da", 0.3, 0.3, 0.55 + 0.1 * k, w * 0.3 - k * 0.8, 0.35 + 0.05 * k, h * 0.26, 12).cyl(acc, 0.31, 0.31, 0.06, w * 0.3 - k * 0.8, 0.6 + 0.1 * k, h * 0.26, 12)
  for (let k = 0; k < cnt("silo"); k++) {
    const sx = -w * 0.32 + k * 0.62
    o.cyl("#e8e4d4", 0.26, 0.26, 1.0 + 0.15 * k, sx, 0.58 + 0.07 * k, h * 0.22, 12)
    o.dome(acc, 0.26, sx, 1.08 + 0.15 * k, h * 0.22)
  }
  if (cnt("kiln")) {
    o.dome("#a85a3a", 0.42, w * 0.3, 0.08, h * 0.05)
    o.box("#2e2e34", 0.26, 0.24, 0.1, w * 0.3, 0.2, h * 0.05 + 0.4)
  }
  if (cnt("belt")) o.box("#5d6670", 0.16, 0.08, h * 0.42, -w * 0.05, 0.4, h * 0.12, [0.45, 0, 0])
  if (cnt("pipes")) o.cyl("#9aa5ad", 0.07, 0.07, w * 0.6, 0, 0.3, h * 0.03, 8, [0, 0, PI / 2])
  if (cnt("crane")) {
    o.box("#e8863a", 0.1, 1.5, 0.1, -w * 0.38, 0.8, h * 0.3)
    o.box("#e8863a", w * 0.4, 0.08, 0.08, -w * 0.2, 1.52, h * 0.3)
  }
  if (cnt("yardpile")) {
    o.cone(acc, 0.38, 0.45, -w * 0.18, 0.3, h * 0.33, 6)
    o.cone(roof, 0.3, 0.35, -w * 0.05, 0.25, h * 0.36, 6)
  }
}

// ---------------------------------------------------------------------------
// commercial

export function shop(x: Ctx, s: Spec) {
  const { o, w, h, j } = x
  const wall = x.wall ?? s.c[0]
  const trim = x.roof ?? s.c[1]
  const sign = s.c[2]
  const f = s.f ?? []
  const floors = s.n ?? 1
  const sc = 0.82 + 0.1 * j(1)
  const hs = x.heightScale ?? 1
  const hh = floors * 0.46 * (0.92 + 0.16 * j(2)) * hs
  const d = h * 0.74
  o.box("#b8b2a2", w * 0.94, 0.05, h * 0.94, 0, 0.025, 0)
  o.box(wall, w * sc, hh, d, 0, 0.05 + hh / 2, -h * 0.05)
  o.box(GLASS, w * sc * 0.55, hh * 0.4 / floors + 0.1, 0.05, 0, 0.05 + 0.3, -h * 0.05 + d / 2 + 0.01)
  const top = 0.05 + hh
  if (f.includes("gable")) gable(o, trim, w * sc, d * 1.04, top, 0.28 + 0.1 * j(3))
  else if (f.includes("dome")) {
    o.box(trim, w * sc * 1.04, 0.08, d * 1.04, 0, top + 0.04, -h * 0.05)
    o.dome(sign, Math.min(w, h) * 0.26, 0, top + 0.08, -h * 0.05)
  } else if (f.includes("saw")) for (let i = 0; i < 2; i++) o.box(trim, w * sc * 0.5, 0.05, d, (i - 0.5) * w * sc * 0.5, top + 0.12, -h * 0.05, [0, 0, 0.45])
  else o.box(trim, w * sc * 1.04, 0.1, d * 1.04, 0, top + 0.05, -h * 0.05)
  if (f.includes("clock")) {
    o.box(wall, 0.3, 0.5, 0.3, w * 0.28, top + 0.35, -h * 0.2)
    o.cyl("#f5f0e0", 0.12, 0.12, 0.04, w * 0.28, top + 0.45, -h * 0.2 + 0.16, 12, [PI / 2, 0, 0])
  }
  if (f.includes("awning")) o.box(sign, w * sc * 0.8, 0.05, 0.3, 0, 0.05 + hh * 0.62, -h * 0.05 + d / 2 + 0.14, [0.45, 0, 0])
  if (f.includes("chimney")) o.box("#6d4c33", 0.14, 0.3, 0.14, -w * 0.3, top + 0.2, -h * 0.2)
  if (f.includes("steps")) {
    o.box(STONE, w * 0.4, 0.05, 0.14, 0, 0.07, -h * 0.05 + d / 2 + 0.07)
    o.box(STONE, w * 0.32, 0.05, 0.14, 0, 0.12, -h * 0.05 + d / 2 + 0.01)
  }
  if (f.includes("banner")) for (const sx of [-1, 1]) o.cyl("#cfd6da", 0.02, 0.02, 0.8, sx * w * 0.4, 0.4, h * 0.38, 5).box(sign, 0.04, 0.3, 0.2, sx * w * 0.4, 0.62, h * 0.38)
  if (f.includes("pole")) o.cyl("#6d4c33", 0.03, 0.03, 0.9, w * 0.38, 0.45, h * 0.36, 6).cyl(sign, 0.16, 0.16, 0.04, w * 0.38, 0.88, h * 0.36, 14, [PI / 2, 0, 0])
  if (f.includes("round")) o.cyl(sign, 0.18, 0.18, 0.05, 0, top + 0.28, -h * 0.05 + d / 2 - 0.05, 14, [PI / 2, 0, 0]).glow()
  if (f.includes("cone")) o.cone(sign, 0.16, 0.34, 0, top + 0.27, 0, 8)
  if (f.includes("sign")) o.box(sign, w * sc * 0.4, 0.14, 0.05, 0, top - 0.16, -h * 0.05 + d / 2 + 0.03).glow()
  if (f.includes("crates")) {
    o.box("#c9a06a", 0.28, 0.24, 0.28, -w * 0.32, 0.17, h * 0.36)
    o.box("#a8855a", 0.24, 0.2, 0.24, -w * 0.18, 0.15, h * 0.38)
  }
  if (f.includes("canopy")) for (const sx of [-1, 1]) o.cyl("#8a6f4d", 0.03, 0.03, 0.5, sx * w * sc * 0.4, 0.3, h * 0.36, 5)
  if (f.includes("canopy")) o.box(sign, w * sc * 0.9, 0.05, 0.4, 0, 0.56, h * 0.36)
  if (f.includes("vault")) o.cyl("#e8c85a", 0.2, 0.2, 0.06, 0, top + 0.18, -h * 0.05, 16)
  if (f.includes("dock")) {
    o.box("#6d7a86", w * 0.9, 0.08, h * 0.3, 0, 0.09, h * 0.34)
    o.box("#e8863a", 0.1, 1.1, 0.1, w * 0.36, 0.6, h * 0.34)
    o.box("#e8863a", w * 0.3, 0.08, 0.08, w * 0.22, 1.12, h * 0.34)
  }
  if (f.includes("globe")) o.sphere(GLASS, 0.34, 0, top + 0.5, 0).torus(sign, 0.38, 0.02, 0, top + 0.5, 0, [PI / 2.3, 0, 0])
  if (f.includes("tiers")) for (const t of [0.7, 0.45]) o.box(trim, w * sc * t, 0.5, d * t, 0, top + 0.1 + (0.7 - t) * 2, -h * 0.05)
  if (f.includes("display")) for (const sx of [-1, 1]) o.box(GLASS, w * sc * 0.22, hh * 0.35, 0.05, sx * w * sc * 0.33, 0.05 + hh * 0.4, -h * 0.05 + d / 2 + 0.02)
  if (f.includes("skylight")) for (const k of [-1, 0, 1]) o.box(GLASS, w * 0.1, 0.16, 0.5, k * w * 0.2, top + 0.18, -h * 0.05)
}

// ---------------------------------------------------------------------------
// civic halls, towers, stations and gardens

export function hall(x: Ctx, s: Spec) {
  const { o, w, h, j } = x
  const [wall, trim, acc] = s.c
  const f = s.f ?? []
  const floors = s.n ?? 1
  const sc = 0.78 + 0.1 * j(1)
  const hh = (0.5 + 0.25 * j(2)) * floors
  o.box(STONE, w * 0.94, 0.06, h * 0.94, 0, 0.03, 0)
  o.box(wall, w * sc, hh, h * 0.6, 0, 0.06 + hh / 2, -h * 0.08)
  const top = 0.06 + hh
  const cols = f.includes("columns") ? 4 : 0
  for (let i = 0; i < cols; i++) o.cyl("#f5f0e0", 0.045, 0.05, hh * 0.9, (i - (cols - 1) / 2) * w * sc * 0.24, 0.06 + hh * 0.45, h * 0.26, 8)
  if (f.includes("pediment")) gable(o, trim, w * sc * 1.02, 0.5, top, 0.2)
  else o.box(trim, w * sc * 1.04, 0.09, h * 0.64, 0, top + 0.045, -h * 0.08)
  if (f.includes("dome")) o.dome(acc, Math.min(w, h) * 0.28, 0, top + 0.09, -h * 0.08)
  if (f.includes("tower")) {
    o.box(wall, 0.3, 0.7, 0.3, w * 0.3, top + 0.35, -h * 0.2)
    o.cone(acc, 0.26, 0.3, w * 0.3, top + 0.85, -h * 0.2, 4)
  }
  if (f.includes("marquee")) o.box(acc, w * sc * 0.6, 0.12, 0.3, 0, 0.5, h * 0.3).glow()
  if (f.includes("bell")) o.cone(acc, 0.16, 0.2, 0, top + 0.34, -h * 0.08, 8)
  if (f.includes("rings")) for (const k of [0.3, 0.2]) o.torus(acc, Math.min(w, h) * k, 0.025, 0, top + 0.35, -h * 0.08, [PI / 2.5 + k, 0, k])
  if (f.includes("masks")) for (const sx of [-1, 1]) o.sphere(acc, 0.1, sx * w * 0.15, hh * 0.8, h * 0.23)
  if (f.includes("neon")) o.box(acc, w * sc * 0.8, 0.1, 0.05, 0, hh * 0.8, h * 0.23).glow()
  if (f.includes("shell")) o.cyl(trim, 0.5, 0.5, 0.5, 0, 0.35, h * 0.3, 14, [0, 0, 0]).dome(acc, 0.5, 0, 0.6, h * 0.3)
  if (f.includes("sawtooth")) for (let i = 0; i < 3; i++) o.box(acc, w * sc * 0.3, 0.05, h * 0.5, (i - 1) * w * sc * 0.32, top + 0.14, -h * 0.08, [0, 0, 0.5])
  if (f.includes("flag")) o.cyl("#cfd6da", 0.02, 0.02, 0.9, -w * 0.4, top + 0.4, h * 0.3, 5).box(acc, 0.28, 0.16, 0.02, -w * 0.4 + 0.15, top + 0.75, h * 0.3)
  if (f.includes("glass")) o.box(GLASS, w * sc * 0.9, hh * 0.5, 0.04, 0, 0.06 + hh * 0.5, h * 0.23)
  if (f.includes("lights")) for (const k of [-1, 0, 1]) o.sphere(acc, 0.06, k * w * 0.22, top + 0.16, h * 0.2).glow()
}

export function tower(x: Ctx, s: Spec) {
  const { o, w, h, j } = x
  const [wall, trim, acc] = s.c
  const f = s.f ?? []
  const th = 1.0 + 0.6 * j(1) + (s.n ?? 0) * 0.3
  o.box(STONE, w * 0.9, 0.08, h * 0.9, 0, 0.04, 0)
  o.box("#8d8578", w * 0.5, 0.2, h * 0.5, 0, 0.18, 0)
  if (f.includes("obelisk")) {
    o.box(wall, 0.34, th, 0.34, 0, 0.28 + th / 2, 0)
    o.cone(trim, 0.26, 0.3, 0, 0.28 + th + 0.15, 0, 4)
  } else if (f.includes("needle")) {
    o.cyl(wall, 0.06, 0.16, th * 1.4, 0, 0.28 + th * 0.7, 0, 8)
    o.cyl(trim, 0.42, 0.34, 0.16, 0, 0.28 + th * 1.0, 0, 16)
    o.cone(acc, 0.06, 0.4, 0, 0.28 + th * 1.4 + 0.2, 0, 6)
  } else if (f.includes("clock")) {
    o.box(wall, 0.5, th, 0.5, 0, 0.28 + th / 2, 0)
    for (const [rx, rz, rot] of [[0, 0.26, 0], [0.26, 0, PI / 2]] as const) o.cyl("#f5f0e0", 0.16, 0.16, 0.04, rx, 0.28 + th * 0.85, rz, 16, [PI / 2, rot, 0])
    o.cone(trim, 0.42, 0.45, 0, 0.28 + th + 0.22, 0, 4)
  } else if (f.includes("statue")) {
    o.box(trim, 0.5, 0.5, 0.5, 0, 0.45, 0)
    o.cyl(wall, 0.12, 0.2, 0.7, 0, 1.05, 0, 8)
    o.sphere(wall, 0.14, 0, 1.5, 0)
    o.box(wall, 0.5, 0.06, 0.08, 0, 1.2, 0, [0, 0, 0.3])
  } else if (f.includes("chime")) {
    o.cyl("#6d4c33", 0.04, 0.05, 1.0, 0, 0.55, 0, 6)
    o.box("#6d4c33", 0.6, 0.04, 0.04, 0, 1.05, 0)
    for (let i = 0; i < 4; i++) o.cyl(acc, 0.025, 0.025, 0.3 + i * 0.05, -0.24 + i * 0.16, 0.85 - i * 0.02, 0, 6)
  } else {
    // stacked lofts
    const t = 3 + (s.n ?? 0)
    for (let i = 0; i < t; i++) o.box(i % 2 ? trim : wall, w * (0.62 - i * 0.05), 0.42, h * (0.62 - i * 0.05), (i % 2) * 0.06, 0.3 + i * 0.44, 0)
    if (f.includes("dish")) o.dome(acc, 0.22, 0.1, 0.3 + t * 0.44, 0)
  }
}

export function station(x: Ctx, s: Spec) {
  const { o, w, h, j } = x
  const [wall, roof, acc] = s.c
  const f = s.f ?? []
  o.box("#6f6f78", w * 0.94, 0.08, h * 0.94, 0, 0.04, 0)
  const ph = 0.5 + 0.2 * j(1)
  if (f.includes("stairs")) {
    for (let i = 0; i < 4; i++) o.box("#8a8f96", w * 0.4, 0.08, 0.14, 0, 0.1 + i * 0.07, h * 0.3 - i * 0.14)
    o.box(roof, w * 0.5, 0.06, h * 0.55, 0, 0.55, -h * 0.05)
    for (const sx of [-1, 1]) o.cyl(wall, 0.04, 0.04, 0.45, sx * w * 0.22, 0.3, -h * 0.28, 6)
    o.cyl(acc, 0.12, 0.12, 0.04, 0, 0.7, h * 0.12, 14, [PI / 2, 0, 0]).glow()
  } else if (f.includes("terminal")) {
    o.box(GLASS, w * 0.86, 0.5, h * 0.4, 0, 0.33, h * 0.1)
    o.box(roof, w * 0.9, 0.08, h * 0.44, 0, 0.62, h * 0.1, [0.12, 0, 0])
    o.cyl(wall, 0.1, 0.12, 0.9, -w * 0.32, 0.5, -h * 0.28, 8)
    o.cyl(acc, 0.2, 0.2, 0.12, -w * 0.32, 1.0, -h * 0.28, 8)
  } else if (f.includes("rail")) {
    o.box(wall, w * 0.7, 0.45, h * 0.35, 0, 0.3, -h * 0.2)
    o.box(roof, w * 0.78, 0.08, h * 0.4, 0, 0.56, -h * 0.2)
    for (const s2 of [-1, 1]) o.box("#8d96a0", 0.04, 0.05, h * 0.9, s2 * w * 0.12, 0.1, h * 0.05)
    o.box(acc, 0.2, 0.2, 0.06, w * 0.3, 0.7, -h * 0.02)
  } else {
    // open shelter / depot
    const n = f.includes("depot") ? 3 : 2
    o.box(roof, w * 0.86, 0.06, h * 0.5, 0, 0.62 + ph * 0.1, -h * 0.1)
    for (let i = 0; i < n + 1; i++) o.cyl("#8a8f96", 0.03, 0.03, 0.5, (i / n - 0.5) * w * 0.8, 0.35, -h * 0.3, 5)
    if (f.includes("cars")) for (let i = 0; i < 2; i++) o.box(i ? "#f0c24c" : "#e8e4d4", 0.5, 0.18, 0.28, (i - 0.5) * w * 0.4, 0.17, h * 0.22)
    if (f.includes("bus")) o.box(acc, w * 0.55, 0.3, 0.3, 0, 0.23, h * 0.25)
    if (f.includes("tram")) o.box(acc, w * 0.4, 0.28, 0.26, 0, 0.22, h * 0.25).box("#f5f0e0", w * 0.42, 0.04, 0.28, 0, 0.38, h * 0.25)
    if (f.includes("bench")) o.box("#8a6f4d", w * 0.3, 0.06, 0.12, 0, 0.18, -h * 0.28)
  }
  o.box(wall, 0.12, 0.12, 0.12, w * 0.4 - 0.02 * j(2), 0.14, h * 0.4)
}

export function garden(x: Ctx, s: Spec) {
  const { o, w, h, j } = x
  const [ground, accent, extra] = s.c
  const f = s.f ?? []
  o.box(ground, w * 0.96, 0.08, h * 0.96, 0, 0.04, 0)
  const n = s.n ?? 4
  if (f.includes("fountain")) {
    o.cyl("#c9c2b4", 0.46, 0.5, 0.14, 0, 0.14, 0, 16)
    o.cyl("#7fb3d9", 0.38, 0.38, 0.12, 0, 0.17, 0, 16)
    o.cyl("#e8e4d4", 0.06, 0.1, 0.4 + 0.2 * j(1), 0, 0.4, 0, 8)
    o.sphere("#cfe8f5", 0.1, 0, 0.62 + 0.2 * j(1), 0)
  }
  if (f.includes("pond")) {
    o.cyl("#8a7a5f", 0.5, 0.52, 0.1, 0, 0.1, 0, 18)
    o.cyl("#4a9fd0", 0.44, 0.44, 0.08, 0, 0.12, 0, 18)
    for (let i = 0; i < 3; i++) o.sphere(i === 1 ? "#f0f0f0" : "#e87a3a", 0.05, (i - 1) * 0.16, 0.17, (i % 2) * 0.12)
  }
  if (f.includes("beds")) for (let i = 0; i < n; i++) {
    const a = (i / n) * PI * 2
    o.box(i % 2 ? accent : extra, w * 0.2, 0.12, h * 0.2, Math.cos(a) * w * 0.28, 0.12, Math.sin(a) * h * 0.28)
  }
  if (f.includes("trees")) for (let i = 0; i < n; i++) {
    const a = (i / n) * PI * 2 + 0.4
    o.cyl("#6d4c2f", 0.04, 0.05, 0.3, Math.cos(a) * w * 0.33, 0.23, Math.sin(a) * h * 0.33, 6).cone(accent, 0.24, 0.5, Math.cos(a) * w * 0.33, 0.62, Math.sin(a) * h * 0.33, 6)
  }
  if (f.includes("greenhouse")) {
    o.box(GLASS, w * 0.6, 0.45, h * 0.5, 0, 0.3, 0)
    o.dome(GLASS, Math.min(w, h) * 0.26, 0, 0.52, 0)
    o.box(accent, w * 0.62, 0.05, h * 0.52, 0, 0.07, 0)
  }
  if (f.includes("zen")) {
    for (const [rx, rz, r] of [[-0.25, -0.2, 0.16], [0.1, 0.25, 0.12], [0.28, -0.1, 0.2]] as const) o.sphere("#8d8a85", r, rx * w, r * 0.6 + 0.08, rz * h)
    for (let i = 0; i < 4; i++) o.box("#d9d2c0", w * 0.7, 0.01, 0.03, 0, 0.09, (i - 1.5) * 0.14)
    o.cyl("#6d4c2f", 0.03, 0.04, 0.4, w * 0.3, 0.28, h * 0.28, 5).cone(accent, 0.22, 0.3, w * 0.3, 0.6, h * 0.28, 6)
  }
  if (f.includes("terrace")) for (let i = 0; i < 3; i++) o.box(i % 2 ? accent : extra, w * (0.9 - i * 0.22), 0.14, h * (0.9 - i * 0.22), 0, 0.15 + i * 0.14, 0)
  if (f.includes("square")) {
    o.box("#d9d2c2", w * 0.6, 0.04, h * 0.6, 0, 0.1, 0)
    o.cyl("#8a8f96", 0.03, 0.03, 0.7, w * 0.28, 0.4, h * 0.28, 5).sphere("#f5e9a0", 0.08, w * 0.28, 0.78, h * 0.28).glow()
    o.box(accent, 0.3, 0.06, 0.1, -w * 0.25, 0.14, h * 0.25)
  }
  if (f.includes("lanterns")) for (let i = 0; i < 5; i++) {
    const a = (i / 5) * PI * 2
    o.cyl("#6d4c33", 0.02, 0.02, 0.5, Math.cos(a) * w * 0.36, 0.3, Math.sin(a) * h * 0.36, 5).sphere("#ffcf66", 0.07, Math.cos(a) * w * 0.36, 0.6, Math.sin(a) * h * 0.36).glow()
  }
  if (f.includes("aurora")) {
    o.box("#3d4458", w * 0.6, 0.1, h * 0.6, 0, 0.12, 0)
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) o.cyl("#cfd6da", 0.05, 0.05, 1.0, sx * w * 0.26, 0.6, sz * h * 0.26, 6)
    for (let i = 0; i < 3; i++) o.box(["#59d9a0", "#7a5cff", "#4ad9c5"][i], w * 0.62, 0.05, h * 0.2, 0, 1.15 + i * 0.07, (i - 1) * h * 0.2, [0.2 * (i - 1), 0, 0]).glow()
  }
  if (f.includes("arch")) {
    for (const sx of [-1, 1]) o.box(accent, 0.2, 0.9, 0.2, sx * w * 0.28, 0.5, 0)
    o.box(accent, w * 0.64, 0.2, 0.2, 0, 1.0, 0)
    o.sphere("#ffcf66", 0.1, 0, 0.8, 0).glow()
  }
  if (f.includes("bench")) {
    o.box("#8a6f4d", w * 0.5, 0.08, 0.2, 0, 0.18, 0)
    for (let i = 0; i < 6; i++) o.box(["#e87a3a", "#4a9fd0", "#f0c24c", "#7fbf6a", "#d95f9a", "#8a6fd6"][i], w * 0.07, 0.02, 0.16, (i - 2.5) * w * 0.08, 0.23, 0)
  }
  if (f.includes("glass")) {
    o.box(GLASS, w * 0.6, 0.55, h * 0.6, 0, 0.35, 0)
    gable(o, "#dfe9f0", w * 0.64, h * 0.64, 0.63, 0.25)
    o.box(accent, w * 0.64, 0.04, h * 0.64, 0, 0.09, 0)
  }
}

export function shrine(x: Ctx, s: Spec) {
  const { o, w, h, j } = x
  const [wall, roof, acc] = s.c
  const f = s.f ?? []
  const tiers = f.includes("temple") ? 3 : 1
  o.box("#bdb6a6", w * 0.94, 0.08, h * 0.94, 0, 0.04, 0)
  let y = 0.08
  for (let i = 0; i < tiers; i++) {
    const s2 = (0.66 - i * 0.16) * (0.96 + 0.08 * j(1))
    const bh = 0.3 + 0.04 * j(2)
    o.box(wall, w * s2, bh, h * s2, 0, y + bh / 2, 0)
    o.cone(roof, w * s2 * 0.82, 0.24, 0, y + bh + 0.12, 0, 4)
    y += bh + 0.22
  }
  o.cyl(acc, 0.03, 0.03, 0.3, 0, y + 0.1, 0, 5)
  const emblem = f.find((t) => t.startsWith("emblem:"))?.slice(7)
  if (emblem === "dawn") o.sphere("#ffcf66", 0.12, 0, y + 0.32, 0).glow()
  else if (emblem === "lotus") for (let i = 0; i < 6; i++) o.cone("#f5a0c0", 0.07, 0.2, Math.cos((i / 6) * PI * 2) * 0.14, y + 0.28, Math.sin((i / 6) * PI * 2) * 0.14, 5)
  else if (emblem === "star") {
    o.cone("#f5e9a0", 0.12, 0.3, 0, y + 0.36, 0, 5).glow()
    o.cone("#f5e9a0", 0.12, 0.3, 0, y + 0.36, 0, 5)
  } else if (emblem === "stone") for (let i = 0; i < 5; i++) o.box("#8d8a85", 0.12, 0.34, 0.1, Math.cos((i / 5) * PI * 2) * w * 0.4, 0.25, Math.sin((i / 5) * PI * 2) * h * 0.4)
  else if (emblem === "tide") o.torus("#4a9fd0", 0.2, 0.04, 0, y + 0.3, 0, [PI / 2, 0, 0])
  else if (emblem === "grove") for (let i = 0; i < 3; i++) o.cyl("#6d4c2f", 0.03, 0.04, 0.2, (i - 1) * w * 0.3, 0.18, h * 0.38, 5).cone("#4c8a3d", 0.16, 0.34, (i - 1) * w * 0.3, 0.45, h * 0.38, 6)
  else if (emblem === "ember") for (let i = 0; i < 3; i++) o.cone(i === 1 ? "#ffb347" : "#e8503a", 0.09, 0.28 + 0.06 * i, (i - 1) * 0.12, y + 0.36, 0, 5).glow()
  if (f.includes("gate")) for (const sx of [-1, 1]) o.cyl("#c94f42", 0.04, 0.04, 0.5, sx * w * 0.18, 0.33, h * 0.42, 6)
}

export function stadium(x: Ctx, s: Spec) {
  const { o, w, h, j } = x
  const [wall, roof, acc] = s.c
  const f = s.f ?? []
  o.box("#8a8478", w * 0.96, 0.06, h * 0.96, 0, 0.03, 0)
  if (f.includes("racetrack")) {
    o.cyl("#a8825a", w * 0.46, w * 0.46, 0.05, 0, 0.08, 0, 24)
    o.cyl("#5da24a", w * 0.3, w * 0.3, 0.06, 0, 0.1, 0, 24)
    o.box(wall, w * 0.5, 0.25, 0.12, 0, 0.2, h * 0.44)
    o.box(acc, 0.04, 0.5, 0.04, w * 0.1, 0.3, h * 0.44)
  } else if (f.includes("wheel")) {
    o.torus(acc, 0.55 + 0.1 * j(1), 0.03, 0, 0.9, 0, [0, 0, 0])
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * PI * 2
      o.box(wall, 0.12, 0.12, 0.12, Math.cos(a) * (0.55 + 0.1 * j(1)), 0.9 + Math.sin(a) * (0.55 + 0.1 * j(1)), 0)
    }
    o.box("#8a8f96", 0.06, 0.9, 0.06, -0.3, 0.45, 0, [0, 0, 0.3]).box("#8a8f96", 0.06, 0.9, 0.06, 0.3, 0.45, 0, [0, 0, -0.3])
    o.cone(roof, 0.3, 0.3, w * 0.3, 0.2, h * 0.3, 6)
  } else {
    o.cyl(wall, w * 0.46, w * 0.38, 0.5, 0, 0.3, 0, 20)
    o.cyl("#5da24a", w * 0.32, w * 0.32, 0.52, 0, 0.3, 0, 20)
    o.torus(roof, w * 0.44, 0.04, 0, 0.56, 0, [PI / 2, 0, 0])
    for (const sx of [-1, 1]) o.cyl("#cfd6da", 0.02, 0.02, 0.9, sx * w * 0.4, 0.5, sx * h * 0.4, 5).sphere("#fff2b0", 0.07, sx * w * 0.4, 0.96, sx * h * 0.4).glow()
  }
}

/** Hot-spot, market and seasonal one-off buildings. */
export function pavilion(x: Ctx, s: Spec) {
  const { o, w, h, j } = x
  const [wall, roof, acc] = s.c
  const f = s.f ?? []
  o.box("#b8ad96", w * 0.96, 0.06, h * 0.96, 0, 0.03, 0)
  if (f.includes("treehouse")) {
    o.cyl("#6d4c2f", 0.12, 0.16, 0.8, 0, 0.45, 0, 8)
    o.box(wall, w * 0.5, 0.3, h * 0.5, 0, 0.95, 0)
    o.cone("#4c8a3d", 0.6, 0.6, 0, 1.35, 0, 6)
    o.box(acc, 0.2, 0.05, 0.4, w * 0.3, 0.6, 0, [0, 0, -0.5])
  } else if (f.includes("tents")) {
    for (let i = 0; i < 3; i++) o.cone([acc, roof, wall][i], 0.38, 0.5 + 0.08 * i, (i - 1) * w * 0.3, 0.31 + 0.04 * i, (i % 2 ? -1 : 1) * h * 0.15, 4)
    o.cyl("#c9a06a", 0.03, 0.03, 0.6, 0, 0.35, h * 0.3, 5).box(acc, 0.4, 0.05, 0.2, 0, 0.65, h * 0.3)
  } else if (f.includes("pier")) {
    o.box("#4a9fd0", w * 0.94, 0.04, h * 0.4, 0, 0.07, -h * 0.28)
    o.box("#8a6f4d", w * 0.9, 0.06, 0.4, 0, 0.12, h * 0.05)
    for (let i = 0; i < 5; i++) o.cyl("#5d4a33", 0.03, 0.03, 0.2, (i - 2) * w * 0.2, 0.08, h * 0.05 + 0.18, 5)
    o.box(wall, w * 0.4, 0.34, 0.3, -w * 0.2, 0.3, h * 0.3)
    o.box("#c9a06a", 0.2, 0.2, 0.2, w * 0.25, 0.22, h * 0.3)
    o.cyl("#e8863a", 0.03, 0.03, 0.7, w * 0.35, 0.45, -h * 0.1, 5)
  } else if (f.includes("lodge")) {
    gable(o, roof, w * 0.7, h * 0.7, 0.2, 0.55 + 0.1 * j(1))
    o.box(wall, w * 0.6, 0.35, h * 0.6, 0, 0.25, 0)
    o.sphere(acc, 0.08, 0, 0.9, 0).glow()
  } else if (f.includes("resort")) {
    for (let i = 0; i < 3; i++) o.cyl("#9a7b52", 0.03, 0.05, 0.7, (i - 1) * w * 0.3, 0.4, (i % 2 ? 1 : -1) * h * 0.28, 5).cone("#4c9a4a", 0.3, 0.18, (i - 1) * w * 0.3, 0.8, (i % 2 ? 1 : -1) * h * 0.28, 6)
    o.cone(roof, 0.5, 0.35, 0, 0.3, 0, 8)
    o.box(wall, 0.5, 0.25, 0.5, 0, 0.14, 0)
    o.cyl("#4a9fd0", 0.3, 0.3, 0.04, w * 0.25, 0.08, h * 0.28, 14)
  } else if (f.includes("food")) {
    o.box(roof, w * 0.8, 0.05, h * 0.8, 0, 0.7, 0)
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) o.cyl("#8a8f96", 0.03, 0.03, 0.62, sx * w * 0.38, 0.38, sz * h * 0.38, 5)
    for (let i = 0; i < 4; i++) o.cyl(["#d95f4b", "#4a9fd0", "#f0c24c", "#7fbf6a"][i], 0.12, 0.12, 0.16, (i % 2 ? 1 : -1) * w * 0.2, 0.18, (i < 2 ? 1 : -1) * h * 0.2, 8)
    o.box(wall, w * 0.5, 0.3, 0.2, 0, 0.2, -h * 0.34)
  } else if (f.includes("stalls")) {
    for (let i = 0; i < 4; i++) {
      const sx = (i % 2 ? 1 : -1) * w * 0.26
      const sz = (i < 2 ? 1 : -1) * h * 0.24
      o.box(wall, 0.4, 0.3, 0.3, sx, 0.2, sz)
      o.box([acc, roof][i % 2], 0.46, 0.05, 0.36, sx, 0.4, sz, [0.2, 0, 0])
    }
    for (let i = 0; i < 6; i++) o.sphere("#ffcf66", 0.04, (i - 2.5) * w * 0.15, 0.78, 0).glow()
    o.box("#5d4a33", w * 0.8, 0.01, 0.01, 0, 0.78, 0)
  } else if (f.includes("beach")) {
    o.box("#e8d29a", w * 0.94, 0.05, h * 0.94, 0, 0.07, 0)
    for (let i = 0; i < 3; i++) o.cyl("#cfd6da", 0.02, 0.02, 0.5, (i - 1) * w * 0.3, 0.33, (i % 2 ? 1 : -1) * h * 0.2, 5).cone([acc, roof, wall][i], 0.26, 0.14, (i - 1) * w * 0.3, 0.6, (i % 2 ? 1 : -1) * h * 0.2, 8)
    o.box(wall, w * 0.4, 0.3, 0.3, 0, 0.22, -h * 0.34)
  } else if (f.includes("rooftop")) {
    o.box(wall, w * 0.7, 1.0 + 0.2 * j(1), h * 0.7, 0, 0.55, 0)
    o.box(roof, w * 0.74, 0.06, h * 0.74, 0, 1.1 + 0.2 * j(1), 0)
    for (const sx of [-1, 1]) o.cyl("#cfd6da", 0.025, 0.025, 0.3, sx * w * 0.3, 1.3 + 0.2 * j(1), 0, 5)
    o.box(acc, w * 0.6, 0.04, 0.5, 0, 1.45 + 0.2 * j(1), 0).glow()
  } else if (f.includes("bluebox")) {
    o.box(wall, w * 0.8, 0.4, h * 0.7, 0, 0.26, 0)
    o.box(roof, w * 0.84, 0.06, h * 0.74, 0, 0.5, 0)
  }
}

export function kiosk(x: Ctx, s: Spec) {
  const { o, w, h, j } = x
  const [wall, roof, acc] = s.c
  o.box("#8a8478", w * 0.9, 0.05, h * 0.9, 0, 0.025, 0)
  o.box(wall, w * 0.5, 0.42 + 0.1 * j(1), h * 0.4, 0, 0.26, 0)
  o.box(roof, w * 0.6, 0.06, h * 0.5, 0, 0.5 + 0.1 * j(1), 0, [0.12, 0, 0])
  o.box(acc, w * 0.36, 0.16, 0.04, 0, 0.3, h * 0.21).glow()
  if ((s.f ?? []).includes("ticket")) o.cone(acc, 0.1, 0.2, w * 0.3, 0.16, h * 0.3, 5)
}

// ---------------------------------------------------------------------------
// storage and water stand-ins

export function warehouse(x: Ctx, kind: "warehouse" | "neostorage") {
  const { o, w, h, j } = x
  o.box("#8a8478", w * 0.96, 0.06, h * 0.96, 0, 0.03, 0)
  if (kind === "warehouse") {
    const hh = 0.55 + 0.1 * j(1)
    o.box("#c9a97e", w * 0.9, hh, h * 0.8, 0, 0.06 + hh / 2, 0)
    gable(o, "#8a6f4d", w * 0.94, h * 0.84, 0.06 + hh, 0.3)
    for (let i = 0; i < 3; i++) o.box("#6d5a3f", w * 0.2, hh * 0.7, 0.05, (i - 1) * w * 0.28, 0.06 + hh * 0.35, h * 0.41)
  } else {
    o.cyl("#566079", w * 0.34, w * 0.38, 0.9, 0, 0.5, 0, 16)
    o.torus("#4ad9c5", w * 0.36, 0.03, 0, 0.85, 0, [PI / 2, 0, 0]).glow()
    o.dome("#8fa3c4", w * 0.3, 0, 0.95, 0)
    for (let i = 0; i < 3; i++) o.box(["#7a5cff", "#4ad9c5", "#ffb347"][i], 0.4, 0.22, 0.28, -w * 0.38 + i * 0.3, 0.17 + (i % 2) * 0.22, h * 0.36)
  }
}

export function waterStandIn(x: Ctx, kind: "water" | "canal" | "bridge") {
  const { o, w, h } = x
  if (kind === "water") o.cyl("#4a9fd0", w * 0.44, w * 0.46, 0.08, 0, 0.06, 0, 20)
  else if (kind === "canal") {
    o.box("#4a9fd0", w * 0.96, 0.06, h * 0.5, 0, 0.05, 0)
    for (const s of [-1, 1]) o.box("#8a8478", w * 0.96, 0.1, h * 0.16, 0, 0.08, s * h * 0.33)
  } else {
    o.box("#8a6f4d", w * 0.96, 0.08, h * 0.5, 0, 0.3, 0)
    for (const s of [-1, 1]) o.box("#6d5a3f", w * 0.96, 0.12, 0.04, 0, 0.4, s * h * 0.24)
    for (const s of [-1, 1]) o.box("#8a8478", 0.2, 0.3, h * 0.5, s * w * 0.4, 0.15, 0)
  }
}

// ---------------------------------------------------------------------------
// seasonal buildings with levels (Req 19.5)

export function serenityShore(x: Ctx) {
  const { o, w, h } = x
  const L = Math.max(1, Math.min(3, Math.floor(x.level)))
  o.box("#e8d29a", w * 0.96, 0.06, h * 0.5, 0, 0.03, h * 0.22)
  o.box("#4a9fd0", w * 0.96, 0.05, h * 0.46, 0, 0.03, -h * 0.26)
  o.box("#8a6f4d", w * 0.7, 0.07, 0.36, 0, 0.12, -h * 0.02)
  for (let i = 0; i < 5; i++) o.cyl("#5d4a33", 0.03, 0.03, 0.2, (i - 2) * w * 0.16, 0.08, -h * 0.02 + 0.18, 5)
  if (L >= 2) for (let i = 0; i < 4; i++) o.cyl("#6d4c33", 0.02, 0.02, 0.45, (i - 1.5) * w * 0.2, 0.34, -h * 0.02 - 0.16, 5).sphere("#ffb36a", 0.07, (i - 1.5) * w * 0.2, 0.6, -h * 0.02 - 0.16).glow()
  if (L >= 3) for (let i = 0; i < 5; i++) o.sphere(i % 2 ? "#ff8fb0" : "#ffe08a", 0.09, (i - 2) * w * 0.17, 0.12, -h * 0.28 + (i % 2) * 0.12).glow()
}

export function smallCanal(x: Ctx) {
  const { o, w, h } = x
  const L = Math.max(1, Math.min(3, Math.floor(x.level)))
  o.box("#7a8a94", w * 0.96, 0.08, h * 0.96, 0, 0.04, 0)
  o.box("#4a9fd0", w * 0.96, 0.06, h * 0.4, 0, 0.08, 0)
  if (L >= 2) for (const sz of [-1, 1]) for (const sx of [-1, 1]) o.cyl("#8a8f96", 0.02, 0.02, 0.35, sx * w * 0.3, 0.25, sz * h * 0.3, 5).sphere("#ffd98a", 0.06, sx * w * 0.3, 0.45, sz * h * 0.3).glow()
  if (L >= 3) {
    o.box("#b9a888", w * 0.3, 0.07, h * 0.62, 0, 0.3, 0)
    o.torus("#7fe0ff", h * 0.2, 0.025, 0, 0.3, 0, [0, PI / 2, 0]).glow()
  }
}

/** Visible stand-in for an id with no registered model (Req 19.7): hazard-banded crate with a glowing question block. */
export function placeholder(x: Ctx) {
  const { o, w, h } = x
  o.box("#2b2b2b", w * 0.8, 0.5, h * 0.8, 0, 0.25, 0)
  for (let i = 0; i < 4; i++) o.box("#f5d000", w * 0.82, 0.08, 0.14, 0, 0.1 + i * 0.12, h * 0.38 - i * 0.02)
  o.box("#ff2bd6", 0.3, 0.3, 0.3, 0, 0.7, 0).glow()
}

// ---------------------------------------------------------------------------
// specs (colours: wall, trim/roof, accent)

export const SPECS: Record<string, Spec> = {
  // industry
  metal_factory: { arch: "industrial", c: ["#8d99a5", "#5d6770", "#e8863a"], n: 2, f: ["crane", "kiln"] },
  wood_factory: { arch: "industrial", c: ["#b98d5f", "#7a5b3a", "#c9a06a"], n: 1, f: ["saw", "yardpile"] },
  plastic_factory: { arch: "industrial", c: ["#cfd6da", "#7aa8d4", "#e8c85a"], n: 2, f: ["tank", "pipes"] },
  seed_factory: { arch: "industrial", c: ["#d9c58a", "#8a6f45", "#7fae62"], n: 0, f: ["silo", "belt"] },
  mineral_factory: { arch: "industrial", c: ["#8d8578", "#5d5a66", "#4ad9c5"], n: 1, f: ["dome", "belt"] },
  chemical_factory: { arch: "industrial", c: ["#9fb8a0", "#4c6b58", "#d9e84c"], n: 3, f: ["tank", "tank", "pipes"] },
  lumber_mill: { arch: "industrial", c: ["#a8794a", "#6d4c33", "#c9a06a"], n: 1, f: ["saw", "belt"] },
  brickworks: { arch: "industrial", c: ["#b5523b", "#7a3b2b", "#d9a05b"], n: 2, f: ["kiln", "yardpile"] },
  factory: { arch: "industrial", c: ["#b98d5f", "#8a6a45", "#7fae62"], n: 2, f: ["saw", "crane", "belt"] },
  clay_factory: { arch: "industrial", c: ["#b57a55", "#7a4f35", "#d99a6a"], n: 1, f: ["kiln", "dome"] },
  sand_factory: { arch: "industrial", c: ["#d9c28a", "#a8925a", "#f0e0b0"], n: 0, f: ["silo", "yardpile"] },
  cotton_factory: { arch: "industrial", c: ["#f0ead8", "#b9b09a", "#e87fa0"], n: 1, f: ["saw", "silo"] },
  copper_factory: { arch: "industrial", c: ["#c7794a", "#7a4a30", "#4ad9a5"], n: 2, f: ["kiln", "pipes"] },
  rubber_factory: { arch: "industrial", c: ["#4a4a52", "#2e2e34", "#d9d94c"], n: 2, f: ["tank", "belt"] },
  grain_factory: { arch: "industrial", c: ["#e0c070", "#a88a40", "#8a6a30"], n: 0, f: ["silo", "silo", "belt"] },
  sugar_factory: { arch: "industrial", c: ["#f5f0e0", "#c9bfa8", "#e86a8a"], n: 1, f: ["silo", "pipes"] },
  salt_factory: { arch: "industrial", c: ["#e8eef0", "#9aa5ad", "#7aa8d4"], n: 0, f: ["yardpile", "belt", "dome"] },
  resin_factory: { arch: "industrial", c: ["#c9893a", "#7a4f20", "#f0c050"], n: 1, f: ["tank", "tank", "pipes"] },
  silica_factory: { arch: "industrial", c: ["#b9c6d4", "#6d7d90", "#9ad0f5"], n: 1, f: ["dome", "kiln"] },
  fiber_factory: { arch: "industrial", c: ["#8fb87a", "#4c7a3d", "#e8e4d4"], n: 1, f: ["saw", "pipes"] },
  dye_factory: { arch: "industrial", c: ["#a58fd6", "#6a4f9e", "#e87fa0"], n: 2, f: ["tank", "dome"] },
  // tiered factories (supply-data pack, Milestone 3)
  small_factory: { arch: "industrial", c: ["#9aa5ad", "#5d6770", "#e8863a"], n: 1, f: ["silo", "pipes"] },
  basic_factory: { arch: "industrial", c: ["#b0b7bd", "#6d767e", "#f0b429"], n: 2, f: ["crane", "kiln"] },
  mass_production_factory: { arch: "industrial", c: ["#8d99a5", "#4c5661", "#e8863a"], n: 3, f: ["crane", "tank", "pipes"] },
  high_tech_factory: { arch: "industrial", c: ["#7d8ba1", "#3d4a5c", "#59d9ff"], n: 2, f: ["tank", "dome"] },
  nano_tech_factory: { arch: "industrial", c: ["#5d6b82", "#2e3a4a", "#8ef0c8"], n: 4, f: ["tank", "tank", "dome", "pipes"] },
  green_factory: { arch: "industrial", c: ["#8fb87a", "#4c7a3d", "#e8e4d4"], n: 1, f: ["silo", "pipes"] },
  oil_plant: { arch: "industrial", c: ["#4a4038", "#2e2823", "#f0c050"], n: 2, f: ["tank", "tank", "pipes"] },
  mulberry_grove: { arch: "industrial", c: ["#a8c98a", "#5d7a45", "#e8d9a0"], n: 1, f: ["silo", "yardpile"] },
  coconut_farm: { arch: "industrial", c: ["#e8d29a", "#b98d5f", "#59d9a0"], n: 1, f: ["silo", "pipes"] },
  fishery: { arch: "industrial", c: ["#7aa8d4", "#3d5a75", "#e8eef0"], n: 1, f: ["pier", "tank"] },
  // commercial
  general_store: { arch: "shop", c: ["#e8b64c", "#8a5a2b", "#c94f42"], f: ["gable", "awning", "steps"] },
  grocery: { arch: "shop", c: ["#7fbf6a", "#4c7a3d", "#f5f0e0"], f: ["flat", "awning", "crates"] },
  cafe: { arch: "shop", c: ["#c98d5f", "#6d4c33", "#f5e9c9"], f: ["gable", "chimney", "pole"] },
  bank: { arch: "shop", c: ["#c9c2b4", "#6d7683", "#e8c85a"], n: 2, f: ["flat", "steps", "vault"] },
  mall: { arch: "shop", c: ["#b9c6d4", "#5d7290", "#8fb7df"], n: 2, f: ["flat", "skylight", "banner", "sign"] },
  hardware_store: { arch: "shop", c: ["#b0743c", "#5d4a33", "#e8863a"], f: ["saw", "crates", "sign"] },
  farmers_market: { arch: "shop", c: ["#d9a05b", "#9c6b3d", "#7fbf6a"], f: ["flat", "canopy", "crates"] },
  fashion_store: { arch: "shop", c: ["#e8a0c0", "#8a4f6d", "#f5e9f0"], f: ["flat", "round", "steps"] },
  bakery: { arch: "shop", c: ["#e8c9a0", "#a8693a", "#f5e9c9"], f: ["gable", "chimney", "awning"] },
  electronics_store: { arch: "shop", c: ["#4a5568", "#2e3a4a", "#4ad9c5"], f: ["flat", "sign", "display"] },
  furniture_store: { arch: "shop", c: ["#b98d5f", "#7a5b3a", "#d9a05b"], n: 2, f: ["gable", "display"] },
  // commercial catalogue (supply-data pack)
  building_supplies_store: { arch: "shop", c: ["#8a6f4d", "#5d4a33", "#e8b05a"], f: ["flat", "crates", "sign"] },
  gardening_supplies_store: { arch: "shop", c: ["#6f9e4f", "#4a6b33", "#d9e88a"], f: ["flat", "canopy", "crates"] },
  donut_shop: { arch: "shop", c: ["#e890b8", "#8a4f6d", "#f5e9c9"], f: ["flat", "awning", "sign"] },
  fast_food_restaurant: { arch: "shop", c: ["#e85a4a", "#8a3a2e", "#f5d9a0"], f: ["flat", "awning", "sign"] },
  home_appliances_store: { arch: "shop", c: ["#5a7a9e", "#3a4a5d", "#9ad0f5"], f: ["flat", "display", "sign"] },
  sports_shop: { arch: "shop", c: ["#4a90d9", "#2e5a8a", "#d9f54c"], f: ["flat", "banner", "sign"] },
  toy_shop: { arch: "shop", c: ["#e8c84a", "#8a6b2e", "#f5a0c0"], f: ["gable", "round", "sign"] },
  bureau_of_restoration: { arch: "shop", c: ["#8a7a5a", "#5d5240", "#d9c9a0"], f: ["flat", "columns", "sign"] },
  country_store: { arch: "shop", c: ["#a8763c", "#6b4f2a", "#e8d9a0"], f: ["gable", "porch", "crates"] },
  dessert_shop: { arch: "shop", c: ["#d98ac9", "#8a4f7a", "#f5e9f5"], f: ["flat", "awning", "sign"] },
  eco_shop: { arch: "shop", c: ["#4f9e6b", "#2e6b4a", "#c9e8a0"], f: ["flat", "canopy", "crates"] },
  car_parts_store: { arch: "shop", c: ["#5a5a6e", "#3a3a4a", "#e8a04a"], f: ["saw", "crates", "sign"] },
  silk_store: { arch: "shop", c: ["#c9a0d9", "#8a5a9e", "#f5d0e8"], f: ["flat", "banner", "display"] },
  tropical_products_store: { arch: "shop", c: ["#e8a04a", "#8a5a2e", "#7fbf6a"], f: ["flat", "canopy", "crates"] },
  fish_market: { arch: "shop", c: ["#4a90b8", "#2e5a7a", "#9ad0e8"], f: ["flat", "canopy", "crates"] },
  // regional Export HQs (supply-data pack)
  green_valley_export_hq: { arch: "shop", c: ["#7fbf6a", "#4c7a3d", "#e8e4d4"], n: 2, f: ["flat", "banner", "sign"] },
  cactus_canyon_export_hq: { arch: "shop", c: ["#d9a05b", "#8a5a2e", "#f0c050"], n: 2, f: ["flat", "banner", "sign"] },
  limestone_cliffs_export_hq: { arch: "shop", c: ["#c9c2b4", "#7a7a8a", "#e8d9a0"], n: 2, f: ["flat", "banner", "sign"] },
  frosty_fjords_export_hq: { arch: "shop", c: ["#9ad0f5", "#4c7a9e", "#e8eef0"], n: 2, f: ["flat", "banner", "sign"] },
  sunny_isles_export_hq: { arch: "shop", c: ["#f0c050", "#b97a3a", "#59d9a0"], n: 2, f: ["flat", "banner", "sign"] },
  pottery_studio: { arch: "shop", c: ["#c9805a", "#7a4f35", "#e8b896"], f: ["dome", "chimney"] },
  glassworks: { arch: "shop", c: ["#9ad0f5", "#4c7a9e", "#e8f4ff"], f: ["saw", "chimney", "display"] },
  textile_shop: { arch: "shop", c: ["#c9a0d9", "#6d4f8a", "#f5d0e8"], f: ["flat", "awning", "banner"] },
  wire_shop: { arch: "shop", c: ["#9a7a5a", "#5d4a33", "#c7794a"], f: ["saw", "pole"] },
  tire_shop: { arch: "shop", c: ["#4a4a52", "#2e2e34", "#d9d94c"], f: ["flat", "round", "crates"] },
  tailor: { arch: "shop", c: ["#8a6fb8", "#4a3a6d", "#f5e9a0"], f: ["gable", "pole", "steps"] },
  pasta_house: { arch: "shop", c: ["#e8a04c", "#a8452f", "#f5f0e0"], f: ["gable", "awning", "pole"] },
  garden_center: { arch: "shop", c: ["#8fbf7a", "#4c7a3d", "#e87fa0"], f: ["gable", "canopy", "crates"] },
  candy_shop: { arch: "shop", c: ["#f5a0c0", "#d95f9a", "#f0f0f0"], f: ["flat", "cone", "awning"] },
  soap_shop: { arch: "shop", c: ["#cfe8f5", "#7aa8d4", "#f5e9f0"], f: ["dome", "steps"] },
  deli: { arch: "shop", c: ["#d9806a", "#8a3b2f", "#f5e9c9"], f: ["flat", "awning", "sign"] },
  sports_store: { arch: "shop", c: ["#5da2d9", "#2f4f8f", "#f0c24c"], f: ["flat", "banner", "sign"] },
  appliance_store: { arch: "shop", c: ["#dfe6ec", "#8a8f96", "#4c9de9"], n: 2, f: ["flat", "display"] },
  lighting_store: { arch: "shop", c: ["#f5e9a0", "#8a7a3f", "#ffcf66"], f: ["flat", "round", "display"] },
  pharmacy: { arch: "shop", c: ["#eef2f5", "#4c9a6d", "#e0654f"], f: ["flat", "sign", "steps"] },
  bookshop: { arch: "shop", c: ["#8a5a3a", "#4a3022", "#e8d29a"], f: ["gable", "clock", "steps"] },
  paint_shop: { arch: "shop", c: ["#f0f0e0", "#e87a3a", "#4a9fd0"], f: ["saw", "pole", "display"] },
  toy_store: { arch: "shop", c: ["#f2c94c", "#d95f4b", "#5da2d9"], f: ["gable", "round", "banner"] },
  jewelry_store: { arch: "shop", c: ["#d9d2e8", "#6d5a8a", "#e8c85a"], f: ["dome", "steps", "vault"] },
  tool_depot: { arch: "shop", c: ["#8a8f96", "#4a5058", "#e8863a"], f: ["saw", "crates", "banner"] },
  trade_depot: { arch: "shop", c: ["#c9a97e", "#6d5a3f", "#4c9de9"], n: 1, f: ["flat", "crates", "banner", "canopy"] },
  global_trade_hq: { arch: "shop", c: ["#9fb8d4", "#3d5a8a", "#ffd24c"], n: 3, f: ["flat", "tiers", "globe"] },
  cargo_dock: { arch: "shop", c: ["#7d8a94", "#4a5a68", "#e8863a"], f: ["flat", "dock", "crates"] },
  // civic and entertainment (park category specials)
  spec_library: { arch: "hall", c: ["#d9c9a8", "#8a6a45", "#4c7a9e"], n: 1, f: ["columns", "pediment", "bell"] },
  spec_university: { arch: "hall", c: ["#b9774f", "#8a5a2b", "#e8d29a"], n: 2, f: ["columns", "tower", "flag"] },
  spec_cinema: { arch: "hall", c: ["#4a4a6d", "#2e2e4a", "#f5d94c"], n: 1, f: ["marquee", "neon"] },
  spec_casino: { arch: "hall", c: ["#7a2f4a", "#4a1a2e", "#ffd24c"], n: 1, f: ["dome", "neon", "lights"] },
  spec_primary_academy: { arch: "hall", c: ["#f2c94c", "#d95f4b", "#5da2d9"], n: 1, f: ["pediment", "bell", "flag"] },
  spec_art_school: { arch: "hall", c: ["#e8e4d4", "#8a8f96", "#d95f9a"], n: 1, f: ["sawtooth", "glass"] },
  spec_science_museum: { arch: "hall", c: ["#c9d6e4", "#5d7290", "#4ad9c5"], n: 1, f: ["dome", "rings", "glass"] },
  spec_research_lab: { arch: "hall", c: ["#dfe6ec", "#4a5568", "#7a5cff"], n: 2, f: ["rings", "glass", "lights"] },
  spec_arcade: { arch: "hall", c: ["#3d3a5a", "#6a4f9e", "#59d9a0"], n: 1, f: ["neon", "marquee", "lights"] },
  spec_theater: { arch: "hall", c: ["#8a2f3a", "#4a1a22", "#f5d94c"], n: 1, f: ["columns", "masks", "pediment"] },
  spec_concert_hall: { arch: "hall", c: ["#e8dfc8", "#8a7a5f", "#7aa8d4"], n: 1, f: ["shell", "columns"] },
  spec_card_club: { arch: "hall", c: ["#2f5a3d", "#1a3a26", "#e8c85a"], n: 1, f: ["neon", "flag"] },
  spec_slot_hall: { arch: "hall", c: ["#5a2f7a", "#3a1a4a", "#ff6ad9"], n: 1, f: ["marquee", "lights", "neon"] },
  spec_grand_casino: { arch: "hall", c: ["#a8863a", "#6d5320", "#ffe08a"], n: 2, f: ["columns", "dome", "lights", "tower"] },
  spec_clock_tower: { arch: "tower", c: ["#c9b79a", "#8a3b32", "#f5f0e0"], n: 1, f: ["clock"] },
  spec_obelisk: { arch: "tower", c: ["#d9d2c0", "#b8a878", "#f5f0e0"], n: 1, f: ["obelisk"] },
  spec_monument: { arch: "tower", c: ["#b9b2a2", "#8a8478", "#e8c85a"], n: 0, f: ["obelisk"] },
  spec_statue: { arch: "tower", c: ["#c97a4a", "#8d8578", "#e8c85a"], n: 0, f: ["statue"] },
  spec_grand_arch: { arch: "garden", c: ["#b8ad96", "#d9d2c2", "#b9a888"], f: ["arch"] },
  spec_sky_tower: { arch: "tower", c: ["#cfd6da", "#7aa8d4", "#e8503a"], n: 2, f: ["needle"] },
  spec_skyline_lofts: { arch: "tower", c: ["#8fa3c4", "#5d6b82", "#e8c85a"], n: 2, f: ["lofts"] },
  spec_tech_hub: { arch: "tower", c: ["#4a5568", "#9ad0f5", "#4ad9c5"], n: 0, f: ["lofts", "dish"] },
  deco_wind_chimes: { arch: "tower", c: ["#6d4c33", "#8a6f4d", "#cfe8f5"], f: ["chime"] },
  // transport stops
  spec_bus_depot: { arch: "station", c: ["#c58bd6", "#6f6f78", "#c58bd6"], f: ["depot", "bus"] },
  spec_subway: { arch: "station", c: ["#6d7683", "#3f464e", "#ff8a3a"], f: ["stairs"] },
  spec_taxi_stand: { arch: "station", c: ["#f0c24c", "#6f6f78", "#f0c24c"], f: ["cars", "bench"] },
  spec_tram_stop: { arch: "station", c: ["#d98c3a", "#f5f0e0", "#d98c3a"], f: ["tram", "bench"] },
  spec_rail_station: { arch: "station", c: ["#c9b79a", "#8a3b32", "#2f4f8f"], f: ["rail"] },
  spec_air_terminal: { arch: "station", c: ["#cfd6da", "#5d7290", "#e8503a"], f: ["terminal"] },
  // gardens and play
  spec_flower_garden: { arch: "garden", c: ["#6fae58", "#e87fa0", "#f0c24c"], n: 6, f: ["beds"] },
  spec_fountain_park: { arch: "garden", c: ["#7fbf6a", "#4c8a3d", "#e87fa0"], n: 4, f: ["fountain", "trees"] },
  spec_botanic_garden: { arch: "garden", c: ["#5da24a", "#7fbf6a", "#e87fa0"], f: ["greenhouse"] },
  spec_zen_park: { arch: "garden", c: ["#e8dfc8", "#4c8a3d", "#d9d2c0"], f: ["zen"] },
  spec_city_square: { arch: "garden", c: ["#c9c2b4", "#d95f4b", "#4a9fd0"], f: ["square"] },
  spec_playground: { arch: "garden", c: ["#e8d29a", "#d95f4b", "#4a9fd0"], f: ["bench", "trees"], n: 3 },
  bp_terrace_garden: { arch: "garden", c: ["#8a7a5f", "#6fae58", "#e87fa0"], f: ["terrace"] },
  deco_koi_pond: { arch: "garden", c: ["#7fbf6a", "#4c8a3d", "#e87a3a"], n: 3, f: ["pond", "trees"] },
  deco_mosaic_bench: { arch: "garden", c: ["#b8ad96", "#d95f4b", "#4a9fd0"], f: ["bench"] },
  bp_lantern_arch: { arch: "garden", c: ["#8a6f4d", "#c94f42", "#ffcf66"], f: ["arch", "lanterns"] },
  bp_glass_pavilion: { arch: "garden", c: ["#b9c6d4", "#7fb3d9", "#e8f4ff"], f: ["glass"] },
  lantern_garden: { arch: "garden", c: ["#5d6b4a", "#d95f4b", "#ffcf66"], f: ["lanterns", "bench"] },
  aurora_pavilion: { arch: "garden", c: ["#2e3a4a", "#59d9a0", "#7a5cff"], f: ["aurora"] },
  beacon_arch: { arch: "garden", c: ["#6d7a8a", "#ffd24c", "#ffb347"], f: ["arch", "lanterns"] },
  // sport and rides
  spec_stadium: { arch: "stadium", c: ["#b9b2a2", "#c94f42", "#f5f0e0"] },
  spec_racetrack: { arch: "stadium", c: ["#8a6f4d", "#5da24a", "#e8503a"], f: ["racetrack"] },
  spec_amusement_park: { arch: "stadium", c: ["#d95f9a", "#f0c24c", "#4a9fd0"], f: ["wheel"] },
  // shrines and temples (original designs; emblem marks the theme)
  spec_dawn_shrine: { arch: "shrine", c: ["#f2d9b8", "#d9803a", "#ffcf66"], f: ["emblem:dawn"] },
  spec_dawn_temple: { arch: "shrine", c: ["#f2d9b8", "#d9803a", "#ffcf66"], f: ["temple", "emblem:dawn", "gate"] },
  spec_lotus_shrine: { arch: "shrine", c: ["#f5e0e8", "#d95f9a", "#f5a0c0"], f: ["emblem:lotus"] },
  spec_lotus_temple: { arch: "shrine", c: ["#f5e0e8", "#d95f9a", "#f5a0c0"], f: ["temple", "emblem:lotus", "gate"] },
  spec_star_shrine: { arch: "shrine", c: ["#d9def5", "#4a5a9e", "#f5e9a0"], f: ["emblem:star"] },
  spec_star_temple: { arch: "shrine", c: ["#d9def5", "#4a5a9e", "#f5e9a0"], f: ["temple", "emblem:star", "gate"] },
  spec_stone_shrine: { arch: "shrine", c: ["#b9b5ac", "#6d6a64", "#8d8a85"], f: ["emblem:stone"] },
  spec_stone_temple: { arch: "shrine", c: ["#b9b5ac", "#6d6a64", "#8d8a85"], f: ["temple", "emblem:stone", "gate"] },
  spec_tide_shrine: { arch: "shrine", c: ["#d0e8f0", "#3f7d9e", "#4a9fd0"], f: ["emblem:tide"] },
  spec_tide_temple: { arch: "shrine", c: ["#d0e8f0", "#3f7d9e", "#4a9fd0"], f: ["temple", "emblem:tide", "gate"] },
  spec_grove_shrine: { arch: "shrine", c: ["#d9e8c9", "#4c7a3d", "#7fbf6a"], f: ["emblem:grove"] },
  spec_grove_temple: { arch: "shrine", c: ["#d9e8c9", "#4c7a3d", "#7fbf6a"], f: ["temple", "emblem:grove", "gate"] },
  spec_ember_shrine: { arch: "shrine", c: ["#e8c0a8", "#a8302a", "#ffb347"], f: ["emblem:ember"] },
  spec_ember_temple: { arch: "shrine", c: ["#e8c0a8", "#a8302a", "#ffb347"], f: ["temple", "emblem:ember", "gate"] },
  // hot spots and lifestyle
  spec_hot_forest_cafe: { arch: "pavilion", c: ["#a8794a", "#4c8a3d", "#ffcf66"], f: ["treehouse"] },
  spec_hot_desert_bazaar: { arch: "pavilion", c: ["#e8c070", "#c9602a", "#d95f4b"], f: ["tents"] },
  spec_hot_industrial_pier: { arch: "pavilion", c: ["#8a6f4d", "#5d6b82", "#e8863a"], f: ["pier"] },
  spec_hot_tundra_lodge: { arch: "pavilion", c: ["#8a6a45", "#e8f0f5", "#59d9a0"], f: ["lodge"] },
  spec_hot_island_resort: { arch: "pavilion", c: ["#f5e0b8", "#d95f4b", "#4a9fd0"], f: ["resort"] },
  spec_food_court: { arch: "pavilion", c: ["#d9a05b", "#4a9fd0", "#d95f4b"], f: ["food"] },
  spec_night_market: { arch: "pavilion", c: ["#5d4a6d", "#c94f42", "#ffb347"], f: ["stalls"] },
  spec_beach_club: { arch: "pavilion", c: ["#e8d29a", "#4a9fd0", "#d95f4b"], f: ["beach"] },
  spec_rooftop_lounge: { arch: "pavilion", c: ["#8a8f96", "#4a5058", "#ff8ac0"], f: ["rooftop"] },
  // kiosks
  spec_lottery_kiosk: { arch: "kiosk", c: ["#f0c24c", "#c94f42", "#4ad9c5"], f: ["ticket"] },
  // regional Hot Spots (20-entry community roster)
  contemporary_art_museum: { arch: "hall", c: ["#e8e4d4", "#8a8f96", "#4a9fd0"], f: ["columns", "pediment", "glass"] },
  bicycle_rental: { arch: "station", c: ["#7fbf6a", "#4c7a3d", "#e8e4d4"], f: ["cars", "bench"] },
  pet_park: { arch: "garden", c: ["#8fb87a", "#4c7a3d", "#f0c24c"], f: ["beds", "trees", "bench"], n: 4 },
  hoverboard_terminal: { arch: "station", c: ["#5d6b82", "#3d4a5c", "#7a5cff"], f: ["tram", "bench"] },
  martial_arts_school: { arch: "hall", c: ["#b9774f", "#8a3b2f", "#f0c24c"], f: ["pediment", "flag", "glass"] },
  tuk_tuk_station: { arch: "station", c: ["#d98c3a", "#f5f0e0", "#d95f4b"], f: ["cars", "bench"] },
  tea_house: { arch: "shop", c: ["#a8c98a", "#6d8a4d", "#f5e9c9"], f: ["gable", "awning", "pole"] },
  mahjong_hall: { arch: "hall", c: ["#2f5a3d", "#1a3a26", "#e8c85a"], f: ["neon", "flag"] },
  northern_lights_research_institute: { arch: "hall", c: ["#d9def5", "#4a5a9e", "#59d9a0"], n: 2, f: ["rings", "glass", "lights"] },
  quad_bike_station: { arch: "station", c: ["#8d8578", "#5d5a66", "#e8863a"], f: ["cars", "bench"] },
  longship_museum: { arch: "hall", c: ["#8a6f4d", "#4a5a68", "#c9b79a"], f: ["shell", "columns"] },
  ice_casino: { arch: "hall", c: ["#b9d9e8", "#5d7290", "#7a5cff"], f: ["dome", "neon", "lights"] },
  oceanographic_institute: { arch: "hall", c: ["#cfd6da", "#3d5a75", "#4a9fd0"], n: 2, f: ["dome", "rings", "glass"] },
  taxi_stop: { arch: "station", c: ["#ffd24c", "#6f6f78", "#f0c24c"], f: ["cars", "bench"] },
  luau_party: { arch: "pavilion", c: ["#f5e0b8", "#d95f4b", "#4a9fd0"], f: ["beach"] },
  volcano_casino: { arch: "hall", c: ["#4a4038", "#2e2823", "#ffb347"], f: ["dome", "neon", "lights"] },
  secret_research_lab: { arch: "hall", c: ["#c9b79a", "#5d5240", "#4ad9c5"], n: 2, f: ["rings", "glass", "lights"] },
  big_rig_route: { arch: "station", c: ["#8a6f4d", "#5d4a33", "#e8863a"], f: ["depot", "bench"] },
  ufo_landing_site: { arch: "tower", c: ["#6d7a8a", "#3d4a5c", "#7a5cff"], n: 1, f: ["needle", "dish"] },
  oasis_casino: { arch: "hall", c: ["#d9e8c9", "#4c7a3d", "#e8c85a"], f: ["dome", "neon", "lights"] },
  // service roster additions (SimCity BuildIt parity remediation)
  cozy_homes: { arch: "pavilion", c: ["#e8d9a8", "#b98d5f", "#7fbf6a"], f: ["lodge", "stalls"] },
  deluxe_wind_power: { arch: "tower", c: ["#e8eef0", "#8a8f96", "#4a9fd0"], n: 3, f: ["needle", "dish"] },
  earthday_solar: { arch: "industrial", c: ["#f0e8c8", "#7fae62", "#4ad9c5"], n: 1, f: ["dome", "pipes"] },
  oil_power_plant: { arch: "industrial", c: ["#4a4038", "#2e2823", "#f0c050"], n: 2, f: ["tank", "kiln"] },
  nuclear_power_plant: { arch: "hall", c: ["#c9c2b4", "#6d7683", "#59d9a0"], n: 2, f: ["dome", "rings", "lights"] },
  fusion_power_plant: { arch: "hall", c: ["#2e3a4a", "#5d6b82", "#8ef0c8"], n: 2, f: ["glass", "neon", "rings"] },
  garbage_incinerator: { arch: "industrial", c: ["#6d6a5f", "#4a463e", "#e8863a"], n: 1, f: ["kiln", "pipes"] },
}

/** Build the primitives for a spec-driven id. Returns null when the id has no spec. */
export function buildFromSpec(id: string, w: number, h: number, level: number, extra?: { wall?: string; roof?: string; heightScale?: number }): Prim[] | null {
  const spec = SPECS[id]
  if (!spec) return null
  const x = makeCtx(id, w, h, level, extra)
  switch (spec.arch) {
    case "industrial": industrial(x, spec); break
    case "shop": shop(x, spec); break
    case "hall": hall(x, spec); break
    case "tower": tower(x, spec); break
    case "station": station(x, spec); break
    case "garden": garden(x, spec); break
    case "shrine": shrine(x, spec); break
    case "stadium": stadium(x, spec); break
    case "pavilion": pavilion(x, spec); break
    case "kiosk": kiosk(x, spec); break
    default: return null
  }
  return x.o.parts
}

export const RESIDENCE_IDS = ["cottage", "small_house", "townhouse", "apartment_block", "highrise"] as const
/** Residential definition buildings; they reuse the residence generator until dedicated per-type models exist. */
export const ZONE_RESIDENCE_IDS = [
  "residential_zone",
  "old_town_house",
  "latin_america_zone",
  "kyoto_house",
  "florentine_zone",
  "art_nouveau_zone",
  "parisian_zone",
  "london_town_zone",
  "tokyo_town_zone",
  "omega_zone",
  "green_valley_zone",
  "cactus_canyon_zone",
  "sunny_isles_zone",
  "frosty_fjords_zone",
  "limestone_cliffs_zone",
] as const
export const OMEGA_RESIDENCE_IDS = ["omega_pod", "omega_loft", "omega_spire"] as const

/** Levels that have their own geometry per level-bearing id. */
export const LEVELLED_IDS: Readonly<Record<string, number>> = {
  cottage: 4,
  small_house: 4,
  townhouse: 4,
  apartment_block: 4,
  highrise: 4,
  omega_pod: 6,
  omega_loft: 6,
  omega_spire: 6,
  serenity_shore: 3,
  small_canal: 3,
}

/** Primitives for any archetype-backed id (not the older JSX models), or null. */
export function archetypeParts(id: string, w: number, h: number, level: number, extra?: { wall?: string; roof?: string; heightScale?: number }): Prim[] | null {
  const x = makeCtx(id, w, h, level, extra)
  if ((RESIDENCE_IDS as readonly string[]).includes(id)) residence(x, id as ResidenceKind)
  else if ((ZONE_RESIDENCE_IDS as readonly string[]).includes(id)) residence(x, "small_house")
  else if ((OMEGA_RESIDENCE_IDS as readonly string[]).includes(id)) omegaResidence(x, id as (typeof OMEGA_RESIDENCE_IDS)[number])
  else if (id === "highway") highway(x)
  else if (id === "warehouse" || id === "neostorage") warehouse(x, id)
  else if (id === "water" || id === "canal" || id === "bridge") waterStandIn(x, id)
  else if (id === "serenity_shore") serenityShore(x)
  else if (id === "small_canal") smallCanal(x)
  else return buildFromSpec(id, w, h, level, extra)
  return x.o.parts
}

/** Ids drawn by archetypes. */
export const ARCHETYPE_IDS: readonly string[] = [
  ...RESIDENCE_IDS,
  ...ZONE_RESIDENCE_IDS,
  ...OMEGA_RESIDENCE_IDS,
  "highway",
  "warehouse",
  "neostorage",
  "water",
  "canal",
  "bridge",
  "serenity_shore",
  "small_canal",
  ...Object.keys(SPECS),
]

export function placeholderParts(w: number, h: number): Prim[] {
  const x = makeCtx("__placeholder__", w, h, 1)
  placeholder(x)
  return x.o.parts
}
