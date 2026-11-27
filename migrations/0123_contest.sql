-- Up Migration
-- Weekly Assignments and Contest of Mayors: league standings, assignment progress, claims and the
-- weekly Assignment pass-point counter (buildit-parity-gap-closure Req 9.18). Numbered 0123 after 0122_mayors_pass_store.
-- settled_week_index is the idempotency stamp of settleContestWeek (Req 9.17).
CREATE TABLE contest_standings (
  account_id uuid PRIMARY KEY REFERENCES accounts (id) ON DELETE CASCADE,
  league integer NOT NULL DEFAULT 0 CHECK (league BETWEEN 0 AND 5),
  points integer NOT NULL DEFAULT 0 CHECK (points >= 0),
  settled_week_index integer,
  rewards_granted integer NOT NULL DEFAULT 0 CHECK (rewards_granted >= 0)
);
CREATE INDEX contest_standings_league_idx ON contest_standings (league, points DESC);
-- Progress per Contest_Week; a new week starts with no rows, which resets progress (Req 9.16).
CREATE TABLE contest_assignment_progress (
  week_index integer NOT NULL,
  account_id uuid NOT NULL REFERENCES accounts (id) ON DELETE CASCADE,
  template_id text NOT NULL,
  progress integer NOT NULL DEFAULT 0 CHECK (progress >= 0),
  PRIMARY KEY (week_index, account_id, template_id)
);
-- The primary key makes a claim happen at most once per week, account and Assignment (Req 9.11).
CREATE TABLE contest_claims (
  week_index integer NOT NULL,
  account_id uuid NOT NULL REFERENCES accounts (id) ON DELETE CASCADE,
  template_id text NOT NULL,
  claimed_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (week_index, account_id, template_id)
);
CREATE TABLE contest_weekly_pass_points (
  week_index integer NOT NULL,
  account_id uuid NOT NULL REFERENCES accounts (id) ON DELETE CASCADE,
  points_granted integer NOT NULL DEFAULT 0 CHECK (points_granted >= 0),
  PRIMARY KEY (week_index, account_id)
);
-- Down Migration
DROP TABLE IF EXISTS contest_weekly_pass_points;
DROP TABLE IF EXISTS contest_claims;
DROP TABLE IF EXISTS contest_assignment_progress;
DROP TABLE IF EXISTS contest_standings;
