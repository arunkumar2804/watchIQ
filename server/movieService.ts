import { getCache, getCacheWithStale, getDbInfo, getSetting, setCache } from './db.js';
import {
  GENRE_ID_TO_NAME,
  GENRE_MAP,
  MOOD_DEFINITIONS,
  parseNaturalLanguageQuery,
} from './nlpSearch.js';
import type {
  ApiStatus,
  CastMember,
  DiscoveryFilters,
  MovieDetail,
  MovieSummary,
  ParsedSearchQuery,
  TrailerInfo,
  WatchAvailability,
  WatchProviderItem,
} from './types.js';
import { inferMoodTags } from './recommender.js';

const TMDB_BASE = 'https://api.themoviedb.org/3';
const TMDB_IMG = 'https://image.tmdb.org/t/p';
const DEFAULT_TTL = 1000 * 60 * 30; // 30 minutes
const DETAIL_TTL = 1000 * 60 * 60 * 6; // 6 hours
const OMDB_TTL = 1000 * 60 * 60 * 24; // 24 hours

async function getApiKeys() {
  const [dbTmdb, dbToken, dbOmdb, dbYt] = await Promise.all([
    getSetting('TMDB_API_KEY'),
    getSetting('TMDB_READ_TOKEN'),
    getSetting('OMDB_API_KEY'),
    getSetting('YOUTUBE_API_KEY'),
  ]);
  const tmdbApiKey = dbTmdb || process.env.TMDB_API_KEY?.trim() || '';
  const tmdbReadToken = dbToken || process.env.TMDB_READ_TOKEN?.trim() || '';
  const omdbApiKey = dbOmdb || process.env.OMDB_API_KEY?.trim() || '';
  const youtubeApiKey = dbYt || process.env.YOUTUBE_API_KEY?.trim() || '';
  return { tmdbApiKey, tmdbReadToken, omdbApiKey, youtubeApiKey };
}

export async function getApiStatus(region = 'IN'): Promise<ApiStatus> {
  const { tmdbApiKey, tmdbReadToken, omdbApiKey, youtubeApiKey } = await getApiKeys();
  const tmdbConfigured = Boolean(tmdbApiKey || tmdbReadToken);
  const omdbConfigured = Boolean(omdbApiKey);
  const youtubeConfigured = Boolean(youtubeApiKey);
  const dbInfo = getDbInfo();

  return {
    mode: tmdbConfigured ? 'tmdb' : 'live-fallback',
    tmdbConfigured,
    omdbConfigured,
    youtubeConfigured,
    region,
    database: dbInfo.driver,
    persistent: dbInfo.persistent,
    message: tmdbConfigured
      ? omdbConfigured
        ? 'Connected to TMDB + OMDb (exact IMDb ratings & streaming providers active).'
        : 'Connected to TMDB live database. Add an optional OMDb key for exact IMDb scores.'
      : 'Running in Keyless Live Mode (iTunes + IMDb Suggestion API). Add a free TMDB key in Settings for full trending, cast photos, streaming availability & official YouTube trailers.',
  };
}

async function fetchJson<T>(url: string, headers: Record<string, string> = {}, timeoutMs = 9000): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      headers: {
        Accept: 'application/json',
        'User-Agent': 'WatchIQ/1.0',
        ...headers,
      },
      signal: controller.signal,
    });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status} for ${url.split('?')[0]}`);
    }
    return (await res.json()) as T;
  } finally {
    clearTimeout(timer);
  }
}

async function tmdbFetch<T>(endpoint: string, params: Record<string, string | number | undefined> = {}): Promise<T> {
  const { tmdbApiKey, tmdbReadToken } = await getApiKeys();
  if (!tmdbApiKey && !tmdbReadToken) {
    throw new Error('TMDB API key not configured');
  }

  const url = new URL(`${TMDB_BASE}${endpoint}`);
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== null && String(v).trim() !== '') {
      url.searchParams.set(k, String(v));
    }
  }
  const headers: Record<string, string> = {};
  if (tmdbApiKey) {
    url.searchParams.set('api_key', tmdbApiKey);
  } else if (tmdbReadToken) {
    headers.Authorization = `Bearer ${tmdbReadToken}`;
  }

  const cacheKey = `tmdb:${endpoint}:${url.searchParams.toString().replace(/api_key=[^&]+/, '')}`;
  const cached = await getCache<T>(cacheKey);
  if (cached) return cached;

  const data = await fetchJson<T>(url.toString(), headers);
  void setCache(cacheKey, data, DEFAULT_TTL);
  return data;
}

interface TmdbMovieRaw {
  id: number;
  title?: string;
  original_title?: string;
  overview?: string;
  poster_path?: string | null;
  backdrop_path?: string | null;
  release_date?: string;
  vote_average?: number;
  vote_count?: number;
  genre_ids?: number[];
  genres?: Array<{ id: number; name: string }>;
  original_language?: string;
  popularity?: number;
  runtime?: number | null;
  imdb_id?: string | null;
  tagline?: string | null;
  status?: string | null;
  budget?: number | null;
  revenue?: number | null;
  production_countries?: Array<{ iso_3166_1: string; name: string }>;
  spoken_languages?: Array<{ iso_639_1: string; english_name?: string; name?: string }>;
  credits?: {
    cast?: Array<{ id: number; name: string; character?: string; profile_path?: string | null }>;
    crew?: Array<{ id: number; name: string; job?: string; department?: string }>;
  };
  videos?: {
    results?: Array<{
      id: string;
      key: string;
      site: string;
      type: string;
      official?: boolean;
      name: string;
      published_at?: string;
    }>;
  };
  similar?: { results?: TmdbMovieRaw[] };
  recommendations?: { results?: TmdbMovieRaw[] };
  'watch/providers'?: {
    results?: Record<
      string,
      {
        link?: string;
        flatrate?: Array<{ provider_id: number; provider_name: string; logo_path?: string }>;
        rent?: Array<{ provider_id: number; provider_name: string; logo_path?: string }>;
        buy?: Array<{ provider_id: number; provider_name: string; logo_path?: string }>;
        free?: Array<{ provider_id: number; provider_name: string; logo_path?: string }>;
      }
    >;
  };
}

function mapTmdbSummary(raw: TmdbMovieRaw): MovieSummary {
  const releaseDate = raw.release_date || null;
  const year = releaseDate && /^\d{4}/.test(releaseDate) ? Number.parseInt(releaseDate.slice(0, 4), 10) : null;
  const genreIds = raw.genre_ids || (raw.genres ? raw.genres.map((g) => g.id) : []);
  const genres = raw.genres
    ? raw.genres.map((g) => (g.name === 'Science Fiction' ? 'Sci-Fi' : g.name))
    : genreIds.map((id) => GENRE_ID_TO_NAME[id]).filter(Boolean);

  const rating = typeof raw.vote_average === 'number' && raw.vote_average > 0
    ? Number(raw.vote_average.toFixed(1))
    : null;

  const summary: MovieSummary = {
    id: `tmdb:${raw.id}`,
    tmdbId: raw.id,
    imdbId: raw.imdb_id || null,
    title: raw.title || raw.original_title || 'Untitled Movie',
    originalTitle: raw.original_title,
    overview: raw.overview || 'No synopsis available yet.',
    posterUrl: raw.poster_path ? `${TMDB_IMG}/w500${raw.poster_path}` : null,
    backdropUrl: raw.backdrop_path
      ? `${TMDB_IMG}/w1280${raw.backdrop_path}`
      : raw.poster_path
        ? `${TMDB_IMG}/w780${raw.poster_path}`
        : null,
    releaseDate,
    year,
    rating,
    ratingSource: rating ? 'TMDB' : null,
    voteCount: raw.vote_count ?? null,
    genres,
    genreIds,
    language: raw.original_language || null,
    popularity: raw.popularity ?? 0,
    runtime: raw.runtime ?? null,
    source: 'tmdb',
  };
  summary.moodTags = inferMoodTags(summary);
  return summary;
}

const TRAILER_REJECT_RE =
  /\b(reaction|reacts|review|breakdown|explained|ending explained|analysis|roast|parody|spoof|honest trailer|everything wrong with|pitch meeting|fan[- ]?made|concept trailer|ai[- ]?generated|full movie|full film|interview|behind the scenes|making of|soundtrack|jukebox|full song|video song|lyrical|lyrics|ost|bgm|theme song|shorts|#shorts|whatsapp status|status video|edit|amv|tribute|deleted scene|bloopers|gag reel|podcast|recap|summary|unboxing|live stream|gameplay)\b/i;

const TRAILER_ALLOW_RE = /\b(official trailer|theatrical trailer|final trailer|main trailer|trailer|official teaser|teaser)\b/i;

const OFFICIAL_CHANNEL_RE =
  /\b(official|pictures|studios|entertainment|films|productions|warner|universal|sony|marvel|disney|pixar|paramount|lionsgate|a24|netflix|prime video|apple tv|hbo|searchlight|focus features|neon|t-?series|yrf|yash raj|dharma|red chillies|sun pictures|hombale|mythri|lyca|zee studios|viacom|pen movies|saregama|geetha arts|dVV|svp|excel entertainment|maddock|jiostudios|jio studios|hotstar|zee5|sonyliv)\b/i;

function normalizeTitleTokens(title: string): string[] {
  return title
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length > 1 && !['the', 'and', 'for', 'of', 'in', 'to', 'a', 'an'].includes(w));
}

function parseIsoDurationSeconds(iso?: string): number | null {
  if (!iso) return null;
  const m = iso.match(/PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/);
  if (!m) return null;
  const h = Number.parseInt(m[1] || '0', 10);
  const min = Number.parseInt(m[2] || '0', 10);
  const sec = Number.parseInt(m[3] || '0', 10);
  return h * 3600 + min * 60 + sec;
}

function scoreYoutubeTrailerCandidate(
  candidate: {
    videoTitle: string;
    channelTitle?: string;
    description?: string;
    durationSeconds?: number | null;
    isOfficialFlag?: boolean;
    videoType?: string;
  },
  movieTitle: string,
  movieYear: number | null
): number {
  const vt = candidate.videoTitle.trim();
  const vtLower = vt.toLowerCase();
  const chLower = (candidate.channelTitle || '').toLowerCase();

  // Hard reject non-trailers (reactions, reviews, fan-made, songs, full movies, etc.)
  if (TRAILER_REJECT_RE.test(vtLower)) return -1000;

  // Must explicitly look like a trailer or teaser
  const hasTrailerWord = /\btrailer\b/i.test(vtLower);
  const hasTeaserWord = /\bteaser\b/i.test(vtLower);
  const typeLower = (candidate.videoType || '').toLowerCase();
  if (!hasTrailerWord && !hasTeaserWord && typeLower !== 'trailer' && typeLower !== 'teaser') {
    return -1000;
  }

  // Must match the movie's title tokens (prevents random unrelated videos)
  const titleTokens = normalizeTitleTokens(movieTitle);
  if (titleTokens.length > 0 && !candidate.isOfficialFlag) {
    const matched = titleTokens.filter((t) => vtLower.includes(t)).length;
    const ratio = matched / titleTokens.length;
    if (ratio < 0.6) return -1000;
  }

  // Duration sanity check: real trailers are 25s..300s (reject Shorts & long reviews/full movies)
  if (typeof candidate.durationSeconds === 'number') {
    if (candidate.durationSeconds < 25 || candidate.durationSeconds > 330) return -1000;
  }

  let score = 0;
  if (typeLower === 'trailer' || hasTrailerWord) score += 120;
  else if (typeLower === 'teaser' || hasTeaserWord) score += 65;

  if (candidate.isOfficialFlag) score += 70;
  if (vtLower.includes('official trailer')) score += 60;
  else if (vtLower.includes('theatrical trailer') || vtLower.includes('final trailer') || vtLower.includes('main trailer')) score += 45;
  else if (TRAILER_ALLOW_RE.test(vtLower)) score += 25;

  if (OFFICIAL_CHANNEL_RE.test(chLower)) score += 40;
  if (movieYear && vtLower.includes(String(movieYear))) score += 20;
  if (movieYear && !vtLower.includes(String(movieYear))) {
    // Slightly penalize if a different 4-digit year appears in the title
    const otherYears = vtLower.match(/\b(19|20)\d{2}\b/g);
    if (otherYears && otherYears.some((y) => Math.abs(Number.parseInt(y, 10) - movieYear) >= 3)) {
      score -= 80;
    }
  }

  // Exact movie title substring bonus
  const cleanMovie = movieTitle.toLowerCase().replace(/[^a-z0-9\s]/g, '').trim();
  const cleanVideo = vtLower.replace(/[^a-z0-9\s]/g, ' ');
  if (cleanMovie && cleanVideo.includes(cleanMovie)) score += 35;

  if (vtLower.includes('dub') || vtLower.includes('recut') || vtLower.includes('mashup')) score -= 35;
  if (typeof candidate.durationSeconds === 'number' && candidate.durationSeconds >= 60 && candidate.durationSeconds <= 210) {
    score += 20;
  }

  return score;
}

function pickBestTrailer(videos: TmdbMovieRaw['videos'], movieTitle = '', movieYear: number | null = null): TrailerInfo | null {
  const list = (videos?.results || []).filter((v) => v.site === 'YouTube' && v.key);
  if (list.length === 0) return null;

  const scored = list
    .map((v) => ({
      v,
      score: scoreYoutubeTrailerCandidate(
        {
          videoTitle: v.name || '',
          isOfficialFlag: Boolean(v.official),
          videoType: v.type || '',
        },
        movieTitle,
        movieYear
      ),
    }))
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score);

  if (scored.length === 0) return null;
  const best = scored[0].v;
  return {
    key: best.key,
    site: 'YouTube',
    name: best.name,
    official: Boolean(best.official),
    url: `https://www.youtube.com/watch?v=${best.key}`,
    embedUrl: `https://www.youtube-nocookie.com/embed/${best.key}`,
  };
}

function mapWatchProviders(
  raw: TmdbMovieRaw['watch/providers'],
  region: string
): WatchAvailability | null {
  const all = raw?.results;
  if (!all) return null;
  const normalizedRegion = region.toUpperCase();
  const data = all[normalizedRegion] || all.US || all.IN || all.GB;
  if (!data) return null;
  const resolvedRegion = all[normalizedRegion]
    ? normalizedRegion
    : all.US
      ? 'US'
      : all.IN
        ? 'IN'
        : 'GB';

  const mapList = (
    items: Array<{ provider_id: number; provider_name: string; logo_path?: string }> | undefined,
    type: WatchProviderItem['type']
  ): WatchProviderItem[] =>
    (items || []).map((p) => ({
      providerId: p.provider_id,
      name: p.provider_name,
      logoUrl: p.logo_path ? `${TMDB_IMG}/w92${p.logo_path}` : null,
      type,
    }));

  return {
    region: resolvedRegion,
    link: data.link || null,
    flatrate: mapList(data.flatrate, 'flatrate'),
    rent: mapList(data.rent, 'rent'),
    buy: mapList(data.buy, 'buy'),
    free: mapList(data.free, 'free'),
  };
}

interface OmdbResponse {
  Response: 'True' | 'False';
  Title?: string;
  imdbID?: string;
  imdbRating?: string;
  imdbVotes?: string;
  Metascore?: string;
  Rated?: string;
  Awards?: string;
  Director?: string;
  Writer?: string;
  Actors?: string;
  Plot?: string;
  Runtime?: string;
  Genre?: string;
  Poster?: string;
  Year?: string;
  Ratings?: Array<{ Source: string; Value: string }>;
}

async function fetchOmdbEnrichment(params: { imdbId?: string | null; title?: string; year?: number | null }): Promise<OmdbResponse | null> {
  const { omdbApiKey } = await getApiKeys();
  if (!omdbApiKey) return null;

  const cacheKey = `omdb:${params.imdbId || ''}:${params.title || ''}:${params.year || ''}`;
  const cached = await getCache<OmdbResponse>(cacheKey);
  if (cached) return cached;

  const url = new URL('https://www.omdbapi.com/');
  url.searchParams.set('apikey', omdbApiKey);
  if (params.imdbId) {
    url.searchParams.set('i', params.imdbId);
  } else if (params.title) {
    url.searchParams.set('t', params.title);
    if (params.year) url.searchParams.set('y', String(params.year));
  } else {
    return null;
  }

  try {
    const data = await fetchJson<OmdbResponse>(url.toString(), {}, 6000);
    if (data.Response === 'True') {
      void setCache(cacheKey, data, OMDB_TTL);
      return data;
    }
  } catch {
    // Graceful degradation
  }
  return null;
}

async function searchYoutubeTrailer(title: string, year: number | null): Promise<TrailerInfo | null> {
  const { youtubeApiKey } = await getApiKeys();
  if (!youtubeApiKey) return null;

  const query = `${title} ${year || ''} official trailer`.trim();
  const cacheKey = `yt:v2:${query.toLowerCase()}`;
  const cached = await getCache<TrailerInfo | { none: true }>(cacheKey);
  if (cached) return 'none' in cached ? null : cached;

  const url = new URL('https://www.googleapis.com/youtube/v3/search');
  url.searchParams.set('part', 'snippet');
  url.searchParams.set('type', 'video');
  url.searchParams.set('videoEmbeddable', 'true');
  url.searchParams.set('maxResults', '10');
  url.searchParams.set('q', query);
  url.searchParams.set('key', youtubeApiKey);

  try {
    const data = await fetchJson<{
      items?: Array<{
        id?: { videoId?: string };
        snippet?: { title?: string; channelTitle?: string; description?: string };
      }>;
    }>(url.toString(), {}, 6000);

    const items = (data.items || []).filter((item) => item.id?.videoId);
    if (items.length === 0) {
      void setCache(cacheKey, { none: true }, DEFAULT_TTL);
      return null;
    }

    // Fetch exact durations so we reject Shorts (<25s) and long reviews/full movies (>5.5min)
    const ids = items.map((i) => i.id!.videoId!).join(',');
    const durations = new Map<string, number | null>();
    try {
      const detailsUrl = new URL('https://www.googleapis.com/youtube/v3/videos');
      detailsUrl.searchParams.set('part', 'contentDetails');
      detailsUrl.searchParams.set('id', ids);
      detailsUrl.searchParams.set('key', youtubeApiKey);
      const detData = await fetchJson<{
        items?: Array<{ id?: string; contentDetails?: { duration?: string } }>;
      }>(detailsUrl.toString(), {}, 4500);
      for (const d of detData.items || []) {
        if (d.id) durations.set(d.id, parseIsoDurationSeconds(d.contentDetails?.duration));
      }
    } catch {
      // Proceed with title/channel verification even if contentDetails fails
    }

    const scored = items
      .map((item) => {
        const videoId = item.id!.videoId!;
        const vTitle = item.snippet?.title || '';
        const score = scoreYoutubeTrailerCandidate(
          {
            videoTitle: vTitle,
            channelTitle: item.snippet?.channelTitle || '',
            description: item.snippet?.description || '',
            durationSeconds: durations.get(videoId) ?? null,
          },
          title,
          year
        );
        return { item, videoId, vTitle, score };
      })
      .filter((x) => x.score >= 85)
      .sort((a, b) => b.score - a.score);

    if (scored.length === 0) {
      // Do NOT fall back to a random first video — return null cleanly!
      void setCache(cacheKey, { none: true }, DEFAULT_TTL);
      return null;
    }

    const best = scored[0];
    const trailer: TrailerInfo = {
      key: best.videoId,
      site: 'YouTube',
      name: best.vTitle,
      official: best.score >= 180,
      url: `https://www.youtube.com/watch?v=${best.videoId}`,
      embedUrl: `https://www.youtube-nocookie.com/embed/${best.videoId}`,
    };
    void setCache(cacheKey, trailer, OMDB_TTL);
    return trailer;
  } catch {
    return null;
  }
}

/* ============================================================
   KEYLESS LIVE FALLBACK (Apple iTunes Top Movies RSS + Genre RSS
   + IMDb Suggestion API + Wikipedia REST API)
   Real, live, up-to-date movies — zero hardcoded mock catalog!
   ============================================================ */

const ITUNES_GENRE_IDS: Record<string, number> = {
  action: 4401,
  adventure: 4401,
  animation: 4410,
  family: 4410,
  comedy: 4404,
  documentary: 4405,
  drama: 4406,
  horror: 4408,
  music: 4411,
  romance: 4412,
  'sci-fi': 4413,
  'science fiction': 4413,
  fantasy: 4413,
  thriller: 4416,
  crime: 4416,
  mystery: 4416,
  western: 4418,
};

interface ItunesRssEntry {
  id?: { attributes?: { 'im:id'?: string }; label?: string };
  'im:name'?: { label?: string };
  'im:artist'?: { label?: string };
  'im:image'?: Array<{ label?: string; attributes?: { height?: string } }>;
  'im:releaseDate'?: { label?: string; attributes?: { label?: string } };
  'im:price'?: { label?: string };
  category?: { attributes?: { label?: string; 'im:id'?: string } };
  summary?: { label?: string };
  link?: Array<{ attributes?: { rel?: string; type?: string; href?: string } }>;
}

function normalizeItunesGenre(raw: string | undefined): { name: string; id: number | null } {
  if (!raw) return { name: 'Drama', id: 18 };
  const l = raw.toLowerCase();
  if (l.includes('sci-fi') || l.includes('science fiction')) return { name: 'Sci-Fi', id: 878 };
  if (l.includes('action')) return { name: 'Action', id: 28 };
  if (l.includes('adventure')) return { name: 'Adventure', id: 12 };
  if (l.includes('anime') || l.includes('animation') || l.includes('kids')) return { name: 'Animation', id: 16 };
  if (l.includes('comedy')) return { name: 'Comedy', id: 35 };
  if (l.includes('crime')) return { name: 'Crime', id: 80 };
  if (l.includes('doc')) return { name: 'Documentary', id: 99 };
  if (l.includes('horror')) return { name: 'Horror', id: 27 };
  if (l.includes('mystery')) return { name: 'Mystery', id: 9648 };
  if (l.includes('romance')) return { name: 'Romance', id: 10749 };
  if (l.includes('thriller') || l.includes('suspense')) return { name: 'Thriller', id: 53 };
  if (l.includes('fantasy')) return { name: 'Fantasy', id: 14 };
  if (l.includes('music')) return { name: 'Music', id: 10402 };
  if (l.includes('western')) return { name: 'Western', id: 37 };
  if (l.includes('war')) return { name: 'War', id: 10752 };
  if (l.includes('family')) return { name: 'Family', id: 10751 };
  return { name: raw.replace('& Adventure', '').trim() || 'Drama', id: 18 };
}

function upgradeItunesArtwork(url: string | undefined, size = '600x900bb.jpg'): string | null {
  if (!url) return null;
  return url.replace(/\/\d+x\d+bb\.(png|jpg|webp)$/i, `/${size}`);
}

function mapItunesRssEntry(entry: ItunesRssEntry, langCode = 'en'): { summary: MovieSummary; appleUrl: string | null } | null {
  const id = entry.id?.attributes?.['im:id'];
  const title = entry['im:name']?.label?.trim();
  if (!id || !title) return null;

  const imgs = entry['im:image'] || [];
  const largest = imgs[imgs.length - 1]?.label;
  const highResPoster = upgradeItunesArtwork(largest, '600x900bb.jpg');
  const wideBackdrop = upgradeItunesArtwork(largest, '1200x675bb.jpg') || highResPoster;

  const releaseRaw = entry['im:releaseDate']?.label;
  const releaseDate = releaseRaw ? releaseRaw.slice(0, 10) : null;
  const titleYearMatch = title.match(/\((\d{4})\)$/);
  const year = releaseDate
    ? Number.parseInt(releaseDate.slice(0, 4), 10)
    : titleYearMatch
      ? Number.parseInt(titleYearMatch[1], 10)
      : null;

  const cleanTitle = title.replace(/\s*\(\d{4}\)$/, '');
  const g = normalizeItunesGenre(entry.category?.attributes?.label);

  const trailerLink = entry.link?.find(
    (l) => l.attributes?.rel === 'enclosure' || l.attributes?.type?.startsWith('video/')
  )?.attributes?.href || null;

  const appleUrl = entry.link?.find(
    (l) => l.attributes?.rel === 'alternate' || l.attributes?.type === 'text/html'
  )?.attributes?.href || null;

  const summary: MovieSummary = {
    id: `itunes:${id}`,
    tmdbId: null,
    imdbId: null,
    title: cleanTitle,
    overview: entry.summary?.label?.trim() || 'Synopsis available in movie details.',
    posterUrl: highResPoster,
    backdropUrl: wideBackdrop,
    releaseDate,
    year,
    rating: null,
    ratingSource: null,
    voteCount: null,
    genres: [g.name],
    genreIds: g.id ? [g.id] : [],
    language: langCode,
    popularity: 80,
    runtime: null,
    director: entry['im:artist']?.label || null,
    previewVideoUrl: trailerLink,
    source: 'live-fallback',
  };
  summary.moodTags = inferMoodTags(summary);

  // Cache item record so /api/movies/itunes:<id> resolves instantaneously
  void setCache(`itunes:rss-item:${id}`, { summary, appleUrl }, DETAIL_TTL);
  return { summary, appleUrl };
}

async function fetchItunesRss(country = 'us', limit = 30, genreId?: number, langCode = 'en'): Promise<MovieSummary[]> {
  const c = country.toLowerCase();
  const key = `itunes:rss:${c}:${genreId || 'all'}:${limit}`;
  const cached = await getCache<MovieSummary[]>(key);
  if (cached && cached.length > 0) return cached;

  const url = genreId
    ? `https://itunes.apple.com/${c}/rss/topmovies/limit=${limit}/genre=${genreId}/json`
    : `https://itunes.apple.com/${c}/rss/topmovies/limit=${limit}/json`;

  try {
    const data = await fetchJson<{ feed?: { entry?: ItunesRssEntry[] | ItunesRssEntry } }>(url, {}, 9000);
    const rawEntries = data.feed?.entry
      ? Array.isArray(data.feed.entry)
        ? data.feed.entry
        : [data.feed.entry]
      : [];
    const movies = rawEntries
      .map((e, idx) => {
        const mapped = mapItunesRssEntry(e, langCode);
        if (mapped) {
          mapped.summary.popularity = Math.max(20, 120 - idx * 2);
          return mapped.summary;
        }
        return null;
      })
      .filter((x): x is MovieSummary => x !== null);

    if (movies.length > 0) {
      void setCache(key, movies, DEFAULT_TTL);
    }
    return movies;
  } catch {
    return [];
  }
}

async function fetchWikipediaSummary(title: string, year?: number | null): Promise<{ extract: string | null; thumbnail: string | null }> {
  const candidates = year
    ? [`${title}_(${year}_film)`, `${title}_(film)`, title]
    : [`${title}_(film)`, title];

  for (const slug of candidates) {
    const cacheKey = `wiki:${slug.toLowerCase()}`;
    const cached = await getCache<{ extract: string | null; thumbnail: string | null }>(cacheKey);
    if (cached) return cached;
    try {
      const url = `https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(slug.replace(/\s+/g, '_'))}`;
      const data = await fetchJson<{
        type?: string;
        extract?: string;
        description?: string;
        originalimage?: { source?: string };
        thumbnail?: { source?: string };
      }>(url, {}, 4500);
      if (data.extract && data.type !== 'disambiguation') {
        const desc = (data.description || '').toLowerCase();
        if (!desc.includes('film') && !desc.includes('movie') && slug === title && candidates.length > 1) {
          continue;
        }
        const out = {
          extract: data.extract,
          thumbnail: data.originalimage?.source || data.thumbnail?.source || null,
        };
        void setCache(cacheKey, out, DETAIL_TTL);
        return out;
      }
    } catch {
      // try next slug
    }
  }
  return { extract: null, thumbnail: null };
}

interface ImdbSuggestionItem {
  id?: string;
  l?: string; // title
  y?: number; // year
  q?: string; // type e.g. feature
  s?: string; // cast string
  i?: { imageUrl?: string };
}

async function fetchImdbSuggestions(query: string): Promise<ImdbSuggestionItem[]> {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  const first = q[0].replace(/[^a-z0-9]/, 'x') || 'x';
  const cacheKey = `imdbsug:${q}`;
  const cached = await getCache<ImdbSuggestionItem[]>(cacheKey);
  if (cached) return cached;

  try {
    const data = await fetchJson<{ d?: ImdbSuggestionItem[] }>(
      `https://v3.sg.media-imdb.com/suggestion/${first}/${encodeURIComponent(q)}.json`,
      {},
      6000
    );
    const items = (data.d || []).filter((item) => item.id?.startsWith('tt') && (!item.q || item.q === 'feature'));
    void setCache(cacheKey, items, DEFAULT_TTL);
    return items;
  } catch {
    return [];
  }
}

function dedupeMovies(list: MovieSummary[]): MovieSummary[] {
  const seen = new Set<string>();
  const out: MovieSummary[] = [];
  for (const m of list) {
    const key = `${m.title.toLowerCase().trim()}::${m.year || ''}`;
    if (seen.has(m.id) || seen.has(key)) continue;
    seen.add(m.id);
    seen.add(key);
    out.push(m);
  }
  return out;
}

/* ============================================================
   PUBLIC SERVICE API
   ============================================================ */

const REGION_LANG_MAP: Record<string, string[]> = {
  IN: ['hi', 'ta', 'te', 'ml', 'kn'],
  KR: ['ko'],
  JP: ['ja'],
  FR: ['fr'],
  ES: ['es'],
  DE: ['de'],
  IT: ['it'],
  BR: ['pt'],
  CN: ['zh'],
  US: ['en'],
  GB: ['en'],
  CA: ['en'],
  AU: ['en'],
  SG: ['en', 'zh', 'ta'],
};

const REGION_LABEL_MAP: Record<string, string> = {
  IN: 'India',
  US: 'United States',
  GB: 'United Kingdom',
  KR: 'South Korea',
  JP: 'Japan',
  FR: 'France',
  ES: 'Spain',
  DE: 'Germany',
  IT: 'Italy',
  BR: 'Brazil',
  CA: 'Canada',
  AU: 'Australia',
  SG: 'Singapore',
};

export interface HomeFeedPayload {
  mode: 'tmdb' | 'live-fallback';
  region: string;
  regionLabel: string;
  hero: MovieSummary[];
  regionalHits: MovieSummary[];
  internationalPicks: MovieSummary[];
  trending: MovieSummary[];
  nowPlaying: MovieSummary[];
  upcoming: MovieSummary[];
  topRated: MovieSummary[];
  worldCinema: MovieSummary[];
}

function prioritizeByRegion(
  regional: MovieSummary[],
  international: MovieSummary[],
  limit = 20
): MovieSummary[] {
  return dedupeMovies([...regional, ...international]).slice(0, limit);
}

const inflightFeeds = new Map<string, Promise<HomeFeedPayload>>();

async function fetchHomeFeedFresh(region = 'IN', favoriteGenres: string[] = []): Promise<HomeFeedPayload> {
  const normRegion = (region || 'IN').toUpperCase();
  const regionLabel = REGION_LABEL_MAP[normRegion] || normRegion;
  const regionalLangs = REGION_LANG_MAP[normRegion] || ['en'];
  const { tmdbApiKey, tmdbReadToken } = await getApiKeys();

  if (tmdbApiKey || tmdbReadToken) {
    try {
      const langPipe = regionalLangs.join('|');
      const [
        regTrendingRes,
        regNowPlayingRes,
        regUpcomingRes,
        regTopRatedRes,
        intlTrendingRes,
        intlNowPlayingRes,
        intlUpcomingRes,
        intlTopRatedRes,
      ] = await Promise.all([
        tmdbFetch<{ results: TmdbMovieRaw[] }>('/discover/movie', {
          region: normRegion,
          with_original_language: langPipe,
          sort_by: 'popularity.desc',
          page: 1,
        }),
        tmdbFetch<{ results: TmdbMovieRaw[] }>('/movie/now_playing', {
          region: normRegion,
          page: 1,
        }),
        tmdbFetch<{ results: TmdbMovieRaw[] }>('/movie/upcoming', {
          region: normRegion,
          page: 1,
        }),
        tmdbFetch<{ results: TmdbMovieRaw[] }>('/discover/movie', {
          region: normRegion,
          with_original_language: langPipe,
          sort_by: 'vote_average.desc',
          'vote_count.gte': normRegion === 'IN' ? 80 : 250,
          page: 1,
        }),
        tmdbFetch<{ results: TmdbMovieRaw[] }>('/trending/movie/week', { page: 1 }),
        tmdbFetch<{ results: TmdbMovieRaw[] }>('/movie/now_playing', { region: 'US', page: 1 }),
        tmdbFetch<{ results: TmdbMovieRaw[] }>('/movie/upcoming', { region: 'US', page: 1 }),
        tmdbFetch<{ results: TmdbMovieRaw[] }>('/movie/top_rated', { page: 1 }),
      ]);

      const regionalSet = new Set(regionalLangs);
      const isRegional = (m: MovieSummary) => Boolean(m.language && regionalSet.has(m.language.toLowerCase()));

      const regTrending = (regTrendingRes.results || []).map(mapTmdbSummary);
      const intlTrending = (intlTrendingRes.results || []).map(mapTmdbSummary);
      const rawNow = (regNowPlayingRes.results || []).map(mapTmdbSummary);
      const rawUp = (regUpcomingRes.results || []).map(mapTmdbSummary);
      const regTop = (regTopRatedRes.results || []).map(mapTmdbSummary);
      const intlNow = (intlNowPlayingRes.results || []).map(mapTmdbSummary);
      const intlUp = (intlUpcomingRes.results || []).map(mapTmdbSummary);
      const intlTop = (intlTopRatedRes.results || []).map(mapTmdbSummary);

      const regionalNow = rawNow.filter(isRegional);
      const regionalUp = rawUp.filter(isRegional);

      const trending = prioritizeByRegion(regTrending, intlTrending, 24);
      const nowPlaying = prioritizeByRegion([...regionalNow, ...rawNow], intlNow, 24);
      const upcoming = prioritizeByRegion([...regionalUp, ...rawUp], intlUp, 24);
      const topRated = prioritizeByRegion(regTop, intlTop, 24);

      const regionalHits = dedupeMovies([...regTrending, ...regionalNow, ...regTop]).slice(0, 20);
      const internationalPicks = dedupeMovies(intlTrending.filter((m) => !isRegional(m))).slice(0, 20);

      const heroPool = dedupeMovies([
        ...regTrending.filter((m) => m.backdropUrl).slice(0, 4),
        ...intlTrending.filter((m) => m.backdropUrl).slice(0, 4),
      ]);
      const hero = heroPool.length > 0 ? heroPool.slice(0, 6) : trending.slice(0, 6);

      return {
        mode: 'tmdb',
        region: normRegion,
        regionLabel,
        hero,
        regionalHits,
        internationalPicks,
        trending,
        nowPlaying,
        upcoming,
        topRated,
        worldCinema: internationalPicks,
      };
    } catch (err) {
      console.error('TMDB home feed failed, falling back to live keyless API:', err);
    }
  }

  // Keyless live fallback: selected region's RSS + regional cinema discovery FIRST, then international
  const c = normRegion.toLowerCase();
  const primaryLang = regionalLangs[0] || 'en';
  const favGenreId = favoriteGenres.length
    ? ITUNES_GENRE_IDS[favoriteGenres[0].toLowerCase()] || 4413
    : 4413;

  const regionalSeedQueries =
    normRegion === 'IN'
      ? ['pushpa', 'kalki', 'jawan', 'rrr', 'kantara', 'stree', 'animal', 'pathaan']
      : normRegion === 'KR'
        ? ['parasite', 'oldboy', 'train to busan', 'exhuma']
        : normRegion === 'JP'
          ? ['spirited away', 'godzilla minus one', 'suzume', 'your name']
          : [];

  const [
    regionTop,
    regionAction,
    regionDrama,
    regionFavGenre,
    regionThriller,
    intlUsTop,
    intlGbTop,
    ...regionalImdbLists
  ] = await Promise.all([
    fetchItunesRss(c, 30, undefined, primaryLang),
    fetchItunesRss(c, 18, 4401, primaryLang),
    fetchItunesRss(c, 18, 4406, primaryLang),
    fetchItunesRss(c, 18, favGenreId, primaryLang),
    fetchItunesRss(c, 18, 4416, primaryLang),
    normRegion !== 'US' ? fetchItunesRss('us', 20, undefined, 'en') : fetchItunesRss('gb', 20, undefined, 'en'),
    normRegion !== 'FR' ? fetchItunesRss('fr', 12, undefined, 'fr') : fetchItunesRss('kr', 12, undefined, 'ko'),
    ...regionalSeedQueries.map((q) => fetchImdbSuggestions(q)),
  ]);

  const regionalFromImdb: MovieSummary[] = regionalImdbLists
    .flatMap((list) => list.slice(0, 2))
    .filter((s) => s.i?.imageUrl && s.l && s.id)
    .map((s, idx) => ({
      id: `imdb:${s.id}`,
      tmdbId: null,
      imdbId: s.id || null,
      title: s.l || 'Untitled',
      overview: s.s
        ? `Featured ${regionLabel} cinema · Starring ${s.s}. Open details for full synopsis & trailer search.`
        : `Featured ${regionLabel} cinema title.`,
      posterUrl: s.i?.imageUrl || null,
      backdropUrl: s.i?.imageUrl || null,
      releaseDate: s.y ? `${s.y}-01-01` : null,
      year: s.y || null,
      rating: null,
      ratingSource: null,
      voteCount: null,
      genres: idx % 2 === 0 ? ['Action', 'Drama'] : ['Thriller', 'Drama'],
      genreIds: idx % 2 === 0 ? [28, 18] : [53, 18],
      language: primaryLang,
      popularity: Math.max(60, 125 - idx * 3),
      runtime: null,
      cast: s.s ? s.s.split(',').map((n) => n.trim()) : [],
      source: 'live-fallback',
    }));

  const currentYear = new Date().getFullYear();
  const baseRegional = dedupeMovies([...regionTop, ...regionalFromImdb]);
  const intlPool = dedupeMovies([...intlUsTop, ...intlGbTop]).filter(
    (m) => !regionalFromImdb.some((r) => r.title.toLowerCase() === m.title.toLowerCase())
  );

  // Regional Hits strictly puts region's own cinema FIRST
  const regionalHits = dedupeMovies([
    ...regionalFromImdb,
    ...regionTop,
  ]).slice(0, 20);

  const internationalPicks = intlPool.slice(0, 20);

  // Priority ordering: regional FIRST, international right after!
  const trending = prioritizeByRegion(regionalHits, internationalPicks, 24);
  const nowPlaying = prioritizeByRegion(
    [
      ...regionalFromImdb.filter((m) => (m.year || 0) >= currentYear - 2),
      ...regionTop.filter((m) => (m.year || 0) >= currentYear - 1),
      ...regionAction,
    ],
    internationalPicks,
    24
  );
  const upcoming = prioritizeByRegion([...regionFavGenre, ...regionAction], intlUsTop, 24);
  const topRated = prioritizeByRegion([...regionDrama, ...regionThriller, ...regionalFromImdb], intlGbTop, 24);

  // Optional OMDb enrichment for instant IMDb scores on hero items
  const { omdbApiKey } = await getApiKeys();
  if (omdbApiKey) {
    await Promise.all(
      trending.slice(0, 6).map(async (m) => {
        const omdb = await fetchOmdbEnrichment({ title: m.title, year: m.year });
        if (omdb?.imdbRating && omdb.imdbRating !== 'N/A') {
          m.rating = Number.parseFloat(omdb.imdbRating);
          m.ratingSource = 'IMDb';
          m.imdbId = omdb.imdbID || m.imdbId;
        }
      })
    );
  }

  return {
    mode: 'live-fallback',
    region: normRegion,
    regionLabel,
    hero: trending.filter((m) => m.posterUrl).slice(0, 6),
    regionalHits,
    internationalPicks,
    trending,
    nowPlaying,
    upcoming,
    topRated,
    worldCinema: internationalPicks,
  };
}

export async function getHomeFeed(region = 'IN', favoriteGenres: string[] = []): Promise<HomeFeedPayload> {
  const normRegion = (region || 'IN').toUpperCase();
  const favKey = favoriteGenres.slice(0, 2).sort().join(',') || 'default';
  const cacheKey = `homefeed:v2:${normRegion}:${favKey}`;

  const cached = await getCacheWithStale<HomeFeedPayload>(cacheKey);
  if (cached) {
    // Stale-while-revalidate: serve instantly and refresh in background!
    if (cached.isStale && !inflightFeeds.has(cacheKey)) {
      const p = fetchHomeFeedFresh(normRegion, favoriteGenres)
        .then((fresh) => {
          void setCache(cacheKey, fresh, DEFAULT_TTL);
          return fresh;
        })
        .finally(() => inflightFeeds.delete(cacheKey));
      inflightFeeds.set(cacheKey, p);
    }
    return cached.value;
  }

  const existing = inflightFeeds.get(cacheKey);
  if (existing) return existing;

  const p = fetchHomeFeedFresh(normRegion, favoriteGenres)
    .then((fresh) => {
      void setCache(cacheKey, fresh, DEFAULT_TTL);
      return fresh;
    })
    .finally(() => inflightFeeds.delete(cacheKey));
  inflightFeeds.set(cacheKey, p);
  return p;
}

export function warmHomeFeedCache(region = 'IN'): void {
  getHomeFeed(region, []).catch(() => {});
}

export async function discoverAndSearch(
  filters: DiscoveryFilters,
  region = 'US'
): Promise<{
  mode: 'tmdb' | 'live-fallback';
  parsed: ParsedSearchQuery;
  movies: MovieSummary[];
  page: number;
  totalResults: number;
}> {
  const parsed = parseNaturalLanguageQuery(filters.query || '');
  const { tmdbApiKey, tmdbReadToken } = await getApiKeys();

  // Merge explicit UI filters with NLP-parsed signals
  const effectiveGenreIds = new Set<number>(parsed.genreIds);
  if (filters.genre) {
    const gid = GENRE_MAP[filters.genre.toLowerCase()];
    if (gid) effectiveGenreIds.add(gid);
  }
  const effectiveMood = filters.mood || parsed.moods[0] || undefined;
  if (effectiveMood && MOOD_DEFINITIONS[effectiveMood] && effectiveGenreIds.size === 0 && !parsed.cleanQuery) {
    for (const gid of MOOD_DEFINITIONS[effectiveMood].genreIds.slice(0, 2)) {
      effectiveGenreIds.add(gid);
    }
  }

  const effectiveLang = filters.language || parsed.languages[0] || undefined;
  const effectiveYearFrom = filters.yearFrom ?? parsed.yearFrom ?? undefined;
  const effectiveYearTo = filters.yearTo ?? parsed.yearTo ?? undefined;
  const effectiveMinRating = filters.minRating ?? parsed.minRating ?? undefined;
  const effectiveSort = filters.sortBy || parsed.sortBy || 'popularity.desc';
  const page = Math.max(1, filters.page || 1);

  if (tmdbApiKey || tmdbReadToken) {
    try {
      // Case 1: "similar to <movie>"
      if (parsed.similarToTitle) {
        const matchRes = await tmdbFetch<{ results: TmdbMovieRaw[] }>('/search/movie', {
          query: parsed.similarToTitle,
          include_adult: 'false',
        });
        const seed = matchRes.results?.[0];
        if (seed) {
          const recRes = await tmdbFetch<{ results: TmdbMovieRaw[]; total_results?: number }>(
            `/movie/${seed.id}/recommendations`,
            { page }
          );
          let movies = (recRes.results || []).map(mapTmdbSummary);
          if (movies.length < 6) {
            const simRes = await tmdbFetch<{ results: TmdbMovieRaw[] }>(`/movie/${seed.id}/similar`, { page });
            movies = dedupeMovies([...movies, ...(simRes.results || []).map(mapTmdbSummary)]);
          }
          return {
            mode: 'tmdb',
            parsed,
            movies,
            page,
            totalResults: recRes.total_results || movies.length,
          };
        }
      }

      // Case 2: Person / Actor / Director search
      let matchedPersonId: number | null = null;
      const personCandidate = parsed.personHint || (parsed.cleanQuery && parsed.insights.length === 0 ? parsed.cleanQuery : null);
      if (personCandidate && personCandidate.split(' ').length >= 2) {
        const pRes = await tmdbFetch<{
          results: Array<{ id: number; name: string; known_for_department?: string; popularity?: number }>;
        }>('/search/person', { query: personCandidate, include_adult: 'false' });
        const topPerson = pRes.results?.[0];
        if (
          topPerson &&
          (parsed.personHint || topPerson.name.toLowerCase() === personCandidate.toLowerCase())
        ) {
          matchedPersonId = topPerson.id;
          if (!parsed.personHint) {
            parsed.insights.push(`${topPerson.known_for_department === 'Directing' ? 'Director' : 'Actor'}: ${topPerson.name}`);
          }
        }
      }

      const hasStructuredFilter =
        effectiveGenreIds.size > 0 ||
        Boolean(effectiveLang) ||
        Boolean(effectiveYearFrom) ||
        Boolean(effectiveYearTo) ||
        Boolean(effectiveMinRating) ||
        matchedPersonId !== null;

      if (hasStructuredFilter || !parsed.cleanQuery) {
        const discoverParams: Record<string, string | number | undefined> = {
          page,
          sort_by: effectiveSort,
          include_adult: 'false',
          'vote_count.gte': effectiveMinRating ? 100 : 25,
        };
        if (effectiveGenreIds.size > 0) {
          const sep = effectiveMood && !filters.genre ? '|' : ',';
          discoverParams.with_genres = Array.from(effectiveGenreIds).join(sep);
        }
        if (effectiveLang) discoverParams.with_original_language = effectiveLang;
        if (effectiveYearFrom) discoverParams['primary_release_date.gte'] = `${effectiveYearFrom}-01-01`;
        if (effectiveYearTo) discoverParams['primary_release_date.lte'] = `${effectiveYearTo}-12-31`;
        if (effectiveMinRating) discoverParams['vote_average.gte'] = effectiveMinRating;
        if (matchedPersonId) discoverParams.with_people = matchedPersonId;

        const [discoverRes, directRes] = await Promise.all([
          tmdbFetch<{ results: TmdbMovieRaw[]; total_results?: number }>('/discover/movie', discoverParams),
          parsed.cleanQuery && !matchedPersonId
            ? tmdbFetch<{ results: TmdbMovieRaw[] }>('/search/movie', {
                query: parsed.cleanQuery,
                include_adult: 'false',
                page: 1,
              })
            : Promise.resolve({ results: [] as TmdbMovieRaw[] }),
        ]);

        const combined = dedupeMovies([
          ...(directRes.results || []).map(mapTmdbSummary),
          ...(discoverRes.results || []).map(mapTmdbSummary),
        ]);

        return {
          mode: 'tmdb',
          parsed,
          movies: combined,
          page,
          totalResults: discoverRes.total_results || combined.length,
        };
      }

      // Case 3: Pure text movie title/keyword search
      const searchRes = await tmdbFetch<{ results: TmdbMovieRaw[]; total_results?: number }>('/search/movie', {
        query: parsed.cleanQuery,
        include_adult: 'false',
        page,
      });
      const movies = (searchRes.results || []).map(mapTmdbSummary);

      return {
        mode: 'tmdb',
        parsed,
        movies,
        page,
        totalResults: searchRes.total_results || movies.length,
      };
    } catch (err) {
      console.error('TMDB search failed, falling back to live keyless API:', err);
    }
  }

  // Keyless live fallback: combine Apple iTunes live RSS feeds + IMDb Suggestion API
  const c = region.toLowerCase();
  const targetGenreName = (filters.genre || parsed.genres[0] || '').toLowerCase();
  const itunesGenreId = targetGenreName ? ITUNES_GENRE_IDS[targetGenreName] : undefined;

  const langCountryMap: Record<string, string> = {
    hi: 'in',
    ta: 'in',
    te: 'in',
    ml: 'in',
    fr: 'fr',
    es: 'es',
    de: 'de',
    it: 'it',
    ko: 'kr',
    ja: 'jp',
    zh: 'hk',
  };
  const rssCountry = effectiveLang ? langCountryMap[effectiveLang] || c : c;

  const imdbQuery =
    parsed.similarToTitle ||
    parsed.personHint ||
    parsed.cleanQuery ||
    (parsed.genres[0] || '') ||
    (effectiveMood ? MOOD_DEFINITIONS[effectiveMood]?.label || '' : '');

  const [rssFeed, imdbSugs] = await Promise.all([
    fetchItunesRss(rssCountry, 35, itunesGenreId, effectiveLang || 'en'),
    imdbQuery ? fetchImdbSuggestions(imdbQuery) : Promise.resolve([]),
  ]);

  const imdbMovies: MovieSummary[] = imdbSugs
    .filter((s) => s.i?.imageUrl && s.l && s.id)
    .slice(0, 16)
    .map((s) => ({
      id: `imdb:${s.id}`,
      tmdbId: null,
      imdbId: s.id || null,
      title: s.l || 'Untitled',
      overview: s.s ? `Starring ${s.s}. Click to load full synopsis from Wikipedia / OMDb.` : 'Live IMDb catalog movie.',
      posterUrl: s.i?.imageUrl || null,
      backdropUrl: s.i?.imageUrl || null,
      releaseDate: s.y ? `${s.y}-01-01` : null,
      year: s.y || null,
      rating: null,
      ratingSource: null,
      voteCount: null,
      genres: filters.genre ? [filters.genre] : parsed.genres.length ? parsed.genres : ['Drama'],
      genreIds: parsed.genreIds || [],
      language: effectiveLang || 'en',
      popularity: 72,
      runtime: null,
      cast: s.s ? s.s.split(',').map((n) => n.trim()) : [],
      source: 'live-fallback',
    }));

  // If user typed a specific text query, prioritize IMDb matches; otherwise show live regional RSS first
  let results = parsed.cleanQuery || parsed.similarToTitle || parsed.personHint
    ? dedupeMovies([...imdbMovies, ...rssFeed])
    : dedupeMovies([...rssFeed, ...imdbMovies]);

  // Apply explicit genre / mood / year filters softly so we never show dead empty grids unnecessarily
  if (filters.genre) {
    const fg = filters.genre.toLowerCase();
    const filtered = results.filter((m) => m.genres.some((g) => g.toLowerCase().includes(fg)));
    if (filtered.length >= 2) results = filtered;
  }
  if (effectiveMood && !parsed.cleanQuery) {
    const moodMatches = results.filter((m) => inferMoodTags(m).includes(effectiveMood));
    if (moodMatches.length >= 3) results = moodMatches;
  }
  if (effectiveYearFrom) {
    const yearFiltered = results.filter((m) => !m.year || m.year >= effectiveYearFrom);
    if (yearFiltered.length > 0) results = yearFiltered;
  }
  if (effectiveYearTo) {
    const yearFiltered = results.filter((m) => !m.year || m.year <= effectiveYearTo);
    if (yearFiltered.length > 0) results = yearFiltered;
  }

  return {
    mode: 'live-fallback',
    parsed,
    movies: results.slice(0, 36),
    page,
    totalResults: results.length,
  };
}

export async function getMovieDetails(movieId: string, region = 'US'): Promise<MovieDetail> {
  const cacheKey = `detail:${movieId}:${region.toUpperCase()}`;
  const cached = await getCache<MovieDetail>(cacheKey);
  if (cached) return cached;

  if (movieId.startsWith('tmdb:')) {
    const numericId = movieId.replace('tmdb:', '');
    const raw = await tmdbFetch<TmdbMovieRaw>(`/movie/${numericId}`, {
      append_to_response: 'credits,videos,similar,recommendations,watch/providers',
    });

    const summary = mapTmdbSummary(raw);
    const castMembers: CastMember[] = (raw.credits?.cast || []).slice(0, 14).map((c) => ({
      id: String(c.id),
      name: c.name,
      character: c.character || '',
      profileUrl: c.profile_path ? `${TMDB_IMG}/w185${c.profile_path}` : null,
    }));

    const directors = (raw.credits?.crew || [])
      .filter((c) => c.job === 'Director')
      .map((c) => c.name);
    const writers = (raw.credits?.crew || [])
      .filter((c) => c.job === 'Writer' || c.job === 'Screenplay')
      .map((c) => c.name)
      .slice(0, 4);

    let trailer = pickBestTrailer(raw.videos, summary.title, summary.year);
    if (!trailer) {
      trailer = await searchYoutubeTrailer(summary.title, summary.year);
    }

    const omdb = await fetchOmdbEnrichment({
      imdbId: raw.imdb_id,
      title: summary.title,
      year: summary.year,
    });

    const rtRating = omdb?.Ratings?.find((r) => r.Source === 'Rotten Tomatoes')?.Value || null;
    const imdbRating = omdb?.imdbRating && omdb.imdbRating !== 'N/A' ? omdb.imdbRating : null;
    const imdbNumeric = imdbRating ? Number.parseFloat(imdbRating) : null;

    const similarRaw = [
      ...(raw.recommendations?.results || []),
      ...(raw.similar?.results || []),
    ];
    const similar = dedupeMovies(similarRaw.map(mapTmdbSummary))
      .filter((m) => m.id !== summary.id)
      .slice(0, 16);

    const detail: MovieDetail = {
      ...summary,
      imdbId: raw.imdb_id || omdb?.imdbID || null,
      rating: imdbNumeric ?? summary.rating,
      ratingSource: imdbNumeric ? 'IMDb' : summary.ratingSource,
      director: directors[0] || omdb?.Director?.split(',')[0]?.trim() || null,
      cast: castMembers.map((c) => c.name),
      tagline: raw.tagline || null,
      status: raw.status || null,
      budget: raw.budget || null,
      revenue: raw.revenue || null,
      imdbRating,
      imdbVotes: omdb?.imdbVotes && omdb.imdbVotes !== 'N/A' ? omdb.imdbVotes : null,
      rottenTomatoes: rtRating,
      metacritic: omdb?.Metascore && omdb.Metascore !== 'N/A' ? `${omdb.Metascore}/100` : null,
      rated: omdb?.Rated && omdb.Rated !== 'N/A' ? omdb.Rated : null,
      awards: omdb?.Awards && omdb.Awards !== 'N/A' ? omdb.Awards : null,
      productionCountries: (raw.production_countries || []).map((c) => c.name),
      spokenLanguages: (raw.spoken_languages || []).map((l) => l.english_name || l.name || l.iso_639_1),
      castMembers,
      directors,
      writers,
      trailer,
      watchProviders: mapWatchProviders(raw['watch/providers'], region),
      similar,
    };

    void setCache(cacheKey, detail, DETAIL_TTL);
    return detail;
  }

  if (movieId.startsWith('itunes:')) {
    const rssId = movieId.replace('itunes:', '');
    const cachedRss = await getCache<{ summary: MovieSummary; appleUrl: string | null }>(`itunes:rss-item:${rssId}`);

    let summary = cachedRss?.summary || null;
    const appleUrl = cachedRss?.appleUrl || null;

    if (!summary) {
      // Refresh RSS cache to locate movie
      const fresh = await fetchItunesRss(region.toLowerCase(), 50);
      summary = fresh.find((m) => m.id === movieId) || null;
    }

    if (!summary) {
      throw new Error('Movie details temporarily unavailable. Please refresh the home feed.');
    }

    const [omdb, youtubeTrailer, similarFeed, wiki] = await Promise.all([
      fetchOmdbEnrichment({ title: summary.title, year: summary.year }),
      searchYoutubeTrailer(summary.title, summary.year),
      fetchItunesRss(
        region.toLowerCase(),
        16,
        ITUNES_GENRE_IDS[(summary.genres[0] || '').toLowerCase()]
      ),
      summary.overview.length < 60
        ? fetchWikipediaSummary(summary.title, summary.year)
        : Promise.resolve({ extract: null, thumbnail: null }),
    ]);

    const trailer: TrailerInfo | null =
      youtubeTrailer ||
      (summary.previewVideoUrl
        ? {
            key: null,
            site: 'iTunes',
            name: `${summary.title} Official Preview`,
            official: true,
            url: summary.previewVideoUrl,
            embedUrl: summary.previewVideoUrl,
          }
        : null);

    const imdbRating = omdb?.imdbRating && omdb.imdbRating !== 'N/A' ? omdb.imdbRating : null;
    const actors = omdb?.Actors ? omdb.Actors.split(',').map((a) => a.trim()) : [];
    const similar = similarFeed.filter((m) => m.id !== summary!.id).slice(0, 12);

    const detail: MovieDetail = {
      ...summary,
      imdbId: omdb?.imdbID || null,
      rating: imdbRating ? Number.parseFloat(imdbRating) : summary.rating,
      ratingSource: imdbRating ? 'IMDb' : summary.ratingSource,
      overview:
        omdb?.Plot && omdb.Plot !== 'N/A'
          ? omdb.Plot
          : wiki.extract || summary.overview,
      director: omdb?.Director && omdb.Director !== 'N/A' ? omdb.Director : summary.director,
      cast: actors,
      tagline: null,
      status: 'Released',
      budget: null,
      revenue: null,
      imdbRating,
      imdbVotes: omdb?.imdbVotes && omdb.imdbVotes !== 'N/A' ? omdb.imdbVotes : null,
      rottenTomatoes: omdb?.Ratings?.find((r) => r.Source === 'Rotten Tomatoes')?.Value || null,
      metacritic: omdb?.Metascore && omdb.Metascore !== 'N/A' ? `${omdb.Metascore}/100` : null,
      rated: omdb?.Rated && omdb.Rated !== 'N/A' ? omdb.Rated : null,
      awards: omdb?.Awards && omdb.Awards !== 'N/A' ? omdb.Awards : null,
      productionCountries: [],
      spokenLanguages: [],
      castMembers: actors.map((name, i) => ({
        id: `omdb-${i}`,
        name,
        character: 'Cast',
        profileUrl: null,
      })),
      directors:
        omdb?.Director && omdb.Director !== 'N/A'
          ? omdb.Director.split(',').map((s) => s.trim())
          : summary.director
            ? [summary.director]
            : [],
      writers:
        omdb?.Writer && omdb.Writer !== 'N/A'
          ? omdb.Writer.split(',').map((s) => s.trim()).slice(0, 3)
          : [],
      trailer,
      watchProviders: appleUrl
        ? {
            region: region.toUpperCase(),
            link: appleUrl,
            flatrate: [],
            rent: [{ providerId: 2, name: 'Apple TV', logoUrl: null, type: 'rent' }],
            buy: [{ providerId: 2, name: 'Apple TV', logoUrl: null, type: 'buy' }],
            free: [],
          }
        : null,
      similar,
    };

    void setCache(cacheKey, detail, DETAIL_TTL);
    return detail;
  }

  if (movieId.startsWith('imdb:')) {
    const imdbId = movieId.replace('imdb:', '');
    const [omdb, similarFeed] = await Promise.all([
      fetchOmdbEnrichment({ imdbId }),
      fetchItunesRss(region.toLowerCase(), 14),
    ]);
    const title = omdb?.Title || imdbId;
    const year = omdb?.Year ? Number.parseInt(omdb.Year.slice(0, 4), 10) : null;
    const [youtubeTrailer, wiki] = await Promise.all([
      searchYoutubeTrailer(title, year),
      !omdb?.Plot || omdb.Plot === 'N/A'
        ? fetchWikipediaSummary(title, year)
        : Promise.resolve({ extract: null, thumbnail: null }),
    ]);
    const actors = omdb?.Actors ? omdb.Actors.split(',').map((a) => a.trim()) : [];
    const imdbRating = omdb?.imdbRating && omdb.imdbRating !== 'N/A' ? omdb.imdbRating : null;

    const detail: MovieDetail = {
      id: movieId,
      tmdbId: null,
      imdbId,
      title,
      overview:
        omdb?.Plot && omdb.Plot !== 'N/A'
          ? omdb.Plot
          : wiki.extract || 'Connect a TMDB or OMDb API key in Settings for rich synopsis, cast & streaming availability.',
      posterUrl:
        (omdb?.Poster && omdb.Poster !== 'N/A' ? omdb.Poster : null) || wiki.thumbnail || null,
      backdropUrl:
        (omdb?.Poster && omdb.Poster !== 'N/A' ? omdb.Poster : null) || wiki.thumbnail || null,
      releaseDate: year ? `${year}-01-01` : null,
      year,
      rating: imdbRating ? Number.parseFloat(imdbRating) : null,
      ratingSource: imdbRating ? 'IMDb' : null,
      voteCount: null,
      genres: omdb?.Genre && omdb.Genre !== 'N/A' ? omdb.Genre.split(',').map((g) => g.trim()) : ['Drama'],
      genreIds: [],
      language: 'en',
      popularity: 60,
      runtime: omdb?.Runtime ? Number.parseInt(omdb.Runtime, 10) || null : null,
      director: omdb?.Director && omdb.Director !== 'N/A' ? omdb.Director : null,
      cast: actors,
      source: 'live-fallback',
      tagline: null,
      status: 'Released',
      budget: null,
      revenue: null,
      imdbRating,
      imdbVotes: omdb?.imdbVotes && omdb.imdbVotes !== 'N/A' ? omdb.imdbVotes : null,
      rottenTomatoes: omdb?.Ratings?.find((r) => r.Source === 'Rotten Tomatoes')?.Value || null,
      metacritic: omdb?.Metascore && omdb.Metascore !== 'N/A' ? `${omdb.Metascore}/100` : null,
      rated: omdb?.Rated && omdb.Rated !== 'N/A' ? omdb.Rated : null,
      awards: omdb?.Awards && omdb.Awards !== 'N/A' ? omdb.Awards : null,
      productionCountries: [],
      spokenLanguages: [],
      castMembers: actors.map((name, i) => ({ id: `imdb-${i}`, name, character: 'Cast', profileUrl: null })),
      directors: omdb?.Director && omdb.Director !== 'N/A' ? omdb.Director.split(',').map((s) => s.trim()) : [],
      writers: omdb?.Writer && omdb.Writer !== 'N/A' ? omdb.Writer.split(',').map((s) => s.trim()).slice(0, 3) : [],
      trailer: youtubeTrailer,
      watchProviders: null,
      similar: similarFeed.slice(0, 12),
    };

    void setCache(cacheKey, detail, DETAIL_TTL);
    return detail;
  }

  throw new Error(`Unsupported movie ID: ${movieId}`);
}

export async function getOnboardingActors(region = 'US'): Promise<Array<{ id: string; name: string; imageUrl: string | null }>> {
  const { tmdbApiKey, tmdbReadToken } = await getApiKeys();
  if (tmdbApiKey || tmdbReadToken) {
    try {
      const res = await tmdbFetch<{
        results: Array<{ id: number; name: string; profile_path?: string | null; known_for_department?: string }>;
      }>('/person/popular', { page: 1, region });
      return (res.results || [])
        .filter((p) => p.known_for_department === 'Acting' || !p.known_for_department)
        .slice(0, 18)
        .map((p) => ({
          id: `tmdb-person:${p.id}`,
          name: p.name,
          imageUrl: p.profile_path ? `${TMDB_IMG}/w185${p.profile_path}` : null,
        }));
    } catch {
      // fall through
    }
  }

  // Fallback: pull live actor names via IMDb suggestion endpoint for current cinema stars
  const starQueries = ['leonardo dicaprio', 'emma stone', 'cillian murphy', 'margot robbie', 'shah rukh khan', 'song kang-ho', 'scarlett johansson', 'keanu reeves', 'florence pugh', 'timothee chalamet', 'zendaya', 'pedro pascal'];
  const fetched = await Promise.all(
    starQueries.map(async (name) => {
      try {
        const first = name[0];
        const data = await fetchJson<{ d?: ImdbSuggestionItem[] }>(
          `https://v3.sg.media-imdb.com/suggestion/${first}/${encodeURIComponent(name)}.json`,
          {},
          5000
        );
        const match = data.d?.find((i) => i.id?.startsWith('nm'));
        if (match?.l) {
          return {
            id: `imdb-person:${match.id}`,
            name: match.l,
            imageUrl: match.i?.imageUrl || null,
          };
        }
      } catch {
        // ignore
      }
      return null;
    })
  );

  return fetched.filter((x): x is { id: string; name: string; imageUrl: string | null } => x !== null);
}
