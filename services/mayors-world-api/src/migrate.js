import { getDb } from "./db.js"

// Applies pending migrations and exits. Used by `pnpm migrate` / deploy steps.
const db = getDb()
const rows = db.prepare("SELECT id FROM schema_migrations ORDER BY id").all()
console.log(`migrations applied: ${rows.map((r) => r.id).join(", ") || "(none)"}`)
db.close()
