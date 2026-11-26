-- Up Migration
-- Leaderboard metric values with the time each value was first reached (Req 21.1, 21.5, 21.6).
CREATE TABLE leaderboard_metrics (
  account_id uuid NOT NULL REFERENCES accounts (id) ON DELETE CASCADE,
  metric text NOT NULL CHECK (metric IN ('population', 'level', 'achievements', 'trade_volume')),
  region_id uuid REFERENCES regions (id),
  value bigint NOT NULL CHECK (value >= 0),
  reached_at timestamptz NOT NULL,
  PRIMARY KEY (account_id, metric)
);
CREATE INDEX leaderboard_metrics_all_idx ON leaderboard_metrics (metric, value DESC, reached_at, account_id);
CREATE INDEX leaderboard_metrics_region_idx ON leaderboard_metrics (metric, region_id, value DESC, reached_at, account_id);
-- Single row recording the last refresh, so refreshes happen at most once per interval.
CREATE TABLE leaderboard_refresh (
  id boolean PRIMARY KEY DEFAULT true CHECK (id),
  refreshed_at timestamptz NOT NULL
);
-- Down Migration
DROP TABLE leaderboard_refresh;
DROP TABLE leaderboard_metrics;
