// Preset trading messages for Trade_Contracts. Free text is intentionally not supported
// (open chat needs moderation); a contract may carry at most one of these codes.
export const CONTRACT_MESSAGES = [
  { id: "fair_deal", label: "Fair deal for both of us" },
  { id: "urgent", label: "I need this urgently" },
  { id: "thanks", label: "Thanks for trading with me!" },
  { id: "bulk_discount", label: "Discount for a bulk order" },
  { id: "long_term", label: "Let's trade regularly" },
  { id: "first_time", label: "First trade - nice to meet you" },
  { id: "restock", label: "Restocking my warehouse" },
  { id: "counter_offer", label: "Open to a counter-offer" },
] as const
export type ContractMessageCode = (typeof CONTRACT_MESSAGES)[number]["id"]
export const CONTRACT_MESSAGE_CODES = CONTRACT_MESSAGES.map((m) => m.id) as [ContractMessageCode, ...ContractMessageCode[]]
export const isContractMessageCode = (v: unknown): v is ContractMessageCode =>
  typeof v === "string" && (CONTRACT_MESSAGE_CODES as readonly string[]).includes(v)
export const contractMessageLabel = (code: string | null | undefined): string | null =>
  CONTRACT_MESSAGES.find((m) => m.id === code)?.label ?? null
