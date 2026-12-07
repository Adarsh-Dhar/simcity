"use client"

import type { ReactNode } from "react"
import { X } from "lucide-react"
import { panelPresentationForMode, panelWidthCss } from "./panel-layout-logic"
import { useLayoutMode } from "./use-layout-mode"

export interface PanelLayoutProps {
  /** Title shown in the title bar. */
  title: string
  /** Called when the close control is activated (Req 23.5). */
  onClose: () => void
  /** Stable id for tests, e.g. `train-shop`. */
  panelId: string
  children: ReactNode
}

/**
 * Shared panel layout: a title bar, a close control and a content area (Req 23.3).
 * Below 768 px the panel is a sheet spanning 100% of the viewport width (Req 23.4).
 */
export default function PanelLayout({ title, onClose, panelId, children }: PanelLayoutProps) {
  const presentation = panelPresentationForMode(useLayoutMode())
  const sheet = presentation === "sheet"
  return (
    <section
      className={`mn-panel-layout ${sheet ? "sheet" : ""}`}
      role="dialog"
      aria-label={title}
      data-testid={`panel-${panelId}`}
      data-presentation={presentation}
      style={{ width: panelWidthCss(presentation), display: "flex", flexDirection: "column", gap: 12, ...(sheet ? { marginLeft: 0, marginRight: 0, borderRadius: 0 } : {}) }}
    >
      <header className="mn-row" data-testid={`panel-${panelId}-title-bar`} style={{ alignItems: "center", justifyContent: "space-between" }}>
        <h2 style={{ margin: 0, fontSize: 18 }}>{title}</h2>
        <button className="mn-btn small" onClick={onClose} aria-label={`Close ${title}`} data-testid={`panel-${panelId}-close`} style={sheet ? { minWidth: 44, minHeight: 44 } : undefined}>
          <X size={14} /> Close
        </button>
      </header>
      <div className="mn-grid" data-testid={`panel-${panelId}-content`} style={{ gridTemplateColumns: sheet ? "1fr" : undefined }}>
        {children}
      </div>
    </section>
  )
}

/** Titled card inside a panel's content area. */
export function PanelSection({ title, children, testId, className = "" }: { title: string; children: ReactNode; testId?: string; className?: string }) {
  return (
    <section className={`mn-card ${className}`} data-testid={testId}>
      <h3 className="mn-card-title">{title}</h3>
      {children}
    </section>
  )
}

/** The shared `act()` signature that panels receive from game-app. */
export type PanelAct = (kind: string, payload: Record<string, unknown>, okMessage?: string) => Promise<boolean>
