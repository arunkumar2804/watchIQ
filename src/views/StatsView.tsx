import { useEffect, useState } from 'react';
import { BarChart3, Clock, Film, Heart, Star } from 'lucide-react';
import { api } from '../api';
import type { ViewingStats } from '../types';

interface StatsViewProps {
  refreshToken: number;
  onExplore: () => void;
}

export function StatsView({ refreshToken, onExplore }: StatsViewProps) {
  const [stats, setStats] = useState<ViewingStats | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    api
      .getStats()
      .then((res) => {
        if (!cancelled) {
          setStats(res);
          setLoading(false);
        }
      })
      .catch(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [refreshToken]);

  if (loading && !stats) {
    return (
      <div className="page-container page-top-pad">
        <div className="stats-grid">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="skeleton" style={{ height: 112 }} />
          ))}
        </div>
      </div>
    );
  }

  if (!stats) {
    return (
      <div className="page-container page-top-pad">
        <div className="empty-state">
          <BarChart3 size={34} color="var(--text-muted)" />
          <p>Unable to load viewing statistics.</p>
        </div>
      </div>
    );
  }

  const maxRatingCount = Math.max(1, ...stats.ratingDistribution.map((d) => d.count));
  const maxMonthCount = Math.max(1, ...stats.monthlyActivity.map((d) => d.count));
  const hasActivity =
    stats.totalWatched > 0 || stats.totalWatchlist > 0 || stats.totalLiked > 0 || stats.totalRated > 0;

  return (
    <div className="page-container page-top-pad">
      <div className="section-header">
        <div>
          <h1 style={{ fontSize: 'clamp(1.7rem, 3.2vw, 2.4rem)' }}>Viewing Statistics</h1>
          <p className="section-subtitle">
            Your personal cinema DNA — genres, ratings, watch hours &amp; activity
          </p>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="stats-grid">
        <div className="stat-kpi">
          <span className="stat-kpi-label" style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
            <Film size={13} color="var(--accent-gold)" /> Movies Watched
          </span>
          <span className="stat-kpi-value">{stats.totalWatched}</span>
        </div>
        <div className="stat-kpi">
          <span className="stat-kpi-label" style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
            <Clock size={13} color="var(--accent-iq)" /> Hours Watched
          </span>
          <span className="stat-kpi-value">{stats.totalHoursWatched}h</span>
        </div>
        <div className="stat-kpi">
          <span className="stat-kpi-label" style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
            <Star size={13} color="var(--accent-gold-bright)" /> Avg Rating
          </span>
          <span className="stat-kpi-value">
            {stats.averagePersonalRating !== null ? stats.averagePersonalRating : '—'}
          </span>
        </div>
        <div className="stat-kpi">
          <span className="stat-kpi-label" style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
            <Heart size={13} color="var(--accent-rose)" /> Liked Films
          </span>
          <span className="stat-kpi-value">{stats.totalLiked}</span>
        </div>
        <div className="stat-kpi">
          <span className="stat-kpi-label">Watchlist Queue</span>
          <span className="stat-kpi-value">{stats.totalWatchlist}</span>
        </div>
        <div className="stat-kpi">
          <span className="stat-kpi-label">Collections</span>
          <span className="stat-kpi-value">{stats.collectionsCount}</span>
        </div>
      </div>

      {!hasActivity ? (
        <div className="empty-state">
          <BarChart3 size={38} color="var(--accent-gold)" />
          <h2 style={{ fontSize: '1.3rem' }}>Start building your cinema profile</h2>
          <p style={{ color: 'var(--text-secondary)', maxWidth: 440 }}>
            Add movies to your watchlist, mark films watched, and leave ratings — your genre DNA,
            rating histogram, and monthly charts will update live.
          </p>
          <button type="button" className="btn btn-primary" onClick={onExplore}>
            Explore Movies
          </button>
        </div>
      ) : (
        <div className="charts-grid">
          {/* Favourite Genres */}
          <div className="chart-card">
            <h2 style={{ fontSize: '1.1rem' }}>Favourite Genres</h2>
            {stats.favoriteGenres.length > 0 ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.7rem' }}>
                {stats.favoriteGenres.map((g) => (
                  <div key={g.genre} className="bar-row">
                    <span style={{ color: 'var(--text-secondary)', fontWeight: 500 }}>{g.genre}</span>
                    <div className="bar-track">
                      <div className="bar-fill" style={{ width: `${Math.max(6, g.percentage)}%` }} />
                    </div>
                    <span style={{ fontFamily: 'var(--font-mono)', fontSize: '0.78rem', textAlign: 'right', color: 'var(--accent-gold-bright)' }}>
                      {g.percentage}%
                    </span>
                  </div>
                ))}
              </div>
            ) : (
              <p style={{ color: 'var(--text-muted)', fontSize: '0.86rem' }}>No genre data yet.</p>
            )}
          </div>

          {/* Monthly Activity SVG Bar Chart */}
          <div className="chart-card">
            <h2 style={{ fontSize: '1.1rem' }}>6-Month Activity</h2>
            <svg
              viewBox="0 0 360 150"
              style={{ width: '100%', height: 'auto' }}
              role="img"
              aria-label="Monthly movie watching activity over the last 6 months"
            >
              {stats.monthlyActivity.map((item, idx) => {
                const barW = 36;
                const gap = 22;
                const x = 18 + idx * (barW + gap);
                const maxH = 98;
                const h = Math.max(4, (item.count / maxMonthCount) * maxH);
                const y = 118 - h;
                return (
                  <g key={item.month}>
                    <rect
                      x={x}
                      y={y}
                      width={barW}
                      height={h}
                      rx={7}
                      fill={item.count > 0 ? '#E8B95B' : 'rgba(255,255,255,0.08)'}
                    />
                    <text
                      x={x + barW / 2}
                      y={y - 6}
                      textAnchor="middle"
                      fontSize="11"
                      fill="#F4F5F8"
                      fontFamily="JetBrains Mono, monospace"
                    >
                      {item.count > 0 ? item.count : ''}
                    </text>
                    <text
                      x={x + barW / 2}
                      y={138}
                      textAnchor="middle"
                      fontSize="11"
                      fill="#9AA1B2"
                    >
                      {item.month}
                    </text>
                  </g>
                );
              })}
            </svg>
          </div>

          {/* Personal Rating Distribution */}
          <div className="chart-card">
            <h2 style={{ fontSize: '1.1rem' }}>Your Rating Distribution (1–10)</h2>
            <svg
              viewBox="0 0 360 150"
              style={{ width: '100%', height: 'auto' }}
              role="img"
              aria-label="Distribution of personal movie ratings from 1 to 10"
            >
              {stats.ratingDistribution.map((item, idx) => {
                const barW = 24;
                const gap = 10;
                const x = 14 + idx * (barW + gap);
                const maxH = 98;
                const h = item.count > 0 ? Math.max(8, (item.count / maxRatingCount) * maxH) : 4;
                const y = 118 - h;
                return (
                  <g key={item.rating}>
                    <rect
                      x={x}
                      y={y}
                      width={barW}
                      height={h}
                      rx={5}
                      fill={item.count > 0 ? '#5DD8FF' : 'rgba(255,255,255,0.08)'}
                    />
                    {item.count > 0 && (
                      <text
                        x={x + barW / 2}
                        y={y - 6}
                        textAnchor="middle"
                        fontSize="10"
                        fill="#5DD8FF"
                        fontFamily="JetBrains Mono, monospace"
                      >
                        {item.count}
                      </text>
                    )}
                    <text
                      x={x + barW / 2}
                      y={138}
                      textAnchor="middle"
                      fontSize="11"
                      fill="#9AA1B2"
                      fontFamily="JetBrains Mono, monospace"
                    >
                      {item.rating}
                    </text>
                  </g>
                );
              })}
            </svg>
          </div>

          {/* Languages & Top Directors */}
          <div className="chart-card">
            <h2 style={{ fontSize: '1.1rem' }}>Languages &amp; Directors</h2>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.9rem' }}>
              <div>
                <div className="field-label">Languages</div>
                <div className="selectable-chips">
                  {stats.languageBreakdown.map((l) => (
                    <span key={l.code} className="badge badge-neutral">
                      {l.language} · {l.count}
                    </span>
                  ))}
                </div>
              </div>
              {stats.decadeBreakdown.length > 0 && (
                <div>
                  <div className="field-label">Eras</div>
                  <div className="selectable-chips">
                    {stats.decadeBreakdown.map((d) => (
                      <span key={d.decade} className="badge badge-imdb">
                        {d.decade} · {d.count}
                      </span>
                    ))}
                  </div>
                </div>
              )}
              {stats.topDirectors.length > 0 && (
                <div>
                  <div className="field-label">Top Directors</div>
                  <div className="selectable-chips">
                    {stats.topDirectors.map((dir) => (
                      <span key={dir.name} className="badge badge-iq">
                        {dir.name} ({dir.count})
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
