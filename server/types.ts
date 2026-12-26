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
  rating: number | null; // IMDb if enriched, else TMDB/community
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
  // Personalized enrichment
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
  personalRating: number | null; // 1..10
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

export interface DiscoveryFilters {
  query?: string;
  genre?: string;
  language?: string;
  mood?: string;
  yearFrom?: number;
  yearTo?: number;
  minRating?: number;
  sortBy?: string;
  page?: number;
}

export interface ApiStatus {
  mode: DataSourceMode;
  tmdbConfigured: boolean;
  omdbConfigured: boolean;
  youtubeConfigured: boolean;
  region: string;
  database: 'postgres' | 'sqlite';
  persistent: boolean;
  message: string;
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
