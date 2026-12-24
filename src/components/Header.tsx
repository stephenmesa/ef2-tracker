import { LogOut } from 'lucide-react';
import type { DiscordUser } from '../types';
import { getDiscordAvatarUrl, getDiscordDisplayName } from '../utils/discord';

interface HeaderProps {
  user?: DiscordUser;
  serverNick?: string | null;
  hasAccess: boolean;
  onLogout: () => void;
}

export function Header({ user, serverNick, hasAccess, onLogout }: HeaderProps) {
  return (
    <header className="top-nav">
      <div className="top-nav-inner">
        <div className="brand">
          <div className="brand-badge">EF2</div>
          <div>
            <h1>EF2 Tracker</h1>
            <p>Endless Frontier 2</p>
          </div>
        </div>

        {hasAccess && (
          <nav className="nav-links" aria-label="Main navigation">
            <span className="nav-link active">Knight Level</span>
          </nav>
        )}

        <div className="header-actions">
          {user ? (
            <div className="header-profile">
              <img
                className="header-avatar"
                src={getDiscordAvatarUrl(user)}
                alt={getDiscordDisplayName(user, serverNick)}
              />
              <div className="header-user-info">
                <span className="header-user-name">
                  {getDiscordDisplayName(user, serverNick)}
                </span>
                <span className="header-user-handle">@{user.username}</span>
              </div>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={onLogout}
                title="Sign out"
              >
                <LogOut size={15} />
                <span>Sign out</span>
              </button>
            </div>
          ) : (
            <a href="/api/auth/login" className="btn btn-discord btn-sm">
              Sign in with Discord
            </a>
          )}
        </div>
      </div>
    </header>
  );
}
