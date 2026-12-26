import { useCallback, useEffect, useMemo, useState } from 'react';
import { api } from './api';
import type {
  ActiveView,
  ApiStatus,
  CollectionRecord,
  HomeFeedResponse,
  MovieDetail,
  MovieSummary,
  UserPreferences,
  UserRecord,
  WatchlistEntry,
} from './types';
import { runViewTransition } from './utils/dialog';
import { Navbar } from './components/Navbar';
import { MovieDetailModal } from './components/MovieDetailModal';
import { TrailerPlayerModal } from './components/TrailerPlayerModal';
import { OnboardingModal } from './components/OnboardingModal';
import { AuthModal } from './components/AuthModal';
import { SettingsModal } from './components/SettingsModal';
import { SurpriseMeModal } from './components/SurpriseMeModal';
import { CollectionModal } from './components/CollectionModal';
import { HomeView } from './views/HomeView';
import { DiscoverView } from './views/DiscoverView';
import { WatchlistView } from './views/WatchlistView';
import { StatsView } from './views/StatsView';

interface ToastItem {
  id: number;
  message: string;
}

export default function App() {
  const [activeView, setActiveView] = useState<ActiveView>('home');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedMood, setSelectedMood] = useState('');

  const [apiStatus, setApiStatus] = useState<ApiStatus | null>(null);
  const [user, setUser] = useState<UserRecord | null>(null);
  const [preferences, setPreferences] = useState<UserPreferences | null>(null);
  const [watchlist, setWatchlist] = useState<WatchlistEntry[]>([]);
  const [collections, setCollections] = useState<CollectionRecord[]>([]);

  const [homeFeed, setHomeFeed] = useState<HomeFeedResponse | null>(null);
  const [homeLoading, setHomeLoading] = useState(true);
  const [homeError, setHomeError] = useState<string | null>(null);

  const [detailMovie, setDetailMovie] = useState<MovieSummary | null>(null);
  const [trailerMovie, setTrailerMovie] = useState<MovieDetail | null>(null);
  const [onboardingOpen, setOnboardingOpen] = useState(false);
  const [authOpen, setAuthOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [surpriseOpen, setSurpriseOpen] = useState(false);
  const [collectionModalOpen, setCollectionModalOpen] = useState(false);
  const [collectionSeedMovie, setCollectionSeedMovie] = useState<MovieSummary | null>(null);

  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [statsVersion, setStatsVersion] = useState(0);

  const showToast = useCallback((message: string) => {
    const id = Date.now() + Math.random();
    setToasts((prev) => [...prev.slice(-3), { id, message }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3200);
  }, []);

  const watchlistMap = useMemo(() => {
    const map = new Map<string, WatchlistEntry>();
    for (const item of watchlist) map.set(item.movieId, item);
    return map;
  }, [watchlist]);

  const activeRegion = preferences?.region || user?.region || 'IN';

  const loadHomeFeed = useCallback(async (regionOverride?: string) => {
    const targetRegion = (regionOverride || activeRegion || 'IN').toUpperCase();
    const cacheKey = `watchiq_home_v2_${targetRegion}`;

    // Paint cached snapshot immediately for instant perceived load
    let hadCached = false;
    try {
      const raw = localStorage.getItem(cacheKey);
      if (raw) {
        const parsed = JSON.parse(raw) as HomeFeedResponse;
        if (parsed?.hero?.length || parsed?.trending?.length) {
          setHomeFeed(parsed);
          setHomeLoading(false);
          hadCached = true;
        }
      }
    } catch {
      // ignore storage errors
    }

    if (!hadCached) setHomeLoading(true);
    setHomeError(null);
    try {
      const feed = await api.getHomeFeed(targetRegion);
      setHomeFeed(feed);
      try {
        localStorage.setItem(cacheKey, JSON.stringify(feed));
      } catch {
        // ignore quota errors
      }
    } catch (err) {
      if (!hadCached) {
        setHomeError(err instanceof Error ? err.message : 'Unable to load movies.');
      }
    } finally {
      setHomeLoading(false);
    }
  }, [activeRegion]);

  // Initial bootstrap: fire home feed, session, and API status in parallel (no waterfall!)
  useEffect(() => {
    let active = true;

    loadHomeFeed('IN');

    Promise.all([api.getStatus(), api.me()])
      .then(([status, session]) => {
        if (!active) return;
        setApiStatus(status);
        setUser(session.user);
        setPreferences(session.preferences);
        setWatchlist(session.watchlist);
        setCollections(session.collections);
        const userRegion = (session.preferences.region || 'IN').toUpperCase();
        if (userRegion !== 'IN') {
          loadHomeFeed(userRegion);
        }
      })
      .catch(() => {});

    return () => {
      active = false;
    };
  }, []);

  const handleNavigate = (view: ActiveView) => {
    runViewTransition(() => {
      setActiveView(view);
      window.scrollTo({ top: 0, behavior: 'instant' });
    });
  };

  const handleSearchSubmit = (val: string) => {
    setSearchQuery(val);
    if (activeView !== 'discover') {
      handleNavigate('discover');
    }
  };

  const handleSelectMood = (moodId: string) => {
    setSelectedMood(moodId);
    handleNavigate('discover');
  };

  const updateMovieState = async (
    movie: MovieSummary,
    patch: {
      inWatchlist?: boolean;
      watched?: boolean;
      liked?: boolean;
      disliked?: boolean;
      personalRating?: number | null;
      reviewNote?: string | null;
    },
    toastMsg?: string
  ) => {
    try {
      const res = await api.updateWatchlistItem(movie.id, { movie, ...patch });
      setWatchlist(res.items);
      setStatsVersion((v) => v + 1);
      if (toastMsg) showToast(toastMsg);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to update movie.');
    }
  };

  const handleToggleWatchlist = (movie: MovieSummary) => {
    const current = Boolean(watchlistMap.get(movie.id)?.inWatchlist);
    updateMovieState(
      movie,
      { inWatchlist: !current },
      current ? `Removed "${movie.title}" from Watchlist` : `Added "${movie.title}" to Watchlist`
    );
  };

  const handleToggleWatched = (movie: MovieSummary) => {
    const current = Boolean(watchlistMap.get(movie.id)?.watched);
    updateMovieState(
      movie,
      { watched: !current },
      current ? `Marked "${movie.title}" as unwatched` : `Marked "${movie.title}" as watched`
    );
  };

  const handleToggleLike = (movie: MovieSummary) => {
    const current = Boolean(watchlistMap.get(movie.id)?.liked);
    updateMovieState(
      movie,
      { liked: !current },
      current ? `Removed like for "${movie.title}"` : `Liked "${movie.title}" — tuning recommendations`
    );
  };

  const handleToggleDislike = (movie: MovieSummary) => {
    const current = Boolean(watchlistMap.get(movie.id)?.disliked);
    updateMovieState(
      movie,
      { disliked: !current },
      current ? `Removed dislike for "${movie.title}"` : `We'll show fewer titles like "${movie.title}"`
    );
  };

  const handleRateMovie = (movie: MovieSummary, rating: number | null) => {
    updateMovieState(
      movie,
      { personalRating: rating },
      rating ? `Rated "${movie.title}" ${rating}/10` : `Cleared rating for "${movie.title}"`
    );
  };

  const handleSaveNote = (movie: MovieSummary, note: string) => {
    updateMovieState(movie, { reviewNote: note.trim() || null }, 'Saved personal note');
  };

  const handleSavePreferences = async (patch: Partial<UserPreferences>) => {
    const updated = await api.savePreferences(patch);
    setPreferences(updated);
    showToast('Taste profile updated — refreshing recommendations!');
    await loadHomeFeed(updated.region);
  };

  const handleRegionChange = async (region: string) => {
    const updated = await api.savePreferences({ region });
    setPreferences(updated);
    setApiStatus((prev) => (prev ? { ...prev, region } : prev));
    showToast(`Streaming region set to ${region}`);
    loadHomeFeed(region);
  };

  const handleKeysUpdated = (status: ApiStatus) => {
    setApiStatus(status);
    loadHomeFeed(activeRegion);
  };

  const handleRegister = async (email: string, password: string, displayName: string) => {
    const res = await api.register({ email, password, displayName });
    setUser(res.user);
    setPreferences(res.preferences);
    setWatchlist(res.watchlist);
    setCollections(res.collections);
    showToast(`Welcome to WatchIQ, ${res.user.displayName}!`);
  };

  const handleLogin = async (email: string, password: string) => {
    const res = await api.login({ email, password });
    setUser(res.user);
    setPreferences(res.preferences);
    setWatchlist(res.watchlist);
    setCollections(res.collections);
    showToast(`Signed in as ${res.user.displayName}`);
    loadHomeFeed(res.preferences.region);
  };

  const handleLogout = async () => {
    await api.logout();
    const session = await api.me();
    setUser(session.user);
    setPreferences(session.preferences);
    setWatchlist(session.watchlist);
    setCollections(session.collections);
    showToast('Signed out — browsing as guest');
    loadHomeFeed(session.preferences.region);
  };

  const handleCreateCollection = async (
    name: string,
    description: string,
    accentColor: string,
    seedMovie?: MovieSummary | null
  ) => {
    const res = await api.createCollection({ name, description, accentColor });
    let nextCols = res.collections;
    if (seedMovie && res.createdId) {
      const added = await api.addMovieToCollection(res.createdId, seedMovie);
      nextCols = added.collections;
    }
    setCollections(nextCols);
    setStatsVersion((v) => v + 1);
    showToast(`Created collection "${name}"`);
  };

  const handleAddToCollection = async (collectionId: string, movie: MovieSummary) => {
    const res = await api.addMovieToCollection(collectionId, movie);
    setCollections(res.collections);
    showToast(`Added "${movie.title}" to collection`);
  };

  const handleRemoveFromCollection = async (collectionId: string, movieId: string) => {
    const res = await api.removeMovieFromCollection(collectionId, movieId);
    setCollections(res.collections);
    showToast('Removed movie from collection');
  };

  const handleDeleteCollection = async (id: string) => {
    const res = await api.deleteCollection(id);
    setCollections(res.collections);
    setStatsVersion((v) => v + 1);
    showToast('Deleted collection');
  };

  const watchlistCount = watchlist.filter((e) => e.inWatchlist).length;

  return (
    <>
      <Navbar
        activeView={activeView}
        onNavigate={handleNavigate}
        searchQuery={searchQuery}
        onSearchChange={setSearchQuery}
        onSearchSubmit={handleSearchSubmit}
        onSurpriseMe={() => setSurpriseOpen(true)}
        onOpenSettings={() => setSettingsOpen(true)}
        onOpenAuth={() => setAuthOpen(true)}
        user={user}
        watchlistCount={watchlistCount}
        region={activeRegion}
        onRegionChange={handleRegionChange}
      />

      <main>
        {activeView === 'home' && (
          <HomeView
            feed={homeFeed}
            loading={homeLoading}
            error={homeError}
            apiStatus={apiStatus}
            moods={apiStatus?.moods || []}
            watchlistEntries={watchlist}
            watchlistMap={watchlistMap}
            onSelectMovie={setDetailMovie}
            onToggleWatchlist={handleToggleWatchlist}
            onToggleWatched={handleToggleWatched}
            onToggleLike={handleToggleLike}
            onToggleDislike={handleToggleDislike}
            onSelectMood={handleSelectMood}
            onSurpriseMe={() => setSurpriseOpen(true)}
            onOpenSettings={() => setSettingsOpen(true)}
            onRetry={() => loadHomeFeed(activeRegion)}
            onOpenOnboarding={() => setOnboardingOpen(true)}
            onboardingCompleted={Boolean(preferences?.onboardingCompleted)}
          />
        )}

        {activeView === 'discover' && (
          <DiscoverView
            query={searchQuery}
            initialMood={selectedMood}
            moods={apiStatus?.moods || []}
            region={activeRegion}
            watchlistMap={watchlistMap}
            onQueryChange={setSearchQuery}
            onSelectMovie={setDetailMovie}
            onToggleWatchlist={handleToggleWatchlist}
            onToggleWatched={handleToggleWatched}
            onToggleLike={handleToggleLike}
            onToggleDislike={handleToggleDislike}
          />
        )}

        {activeView === 'watchlist' && (
          <WatchlistView
            entries={watchlist}
            collections={collections}
            watchlistMap={watchlistMap}
            onSelectMovie={setDetailMovie}
            onToggleWatchlist={handleToggleWatchlist}
            onToggleWatched={handleToggleWatched}
            onToggleLike={handleToggleLike}
            onToggleDislike={handleToggleDislike}
            onCreateCollection={() => {
              setCollectionSeedMovie(null);
              setCollectionModalOpen(true);
            }}
            onDeleteCollection={handleDeleteCollection}
            onRemoveFromCollection={handleRemoveFromCollection}
            onExplore={() => handleNavigate('discover')}
          />
        )}

        {activeView === 'stats' && (
          <StatsView
            refreshToken={statsVersion}
            onExplore={() => handleNavigate('discover')}
          />
        )}
      </main>

      {/* Modals */}
      <MovieDetailModal
        movie={detailMovie}
        region={activeRegion}
        watchlistMap={watchlistMap}
        collections={collections}
        onClose={() => setDetailMovie(null)}
        onSelectMovie={setDetailMovie}
        onWatchTrailer={(d) => setTrailerMovie(d)}
        onToggleWatchlist={handleToggleWatchlist}
        onToggleWatched={handleToggleWatched}
        onToggleLike={handleToggleLike}
        onToggleDislike={handleToggleDislike}
        onRateMovie={handleRateMovie}
        onSaveNote={handleSaveNote}
        onAddToCollection={handleAddToCollection}
        onCreateCollectionPrompt={(m) => {
          setCollectionSeedMovie(m);
          setCollectionModalOpen(true);
        }}
      />

      <TrailerPlayerModal
        movie={trailerMovie}
        onClose={() => setTrailerMovie(null)}
      />

      <OnboardingModal
        open={onboardingOpen}
        initialPrefs={preferences}
        onComplete={handleSavePreferences}
        onClose={() => setOnboardingOpen(false)}
      />

      <AuthModal
        open={authOpen}
        user={user}
        onClose={() => setAuthOpen(false)}
        onLogin={handleLogin}
        onRegister={handleRegister}
        onLogout={handleLogout}
      />

      <SettingsModal
        open={settingsOpen}
        apiStatus={apiStatus}
        region={activeRegion}
        onRegionChange={handleRegionChange}
        onKeysUpdated={handleKeysUpdated}
        onRedoOnboarding={() => setOnboardingOpen(true)}
        onClose={() => setSettingsOpen(false)}
      />

      <SurpriseMeModal
        open={surpriseOpen}
        moods={apiStatus?.moods || []}
        onClose={() => setSurpriseOpen(false)}
        onSelectMovie={setDetailMovie}
      />

      <CollectionModal
        open={collectionModalOpen}
        seedMovie={collectionSeedMovie}
        onClose={() => setCollectionModalOpen(false)}
        onCreate={handleCreateCollection}
      />

      {/* Toast Notifications */}
      <div className="toast-container" aria-live="polite" aria-atomic="true">
        {toasts.map((t) => (
          <div key={t.id} className="toast">
            {t.message}
          </div>
        ))}
      </div>
    </>
  );
}
