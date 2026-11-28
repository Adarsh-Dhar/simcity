-- Up Migration
-- Mayor's Pass point rescale (buildit-parity-audit-remediation task 15.2).
-- Task 15.1 moved the Pass to 48 sourced tiers and scaled the unsourced point inputs by 2,000 (assignment Pass
-- points, weekly caps). Saved points are in the old unit, so they are rescaled here.
-- Rule: points = max(points * 2000, new threshold of the tier the old total had reached), so the tier reached never
-- drops and claimed tiers (mayors_pass_claims, untouched) stay claimed. weekly_points and points_granted are
-- points * 2000 capped at the new weekly cap 1,000,000. Mirrors scalePassPoints in lib/game/auditMigration.ts.
-- Marker: pass_scale_version 1 = old unit. Rows created after this migration default to 2 and are never rescaled,
-- and re-running the UPDATEs is a no-op.
ALTER TABLE mayors_pass_progress ADD COLUMN pass_scale_version smallint NOT NULL DEFAULT 1;
ALTER TABLE contest_weekly_pass_points ADD COLUMN pass_scale_version smallint NOT NULL DEFAULT 1;

UPDATE mayors_pass_progress p
SET points = LEAST(
      2147483647::bigint,
      GREATEST(
        p.points::bigint * 2000,
        COALESCE((
          ARRAY[5000, 13920, 22840, 31760, 40680, 49600, 58520, 67440, 76360, 85280, 94200, 103120, 112040, 120960, 129880,
                146130, 162380, 178630, 194880, 211130, 227380, 243630, 259880, 276130, 292380, 308630, 324880, 353380, 381880, 410380]
        )[(SELECT count(*) FROM unnest(ARRAY[100, 220, 360, 520, 700, 900, 1120, 1360, 1620, 1900, 2200, 2520, 2860, 3220, 3600,
                4000, 4420, 4860, 5320, 5800, 6300, 6820, 7360, 7920, 8500, 9100, 9720, 10360, 11020, 11700]) AS t WHERE t <= p.points)], 0)
      )
    ),
    weekly_points = LEAST(1000000::bigint, p.weekly_points::bigint * 2000),
    pass_scale_version = 2
WHERE p.pass_scale_version = 1;

UPDATE contest_weekly_pass_points
SET points_granted = LEAST(1000000::bigint, points_granted::bigint * 2000),
    pass_scale_version = 2
WHERE pass_scale_version = 1;

ALTER TABLE mayors_pass_progress ALTER COLUMN pass_scale_version SET DEFAULT 2;
ALTER TABLE contest_weekly_pass_points ALTER COLUMN pass_scale_version SET DEFAULT 2;

-- Down Migration
-- Lossy: new-unit totals are divided by 2,000 (rounded down); tiers reached only through the floor are not restored.
UPDATE mayors_pass_progress SET points = points / 2000, weekly_points = weekly_points / 2000 WHERE pass_scale_version = 2;
UPDATE contest_weekly_pass_points SET points_granted = points_granted / 2000 WHERE pass_scale_version = 2;
ALTER TABLE mayors_pass_progress DROP COLUMN IF EXISTS pass_scale_version;
ALTER TABLE contest_weekly_pass_points DROP COLUMN IF EXISTS pass_scale_version;
