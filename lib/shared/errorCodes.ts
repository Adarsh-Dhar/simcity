/**
 * Flat string enum of server-originated error codes, shared by the
 * Game_Client and Game_Server so the client can switch on `code` without
 * parsing free-text messages. Engine-originated errors (e.g.
 * `insufficient_input`) flow through the API unchanged and are not listed here
 * except where the server also emits them (`storage_full`).
 */
export const ERROR_CODES = {
  invalidRequest: "invalid_request",
  invalidUsername: "invalid_username",
  invalidEmail: "invalid_email",
  invalidPassword: "invalid_password",
  invalidCredentials: "invalid_credentials",
  alreadyExists: "already_exists",
  rateLimited: "rate_limited",
  versionConflict: "version_conflict",
  unauthenticated: "unauthenticated",
  forbiddenOrigin: "forbidden_origin",
  cityExists: "city_exists",
  newerVersion: "newer_version",
  invalidSave: "invalid_save",
  selfTrade: "self_trade",
  priceOutOfBand: "price_out_of_band",
  slotsFull: "slots_full",
  clubFull: "club_full",
  invalidName: "invalid_name",
  alreadyInClub: "already_in_club",
  forbidden: "forbidden",
  invalidMessage: "invalid_message",
  notFound: "not_found",
  readOnly: "read_only",
  giftUnavailable: "gift_unavailable",
  limitExceeded: "limit_exceeded",
  storageFull: "storage_full",
  databaseUnavailable: "database_unavailable",
  tradeDepotRequired: "trade_depot_required",
  itemNotTradable: "item_not_tradable",
  openOrderLimit: "open_order_limit_reached",
  insufficientFunds: "insufficient_funds",
  insufficientInput: "insufficient_input",
  listingUnavailable: "listing_unavailable",
  insufficientStock: "insufficient_stock",
  insufficientCc: "insufficient_cc",
  duplicateRequest: "duplicate_request",
  marketplaceTradeNotAllowed: "marketplace_trade_not_allowed",
  marketplaceRankRequired: "marketplace_rank_required",
  regionCooldown: "region_cooldown",
  regionFull: "region_full",
} as const

export type ErrorCode = (typeof ERROR_CODES)[keyof typeof ERROR_CODES]

export const ERROR_CODE_VALUES: readonly ErrorCode[] = Object.values(ERROR_CODES)

export function isErrorCode(value: unknown): value is ErrorCode {
  return typeof value === "string" && (ERROR_CODE_VALUES as readonly string[]).includes(value)
}
