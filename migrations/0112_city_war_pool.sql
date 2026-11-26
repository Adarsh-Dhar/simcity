-- Up Migration
-- Matching pool (buildit-parity-completion Req 6.4, 6.7): a Club with a row here is "Searching".
-- Matchmaking pairs only pooled Clubs and removes them from the pool when it pairs them.
CREATE TABLE city_war_pool (
  club_id uuid PRIMARY KEY REFERENCES clubs (id) ON DELETE CASCADE,
  joined_at timestamptz NOT NULL DEFAULT now()
);
-- Down Migration
DROP TABLE city_war_pool;
