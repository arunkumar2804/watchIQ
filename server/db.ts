import fs from 'node:fs';
import path from 'node:path';
import type { Pool as PgPool } from 'pg';

export type DbDriver = 'postgres' | 'sqlite';

const POSTGRES_URL =
  process.env.DATABASE_URL?.trim() ||
  process.env.POSTGRES_URL?.trim() ||
  process.env.POSTGRES_PRISMA_URL?.trim() ||
  '';

const IS_VERCEL = Boolean(process.env.VERCEL);

const configuredSqlitePath = process.env.SQLITE_DB_PATH?.trim();
const sqlitePath = configuredSqlitePath
  ? path.resolve(configuredSqlitePath)
  : IS_VERCEL
    ? '/tmp/watchiq.sqlite'
    : path.resolve(process.cwd(), 'data', 'watchiq.sqlite');

let driver: DbDriver = POSTGRES_URL ? 'postgres' : 'sqlite';
let pgPool: PgPool | null = null;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
let sqliteDb: any = null;
let initPromise: Promise<void> | null = null;

const memoryCache = new Map<string, { payload: unknown; expiresAt: number }>();

const SCHEMA_SQL_SQLITE = `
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
    region TEXT NOT NULL DEFAULT 'IN',
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS user_preferences (
    user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    onboarding_completed INTEGER NOT NULL DEFAULT 0,
    favorite_genres TEXT NOT NULL DEFAULT '[]',
    favorite_languages TEXT NOT NULL DEFAULT '[]',
    favorite_actors TEXT NOT NULL DEFAULT '[]',
    favorite_movies TEXT NOT NULL DEFAULT '[]',
    region TEXT NOT NULL DEFAULT 'IN',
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
`;

const SCHEMA_SQL_POSTGRES = `
  CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    email TEXT UNIQUE,
    password_hash TEXT,
    password_salt TEXT,
    display_name TEXT NOT NULL,
    is_guest INTEGER NOT NULL DEFAULT 0,
    region TEXT NOT NULL DEFAULT 'IN',
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS user_preferences (
    user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    onboarding_completed INTEGER NOT NULL DEFAULT 0,
    favorite_genres TEXT NOT NULL DEFAULT '[]',
    favorite_languages TEXT NOT NULL DEFAULT '[]',
    favorite_actors TEXT NOT NULL DEFAULT '[]',
    favorite_movies TEXT NOT NULL DEFAULT '[]',
    region TEXT NOT NULL DEFAULT 'IN',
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
    id SERIAL PRIMARY KEY,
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
    expires_at BIGINT NOT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_watchlist_user ON watchlist_items(user_id);
  CREATE INDEX IF NOT EXISTS idx_history_user ON watch_history(user_id, created_at);
  CREATE INDEX IF NOT EXISTS idx_collections_user ON collections(user_id);
`;

function toPgSql(sql: string): string {
  let i = 0;
  return sql.replace(/\?/g, () => `$${++i}`);
}

export async function initDb(): Promise<void> {
  if (initPromise) return initPromise;
  initPromise = (async () => {
    if (POSTGRES_URL) {
      const { Pool } = await import('pg');
      const isLocalPg = /localhost|127\.0\.0\.1/.test(POSTGRES_URL);
      pgPool = new Pool({
        connectionString: POSTGRES_URL,
        ssl: isLocalPg ? undefined : { rejectUnauthorized: false },
        max: 5,
        idleTimeoutMillis: 15_000,
      });
      await pgPool.query(SCHEMA_SQL_POSTGRES);
      driver = 'postgres';
      return;
    }

    // Dynamically import node:sqlite only when Postgres URL is absent
    // so serverless runtimes (Vercel Node 20/22) never crash on import
    fs.mkdirSync(path.dirname(sqlitePath), { recursive: true });
    const sqliteMod = await import('node:sqlite');
    sqliteDb = new sqliteMod.DatabaseSync(sqlitePath);
    sqliteDb.exec(SCHEMA_SQL_SQLITE);
    driver = 'sqlite';
  })().catch((err) => {
    initPromise = null;
    throw err;
  });
  return initPromise;
}

export function getDbInfo(): { driver: DbDriver; persistent: boolean; label: string } {
  if (driver === 'postgres') {
    return {
      driver: 'postgres',
      persistent: true,
      label: 'PostgreSQL Cloud Database',
    };
  }
  return {
    driver: 'sqlite',
    persistent: !IS_VERCEL,
    label: IS_VERCEL
      ? 'Ephemeral SQLite (/tmp) — add DATABASE_URL in Vercel for permanent persistence'
      : `SQLite (${path.basename(sqlitePath)})`,
  };
}

export function getDatabasePath(): string {
  return driver === 'postgres' ? 'PostgreSQL (DATABASE_URL)' : sqlitePath;
}

export async function dbGet<T>(sql: string, params: unknown[] = []): Promise<T | undefined> {
  await initDb();
  if (driver === 'postgres' && pgPool) {
    const res = await pgPool.query(toPgSql(sql), params);
    return res.rows[0] as T | undefined;
  }
  return sqliteDb.prepare(sql).get(...params) as T | undefined;
}

export async function dbAll<T>(sql: string, params: unknown[] = []): Promise<T[]> {
  await initDb();
  if (driver === 'postgres' && pgPool) {
    const res = await pgPool.query(toPgSql(sql), params);
    return res.rows as T[];
  }
  return sqliteDb.prepare(sql).all(...params) as T[];
}

export async function dbRun(sql: string, params: unknown[] = []): Promise<void> {
  await initDb();
  if (driver === 'postgres' && pgPool) {
    await pgPool.query(toPgSql(sql), params);
    return;
  }
  sqliteDb.prepare(sql).run(...params);
}

/* ======================== CACHE HELPERS ======================== */

export async function getCache<T>(key: string): Promise<T | null> {
  const mem = memoryCache.get(key);
  if (mem && Date.now() <= mem.expiresAt) {
    return mem.payload as T;
  }
  try {
    const row = await dbGet<{ payload_json: string; expires_at: number | string }>(
      'SELECT payload_json, expires_at FROM api_cache WHERE cache_key = ?',
      [key]
    );
    if (!row) return null;
    const expiresAt = Number(row.expires_at);
    if (Date.now() > expiresAt) return null;
    const parsed = JSON.parse(row.payload_json) as T;
    memoryCache.set(key, { payload: parsed, expiresAt });
    return parsed;
  } catch {
    return null;
  }
}

export async function getCacheWithStale<T>(
  key: string
): Promise<{ value: T; isStale: boolean } | null> {
  const mem = memoryCache.get(key);
  if (mem) {
    return { value: mem.payload as T, isStale: Date.now() > mem.expiresAt };
  }
  try {
    const row = await dbGet<{ payload_json: string; expires_at: number | string }>(
      'SELECT payload_json, expires_at FROM api_cache WHERE cache_key = ?',
      [key]
    );
    if (!row) return null;
    const expiresAt = Number(row.expires_at);
    const parsed = JSON.parse(row.payload_json) as T;
    memoryCache.set(key, { payload: parsed, expiresAt });
    return { value: parsed, isStale: Date.now() > expiresAt };
  } catch {
    return null;
  }
}

export async function setCache<T>(key: string, payload: T, ttlMs: number): Promise<void> {
  const expiresAt = Date.now() + ttlMs;
  memoryCache.set(key, { payload, expiresAt });
  if (memoryCache.size > 400) {
    const firstKey = memoryCache.keys().next().value;
    if (firstKey) memoryCache.delete(firstKey);
  }
  try {
    await dbRun(
      `INSERT INTO api_cache (cache_key, payload_json, expires_at)
       VALUES (?, ?, ?)
       ON CONFLICT(cache_key) DO UPDATE SET
         payload_json = excluded.payload_json,
         expires_at = excluded.expires_at`,
      [key, JSON.stringify(payload), expiresAt]
    );
  } catch {
    // Non-fatal cache write failure
  }
}

export function clearMemoryCache(): void {
  memoryCache.clear();
}

export async function clearAllCache(): Promise<void> {
  memoryCache.clear();
  try {
    await dbRun('DELETE FROM api_cache');
  } catch {
    // non-fatal
  }
}

/* ======================== SETTINGS HELPERS ======================== */

export async function getSetting(key: string): Promise<string | null> {
  try {
    const row = await dbGet<{ value: string }>(
      'SELECT value FROM app_settings WHERE key = ?',
      [key]
    );
    return row ? row.value : null;
  } catch {
    return null;
  }
}

export async function setSetting(key: string, value: string): Promise<void> {
  await dbRun(
    `INSERT INTO app_settings (key, value, updated_at)
     VALUES (?, ?, ?)
     ON CONFLICT(key) DO UPDATE SET
       value = excluded.value,
       updated_at = excluded.updated_at`,
    [key, value, new Date().toISOString()]
  );
}

export async function deleteSetting(key: string): Promise<void> {
  await dbRun('DELETE FROM app_settings WHERE key = ?', [key]);
}

export async function pruneExpiredCache(): Promise<void> {
  try {
    await dbRun('DELETE FROM api_cache WHERE expires_at < ?', [Date.now()]);
  } catch {
    // non-fatal
  }
}
