import crypto from 'node:crypto';
import type { Request, Response, NextFunction } from 'express';
import { db } from './db.js';
import type { UserRecord } from './types.js';

export const SESSION_COOKIE_NAME = 'watchiq_session';
const SESSION_MAX_AGE_MS = 1000 * 60 * 60 * 24 * 30; // 30 days

const AUTH_SECRET =
  process.env.AUTH_SECRET?.trim() ||
  'watchiq-local-dev-secret-rotate-in-production-3a9b7c1d5e';

interface TokenPayload {
  sub: string;
  isGuest: boolean;
  exp: number;
}

export function hashPassword(password: string): { hash: string; salt: string } {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return { hash, salt };
}

export function verifyPassword(password: string, salt: string, expectedHash: string): boolean {
  const derived = crypto.scryptSync(password, salt, 64);
  const expected = Buffer.from(expectedHash, 'hex');
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

export function signSessionToken(user: UserRecord): string {
  const payload: TokenPayload = {
    sub: user.id,
    isGuest: user.isGuest,
    exp: Date.now() + SESSION_MAX_AGE_MS,
  };
  const encodedPayload = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const signature = crypto
    .createHmac('sha256', AUTH_SECRET)
    .update(encodedPayload)
    .digest('base64url');
  return `${encodedPayload}.${signature}`;
}

export function verifySessionToken(token: string | undefined): TokenPayload | null {
  if (!token || !token.includes('.')) return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encodedPayload, signature] = parts;
  const expectedSig = crypto
    .createHmac('sha256', AUTH_SECRET)
    .update(encodedPayload)
    .digest('base64url');

  const sigBuf = Buffer.from(signature);
  const expectedBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expectedBuf.length) return null;
  if (!crypto.timingSafeEqual(sigBuf, expectedBuf)) return null;

  try {
    const payload = JSON.parse(Buffer.from(encodedPayload, 'base64url').toString('utf8')) as TokenPayload;
    if (!payload.sub || typeof payload.exp !== 'number' || Date.now() > payload.exp) {
      return null;
    }
    return payload;
  } catch {
    return null;
  }
}

export function setSessionCookie(res: Response, user: UserRecord): void {
  const token = signSessionToken(user);
  res.cookie(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    maxAge: SESSION_MAX_AGE_MS,
    path: '/',
  });
}

export function clearSessionCookie(res: Response): void {
  res.clearCookie(SESSION_COOKIE_NAME, { path: '/' });
}

export function getUserById(userId: string): UserRecord | null {
  const row = db
    .prepare(
      `SELECT id, email, display_name, is_guest, region, created_at
       FROM users WHERE id = ?`
    )
    .get(userId) as
    | {
        id: string;
        email: string | null;
        display_name: string;
        is_guest: number;
        region: string;
        created_at: string;
      }
    | undefined;
  if (!row) return null;
  return {
    id: row.id,
    email: row.email,
    displayName: row.display_name,
    isGuest: Boolean(row.is_guest),
    region: row.region,
    createdAt: row.created_at,
  };
}

export function createGuestUser(defaultRegion = 'IN'): UserRecord {
  const id = `guest_${crypto.randomUUID()}`;
  const now = new Date().toISOString();
  const displayName = 'Cinema Guest';
  db.prepare(
    `INSERT INTO users (id, email, password_hash, password_salt, display_name, is_guest, region, created_at)
     VALUES (?, NULL, NULL, NULL, ?, 1, ?, ?)`
  ).run(id, displayName, defaultRegion, now);

  db.prepare(
    `INSERT INTO user_preferences (user_id, onboarding_completed, favorite_genres, favorite_languages, favorite_actors, favorite_movies, region, updated_at)
     VALUES (?, 0, '[]', '[]', '[]', '[]', ?, ?)`
  ).run(id, defaultRegion, now);

  return { id, email: null, displayName, isGuest: true, region: defaultRegion, createdAt: now };
}

export function migrateGuestData(guestUserId: string, targetUserId: string): void {
  if (guestUserId === targetUserId) return;
  const now = new Date().toISOString();

  // Merge watchlist items without overwriting existing target items
  const guestItems = db
    .prepare('SELECT * FROM watchlist_items WHERE user_id = ?')
    .all(guestUserId) as Array<{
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

  const insertWatch = db.prepare(`
    INSERT OR IGNORE INTO watchlist_items
    (user_id, movie_id, movie_json, in_watchlist, watched, liked, disliked, personal_rating, review_note, watched_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  for (const item of guestItems) {
    insertWatch.run(
      targetUserId,
      item.movie_id,
      item.movie_json,
      item.in_watchlist,
      item.watched,
      item.liked,
      item.disliked,
      item.personal_rating,
      item.review_note,
      item.watched_at,
      item.updated_at || now
    );
  }

  // Transfer collections
  db.prepare('UPDATE collections SET user_id = ? WHERE user_id = ?').run(targetUserId, guestUserId);

  // Copy onboarding preferences if target hasn't completed onboarding yet
  const guestPref = db
    .prepare('SELECT * FROM user_preferences WHERE user_id = ?')
    .get(guestUserId) as
    | {
        onboarding_completed: number;
        favorite_genres: string;
        favorite_languages: string;
        favorite_actors: string;
        favorite_movies: string;
        region: string;
      }
    | undefined;
  const targetPref = db
    .prepare('SELECT onboarding_completed FROM user_preferences WHERE user_id = ?')
    .get(targetUserId) as { onboarding_completed: number } | undefined;

  if (guestPref && guestPref.onboarding_completed && (!targetPref || !targetPref.onboarding_completed)) {
    db.prepare(
      `INSERT INTO user_preferences (user_id, onboarding_completed, favorite_genres, favorite_languages, favorite_actors, favorite_movies, region, updated_at)
       VALUES (?, 1, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(user_id) DO UPDATE SET
         onboarding_completed = 1,
         favorite_genres = excluded.favorite_genres,
         favorite_languages = excluded.favorite_languages,
         favorite_actors = excluded.favorite_actors,
         favorite_movies = excluded.favorite_movies,
         region = excluded.region,
         updated_at = excluded.updated_at`
    ).run(
      targetUserId,
      guestPref.favorite_genres,
      guestPref.favorite_languages,
      guestPref.favorite_actors,
      guestPref.favorite_movies,
      guestPref.region,
      now
    );
  }
}

export interface AuthenticatedRequest extends Request {
  user?: UserRecord;
}

export function attachOptionalUser(req: AuthenticatedRequest, _res: Response, next: NextFunction): void {
  const token = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
  const payload = verifySessionToken(token);
  if (payload) {
    const user = getUserById(payload.sub);
    if (user) {
      req.user = user;
    }
  }
  next();
}

export function ensureUser(req: AuthenticatedRequest, res: Response, defaultRegion = 'IN'): UserRecord {
  if (req.user) return req.user;
  const guest = createGuestUser(defaultRegion);
  setSessionCookie(res, guest);
  req.user = guest;
  return guest;
}
