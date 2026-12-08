/**
 * Admin tooling gate. `ADMIN_MODE=true` (or `1`) in .env enables the
 * moderator `!` comment commands, POST/GET /api/community/admin and the
 * client's Finish-now shortcut. The server bundles read it through Vite
 * `define` (see vite.server.config.ts and scripts/build-server-dev.mjs),
 * which inlines the .env value at build time — flipping it requires a
 * rebuild/redeploy. Outside the bundle (vitest, local node) it reads the
 * real process.env.
 */
export function adminMode(): boolean {
  const v = process.env.ADMIN_MODE
  return v === "true" || v === "1"
}
