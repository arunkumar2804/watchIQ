import { useState } from 'react';
import {
  Bookmark,
  Eye,
  FolderPlus,
  Heart,
  Star,
  ThumbsDown,
  Trash2,
} from 'lucide-react';
import type { CollectionRecord, MovieSummary, WatchlistEntry } from '../types';
import { MovieCard } from '../components/MovieCard';

type TabKey = 'watchlist' | 'watched' | 'liked' | 'rated' | 'disliked' | 'collections';

interface WatchlistViewProps {
  entries: WatchlistEntry[];
  collections: CollectionRecord[];
  watchlistMap: Map<string, WatchlistEntry>;
  onSelectMovie: (movie: MovieSummary) => void;
  onToggleWatchlist: (movie: MovieSummary) => void;
  onToggleWatched: (movie: MovieSummary) => void;
  onToggleLike: (movie: MovieSummary) => void;
  onToggleDislike: (movie: MovieSummary) => void;
  onCreateCollection: () => void;
  onDeleteCollection: (id: string) => void;
  onRemoveFromCollection: (collectionId: string, movieId: string) => void;
  onExplore: () => void;
}

export function WatchlistView({
  entries,
  collections,
  watchlistMap,
  onSelectMovie,
  onToggleWatchlist,
  onToggleWatched,
  onToggleLike,
  onToggleDislike,
  onCreateCollection,
  onDeleteCollection,
  onRemoveFromCollection,
  onExplore,
}: WatchlistViewProps) {
  const [tab, setTab] = useState<TabKey>('watchlist');

  const buckets = {
    watchlist: entries.filter((e) => e.inWatchlist),
    watched: entries.filter((e) => e.watched),
    liked: entries.filter((e) => e.liked),
    rated: entries.filter((e) => e.personalRating !== null),
    disliked: entries.filter((e) => e.disliked),
  };

  const activeItems = tab === 'collections' ? [] : buckets[tab];

  return (
    <div className="page-container page-top-pad">
      <div className="section-header" style={{ flexWrap: 'wrap' }}>
        <div>
          <h1 style={{ fontSize: 'clamp(1.7rem, 3.2vw, 2.4rem)' }}>Your Library</h1>
          <p className="section-subtitle">
            Watchlist, watch history, personal ratings &amp; custom movie collections
          </p>
        </div>
        <button type="button" className="btn btn-primary" onClick={onCreateCollection}>
          <FolderPlus size={16} /> New Collection
        </button>
      </div>

      <div className="tabs-bar" role="tablist" aria-label="Library sections">
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'watchlist'}
          className={`tab-btn${tab === 'watchlist' ? ' active' : ''}`}
          onClick={() => setTab('watchlist')}
        >
          <Bookmark size={15} /> Watchlist ({buckets.watchlist.length})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'watched'}
          className={`tab-btn${tab === 'watched' ? ' active' : ''}`}
          onClick={() => setTab('watched')}
        >
          <Eye size={15} /> Watched ({buckets.watched.length})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'liked'}
          className={`tab-btn${tab === 'liked' ? ' active' : ''}`}
          onClick={() => setTab('liked')}
        >
          <Heart size={15} /> Liked ({buckets.liked.length})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'rated'}
          className={`tab-btn${tab === 'rated' ? ' active' : ''}`}
          onClick={() => setTab('rated')}
        >
          <Star size={15} /> Rated ({buckets.rated.length})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'disliked'}
          className={`tab-btn${tab === 'disliked' ? ' active' : ''}`}
          onClick={() => setTab('disliked')}
        >
          <ThumbsDown size={15} /> Disliked ({buckets.disliked.length})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'collections'}
          className={`tab-btn${tab === 'collections' ? ' active' : ''}`}
          onClick={() => setTab('collections')}
        >
          <FolderPlus size={15} /> Collections ({collections.length})
        </button>
      </div>

      {tab === 'collections' ? (
        collections.length === 0 ? (
          <div className="empty-state">
            <FolderPlus size={36} color="var(--accent-gold)" />
            <h2 style={{ fontSize: '1.25rem' }}>No custom collections yet</h2>
            <p style={{ color: 'var(--text-secondary)', maxWidth: 420 }}>
              Group films by theme, director, weekend marathon, or mood — e.g. &ldquo;Neo-Noir Nights&rdquo; or &ldquo;Comfort Rewatches&rdquo;.
            </p>
            <button type="button" className="btn btn-primary" onClick={onCreateCollection}>
              Create Your First Collection
            </button>
          </div>
        ) : (
          <div className="collections-grid">
            {collections.map((col) => (
              <div
                key={col.id}
                className="collection-card"
                style={{ borderTop: `3px solid ${col.accentColor || 'var(--accent-gold)'}` }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10 }}>
                  <div>
                    <h2 style={{ fontSize: '1.15rem' }}>{col.name}</h2>
                    {col.description && (
                      <p style={{ fontSize: '0.82rem', color: 'var(--text-muted)', marginTop: 3 }}>
                        {col.description}
                      </p>
                    )}
                  </div>
                  <button
                    type="button"
                    className="btn-icon"
                    style={{ width: 32, height: 32, minHeight: 32 }}
                    onClick={() => onDeleteCollection(col.id)}
                    aria-label={`Delete collection ${col.name}`}
                  >
                    <Trash2 size={14} />
                  </button>
                </div>

                <div className="collection-collage">
                  {col.movies.slice(0, 4).map((m) =>
                    m.posterUrl ? (
                      <img key={m.id} src={m.posterUrl} alt={m.title} />
                    ) : (
                      <div key={m.id} style={{ background: 'var(--bg-elevated)' }} />
                    )
                  )}
                </div>

                <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                  {col.movies.length} {col.movies.length === 1 ? 'movie' : 'movies'}
                </div>

                {col.movies.length > 0 && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
                    {col.movies.map((m) => (
                      <div
                        key={m.id}
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          fontSize: '0.84rem',
                          padding: '0.35rem 0.55rem',
                          borderRadius: 8,
                          background: 'rgba(255,255,255,0.03)',
                        }}
                      >
                        <button
                          type="button"
                          onClick={() => onSelectMovie(m)}
                          style={{ textAlign: 'left', color: 'var(--text-primary)', fontWeight: 500 }}
                        >
                          {m.title} {m.year ? `(${m.year})` : ''}
                        </button>
                        <button
                          type="button"
                          style={{ color: 'var(--text-muted)', padding: '2px 6px' }}
                          onClick={() => onRemoveFromCollection(col.id, m.id)}
                          aria-label={`Remove ${m.title} from ${col.name}`}
                        >
                          ×
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>
        )
      ) : activeItems.length === 0 ? (
        <div className="empty-state">
          <Bookmark size={36} color="var(--text-muted)" />
          <h2 style={{ fontSize: '1.25rem' }}>Nothing in {tab} yet</h2>
          <p style={{ color: 'var(--text-secondary)', maxWidth: 420 }}>
            Hover any movie card or open its details to save, mark watched, like, or rate it.
          </p>
          <button type="button" className="btn btn-primary" onClick={onExplore}>
            Discover Movies
          </button>
        </div>
      ) : (
        <div className="movies-grid">
          {activeItems.map((entry) => (
            <MovieCard
              key={entry.movieId}
              movie={entry.movie}
              entry={entry}
              onSelect={onSelectMovie}
              onToggleWatchlist={onToggleWatchlist}
              onToggleWatched={onToggleWatched}
              onToggleLike={onToggleLike}
              onToggleDislike={onToggleDislike}
            />
          ))}
        </div>
      )}
    </div>
  );
}
