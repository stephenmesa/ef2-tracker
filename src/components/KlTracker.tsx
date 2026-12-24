import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  ChevronDown,
  ChevronRight,
  Plus,
  Shield,
  Trash2,
  TrendingUp,
  X,
} from 'lucide-react';
import type { KlEntry } from '../types';

interface KlTrackerProps {
  dbConfigured: boolean;
}

function formatDateTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

function formatShortDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
  });
}

function KlProgressionChart({ entries }: { entries: KlEntry[] }) {
  const [activeIndex, setActiveIndex] = useState<number | null>(null);

  // Sort chronologically (oldest -> newest) for the chart
  const chronological = useMemo(
    () =>
      [...entries].sort(
        (a, b) =>
          new Date(a.recordedAt).getTime() - new Date(b.recordedAt).getTime() ||
          a.id - b.id
      ),
    [entries]
  );

  if (chronological.length < 2) {
    return (
      <div className="kl-chart-empty">
        Log at least 2 Knight Level entries to see your progression chart over time.
      </div>
    );
  }

  const width = 720;
  const height = 220;
  const padLeft = 48;
  const padRight = 20;
  const padTop = 20;
  const padBottom = 32;
  const innerW = width - padLeft - padRight;
  const innerH = height - padTop - padBottom;

  const levels = chronological.map((e) => e.knightLevel);
  const minKl = Math.min(...levels);
  const maxKl = Math.max(...levels);
  const klSpan = Math.max(1, maxKl - minKl);

  const times = chronological.map((e) => new Date(e.recordedAt).getTime());
  const minT = Math.min(...times);
  const maxT = Math.max(...times);
  const timeSpan = maxT - minT;

  const points = chronological.map((entry, idx) => {
    const t = times[idx];
    const xRatio =
      timeSpan > 0
        ? (t - minT) / timeSpan
        : idx / Math.max(1, chronological.length - 1);
    const yRatio = (entry.knightLevel - minKl) / klSpan;
    return {
      x: padLeft + xRatio * innerW,
      y: padTop + innerH - yRatio * innerH,
      entry,
      prevEntry: idx > 0 ? chronological[idx - 1] : null,
    };
  });

  const linePath = points
    .map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
    .join(' ');

  const areaPath = `${linePath} L ${points[points.length - 1].x.toFixed(1)} ${(
    padTop + innerH
  ).toFixed(1)} L ${points[0].x.toFixed(1)} ${(padTop + innerH).toFixed(1)} Z`;

  const midKl = Math.round(minKl + klSpan / 2);
  const activePoint =
    activeIndex !== null && points[activeIndex] ? points[activeIndex] : null;
  const activeDelta =
    activePoint && activePoint.prevEntry
      ? activePoint.entry.knightLevel - activePoint.prevEntry.knightLevel
      : null;

  const handleSvgMouseMove = (e: React.MouseEvent<SVGSVGElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    if (!rect.width) return;
    const svgX = ((e.clientX - rect.left) / rect.width) * width;
    let nearestIdx = 0;
    let nearestDist = Infinity;
    for (let i = 0; i < points.length; i++) {
      const dist = Math.abs(points[i].x - svgX);
      if (dist < nearestDist) {
        nearestDist = dist;
        nearestIdx = i;
      }
    }
    setActiveIndex(nearestIdx);
  };

  return (
    <div
      className="kl-chart-wrap"
      onMouseLeave={() => setActiveIndex(null)}
    >
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="kl-chart-svg"
        role="img"
        aria-label="Knight Level progression over time"
        onMouseMove={handleSvgMouseMove}
      >
        <defs>
          <linearGradient id="klAreaGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#ffd447" stopOpacity="0.32" />
            <stop offset="100%" stopColor="#ffd447" stopOpacity="0.02" />
          </linearGradient>
        </defs>

        {/* Horizontal gridlines */}
        {[
          { y: padTop, label: maxKl },
          { y: padTop + innerH / 2, label: midKl },
          { y: padTop + innerH, label: minKl },
        ].map((tick, idx) => (
          <g key={idx}>
            <line
              x1={padLeft}
              y1={tick.y}
              x2={width - padRight}
              y2={tick.y}
              stroke="rgba(255, 236, 200, 0.1)"
              strokeDasharray="4 4"
            />
            <text
              x={padLeft - 8}
              y={tick.y + 4}
              textAnchor="end"
              fill="#c9bca7"
              fontSize="11"
              fontWeight="600"
            >
              {tick.label}
            </text>
          </g>
        ))}

        {/* Area & Line */}
        <path d={areaPath} fill="url(#klAreaGrad)" />
        <path
          d={linePath}
          fill="none"
          stroke="#ffd447"
          strokeWidth="3"
          strokeLinejoin="round"
          strokeLinecap="round"
        />

        {/* Active vertical crosshair */}
        {activePoint && (
          <line
            x1={activePoint.x}
            y1={padTop}
            x2={activePoint.x}
            y2={padTop + innerH}
            stroke="rgba(255, 212, 71, 0.45)"
            strokeWidth="1.5"
            strokeDasharray="3 3"
          />
        )}

        {/* Data points */}
        {points.map((p, idx) => {
          const isActive = idx === activeIndex;
          return (
            <g key={p.entry.id}>
              {isActive && (
                <circle
                  cx={p.x}
                  cy={p.y}
                  r="11"
                  fill="rgba(255, 212, 71, 0.22)"
                />
              )}
              <circle
                cx={p.x}
                cy={p.y}
                r={isActive ? 6.5 : 4.5}
                fill={isActive ? '#ffd447' : '#1c1612'}
                stroke="#ffd447"
                strokeWidth="2.5"
                style={{ transition: 'r 0.1s ease, fill 0.1s ease' }}
              />
              <circle
                cx={p.x}
                cy={p.y}
                r="16"
                fill="transparent"
                tabIndex={0}
                style={{ cursor: 'pointer', outline: 'none' }}
                aria-label={`KL ${p.entry.knightLevel} on ${formatDateTime(p.entry.recordedAt)}`}
                onFocus={() => setActiveIndex(idx)}
                onBlur={() => setActiveIndex(null)}
                onClick={() => setActiveIndex(idx)}
              />
            </g>
          );
        })}

        {/* Start & End date labels */}
        <text
          x={padLeft}
          y={height - 8}
          textAnchor="start"
          fill="#c9bca7"
          fontSize="11"
          fontWeight="600"
        >
          {formatShortDate(chronological[0].recordedAt)}
        </text>
        <text
          x={width - padRight}
          y={height - 8}
          textAnchor="end"
          fill="#c9bca7"
          fontSize="11"
          fontWeight="600"
        >
          {formatShortDate(chronological[chronological.length - 1].recordedAt)}
        </text>
      </svg>

      {activePoint && (
        <div
          className={`kl-tooltip ${
            activePoint.x > width * 0.72
              ? 'kl-tooltip-right'
              : activePoint.x < width * 0.28
              ? 'kl-tooltip-left'
              : ''
          }`}
          style={{
            left: `${(activePoint.x / width) * 100}%`,
            top: `${Math.max(8, ((activePoint.y - 14) / height) * 100)}%`,
          }}
        >
          <div className="kl-tooltip-top">
            <span className="kl-tooltip-kl">KL {activePoint.entry.knightLevel}</span>
            {activeDelta !== null && activeDelta !== 0 && (
              <span
                className={`kl-delta ${
                  activeDelta > 0 ? 'kl-delta-up' : 'kl-delta-down'
                }`}
              >
                {activeDelta > 0 ? `+${activeDelta}` : activeDelta}
              </span>
            )}
          </div>
          <div className="kl-tooltip-date">
            {formatDateTime(activePoint.entry.recordedAt)}
          </div>
          {activePoint.entry.note && (
            <div className="kl-tooltip-note">{activePoint.entry.note}</div>
          )}
        </div>
      )}
    </div>
  );
}

export function KlTracker({ dbConfigured }: KlTrackerProps) {
  const [entries, setEntries] = useState<KlEntry[]>([]);
  const [loading, setLoading] = useState(dbConfigured);
  const [saving, setSaving] = useState(false);
  const [deletingId, setDeletingId] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [klInput, setKlInput] = useState('');
  const [noteInput, setNoteInput] = useState('');
  const [showLogForm, setShowLogForm] = useState(false);
  const [showHistory, setShowHistory] = useState(false);

  const loadEntries = useCallback(async () => {
    if (!dbConfigured) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/kl');
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Failed to load Knight Level history.');
        return;
      }
      setEntries(data.entries || []);
    } catch {
      setError('Could not reach the server to load Knight Level history.');
    } finally {
      setLoading(false);
    }
  }, [dbConfigured]);

  useEffect(() => {
    void loadEntries();
  }, [loadEntries]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!dbConfigured || saving) return;

    const parsed = Number(klInput);
    if (!Number.isInteger(parsed) || parsed < 1) {
      setError('Please enter a valid whole number for Knight Level (1 or higher).');
      return;
    }

    setSaving(true);
    setError(null);
    try {
      const res = await fetch('/api/kl', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          knightLevel: parsed,
          note: noteInput.trim() || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Failed to save Knight Level.');
        return;
      }
      setEntries((prev) => [data.entry, ...prev]);
      setKlInput('');
      setNoteInput('');
      setShowLogForm(false);
    } catch {
      setError('Could not reach the server to save Knight Level.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: number) => {
    if (deletingId !== null) return;
    setDeletingId(id);
    setError(null);
    try {
      const res = await fetch(`/api/kl/${id}`, { method: 'DELETE' });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Failed to delete entry.');
        return;
      }
      setEntries((prev) => prev.filter((item) => item.id !== id));
    } catch {
      setError('Could not reach the server to delete entry.');
    } finally {
      setDeletingId(null);
    }
  };

  const latestKl = entries.length > 0 ? entries[0].knightLevel : null;
  const earliestKl =
    entries.length > 0 ? entries[entries.length - 1].knightLevel : null;
  const totalGain =
    latestKl !== null && earliestKl !== null && entries.length > 1
      ? latestKl - earliestKl
      : null;

  return (
    <section className="main-content">
      {!dbConfigured && (
        <div className="banner banner-amber">
          <AlertTriangle
            size={20}
            style={{ color: 'var(--text-gold)', flexShrink: 0, marginTop: 2 }}
          />
          <div>
            <strong>Database not configured yet.</strong> Add your Supabase Postgres{' '}
            <code>DATABASE_URL</code> to <code>.env</code> and restart the server to
            save and track Knight Level history.
          </div>
        </div>
      )}

      {error && (
        <div className="banner banner-red">
          <AlertTriangle
            size={18}
            style={{ color: '#fca5a5', flexShrink: 0, marginTop: 2 }}
          />
          <div>{error}</div>
        </div>
      )}

      {/* Summary Stats Row */}
      <div className="stats-grid">
        <div className="card stat-card">
          <div className="stat-label">Current Knight Level</div>
          <div className="stat-value stat-value-gold">
            {latestKl !== null ? `KL ${latestKl}` : '—'}
          </div>
        </div>
        <div className="card stat-card">
          <div className="stat-label">Total Tracked Gain</div>
          <div className="stat-value stat-value-green">
            {totalGain !== null
              ? `${totalGain >= 0 ? '+' : ''}${totalGain} KL`
              : '—'}
          </div>
        </div>
        <div className="card stat-card">
          <div className="stat-label">Snapshots Logged</div>
          <div className="stat-value">{entries.length}</div>
        </div>
      </div>

      {/* Log New KL Form (toggled by + Log KL button) */}
      {showLogForm && (
        <div className="card">
          <div className="section-header">
            <div className="section-title">
              <Shield size={18} style={{ color: 'var(--text-gold)' }} />
              <h2>Log Knight Level</h2>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              {latestKl !== null && (
                <span className="section-hint">Last recorded: KL {latestKl}</span>
              )}
              <button
                type="button"
                className="btn btn-secondary btn-icon"
                onClick={() => setShowLogForm(false)}
                aria-label="Close Log Knight Level form"
                title="Close"
              >
                <X size={14} />
              </button>
            </div>
          </div>

          <form className="kl-form" onSubmit={handleSubmit}>
            <div className="field">
              <label htmlFor="kl-input">Knight Level (KL)</label>
              <input
                id="kl-input"
                type="number"
                min={1}
                step={1}
                required
                autoFocus
                disabled={!dbConfigured || saving}
                placeholder={latestKl ? String(latestKl + 1) : 'e.g. 120'}
                value={klInput}
                onChange={(e) => setKlInput(e.target.value)}
              />
            </div>

            <div className="field">
              <label htmlFor="kl-note">Note (optional)</label>
              <input
                id="kl-note"
                type="text"
                maxLength={200}
                disabled={!dbConfigured || saving}
                placeholder="e.g. After spirit rest / event push"
                value={noteInput}
                onChange={(e) => setNoteInput(e.target.value)}
              />
            </div>

            <button
              type="submit"
              className="btn btn-green"
              disabled={!dbConfigured || saving}
            >
              <Plus size={16} />
              {saving ? 'Saving...' : 'Save KL'}
            </button>
          </form>
        </div>
      )}

      {/* Progression Chart */}
      <div className="card">
        <div className="section-header">
          <div className="section-title">
            <TrendingUp size={18} style={{ color: 'var(--text-gold)' }} />
            <h2>KL Progression</h2>
          </div>
          {!showLogForm && (
            <button
              type="button"
              className="btn btn-green btn-sm"
              onClick={() => setShowLogForm(true)}
              disabled={!dbConfigured}
            >
              <Plus size={14} />
              Log KL
            </button>
          )}
        </div>
        <KlProgressionChart entries={entries} />
      </div>

      {/* Collapsible History List (collapsed by default) */}
      <div className="card">
        <button
          type="button"
          className={`collapse-toggle ${showHistory ? 'is-open' : ''}`}
          onClick={() => setShowHistory((prev) => !prev)}
          aria-expanded={showHistory}
        >
          <span className="section-title">
            {showHistory ? (
              <ChevronDown size={18} style={{ color: 'var(--text-gold)' }} />
            ) : (
              <ChevronRight size={18} style={{ color: 'var(--text-gold)' }} />
            )}
            <h2>History</h2>
          </span>
          <span className="section-hint">
            {entries.length} {entries.length === 1 ? 'entry' : 'entries'}
          </span>
        </button>

        {showHistory && (
          <div className="collapse-body">
            {loading ? (
              <div className="kl-empty">Loading Knight Level history...</div>
            ) : entries.length === 0 ? (
              <div className="kl-empty">
                No Knight Level entries yet. Click &ldquo;Log KL&rdquo; above to start tracking!
              </div>
            ) : (
              <div className="kl-history-list">
                {entries.map((entry, idx) => {
                  const prev = entries[idx + 1];
                  const delta = prev ? entry.knightLevel - prev.knightLevel : null;
                  return (
                    <div key={entry.id} className="kl-row">
                      <div className="kl-row-main">
                        <span className="kl-badge">KL {entry.knightLevel}</span>
                        {delta !== null && delta !== 0 && (
                          <span
                            className={`kl-delta ${
                              delta > 0 ? 'kl-delta-up' : 'kl-delta-down'
                            }`}
                          >
                            {delta > 0 ? `+${delta}` : delta}
                          </span>
                        )}
                        {entry.note && <span className="kl-note">{entry.note}</span>}
                      </div>

                      <div className="kl-row-meta">
                        <span className="kl-date">{formatDateTime(entry.recordedAt)}</span>
                        <button
                          type="button"
                          className="btn btn-danger btn-icon"
                          onClick={() => void handleDelete(entry.id)}
                          disabled={deletingId === entry.id}
                          title="Delete entry"
                          aria-label={`Delete KL ${entry.knightLevel} entry`}
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
