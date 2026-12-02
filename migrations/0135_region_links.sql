-- Up Migration
-- Road and rail links between two Cities of the same Region. Each pair has at most one link; a_ < b_ keeps pairs canonical.
CREATE TABLE region_links (
  account_a uuid NOT NULL REFERENCES accounts (id) ON DELETE CASCADE,
  account_b uuid NOT NULL REFERENCES accounts (id) ON DELETE CASCADE,
  kind text NOT NULL CONSTRAINT region_links_kind_chk CHECK (kind IN ('road', 'rail')),
  built_by uuid NOT NULL REFERENCES accounts (id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (account_a, account_b),
  CONSTRAINT region_links_ordered_chk CHECK (account_a < account_b),
  CONSTRAINT region_links_builder_chk CHECK (built_by = account_a OR built_by = account_b)
);
CREATE INDEX region_links_b_idx ON region_links (account_b);
CREATE INDEX region_links_built_by_idx ON region_links (built_by);
-- Down Migration
DROP TABLE region_links;
