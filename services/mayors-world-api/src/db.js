import { DatabaseSync } from "node:sqlite"
import { mkdirSync } from "node:fs"
import path from "node:path"

/**
 * Durable store for the shared service.
 *
 * Default engine is SQLite via `node:sqlite` (WAL, single-file, fully
 * transactional) so the service runs anywhere Node >= 22.5 is available with
 * zero external infrastructure. Set MW_DATABASE_PATH to control the file.
 *
 * The schema is plain SQL migrations applied in order; every migration is
 * recorded in `schema_migrations`. Business rules live in the route/domain
 * modules — the DB layer only guarantees durability and transactions.
 */

export const MIGRATIONS = [
  {
    id: "0001_registry_social",
    sql: `
      CREATE TABLE cities (
        city_id            TEXT PRIMARY KEY,
        subreddit_id       TEXT NOT NULL UNIQUE,
        subreddit_name     TEXT NOT NULL,
        display_name       TEXT NOT NULL,
        app_version        TEXT,
        category           TEXT,
        status             TEXT NOT NULL DEFAULT 'pending'
                          CHECK (status IN ('pending','active','inactive','suspended','deregistered')),
        install_key_hash   TEXT NOT NULL,
        registered_at      INTEGER NOT NULL,
        last_heartbeat_at  INTEGER,
        last_snapshot_at   INTEGER,
        snapshot_version   INTEGER NOT NULL DEFAULT 0,
        snapshot_schema    INTEGER NOT NULL DEFAULT 0,
        snapshot_json      TEXT,
        -- promoted snapshot fields used for directory sort/filter
        level              INTEGER,
        population         INTEGER,
        created_at         INTEGER NOT NULL,
        updated_at         INTEGER NOT NULL
      );
      CREATE INDEX idx_cities_status ON cities(status);
      CREATE INDEX idx_cities_category ON cities(category);

      -- Public, allowlisted snapshot payloads. One row per published version;
      -- the newest row per city is the live one (cities.snapshot_json mirrors it).
      CREATE TABLE snapshots (
        city_id      TEXT NOT NULL REFERENCES cities(city_id),
        version      INTEGER NOT NULL,
        schema       INTEGER NOT NULL,
        payload      TEXT NOT NULL,
        published_at INTEGER NOT NULL,
        PRIMARY KEY (city_id, version)
      );

      -- Member-scoped social state. member_ref = "<homeCityId>:<redditUserId>".
      CREATE TABLE bookmarks (
        city_id     TEXT NOT NULL REFERENCES cities(city_id),
        member_ref  TEXT NOT NULL,
        username    TEXT NOT NULL,
        created_at  INTEGER NOT NULL,
        PRIMARY KEY (city_id, member_ref)
      );
      CREATE TABLE follows (
        city_id     TEXT NOT NULL REFERENCES cities(city_id),
        member_ref  TEXT NOT NULL,
        username    TEXT NOT NULL,
        created_at  INTEGER NOT NULL,
        PRIMARY KEY (city_id, member_ref)
      );
      CREATE TABLE reviews (
        review_id   TEXT PRIMARY KEY,
        city_id     TEXT NOT NULL REFERENCES cities(city_id),
        member_ref  TEXT NOT NULL,
        username    TEXT NOT NULL,
        rating      INTEGER NOT NULL CHECK (rating BETWEEN 1 AND 5),
        title       TEXT NOT NULL,
        body        TEXT NOT NULL,
        status      TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','deleted')),
        version     INTEGER NOT NULL DEFAULT 1,
        created_at  INTEGER NOT NULL,
        updated_at  INTEGER NOT NULL
      );
      -- One ACTIVE review per member per city.
      CREATE UNIQUE INDEX idx_reviews_active
        ON reviews(city_id, member_ref) WHERE status = 'active';

      -- Privacy-safe visitor analytics: only a salted hash of the member ref
      -- is stored, one row per member per city per UTC day per kind.
      CREATE TABLE city_visitors (
        city_id      TEXT NOT NULL REFERENCES cities(city_id),
        visitor_hash TEXT NOT NULL,
        day          TEXT NOT NULL,
        kind         TEXT NOT NULL,
        created_at   INTEGER NOT NULL,
        PRIMARY KEY (city_id, visitor_hash, day, kind)
      );
      CREATE TABLE city_stats (
        city_id        TEXT PRIMARY KEY REFERENCES cities(city_id),
        profile_views  INTEGER NOT NULL DEFAULT 0,
        visit_starts   INTEGER NOT NULL DEFAULT 0,
        unique_visitors INTEGER NOT NULL DEFAULT 0,
        updated_at     INTEGER NOT NULL
      );

      -- Admin audit log for privileged mutations.
      CREATE TABLE admin_audit (
        id         INTEGER PRIMARY KEY AUTOINCREMENT,
        actor      TEXT NOT NULL,
        action     TEXT NOT NULL,
        city_id    TEXT,
        detail     TEXT,
        created_at INTEGER NOT NULL
      );
    `,
  },
  {
    id: "0002_economy",
    sql: `
      -- CC accounts. Account keys: 'city:<cityId>' | 'reserve:unallocated' |
      -- 'reserve:fees' | 'reserve:burned' | 'escrow:market'. Balances are
      -- integer minor units and never negative (CHECK + transactional moves).
      CREATE TABLE accounts (
        account TEXT PRIMARY KEY,
        balance INTEGER NOT NULL DEFAULT 0 CHECK (balance >= 0)
      );

      -- Auditable CC ledger. amount is always positive; direction is
      -- from_account -> to_account (NULL side = mint/burn boundary).
      CREATE TABLE ledger (
        id           INTEGER PRIMARY KEY AUTOINCREMENT,
        idem_key     TEXT NOT NULL UNIQUE,
        type         TEXT NOT NULL,
        from_account TEXT,
        to_account   TEXT,
        amount       INTEGER NOT NULL CHECK (amount > 0),
        ref_type     TEXT,
        ref_id       TEXT,
        approval     TEXT,
        settlement   TEXT NOT NULL DEFAULT 'settled' CHECK (settlement IN ('settled','pending','reversed')),
        detail       TEXT,
        day          TEXT NOT NULL,
        created_at   INTEGER NOT NULL
      );
      CREATE INDEX idx_ledger_accounts ON ledger(from_account, to_account, day);
      CREATE INDEX idx_ledger_ref ON ledger(ref_type, ref_id);

      -- Service-wide config (bootstrap supply, fees, limits, tariffs).
      CREATE TABLE config (
        key   TEXT PRIMARY KEY,
        value TEXT NOT NULL
      );

      -- Per-city economy settings.
      CREATE TABLE city_economy (
        city_id               TEXT PRIMARY KEY REFERENCES cities(city_id),
        daily_spend_limit_cc  INTEGER,               -- NULL -> global default
        import_tariff_bps     INTEGER NOT NULL DEFAULT 0,
        export_tariff_bps     INTEGER NOT NULL DEFAULT 0,
        restricted_goods      TEXT NOT NULL DEFAULT '[]',
        updated_at            INTEGER NOT NULL
      );

      -- UTC-day spend accounting for limit enforcement.
      CREATE TABLE city_daily_spend (
        city_id TEXT NOT NULL,
        day     TEXT NOT NULL,
        amount  INTEGER NOT NULL DEFAULT 0,
        PRIMARY KEY (city_id, day)
      );
      CREATE TABLE member_daily_spend (
        city_id    TEXT NOT NULL,
        member_ref TEXT NOT NULL,
        day        TEXT NOT NULL,
        amount     INTEGER NOT NULL DEFAULT 0,
        PRIMARY KEY (city_id, member_ref, day)
      );

      -- International marketplace orders.
      CREATE TABLE orders (
        order_id        TEXT PRIMARY KEY,
        city_id         TEXT NOT NULL REFERENCES cities(city_id),
        member_ref      TEXT,
        member_rank     TEXT,
        side            TEXT NOT NULL CHECK (side IN ('buy','sell')),
        item_id         TEXT NOT NULL,
        quantity        INTEGER NOT NULL CHECK (quantity > 0),
        filled_quantity INTEGER NOT NULL DEFAULT 0,
        unit_price      INTEGER,           -- sell orders: price per unit
        max_unit_price  INTEGER,           -- buy orders: ceiling per unit
        status          TEXT NOT NULL DEFAULT 'open'
                        CHECK (status IN ('open','partially_filled','filled','cancelled','expired','failed')),
        recurring       TEXT,              -- JSON {everyMs} or NULL
        idem_key        TEXT,
        created_at      INTEGER NOT NULL,
        expires_at      INTEGER,
        updated_at      INTEGER NOT NULL
      );
      CREATE INDEX idx_orders_match ON orders(side, item_id, status, unit_price, created_at);
      CREATE INDEX idx_orders_city ON orders(city_id, status);
      CREATE UNIQUE INDEX idx_orders_idem ON orders(idem_key) WHERE idem_key IS NOT NULL;

      CREATE TABLE trades (
        trade_id      TEXT PRIMARY KEY,
        buy_order_id  TEXT NOT NULL,
        sell_order_id TEXT NOT NULL,
        buyer_city    TEXT NOT NULL,
        seller_city   TEXT NOT NULL,
        item_id       TEXT NOT NULL,
        quantity      INTEGER NOT NULL,
        unit_price    INTEGER NOT NULL,
        total         INTEGER NOT NULL,
        fee           INTEGER NOT NULL,
        tariff        INTEGER NOT NULL,
        delivery_id   TEXT,
        created_at    INTEGER NOT NULL
      );
      CREATE INDEX idx_trades_item ON trades(item_id, created_at);
      CREATE INDEX idx_trades_city ON trades(buyer_city, seller_city, created_at);

      -- Cross-installation delivery claims (Phase 2 saga; Phase 3 adds routes).
      CREATE TABLE deliveries (
        delivery_id     TEXT PRIMARY KEY,
        trade_id        TEXT NOT NULL,
        buyer_city      TEXT NOT NULL,
        seller_city     TEXT NOT NULL,
        item_id         TEXT NOT NULL,
        quantity        INTEGER NOT NULL,
        state           TEXT NOT NULL DEFAULT 'pending'
                        CHECK (state IN ('pending','in_transit','delivered','failed','refunded','cancelled')),
        route_id        TEXT,
        idempotency_key TEXT,
        created_at      INTEGER NOT NULL,
        updated_at      INTEGER NOT NULL,
        acked_at        INTEGER
      );
      CREATE INDEX idx_deliveries_buyer ON deliveries(buyer_city, state);
      CREATE INDEX idx_deliveries_seller ON deliveries(seller_city, state);
      CREATE UNIQUE INDEX idx_deliveries_idem ON deliveries(idempotency_key) WHERE idempotency_key IS NOT NULL;

      -- Daily price aggregates for the price index / stats.
      CREATE TABLE price_points (
        item_id     TEXT NOT NULL,
        day         TEXT NOT NULL,
        trade_count INTEGER NOT NULL DEFAULT 0,
        volume      INTEGER NOT NULL DEFAULT 0,
        total_cc    INTEGER NOT NULL DEFAULT 0,
        high        INTEGER,
        low         INTEGER,
        last        INTEGER,
        PRIMARY KEY (item_id, day)
      );
    `,
  },
  {
    id: "0003_trade_tariff_split",
    sql: `
      -- Exact tariff split per trade for deterministic refunds.
      ALTER TABLE trades ADD COLUMN import_tariff  INTEGER NOT NULL DEFAULT 0;
      ALTER TABLE trades ADD COLUMN export_tariff  INTEGER NOT NULL DEFAULT 0;
    `,
  },
  {
    id: "0004_transport",
    sql: `
      -- Global route proposals. Endpoint cities are canonicalised (city_a < city_b)
      -- so (city_a, city_b, mode) uniquely identifies a corridor proposal.
      CREATE TABLE route_proposals (
        proposal_id            TEXT PRIMARY KEY,
        city_a                 TEXT NOT NULL,
        city_b                 TEXT NOT NULL,
        mode                   TEXT NOT NULL
                               CHECK (mode IN ('road','railway','sea','air','bridge')),
        capacity               INTEGER NOT NULL CHECK (capacity > 0),
        duration_ms            INTEGER NOT NULL CHECK (duration_ms > 0),
        build_ms               INTEGER NOT NULL CHECK (build_ms > 0),
        cost_cc                INTEGER NOT NULL CHECK (cost_cc > 0),
        maintenance_fee_cc     INTEGER NOT NULL DEFAULT 0 CHECK (maintenance_fee_cc >= 0),
        maintenance_interval_ms INTEGER,
        maintenance_grace_ms   INTEGER NOT NULL DEFAULT 0,
        version                INTEGER NOT NULL,
        status                 TEXT NOT NULL DEFAULT 'open'
                               CHECK (status IN ('open','approved','funded','rejected','withdrawn','expired','superseded')),
        created_by             TEXT NOT NULL,
        idem_key               TEXT,
        expires_at             INTEGER,
        created_at             INTEGER NOT NULL,
        updated_at             INTEGER NOT NULL,
        CHECK (city_a < city_b)
      );
      CREATE UNIQUE INDEX idx_proposals_idem ON route_proposals(idem_key) WHERE idem_key IS NOT NULL;
      CREATE INDEX idx_proposals_pair ON route_proposals(city_a, city_b, mode, status);

      -- Bilateral approvals. Approvals are bound to (proposal_id, version):
      -- a revision bumps version and invalidates every prior approval.
      CREATE TABLE route_approvals (
        proposal_id TEXT NOT NULL REFERENCES route_proposals(proposal_id),
        city_id     TEXT NOT NULL,
        version     INTEGER NOT NULL,
        decision    TEXT NOT NULL CHECK (decision IN ('approve','reject')),
        member_ref  TEXT,
        created_at  INTEGER NOT NULL,
        PRIMARY KEY (proposal_id, city_id, version)
      );

      -- Joint CC construction contributions. Funds sit in escrow:routes from
      -- contribution until route activation, then settle to reserve:construction
      -- (spent = cost_cc) with any excess refunded pro-rata.
      CREATE TABLE route_contributions (
        contribution_id TEXT PRIMARY KEY,
        proposal_id     TEXT NOT NULL REFERENCES route_proposals(proposal_id),
        city_id         TEXT NOT NULL,
        amount          INTEGER NOT NULL CHECK (amount > 0),
        state           TEXT NOT NULL DEFAULT 'escrowed'
                        CHECK (state IN ('escrowed','settled','refunded')),
        idem_key        TEXT NOT NULL UNIQUE,
        created_at      INTEGER NOT NULL
      );
      CREATE INDEX idx_contributions_proposal ON route_contributions(proposal_id, state);

      -- Materialised route edges (one row per funded+activated corridor).
      CREATE TABLE routes (
        route_id               TEXT PRIMARY KEY,
        proposal_id            TEXT NOT NULL UNIQUE REFERENCES route_proposals(proposal_id),
        city_a                 TEXT NOT NULL,
        city_b                 TEXT NOT NULL,
        mode                   TEXT NOT NULL,
        status                 TEXT NOT NULL DEFAULT 'under_construction'
                               CHECK (status IN ('under_construction','active','suspended','disrupted','maintenance_overdue','retired')),
        capacity               INTEGER NOT NULL CHECK (capacity > 0),
        duration_ms            INTEGER NOT NULL CHECK (duration_ms > 0),
        build_ready_at         INTEGER NOT NULL,
        maintenance_fee_cc     INTEGER NOT NULL DEFAULT 0,
        maintenance_interval_ms INTEGER,
        maintenance_grace_ms   INTEGER NOT NULL DEFAULT 0,
        last_maintenance_at    INTEGER,
        disruption_reason      TEXT,
        created_at             INTEGER NOT NULL,
        updated_at             INTEGER NOT NULL
      );
      CREATE INDEX idx_routes_pair ON routes(city_a, city_b, status);

      -- Shipments: Phase 2 deliveries routed over the global graph.
      CREATE TABLE shipments (
        shipment_id    TEXT PRIMARY KEY,
        delivery_id    TEXT NOT NULL UNIQUE REFERENCES deliveries(delivery_id),
        buyer_city     TEXT NOT NULL,
        seller_city    TEXT NOT NULL,
        state          TEXT NOT NULL DEFAULT 'in_transit'
                       CHECK (state IN ('booked','in_transit','arrived','held','cancelled','failed')),
        depart_at      INTEGER NOT NULL,
        eta            INTEGER NOT NULL,
        hold_since     INTEGER,
        hold_grace_ms  INTEGER NOT NULL,
        created_at     INTEGER NOT NULL,
        updated_at     INTEGER NOT NULL
      );
      CREATE INDEX idx_shipments_state ON shipments(state, eta);

      -- Ordered edges of a shipment's path; each row reserves one capacity
      -- unit on that route while the shipment is booked/in_transit/held.
      CREATE TABLE shipment_edges (
        shipment_id TEXT NOT NULL REFERENCES shipments(shipment_id),
        route_id    TEXT NOT NULL REFERENCES routes(route_id),
        seq         INTEGER NOT NULL,
        PRIMARY KEY (shipment_id, route_id)
      );
      CREATE INDEX idx_shipment_edges_route ON shipment_edges(route_id);
    `,
  },
  {
    id: "0005_diplomacy_projects",
    sql: `
      -- Diplomatic invitations / missions between cities.
      CREATE TABLE diplo_invitations (
        invitation_id TEXT PRIMARY KEY,
        from_city     TEXT NOT NULL,
        to_city       TEXT NOT NULL,
        kind          TEXT NOT NULL CHECK (kind IN ('mission','treaty_interest')),
        message       TEXT,
        status        TEXT NOT NULL DEFAULT 'pending'
                      CHECK (status IN ('pending','accepted','declined','expired','cancelled')),
        member_ref    TEXT,
        treaty_id     TEXT,
        idem_key      TEXT,
        expires_at    INTEGER,
        created_at    INTEGER NOT NULL,
        updated_at    INTEGER NOT NULL,
        CHECK (from_city != to_city)
      );
      CREATE INDEX idx_invitations_to ON diplo_invitations(to_city, status);

      CREATE TABLE diplo_missions (
        mission_id  TEXT PRIMARY KEY,
        treaty_id   TEXT,
        from_city   TEXT NOT NULL,
        to_city     TEXT NOT NULL,
        member_ref  TEXT,
        purpose     TEXT,
        status      TEXT NOT NULL DEFAULT 'proposed'
                    CHECK (status IN ('proposed','accepted','completed','cancelled')),
        created_at  INTEGER NOT NULL,
        updated_at  INTEGER NOT NULL,
        responded_at INTEGER
      );
      CREATE INDEX idx_missions_pair ON diplo_missions(from_city, to_city, status);

      -- Treaties: the row holds the CURRENT version's terms; every revision is
      -- also archived in treaty_versions. Approvals bind to (treaty_id, version)
      -- so a counterproposal invalidates stale approvals by construction.
      CREATE TABLE treaties (
        treaty_id            TEXT PRIMARY KEY,
        kind                 TEXT NOT NULL
                             CHECK (kind IN ('friendship','trade','transport','economic_alliance','exclusive_trade','defence','research')),
        city_a               TEXT NOT NULL,
        city_b               TEXT NOT NULL,
        proposer_city        TEXT NOT NULL,
        version              INTEGER NOT NULL,
        status               TEXT NOT NULL DEFAULT 'sent'
                             CHECK (status IN ('sent','negotiating','awaiting_community_approval','active','expired','cancelled','rejected','suspended')),
        terms                TEXT NOT NULL DEFAULT '{}',
        benefits             TEXT NOT NULL DEFAULT '{}',
        obligations          TEXT NOT NULL DEFAULT '{}',
        duration_ms          INTEGER,
        renewal              TEXT NOT NULL DEFAULT 'none' CHECK (renewal IN ('none','auto')),
        notice_ms            INTEGER NOT NULL DEFAULT 0,
        cancel_penalty_bps   INTEGER NOT NULL DEFAULT 0,
        requires_community_vote INTEGER NOT NULL DEFAULT 0,
        idem_key             TEXT,
        created_by           TEXT,
        created_at           INTEGER NOT NULL,
        updated_at           INTEGER NOT NULL,
        activated_at         INTEGER,
        expires_at           INTEGER,
        cancel_requested_at  INTEGER,
        suspended_reason     TEXT,
        auto_suspended       INTEGER NOT NULL DEFAULT 0,
        CHECK (city_a < city_b)
      );
      CREATE UNIQUE INDEX idx_treaties_idem ON treaties(idem_key) WHERE idem_key IS NOT NULL;
      CREATE INDEX idx_treaties_pair ON treaties(city_a, city_b, status);

      CREATE TABLE treaty_versions (
        treaty_id   TEXT NOT NULL,
        version     INTEGER NOT NULL,
        terms       TEXT NOT NULL,
        benefits    TEXT NOT NULL,
        obligations TEXT NOT NULL,
        duration_ms INTEGER,
        renewal     TEXT,
        notice_ms   INTEGER,
        cancel_penalty_bps INTEGER,
        requires_community_vote INTEGER,
        status      TEXT NOT NULL,
        created_by_city TEXT NOT NULL,
        member_ref  TEXT,
        created_at  INTEGER NOT NULL,
        PRIMARY KEY (treaty_id, version)
      );

      CREATE TABLE treaty_approvals (
        treaty_id  TEXT NOT NULL,
        version    INTEGER NOT NULL,
        city_id    TEXT NOT NULL,
        decision   TEXT NOT NULL CHECK (decision IN ('approve','reject')),
        member_ref TEXT,
        created_at INTEGER NOT NULL,
        PRIMARY KEY (treaty_id, version, city_id)
      );

      -- Community-vote attestations: each endpoint installation reports that
      -- its own community approved the CURRENT version (the actual poll runs
      -- Devvit-side; the service records the attestation).
      CREATE TABLE treaty_community_votes (
        treaty_id  TEXT NOT NULL,
        version    INTEGER NOT NULL,
        city_id    TEXT NOT NULL,
        member_ref TEXT,
        created_at INTEGER NOT NULL,
        PRIMARY KEY (treaty_id, version, city_id)
      );

      CREATE TABLE treaty_events (
        id         INTEGER PRIMARY KEY AUTOINCREMENT,
        treaty_id  TEXT NOT NULL,
        city_id    TEXT,
        member_ref TEXT,
        action     TEXT NOT NULL,
        detail     TEXT,
        created_at INTEGER NOT NULL
      );
      CREATE INDEX idx_treaty_events ON treaty_events(treaty_id, created_at);

      -- Violation reports with evidence refs; resolution is admin-reviewed,
      -- either side may appeal once.
      CREATE TABLE violations (
        violation_id   TEXT PRIMARY KEY,
        treaty_id      TEXT,
        reporter_city  TEXT NOT NULL,
        reported_city  TEXT NOT NULL,
        reporter_member TEXT,
        category       TEXT NOT NULL,
        description    TEXT NOT NULL,
        evidence       TEXT NOT NULL DEFAULT '[]',
        status         TEXT NOT NULL DEFAULT 'open'
                       CHECK (status IN ('open','under_review','substantiated','dismissed','appealed')),
        reviewer       TEXT,
        outcome        TEXT,
        idem_key       TEXT,
        created_at     INTEGER NOT NULL,
        updated_at     INTEGER NOT NULL,
        resolved_at    INTEGER,
        CHECK (reporter_city != reported_city)
      );
      CREATE UNIQUE INDEX idx_violations_idem ON violations(idem_key) WHERE idem_key IS NOT NULL;
      CREATE INDEX idx_violations_cities ON violations(reporter_city, reported_city, status);

      -- Reputation: score is the audited sum of reputation_events deltas.
      -- Never client-editable; every adjustment writes an event row.
      CREATE TABLE reputation_events (
        id         INTEGER PRIMARY KEY AUTOINCREMENT,
        city_id    TEXT NOT NULL,
        delta      INTEGER NOT NULL,
        reason     TEXT NOT NULL,
        ref_type   TEXT,
        ref_id     TEXT,
        detail     TEXT,
        created_at INTEGER NOT NULL
      );
      CREATE INDEX idx_rep_events_city ON reputation_events(city_id, created_at);
      CREATE TABLE city_reputation (
        city_id    TEXT PRIMARY KEY,
        score      INTEGER NOT NULL DEFAULT 0,
        updated_at INTEGER NOT NULL
      );

      -- International projects (multi-city CC/material funding).
      CREATE TABLE ip_projects (
        project_id   TEXT PRIMARY KEY,
        template_id  TEXT,
        title        TEXT NOT NULL,
        purpose      TEXT,
        proposer_city TEXT NOT NULL,
        status       TEXT NOT NULL DEFAULT 'proposed'
                     CHECK (status IN ('proposed','approved','funding','active','completed','failed','cancelled')),
        target_cc    INTEGER NOT NULL CHECK (target_cc > 0),
        funded_cc    INTEGER NOT NULL DEFAULT 0,
        reward_cc    INTEGER NOT NULL DEFAULT 0 CHECK (reward_cc >= 0),
        duration_ms  INTEGER NOT NULL DEFAULT 0,
        funding_deadline INTEGER,
        build_ready_at INTEGER,
        idem_key     TEXT,
        created_by   TEXT,
        created_at   INTEGER NOT NULL,
        updated_at   INTEGER NOT NULL,
        activated_at INTEGER,
        completed_at INTEGER
      );
      CREATE UNIQUE INDEX idx_iprojects_idem ON ip_projects(idem_key) WHERE idem_key IS NOT NULL;
      CREATE INDEX idx_iprojects_status ON ip_projects(status, funding_deadline);

      CREATE TABLE ip_project_cities (
        project_id TEXT NOT NULL,
        city_id    TEXT NOT NULL,
        role       TEXT NOT NULL CHECK (role IN ('proposer','participant')),
        response   TEXT NOT NULL DEFAULT 'pending' CHECK (response IN ('pending','approved','declined')),
        joined_at  INTEGER NOT NULL,
        responded_at INTEGER,
        PRIMARY KEY (project_id, city_id)
      );

      -- Contributions counted exactly once via unique idem_key. CC sits in
      -- escrow:projects; 'received' materials count toward progress only after
      -- the material delivery is acked by the coordinator (proposer city).
      CREATE TABLE ip_contributions (
        contribution_id TEXT PRIMARY KEY,
        project_id   TEXT NOT NULL,
        city_id      TEXT NOT NULL,
        member_ref   TEXT,
        kind         TEXT NOT NULL CHECK (kind IN ('cc','material')),
        amount       INTEGER,
        item_id      TEXT,
        quantity     INTEGER,
        state        TEXT NOT NULL DEFAULT 'escrowed'
                     CHECK (state IN ('escrowed','received','settled','refunded','forfeited')),
        delivery_id  TEXT,
        idem_key     TEXT NOT NULL UNIQUE,
        created_at   INTEGER NOT NULL
      );
      CREATE INDEX idx_ipcontrib_project ON ip_contributions(project_id, city_id, state);

      CREATE TABLE ip_material_deliveries (
        delivery_id    TEXT PRIMARY KEY,
        contribution_id TEXT NOT NULL,
        project_id     TEXT NOT NULL,
        from_city      TEXT NOT NULL,
        item_id        TEXT NOT NULL,
        quantity       INTEGER NOT NULL,
        state          TEXT NOT NULL DEFAULT 'pending'
                       CHECK (state IN ('pending','in_transit','delivered','failed')),
        created_at     INTEGER NOT NULL,
        updated_at     INTEGER NOT NULL,
        acked_at       INTEGER
      );

      CREATE TABLE ip_milestones (
        milestone_id TEXT PRIMARY KEY,
        project_id   TEXT NOT NULL,
        seq          INTEGER NOT NULL,
        title        TEXT NOT NULL,
        target_cc    INTEGER NOT NULL,
        status       TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','completed')),
        completed_at INTEGER,
        UNIQUE (project_id, seq)
      );

      CREATE TABLE ip_events (
        id         INTEGER PRIMARY KEY AUTOINCREMENT,
        project_id TEXT NOT NULL,
        city_id    TEXT,
        member_ref TEXT,
        action     TEXT NOT NULL,
        detail     TEXT,
        created_at INTEGER NOT NULL
      );
      CREATE INDEX idx_ip_events ON ip_events(project_id, created_at);
    `,
  },
  {
    id: "0006_competitions_rankings",
    sql: `
      -- Verified metric samples. Values are computed server-side from trusted
      -- sources (authenticated snapshots, Phase 2-4 ledger/service records);
      -- clients never submit scores. period_start/end bound the measurement
      -- window so settled seasons stay reproducible.
      CREATE TABLE metric_samples (
        id           INTEGER PRIMARY KEY AUTOINCREMENT,
        city_id      TEXT NOT NULL,
        metric       TEXT NOT NULL,
        value        REAL NOT NULL,
        inputs       TEXT NOT NULL DEFAULT '{}',
        period_start INTEGER NOT NULL,
        period_end   INTEGER NOT NULL,
        methodology  TEXT NOT NULL,
        computed_at  INTEGER NOT NULL,
        UNIQUE (city_id, metric, period_end)
      );
      CREATE INDEX idx_metric_samples ON metric_samples(metric, period_end);

      -- Seasons: a ranked competition window. kind selects behaviour:
      -- 'ranking' (metric leaderboard), 'league' (divisions + promotion),
      -- 'design' (submission voting), 'challenge' (metric targets),
      -- 'championship' (composite ranking + rewards).
      CREATE TABLE seasons (
        season_id        TEXT PRIMARY KEY,
        kind             TEXT NOT NULL
                         CHECK (kind IN ('ranking','league','design','challenge','championship')),
        title            TEXT NOT NULL,
        status           TEXT NOT NULL DEFAULT 'scheduled'
                         CHECK (status IN ('scheduled','active','settling','settled','cancelled')),
        starts_at        INTEGER NOT NULL,
        ends_at          INTEGER NOT NULL,
        methodology      TEXT NOT NULL,
        config           TEXT NOT NULL DEFAULT '{}',
        reward_pool_cc   INTEGER NOT NULL DEFAULT 0,
        reward_account   TEXT,
        created_by       TEXT,
        created_at       INTEGER NOT NULL,
        activated_at     INTEGER,
        settled_at       INTEGER
      );
      CREATE INDEX idx_seasons_status ON seasons(status, starts_at);

      -- Frozen per-city metric values captured at season activation/deadline.
      -- Rankings are computed from THESE rows only — never live data — so a
      -- settled season is reproducible forever.
      CREATE TABLE season_metrics (
        season_id  TEXT NOT NULL,
        city_id    TEXT NOT NULL,
        metric     TEXT NOT NULL,
        value      REAL NOT NULL,
        captured_at INTEGER NOT NULL,
        PRIMARY KEY (season_id, city_id, metric)
      );

      -- Final standings. Written once at settlement; UNIQUE prevents
      -- recompute/regression. historical rows are immutable by convention —
      -- no UPDATE path exists in the domain code.
      CREATE TABLE season_rankings (
        id          INTEGER PRIMARY KEY AUTOINCREMENT,
        season_id   TEXT NOT NULL,
        category    TEXT NOT NULL,
        city_id     TEXT NOT NULL,
        rank        INTEGER NOT NULL,
        score       REAL NOT NULL,
        metric_values TEXT NOT NULL DEFAULT '{}',
        tie_break   TEXT,
        computed_at INTEGER NOT NULL,
        UNIQUE (season_id, category, city_id)
      );
      CREATE INDEX idx_season_rankings ON season_rankings(season_id, category, rank);

      -- League division membership for 'league' seasons.
      CREATE TABLE league_entries (
        season_id TEXT NOT NULL,
        city_id   TEXT NOT NULL,
        division  TEXT NOT NULL,
        points    REAL NOT NULL DEFAULT 0,
        rank      INTEGER,
        promoted  INTEGER NOT NULL DEFAULT 0,
        relegated INTEGER NOT NULL DEFAULT 0,
        PRIMARY KEY (season_id, city_id)
      );

      -- Design competition submissions: one per city per competition.
      CREATE TABLE design_submissions (
        submission_id TEXT PRIMARY KEY,
        season_id     TEXT NOT NULL,
        city_id       TEXT NOT NULL,
        member_ref    TEXT,
        snapshot_version INTEGER,
        title         TEXT,
        caption       TEXT,
        status        TEXT NOT NULL DEFAULT 'active'
                      CHECK (status IN ('active','withdrawn','winner','runner_up')),
        idem_key      TEXT,
        created_at    INTEGER NOT NULL,
        UNIQUE (season_id, city_id)
      );
      CREATE UNIQUE INDEX idx_design_sub_idem ON design_submissions(idem_key) WHERE idem_key IS NOT NULL;
      CREATE INDEX idx_design_sub_season ON design_submissions(season_id, status);

      -- One valid vote per authenticated member per competition; changing the
      -- vote updates the row (vote-changes are allowed inside the window).
      CREATE TABLE design_votes (
        season_id     TEXT NOT NULL,
        voter_key     TEXT NOT NULL,
        submission_id TEXT NOT NULL,
        city_id       TEXT NOT NULL,
        created_at    INTEGER NOT NULL,
        updated_at    INTEGER NOT NULL,
        PRIMARY KEY (season_id, voter_key)
      );
      CREATE INDEX idx_design_votes_sub ON design_votes(submission_id);

      -- Challenge progress rows, recomputed server-side at each tick/settle.
      CREATE TABLE challenge_entries (
        season_id TEXT NOT NULL,
        city_id   TEXT NOT NULL,
        progress  REAL NOT NULL DEFAULT 0,
        completed_at INTEGER,
        PRIMARY KEY (season_id, city_id)
      );

      -- Reward grants: UNIQUE idem_key + UNIQUE(season_id, city_id, kind)
      -- make double-award impossible even across restarts.
      CREATE TABLE reward_grants (
        grant_id    TEXT PRIMARY KEY,
        idem_key    TEXT NOT NULL UNIQUE,
        season_id   TEXT NOT NULL,
        city_id     TEXT NOT NULL,
        kind        TEXT NOT NULL DEFAULT 'placement',
        rank        INTEGER,
        amount_cc   INTEGER NOT NULL CHECK (amount_cc >= 0),
        reason      TEXT,
        ledger_ref  TEXT,
        granted_at  INTEGER NOT NULL
      );
      CREATE INDEX idx_reward_grants_season ON reward_grants(season_id, city_id);

      -- Public award/city honour roll.
      CREATE TABLE city_awards (
        award_id    TEXT PRIMARY KEY,
        city_id     TEXT NOT NULL,
        season_id   TEXT,
        title       TEXT NOT NULL,
        detail      TEXT,
        granted_at  INTEGER NOT NULL
      );
      CREATE INDEX idx_city_awards ON city_awards(city_id, granted_at);

      -- Public news/activity feed for competitions + events (Phase 6 reuses).
      CREATE TABLE world_news (
        id         INTEGER PRIMARY KEY AUTOINCREMENT,
        kind       TEXT NOT NULL,
        title      TEXT NOT NULL,
        body       TEXT,
        city_id    TEXT,
        season_id  TEXT,
        ref_type   TEXT,
        ref_id     TEXT,
        created_at INTEGER NOT NULL
      );
      CREATE INDEX idx_world_news ON world_news(created_at DESC);
    `,
  },
  {
    id: "0007_governance_events",
    sql: `
      -- Versioned constitution / rulebook. Safety invariants are immutable
      -- code constants (SAFETY_INVARIANTS); amendable policy lives here.
      CREATE TABLE constitution_versions (
        version      INTEGER PRIMARY KEY,
        doc          TEXT NOT NULL,
        status       TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','superseded')),
        effective_at INTEGER NOT NULL,
        created_at   INTEGER NOT NULL
      );

      -- Council seats: one city, one vote. Eligibility = registered city in
      -- good standing; appointment is recorded for transparency.
      CREATE TABLE council_seats (
        city_id      TEXT PRIMARY KEY,
        role         TEXT NOT NULL DEFAULT 'representative',
        verified     INTEGER NOT NULL DEFAULT 0,
        appointed_at INTEGER NOT NULL,
        status       TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','suspended','removed'))
      );

      CREATE TABLE council_proposals (
        proposal_id    TEXT PRIMARY KEY,
        title          TEXT NOT NULL,
        kind           TEXT NOT NULL CHECK (kind IN ('rule_change','appointment','sanction','event','treasury')),
        doc            TEXT NOT NULL DEFAULT '{}',
        status         TEXT NOT NULL DEFAULT 'voting'
                       CHECK (status IN ('voting','approved','rejected','expired','effective','failed')),
        created_by_city TEXT NOT NULL,
        created_by_member TEXT,
        opens_at       INTEGER NOT NULL,
        closes_at      INTEGER NOT NULL,
        quorum         INTEGER NOT NULL,
        threshold_bps  INTEGER NOT NULL,
        yes_votes      INTEGER NOT NULL DEFAULT 0,
        no_votes       INTEGER NOT NULL DEFAULT 0,
        abstain_votes  INTEGER NOT NULL DEFAULT 0,
        result         TEXT,
        effective_at   INTEGER,
        idem_key       TEXT,
        created_at     INTEGER NOT NULL,
        settled_at     INTEGER
      );
      CREATE UNIQUE INDEX idx_council_prop_idem ON council_proposals(idem_key) WHERE idem_key IS NOT NULL;
      CREATE INDEX idx_council_prop_status ON council_proposals(status, closes_at);

      -- One valid vote per city per proposal; re-vote updates inside window.
      CREATE TABLE council_votes (
        proposal_id TEXT NOT NULL,
        city_id     TEXT NOT NULL,
        vote        TEXT NOT NULL CHECK (vote IN ('yes','no','abstain')),
        member_ref  TEXT,
        created_at  INTEGER NOT NULL,
        updated_at  INTEGER NOT NULL,
        PRIMARY KEY (proposal_id, city_id)
      );

      -- Enacted/amendable rules. Effective-dated; lookups pick the newest
      -- active version with effective_at <= t. Never retroactive.
      CREATE TABLE gov_rules (
        rule_id      TEXT PRIMARY KEY,
        domain       TEXT NOT NULL,
        rkey         TEXT NOT NULL,
        value        TEXT NOT NULL,
        version      INTEGER NOT NULL,
        status       TEXT NOT NULL DEFAULT 'proposed' CHECK (status IN ('proposed','active','superseded','rejected')),
        proposal_id  TEXT,
        effective_at INTEGER,
        created_at   INTEGER NOT NULL,
        UNIQUE (domain, rkey, version)
      );
      CREATE INDEX idx_gov_rules_lookup ON gov_rules(domain, rkey, status, effective_at);

      -- Treasury admin ops: propose -> approve (different actor) -> execute.
      CREATE TABLE treasury_ops (
        op_id        TEXT PRIMARY KEY,
        action       TEXT NOT NULL CHECK (action IN ('issue','allocate','burn','reserve_move')),
        params       TEXT NOT NULL DEFAULT '{}',
        amount_cc    INTEGER NOT NULL,
        status       TEXT NOT NULL DEFAULT 'proposed' CHECK (status IN ('proposed','approved','rejected','executed','failed')),
        proposed_by_city TEXT NOT NULL,
        approved_by  TEXT,
        idem_key     TEXT,
        result       TEXT,
        created_at   INTEGER NOT NULL,
        decided_at   INTEGER,
        executed_at  INTEGER
      );
      CREATE UNIQUE INDEX idx_treasury_ops_idem ON treasury_ops(idem_key) WHERE idem_key IS NOT NULL;

      -- Disputes: open -> evidence/response -> neutral review -> decision ->
      -- appeal -> closure. public_summary is the privacy-safe projection.
      CREATE TABLE disputes (
        dispute_id     TEXT PRIMARY KEY,
        kind           TEXT NOT NULL,
        opened_by_city TEXT NOT NULL,
        against_city   TEXT,
        ref_type       TEXT,
        ref_id         TEXT,
        summary        TEXT NOT NULL,
        public_summary TEXT,
        status         TEXT NOT NULL DEFAULT 'open'
                       CHECK (status IN ('open','responded','under_review','decided','appealed','closed')),
        decision       TEXT,
        reviewer       TEXT,
        idem_key       TEXT,
        created_at     INTEGER NOT NULL,
        updated_at     INTEGER NOT NULL,
        decided_at     INTEGER,
        closed_at      INTEGER
      );
      CREATE UNIQUE INDEX idx_disputes_idem ON disputes(idem_key) WHERE idem_key IS NOT NULL;
      CREATE INDEX idx_disputes_status ON disputes(status, created_at);

      CREATE TABLE dispute_events (
        id          INTEGER PRIMARY KEY AUTOINCREMENT,
        dispute_id  TEXT NOT NULL,
        actor_city  TEXT,
        actor_role  TEXT,
        kind        TEXT NOT NULL,
        body        TEXT,
        evidence    TEXT,
        created_at  INTEGER NOT NULL
      );
      CREATE INDEX idx_dispute_events ON dispute_events(dispute_id, created_at);

      -- Sanctions: proportionate, time-bounded, reason-coded, appealable.
      CREATE TABLE sanctions (
        sanction_id  TEXT PRIMARY KEY,
        city_id      TEXT NOT NULL,
        dispute_id   TEXT,
        kind         TEXT NOT NULL CHECK (kind IN ('restrict_trade','suspend_treaties','suspend_participation')),
        reason_code  TEXT NOT NULL,
        detail       TEXT,
        starts_at    INTEGER NOT NULL,
        ends_at      INTEGER NOT NULL,
        status       TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','lifted','expired','appealed')),
        created_by   TEXT,
        created_at   INTEGER NOT NULL,
        lifted_at    INTEGER
      );
      CREATE INDEX idx_sanctions_city ON sanctions(city_id, status, ends_at);

      -- Transparency: generated audit reports reconciled against ledgers.
      CREATE TABLE audit_reports (
        id            INTEGER PRIMARY KEY AUTOINCREMENT,
        kind          TEXT NOT NULL,
        period_start  INTEGER NOT NULL,
        period_end    INTEGER NOT NULL,
        payload       TEXT NOT NULL,
        reconciled    INTEGER NOT NULL DEFAULT 0,
        generated_at  INTEGER NOT NULL
      );
      CREATE INDEX idx_audit_reports ON audit_reports(kind, period_end);

      -- World events: deterministic shared conditions with bounded,
      -- reversible effects integrated into Phases 2-5.
      CREATE TABLE world_events (
        event_id       TEXT PRIMARY KEY,
        template       TEXT NOT NULL,
        title          TEXT NOT NULL,
        description    TEXT,
        status         TEXT NOT NULL DEFAULT 'scheduled'
                       CHECK (status IN ('scheduled','active','settling','settled','cancelled')),
        starts_at      INTEGER NOT NULL,
        ends_at        INTEGER NOT NULL,
        config         TEXT NOT NULL DEFAULT '{}',
        scope          TEXT NOT NULL DEFAULT '{}',
        reward_pool_cc INTEGER NOT NULL DEFAULT 0,
        escrow_account TEXT,
        proposal_id    TEXT,
        created_by     TEXT,
        idem_key       TEXT,
        created_at     INTEGER NOT NULL,
        activated_at   INTEGER,
        settled_at     INTEGER
      );
      CREATE UNIQUE INDEX idx_world_events_idem ON world_events(idem_key) WHERE idem_key IS NOT NULL;
      CREATE INDEX idx_world_events_status ON world_events(status, starts_at);

      CREATE TABLE event_participants (
        event_id        TEXT NOT NULL,
        city_id         TEXT NOT NULL,
        contribution_cc INTEGER NOT NULL DEFAULT 0,
        joined_at       INTEGER NOT NULL,
        PRIMARY KEY (event_id, city_id)
      );

      -- Applied/reverted effect log for bounded, reversible event impact.
      CREATE TABLE event_effects (
        id          INTEGER PRIMARY KEY AUTOINCREMENT,
        event_id    TEXT NOT NULL,
        seq         INTEGER NOT NULL,
        kind        TEXT NOT NULL,
        target      TEXT NOT NULL DEFAULT '{}',
        applied_at  INTEGER NOT NULL,
        reverted_at INTEGER
      );
      CREATE INDEX idx_event_effects ON event_effects(event_id, reverted_at);
    `,
  },
  {
    id: "0008_global_material_marketplace",
    sql: `
      -- Seller listings for physical city materials. The seller installation
      -- reserves units in its shared warehouse before publishing; remaining is
      -- the unsold escrow balance.
      CREATE TABLE marketplace_listings (
        listing_id     TEXT PRIMARY KEY,
        seller_city    TEXT NOT NULL REFERENCES cities(city_id),
        material_id    TEXT NOT NULL,
        material_name  TEXT NOT NULL,
        category       TEXT NOT NULL DEFAULT 'materials',
        quantity       INTEGER NOT NULL CHECK (quantity > 0),
        remaining      INTEGER NOT NULL CHECK (remaining >= 0),
        unit_price_cc  INTEGER NOT NULL CHECK (unit_price_cc > 0),
        status         TEXT NOT NULL DEFAULT 'open'
                       CHECK (status IN ('open','sold_out','cancelled')),
        member_ref     TEXT,
        member_rank    TEXT,
        idem_key       TEXT,
        created_at     INTEGER NOT NULL,
        updated_at     INTEGER NOT NULL,
        cancelled_at   INTEGER
      );
      CREATE INDEX idx_marketplace_listings_browse ON marketplace_listings(status, material_id, remaining);
      CREATE INDEX idx_marketplace_listings_seller ON marketplace_listings(seller_city, status, created_at);
      CREATE UNIQUE INDEX idx_marketplace_listings_idem ON marketplace_listings(idem_key) WHERE idem_key IS NOT NULL;

      -- Permanent purchase records. CC settlement happens atomically with the
      -- remaining-quantity update; delivery is confirmed by the buyer install.
      CREATE TABLE marketplace_purchases (
        purchase_id    TEXT PRIMARY KEY,
        listing_id     TEXT NOT NULL REFERENCES marketplace_listings(listing_id),
        buyer_city     TEXT NOT NULL REFERENCES cities(city_id),
        seller_city    TEXT NOT NULL REFERENCES cities(city_id),
        material_id    TEXT NOT NULL,
        quantity       INTEGER NOT NULL CHECK (quantity > 0),
        unit_price_cc  INTEGER NOT NULL CHECK (unit_price_cc > 0),
        total_cc       INTEGER NOT NULL CHECK (total_cc > 0),
        status         TEXT NOT NULL DEFAULT 'paid' CHECK (status IN ('paid','delivered','failed')),
        member_ref     TEXT,
        idem_key       TEXT,
        created_at     INTEGER NOT NULL,
        delivered_at   INTEGER
      );
      CREATE INDEX idx_marketplace_purchases_buyer ON marketplace_purchases(buyer_city, created_at);
      CREATE INDEX idx_marketplace_purchases_seller ON marketplace_purchases(seller_city, created_at);
      CREATE INDEX idx_marketplace_purchases_listing ON marketplace_purchases(listing_id, created_at);
      CREATE UNIQUE INDEX idx_marketplace_purchases_idem ON marketplace_purchases(idem_key) WHERE idem_key IS NOT NULL;

      -- Pending buyer-warehouse receipts. A purchase stays payable exactly
      -- once even if the buyer installation retries or crashes.
      CREATE TABLE marketplace_deliveries (
        delivery_id    TEXT PRIMARY KEY,
        purchase_id    TEXT NOT NULL UNIQUE REFERENCES marketplace_purchases(purchase_id),
        buyer_city     TEXT NOT NULL REFERENCES cities(city_id),
        seller_city    TEXT NOT NULL REFERENCES cities(city_id),
        material_id    TEXT NOT NULL,
        quantity       INTEGER NOT NULL CHECK (quantity > 0),
        state          TEXT NOT NULL DEFAULT 'pending' CHECK (state IN ('pending','delivered','failed')),
        created_at     INTEGER NOT NULL,
        updated_at     INTEGER NOT NULL,
        delivered_at   INTEGER
      );
      CREATE INDEX idx_marketplace_deliveries_buyer ON marketplace_deliveries(buyer_city, state);
      CREATE INDEX idx_marketplace_deliveries_seller ON marketplace_deliveries(seller_city, state);

      -- Unsold units returned to the seller installation after cancellation.
      CREATE TABLE marketplace_returns (
        return_id      TEXT PRIMARY KEY,
        listing_id     TEXT NOT NULL REFERENCES marketplace_listings(listing_id),
        seller_city    TEXT NOT NULL REFERENCES cities(city_id),
        material_id    TEXT NOT NULL,
        quantity       INTEGER NOT NULL CHECK (quantity > 0),
        state          TEXT NOT NULL DEFAULT 'pending' CHECK (state IN ('pending','returned','failed')),
        created_at     INTEGER NOT NULL,
        updated_at     INTEGER NOT NULL,
        returned_at    INTEGER
      );
      CREATE INDEX idx_marketplace_returns_seller ON marketplace_returns(seller_city, state);

      -- Response-level idempotency for marketplace writes. Replays return the
      -- stored response instead of charging, listing or confirming twice.
      CREATE TABLE marketplace_requests (
        idem_key   TEXT PRIMARY KEY,
        kind       TEXT NOT NULL,
        city_id    TEXT NOT NULL,
        ref_id     TEXT,
        response   TEXT NOT NULL,
        created_at INTEGER NOT NULL
      );
      CREATE INDEX idx_marketplace_requests_city ON marketplace_requests(city_id, kind, created_at);
    `,
  },
]

let db = null

export function getDb(dbPath) {
  if (db) return db
  const file = dbPath ?? process.env.MW_DATABASE_PATH ?? path.join(process.cwd(), "data", "mayors-world.db")
  if (file !== ":memory:") mkdirSync(path.dirname(file), { recursive: true })
  db = new DatabaseSync(file)
  db.exec("PRAGMA journal_mode = WAL")
  db.exec("PRAGMA foreign_keys = ON")
  db.exec("PRAGMA busy_timeout = 5000")
  migrate(db)
  return db
}

export function migrate(database = getDb()) {
  database.exec(`CREATE TABLE IF NOT EXISTS schema_migrations (id TEXT PRIMARY KEY, applied_at INTEGER NOT NULL)`)
  const applied = new Set(
    database.prepare("SELECT id FROM schema_migrations").all().map((r) => r.id),
  )
  for (const m of MIGRATIONS) {
    if (applied.has(m.id)) continue
    database.exec("BEGIN")
    try {
      database.exec(m.sql)
      database.prepare("INSERT INTO schema_migrations (id, applied_at) VALUES (?, ?)").run(m.id, Date.now())
      database.exec("COMMIT")
    } catch (err) {
      database.exec("ROLLBACK")
      throw err
    }
  }
  return database
}

/** Runs fn inside a SQLite transaction; rolls back on throw. */
export function txn(database, fn) {
  database.exec("BEGIN IMMEDIATE")
  try {
    const result = fn()
    database.exec("COMMIT")
    return result
  } catch (err) {
    database.exec("ROLLBACK")
    throw err
  }
}

/** Test hook: close and forget the singleton so a fresh DB can be opened. */
export function closeDb() {
  if (db) {
    db.close()
    db = null
  }
}
