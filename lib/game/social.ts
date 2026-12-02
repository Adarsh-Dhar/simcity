// Pure rules for following mayors, reactions and the city showcase.
export const REACTION_KINDS = ["like", "wow", "love"] as const
export type ReactionKind = (typeof REACTION_KINDS)[number]
export const REACTION_LABELS: Record<ReactionKind, string> = { like: "👍", wow: "😮", love: "❤️" }
export const FOLLOW_LIMIT = 100
export const SHOWCASE_CAPTION_MAX = 80
export const SHOWCASE_LIST_LIMIT = 50

export const isReactionKind = (v: unknown): v is ReactionKind => typeof v === "string" && (REACTION_KINDS as readonly string[]).includes(v)

/** Trims, collapses whitespace, strips control characters and clips to SHOWCASE_CAPTION_MAX characters. */
export function cleanCaption(raw: string): string {
  // eslint-disable-next-line no-control-regex
  return raw.replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim().slice(0, SHOWCASE_CAPTION_MAX)
}

export type ReactionCounts = Record<ReactionKind, number>
export const emptyReactionCounts = (): ReactionCounts => ({ like: 0, wow: 0, love: 0 })
export const totalReactions = (c: ReactionCounts): number => c.like + c.wow + c.love
