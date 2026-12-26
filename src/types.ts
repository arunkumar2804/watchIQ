export type DataSourceMode = 'tmdb' | 'live-fallback';

export interface CastMember {
  id: string;
  name: string;
  character: string;
  profileUrl: string | null;
}

export interface WatchProviderItem {
  providerId: number;
  name: string;
  logoUrl: string | null;
  type: 'flatrate' | 'rent' | 'buy' | 'free';
}

export interface WatchAvailability {
  region: string;
  link: string | null;
  flatrate: WatchProviderItem[];
  rent: WatchProviderItem[];
  buy: WatchProviderItem[];
  free: WatchProviderItem[];
}

export interface TrailerInfo {
  key: string | null;
  site: 'YouTube' | 'iTunes' | 'Direct';
  url: string | null;
  embedUrl: string | null;
  name: string;
  official: boolean;
}

export interface MovieSummary {
  id: string;
  tmdbId: number | null;
  imdbId: string | null;
  title: string;
  originalTitle?: string;
  overview: string;
  posterUrl: string | null;
  backdropUrl: string | null;
  releaseDate: string | null;
  year: number | null;
  rating: number | null;
  ratingSource: 'IMDb' | 'TMDB' | 'iTunes' | null;
  voteCount: number | null;
  genres: string[];
  genreIds: number[];
  language: string | null;
  popularity: number;
  runtime: number | null;
  director?: string | null;
  cast?: string[];
  previewVideoUrl?: string | null;
  source: DataSourceMode;
  matchScore?: number;
  matchReasons?: string[];
  moodTags?: string[];
}

export interface MovieDetail extends MovieSummary {
  tagline: string | null;
  status: string | null;
  budget: number | null;
  revenue: number | null;
  imdbRating: string | null;
  imdbVotes: string | null;
  rottenTomatoes: string | null;
  metacritic: string | null;
  rated: string | null;
  awards: string | null;
  productionCountries: string[];
  spokenLanguages: string[];
  castMembers: CastMember[];
  directors: string[];
  writers: string[];
  trailer: TrailerInfo | null;
  watchProviders: WatchAvailability | null;
  similar: MovieSummary[];
}

export interface UserRecord {
  id: string;
  email: string | null;
  displayName: string;
  isGuest: boolean;
  createdAt: string;
  region: string;
}

export interface UserPreferences {
  userId: string;
  onboardingCompleted: boolean;
  favoriteGenres: string[];
  favoriteLanguages: string[];
  favoriteActors: string[];
  favoriteMovies: Array<{
    id: string;
    title: string;
    posterUrl: string | null;
    genres: string[];
    year: number | null;
  }>;
  region: string;
  updatedAt: string;
}

export interface WatchlistEntry {
  userId: string;
  movieId: string;
  movie: MovieSummary;
  inWatchlist: boolean;
  watched: boolean;
  liked: boolean;
  disliked: boolean;
  personalRating: number | null;
  reviewNote: string | null;
  watchedAt: string | null;
  updatedAt: string;
}

export interface CollectionRecord {
  id: string;
  userId: string;
  name: string;
  description: string;
  accentColor: string;
  createdAt: string;
  updatedAt: string;
  movies: MovieSummary[];
}

export interface MoodItem {
  id: string;
  label: string;
  description: string;
  color: string;
}

export interface ApiStatus {
  mode: DataSourceMode;
  tmdbConfigured: boolean;
  omdbConfigured: boolean;
  youtubeConfigured: boolean;
  region: string;
  database: 'postgres' | 'sqlite';
  persistent?: boolean;
  message: string;
  moods: MoodItem[];
  dbPath?: string;
}

export interface ParsedSearchQuery {
  originalQuery: string;
  cleanQuery: string;
  genres: string[];
  genreIds: number[];
  languages: string[];
  moods: string[];
  yearFrom: number | null;
  yearTo: number | null;
  minRating: number | null;
  personHint: string | null;
  similarToTitle: string | null;
  sortBy: string | null;
  insights: string[];
}

export interface HomeFeedResponse {
  mode: DataSourceMode;
  region: string;
  regionLabel?: string;
  hero: MovieSummary[];
  regionalHits?: MovieSummary[];
  internationalPicks?: MovieSummary[];
  forYou: MovieSummary[];
  trending: MovieSummary[];
  nowPlaying: MovieSummary[];
  upcoming: MovieSummary[];
  topRated: MovieSummary[];
  worldCinema: MovieSummary[];
}

export interface DiscoverResponse {
  mode: DataSourceMode;
  parsed: ParsedSearchQuery;
  movies: MovieSummary[];
  page: number;
  totalResults: number;
}

export interface ViewingStats {
  totalWatchlist: number;
  totalWatched: number;
  totalLiked: number;
  totalDisliked: number;
  totalRated: number;
  averagePersonalRating: number | null;
  totalHoursWatched: number;
  favoriteGenres: Array<{ genre: string; count: number; percentage: number }>;
  languageBreakdown: Array<{ language: string; code: string; count: number }>;
  ratingDistribution: Array<{ rating: number; count: number }>;
  monthlyActivity: Array<{ month: string; count: number }>;
  topDirectors: Array<{ name: string; count: number }>;
  collectionsCount: number;
  decadeBreakdown: Array<{ decade: string; count: number }>;
}

export type ActiveView = 'home' | 'discover' | 'watchlist' | 'stats';

export const ALL_GENRES = [
  'Action',
  'Adventure',
  'Animation',
  'Comedy',
  'Crime',
  'Documentary',
  'Drama',
  'Family',
  'Fantasy',
  'History',
  'Horror',
  'Music',
  'Mystery',
  'Romance',
  'Sci-Fi',
  'Thriller',
  'War',
  'Western',
];

export const ALL_LANGUAGES = [
  { code: 'en', label: 'English' },
  { code: 'hi', label: 'Hindi' },
  { code: 'ko', label: 'Korean' },
  { code: 'ja', label: 'Japanese' },
  { code: 'ta', label: 'Tamil' },
  { code: 'te', label: 'Telugu' },
  { code: 'ml', label: 'Malayalam' },
  { code: 'fr', label: 'French' },
  { code: 'es', label: 'Spanish' },
  { code: 'de', label: 'German' },
  { code: 'it', label: 'Italian' },
  { code: 'zh', label: 'Chinese' },
];

export const REGIONS = [
  { code: 'IN', label: 'India', short: 'IN' },
  { code: 'US', label: 'United States', short: 'US' },
  { code: 'GB', label: 'United Kingdom', short: 'UK' },
  { code: 'KR', label: 'South Korea', short: 'KR' },
  { code: 'JP', label: 'Japan', short: 'JP' },
  { code: 'FR', label: 'France', short: 'FR' },
  { code: 'ES', label: 'Spain', short: 'ES' },
  { code: 'DE', label: 'Germany', short: 'DE' },
  { code: 'IT', label: 'Italy', short: 'IT' },
  { code: 'CA', label: 'Canada', short: 'CA' },
  { code: 'AU', label: 'Australia', short: 'AU' },
  { code: 'BR', label: 'Brazil', short: 'BR' },
  { code: 'SG', label: 'Singapore', short: 'SG' },
];
