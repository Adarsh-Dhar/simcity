// Pure rules for road and rail links between Cities of one Region.
export const LINK_KINDS = ["road", "rail"] as const
export type LinkKind = (typeof LINK_KINDS)[number]

export const REGION_LINKS = {
  /** Simoleons charged to the builder; both Cities must have reached `minLevel`. */
  road: { cost: 2_000, minLevel: 5, feeFactor: 0.85 },
  rail: { cost: 10_000, minLevel: 15, feeFactor: 0.7 },
  /** Links one City may build before research or a Logistics focus adds more. */
  baseSlots: 3,
  /** The market sell fee between two linked Cities is multiplied by this (never below the floor). */
  minFeeFraction: 0.01,
} as const

export const isLinkKind = (v: unknown): v is LinkKind => v === "road" || v === "rail"

/** Cost for the builder, after any `linkCost` reduction (0.25 = 25% cheaper). */
export const linkCost = (kind: LinkKind, reduction = 0): number => Math.max(1, Math.round(REGION_LINKS[kind].cost * (1 - reduction)))
export const linkSlots = (extra = 0): number => REGION_LINKS.baseSlots + Math.max(0, Math.floor(extra))
/** Multiplier on the seller fee between two linked Cities; 1 when there is no link. */
export const linkFeeFactor = (kind: LinkKind | undefined): number => (kind ? REGION_LINKS[kind].feeFactor : 1)
/** Fee fraction between two linked Cities (never below REGION_LINKS.minFeeFraction). */
export const linkedFee = (baseFraction: number, kind: LinkKind | undefined): number =>
  kind ? Math.max(REGION_LINKS.minFeeFraction, baseFraction * linkFeeFactor(kind)) : baseFraction
/** Orders the pair so account_a < account_b, matching the table constraint. */
export const canonicalPair = (a: string, b: string): [string, string] => (a.toLowerCase() < b.toLowerCase() ? [a, b] : [b, a])
