import { useState } from 'react';
import {
  Bookmark,
  Check,
  Eye,
  Film,
  Heart,
  Star,
  ThumbsDown,
} from 'lucide-react';
import type { MovieSummary, WatchlistEntry } from '../types';

interface MovieCardProps {
  movie: MovieSummary;
  entry?: WatchlistEntry;
  onSelect: (movie: MovieSummary) => void;
  onToggleWatchlist: (movie: MovieSummary) => void;
  onToggleWatched: (movie: MovieSummary) => void;
  onToggleLike: (movie: MovieSummary) => void;
  onToggleDislike: (movie: MovieSummary) => void;
}

export function MovieCard({
  movie,
  entry,
  onSelect,
  onToggleWatchlist,
  onToggleWatched,
  onToggleLike,
  onToggleDislike,
}: MovieCardProps) {
  const [imgError, setImgError] = useState(false);

  const showPoster = Boolean(movie.posterUrl) && !imgError;

  return (
    <article
      className="movie-card"
      onClick={() => onSelect(movie)}
    >
      <div
        className="movie-poster-wrap"
        role="button"
        tabIndex={0}
        aria-label={`Open details for ${movie.title}${movie.year ? ` (${movie.year})` : ''}`}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            onSelect(movie);
          }
        }}
      >
        {showPoster ? (
          <img
            src={movie.posterUrl || ''}
            alt={`${movie.title} poster`}
            className="movie-poster-img"
            loading="lazy"
            decoding="async"
            onError={() => setImgError(true)}
          />
        ) : (
          <div className="movie-poster-fallback">
            <Film size={28} aria-hidden="true" />
            <span>{movie.title}</span>
          </div>
        )}

        <div className="movie-card-badges" aria-hidden="true">
          {movie.rating !== null ? (
            <span className="poster-chip poster-chip-rating">
              <Star size={10} fill="currentColor" /> {movie.rating.toFixed(1)}
            </span>
          ) : (
            <span />
          )}
          {movie.matchScore !== undefined && movie.matchScore >= 70 && (
            <span className="poster-chip poster-chip-match">{movie.matchScore}%</span>
          )}
        </div>

        <div className="movie-card-hover-overlay">
          {movie.matchReasons?.[0] && (
            <span className="movie-card-reason">{movie.matchReasons[0]}</span>
          )}
          <div className="quick-actions-row">
            <button
              type="button"
              className={`quick-action-btn${entry?.inWatchlist ? ' active-gold' : ''}`}
              onClick={(e) => {
                e.stopPropagation();
                onToggleWatchlist(movie);
              }}
              title={entry?.inWatchlist ? 'Remove from Watchlist' : 'Add to Watchlist'}
              aria-label={entry?.inWatchlist ? `Remove ${movie.title} from watchlist` : `Add ${movie.title} to watchlist`}
            >
              {entry?.inWatchlist ? <Check size={15} /> : <Bookmark size={15} />}
            </button>
            <button
              type="button"
              className={`quick-action-btn${entry?.watched ? ' active-emerald' : ''}`}
              onClick={(e) => {
                e.stopPropagation();
                onToggleWatched(movie);
              }}
              title={entry?.watched ? 'Mark as unwatched' : 'Mark as watched'}
              aria-label={entry?.watched ? `Mark ${movie.title} unwatched` : `Mark ${movie.title} watched`}
            >
              <Eye size={15} />
            </button>
            <button
              type="button"
              className={`quick-action-btn${entry?.liked ? ' active-rose' : ''}`}
              onClick={(e) => {
                e.stopPropagation();
                onToggleLike(movie);
              }}
              title={entry?.liked ? 'Unlike' : 'Like'}
              aria-label={entry?.liked ? `Unlike ${movie.title}` : `Like ${movie.title}`}
            >
              <Heart size={14} fill={entry?.liked ? 'currentColor' : 'none'} />
            </button>
            <button
              type="button"
              className={`quick-action-btn${entry?.disliked ? ' active-rose' : ''}`}
              onClick={(e) => {
                e.stopPropagation();
                onToggleDislike(movie);
              }}
              title={entry?.disliked ? 'Remove dislike' : 'Dislike'}
              aria-label={entry?.disliked ? `Remove dislike for ${movie.title}` : `Dislike ${movie.title}`}
            >
              <ThumbsDown size={14} />
            </button>
          </div>
        </div>
      </div>

      <div className="movie-card-info">
        <h3 className="movie-card-title">
          <button
            type="button"
            className="movie-card-title-btn"
            onClick={(e) => {
              e.stopPropagation();
              onSelect(movie);
            }}
          >
            {movie.title}
          </button>
        </h3>
        <div className="movie-card-meta">
          <span>{movie.year || 'TBA'}</span>
          {movie.rating !== null && (
            <>
              <span aria-hidden="true">•</span>
              <span style={{ color: 'var(--accent-gold-bright)', display: 'inline-flex', alignItems: 'center', gap: 3 }}>
                <Star size={11} fill="currentColor" aria-hidden="true" />
                {movie.rating.toFixed(1)}
              </span>
            </>
          )}
          {entry?.personalRating && (
            <>
              <span aria-hidden="true">•</span>
              <span style={{ color: 'var(--accent-iq)' }}>You: {entry.personalRating}/10</span>
            </>
          )}
        </div>
      </div>
    </article>
  );
}
