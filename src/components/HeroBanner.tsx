import { useEffect, useState } from 'react';
import {
  Bookmark,
  Check,
  Info,
  Pause,
  Play,
  Sparkles,
  Star,
} from 'lucide-react';
import type { MovieSummary, WatchlistEntry } from '../types';

interface HeroBannerProps {
  movies: MovieSummary[];
  watchlistMap: Map<string, WatchlistEntry>;
  onSelectMovie: (movie: MovieSummary) => void;
  onToggleWatchlist: (movie: MovieSummary) => void;
}

export function HeroBanner({
  movies,
  watchlistMap,
  onSelectMovie,
  onToggleWatchlist,
}: HeroBannerProps) {
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);

  const count = movies.length;

  useEffect(() => {
    if (count <= 1 || paused) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const timer = window.setInterval(() => {
      setIndex((prev) => (prev + 1) % count);
    }, 7500);
    return () => window.clearInterval(timer);
  }, [count, paused]);

  if (count === 0) return null;

  const active = movies[index % count];
  const entry = watchlistMap.get(active.id);
  const inWatchlist = Boolean(entry?.inWatchlist);

  return (
    <section
      className="hero"
      aria-roledescription="carousel"
      aria-label="Featured movies"
    >
      <div className="hero-backdrop" aria-hidden="true">
        {(active.backdropUrl || active.posterUrl) && (
          <img
            key={active.id}
            src={active.backdropUrl || active.posterUrl || ''}
            alt=""
            className="active"
            fetchPriority="high"
          />
        )}
      </div>
      <div className="hero-vignette" aria-hidden="true" />

      <div className="hero-content">
        <div className="hero-meta-row">
          {active.matchScore && (
            <span className="badge badge-iq">
              <Sparkles size={12} /> {active.matchScore}% Match
            </span>
          )}
          {active.rating !== null && (
            <span className="badge badge-imdb">
              <Star size={12} fill="currentColor" /> {active.rating.toFixed(1)}{' '}
              {active.ratingSource || ''}
            </span>
          )}
          {active.year && <span className="badge badge-neutral">{active.year}</span>}
          {active.genres.slice(0, 2).map((g) => (
            <span key={g} className="badge badge-neutral">
              {g}
            </span>
          ))}
        </div>

        <h1 className="hero-title">{active.title}</h1>

        <p className="hero-overview">{active.overview}</p>

        {active.matchReasons?.[0] && (
          <p className="hero-reason">
            <Sparkles size={14} /> {active.matchReasons[0]}
          </p>
        )}

        <div className="hero-actions">
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => onSelectMovie(active)}
          >
            <Play size={17} fill="currentColor" /> Details &amp; Trailer
          </button>

          <button
            type="button"
            className={`btn ${inWatchlist ? 'btn-iq' : 'btn-secondary'}`}
            onClick={() => onToggleWatchlist(active)}
          >
            {inWatchlist ? <Check size={17} /> : <Bookmark size={17} />}
            {inWatchlist ? 'In Watchlist' : 'Add to Watchlist'}
          </button>

          <button
            type="button"
            className="btn btn-ghost"
            onClick={() => onSelectMovie(active)}
          >
            <Info size={17} /> More Info
          </button>
        </div>
      </div>

      {count > 1 && (
        <div className="hero-controls">
          <button
            type="button"
            className="btn-icon"
            onClick={() => setPaused((p) => !p)}
            aria-label={paused ? 'Play featured rotation' : 'Pause featured rotation'}
            title={paused ? 'Play rotation' : 'Pause rotation'}
          >
            {paused ? <Play size={15} fill="currentColor" /> : <Pause size={15} />}
          </button>

          <nav className="hero-dots" aria-label="Choose featured movie">
            {movies.map((m, i) => (
              <button
                key={m.id}
                type="button"
                className="hero-dot"
                aria-current={i === index % count ? 'true' : undefined}
                aria-label={`Show featured movie ${i + 1}: ${m.title}`}
                onClick={() => setIndex(i)}
              />
            ))}
          </nav>
        </div>
      )}
    </section>
  );
}
