import crypto from 'node:crypto';
import type { Request, Response, NextFunction } from 'express';
import { dbAll, dbGet, dbRun } from './db.js';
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
    const payload = JSON.parse(
      Buffer.from(encodedPayload, 'base64url').toString('utf8')
    ) as TokenPayload;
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
  const isSecure = process.env.NODE_ENV === 'production' || Boolean(process.env.VERCEL);
  res.cookie(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: isSecure,
    maxAge: SESSION_MAX_AGE_MS,
    path: '/',
  });
}

export function clearSessionCookie(res: Response): void {
  res.clearCookie(SESSION_COOKIE_NAME, { path: '/' });
}

export async function getUserById(userId: string): Promise<UserRecord | null> {
  const row = await dbGet<{
    id: string;
    email: string | null;
    display_name: string;
    is_guest: number;
    region: string;
    created_at: string;
  }>(
    `SELECT id, email, display_name, is_guest, region, created_at
     FROM users WHERE id = ?`,
    [userId]
  );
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

export async function createGuestUser(defaultRegion = 'IN'): Promise<UserRecord> {
  const id = `guest_${crypto.randomUUID()}`;
  const now = new Date().toISOString();
  const displayName = 'Cinema Guest';
  await dbRun(
    `INSERT INTO users (id, email, password_hash, password_salt, display_name, is_guest, region, created_at)
     VALUES (?, NULL, NULL, NULL, ?, 1, ?, ?)`,
    [id, displayName, defaultRegion, now]
  );

  await dbRun(
    `INSERT INTO user_preferences (user_id, onboarding_completed, favorite_genres, favorite_languages, favorite_actors, favorite_movies, region, updated_at)
     VALUES (?, 0, '[]', '[]', '[]', '[]', ?, ?)`,
    [id, defaultRegion, now]
  );

  return { id, email: null, displayName, isGuest: true, region: defaultRegion, createdAt: now };
}

export async function migrateGuestData(guestUserId: string, targetUserId: string): Promise<void> {
  if (guestUserId === targetUserId) return;
  const now = new Date().toISOString();

  const guestItems = await dbAll<{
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
  }>('SELECT * FROM watchlist_items WHERE user_id = ?', [guestUserId]);

  for (const item of guestItems) {
    await dbRun(
      `INSERT INTO watchlist_items
       (user_id, movie_id, movie_json, in_watchlist, watched, liked, disliked, personal_rating, review_note, watched_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT (user_id, movie_id) DO NOTHING`,
      [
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
        item.updated_at || now,
      ]
    );
  }

  await dbRun('UPDATE collections SET user_id = ? WHERE user_id = ?', [targetUserId, guestUserId]);

  const guestPref = await dbGet<{
    onboarding_completed: number;
    favorite_genres: string;
    favorite_languages: string;
    favorite_actors: string;
    favorite_movies: string;
    region: string;
  }>('SELECT * FROM user_preferences WHERE user_id = ?', [guestUserId]);

  const targetPref = await dbGet<{ onboarding_completed: number }>(
    'SELECT onboarding_completed FROM user_preferences WHERE user_id = ?',
    [targetUserId]
  );

  if (
    guestPref &&
    guestPref.onboarding_completed &&
    (!targetPref || !targetPref.onboarding_completed)
  ) {
    await dbRun(
      `INSERT INTO user_preferences (user_id, onboarding_completed, favorite_genres, favorite_languages, favorite_actors, favorite_movies, region, updated_at)
       VALUES (?, 1, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(user_id) DO UPDATE SET
         onboarding_completed = 1,
         favorite_genres = excluded.favorite_genres,
         favorite_languages = excluded.favorite_languages,
         favorite_actors = excluded.favorite_actors,
         favorite_movies = excluded.favorite_movies,
         region = excluded.region,
         updated_at = excluded.updated_at`,
      [
        targetUserId,
        guestPref.favorite_genres,
        guestPref.favorite_languages,
        guestPref.favorite_actors,
        guestPref.favorite_movies,
        guestPref.region,
        now,
      ]
    );
  }
}

export interface AuthenticatedRequest extends Request {
  user?: UserRecord;
}

export function attachOptionalUser(
  req: AuthenticatedRequest,
  _res: Response,
  next: NextFunction
): void {
  const token = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
  const payload = verifySessionToken(token);
  if (!payload) {
    next();
    return;
  }
  getUserById(payload.sub)
    .then((user) => {
      if (user) req.user = user;
      next();
    })
    .catch(() => next());
}

export async function ensureUser(
  req: AuthenticatedRequest,
  res: Response,
  defaultRegion = 'IN'
): Promise<UserRecord> {
  if (req.user) return req.user;
  const guest = await createGuestUser(defaultRegion);
  setSessionCookie(res, guest);
  req.user = guest;
  return guest;
}
