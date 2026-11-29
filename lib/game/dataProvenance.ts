// Provenance metadata for every value that claims to reproduce SimCity BuildIt.
// Structured data under `data/buildit/` carries one of these records per value;
// `docs/parity-sources.md` remains the human-readable ledger they are derived from.

/** Where a value's evidence comes from. */
export type GameDataSourceType =
  /** EA help article, official announcement or patch notes. */
  | "official"
  /** A capture taken inside the running original game. */
  | "in_game_capture"
  /** A community wiki, guide or forum post. */
  | "community_reference"
  /** No reliable source; a placeholder or tuned stand-in. */
  | "approximation"

/** How much the recorded value can be trusted. */
export type GameDataConfidence =
  /** Taken verbatim from a published rule or an in-game observation. */
  | "verified"
  /** Supported by more than one independent reference but not directly observed. */
  | "corroborated"
  /** Invented or unconfirmed; must not be presented as original-game data. */
  | "unverified"

export interface GameDataProvenance {
  sourceType: GameDataSourceType
  /** Canonical URL of the reference, when one exists. */
  sourceUrl?: string
  /** Identifier of the in-game capture this value was read from. */
  captureId?: string
  /** Target game version the value was observed on (e.g. "2026-11 update"). */
  observedGameVersion?: string
  /** ISO date (YYYY-MM-DD) the source was retrieved or the capture taken. */
  observedAt?: string
  confidence: GameDataConfidence
}

/** Provenance for a value with no reliable source. Safe default for new entries. */
export const UNVERIFIED_PROVENANCE: GameDataProvenance = {
  sourceType: "approximation",
  confidence: "unverified",
}

/** True when the provenance record may back a `verified` claim. */
export function isVerifiedProvenance(p: GameDataProvenance): boolean {
  return p.confidence === "verified" || p.confidence === "corroborated"
}

/**
 * A value may only be presented as original-game data when it is verified or
 * corroborated AND carries at least one piece of evidence (URL, capture or
 * observed version+date).
 */
export function hasProvenanceEvidence(p: GameDataProvenance): boolean {
  return Boolean(p.sourceUrl || p.captureId || (p.observedGameVersion && p.observedAt))
}
