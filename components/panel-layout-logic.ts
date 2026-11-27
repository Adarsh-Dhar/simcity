// Shared panel layout decisions (buildit-mechanics-parity-rebuild Req 23.3 to 23.5). Pure functions only.
import { COMPACT_MAX_WIDTH, layoutModeForWidth, type LayoutMode } from "./layout-logic"

/** Panels render as a full-width sheet below this viewport width (Req 23.4). */
export const PANEL_SHEET_MAX_WIDTH = COMPACT_MAX_WIDTH

export type PanelPresentation = "panel" | "sheet"

export function panelPresentationForWidth(width: number): PanelPresentation {
  return !Number.isFinite(width) || width < PANEL_SHEET_MAX_WIDTH ? "sheet" : "panel"
}

export function panelPresentationForMode(mode: LayoutMode): PanelPresentation {
  return mode === "compact" ? "sheet" : "panel"
}

/** Width style for a panel: a sheet spans 100% of the viewport width. */
export function panelWidthCss(presentation: PanelPresentation): string {
  return presentation === "sheet" ? "100%" : "min(100%, 960px)"
}

/** Presentation for a raw viewport width, via the shared layout mode. */
export function panelPresentationFor(width: number): PanelPresentation {
  return panelPresentationForMode(layoutModeForWidth(width))
}
