import { useState, type FormEvent } from 'react';
import {
  CheckCircle2,
  XCircle,
  AlertCircle,
  LogOut,
  RefreshCw,
  Server,
} from 'lucide-react';
import type { DiscordUser, GuildCheck } from '../types';

interface RoleStatusCardProps {
  user: DiscordUser;
  guildCheck: GuildCheck | null;
  apiError?: string;
  initialGuildId: string;
  initialRoleId: string;
  loading: boolean;
  onRefresh: (guildId?: string, roleId?: string) => void;
  onLogout: () => void;
}

function getAvatarUrl(user: DiscordUser): string {
  if (user.avatar) {
    const ext = user.avatar.startsWith('a_') ? 'gif' : 'png';
    return `https://cdn.discordapp.com/avatars/${user.id}/${user.avatar}.${ext}?size=128`;
  }
  const index = Number((BigInt(user.id) >> 22n) % 6n);
  return `https://cdn.discordapp.com/embed/avatars/${index}.png`;
}

export function RoleStatusCard({
  user,
  guildCheck,
  apiError,
  initialGuildId,
  initialRoleId,
  loading,
  onRefresh,
  onLogout,
}: RoleStatusCardProps) {
  const [guildIdInput, setGuildIdInput] = useState(initialGuildId);
  const [roleIdInput, setRoleIdInput] = useState(initialRoleId);

  const handleCheckSubmit = (e: FormEvent) => {
    e.preventDefault();
    onRefresh(guildIdInput.trim(), roleIdInput.trim());
  };

  const displayName = user.globalName || user.username;

  return (
    <div className="card">
      <div className="user-row">
        <div className="user-identity">
          <img className="avatar" src={getAvatarUrl(user)} alt={displayName} />
          <div>
            <div className="user-name">{displayName}</div>
            <div className="user-meta">
              @{user.username} · ID <code>{user.id}</code>
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', gap: 8 }}>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => onRefresh(guildIdInput.trim(), roleIdInput.trim())}
            disabled={loading}
          >
            <RefreshCw size={15} />
            {loading ? 'Checking...' : 'Re-check'}
          </button>
          <button type="button" className="btn btn-secondary" onClick={onLogout}>
            <LogOut size={15} />
            Sign out
          </button>
        </div>
      </div>

      <div className="divider" />

      {apiError && (
        <div className="banner banner-red" style={{ marginBottom: 16 }}>
          <AlertCircle size={18} style={{ color: 'var(--red)', flexShrink: 0, marginTop: 2 }} />
          <div>{apiError}</div>
        </div>
      )}

      {guildCheck && (
        <>
          {guildCheck.inGuild && guildCheck.hasRole && (
            <div className="status-box ok">
              <CheckCircle2 size={24} style={{ color: 'var(--green)', flexShrink: 0, marginTop: 2 }} />
              <div>
                <div className="status-title">Role Verified</div>
                <div className="status-desc">
                  You have the required role <code>{guildCheck.roleId}</code> in{' '}
                  <strong>{guildCheck.guild?.name || `Server ${guildCheck.guildId}`}</strong>.
                </div>
              </div>
            </div>
          )}

          {guildCheck.inGuild && !guildCheck.hasRole && (
            <div className="status-box warn">
              <AlertCircle size={24} style={{ color: 'var(--amber)', flexShrink: 0, marginTop: 2 }} />
              <div>
                <div className="status-title">Role Not Found</div>
                <div className="status-desc">
                  You are a member of{' '}
                  <strong>{guildCheck.guild?.name || `Server ${guildCheck.guildId}`}</strong>,
                  but you do not have role <code>{guildCheck.roleId}</code>.
                </div>
              </div>
            </div>
          )}

          {!guildCheck.inGuild && (
            <div className="status-box err">
              <XCircle size={24} style={{ color: 'var(--red)', flexShrink: 0, marginTop: 2 }} />
              <div>
                <div className="status-title">Not a Server Member</div>
                <div className="status-desc">
                  Your Discord account is not in server <code>{guildCheck.guildId}</code>, so you
                  do not have role <code>{guildCheck.roleId}</code>.
                </div>
              </div>
            </div>
          )}

          <div className="meta-grid">
            <div className="meta-item">
              <div className="meta-label">Target Server</div>
              <div className="meta-value">
                {guildCheck.guild?.name ? `${guildCheck.guild.name} (${guildCheck.guildId})` : guildCheck.guildId}
              </div>
            </div>
            <div className="meta-item">
              <div className="meta-label">Target Role ID</div>
              <div className="meta-value">{guildCheck.roleId}</div>
            </div>
            <div className="meta-item">
              <div className="meta-label">Server Nickname</div>
              <div className="meta-value">{guildCheck.nick || '—'}</div>
            </div>
          </div>

          {guildCheck.inGuild && (
            <div style={{ marginTop: 18 }}>
              <div className="meta-label">Your Role IDs in This Server ({guildCheck.roles.length})</div>
              {guildCheck.roles.length === 0 ? (
                <div style={{ fontSize: '0.88rem', color: 'var(--text-muted)', marginTop: 6 }}>
                  No roles assigned (other than @everyone).
                </div>
              ) : (
                <div className="role-pills">
                  {guildCheck.roles.map((r) => (
                    <span
                      key={r}
                      className={`role-pill ${r === guildCheck.roleId ? 'matched' : ''}`}
                    >
                      {r}
                    </span>
                  ))}
                </div>
              )}
            </div>
          )}
        </>
      )}

      <div className="divider" />

      <form onSubmit={handleCheckSubmit}>
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 6,
            fontSize: '0.82rem',
            fontWeight: 600,
            color: 'var(--text-muted)',
            marginBottom: 10,
          }}
        >
          <Server size={14} />
          Check a different Server / Role ID
        </div>
        <div className="form-grid">
          <div className="field">
            <label htmlFor="guild-id-input">Server (Guild) ID</label>
            <input
              id="guild-id-input"
              type="text"
              placeholder="e.g. 123456789012345678"
              value={guildIdInput}
              onChange={(e) => setGuildIdInput(e.target.value)}
            />
          </div>
          <div className="field">
            <label htmlFor="role-id-input">Role ID</label>
            <input
              id="role-id-input"
              type="text"
              placeholder="e.g. 987654321098765432"
              value={roleIdInput}
              onChange={(e) => setRoleIdInput(e.target.value)}
            />
          </div>
          <button
            type="submit"
            className="btn btn-secondary"
            disabled={loading || !guildIdInput.trim() || !roleIdInput.trim()}
          >
            Check Role
          </button>
        </div>
      </form>
    </div>
  );
}
