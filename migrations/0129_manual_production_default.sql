-- Up Migration
-- Manual production default (buildit-parity-audit-remediation task 11.4).
-- Recipe buildings placed while factories defaulted to auto-run carry autoRun: true.
-- The new rule is manual-by-default, so stored autoRun flags are switched off exactly
-- once. Mirrors migrateManualProduction in lib/game/auditMigration.ts, which only
-- touches buildings whose type has a recipe (lumber_mill, brickworks, factory).
-- Applies to the main City (cities.state) and every Satellite_City
-- (satellite_cities.state); migrateStoredCity only runs the chain on the main City.
-- Marker: state.manualProductionMigratedAt is set even when no building needed
-- switching, so a player who enables auto-run afterwards keeps it. Rows that already
-- carry the marker (new cities, already-migrated saves) are untouched, which also
-- makes re-running the statements a no-op.
UPDATE cities
SET state = jsonb_set(
      CASE WHEN jsonb_typeof(state->'buildings') = 'array'
           THEN jsonb_set(state, '{buildings}'::text[], COALESCE((
             SELECT jsonb_agg(
               CASE WHEN elem->>'autoRun' = 'true'
                     AND elem->>'type' IN ('lumber_mill', 'brickworks', 'factory')
                    THEN jsonb_set(elem, '{autoRun}'::text[], 'false'::jsonb)
                    ELSE elem
               END ORDER BY ord
             )
             FROM jsonb_array_elements(state->'buildings') WITH ORDINALITY AS t(elem, ord)
           ), '[]'::jsonb))
           ELSE state
      END,
      '{manualProductionMigratedAt}'::text[], to_jsonb(floor(extract(epoch from now()) * 1000)::bigint)
    )
WHERE state->>'manualProductionMigratedAt' IS NULL;

UPDATE satellite_cities
SET state = jsonb_set(
      CASE WHEN jsonb_typeof(state->'buildings') = 'array'
           THEN jsonb_set(state, '{buildings}'::text[], COALESCE((
             SELECT jsonb_agg(
               CASE WHEN elem->>'autoRun' = 'true'
                     AND elem->>'type' IN ('lumber_mill', 'brickworks', 'factory')
                    THEN jsonb_set(elem, '{autoRun}'::text[], 'false'::jsonb)
                    ELSE elem
               END ORDER BY ord
             )
             FROM jsonb_array_elements(state->'buildings') WITH ORDINALITY AS t(elem, ord)
           ), '[]'::jsonb))
           ELSE state
      END,
      '{manualProductionMigratedAt}'::text[], to_jsonb(floor(extract(epoch from now()) * 1000)::bigint)
    )
WHERE state->>'manualProductionMigratedAt' IS NULL;

-- Down Migration
-- Lossy: which buildings were switched cannot be recovered, so the down migration only
-- removes the marker. Re-running the up migration afterwards would flip autoRun again
-- on rows that still carry autoRun: true, matching the one-time semantics.
UPDATE cities SET state = state - 'manualProductionMigratedAt' WHERE state ? 'manualProductionMigratedAt';
UPDATE satellite_cities SET state = state - 'manualProductionMigratedAt' WHERE state ? 'manualProductionMigratedAt';
