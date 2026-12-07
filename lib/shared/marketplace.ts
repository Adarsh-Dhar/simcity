/**
 * Shared types for the one global material marketplace. Safe for client bundles.
 */

export const MARKETPLACE_ERRORS = {
  insufficientStock: "insufficient_stock",
  insufficientCc: "insufficient_cc",
  listingUnavailable: "listing_unavailable",
  duplicateRequest: "duplicate_request",
  storageFull: "storage_full",
  tradeNotAllowed: "marketplace_trade_not_allowed",
} as const
export type MarketplaceErrorCode = (typeof MARKETPLACE_ERRORS)[keyof typeof MARKETPLACE_ERRORS]

export type MarketplaceListingStatus = "open" | "sold_out" | "cancelled"
export type MarketplacePurchaseStatus = "paid" | "delivered" | "failed"
export type MarketplaceDeliveryState = "pending" | "delivered" | "failed"
export type MarketplaceReturnState = "pending" | "returned" | "failed"

export interface MarketplaceListing {
  listingId: string
  sellerCityId: string
  sellerName: string
  sellerSubreddit?: string | null
  sellerSubredditId?: string | null
  materialId: string
  materialName: string
  category: string
  quantity: number
  remaining: number
  unitPriceCc: number
  totalPriceCc: number
  status: MarketplaceListingStatus
  createdAt: number
  updatedAt: number
  cancelledAt?: number | null
}

export interface MarketplacePurchase {
  purchaseId: string
  listingId: string
  buyerCityId: string
  sellerCityId: string
  materialId: string
  materialName?: string
  quantity: number
  unitPriceCc: number
  totalCc: number
  status: MarketplacePurchaseStatus
  createdAt: number
  deliveredAt?: number | null
}

export interface MarketplaceDelivery {
  deliveryId: string
  purchaseId: string
  listingId?: string | null
  buyerCityId: string
  sellerCityId: string
  materialId: string
  materialName?: string
  quantity: number
  state: MarketplaceDeliveryState
  createdAt: number
  updatedAt: number
  deliveredAt?: number | null
}

export interface MarketplaceReturn {
  returnId: string
  listingId: string
  sellerCityId: string
  materialId: string
  materialName?: string
  quantity: number
  state: MarketplaceReturnState
  createdAt: number
  updatedAt: number
  returnedAt?: number | null
}

export interface MarketplaceStats {
  purchases: number
  volume: number
  totalCc: number
  avgPriceCc: number | null
  openListings: number
  openVolume: number
}
