import type { ReactElement } from "react"
import { getIconSpec, type FrameShape, type IconSize, type IconSpec, type MarkShape } from "./registry"

const VIEW = 64

function framePath(frame: FrameShape): ReactElement[] {
  switch (frame) {
    case "circle":
      return [<circle key="f" cx="32" cy="32" r="28" />]
    case "hexagon":
      return [<polygon key="f" points="32,4 56,18 56,46 32,60 8,46 8,18" />]
    case "square":
      return [<rect key="f" x="6" y="6" width="52" height="52" rx="10" />]
    case "tile":
      return [<rect key="f" x="6" y="12" width="52" height="40" rx="6" />]
    case "diamond":
      return [<polygon key="f" points="32,3 61,32 32,61 3,32" />]
    case "shield":
      return [<path key="f" d="M32 4 56 12v18c0 14-10 24-24 30C18 54 8 44 8 30V12z" />]
    case "octagon":
      return [<polygon key="f" points="20,4 44,4 60,20 60,44 44,60 20,60 4,44 4,20" />]
    case "house":
      return [<path key="f" d="M6 30 32 6l26 24v26a4 4 0 0 1-4 4H10a4 4 0 0 1-4-4z" />]
  }
}

function markPath(mark: MarkShape): ReactElement {
  switch (mark) {
    case "dot":
      return <circle cx="32" cy="34" r="9" />
    case "triangle":
      return <polygon points="32,22 44,44 20,44" />
    case "square":
      return <rect x="22" y="24" width="20" height="20" rx="2" />
    case "cross":
      return <path d="M28 22h8v6h6v8h-6v6h-8v-6h-6v-8h6z" />
    case "bars":
      return <path d="M20 24h24v4H20zm0 8h24v4H20zm0 8h24v4H20z" />
    case "chevrons":
      return <path d="M20 26l12 8 12-8v6L32 40l-12-8zm0 10l12 8 12-8v-2L32 42l-12-8z" />
    case "ring":
      return <path fillRule="evenodd" d="M32 22a12 12 0 1 0 0 24 12 12 0 0 0 0-24zm0 6a6 6 0 1 1 0 12 6 6 0 0 1 0-12z" />
    case "wave":
      return <path d="M18 34q7-10 14 0t14 0v6q-7 10-14 0t-14 0z" />
  }
}

/** Drawing primitives for an icon, in a 64x64 view box. */
export function IconGlyph({ spec }: { spec: IconSpec }): ReactElement {
  const fill = `hsl(${spec.hue} 62% 46%)`
  const stroke = `hsl(${spec.hue} 62% 24%)`
  const markFill = `hsl(${(spec.hue + 180) % 360} 85% 92%)`
  return (
    <>
      <g fill={fill} stroke={stroke} strokeWidth="3" strokeLinejoin="round">
        {framePath(spec.frame)}
      </g>
      <g fill={markFill}>{markPath(spec.mark)}</g>
      <g fill={markFill}>
        {Array.from({ length: spec.pips }, (_, i) => (
          <circle key={i} cx={32 + (i - (spec.pips - 1) / 2) * 8} cy="52" r="2.2" />
        ))}
      </g>
    </>
  )
}

export interface IconProps {
  id: string
  /** Rendered edge length in px. */
  size?: IconSize
  className?: string
}

/** Renders one icon of the set. Unknown ids render nothing; panels are checked by tests. */
export function Icon({ id, size = 32, className }: IconProps): ReactElement | null {
  const spec = getIconSpec(id)
  if (!spec) return null
  return (
    <svg
      role="img"
      aria-label={spec.label}
      width={size}
      height={size}
      viewBox={`0 0 ${VIEW} ${VIEW}`}
      className={className}
      data-icon-id={spec.id}
    >
      <title>{spec.label}</title>
      <IconGlyph spec={spec} />
    </svg>
  )
}
