-- Up Migration
-- More leaderboard metrics: exports, wealth, city size and a 7-day trade volume.
ALTER TABLE leaderboard_metrics DROP CONSTRAINT IF EXISTS leaderboard_metrics_metric_check;
ALTER TABLE leaderboard_metrics ADD CONSTRAINT leaderboard_metrics_metric_check
  CHECK (metric IN ('population', 'level', 'achievements', 'trade_volume',
                    'exports', 'wealth', 'buildings', 'weekly_trade_volume'));
-- Down Migration
DELETE FROM leaderboard_metrics WHERE metric IN ('exports', 'wealth', 'buildings', 'weekly_trade_volume');
ALTER TABLE leaderboard_metrics DROP CONSTRAINT IF EXISTS leaderboard_metrics_metric_check;
ALTER TABLE leaderboard_metrics ADD CONSTRAINT leaderboard_metrics_metric_check
  CHECK (metric IN ('population', 'level', 'achievements', 'trade_volume'));
