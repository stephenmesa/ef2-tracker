import { useCallback, useEffect, useState } from 'react';
import { AlertCircle } from 'lucide-react';
import type { AppConfig, MeResponse } from './types';
import { Header } from './components/Header';
import { SetupBanner } from './components/SetupBanner';
import { LoginCard } from './components/LoginCard';
import { AccessDenied } from './components/AccessDenied';
import { KlTracker } from './components/KlTracker';

export default function App() {
  const [config, setConfig] = useState<AppConfig | null>(null);
  const [me, setMe] = useState<MeResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [authError, setAuthError] = useState<string | null>(null);

  const loadMe = useCallback(async (forceRefresh = false) => {
    setLoading(true);
    try {
      const url = forceRefresh ? '/api/me?refresh=1' : '/api/me';
      const res = await fetch(url);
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

  const isAuthenticated = Boolean(me?.authenticated && me.user);
  const hasAccess = Boolean(
    isAuthenticated && me?.guildCheck?.inGuild && me.guildCheck.hasRole
  );

  return (
    <div className="app-layout">
      <Header
        user={isAuthenticated ? me?.user : undefined}
        serverNick={me?.guildCheck?.nick}
        hasAccess={hasAccess}
        onLogout={handleLogout}
      />

      <main className="page-container">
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
          <div className="gate-container">
            <div className="card gate-card" style={{ color: 'var(--text-muted)' }}>
              Checking session...
            </div>
          </div>
        ) : !isAuthenticated ? (
          <div className="gate-container">
            <LoginCard config={config} />
          </div>
        ) : !hasAccess ? (
          <AccessDenied
            guildCheck={me?.guildCheck ?? null}
            apiError={me?.error}
            loading={loading}
            onRefresh={() => void loadMe(true)}
            onLogout={handleLogout}
          />
        ) : (
          <KlTracker dbConfigured={config?.dbConfigured ?? false} />
        )}
      </main>
    </div>
  );
}
