-- Endless Frontier 2 Tracker: Supabase Postgres Schema
-- Run automatically by server/db.mjs on startup, or manually in the Supabase SQL Editor.

CREATE TABLE IF NOT EXISTS kl_entries (
  id BIGSERIAL PRIMARY KEY,
  discord_user_id TEXT NOT NULL,
  knight_level INTEGER NOT NULL CHECK (knight_level > 0),
  note TEXT,
  recorded_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_kl_entries_user_recorded
  ON kl_entries (discord_user_id, recorded_at DESC, id DESC);
