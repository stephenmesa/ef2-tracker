import { ShieldCheck } from 'lucide-react';
import type { AppConfig } from '../types';

interface LoginCardProps {
  config: AppConfig | null;
}

export function LoginCard({ config }: LoginCardProps) {
  const canLogin = Boolean(
    config &&
      !config.missing.includes('DISCORD_CLIENT_ID') &&
      !config.missing.includes('DISCORD_CLIENT_SECRET')
  );

  return (
    <div className="card" style={{ textAlign: 'center', padding: '40px 24px' }}>
      <div
        style={{
          width: 56,
          height: 56,
          borderRadius: 16,
          background: 'rgba(88, 101, 242, 0.16)',
          color: '#8ea1ff',
          display: 'grid',
          placeItems: 'center',
          margin: '0 auto 16px',
        }}
      >
        <ShieldCheck size={28} />
      </div>

      <h2 style={{ margin: '0 0 8px', fontSize: '1.35rem' }}>
        Sign in with Discord
      </h2>
      <p
        style={{
          margin: '0 auto 24px',
          maxWidth: 440,
          color: 'var(--text-muted)',
          fontSize: '0.94rem',
          lineHeight: 1.5,
        }}
      >
        Connect your Discord account to verify your membership and role in the target
        Endless Frontier 2 server.
      </p>

      {canLogin ? (
        <a href="/api/auth/login" className="btn btn-discord">
          Continue with Discord
        </a>
      ) : (
        <button className="btn btn-discord" disabled>
          Configure .env to Sign In
        </button>
      )}
    </div>
  );
}
