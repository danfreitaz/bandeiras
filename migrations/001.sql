CREATE TABLE IF NOT EXISTS bandeiras_rooms (code text PRIMARY KEY CHECK (code ~ '^[A-Z]{4}$'), state jsonb NOT NULL, updated_at timestamptz NOT NULL DEFAULT now());
CREATE INDEX IF NOT EXISTS bandeiras_rooms_updated ON bandeiras_rooms(updated_at);
