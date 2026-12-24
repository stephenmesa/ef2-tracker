import 'dotenv/config';
import crypto from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
const PORT = Number(process.env.PORT || 3001);

const DISCORD_API_BASE = 'https://discord.com/api/v10';
const OAUTH_SCOPES = ['identify', 'guilds', 'guilds.members.read'];

const SESSION_COOKIE = 'ef2_session';
const STATE_COOKIE = 'ef2_oauth_state';
const SESSION_TTL_MS = 1000 * 60 * 60 * 24; // 24 hours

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
  return { sessionId, ...session };
}

app.use(express.json());

// Returns public configuration status (never exposes secrets)
app.get('/api/config', (_req, res) => {
  const cfg = getConfig();
  res.json({
    configured: cfg.configured,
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

    if (!userRes.ok) {
      return res.redirect('/?auth_error=user_fetch_failed');
    }

    const user = await userRes.json();
    const sessionId = crypto.randomBytes(32).toString('base64url');
    const expiresAt = Date.now() + Math.min(SESSION_TTL_MS, (tokenData.expires_in || 3600) * 1000);

    sessions.set(sessionId, {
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

  try {
    // Fetch user's guilds and specific guild member record in parallel
    const [guildsRes, memberRes] = await Promise.all([
      fetch(`${DISCORD_API_BASE}/users/@me/guilds`, {
        headers: { Authorization: `Bearer ${session.accessToken}` },
      }),
      fetch(`${DISCORD_API_BASE}/users/@me/guilds/${encodeURIComponent(targetGuildId)}/member`, {
        headers: { Authorization: `Bearer ${session.accessToken}` },
      }),
    ]);

    if (guildsRes.status === 401 || memberRes.status === 401) {
      sessions.delete(session.sessionId);
      clearCookie(res, SESSION_COOKIE);
      return res.status(401).json({ authenticated: false });
    }

    let guildInfo = null;
    if (guildsRes.ok) {
      const guilds = await guildsRes.json();
      const match = guilds.find((g) => g.id === targetGuildId);
      if (match) {
        guildInfo = {
          id: match.id,
          name: match.name,
          icon: match.icon,
        };
      }
    }

    if (memberRes.status === 404) {
      return res.json({
        authenticated: true,
        user: session.user,
        guildCheck: {
          guildId: targetGuildId,
          roleId: targetRoleId,
          guild: guildInfo,
          inGuild: false,
          hasRole: false,
          roles: [],
          nick: null,
          joinedAt: null,
        },
      });
    }

    if (!memberRes.ok) {
      const detail = await memberRes.text();
      return res.status(502).json({
        authenticated: true,
        user: session.user,
        guildCheck: null,
        error: `Discord API error (${memberRes.status}): ${detail}`,
      });
    }

    const member = await memberRes.json();
    const roles = Array.isArray(member.roles) ? member.roles : [];
    const hasRole = roles.includes(targetRoleId);

    return res.json({
      authenticated: true,
      user: session.user,
      guildCheck: {
        guildId: targetGuildId,
        roleId: targetRoleId,
        guild: guildInfo,
        inGuild: true,
        hasRole,
        roles,
        nick: member.nick || null,
        joinedAt: member.joined_at || null,
      },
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
