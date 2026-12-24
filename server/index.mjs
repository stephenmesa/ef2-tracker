import 'dotenv/config';
import crypto from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import {
  createKlEntry,
  createMedalEntry,
  createSrEntry,
  deleteKlEntry,
  deleteMedalEntry,
  deleteSrEntry,
  isDatabaseConfigured,
  listKlEntries,
  listMedalEntries,
  listSrEntries,
} from './db.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
const PORT = Number(process.env.PORT || 3001);

const DISCORD_API_BASE = 'https://discord.com/api/v10';
const OAUTH_SCOPES = ['identify', 'guilds', 'guilds.members.read'];

const SESSION_COOKIE = 'ef2_session';
const STATE_COOKIE = 'ef2_oauth_state';
const SESSION_TTL_MS = 1000 * 60 * 60 * 24; // 24 hours
const ROLE_CACHE_TTL_MS = 1000 * 60 * 10; // 10 minutes
const rateLimitByUser = new Map(); // discordUserId -> timestamp (ms)

function logDiscordRateLimit(endpoint, res) {
  const keys = [
    'x-ratelimit-bucket',
    'x-ratelimit-limit',
    'x-ratelimit-remaining',
    'x-ratelimit-reset',
    'x-ratelimit-reset-after',
    'x-ratelimit-scope',
    'retry-after',
  ];
  const headers = {};
  for (const key of keys) {
    const val = res.headers.get(key);
    if (val !== null) headers[key] = val;
  }
  console.log(`[Discord RateLimit] ${endpoint} (${res.status}):`, headers);
}

// In-memory session store (maps sessionId -> { accessToken, user, expiresAt })
const sessions = new Map();

function getConfig() {
  const clientId = process.env.DISCORD_CLIENT_ID?.trim() || '';
  const clientSecret = process.env.DISCORD_CLIENT_SECRET?.trim() || '';
  const redirectUri =
    process.env.DISCORD_REDIRECT_URI?.trim() ||
    'http://localhost:5173/api/auth/callback';
  const guildId = process.env.DISCORD_GUILD_ID?.trim() || '';
  const roleId = process.env.DISCORD_ROLE_ID?.trim() || '';
  const sessionSecret =
    process.env.SESSION_SECRET?.trim() || 'dev-insecure-fallback-secret';

  const isPlaceholder = (val) =>
    !val || val.startsWith('your_') || val === 'change_me_to_a_long_random_secret_string';

  const missing = [];
  if (isPlaceholder(clientId)) missing.push('DISCORD_CLIENT_ID');
  if (isPlaceholder(clientSecret)) missing.push('DISCORD_CLIENT_SECRET');
  if (isPlaceholder(guildId)) missing.push('DISCORD_GUILD_ID');
  if (isPlaceholder(roleId)) missing.push('DISCORD_ROLE_ID');

  return {
    clientId,
    clientSecret,
    redirectUri,
    guildId,
    roleId,
    sessionSecret,
    configured: missing.length === 0,
    missing,
  };
}

function parseCookies(req) {
  const header = req.headers.cookie;
  if (!header) return {};
  const cookies = {};
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = decodeURIComponent(part.slice(idx + 1).trim());
    cookies[key] = val;
  }
  return cookies;
}

function signValue(value, secret) {
  const sig = crypto.createHmac('sha256', secret).update(value).digest('base64url');
  return `${value}.${sig}`;
}

function verifySignedValue(signed, secret) {
  if (!signed || !signed.includes('.')) return null;
  const lastDot = signed.lastIndexOf('.');
  const value = signed.slice(0, lastDot);
  const sig = signed.slice(lastDot + 1);
  const expected = crypto.createHmac('sha256', secret).update(value).digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expectedBuf = Buffer.from(expected);
  if (sigBuf.length !== expectedBuf.length) return null;
  if (!crypto.timingSafeEqual(sigBuf, expectedBuf)) return null;
  return value;
}

function setCookie(res, name, value, maxAgeSeconds) {
  const isProd = process.env.NODE_ENV === 'production';
  const parts = [
    `${name}=${encodeURIComponent(value)}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
  ];
  if (typeof maxAgeSeconds === 'number') {
    parts.push(`Max-Age=${maxAgeSeconds}`);
  }
  if (isProd) {
    parts.push('Secure');
  }
  res.append('Set-Cookie', parts.join('; '));
}

function clearCookie(res, name) {
  setCookie(res, name, '', 0);
}

function getSessionFromRequest(req, sessionSecret) {
  const cookies = parseCookies(req);
  const raw = cookies[SESSION_COOKIE];
  const sessionId = verifySignedValue(raw, sessionSecret);
  if (!sessionId) return null;
  const session = sessions.get(sessionId);
  if (!session) return null;
  if (Date.now() > session.expiresAt) {
    sessions.delete(sessionId);
    return null;
  }
  return session;
}

app.use(express.json());

// Returns public configuration status (never exposes secrets)
app.get('/api/config', (_req, res) => {
  const cfg = getConfig();
  res.json({
    configured: cfg.configured,
    dbConfigured: isDatabaseConfigured(),
    missing: cfg.missing,
    guildId: cfg.guildId && !cfg.guildId.startsWith('your_') ? cfg.guildId : '',
    roleId: cfg.roleId && !cfg.roleId.startsWith('your_') ? cfg.roleId : '',
    redirectUri: cfg.redirectUri,
  });
});

// Initiates Discord OAuth2 Authorization Code flow
app.get('/api/auth/login', (req, res) => {
  const cfg = getConfig();
  if (!cfg.clientId || cfg.clientId.startsWith('your_')) {
    return res.redirect('/?auth_error=missing_client_id');
  }

  const state = crypto.randomBytes(24).toString('base64url');
  const signedState = signValue(state, cfg.sessionSecret);
  setCookie(res, STATE_COOKIE, signedState, 300); // 5 minutes

  const params = new URLSearchParams({
    client_id: cfg.clientId,
    redirect_uri: cfg.redirectUri,
    response_type: 'code',
    scope: OAUTH_SCOPES.join(' '),
    state,
    prompt: 'consent',
  });

  res.redirect(`https://discord.com/oauth2/authorize?${params.toString()}`);
});

// Handles Discord OAuth2 callback
app.get('/api/auth/callback', async (req, res) => {
  const cfg = getConfig();
  const { code, state, error, error_description } = req.query;

  if (error) {
    const msg = encodeURIComponent(String(error_description || error));
    return res.redirect(`/?auth_error=${msg}`);
  }

  const cookies = parseCookies(req);
  const expectedState = verifySignedValue(cookies[STATE_COOKIE], cfg.sessionSecret);
  clearCookie(res, STATE_COOKIE);

  if (!code || !state || !expectedState || state !== expectedState) {
    return res.redirect('/?auth_error=invalid_oauth_state');
  }

  try {
    const tokenRes = await fetch(`${DISCORD_API_BASE}/oauth2/token`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: new URLSearchParams({
        client_id: cfg.clientId,
        client_secret: cfg.clientSecret,
        grant_type: 'authorization_code',
        code: String(code),
        redirect_uri: cfg.redirectUri,
      }),
    });

    if (!tokenRes.ok) {
      const errText = await tokenRes.text();
      console.error('Discord token exchange failed:', tokenRes.status, errText);
      return res.redirect('/?auth_error=token_exchange_failed');
    }

    const tokenData = await tokenRes.json();
    const accessToken = tokenData.access_token;

    const userRes = await fetch(`${DISCORD_API_BASE}/users/@me`, {
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    });
    logDiscordRateLimit('/users/@me', userRes);

    if (!userRes.ok) {
      return res.redirect('/?auth_error=user_fetch_failed');
    }

    const user = await userRes.json();
    const sessionId = crypto.randomBytes(32).toString('base64url');
    const expiresAt = Date.now() + Math.min(SESSION_TTL_MS, (tokenData.expires_in || 3600) * 1000);

    sessions.set(sessionId, {
      sessionId,
      accessToken,
      user: {
        id: user.id,
        username: user.username,
        globalName: user.global_name || null,
        discriminator: user.discriminator,
        avatar: user.avatar,
      },
      expiresAt,
    });

    const signedSession = signValue(sessionId, cfg.sessionSecret);
    setCookie(res, SESSION_COOKIE, signedSession, Math.floor(SESSION_TTL_MS / 1000));

    res.redirect('/');
  } catch (err) {
    console.error('OAuth callback error:', err);
    res.redirect('/?auth_error=unexpected_server_error');
  }
});

// Logs out and destroys session
app.post('/api/auth/logout', (req, res) => {
  const cfg = getConfig();
  const session = getSessionFromRequest(req, cfg.sessionSecret);
  if (session) {
    sessions.delete(session.sessionId);
  }
  clearCookie(res, SESSION_COOKIE);
  res.json({ ok: true });
});

async function fetchGuildCheck(session, targetGuildId, targetRoleId, { forceRefresh = false } = {}) {
  const cached = session.guildCheckCache;
  if (
    !forceRefresh &&
    cached &&
    cached.guildId === targetGuildId &&
    cached.roleId === targetRoleId &&
    Date.now() - cached.checkedAt < ROLE_CACHE_TTL_MS
  ) {
    return { status: 200, guildCheck: cached.data };
  }

  const rateLimitedUntil = rateLimitByUser.get(session.user.id) || 0;
  if (Date.now() < rateLimitedUntil) {
    if (cached && cached.guildId === targetGuildId && cached.roleId === targetRoleId) {
      return { status: 200, guildCheck: cached.data };
    }
    const waitSec = Math.ceil((rateLimitedUntil - Date.now()) / 1000);
    return {
      status: 429,
      error: `Discord rate limit active. Please wait ${waitSec}s before trying again.`,
    };
  }

  // Deduplicate concurrent requests (e.g. React StrictMode double-mount)
  if (
    session.pendingGuildCheck &&
    session.pendingGuildCheck.guildId === targetGuildId &&
    session.pendingGuildCheck.roleId === targetRoleId
  ) {
    return session.pendingGuildCheck.promise;
  }

  const promise = (async () => {
    const memberRes = await fetch(
      `${DISCORD_API_BASE}/users/@me/guilds/${encodeURIComponent(targetGuildId)}/member`,
      {
        headers: { Authorization: `Bearer ${session.accessToken}` },
      }
    );
    logDiscordRateLimit(`/users/@me/guilds/${targetGuildId}/member`, memberRes);

    if (memberRes.status === 401) {
      return { status: 401 };
    }

    if (memberRes.status === 429) {
      let retryAfterSec = 10;
      const detail = await memberRes.text();
      try {
        const parsed = JSON.parse(detail);
        if (typeof parsed.retry_after === 'number' && parsed.retry_after > 0) {
          retryAfterSec = parsed.retry_after;
        }
      } catch {
        // Ignore JSON parse failure
      }
      rateLimitByUser.set(session.user.id, Date.now() + Math.ceil(retryAfterSec * 1000));

      if (cached && cached.guildId === targetGuildId && cached.roleId === targetRoleId) {
        return { status: 200, guildCheck: cached.data };
      }
      return {
        status: 429,
        error: `Discord rate limited this check. Please wait ${Math.ceil(retryAfterSec)}s and try again.`,
      };
    }

    if (memberRes.status === 404) {
      const data = {
        guildId: targetGuildId,
        roleId: targetRoleId,
        guild: null,
        inGuild: false,
        hasRole: false,
        roles: [],
        nick: null,
        joinedAt: null,
      };
      session.guildCheckCache = {
        guildId: targetGuildId,
        roleId: targetRoleId,
        data,
        checkedAt: Date.now(),
      };
      return { status: 200, guildCheck: data };
    }

    if (!memberRes.ok) {
      const detail = await memberRes.text();
      return {
        status: 502,
        error: `Discord API error (${memberRes.status}): ${detail}`,
      };
    }

    const member = await memberRes.json();
    const roles = Array.isArray(member.roles) ? member.roles : [];
    const hasRole = roles.includes(targetRoleId);

    const data = {
      guildId: targetGuildId,
      roleId: targetRoleId,
      guild: null,
      inGuild: true,
      hasRole,
      roles,
      nick: member.nick || null,
      joinedAt: member.joined_at || null,
    };

    session.guildCheckCache = {
      guildId: targetGuildId,
      roleId: targetRoleId,
      data,
      checkedAt: Date.now(),
    };

    return { status: 200, guildCheck: data };
  })();

  session.pendingGuildCheck = { guildId: targetGuildId, roleId: targetRoleId, promise };
  try {
    return await promise;
  } finally {
    if (session.pendingGuildCheck?.promise === promise) {
      session.pendingGuildCheck = null;
    }
  }
}

// Returns authenticated user and their role verification status in the target guild
app.get('/api/me', async (req, res) => {
  const cfg = getConfig();
  const session = getSessionFromRequest(req, cfg.sessionSecret);

  if (!session) {
    return res.status(401).json({ authenticated: false });
  }

  const targetGuildId =
    (typeof req.query.guildId === 'string' && req.query.guildId.trim()) ||
    (cfg.guildId && !cfg.guildId.startsWith('your_') ? cfg.guildId : '');
  const targetRoleId =
    (typeof req.query.roleId === 'string' && req.query.roleId.trim()) ||
    (cfg.roleId && !cfg.roleId.startsWith('your_') ? cfg.roleId : '');

  if (!targetGuildId || !targetRoleId) {
    return res.json({
      authenticated: true,
      user: session.user,
      guildCheck: null,
      error: 'Target Server ID (DISCORD_GUILD_ID) and Role ID (DISCORD_ROLE_ID) are not configured.',
    });
  }

  const forceRefresh = req.query.refresh === '1';

  try {
    const result = await fetchGuildCheck(session, targetGuildId, targetRoleId, { forceRefresh });

    if (result.status === 401) {
      sessions.delete(session.sessionId);
      clearCookie(res, SESSION_COOKIE);
      return res.status(401).json({ authenticated: false });
    }

    if (result.status !== 200) {
      return res.status(result.status).json({
        authenticated: true,
        user: session.user,
        guildCheck: null,
        error: result.error,
      });
    }

    return res.json({
      authenticated: true,
      user: session.user,
      guildCheck: result.guildCheck,
    });
  } catch (err) {
    console.error('Error checking guild role:', err);
    return res.status(500).json({
      authenticated: true,
      user: session.user,
      guildCheck: null,
      error: 'Failed to contact Discord API.',
    });
  }
});

// Middleware: requires authenticated Discord session + verified server role
async function requireAuthorizedMember(req, res, next) {
  const cfg = getConfig();
  const session = getSessionFromRequest(req, cfg.sessionSecret);

  if (!session) {
    return res.status(401).json({ error: 'Authentication required.' });
  }

  if (!cfg.guildId || !cfg.roleId || cfg.guildId.startsWith('your_') || cfg.roleId.startsWith('your_')) {
    return res.status(503).json({ error: 'Server role verification is not configured.' });
  }

  try {
    const result = await fetchGuildCheck(session, cfg.guildId, cfg.roleId);

    if (result.status === 401) {
      sessions.delete(session.sessionId);
      clearCookie(res, SESSION_COOKIE);
      return res.status(401).json({ error: 'Session expired.' });
    }

    if (result.status !== 200) {
      return res.status(result.status).json({ error: result.error || 'Failed to verify Discord server role.' });
    }

    if (!result.guildCheck.inGuild || !result.guildCheck.hasRole) {
      return res.status(403).json({ error: 'Required Discord server role not found.' });
    }

    req.auth = session;
    return next();
  } catch (err) {
    console.error('Role verification error:', err);
    return res.status(500).json({ error: 'Failed to verify Discord server role.' });
  }
}

// List Knight Level entries for the authenticated user
app.get('/api/kl', requireAuthorizedMember, async (req, res) => {
  if (!isDatabaseConfigured()) {
    return res.status(503).json({ error: 'DATABASE_URL is not configured.' });
  }
  try {
    const entries = await listKlEntries(req.auth.user.id);
    res.json({ entries });
  } catch (err) {
    console.error('Error listing KL entries:', err);
    res.status(500).json({ error: 'Failed to load Knight Level entries.' });
  }
});

// Create a new Knight Level entry
app.post('/api/kl', requireAuthorizedMember, async (req, res) => {
  if (!isDatabaseConfigured()) {
    return res.status(503).json({ error: 'DATABASE_URL is not configured.' });
  }

  const rawLevel = req.body?.knightLevel;
  const knightLevel = Number(rawLevel);
  if (!Number.isInteger(knightLevel) || knightLevel < 1 || knightLevel > 1_000_000) {
    return res.status(400).json({ error: 'Knight Level must be a positive whole number.' });
  }

  const rawNote = typeof req.body?.note === 'string' ? req.body.note.trim() : '';
  if (rawNote.length > 200) {
    return res.status(400).json({ error: 'Note must be 200 characters or fewer.' });
  }

  let recordedAt = null;
  if (typeof req.body?.recordedAt === 'string' && req.body.recordedAt.trim()) {
    const parsed = new Date(req.body.recordedAt);
    if (Number.isNaN(parsed.getTime())) {
      return res.status(400).json({ error: 'Invalid recordedAt timestamp.' });
    }
    recordedAt = parsed.toISOString();
  }

  try {
    const entry = await createKlEntry({
      discordUserId: req.auth.user.id,
      knightLevel,
      note: rawNote || null,
      recordedAt,
    });
    res.status(201).json({ entry });
  } catch (err) {
    console.error('Error creating KL entry:', err);
    res.status(500).json({ error: 'Failed to save Knight Level entry.' });
  }
});

// Delete a Knight Level entry owned by the authenticated user
app.delete('/api/kl/:id', requireAuthorizedMember, async (req, res) => {
  if (!isDatabaseConfigured()) {
    return res.status(503).json({ error: 'DATABASE_URL is not configured.' });
  }

  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id < 1) {
    return res.status(400).json({ error: 'Invalid entry ID.' });
  }

  try {
    const deleted = await deleteKlEntry(id, req.auth.user.id);
    if (!deleted) {
      return res.status(404).json({ error: 'Entry not found.' });
    }
    res.json({ ok: true });
  } catch (err) {
    console.error('Error deleting KL entry:', err);
    res.status(500).json({ error: 'Failed to delete Knight Level entry.' });
  }
});

// List Soul Rest (SR) MPM & Total Medals entries
app.get('/api/sr', requireAuthorizedMember, async (req, res) => {
  if (!isDatabaseConfigured()) {
    return res.status(503).json({ error: 'DATABASE_URL is not configured.' });
  }
  try {
    const entries = await listSrEntries(req.auth.user.id);
    res.json({ entries });
  } catch (err) {
    console.error('Error listing SR entries:', err);
    res.status(500).json({ error: 'Failed to load Soul Rest entries.' });
  }
});

// Create a new Soul Rest (SR) MPM entry
app.post('/api/sr', requireAuthorizedMember, async (req, res) => {
  if (!isDatabaseConfigured()) {
    return res.status(503).json({ error: 'DATABASE_URL is not configured.' });
  }

  const mpm = Number(req.body?.mpm);
  if (!Number.isFinite(mpm) || mpm <= 0) {
    return res.status(400).json({ error: 'SR MPM must be a positive number.' });
  }

  const rawNote = typeof req.body?.note === 'string' ? req.body.note.trim() : '';
  if (rawNote.length > 200) {
    return res.status(400).json({ error: 'Note must be 200 characters or fewer.' });
  }

  let recordedAt = null;
  if (typeof req.body?.recordedAt === 'string' && req.body.recordedAt.trim()) {
    const parsed = new Date(req.body.recordedAt);
    if (Number.isNaN(parsed.getTime())) {
      return res.status(400).json({ error: 'Invalid recordedAt timestamp.' });
    }
    recordedAt = parsed.toISOString();
  }

  try {
    const entry = await createSrEntry({
      discordUserId: req.auth.user.id,
      mpm,
      note: rawNote || null,
      recordedAt,
    });
    res.status(201).json({ entry });
  } catch (err) {
    console.error('Error creating SR entry:', err);
    res.status(500).json({ error: 'Failed to save Soul Rest entry.' });
  }
});

// Delete a Soul Rest entry owned by the authenticated user
app.delete('/api/sr/:id', requireAuthorizedMember, async (req, res) => {
  if (!isDatabaseConfigured()) {
    return res.status(503).json({ error: 'DATABASE_URL is not configured.' });
  }

  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id < 1) {
    return res.status(400).json({ error: 'Invalid entry ID.' });
  }

  try {
    const deleted = await deleteSrEntry(id, req.auth.user.id);
    if (!deleted) {
      return res.status(404).json({ error: 'Entry not found.' });
    }
    res.json({ ok: true });
  } catch (err) {
    console.error('Error deleting SR entry:', err);
    res.status(500).json({ error: 'Failed to delete Soul Rest entry.' });
  }
});

// List Total Medals entries
app.get('/api/medals', requireAuthorizedMember, async (req, res) => {
  if (!isDatabaseConfigured()) {
    return res.status(503).json({ error: 'DATABASE_URL is not configured.' });
  }
  try {
    const entries = await listMedalEntries(req.auth.user.id);
    res.json({ entries });
  } catch (err) {
    console.error('Error listing medal entries:', err);
    res.status(500).json({ error: 'Failed to load Total Medals history.' });
  }
});

// Create a new Total Medals entry
app.post('/api/medals', requireAuthorizedMember, async (req, res) => {
  if (!isDatabaseConfigured()) {
    return res.status(503).json({ error: 'DATABASE_URL is not configured.' });
  }

  const totalMedals = Number(req.body?.totalMedals);
  if (!Number.isFinite(totalMedals) || totalMedals <= 0) {
    return res.status(400).json({ error: 'Total medals must be a positive number.' });
  }

  const rawNote = typeof req.body?.note === 'string' ? req.body.note.trim() : '';
  if (rawNote.length > 200) {
    return res.status(400).json({ error: 'Note must be 200 characters or fewer.' });
  }

  let recordedAt = null;
  if (typeof req.body?.recordedAt === 'string' && req.body.recordedAt.trim()) {
    const parsed = new Date(req.body.recordedAt);
    if (Number.isNaN(parsed.getTime())) {
      return res.status(400).json({ error: 'Invalid recordedAt timestamp.' });
    }
    recordedAt = parsed.toISOString();
  }

  try {
    const entry = await createMedalEntry({
      discordUserId: req.auth.user.id,
      totalMedals,
      note: rawNote || null,
      recordedAt,
    });
    res.status(201).json({ entry });
  } catch (err) {
    console.error('Error creating medal entry:', err);
    res.status(500).json({ error: 'Failed to save Total Medals entry.' });
  }
});

// Delete a Total Medals entry owned by the authenticated user
app.delete('/api/medals/:id', requireAuthorizedMember, async (req, res) => {
  if (!isDatabaseConfigured()) {
    return res.status(503).json({ error: 'DATABASE_URL is not configured.' });
  }

  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id < 1) {
    return res.status(400).json({ error: 'Invalid entry ID.' });
  }

  try {
    const deleted = await deleteMedalEntry(id, req.auth.user.id);
    if (!deleted) {
      return res.status(404).json({ error: 'Entry not found.' });
    }
    res.json({ ok: true });
  } catch (err) {
    console.error('Error deleting medal entry:', err);
    res.status(500).json({ error: 'Failed to delete Total Medals entry.' });
  }
});

// Serve built React app in production
if (process.env.NODE_ENV === 'production') {
  const distDir = path.resolve(__dirname, '..', 'dist');
  app.use(express.static(distDir));
  app.get('*', (_req, res) => {
    res.sendFile(path.join(distDir, 'index.html'));
  });
}

app.listen(PORT, () => {
  console.log(`EF2 Tracker API listening on http://localhost:${PORT}`);
});
