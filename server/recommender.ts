import type { MovieSummary, UserPreferences, WatchlistEntry } from './types.js';
import { MOOD_DEFINITIONS } from './nlpSearch.js';

export interface TasteProfile {
  genreWeights: Map<string, number>;
  languageWeights: Map<string, number>;
  actorWeights: Map<string, number>;
  directorWeights: Map<string, number>;
  dislikedIds: Set<string>;
  watchedIds: Set<string>;
  likedIds: Set<string>;
  watchlistIds: Set<string>;
  seedTitles: string[];
}

export function buildTasteProfile(
  prefs: UserPreferences | null,
  entries: WatchlistEntry[]
): TasteProfile {
  const genreWeights = new Map<string, number>();
  const languageWeights = new Map<string, number>();
  const actorWeights = new Map<string, number>();
  const directorWeights = new Map<string, number>();
  const dislikedIds = new Set<string>();
  const watchedIds = new Set<string>();
  const likedIds = new Set<string>();
  const watchlistIds = new Set<string>();
  const seedTitles: string[] = [];

  const addWeight = (map: Map<string, number>, key: string | null | undefined, delta: number) => {
    if (!key) return;
    const norm = key.trim().toLowerCase();
    if (!norm) return;
    map.set(norm, (map.get(norm) ?? 0) + delta);
  };

  if (prefs) {
    for (const g of prefs.favoriteGenres) addWeight(genreWeights, g, 3.0);
    for (const l of prefs.favoriteLanguages) addWeight(languageWeights, l, 2.5);
    for (const a of prefs.favoriteActors) addWeight(actorWeights, a, 3.5);
    for (const m of prefs.favoriteMovies) {
      seedTitles.push(m.title);
      for (const g of m.genres || []) addWeight(genreWeights, g, 1.5);
    }
  }

  for (const entry of entries) {
    const m = entry.movie;
    if (entry.inWatchlist) watchlistIds.add(entry.movieId);
    if (entry.watched) watchedIds.add(entry.movieId);
    if (entry.liked) likedIds.add(entry.movieId);
    if (entry.disliked) dislikedIds.add(entry.movieId);

    let signal = 0;
    if (entry.liked) signal += 2.2;
    if (entry.disliked) signal -= 3.2;
    if (entry.inWatchlist && !entry.disliked) signal += 0.9;
    if (entry.watched && !entry.disliked) signal += 0.6;
    if (entry.personalRating !== null) {
      if (entry.personalRating >= 8) signal += 2.4;
      else if (entry.personalRating >= 6) signal += 0.8;
      else if (entry.personalRating <= 4) signal -= 2.0;
    }

    if (signal !== 0) {
      for (const g of m.genres || []) addWeight(genreWeights, g, signal);
      addWeight(languageWeights, m.language, signal * 0.7);
      if (m.director) addWeight(directorWeights, m.director, signal * 1.4);
      for (const actor of (m.cast || []).slice(0, 5)) {
        addWeight(actorWeights, actor, signal * 0.8);
      }
    }
  }

  return {
    genreWeights,
    languageWeights,
    actorWeights,
    directorWeights,
    dislikedIds,
    watchedIds,
    likedIds,
    watchlistIds,
    seedTitles,
  };
}

export function inferMoodTags(movie: MovieSummary): string[] {
  const tags: string[] = [];
  const text = `${movie.title} ${movie.overview} ${(movie.genres || []).join(' ')}`.toLowerCase();

  for (const [moodKey, def] of Object.entries(MOOD_DEFINITIONS)) {
    const genreMatch = movie.genreIds?.some((id) => def.genreIds.includes(id));
    const keywordMatch = def.keywords.some((kw) => text.includes(kw));
    const genreNameMatch = (movie.genres || []).some((g) => {
      const gl = g.toLowerCase();
      if (moodKey === 'mind-bending' && (gl.includes('sci') || gl.includes('mystery'))) return true;
      if (moodKey === 'feel-good' && (gl.includes('comedy') || gl.includes('family') || gl.includes('animation'))) return true;
      if (moodKey === 'adrenaline' && gl.includes('action')) return true;
      if (moodKey === 'dark-moody' && (gl.includes('horror') || gl.includes('crime') || gl.includes('thriller'))) return true;
      if (moodKey === 'emotional' && (gl.includes('drama') || gl.includes('romance'))) return true;
      if (moodKey === 'epic-scale' && (gl.includes('adventure') || gl.includes('fantasy') || gl.includes('war'))) return true;
      if (moodKey === 'edge-of-seat' && gl.includes('thriller')) return true;
      return false;
    });

    if (genreMatch || keywordMatch || genreNameMatch) {
      tags.push(moodKey);
    }
  }

  return tags.slice(0, 3);
}

export function scoreMovieForUser(
  movie: MovieSummary,
  profile: TasteProfile
): { score: number; matchPercent: number; reasons: string[] } {
  const reasons: string[] = [];
  let rawScore = 0;

  // Base quality contribution
  if (movie.rating !== null && movie.rating > 0) {
    rawScore += (movie.rating - 5.5) * 1.4;
    if (movie.rating >= 8.0) {
      reasons.push(`Acclaimed ${movie.rating.toFixed(1)} rating`);
    }
  }

  // Genre affinity
  let bestGenre: { name: string; weight: number } | null = null;
  for (const g of movie.genres || []) {
    const w = profile.genreWeights.get(g.toLowerCase()) ?? 0;
    rawScore += w * 1.25;
    if (w > 1.5 && (!bestGenre || w > bestGenre.weight)) {
      bestGenre = { name: g, weight: w };
    }
  }
  if (bestGenre) {
    reasons.push(`Matches your ${bestGenre.name} taste`);
  }

  // Language affinity
  if (movie.language) {
    const lw = profile.languageWeights.get(movie.language.toLowerCase()) ?? 0;
    rawScore += lw * 1.1;
    if (lw > 1.5) {
      reasons.push(`In your preferred language`);
    }
  }

  // Director affinity
  if (movie.director) {
    const dw = profile.directorWeights.get(movie.director.toLowerCase()) ?? 0;
    rawScore += dw * 1.8;
    if (dw > 1.2) {
      reasons.push(`Directed by ${movie.director}`);
    }
  }

  // Actor affinity
  if (movie.cast && movie.cast.length > 0) {
    for (const actor of movie.cast) {
      const aw = profile.actorWeights.get(actor.toLowerCase()) ?? 0;
      if (aw > 0) {
        rawScore += aw * 1.3;
        reasons.push(`Features ${actor}`);
        break;
      }
    }
  }

  // Penalize disliked or already watched slightly for discovery ranking
  if (profile.dislikedIds.has(movie.id)) rawScore -= 15;
  if (profile.watchedIds.has(movie.id)) rawScore -= 3.5;

  // Popularity mild tie-breaker
  rawScore += Math.min(2.0, Math.log10(Math.max(1, movie.popularity)) * 0.45);

  // Normalize to pleasant 58..99% match score
  const normalized = 68 + Math.tanh(rawScore / 10.5) * 30;
  const matchPercent = Math.max(42, Math.min(99, Math.round(normalized)));

  if (reasons.length === 0) {
    if (movie.genres?.length) {
      reasons.push(`Popular ${movie.genres[0]} pick`);
    } else {
      reasons.push('Trending now');
    }
  }

  return { score: rawScore, matchPercent, reasons: reasons.slice(0, 2) };
}

export function personalizeMovies(
  movies: MovieSummary[],
  prefs: UserPreferences | null,
  entries: WatchlistEntry[],
  sortByTaste = false
): MovieSummary[] {
  const profile = buildTasteProfile(prefs, entries);
  const scored = movies.map((m) => {
    const { score, matchPercent, reasons } = scoreMovieForUser(m, profile);
    return {
      movie: {
        ...m,
        matchScore: matchPercent,
        matchReasons: reasons,
        moodTags: m.moodTags?.length ? m.moodTags : inferMoodTags(m),
      },
      score,
    };
  });

  if (sortByTaste) {
    scored.sort((a, b) => b.score - a.score);
  }

  return scored.map((s) => s.movie);
}

export function pickSurpriseMovie(
  candidates: MovieSummary[],
  prefs: UserPreferences | null,
  entries: WatchlistEntry[],
  mood?: string
): MovieSummary | null {
  const profile = buildTasteProfile(prefs, entries);
  let pool = candidates.filter((m) => !profile.dislikedIds.has(m.id) && !profile.watchedIds.has(m.id));
  if (pool.length === 0) pool = candidates.filter((m) => !profile.dislikedIds.has(m.id));
  if (pool.length === 0) pool = candidates;
  if (pool.length === 0) return null;

  if (mood && MOOD_DEFINITIONS[mood]) {
    const moodDef = MOOD_DEFINITIONS[mood];
    const moodPool = pool.filter(
      (m) =>
        m.moodTags?.includes(mood) ||
        m.genreIds?.some((id) => moodDef.genreIds.includes(id)) ||
        inferMoodTags(m).includes(mood)
    );
    if (moodPool.length >= 3) pool = moodPool;
  }

  // Weighted random pick among top 12 scored movies so it stays fresh yet smart
  const personalized = personalizeMovies(pool, prefs, entries, true);
  const topSlice = personalized.slice(0, Math.min(12, personalized.length));
  const weights = topSlice.map((m, idx) => Math.max(1, (m.matchScore ?? 70) - 55) * (topSlice.length - idx * 0.4));
  const totalWeight = weights.reduce((sum, w) => sum + w, 0);
  let r = Math.random() * totalWeight;
  for (let i = 0; i < topSlice.length; i++) {
    r -= weights[i];
    if (r <= 0) return topSlice[i];
  }
  return topSlice[0];
}
