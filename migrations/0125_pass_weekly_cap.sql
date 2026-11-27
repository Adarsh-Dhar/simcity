-- Up Migration
-- Weekly Mayor's Pass point cap (buildit-mechanics-parity-rebuild Req 12.7, 12.8): the pass week that
-- weekly_points counts, and the points credited in it.
ALTER TABLE mayors_pass_progress
  ADD COLUMN week_index integer NOT NULL DEFAULT 0 CHECK (week_index >= 0),
  ADD COLUMN weekly_points integer NOT NULL DEFAULT 0 CHECK (weekly_points >= 0);
-- Down Migration
ALTER TABLE mayors_pass_progress DROP COLUMN IF EXISTS weekly_points, DROP COLUMN IF EXISTS week_index;
