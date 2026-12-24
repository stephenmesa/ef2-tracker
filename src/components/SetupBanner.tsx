import { AlertTriangle } from 'lucide-react';
import type { AppConfig } from '../types';

interface SetupBannerProps {
  config: AppConfig;
}

export function SetupBanner({ config }: SetupBannerProps) {
  if (config.configured) return null;

  return (
    <div className="banner banner-amber">
      <AlertTriangle size={20} style={{ color: 'var(--amber)', flexShrink: 0, marginTop: 2 }} />
      <div>
        <strong>Discord OAuth configuration incomplete.</strong> Copy <code>.env.example</code> to{' '}
        <code>.env</code> and set the missing variables:{' '}
        {config.missing.map((key, idx) => (
          <span key={key}>
            <code>{key}</code>
            {idx < config.missing.length - 1 ? ', ' : '.'}
          </span>
        ))}
        <div style={{ marginTop: 6, color: 'var(--text-muted)' }}>
          In the Discord Developer Portal → OAuth2 → Redirects, add{' '}
          <code>{config.redirectUri}</code>.
        </div>
      </div>
    </div>
  );
}
