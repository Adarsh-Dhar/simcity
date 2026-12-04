import { getServerPort } from "@devvit/web/server"
import app, { server } from "./index"

/**
 * Devvit upload entry (`vite build --config vite.server.config.ts`).
 *
 * The platform runs this file as a Node process and forwards `/api` and
 * `/internal` calls to `webbit.local:$WEBBIT_PORT`, so unlike `index.ts`
 * (which local dev imports as a module for its `fetch` handler) this entry
 * must bind the port itself.
 */
server.listen(getServerPort())

export default app
export { server }
