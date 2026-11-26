-- Up Migration
-- Regional_Events (Req 23): one row per Region, template and event window;
-- `settled_at` marks that the end was processed and rewards granted.
ALTER TABLE region_events ADD COLUMN settled_at timestamptz;
CREATE UNIQUE INDEX region_events_window_uidx ON region_events (region_id, template_id, starts_at);
CREATE INDEX region_events_due_idx ON region_events (ends_at) WHERE settled_at IS NULL;
-- Down Migration
DROP INDEX region_events_due_idx;
DROP INDEX region_events_window_uidx;
ALTER TABLE region_events DROP COLUMN settled_at;
