import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';

const configuredPath = process.env.SQLITE_DB_PATH?.trim();
const dbPath = configuredPath
  ? path.resolve(configuredPath)
  : path.resolve(process.cwd(), 'data', 'watchiq.sqlite');

fs.mkdirSync(path.dirname(dbPath), { recursive: true });

export const db = new DatabaseSync(dbPath);

// Enable WAL mode & foreign keys for reliability and concurrency
db.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA foreign_keys = ON;
  PRAGMA synchronous = NORMAL;

  CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    email TEXT UNIQUE,
    password_hash TEXT,
    password_salt TEXT,
    display_name TEXT NOT NULL,
    is_guest INTEGER NOT NULL DEFAULT 0,
    region TEXT NOT NULL DEFAULT 'US',
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS user_preferences (
    user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    onboarding_completed INTEGER NOT NULL DEFAULT 0,
    favorite_genres TEXT NOT NULL DEFAULT '[]',
    favorite_languages TEXT NOT NULL DEFAULT '[]',
    favorite_actors TEXT NOT NULL DEFAULT '[]',
    favorite_movies TEXT NOT NULL DEFAULT '[]',
    region TEXT NOT NULL DEFAULT 'US',
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS watchlist_items (
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    movie_id TEXT NOT NULL,
    movie_json TEXT NOT NULL,
    in_watchlist INTEGER NOT NULL DEFAULT 0,
    watched INTEGER NOT NULL DEFAULT 0,
    liked INTEGER NOT NULL DEFAULT 0,
    disliked INTEGER NOT NULL DEFAULT 0,
    personal_rating INTEGER,
    review_note TEXT,
    watched_at TEXT,
    updated_at TEXT NOT NULL,
    PRIMARY KEY (user_id, movie_id)
  );

  CREATE TABLE IF NOT EXISTS collections (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    accent_color TEXT NOT NULL DEFAULT '#E8B95B',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS collection_movies (
    collection_id TEXT NOT NULL REFERENCES collections(id) ON DELETE CASCADE,
    movie_id TEXT NOT NULL,
    movie_json TEXT NOT NULL,
    added_at TEXT NOT NULL,
    PRIMARY KEY (collection_id, movie_id)
  );

  CREATE TABLE IF NOT EXISTS watch_history (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    movie_id TEXT NOT NULL,
    event_type TEXT NOT NULL,
    movie_json TEXT,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS app_settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS api_cache (
    cache_key TEXT PRIMARY KEY,
    payload_json TEXT NOT NULL,
    expires_at INTEGER NOT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_watchlist_user ON watchlist_items(user_id);
  CREATE INDEX IF NOT EXISTS idx_history_user ON watch_history(user_id, created_at);
  CREATE INDEX IF NOT EXISTS idx_collections_user ON collections(user_id);
`);

const memoryCache = new Map<string, { payload: unknown; expiresAt: number }>();

export function getCache<T>(key: string): T | null {
  const mem = memoryCache.get(key);
  if (mem) {
    if (Date.now() <= mem.expiresAt) return mem.payload as T;
  }
  try {
    const row = db
      .prepare('SELECT payload_json, expires_at FROM api_cache WHERE cache_key = ?')
      .get(key) as { payload_json: string; expires_at: number } | undefined;
    if (!row) return null;
    if (Date.now() > row.expires_at) {
      return null;
    }
    const parsed = JSON.parse(row.payload_json) as T;
    memoryCache.set(key, { payload: parsed, expiresAt: row.expires_at });
    return parsed;
  } catch {
    return null;
  }
}

export function getCacheWithStale<T>(key: string): { value: T; isStale: boolean } | null {
  const mem = memoryCache.get(key);
  if (mem) {
    return { value: mem.payload as T, isStale: Date.now() > mem.expiresAt };
  }
  try {
    const row = db
      .prepare('SELECT payload_json, expires_at FROM api_cache WHERE cache_key = ?')
      .get(key) as { payload_json: string; expires_at: number } | undefined;
    if (!row) return null;
    const parsed = JSON.parse(row.payload_json) as T;
    memoryCache.set(key, { payload: parsed, expiresAt: row.expires_at });
    return { value: parsed, isStale: Date.now() > row.expires_at };
  } catch {
    return null;
  }
}

export function setCache<T>(key: string, payload: T, ttlMs: number): void {
  const expiresAt = Date.now() + ttlMs;
  memoryCache.set(key, { payload, expiresAt });
  if (memoryCache.size > 400) {
    const firstKey = memoryCache.keys().next().value;
    if (firstKey) memoryCache.delete(firstKey);
  }
  try {
    db.prepare(
      `INSERT INTO api_cache (cache_key, payload_json, expires_at)
       VALUES (?, ?, ?)
       ON CONFLICT(cache_key) DO UPDATE SET
         payload_json = excluded.payload_json,
         expires_at = excluded.expires_at`
    ).run(key, JSON.stringify(payload), expiresAt);
  } catch {
    // Non-fatal cache write failure
  }
}

export function clearMemoryCache(): void {
  memoryCache.clear();
}

export function getSetting(key: string): string | null {
  const row = db.prepare('SELECT value FROM app_settings WHERE key = ?').get(key) as
    | { value: string }
    | undefined;
  return row ? row.value : null;
}

export function setSetting(key: string, value: string): void {
  db.prepare(
    `INSERT INTO app_settings (key, value, updated_at)
     VALUES (?, ?, ?)
     ON CONFLICT(key) DO UPDATE SET
       value = excluded.value,
       updated_at = excluded.updated_at`
  ).run(key, value, new Date().toISOString());
}

export function deleteSetting(key: string): void {
  db.prepare('DELETE FROM app_settings WHERE key = ?').run(key);
}

export function pruneExpiredCache(): void {
  db.prepare('DELETE FROM api_cache WHERE expires_at < ?').run(Date.now());
}

export function getDatabasePath(): string {
  return dbPath;
}
