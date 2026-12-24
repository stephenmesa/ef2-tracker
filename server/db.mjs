import dns from 'node:dns';
import pg from 'pg';

const { Pool } = pg;

// Prefer IPv4 when available, falling back to default DNS if only IPv6 exists
function lookupPreferIPv4(hostname, options, callback) {
  if (typeof options === 'function') {
    callback = options;
    options = {};
  }
  dns.lookup(hostname, { ...options, family: 4 }, (err, address, family) => {
    if (!err && address) {
      return callback(null, address, family);
    }
    dns.lookup(hostname, options, callback);
  });
}

let pool = null;
let initialized = false;
let initPromise = null;

function getDatabaseUrl() {
  const raw = process.env.DATABASE_URL?.trim() || '';
  if (!raw || raw.includes('your_password') || raw.includes('your_project_ref')) {
    return '';
  }
  return raw;
}

export function isDatabaseConfigured() {
  return Boolean(getDatabaseUrl());
}

function getPool() {
  if (pool) return pool;
  const connectionString = getDatabaseUrl();
  if (!connectionString) {
    throw new Error('DATABASE_URL is not configured.');
  }

  const isLocal =
    connectionString.includes('localhost') ||
    connectionString.includes('127.0.0.1');

  pool = new Pool({
    connectionString,
    ssl: isLocal ? false : { rejectUnauthorized: false },
    lookup: lookupPreferIPv4,
  });

  return pool;
}

export async function ensureSchema() {
  if (initialized) return;
  if (initPromise) return initPromise;

  initPromise = (async () => {
    const db = getPool();
    await db.query(`
      CREATE TABLE IF NOT EXISTS kl_entries (
        id BIGSERIAL PRIMARY KEY,
        discord_user_id TEXT NOT NULL,
        knight_level INTEGER NOT NULL CHECK (knight_level > 0),
        note TEXT,
        recorded_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      CREATE INDEX IF NOT EXISTS idx_kl_entries_user_recorded
        ON kl_entries (discord_user_id, recorded_at DESC, id DESC);
      CREATE TABLE IF NOT EXISTS sr_entries (
        id BIGSERIAL PRIMARY KEY,
        discord_user_id TEXT NOT NULL,
        mpm DOUBLE PRECISION NOT NULL CHECK (mpm > 0),
        total_medals DOUBLE PRECISION,
        note TEXT,
        recorded_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      ALTER TABLE sr_entries ALTER COLUMN total_medals DROP NOT NULL;
      CREATE INDEX IF NOT EXISTS idx_sr_entries_user_recorded
        ON sr_entries (discord_user_id, recorded_at DESC, id DESC);
      CREATE TABLE IF NOT EXISTS medal_entries (
        id BIGSERIAL PRIMARY KEY,
        discord_user_id TEXT NOT NULL,
        total_medals DOUBLE PRECISION NOT NULL CHECK (total_medals > 0),
        note TEXT,
        recorded_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      CREATE INDEX IF NOT EXISTS idx_medal_entries_user_recorded
        ON medal_entries (discord_user_id, recorded_at DESC, id DESC);
    `);
    initialized = true;
  })();

  try {
    await initPromise;
  } catch (err) {
    initPromise = null;
    throw err;
  }
}

function mapKlRow(row) {
  return {
    id: Number(row.id),
    discordUserId: row.discord_user_id,
    knightLevel: Number(row.knight_level),
    note: row.note || null,
    recordedAt:
      row.recorded_at instanceof Date
        ? row.recorded_at.toISOString()
        : String(row.recorded_at),
  };
}

export async function listKlEntries(discordUserId) {
  await ensureSchema();
  const db = getPool();
  const { rows } = await db.query(
    `SELECT id, discord_user_id, knight_level, note, recorded_at
     FROM kl_entries
     WHERE discord_user_id = $1
     ORDER BY recorded_at DESC, id DESC`,
    [discordUserId]
  );
  return rows.map(mapKlRow);
}

export async function createKlEntry({ discordUserId, knightLevel, note, recordedAt }) {
  await ensureSchema();
  const db = getPool();
  const { rows } = await db.query(
    `INSERT INTO kl_entries (discord_user_id, knight_level, note, recorded_at)
     VALUES ($1, $2, $3, COALESCE($4::timestamptz, NOW()))
     RETURNING id, discord_user_id, knight_level, note, recorded_at`,
    [discordUserId, knightLevel, note || null, recordedAt || null]
  );
  return mapKlRow(rows[0]);
}

export async function deleteKlEntry(id, discordUserId) {
  await ensureSchema();
  const db = getPool();
  const result = await db.query(
    `DELETE FROM kl_entries
     WHERE id = $1 AND discord_user_id = $2`,
    [id, discordUserId]
  );
  return result.rowCount > 0;
}

export async function getLatestKnownDiscordUserId() {
  await ensureSchema();
  const db = getPool();
  const { rows } = await db.query(
    `SELECT discord_user_id FROM (
       SELECT discord_user_id, recorded_at FROM kl_entries
       UNION ALL
       SELECT discord_user_id, recorded_at FROM sr_entries
       UNION ALL
       SELECT discord_user_id, recorded_at FROM medal_entries
     ) combined
     ORDER BY recorded_at DESC
     LIMIT 1`
  );
  return rows[0]?.discord_user_id || null;
}

export async function deleteAllKlEntriesForUser(discordUserId) {
  await ensureSchema();
  const db = getPool();
  const result = await db.query(
    `DELETE FROM kl_entries WHERE discord_user_id = $1`,
    [discordUserId]
  );
  return result.rowCount;
}

function mapSrRow(row) {
  return {
    id: Number(row.id),
    discordUserId: row.discord_user_id,
    mpm: Number(row.mpm),
    totalMedals: row.total_medals !== null ? Number(row.total_medals) : null,
    note: row.note || null,
    recordedAt:
      row.recorded_at instanceof Date
        ? row.recorded_at.toISOString()
        : String(row.recorded_at),
  };
}

export async function listSrEntries(discordUserId) {
  await ensureSchema();
  const db = getPool();
  const { rows } = await db.query(
    `SELECT id, discord_user_id, mpm, total_medals, note, recorded_at
     FROM sr_entries
     WHERE discord_user_id = $1
     ORDER BY recorded_at DESC, id DESC`,
    [discordUserId]
  );
  return rows.map(mapSrRow);
}

export async function createSrEntry({
  discordUserId,
  mpm,
  totalMedals = null,
  note,
  recordedAt,
}) {
  await ensureSchema();
  const db = getPool();
  const { rows } = await db.query(
    `INSERT INTO sr_entries (discord_user_id, mpm, total_medals, note, recorded_at)
     VALUES ($1, $2, $3, $4, COALESCE($5::timestamptz, NOW()))
     RETURNING id, discord_user_id, mpm, total_medals, note, recorded_at`,
    [discordUserId, mpm, totalMedals, note || null, recordedAt || null]
  );
  return mapSrRow(rows[0]);
}

export async function deleteSrEntry(id, discordUserId) {
  await ensureSchema();
  const db = getPool();
  const result = await db.query(
    `DELETE FROM sr_entries
     WHERE id = $1 AND discord_user_id = $2`,
    [id, discordUserId]
  );
  return result.rowCount > 0;
}

function mapMedalRow(row) {
  return {
    id: Number(row.id),
    discordUserId: row.discord_user_id,
    totalMedals: Number(row.total_medals),
    note: row.note || null,
    recordedAt:
      row.recorded_at instanceof Date
        ? row.recorded_at.toISOString()
        : String(row.recorded_at),
  };
}

export async function listMedalEntries(discordUserId) {
  await ensureSchema();
  const db = getPool();
  const { rows } = await db.query(
    `SELECT id, discord_user_id, total_medals, note, recorded_at
     FROM medal_entries
     WHERE discord_user_id = $1
     ORDER BY recorded_at DESC, id DESC`,
    [discordUserId]
  );
  return rows.map(mapMedalRow);
}

export async function createMedalEntry({
  discordUserId,
  totalMedals,
  note,
  recordedAt,
}) {
  await ensureSchema();
  const db = getPool();
  const { rows } = await db.query(
    `INSERT INTO medal_entries (discord_user_id, total_medals, note, recorded_at)
     VALUES ($1, $2, $3, COALESCE($4::timestamptz, NOW()))
     RETURNING id, discord_user_id, total_medals, note, recorded_at`,
    [discordUserId, totalMedals, note || null, recordedAt || null]
  );
  return mapMedalRow(rows[0]);
}

export async function deleteMedalEntry(id, discordUserId) {
  await ensureSchema();
  const db = getPool();
  const result = await db.query(
    `DELETE FROM medal_entries
     WHERE id = $1 AND discord_user_id = $2`,
    [id, discordUserId]
  );
  return result.rowCount > 0;
}

export async function deleteAllMedalEntriesForUser(discordUserId) {
  await ensureSchema();
  const db = getPool();
  const result = await db.query(
    `DELETE FROM medal_entries WHERE discord_user_id = $1`,
    [discordUserId]
  );
  return result.rowCount;
}

export async function deleteAllSrEntriesForUser(discordUserId) {
  await ensureSchema();
  const db = getPool();
  const result = await db.query(
    `DELETE FROM sr_entries WHERE discord_user_id = $1`,
    [discordUserId]
  );
  return result.rowCount;
}

export async function closePool() {
  if (pool) {
    await pool.end();
    pool = null;
  }
}
