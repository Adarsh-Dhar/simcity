import { Client } from "pg"

/**
 * Direct-database seeding for P1 workflows whose preconditions cannot be reached in a few clicks
 * (Capital level, Design_Currency, Pass points, Crate inputs). It needs the disposable database
 * URL, so run with E2E_DATABASE_URL set (the same variable scripts/e2e-server.mjs honours).
 */
export function seedAvailable(): boolean {
  return !!process.env.E2E_DATABASE_URL
}

async function withDb<T>(fn: (db: Client) => Promise<T>): Promise<T> {
  const db = new Client({ connectionString: process.env.E2E_DATABASE_URL })
  await db.connect()
  try {
    return await fn(db)
  } finally {
    await db.end().catch(() => {})
  }
}

async function accountId(db: Client, username: string): Promise<string> {
  const r = await db.query("SELECT id FROM accounts WHERE username_lower = lower($1)", [username])
  if (!r.rows[0]) throw new Error(`unknown account ${username}`)
  return r.rows[0].id as string
}

/** Sets the Capital City level (unlocks the first Themed_Region). */
export async function seedCapitalLevel(username: string, level: number): Promise<void> {
  await withDb(async (db) => {
    await db.query("UPDATE cities SET state = jsonb_set(state, '{level}', to_jsonb($2::int)), version = version + 1 WHERE account_id = $1", [
      await accountId(db, username),
      level,
    ])
  })
}

/** Merges item quantities into the Capital City inventory. */
export async function seedInventory(username: string, items: Record<string, number>): Promise<void> {
  await withDb(async (db) => {
    await db.query(
      "UPDATE cities SET state = jsonb_set(state, '{inventory}', COALESCE(state->'inventory', '{}'::jsonb) || $2::jsonb), version = version + 1 WHERE account_id = $1",
      [await accountId(db, username), JSON.stringify(items)],
    )
  })
}

/** Gives the Account Design_Currency. */
export async function seedDesignCurrency(username: string, amount: number): Promise<void> {
  await withDb(async (db) => {
    await db.query(
      "INSERT INTO design_challenge_accounts (account_id, design_currency) VALUES ($1, $2) ON CONFLICT (account_id) DO UPDATE SET design_currency = EXCLUDED.design_currency",
      [await accountId(db, username), amount],
    )
  })
}

/** Sets Pass points in the current season (the season row must already exist, e.g. after GET /api/mayors-pass). */
export async function seedPassPoints(username: string, points: number): Promise<void> {
  await withDb(async (db) => {
    const id = await accountId(db, username)
    const r = await db.query("UPDATE mayors_pass_progress SET points = $2 WHERE account_id = $1", [id, points])
    if (r.rowCount === 0) throw new Error("no mayors_pass_progress row; load the pass first")
  })
}
