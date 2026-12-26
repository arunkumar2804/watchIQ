import type {
  ApiStatus,
  CollectionRecord,
  DiscoverResponse,
  HomeFeedResponse,
  MovieDetail,
  MovieSummary,
  UserPreferences,
  UserRecord,
  ViewingStats,
  WatchlistEntry,
} from './types';

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const res = await fetch(path, {
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      ...(options.headers || {}),
    },
    ...options,
  });

  if (!res.ok) {
    let message = `Request failed (${res.status})`;
    try {
      const err = (await res.json()) as { error?: string };
      if (err?.error) message = err.error;
    } catch {
      // ignore
    }
    throw new Error(message);
  }

  return (await res.json()) as T;
}

export const api = {
  getStatus: () => request<ApiStatus>('/api/status'),

  getMaskedKeys: () =>
    request<{ tmdbApiKey: string; tmdbReadToken: string; omdbApiKey: string; youtubeApiKey: string }>(
      '/api/settings/keys'
    ),

  saveKeys: (payload: {
    tmdbApiKey?: string;
    tmdbReadToken?: string;
    omdbApiKey?: string;
    youtubeApiKey?: string;
    clearKeys?: boolean;
  }) =>
    request<ApiStatus>('/api/settings/keys', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  me: () =>
    request<{
      user: UserRecord;
      preferences: UserPreferences;
      watchlist: WatchlistEntry[];
      collections: CollectionRecord[];
    }>('/api/auth/me'),

  register: (payload: { email: string; password: string; displayName: string }) =>
    request<{
      user: UserRecord;
      preferences: UserPreferences;
      watchlist: WatchlistEntry[];
      collections: CollectionRecord[];
    }>('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  login: (payload: { email: string; password: string }) =>
    request<{
      user: UserRecord;
      preferences: UserPreferences;
      watchlist: WatchlistEntry[];
      collections: CollectionRecord[];
    }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  logout: () => request<{ ok: boolean }>('/api/auth/logout', { method: 'POST' }),

  savePreferences: (payload: Partial<UserPreferences>) =>
    request<UserPreferences>('/api/preferences', {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),

  getOnboardingActors: () =>
    request<{ actors: Array<{ id: string; name: string; imageUrl: string | null }> }>(
      '/api/onboarding/actors'
    ),

  getHomeFeed: (region?: string) => {
    const qs = region ? `?region=${encodeURIComponent(region)}` : '';
    return request<HomeFeedResponse>(`/api/movies/home${qs}`);
  },

  discover: (params: {
    q?: string;
    genre?: string;
    language?: string;
    mood?: string;
    yearFrom?: number | string;
    yearTo?: number | string;
    minRating?: number | string;
    sortBy?: string;
    page?: number;
    region?: string;
  }) => {
    const sp = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => {
      if (v !== undefined && v !== null && String(v).trim() !== '') {
        sp.set(k, String(v));
      }
    });
    return request<DiscoverResponse>(`/api/movies/discover?${sp.toString()}`);
  },

  getMovieDetails: (id: string, region?: string) => {
    const qs = region ? `?region=${encodeURIComponent(region)}` : '';
    return request<MovieDetail>(`/api/movies/${encodeURIComponent(id)}${qs}`);
  },

  surpriseMe: (mood?: string) => {
    const qs = mood ? `?mood=${encodeURIComponent(mood)}` : '';
    return request<{ movie: MovieDetail | MovieSummary }>(`/api/movies/surprise${qs}`);
  },

  updateWatchlistItem: (
    movieId: string,
    payload: {
      movie?: MovieSummary;
      inWatchlist?: boolean;
      watched?: boolean;
      liked?: boolean;
      disliked?: boolean;
      personalRating?: number | null;
      reviewNote?: string | null;
    }
  ) =>
    request<{ entry?: WatchlistEntry; removed?: boolean; items: WatchlistEntry[] }>(
      `/api/watchlist/${encodeURIComponent(movieId)}`,
      {
        method: 'PUT',
        body: JSON.stringify(payload),
      }
    ),

  createCollection: (payload: { name: string; description?: string; accentColor?: string }) =>
    request<{ collections: CollectionRecord[]; createdId: string }>('/api/collections', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  deleteCollection: (id: string) =>
    request<{ collections: CollectionRecord[] }>(`/api/collections/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),

  addMovieToCollection: (collectionId: string, movie: MovieSummary) =>
    request<{ collections: CollectionRecord[] }>(
      `/api/collections/${encodeURIComponent(collectionId)}/movies`,
      {
        method: 'POST',
        body: JSON.stringify({ movie }),
      }
    ),

  removeMovieFromCollection: (collectionId: string, movieId: string) =>
    request<{ collections: CollectionRecord[] }>(
      `/api/collections/${encodeURIComponent(collectionId)}/movies/${encodeURIComponent(movieId)}`,
      {
        method: 'DELETE',
      }
    ),

  getStats: () => request<ViewingStats>('/api/stats'),
};
