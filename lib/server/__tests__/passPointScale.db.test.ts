// DB test for migrations/0127_pass_point_scale.sql (task 15.2): runs the migration's UPDATE statements on old-unit rows
// and compares them with scalePassPoints. Needs the test database.
import fs from "node:fs"
import path from "node:path"
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest"
import { OLD_MAYORS_PASS_THRESHOLDS, scalePassPoints, scaleWeeklyPassPoints } from "../../game/auditMigration"
import { MAYORS_PASS_THRESHOLDS } from "../../game/config"
import { PASS_WEEKLY_POINT_CAP } from "../../game/mayorsPass.catalogue"
import { resetConfigCache } from "../config"
import { closePool, query } from "../db"

const databaseUrl = inject("databaseUrl") || process.env.TEST_DATABASE_URL || ""
const sql = fs.readFileSync(path.join(process.cwd(), "migrations", "0127_pass_point_scale.sql"), "utf8")
const updates = (sql.split("-- Down Migration")[0].match(/^UPDATE[\s\S]*?;$/gm) ?? []) as string[]

describe.skipIf(!databaseUrl)("Pass point scale migration (database)", () => {
  beforeAll(() => {
    process.env.DATABASE_URL = databaseUrl
    process.env.SESSION_SIGNING_KEY ??= "test-signing-key-test-signing-key-0123456789"
    resetConfigCache()
  })
  afterAll(async () => {
    await closePool()
  })

  it("rescales old-unit rows like scalePassPoints, keeps claims, and is idempotent", async () => {
    expect(updates).toHaveLength(2)
    const season = (await query<{ id: string }>("INSERT INTO mayors_pass_seasons (starts_at, ends_at) VALUES (now(), now() + interval '1 day') RETURNING id")).rows[0].id
    const samples = [0, 99, 100, 359, 360, 5_000, 11_699, 11_700, 50_000]
    const ids: string[] = []
    for (const [i, pts] of samples.entries()) {
      const n = `${Date.now()}-${i}`
      const id = (await query<{ id: string }>("INSERT INTO accounts (username, email, password_hash) VALUES ($1, $2, 'x') RETURNING id", [`ps-${n}`, `ps-${n}@example.com`])).rows[0].id
      ids.push(id)
      await query("INSERT INTO mayors_pass_progress (season_id, account_id, points, weekly_points, pass_scale_version) VALUES ($1, $2, $3, $4, 1)", [season, id, pts, Math.min(pts, 500)])
      await query("INSERT INTO contest_weekly_pass_points (week_index, account_id, points_granted, pass_scale_version) VALUES (7, $1, $2, 1)", [id, Math.min(pts, 500)])
      if (pts >= 100) await query("INSERT INTO mayors_pass_claims (season_id, account_id, track, tier) VALUES ($1, $2, 'free', 1)", [season, id])
    }
    for (let run = 0; run < 2; run++) {
      for (const stmt of updates) await query(stmt)
      for (const [i, pts] of samples.entries()) {
        const row = (await query<{ points: number; weekly_points: number; pass_scale_version: number }>("SELECT points, weekly_points, pass_scale_version FROM mayors_pass_progress WHERE season_id = $1 AND account_id = $2", [season, ids[i]])).rows[0]
        expect(row.points).toBe(scalePassPoints(pts, MAYORS_PASS_THRESHOLDS))
        expect(row.weekly_points).toBe(scaleWeeklyPassPoints(Math.min(pts, 500), PASS_WEEKLY_POINT_CAP))
        expect(row.pass_scale_version).toBe(2)
        const g = (await query<{ points_granted: number }>("SELECT points_granted FROM contest_weekly_pass_points WHERE week_index = 7 AND account_id = $1", [ids[i]])).rows[0]
        expect(g.points_granted).toBe(scaleWeeklyPassPoints(Math.min(pts, 500), PASS_WEEKLY_POINT_CAP))
      }
    }
    const claims = await query("SELECT 1 FROM mayors_pass_claims WHERE season_id = $1", [season])
    expect(claims.rows.length).toBe(samples.filter((p) => p >= 100).length)
    expect(OLD_MAYORS_PASS_THRESHOLDS).toHaveLength(30)
    await query("DELETE FROM mayors_pass_seasons WHERE id = $1", [season])
    await query("DELETE FROM accounts WHERE id = ANY($1::uuid[])", [ids])
  })

  it("defaults rows created after the migration to the new unit", async () => {
    const r = await query<{ column_default: string }>("SELECT column_default FROM information_schema.columns WHERE table_name = 'mayors_pass_progress' AND column_name = 'pass_scale_version'")
    expect(r.rows[0].column_default).toBe("2")
  })
})
