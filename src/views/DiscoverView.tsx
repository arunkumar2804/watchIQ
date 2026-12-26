import { useEffect, useState, type FormEvent } from 'react';
import { RotateCcw, Search, Sparkles } from 'lucide-react';
import { api } from '../api';
import {
  ALL_GENRES,
  ALL_LANGUAGES,
  type DiscoverResponse,
  type MoodItem,
  type MovieSummary,
  type WatchlistEntry,
} from '../types';
import { MovieCard } from '../components/MovieCard';
import { SkeletonGrid } from '../components/SkeletonRow';

const EXAMPLE_QUERIES = [
  '90s sci-fi thriller',
  'mind-bending movies like Inception',
  'dark Korean drama after 2018',
  'feel-good Japanese animation',
  'directed by Christopher Nolan',
  'critically acclaimed crime movies',
];

interface DiscoverViewProps {
  query: string;
  initialMood?: string;
  moods: MoodItem[];
  region: string;
  watchlistMap: Map<string, WatchlistEntry>;
  onQueryChange: (val: string) => void;
  onSelectMovie: (movie: MovieSummary) => void;
  onToggleWatchlist: (movie: MovieSummary) => void;
  onToggleWatched: (movie: MovieSummary) => void;
  onToggleLike: (movie: MovieSummary) => void;
  onToggleDislike: (movie: MovieSummary) => void;
}

export function DiscoverView({
  query,
  initialMood = '',
  moods,
  region,
  watchlistMap,
  onQueryChange,
  onSelectMovie,
  onToggleWatchlist,
  onToggleWatched,
  onToggleLike,
  onToggleDislike,
}: DiscoverViewProps) {
  const [genre, setGenre] = useState('');
  const [language, setLanguage] = useState('');
  const [mood, setMood] = useState(initialMood);
  const [yearFrom, setYearFrom] = useState('');
  const [yearTo, setYearTo] = useState('');
  const [minRating, setMinRating] = useState('');
  const [sortBy, setSortBy] = useState('popularity.desc');
  const [draftQuery, setDraftQuery] = useState(query);

  const [data, setData] = useState<DiscoverResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setDraftQuery(query);
  }, [query]);

  useEffect(() => {
    if (initialMood) setMood(initialMood);
  }, [initialMood]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);

    const timer = setTimeout(() => {
      api
        .discover({
          q: query,
          genre,
          language,
          mood,
          yearFrom,
          yearTo,
          minRating,
          sortBy,
          region,
        })
        .then((res) => {
          if (!cancelled) {
            setData(res);
            setLoading(false);
          }
        })
        .catch((err) => {
          if (!cancelled) {
            setError(err instanceof Error ? err.message : 'Search failed.');
            setLoading(false);
          }
        });
    }, 260);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [query, genre, language, mood, yearFrom, yearTo, minRating, sortBy, region]);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    onQueryChange(draftQuery);
  };

  const resetFilters = () => {
    setDraftQuery('');
    onQueryChange('');
    setGenre('');
    setLanguage('');
    setMood('');
    setYearFrom('');
    setYearTo('');
    setMinRating('');
    setSortBy('popularity.desc');
  };

  return (
    <div className="page-container page-top-pad">
      <div className="discover-header">
        <div>
          <h1 style={{ fontSize: 'clamp(1.7rem, 3.2vw, 2.4rem)' }}>
            Intelligent Discovery
          </h1>
          <p style={{ color: 'var(--text-secondary)', fontSize: '0.94rem', marginTop: 4 }}>
            Search by title, actor, director, genre, language, mood, or natural language.
          </p>
        </div>

        <form className="smart-search-hero" onSubmit={handleSubmit}>
          <Search
            size={20}
            style={{ position: 'absolute', left: 16, color: 'var(--text-muted)', pointerEvents: 'none' }}
          />
          <input
            type="search"
            value={draftQuery}
            onChange={(e) => setDraftQuery(e.target.value)}
            placeholder='Try "90s sci-fi thriller", "movies like Interstellar", or an actor…'
            aria-label="Intelligent natural-language movie search"
          />
          <button type="submit" className="btn btn-primary" style={{ height: 54, borderRadius: 'var(--radius-lg)' }}>
            Search
          </button>
        </form>

        <div className="prompt-suggestions" aria-label="Example natural-language searches">
          {EXAMPLE_QUERIES.map((example) => (
            <button
              key={example}
              type="button"
              className="suggestion-chip"
              onClick={() => {
                setDraftQuery(example);
                onQueryChange(example);
              }}
            >
              <Sparkles size={11} style={{ marginRight: 4, verticalAlign: -1, color: 'var(--accent-iq)' }} />
              {example}
            </button>
          ))}
        </div>

        {/* Advanced Filter Bar */}
        <div className="filter-bar">
          <div>
            <label htmlFor="f-genre" className="field-label">Genre</label>
            <select id="f-genre" className="wq-select" value={genre} onChange={(e) => setGenre(e.target.value)}>
              <option value="">All Genres</option>
              {ALL_GENRES.map((g) => (
                <option key={g} value={g}>{g}</option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="f-lang" className="field-label">Language</label>
            <select id="f-lang" className="wq-select" value={language} onChange={(e) => setLanguage(e.target.value)}>
              <option value="">All Languages</option>
              {ALL_LANGUAGES.map((l) => (
                <option key={l.code} value={l.code}>{l.label}</option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="f-mood" className="field-label">Mood</label>
            <select id="f-mood" className="wq-select" value={mood} onChange={(e) => setMood(e.target.value)}>
              <option value="">Any Mood</option>
              {moods.map((m) => (
                <option key={m.id} value={m.id}>{m.label}</option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="f-rating" className="field-label">Min Rating</label>
            <select id="f-rating" className="wq-select" value={minRating} onChange={(e) => setMinRating(e.target.value)}>
              <option value="">Any Rating</option>
              <option value="8">8.0+</option>
              <option value="7.5">7.5+</option>
              <option value="7">7.0+</option>
              <option value="6">6.0+</option>
            </select>
          </div>

          <div>
            <label htmlFor="f-yfrom" className="field-label">Year From</label>
            <input
              id="f-yfrom"
              type="number"
              className="wq-input"
              min={1920}
              max={2030}
              placeholder="e.g. 2010"
              value={yearFrom}
              onChange={(e) => setYearFrom(e.target.value)}
            />
          </div>

          <div>
            <label htmlFor="f-yto" className="field-label">Year To</label>
            <input
              id="f-yto"
              type="number"
              className="wq-input"
              min={1920}
              max={2030}
              placeholder="e.g. 2026"
              value={yearTo}
              onChange={(e) => setYearTo(e.target.value)}
            />
          </div>

          <div>
            <label htmlFor="f-sort" className="field-label">Sort By</label>
            <select id="f-sort" className="wq-select" value={sortBy} onChange={(e) => setSortBy(e.target.value)}>
              <option value="popularity.desc">Most Popular</option>
              <option value="match">Best IQ Match</option>
              <option value="vote_average.desc">Highest Rated</option>
              <option value="primary_release_date.desc">Newest Releases</option>
            </select>
          </div>

          <div style={{ display: 'flex', alignItems: 'flex-end' }}>
            <button type="button" className="btn btn-secondary" style={{ width: '100%' }} onClick={resetFilters}>
              <RotateCcw size={15} /> Reset
            </button>
          </div>
        </div>
      </div>

      {/* NLP Query Insights */}
      {data?.parsed?.insights && data.parsed.insights.length > 0 && (
        <div className="insights-row">
          <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)', display: 'inline-flex', alignItems: 'center', gap: 5 }}>
            <Sparkles size={13} color="var(--accent-iq)" /> Interpreted as:
          </span>
          {data.parsed.insights.map((insight) => (
            <span key={insight} className="badge badge-iq">
              {insight}
            </span>
          ))}
        </div>
      )}

      {loading ? (
        <SkeletonGrid count={12} />
      ) : error ? (
        <div className="empty-state">
          <p style={{ color: '#fda4af' }}>{error}</p>
        </div>
      ) : data && data.movies.length > 0 ? (
        <>
          <div style={{ padding: '0 var(--gutter)', marginBottom: '0.9rem', color: 'var(--text-muted)', fontSize: '0.84rem' }}>
            Showing {data.movies.length} live results
          </div>
          <div className="movies-grid">
            {data.movies.map((m) => (
              <MovieCard
                key={m.id}
                movie={m}
                entry={watchlistMap.get(m.id)}
                onSelect={onSelectMovie}
                onToggleWatchlist={onToggleWatchlist}
                onToggleWatched={onToggleWatched}
                onToggleLike={onToggleLike}
                onToggleDislike={onToggleDislike}
              />
            ))}
          </div>
        </>
      ) : (
        <div className="empty-state">
          <Search size={34} color="var(--text-muted)" />
          <h2 style={{ fontSize: '1.25rem' }}>No movies matched those criteria</h2>
          <p style={{ color: 'var(--text-secondary)', fontSize: '0.9rem' }}>
            Try broadening your year range or switching to a simpler phrase.
          </p>
          <button type="button" className="btn btn-secondary" onClick={resetFilters}>
            Clear Filters
          </button>
        </div>
      )}
    </div>
  );
}
