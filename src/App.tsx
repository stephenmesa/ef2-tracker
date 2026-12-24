import { useCallback, useEffect, useState } from 'react';
import { AlertCircle } from 'lucide-react';
import type { AppConfig, MeResponse } from './types';
import { SetupBanner } from './components/SetupBanner';
import { LoginCard } from './components/LoginCard';
import { RoleStatusCard } from './components/RoleStatusCard';

export default function App() {
  const [config, setConfig] = useState<AppConfig | null>(null);
  const [me, setMe] = useState<MeResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [authError, setAuthError] = useState<string | null>(null);

  const loadMe = useCallback(async (guildId?: string, roleId?: string) => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (guildId) params.set('guildId', guildId);
      if (roleId) params.set('roleId', roleId);
      const qs = params.toString() ? `?${params.toString()}` : '';

      const res = await fetch(`/api/me${qs}`);
      if (res.status === 401) {
        setMe({ authenticated: false });
        return;
      }
      const data: MeResponse = await res.json();
      setMe(data);
    } catch {
      setMe({ authenticated: false });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const err = params.get('auth_error');
    if (err) {
      setAuthError(err);
      window.history.replaceState({}, '', '/');
    }

    async function init() {
      try {
        const cfgRes = await fetch('/api/config');
        const cfgData: AppConfig = await cfgRes.json();
        setConfig(cfgData);
      } catch {
        // Ignore if backend is unreachable; loadMe will also handle state
      }
      await loadMe();
    }

    void init();
  }, [loadMe]);

  const handleLogout = async () => {
    await fetch('/api/auth/logout', { method: 'POST' });
    setMe({ authenticated: false });
  };

  return (
    <main className="app-shell">
      <header className="app-header">
        <div className="brand">
          <div className="brand-badge">EF2</div>
          <div>
            <h1>Endless Frontier 2 Tracker</h1>
            <p>Discord OAuth2 &amp; Server Role Verification</p>
          </div>
        </div>
      </header>

      {config && <SetupBanner config={config} />}

      {authError && (
        <div className="banner banner-red">
          <AlertCircle size={18} style={{ color: 'var(--red)', flexShrink: 0, marginTop: 2 }} />
          <div>
            <strong>Discord sign-in failed:</strong> <code>{authError}</code>
          </div>
        </div>
      )}

      {loading && !me ? (
        <div className="card" style={{ textAlign: 'center', color: 'var(--text-muted)' }}>
          Checking session...
        </div>
      ) : me?.authenticated && me.user ? (
        <RoleStatusCard
          user={me.user}
          guildCheck={me.guildCheck ?? null}
          apiError={me.error}
          initialGuildId={me.guildCheck?.guildId || config?.guildId || ''}
          initialRoleId={me.guildCheck?.roleId || config?.roleId || ''}
          loading={loading}
          onRefresh={loadMe}
          onLogout={handleLogout}
        />
      ) : (
        <LoginCard config={config} />
      )}
    </main>
  );
}
