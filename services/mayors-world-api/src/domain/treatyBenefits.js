/**
 * Treaty-benefit resolver registry.
 *
 * diplomacy.js registers a resolver at module load; economy.js and
 * transport.js query it at fill/maintenance time. Kept dependency-free so
 * there is no import cycle between domain modules. When no resolver is
 * registered (e.g. diplomacy module not loaded) every lookup returns {}
 * and prices are unchanged.
 */

let resolver = null

export function setTreatyBenefitResolver(fn) {
  resolver = fn
}

/**
 * Returns the strongest active-treaty benefit set between two cities:
 * { tradeFeeDiscountBps, tariffDiscountBps, transportMaintenanceDiscountBps }.
 */
export function treatyBenefitBps(db, cityA, cityB) {
  if (!resolver) return {}
  try {
    return resolver(db, cityA, cityB) ?? {}
  } catch {
    return {}
  }
}
