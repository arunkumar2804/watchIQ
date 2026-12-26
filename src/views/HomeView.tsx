import { Compass, KeyRound, Shuffle, Sparkles } from 'lucide-react';
import type { ApiStatus, HomeFeedResponse, MoodItem, MovieSummary, WatchlistEntry } from '../types';
import { HeroBanner } from '../components/HeroBanner';
import { MovieCarousel } from '../components/MovieCarousel';
import { SkeletonCarousel, SkeletonHero } from '../components/SkeletonRow';

interface HomeViewProps {
  feed: HomeFeedResponse | null;
  loading: boolean;
  error: string | null;
  apiStatus: ApiStatus | null;
  moods: MoodItem[];
  watchlistEntries: WatchlistEntry[];
  watchlistMap: Map<string, WatchlistEntry>;
  onSelectMovie: (movie: MovieSummary) => void;
  onToggleWatchlist: (movie: MovieSummary) => void;
  onToggleWatched: (movie: MovieSummary) => void;
  onToggleLike: (movie: MovieSummary) => void;
  onToggleDislike: (movie: MovieSummary) => void;
  onSelectMood: (moodId: string) => void;
  onSurpriseMe: () => void;
  onOpenSettings: () => void;
  onRetry: () => void;
  onOpenOnboarding: () => void;
  onboardingCompleted: boolean;
}

export function HomeView({
  feed,
  loading,
  error,
  apiStatus,
  moods,
  watchlistEntries,
  watchlistMap,
  onSelectMovie,
  onToggleWatchlist,
  onToggleWatched,
  onToggleLike,
  onToggleDislike,
  onSelectMood,
  onSurpriseMe,
  onOpenSettings,
  onRetry,
  onOpenOnboarding,
  onboardingCompleted,
}: HomeViewProps) {
  if (loading && !feed) {
    return (
      <div className="page-container">
        <SkeletonHero />
        <SkeletonCarousel />
        <SkeletonCarousel />
      </div>
    );
  }

  if (error && !feed) {
    return (
      <div className="page-container page-top-pad">
        <div className="empty-state">
          <Compass size={38} color="var(--accent-gold)" />
          <h1 style={{ fontSize: '1.5rem' }}>Couldn&rsquo;t reach live movie database</h1>
          <p style={{ color: 'var(--text-secondary)', maxWidth: 460 }}>{error}</p>
          <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap', justifyContent: 'center' }}>
            <button type="button" className="btn btn-primary" onClick={onRetry}>
              Retry Connection
            </button>
            <button type="button" className="btn btn-secondary" onClick={onOpenSettings}>
              <KeyRound size={16} /> Configure API Keys
            </button>
          </div>
        </div>
      </div>
    );
  }

  const savedWatchlistMovies = watchlistEntries.filter((e) => e.inWatchlist).map((e) => e.movie);

  return (
    <div className="page-container">
      {apiStatus && apiStatus.mode === 'live-fallback' && (
        <div className="api-banner api-banner-inline">
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', flexWrap: 'wrap' }}>
            <span className="badge badge-iq">Keyless Live Mode</span>
            <span>
              Fetching real movies from iTunes &amp; IMDb Suggestions. Add a free TMDB API key for
              full trending, cast photos, regional streaming platforms &amp; official YouTube trailers.
            </span>
          </div>
          <button
            type="button"
            className="btn btn-secondary"
            style={{ minHeight: 34, padding: '0.35rem 0.9rem', fontSize: '0.8rem' }}
            onClick={onOpenSettings}
          >
            <KeyRound size={14} /> Add TMDB Key
          </button>
        </div>
      )}

      {feed?.hero?.length ? (
        <HeroBanner
          movies={feed.hero}
          watchlistMap={watchlistMap}
          onSelectMovie={onSelectMovie}
          onToggleWatchlist={onToggleWatchlist}
        />
      ) : null}

      {/* Taste personalization prompt if not onboarded */}
      {!onboardingCompleted && (
        <section className="section" style={{ paddingBottom: 0 }}>
          <div
            style={{
              margin: '0 var(--gutter)',
              padding: '1.15rem 1.4rem',
              borderRadius: 'var(--radius-xl)',
              background: 'linear-gradient(120deg, rgba(232,185,91,0.14), rgba(93,216,255,0.12))',
              border: '1px solid var(--accent-gold-border)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              flexWrap: 'wrap',
              gap: '1rem',
            }}
          >
            <div>
              <h2 style={{ fontSize: '1.12rem', display: 'flex', alignItems: 'center', gap: 7 }}>
                <Sparkles size={18} color="var(--accent-gold-bright)" /> Tune WatchIQ to your cinema taste
              </h2>
              <p style={{ fontSize: '0.86rem', color: 'var(--text-secondary)', marginTop: 3 }}>
                Choose favourite genres, languages, actors &amp; films for sharper IQ Match scores.
              </p>
            </div>
            <button type="button" className="btn btn-primary" onClick={onOpenOnboarding}>
              Personalize Feed
            </button>
          </div>
        </section>
      )}

      {/* Mood Discovery Strip */}
      {moods.length > 0 && (
        <section className="section" aria-label="Discover by mood">
          <div className="section-header">
            <div>
              <h2 className="section-title">What&rsquo;s Your Mood Tonight?</h2>
              <p className="section-subtitle">Jump straight into films matched to your vibe</p>
            </div>
            <button type="button" className="btn btn-iq" onClick={onSurpriseMe} style={{ minHeight: 36, fontSize: '0.82rem' }}>
              <Shuffle size={15} /> Surprise Me
            </button>
          </div>

          <div className="mood-strip">
            {moods.map((m) => (
              <button
                key={m.id}
                type="button"
                className="mood-pill"
                style={{ ['--mood-color' as string]: m.color }}
                onClick={() => onSelectMood(m.id)}
              >
                <span className="mood-pill-dot" aria-hidden="true" />
                <span className="mood-pill-label">{m.label}</span>
                <span className="mood-pill-desc">{m.description}</span>
              </button>
            ))}
          </div>
        </section>
      )}

      {feed && (
        <>
          {feed.regionalHits && feed.regionalHits.length > 0 && (
            <MovieCarousel
              title={`${feed.regionLabel || feed.region} Spotlight`}
              subtitle={`Top regional releases prioritized first for ${feed.regionLabel || feed.region}`}
              movies={feed.regionalHits}
              watchlistMap={watchlistMap}
              onSelectMovie={onSelectMovie}
              onToggleWatchlist={onToggleWatchlist}
              onToggleWatched={onToggleWatched}
              onToggleLike={onToggleLike}
              onToggleDislike={onToggleDislike}
            />
          )}

          <MovieCarousel
            title="Picked For You"
            subtitle="Ranked dynamically by your WatchIQ taste profile & feedback"
            movies={feed.forYou}
            watchlistMap={watchlistMap}
            onSelectMovie={onSelectMovie}
            onToggleWatchlist={onToggleWatchlist}
            onToggleWatched={onToggleWatched}
            onToggleLike={onToggleLike}
            onToggleDislike={onToggleDislike}
          />

          {savedWatchlistMovies.length > 0 && (
            <MovieCarousel
              title="Your Watchlist"
              subtitle="Saved movies waiting for movie night"
              movies={savedWatchlistMovies}
              watchlistMap={watchlistMap}
              onSelectMovie={onSelectMovie}
              onToggleWatchlist={onToggleWatchlist}
              onToggleWatched={onToggleWatched}
              onToggleLike={onToggleLike}
              onToggleDislike={onToggleDislike}
            />
          )}

          <MovieCarousel
            title={`Trending in ${feed.regionLabel || feed.region} & Beyond`}
            subtitle="Regional favorites first, followed by global trending titles"
            movies={feed.trending}
            watchlistMap={watchlistMap}
            onSelectMovie={onSelectMovie}
            onToggleWatchlist={onToggleWatchlist}
            onToggleWatched={onToggleWatched}
            onToggleLike={onToggleLike}
            onToggleDislike={onToggleDislike}
          />

          <MovieCarousel
            title="Newly Released"
            subtitle="Fresh regional & international theatrical releases"
            movies={feed.nowPlaying}
            watchlistMap={watchlistMap}
            onSelectMovie={onSelectMovie}
            onToggleWatchlist={onToggleWatchlist}
            onToggleWatched={onToggleWatched}
            onToggleLike={onToggleLike}
            onToggleDislike={onToggleDislike}
          />

          <MovieCarousel
            title="Upcoming Cinema"
            subtitle="Anticipated regional & global movies arriving soon"
            movies={feed.upcoming}
            watchlistMap={watchlistMap}
            onSelectMovie={onSelectMovie}
            onToggleWatchlist={onToggleWatchlist}
            onToggleWatched={onToggleWatched}
            onToggleLike={onToggleLike}
            onToggleDislike={onToggleDislike}
          />

          <MovieCarousel
            title="Critically Acclaimed"
            subtitle="Highest-rated masterpieces & award contenders"
            movies={feed.topRated}
            watchlistMap={watchlistMap}
            onSelectMovie={onSelectMovie}
            onToggleWatchlist={onToggleWatchlist}
            onToggleWatched={onToggleWatched}
            onToggleLike={onToggleLike}
            onToggleDislike={onToggleDislike}
          />

          <MovieCarousel
            title="International Picks"
            subtitle="Global cinema highlights curated after your regional favorites"
            movies={feed.internationalPicks && feed.internationalPicks.length > 0 ? feed.internationalPicks : feed.worldCinema}
            watchlistMap={watchlistMap}
            onSelectMovie={onSelectMovie}
            onToggleWatchlist={onToggleWatchlist}
            onToggleWatched={onToggleWatched}
            onToggleLike={onToggleLike}
            onToggleDislike={onToggleDislike}
          />
        </>
      )}
    </div>
  );
}
