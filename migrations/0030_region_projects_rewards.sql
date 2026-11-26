-- Up Migration
-- Regional_Projects (Req 22): a reward per project, a 'failed' terminal status
-- (deadline passed before completion), and a settlement timestamp.
ALTER TABLE region_projects
  ADD COLUMN reward jsonb NOT NULL DEFAULT '{"simoleons":0,"minimum":0}'::jsonb,
  ADD COLUMN created_at timestamptz NOT NULL DEFAULT now(),
  ADD COLUMN settled_at timestamptz;
ALTER TABLE region_projects DROP CONSTRAINT region_projects_status_chk;
ALTER TABLE region_projects
  ADD CONSTRAINT region_projects_status_chk CHECK (status IN ('active', 'completed', 'expired', 'failed'));
CREATE INDEX region_projects_deadline_idx ON region_projects (deadline) WHERE status = 'active';
-- Down Migration
DROP INDEX region_projects_deadline_idx;
ALTER TABLE region_projects DROP CONSTRAINT region_projects_status_chk;
UPDATE region_projects SET status = 'expired' WHERE status = 'failed';
ALTER TABLE region_projects
  ADD CONSTRAINT region_projects_status_chk CHECK (status IN ('active', 'completed', 'expired'));
ALTER TABLE region_projects DROP COLUMN settled_at, DROP COLUMN created_at, DROP COLUMN reward;
