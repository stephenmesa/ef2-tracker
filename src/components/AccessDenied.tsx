import { ShieldAlert, RefreshCw, LogOut } from 'lucide-react';
import type { GuildCheck } from '../types';

interface AccessDeniedProps {
  guildCheck: GuildCheck | null;
  apiError?: string;
  loading: boolean;
  onRefresh: () => void;
  onLogout: () => void;
}

export function AccessDenied({
  guildCheck,
  apiError,
  loading,
  onRefresh,
  onLogout,
}: AccessDeniedProps) {
  const serverName = guildCheck?.guild?.name || 'the required Discord server';

  let title = 'Access Restricted';
  let message =
    'You need the required role on the Discord server to access this website.';

  if (apiError) {
    title = 'Unable to Verify Role';
    message = apiError;
  } else if (guildCheck && !guildCheck.inGuild) {
    title = 'Server Membership Required';
    message = `Your Discord account is not a member of ${serverName}. Join the server and obtain the required role to access this website.`;
  } else if (guildCheck && !guildCheck.hasRole) {
    title = 'Missing Required Role';
    message = `You are signed in, but you do not have the required role in ${serverName} to access this website.`;
  }

  return (
    <div className="gate-container">
      <div className="card gate-card">
        <div className="gate-icon gate-icon-denied">
          <ShieldAlert size={28} />
        </div>
        <h2>{title}</h2>
        <p>{message}</p>
        <div className="gate-actions">
          <button
            type="button"
            className="btn btn-secondary"
            onClick={onRefresh}
            disabled={loading}
          >
            <RefreshCw size={15} />
            {loading ? 'Checking...' : 'Check Again'}
          </button>
          <button type="button" className="btn btn-secondary" onClick={onLogout}>
            <LogOut size={15} />
            Sign Out
          </button>
        </div>
      </div>
    </div>
  );
}
