import 'dotenv/config';
import express from 'express';
import cookieParser from 'cookie-parser';
import crypto from 'node:crypto';
import path from 'node:path';
import fs from 'node:fs';
import zlib from 'node:zlib';
import {
  clearMemoryCache,
  db,
  deleteSetting,
  getDatabasePath,
  getSetting,
  pruneExpiredCache,
  setSetting,
} from './db.js';
import {
  attachOptionalUser,
  clearSessionCookie,
  ensureUser,
  hashPassword,
  migrateGuestData,
  setSessionCookie,
  verifyPassword,
  type AuthenticatedRequest,
} from './auth.js';
import {
  discoverAndSearch,
  getApiStatus,
  getHomeFeed,
  getMovieDetails,
  getOnboardingActors,
  warmHomeFeedCache,
} from './movieService.js';
import { MOOD_DEFINITIONS } from './nlpSearch.js';
import { personalizeMovies, pickSurpriseMovie } from './recommender.js';
import type {
  CollectionRecord,
  MovieSummary,
  UserPreferences,
  ViewingStats,
  WatchlistEntry,
} from './types.js';

const app = express();
const PORT = Number.parseInt(process.env.PORT || '3001', 10);
const DEFAULT_REGION = (process.env.DEFAULT_REGION || 'IN').toUpperCase();

// Zero-dependency gzip compression middleware for faster API & asset loads
app.use((req, res, next) => {
  const accept = String(req.headers['accept-encoding'] || '');
  if (!accept.includes('gzip') || req.path.includes('favicon')) {
    next();
    return;
  }
  const origJson = res.json.bind(res);
  res.json = ((body: unknown) => {
    const raw = Buffer.from(JSON.stringify(body), 'utf8');
    if (raw.length < 1024) {
      return origJson(body);
    }
    zlib.gzip(raw, (err, compressed) => {
      if (err) {
        origJson(body);
        return;
      }
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.setHeader('Content-Encoding', 'gzip');
      res.setHeader('Vary', 'Accept-Encoding');
      res.setHeader('Content-Length', String(compressed.length));
      res.end(compressed);
    });
    return res;
  }) as typeof res.json;
  next();
});

app.use(express.json({ limit: '2mb' }));
app.use(cookieParser());
app.use(attachOptionalUser);

// Clean expired cache entries on startup
pruneExpiredCache();

/* ======================== HELPERS ======================== */

function getUserPreferences(userId: string, fallbackRegion = DEFAULT_REGION): UserPreferences {
  const row = db
    .prepare('SELECT * FROM user_preferences WHERE user_id = ?')
    .get(userId) as
    | {
        user_id: string;
        onboarding_completed: number;
        favorite_genres: string;
        favorite_languages: string;
        favorite_actors: string;
        favorite_movies: string;
        region: string;
        updated_at: string;
      }
    | undefined;

  if (!row) {
    return {
      userId,
      onboardingCompleted: false,
      favoriteGenres: [],
      favoriteLanguages: [],
      favoriteActors: [],
      favoriteMovies: [],
      region: fallbackRegion,
      updatedAt: new Date().toISOString(),
    };
  }

  return {
    userId: row.user_id,
    onboardingCompleted: Boolean(row.onboarding_completed),
    favoriteGenres: JSON.parse(row.favorite_genres || '[]'),
    favoriteLanguages: JSON.parse(row.favorite_languages || '[]'),
    favoriteActors: JSON.parse(row.favorite_actors || '[]'),
    favoriteMovies: JSON.parse(row.favorite_movies || '[]'),
    region: row.region || fallbackRegion,
    updatedAt: row.updated_at,
  };
}

function getWatchlistEntries(userId: string): WatchlistEntry[] {
  const rows = db
    .prepare('SELECT * FROM watchlist_items WHERE user_id = ? ORDER BY updated_at DESC')
    .all(userId) as Array<{
    user_id: string;
    movie_id: string;
    movie_json: string;
    in_watchlist: number;
    watched: number;
    liked: number;
    disliked: number;
    personal_rating: number | null;
    review_note: string | null;
    watched_at: string | null;
    updated_at: string;
  }>;

  return rows.map((r) => ({
    userId: r.user_id,
    movieId: r.movie_id,
    movie: JSON.parse(r.movie_json) as MovieSummary,
    inWatchlist: Boolean(r.in_watchlist),
    watched: Boolean(r.watched),
    liked: Boolean(r.liked),
    disliked: Boolean(r.disliked),
    personalRating: r.personal_rating,
    reviewNote: r.review_note,
    watchedAt: r.watched_at,
    updatedAt: r.updated_at,
  }));
}

function getCollections(userId: string): CollectionRecord[] {
  const cols = db
    .prepare('SELECT * FROM collections WHERE user_id = ? ORDER BY updated_at DESC')
    .all(userId) as Array<{
    id: string;
    user_id: string;
    name: string;
    description: string;
    accent_color: string;
    created_at: string;
    updated_at: string;
  }>;

  const moviesStmt = db.prepare(
    'SELECT movie_json FROM collection_movies WHERE collection_id = ? ORDER BY added_at DESC'
  );

  return cols.map((c) => {
    const movieRows = moviesStmt.all(c.id) as Array<{ movie_json: string }>;
    return {
      id: c.id,
      userId: c.user_id,
      name: c.name,
      description: c.description,
      accentColor: c.accent_color,
      createdAt: c.created_at,
      updatedAt: c.updated_at,
      movies: movieRows.map((m) => JSON.parse(m.movie_json) as MovieSummary),
    };
  });
}

function computeStats(entries: WatchlistEntry[], collectionsCount: number): ViewingStats {
  const watchedEntries = entries.filter((e) => e.watched);
  const ratedEntries = entries.filter((e) => e.personalRating !== null);
  const ratingSum = ratedEntries.reduce((acc, e) => acc + (e.personalRating ?? 0), 0);
  const averagePersonalRating = ratedEntries.length
    ? Number((ratingSum / ratedEntries.length).toFixed(1))
    : null;

  const totalMinutes = watchedEntries.reduce(
    (acc, e) => acc + (e.movie.runtime && e.movie.runtime > 0 ? e.movie.runtime : 112),
    0
  );

  const genreMap = new Map<string, number>();
  const langMap = new Map<string, number>();
  const dirMap = new Map<string, number>();
  const decMap = new Map<string, number>();
  const monthMap = new Map<string, number>();

  const langLabels: Record<string, string> = {
    en: 'English',
    hi: 'Hindi',
    ko: 'Korean',
    ja: 'Japanese',
    ta: 'Tamil',
    te: 'Telugu',
    ml: 'Malayalam',
    fr: 'French',
    es: 'Spanish',
    de: 'German',
    it: 'Italian',
    zh: 'Chinese',
    pt: 'Portuguese',
  };

  const activePool = watchedEntries.length > 0 ? watchedEntries : entries.filter((e) => e.inWatchlist || e.liked);

  for (const e of activePool) {
    for (const g of e.movie.genres || []) {
      genreMap.set(g, (genreMap.get(g) ?? 0) + 1);
    }
    const langCode = (e.movie.language || 'en').toLowerCase();
    langMap.set(langCode, (langMap.get(langCode) ?? 0) + 1);

    if (e.movie.director) {
      dirMap.set(e.movie.director, (dirMap.get(e.movie.director) ?? 0) + 1);
    }
    if (e.movie.year) {
      const dec = `${Math.floor(e.movie.year / 10) * 10}s`;
      decMap.set(dec, (decMap.get(dec) ?? 0) + 1);
    }
    const dateRef = e.watchedAt || e.updatedAt;
    if (dateRef) {
      const monthKey = dateRef.slice(0, 7); // YYYY-MM
      monthMap.set(monthKey, (monthMap.get(monthKey) ?? 0) + 1);
    }
  }

  const totalGenreCount = Array.from(genreMap.values()).reduce((s, c) => s + c, 0) || 1;
  const favoriteGenres = Array.from(genreMap.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 8)
    .map(([genre, count]) => ({
      genre,
      count,
      percentage: Math.round((count / totalGenreCount) * 100),
    }));

  const languageBreakdown = Array.from(langMap.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 6)
    .map(([code, count]) => ({
      code,
      language: langLabels[code] || code.toUpperCase(),
      count,
    }));

  const ratingDistribution = Array.from({ length: 10 }, (_, idx) => {
    const rating = idx + 1;
    return {
      rating,
      count: ratedEntries.filter((e) => e.personalRating === rating).length,
    };
  });

  // Last 6 months timeline
  const now = new Date();
  const monthlyActivity: Array<{ month: string; count: number }> = [];
  for (let i = 5; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    const label = d.toLocaleString('en-US', { month: 'short' });
    monthlyActivity.push({ month: label, count: monthMap.get(key) ?? 0 });
  }

  const topDirectors = Array.from(dirMap.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
    .map(([name, count]) => ({ name, count }));

  const decadeBreakdown = Array.from(decMap.entries())
    .sort((a, b) => b[0].localeCompare(a[0]))
    .slice(0, 6)
    .map(([decade, count]) => ({ decade, count }));

  return {
    totalWatchlist: entries.filter((e) => e.inWatchlist).length,
    totalWatched: watchedEntries.length,
    totalLiked: entries.filter((e) => e.liked).length,
    totalDisliked: entries.filter((e) => e.disliked).length,
    totalRated: ratedEntries.length,
    averagePersonalRating,
    totalHoursWatched: Number((totalMinutes / 60).toFixed(1)),
    favoriteGenres,
    languageBreakdown,
    ratingDistribution,
    monthlyActivity,
    topDirectors,
    collectionsCount,
    decadeBreakdown,
  };
}

/* ======================== STATUS & META ======================== */

app.get('/api/status', (req: AuthenticatedRequest, res) => {
  const user = req.user;
  const prefs = user ? getUserPreferences(user.id) : null;
  const status = getApiStatus(prefs?.region || user?.region || DEFAULT_REGION);
  res.json({
    ...status,
    moods: Object.entries(MOOD_DEFINITIONS).map(([id, def]) => ({
      id,
      label: def.label,
      description: def.description,
      color: def.color,
    })),
    dbPath: path.basename(getDatabasePath()),
  });
});

app.post('/api/settings/keys', (req: AuthenticatedRequest, res) => {
  const { tmdbApiKey, tmdbReadToken, omdbApiKey, youtubeApiKey, clearKeys } = req.body || {};

  if (clearKeys) {
    deleteSetting('TMDB_API_KEY');
    deleteSetting('TMDB_READ_TOKEN');
    deleteSetting('OMDB_API_KEY');
    deleteSetting('YOUTUBE_API_KEY');
  } else {
    if (typeof tmdbApiKey === 'string') {
      if (tmdbApiKey.trim()) setSetting('TMDB_API_KEY', tmdbApiKey.trim());
      else deleteSetting('TMDB_API_KEY');
    }
    if (typeof tmdbReadToken === 'string') {
      if (tmdbReadToken.trim()) setSetting('TMDB_READ_TOKEN', tmdbReadToken.trim());
      else deleteSetting('TMDB_READ_TOKEN');
    }
    if (typeof omdbApiKey === 'string') {
      if (omdbApiKey.trim()) setSetting('OMDB_API_KEY', omdbApiKey.trim());
      else deleteSetting('OMDB_API_KEY');
    }
    if (typeof youtubeApiKey === 'string') {
      if (youtubeApiKey.trim()) setSetting('YOUTUBE_API_KEY', youtubeApiKey.trim());
      else deleteSetting('YOUTUBE_API_KEY');
    }
  }

  // Clear cached responses when API keys change
  db.prepare('DELETE FROM api_cache').run();
  clearMemoryCache();

  const region = req.user ? getUserPreferences(req.user.id).region : DEFAULT_REGION;
  res.json(getApiStatus(region));
});

app.get('/api/settings/keys', (_req, res) => {
  const mask = (v: string | null) =>
    v ? `${v.slice(0, 4)}••••${v.slice(-3)}` : '';
  res.json({
    tmdbApiKey: mask(getSetting('TMDB_API_KEY') || process.env.TMDB_API_KEY || null),
    tmdbReadToken: mask(getSetting('TMDB_READ_TOKEN') || process.env.TMDB_READ_TOKEN || null),
    omdbApiKey: mask(getSetting('OMDB_API_KEY') || process.env.OMDB_API_KEY || null),
    youtubeApiKey: mask(getSetting('YOUTUBE_API_KEY') || process.env.YOUTUBE_API_KEY || null),
  });
});

/* ======================== AUTH ROUTES ======================== */

app.get('/api/auth/me', (req: AuthenticatedRequest, res) => {
  const user = ensureUser(req, res, DEFAULT_REGION);
  const preferences = getUserPreferences(user.id, user.region);
  const watchlist = getWatchlistEntries(user.id);
  const collections = getCollections(user.id);
  res.json({ user, preferences, watchlist, collections });
});

app.post('/api/auth/register', (req: AuthenticatedRequest, res) => {
  const { email, password, displayName } = req.body || {};
  const cleanEmail = String(email || '').trim().toLowerCase();
  const cleanName = String(displayName || '').trim() || cleanEmail.split('@')[0] || 'Movie Lover';
  const rawPass = String(password || '');

  if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
    res.status(400).json({ error: 'Please enter a valid email address.' });
    return;
  }
  if (rawPass.length < 6) {
    res.status(400).json({ error: 'Password must be at least 6 characters.' });
    return;
  }

  const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(cleanEmail) as
    | { id: string }
    | undefined;
  if (existing) {
    res.status(409).json({ error: 'An account with this email already exists.' });
    return;
  }

  const { hash, salt } = hashPassword(rawPass);
  const now = new Date().toISOString();
  const id = `usr_${crypto.randomUUID()}`;
  const region = req.user?.region || DEFAULT_REGION;

  db.prepare(
    `INSERT INTO users (id, email, password_hash, password_salt, display_name, is_guest, region, created_at)
     VALUES (?, ?, ?, ?, ?, 0, ?, ?)`
  ).run(id, cleanEmail, hash, salt, cleanName, region, now);

  db.prepare(
    `INSERT INTO user_preferences (user_id, onboarding_completed, favorite_genres, favorite_languages, favorite_actors, favorite_movies, region, updated_at)
     VALUES (?, 0, '[]', '[]', '[]', '[]', ?, ?)`
  ).run(id, region, now);

  // Seamlessly migrate guest watchlist/preferences into the newly created account
  if (req.user?.isGuest) {
    migrateGuestData(req.user.id, id);
  }

  const user = { id, email: cleanEmail, displayName: cleanName, isGuest: false, region, createdAt: now };
  setSessionCookie(res, user);

  res.status(201).json({
    user,
    preferences: getUserPreferences(id, region),
    watchlist: getWatchlistEntries(id),
    collections: getCollections(id),
  });
});

app.post('/api/auth/login', (req: AuthenticatedRequest, res) => {
  const { email, password } = req.body || {};
  const cleanEmail = String(email || '').trim().toLowerCase();
  const rawPass = String(password || '');

  const row = db
    .prepare('SELECT * FROM users WHERE email = ?')
    .get(cleanEmail) as
    | {
        id: string;
        email: string;
        password_hash: string;
        password_salt: string;
        display_name: string;
        is_guest: number;
        region: string;
        created_at: string;
      }
    | undefined;

  if (!row || !row.password_hash || !row.password_salt) {
    res.status(401).json({ error: 'Invalid email or password.' });
    return;
  }

  if (!verifyPassword(rawPass, row.password_salt, row.password_hash)) {
    res.status(401).json({ error: 'Invalid email or password.' });
    return;
  }

  if (req.user?.isGuest) {
    migrateGuestData(req.user.id, row.id);
  }

  const user = {
    id: row.id,
    email: row.email,
    displayName: row.display_name,
    isGuest: false,
    region: row.region,
    createdAt: row.created_at,
  };
  setSessionCookie(res, user);

  res.json({
    user,
    preferences: getUserPreferences(user.id, user.region),
    watchlist: getWatchlistEntries(user.id),
    collections: getCollections(user.id),
  });
});

app.post('/api/auth/logout', (_req, res) => {
  clearSessionCookie(res);
  res.json({ ok: true });
});

/* ======================== PREFERENCES & ONBOARDING ======================== */

app.put('/api/preferences', (req: AuthenticatedRequest, res) => {
  const user = ensureUser(req, res, DEFAULT_REGION);
  const current = getUserPreferences(user.id, user.region);
  const body = req.body || {};
  const now = new Date().toISOString();

  const updated: UserPreferences = {
    userId: user.id,
    onboardingCompleted:
      typeof body.onboardingCompleted === 'boolean'
        ? body.onboardingCompleted
        : current.onboardingCompleted,
    favoriteGenres: Array.isArray(body.favoriteGenres)
      ? body.favoriteGenres.map(String)
      : current.favoriteGenres,
    favoriteLanguages: Array.isArray(body.favoriteLanguages)
      ? body.favoriteLanguages.map(String)
      : current.favoriteLanguages,
    favoriteActors: Array.isArray(body.favoriteActors)
      ? body.favoriteActors.map(String)
      : current.favoriteActors,
    favoriteMovies: Array.isArray(body.favoriteMovies)
      ? body.favoriteMovies
      : current.favoriteMovies,
    region: typeof body.region === 'string' && body.region.length === 2
      ? body.region.toUpperCase()
      : current.region,
    updatedAt: now,
  };

  db.prepare(
    `INSERT INTO user_preferences (user_id, onboarding_completed, favorite_genres, favorite_languages, favorite_actors, favorite_movies, region, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(user_id) DO UPDATE SET
       onboarding_completed = excluded.onboarding_completed,
       favorite_genres = excluded.favorite_genres,
       favorite_languages = excluded.favorite_languages,
       favorite_actors = excluded.favorite_actors,
       favorite_movies = excluded.favorite_movies,
       region = excluded.region,
       updated_at = excluded.updated_at`
  ).run(
    user.id,
    updated.onboardingCompleted ? 1 : 0,
    JSON.stringify(updated.favoriteGenres),
    JSON.stringify(updated.favoriteLanguages),
    JSON.stringify(updated.favoriteActors),
    JSON.stringify(updated.favoriteMovies),
    updated.region,
    now
  );

  db.prepare('UPDATE users SET region = ? WHERE id = ?').run(updated.region, user.id);

  res.json(updated);
});

app.get('/api/onboarding/actors', async (req: AuthenticatedRequest, res) => {
  const user = ensureUser(req, res, DEFAULT_REGION);
  const prefs = getUserPreferences(user.id, user.region);
  const actors = await getOnboardingActors(prefs.region);
  res.json({ actors });
});

/* ======================== MOVIES & DISCOVERY ======================== */

app.get('/api/movies/home', async (req: AuthenticatedRequest, res) => {
  try {
    const user = ensureUser(req, res, DEFAULT_REGION);
    const prefs = getUserPreferences(user.id, user.region);
    const entries = getWatchlistEntries(user.id);
    const region = (typeof req.query.region === 'string' && req.query.region.toUpperCase()) || prefs.region || DEFAULT_REGION;

    const feed = await getHomeFeed(region, prefs.favoriteGenres);

    const allCandidates = [
      ...feed.trending,
      ...feed.nowPlaying,
      ...feed.topRated,
      ...feed.worldCinema,
    ];
    const uniqueMap = new Map<string, MovieSummary>();
    for (const m of allCandidates) uniqueMap.set(m.id, m);

    const forYou = personalizeMovies(Array.from(uniqueMap.values()), prefs, entries, true).slice(0, 20);
    const hero = personalizeMovies(feed.hero, prefs, entries, false);

    res.setHeader('Cache-Control', 'private, max-age=120, stale-while-revalidate=600');
    res.json({
      mode: feed.mode,
      region: feed.region,
      regionLabel: feed.regionLabel,
      hero,
      regionalHits: personalizeMovies(feed.regionalHits, prefs, entries, false),
      internationalPicks: personalizeMovies(feed.internationalPicks, prefs, entries, false),
      forYou,
      trending: personalizeMovies(feed.trending, prefs, entries, false),
      nowPlaying: personalizeMovies(feed.nowPlaying, prefs, entries, false),
      upcoming: personalizeMovies(feed.upcoming, prefs, entries, false),
      topRated: personalizeMovies(feed.topRated, prefs, entries, false),
      worldCinema: personalizeMovies(feed.worldCinema, prefs, entries, false),
    });
  } catch (err) {
    console.error('Home feed error:', err);
    res.status(502).json({ error: 'Unable to fetch live movies right now. Please try again.' });
  }
});

app.get('/api/movies/discover', async (req: AuthenticatedRequest, res) => {
  try {
    const user = ensureUser(req, res, DEFAULT_REGION);
    const prefs = getUserPreferences(user.id, user.region);
    const entries = getWatchlistEntries(user.id);
    const region = (typeof req.query.region === 'string' && req.query.region.toUpperCase()) || prefs.region || DEFAULT_REGION;

    const parseNum = (v: unknown) => {
      if (typeof v !== 'string' || !v.trim()) return undefined;
      const n = Number(v);
      return Number.isFinite(n) ? n : undefined;
    };

    const result = await discoverAndSearch(
      {
        query: typeof req.query.q === 'string' ? req.query.q : undefined,
        genre: typeof req.query.genre === 'string' ? req.query.genre : undefined,
        language: typeof req.query.language === 'string' ? req.query.language : undefined,
        mood: typeof req.query.mood === 'string' ? req.query.mood : undefined,
        yearFrom: parseNum(req.query.yearFrom),
        yearTo: parseNum(req.query.yearTo),
        minRating: parseNum(req.query.minRating),
        sortBy: typeof req.query.sortBy === 'string' ? req.query.sortBy : undefined,
        page: parseNum(req.query.page) ?? 1,
      },
      region
    );

    const shouldSortByTaste =
      (!req.query.sortBy || req.query.sortBy === 'match') && !req.query.q;

    res.json({
      ...result,
      movies: personalizeMovies(result.movies, prefs, entries, shouldSortByTaste),
    });
  } catch (err) {
    console.error('Discover error:', err);
    res.status(502).json({ error: 'Live movie search failed. Please retry.' });
  }
});

app.get('/api/movies/surprise', async (req: AuthenticatedRequest, res) => {
  try {
    const user = ensureUser(req, res, DEFAULT_REGION);
    const prefs = getUserPreferences(user.id, user.region);
    const entries = getWatchlistEntries(user.id);
    const mood = typeof req.query.mood === 'string' ? req.query.mood : undefined;

    const [feed, moodSearch] = await Promise.all([
      getHomeFeed(prefs.region, prefs.favoriteGenres),
      mood ? discoverAndSearch({ mood }, prefs.region) : Promise.resolve(null),
    ]);

    const pool = [
      ...(moodSearch?.movies || []),
      ...feed.trending,
      ...feed.topRated,
      ...feed.worldCinema,
    ];
    const picked = pickSurpriseMovie(pool, prefs, entries, mood);
    if (!picked) {
      res.status(404).json({ error: 'No surprise movie candidates available right now.' });
      return;
    }

    // Fetch enriched detail for instant trailer & IMDb rating
    try {
      const detail = await getMovieDetails(picked.id, prefs.region);
      res.json({
        movie: {
          ...detail,
          matchScore: picked.matchScore,
          matchReasons: picked.matchReasons,
        },
      });
    } catch {
      res.json({ movie: picked });
    }
  } catch (err) {
    console.error('Surprise error:', err);
    res.status(502).json({ error: 'Could not pick a surprise movie right now.' });
  }
});

function paramStr(val: string | string[] | undefined): string {
  return Array.isArray(val) ? val[0] || '' : val || '';
}

app.get('/api/movies/:id', async (req: AuthenticatedRequest, res) => {
  try {
    const user = ensureUser(req, res, DEFAULT_REGION);
    const prefs = getUserPreferences(user.id, user.region);
    const entries = getWatchlistEntries(user.id);
    const movieId = decodeURIComponent(paramStr(req.params.id));
    const region =
      (typeof req.query.region === 'string' && req.query.region.toUpperCase()) ||
      prefs.region ||
      DEFAULT_REGION;

    const detail = await getMovieDetails(movieId, region);
    const [personalizedSelf] = personalizeMovies([detail], prefs, entries, false);
    const personalizedSimilar = personalizeMovies(detail.similar || [], prefs, entries, false);

    res.json({
      ...detail,
      matchScore: personalizedSelf?.matchScore,
      matchReasons: personalizedSelf?.matchReasons,
      similar: personalizedSimilar,
    });
  } catch (err) {
    console.error('Detail error:', err);
    res.status(404).json({ error: 'Could not load movie details.' });
  }
});

/* ======================== WATCHLIST & INTERACTIONS ======================== */

app.get('/api/watchlist', (req: AuthenticatedRequest, res) => {
  const user = ensureUser(req, res, DEFAULT_REGION);
  res.json({ items: getWatchlistEntries(user.id) });
});

app.put('/api/watchlist/:movieId', (req: AuthenticatedRequest, res) => {
  const user = ensureUser(req, res, DEFAULT_REGION);
  const movieId = decodeURIComponent(paramStr(req.params.movieId));
  const body = req.body || {};
  const movie = body.movie as MovieSummary | undefined;

  const existing = db
    .prepare('SELECT * FROM watchlist_items WHERE user_id = ? AND movie_id = ?')
    .get(user.id, movieId) as
    | {
        movie_json: string;
        in_watchlist: number;
        watched: number;
        liked: number;
        disliked: number;
        personal_rating: number | null;
        review_note: string | null;
        watched_at: string | null;
      }
    | undefined;

  if (!existing && !movie) {
    res.status(400).json({ error: 'Movie payload is required for new watchlist entries.' });
    return;
  }

  const now = new Date().toISOString();
  const nextInWatchlist =
    typeof body.inWatchlist === 'boolean' ? (body.inWatchlist ? 1 : 0) : existing?.in_watchlist ?? 0;
  const nextWatched =
    typeof body.watched === 'boolean' ? (body.watched ? 1 : 0) : existing?.watched ?? 0;
  let nextLiked =
    typeof body.liked === 'boolean' ? (body.liked ? 1 : 0) : existing?.liked ?? 0;
  let nextDisliked =
    typeof body.disliked === 'boolean' ? (body.disliked ? 1 : 0) : existing?.disliked ?? 0;

  // Enforce mutual exclusivity between like and dislike
  if (body.liked === true) nextDisliked = 0;
  if (body.disliked === true) nextLiked = 0;

  const nextRating =
    body.personalRating === null
      ? null
      : typeof body.personalRating === 'number'
        ? Math.max(1, Math.min(10, Math.round(body.personalRating)))
        : existing?.personal_rating ?? null;

  const nextNote =
    body.reviewNote === null
      ? null
      : typeof body.reviewNote === 'string'
        ? body.reviewNote.slice(0, 600)
        : existing?.review_note ?? null;

  const watchedAt =
    nextWatched === 1
      ? existing?.watched_at || now
      : null;

  const movieJson = JSON.stringify(movie || JSON.parse(existing!.movie_json));

  // If every flag is cleared, delete the row cleanly
  if (
    nextInWatchlist === 0 &&
    nextWatched === 0 &&
    nextLiked === 0 &&
    nextDisliked === 0 &&
    nextRating === null &&
    !nextNote
  ) {
    db.prepare('DELETE FROM watchlist_items WHERE user_id = ? AND movie_id = ?').run(user.id, movieId);
    res.json({ removed: true, movieId, items: getWatchlistEntries(user.id) });
    return;
  }

  db.prepare(
    `INSERT INTO watchlist_items
      (user_id, movie_id, movie_json, in_watchlist, watched, liked, disliked, personal_rating, review_note, watched_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(user_id, movie_id) DO UPDATE SET
       movie_json = excluded.movie_json,
       in_watchlist = excluded.in_watchlist,
       watched = excluded.watched,
       liked = excluded.liked,
       disliked = excluded.disliked,
       personal_rating = excluded.personal_rating,
       review_note = excluded.review_note,
       watched_at = excluded.watched_at,
       updated_at = excluded.updated_at`
  ).run(
    user.id,
    movieId,
    movieJson,
    nextInWatchlist,
    nextWatched,
    nextLiked,
    nextDisliked,
    nextRating,
    nextNote,
    watchedAt,
    now
  );

  // Record history event
  if (body.watched === true && !existing?.watched) {
    db.prepare(
      'INSERT INTO watch_history (user_id, movie_id, event_type, movie_json, created_at) VALUES (?, ?, ?, ?, ?)'
    ).run(user.id, movieId, 'watched', movieJson, now);
  }

  res.json({
    entry: {
      userId: user.id,
      movieId,
      movie: JSON.parse(movieJson),
      inWatchlist: Boolean(nextInWatchlist),
      watched: Boolean(nextWatched),
      liked: Boolean(nextLiked),
      disliked: Boolean(nextDisliked),
      personalRating: nextRating,
      reviewNote: nextNote,
      watchedAt,
      updatedAt: now,
    },
    items: getWatchlistEntries(user.id),
  });
});

/* ======================== CUSTOM COLLECTIONS ======================== */

app.get('/api/collections', (req: AuthenticatedRequest, res) => {
  const user = ensureUser(req, res, DEFAULT_REGION);
  res.json({ collections: getCollections(user.id) });
});

app.post('/api/collections', (req: AuthenticatedRequest, res) => {
  const user = ensureUser(req, res, DEFAULT_REGION);
  const { name, description, accentColor } = req.body || {};
  const cleanName = String(name || '').trim();
  if (!cleanName) {
    res.status(400).json({ error: 'Collection name is required.' });
    return;
  }

  const id = `col_${crypto.randomUUID()}`;
  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO collections (id, user_id, name, description, accent_color, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  ).run(id, user.id, cleanName.slice(0, 60), String(description || '').slice(0, 220), String(accentColor || '#E8B95B'), now, now);

  res.status(201).json({ collections: getCollections(user.id), createdId: id });
});

app.delete('/api/collections/:id', (req: AuthenticatedRequest, res) => {
  const user = ensureUser(req, res, DEFAULT_REGION);
  db.prepare('DELETE FROM collections WHERE id = ? AND user_id = ?').run(paramStr(req.params.id), user.id);
  res.json({ collections: getCollections(user.id) });
});

app.post('/api/collections/:id/movies', (req: AuthenticatedRequest, res) => {
  const user = ensureUser(req, res, DEFAULT_REGION);
  const col = db
    .prepare('SELECT id FROM collections WHERE id = ? AND user_id = ?')
    .get(paramStr(req.params.id), user.id) as { id: string } | undefined;
  if (!col) {
    res.status(404).json({ error: 'Collection not found.' });
    return;
  }
  const movie = req.body?.movie as MovieSummary | undefined;
  if (!movie?.id) {
    res.status(400).json({ error: 'Movie object is required.' });
    return;
  }

  const now = new Date().toISOString();
  db.prepare(
    `INSERT OR REPLACE INTO collection_movies (collection_id, movie_id, movie_json, added_at)
     VALUES (?, ?, ?, ?)`
  ).run(col.id, movie.id, JSON.stringify(movie), now);
  db.prepare('UPDATE collections SET updated_at = ? WHERE id = ?').run(now, col.id);

  res.json({ collections: getCollections(user.id) });
});

app.delete('/api/collections/:id/movies/:movieId', (req: AuthenticatedRequest, res) => {
  const user = ensureUser(req, res, DEFAULT_REGION);
  const col = db
    .prepare('SELECT id FROM collections WHERE id = ? AND user_id = ?')
    .get(paramStr(req.params.id), user.id) as { id: string } | undefined;
  if (!col) {
    res.status(404).json({ error: 'Collection not found.' });
    return;
  }
  db.prepare('DELETE FROM collection_movies WHERE collection_id = ? AND movie_id = ?').run(
    col.id,
    decodeURIComponent(paramStr(req.params.movieId))
  );
  res.json({ collections: getCollections(user.id) });
});

/* ======================== STATS ======================== */

app.get('/api/stats', (req: AuthenticatedRequest, res) => {
  const user = ensureUser(req, res, DEFAULT_REGION);
  const entries = getWatchlistEntries(user.id);
  const collections = getCollections(user.id);
  res.json(computeStats(entries, collections.length));
});

/* ======================== STATIC PROD SERVING ======================== */

const distDir = path.resolve(process.cwd(), 'dist');
if (fs.existsSync(distDir)) {
  app.use(
    express.static(distDir, {
      maxAge: '7d',
      immutable: true,
      index: false,
    })
  );
  app.get(/^(?!\/api).*/, (_req, res) => {
    res.setHeader('Cache-Control', 'no-cache');
    res.sendFile(path.join(distDir, 'index.html'));
  });
}

app.listen(PORT, () => {
  const status = getApiStatus(DEFAULT_REGION);
  console.log(`\n🎬 WatchIQ API Server running at http://localhost:${PORT}`);
  console.log(`   Database : SQLite (${getDatabasePath()})`);
  console.log(`   Region   : ${DEFAULT_REGION} (India priority default)`);
  console.log(`   Live Mode: ${status.mode.toUpperCase()} — ${status.message}\n`);
  // Pre-warm default regional feed in the background so first visit is instant
  warmHomeFeedCache(DEFAULT_REGION);
});
