import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  Award,
  ChevronDown,
  ChevronRight,
  Flame,
  Plus,
  Trash2,
  TrendingUp,
  X,
} from 'lucide-react';
import {
  formatEf2Number,
  formatPercentDelta,
  parseEf2Number,
} from '../utils/ef2Number';

interface MetricPoint {
  id: number;
  value: number;
  note: string | null;
  recordedAt: string;
}

interface Ef2MetricTrackerProps {
  mode: 'sr' | 'medals';
  dbConfigured: boolean;
}

const MODE_CONFIG = {
  sr: {
    endpoint: '/api/sr',
    bodyField: 'mpm',
    responseField: 'mpm',
    noun: 'Soul Rest',
    currentLabel: 'Current SR MPM',
    gainLabel: 'Latest MPM Gain',
    formTitle: 'Log Soul Rest MPM',
    inputLabel: 'SR Medals / Min (MPM)',
    inputPlaceholder: 'e.g. 5.34d',
    buttonLabel: 'Log SR',
    saveLabel: 'Save SR',
    chartTitle: 'SR MPM Progression',
    valueSuffix: ' / min',
    emptyChart: 'Log at least 2 Soul Rest entries to see your progression chart over time.',
    emptyHistory: 'No Soul Rest entries yet. Click "Log SR" above to start tracking!',
    Icon: Flame,
  },
  medals: {
    endpoint: '/api/medals',
    bodyField: 'totalMedals',
    responseField: 'totalMedals',
    noun: 'Total Medals',
    currentLabel: 'Current Total Medals',
    gainLabel: 'Latest Medal Gain',
    formTitle: 'Log Total Medals',
    inputLabel: 'Total Medals',
    inputPlaceholder: 'e.g. 971d',
    buttonLabel: 'Log Medals',
    saveLabel: 'Save Medals',
    chartTitle: 'Total Medals Progression',
    valueSuffix: '',
    emptyChart: 'Log at least 2 Total Medals entries to see your progression chart over time.',
    emptyHistory: 'No Total Medals entries yet. Click "Log Medals" above to start tracking!',
    Icon: Award,
  },
} as const;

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

function MetricProgressionChart({
  entries,
  chartTitle,
  valueSuffix,
  emptyChart,
}: {
  entries: MetricPoint[];
  chartTitle: string;
  valueSuffix: string;
  emptyChart: string;
}) {
  const [activeIndex, setActiveIndex] = useState<number | null>(null);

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
    return <div className="kl-chart-empty">{emptyChart}</div>;
  }

  const width = 720;
  const height = 220;
  const padLeft = 58;
  const padRight = 20;
  const padTop = 20;
  const padBottom = 32;
  const innerW = width - padLeft - padRight;
  const innerH = height - padTop - padBottom;

  const rawValues = chronological.map((e) => e.value);
  const minRaw = Math.min(...rawValues);
  const maxRaw = Math.max(...rawValues);
  const useLogScale = maxRaw / Math.max(minRaw, 1e-9) >= 100;

  const transformVal = (v: number) => (useLogScale ? Math.log10(v) : v);
  const minTVal = transformVal(minRaw);
  const maxTVal = transformVal(maxRaw);
  const valSpan = Math.max(1e-9, maxTVal - minTVal);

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
    const yRatio = (transformVal(entry.value) - minTVal) / valSpan;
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

  const midRaw = useLogScale
    ? Math.pow(10, (minTVal + maxTVal) / 2)
    : (minRaw + maxRaw) / 2;

  const activePoint =
    activeIndex !== null && points[activeIndex] ? points[activeIndex] : null;
  const activePct =
    activePoint && activePoint.prevEntry
      ? formatPercentDelta(activePoint.entry.value, activePoint.prevEntry.value)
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
    <div className="kl-chart-wrap" onMouseLeave={() => setActiveIndex(null)}>
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="kl-chart-svg"
        role="img"
        aria-label={chartTitle}
        onMouseMove={handleSvgMouseMove}
      >
        <defs>
          <linearGradient id="ef2AreaGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#ffd447" stopOpacity="0.32" />
            <stop offset="100%" stopColor="#ffd447" stopOpacity="0.02" />
          </linearGradient>
        </defs>

        {[
          { y: padTop, label: formatEf2Number(maxRaw) },
          { y: padTop + innerH / 2, label: formatEf2Number(midRaw) },
          { y: padTop + innerH, label: formatEf2Number(minRaw) },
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

        <path d={areaPath} fill="url(#ef2AreaGrad)" />
        <path
          d={linePath}
          fill="none"
          stroke="#ffd447"
          strokeWidth="3"
          strokeLinejoin="round"
          strokeLinecap="round"
        />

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
                aria-label={`${formatEf2Number(p.entry.value)} on ${formatDateTime(
                  p.entry.recordedAt
                )}`}
                onFocus={() => setActiveIndex(idx)}
                onBlur={() => setActiveIndex(null)}
                onClick={() => setActiveIndex(idx)}
              />
            </g>
          );
        })}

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
            <span className="kl-tooltip-kl">
              {formatEf2Number(activePoint.entry.value)}
              {valueSuffix}
            </span>
            {activePct && (
              <span
                className={`kl-delta ${
                  activePct.startsWith('+') ? 'kl-delta-up' : 'kl-delta-down'
                }`}
              >
                {activePct}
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

export function Ef2MetricTracker({ mode, dbConfigured }: Ef2MetricTrackerProps) {
  const cfg = MODE_CONFIG[mode];
  const { Icon } = cfg;

  const [entries, setEntries] = useState<MetricPoint[]>([]);
  const [loading, setLoading] = useState(dbConfigured);
  const [saving, setSaving] = useState(false);
  const [deletingId, setDeletingId] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [valueInput, setValueInput] = useState('');
  const [noteInput, setNoteInput] = useState('');
  const [showLogForm, setShowLogForm] = useState(false);
  const [showHistory, setShowHistory] = useState(false);

  const mapRawEntry = useCallback(
    (raw: Record<string, unknown>): MetricPoint => ({
      id: Number(raw.id),
      value: Number(raw[cfg.responseField]),
      note: typeof raw.note === 'string' ? raw.note : null,
      recordedAt: String(raw.recordedAt),
    }),
    [cfg.responseField]
  );

  const loadEntries = useCallback(async () => {
    if (!dbConfigured) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(cfg.endpoint);
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || `Failed to load ${cfg.noun} history.`);
        return;
      }
      setEntries((data.entries || []).map(mapRawEntry));
    } catch {
      setError(`Could not reach the server to load ${cfg.noun} history.`);
    } finally {
      setLoading(false);
    }
  }, [cfg.endpoint, cfg.noun, dbConfigured, mapRawEntry]);

  useEffect(() => {
    void loadEntries();
  }, [loadEntries]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!dbConfigured || saving) return;

    const parsed = parseEf2Number(valueInput);
    if (parsed === null) {
      setError(
        `Enter a valid ${cfg.noun} value (e.g. ${cfg.inputPlaceholder.replace('e.g. ', '')}, 411ae, or 1500000).`
      );
      return;
    }

    setSaving(true);
    setError(null);
    try {
      const res = await fetch(cfg.endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          [cfg.bodyField]: parsed,
          note: noteInput.trim() || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || `Failed to save ${cfg.noun} entry.`);
        return;
      }
      setEntries((prev) => [mapRawEntry(data.entry), ...prev]);
      setValueInput('');
      setNoteInput('');
      setShowLogForm(false);
    } catch {
      setError(`Could not reach the server to save ${cfg.noun} entry.`);
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: number) => {
    if (deletingId !== null) return;
    setDeletingId(id);
    setError(null);
    try {
      const res = await fetch(`${cfg.endpoint}/${id}`, { method: 'DELETE' });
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

  const latest = entries.length > 0 ? entries[0] : null;
  const previous = entries.length > 1 ? entries[1] : null;
  const latestGain =
    latest && previous ? formatPercentDelta(latest.value, previous.value) : null;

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
            save and track {cfg.noun} history.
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
          <div className="stat-label">{cfg.currentLabel}</div>
          <div className="stat-value stat-value-gold">
            {latest ? formatEf2Number(latest.value) : '—'}
          </div>
        </div>
        <div className="card stat-card">
          <div className="stat-label">{cfg.gainLabel}</div>
          <div className="stat-value stat-value-green">
            {latestGain ?? '—'}
          </div>
        </div>
        <div className="card stat-card">
          <div className="stat-label">Snapshots Logged</div>
          <div className="stat-value">{entries.length}</div>
        </div>
      </div>

      {/* Log Form (toggled by button) */}
      {showLogForm && (
        <div className="card">
          <div className="section-header">
            <div className="section-title">
              <Icon size={18} style={{ color: 'var(--text-gold)' }} />
              <h2>{cfg.formTitle}</h2>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              {latest && (
                <span className="section-hint">
                  Last recorded: {formatEf2Number(latest.value)}
                </span>
              )}
              <button
                type="button"
                className="btn btn-secondary btn-icon"
                onClick={() => setShowLogForm(false)}
                aria-label={`Close ${cfg.formTitle} form`}
                title="Close"
              >
                <X size={14} />
              </button>
            </div>
          </div>

          <form className="kl-form" onSubmit={handleSubmit}>
            <div className="field">
              <label htmlFor={`${mode}-value-input`}>{cfg.inputLabel}</label>
              <input
                id={`${mode}-value-input`}
                type="text"
                required
                autoFocus
                disabled={!dbConfigured || saving}
                placeholder={
                  latest ? formatEf2Number(latest.value) : cfg.inputPlaceholder
                }
                value={valueInput}
                onChange={(e) => setValueInput(e.target.value)}
              />
            </div>

            <div className="field">
              <label htmlFor={`${mode}-note-input`}>Note (optional)</label>
              <input
                id={`${mode}-note-input`}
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
              {saving ? 'Saving...' : cfg.saveLabel}
            </button>
          </form>
        </div>
      )}

      {/* Progression Chart */}
      <div className="card">
        <div className="section-header">
          <div className="section-title">
            <TrendingUp size={18} style={{ color: 'var(--text-gold)' }} />
            <h2>{cfg.chartTitle}</h2>
          </div>
          {!showLogForm && (
            <button
              type="button"
              className="btn btn-green btn-sm"
              onClick={() => setShowLogForm(true)}
              disabled={!dbConfigured}
            >
              <Plus size={14} />
              {cfg.buttonLabel}
            </button>
          )}
        </div>
        <MetricProgressionChart
          entries={entries}
          chartTitle={cfg.chartTitle}
          valueSuffix={cfg.valueSuffix}
          emptyChart={cfg.emptyChart}
        />
      </div>

      {/* Collapsible History List */}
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
              <div className="kl-empty">Loading {cfg.noun} history...</div>
            ) : entries.length === 0 ? (
              <div className="kl-empty">{cfg.emptyHistory}</div>
            ) : (
              <div className="kl-history-list">
                {entries.map((entry, idx) => {
                  const prev = entries[idx + 1];
                  const pct = prev
                    ? formatPercentDelta(entry.value, prev.value)
                    : null;
                  return (
                    <div key={entry.id} className="kl-row">
                      <div className="kl-row-main">
                        <span className="kl-badge">
                          {formatEf2Number(entry.value)}
                          {cfg.valueSuffix}
                        </span>
                        {pct && (
                          <span
                            className={`kl-delta ${
                              pct.startsWith('+') ? 'kl-delta-up' : 'kl-delta-down'
                            }`}
                          >
                            {pct}
                          </span>
                        )}
                        {entry.note && <span className="kl-note">{entry.note}</span>}
                      </div>

                      <div className="kl-row-meta">
                        <span className="kl-date">
                          {formatDateTime(entry.recordedAt)}
                        </span>
                        <button
                          type="button"
                          className="btn btn-danger btn-icon"
                          onClick={() => void handleDelete(entry.id)}
                          disabled={deletingId === entry.id}
                          title="Delete entry"
                          aria-label={`Delete ${formatEf2Number(entry.value)} entry`}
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
