const THREE_CLOCK_WARNING = "THREE.Clock: This module has been deprecated. Please use THREE.Timer instead."
let installed = false

export function installThreeClockWarningFilter(): void {
  if (installed || typeof window === "undefined") return
  installed = true
  const warn = console.warn
  console.warn = (...args: unknown[]) => {
    if (args.some((arg) => typeof arg === "string" && arg.includes(THREE_CLOCK_WARNING))) return
    warn.apply(console, args)
  }
}

installThreeClockWarningFilter()
