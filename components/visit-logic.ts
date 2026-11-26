// Pure Visit view logic (Req 20.3, 20.11).
export const VISIT_ACTION_LABELS = ["Build", "Move", "Upgrade", "Collect", "Trade"] as const
export interface VisitActionControl {
  readonly label: string
  readonly disabled: true
}
/** Every Action control shown during a Visit; all are disabled until the Visit is closed (Req 20.3). */
export function visitActionControls(): VisitActionControl[] {
  return VISIT_ACTION_LABELS.map((label) => ({ label, disabled: true as const }))
}
export const GIFT_UNAVAILABLE_MESSAGE = "You can gift each Friend once per day (UTC), and only Friends."
export const VISIT_UNAVAILABLE_MESSAGE = "This city is no longer available."
/** Player-facing message for a failed visit or gift. */
export function visitErrorMessage(error: string | undefined, kind: "visit" | "gift"): string {
  if (error === "gift_unavailable") return GIFT_UNAVAILABLE_MESSAGE
  if (error === "not_found") return VISIT_UNAVAILABLE_MESSAGE
  return kind === "gift" ? "The gift could not be sent. Try again." : "The visit could not be loaded. Try again."
}
