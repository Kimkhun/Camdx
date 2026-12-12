-- Changes to tables owned by the database admin, for databases created before the change.
-- init.sql only runs on an empty data volume; this runs on every start and must stay idempotent.
\connect gateway_db

-- Feature F: the EventNotification envelope of each message (no personal data).
ALTER TABLE audit_log ADD COLUMN IF NOT EXISTS event TEXT NOT NULL DEFAULT '';
