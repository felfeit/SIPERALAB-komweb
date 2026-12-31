import type { Cookies } from '@sveltejs/kit';
import bcrypt from 'bcryptjs';
import { and, eq } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '#lib/server/db/index.ts';
import { picSessions, picUsers, type PicRole } from '#lib/server/db/schema.ts';
import { generateRawToken, hashToken } from '#lib/server/services/tokens.ts';

export const PIC_SESSION_COOKIE = 'siperalab_pic_session';
export const PIC_SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days
export const DEMO_PIC_EMAIL = 'demo.pic@informatika.kampus.ac.id';

export interface AuthenticatedPicUser {
	id: string;
	name: string;
	nip: string;
	email: string;
	labName: string;
	role: PicRole;
	isDemoAccount: boolean;
}

export const picLoginSchema = z.object({
	email: z.string().trim().toLowerCase().email('Format email PIC tidak valid.'),
	password: z.string().min(6, 'Kata sandi minimal 6 karakter.')
});

// ============================================================================
// Pure Session & Path Guard Helpers
// ============================================================================

/**
 * Generate a 32-byte cryptographically random session token and its SHA-256 hash.
 */
export function createSessionTokenPair(): { rawToken: string; hashedId: string } {
	const rawToken = generateRawToken(32);
	return { rawToken, hashedId: hashToken(rawToken) };
}

/**
 * Hash a raw session cookie value into the `pic_sessions.id` primary key.
 */
export function hashSessionToken(rawToken: string): string {
	return hashToken(rawToken);
}

/**
 * Compute session expiration timestamp (+7 days by default).
 */
export function computePicSessionExpiry(now: Date = new Date()): Date {
	return new Date(now.getTime() + PIC_SESSION_TTL_MS);
}

/**
 * Check whether a session is still unexpired relative to `now`.
 */
export function isPicSessionValid(expiresAt: Date, now: Date = new Date()): boolean {
	return expiresAt.getTime() > now.getTime();
}

/**
 * Determine if a pathname requires an authenticated PIC session.
 * All `/pic/*` (except `/pic/login`) and `/api/v1/pic/*` routes are protected.
 */
export function isProtectedPicPath(pathname: string): boolean {
	if (pathname === '/pic/login' || pathname.startsWith('/pic/login/')) {
		return false;
	}
	return (
		pathname === '/pic' ||
		pathname.startsWith('/pic/') ||
		pathname === '/api/v1/pic' ||
		pathname.startsWith('/api/v1/pic/')
	);
}

// ============================================================================
// Database Authentication & Session Persistence
// ============================================================================

/**
 * Verify PIC email & password against `pic_users`. Never returns `passwordHash`.
 */
export async function authenticatePicCredentials(
	email: string,
	password: string
): Promise<AuthenticatedPicUser | null> {
	const normalizedEmail = email.trim().toLowerCase();
	const user = await db.query.picUsers.findFirst({
		where: and(eq(picUsers.email, normalizedEmail), eq(picUsers.isActive, true))
	});

	if (!user) return null;

	const isValid = await bcrypt.compare(password, user.passwordHash);
	if (!isValid) return null;

	return {
		id: user.id,
		name: user.name,
		nip: user.nip,
		email: user.email,
		labName: user.labName,
		role: user.role,
		isDemoAccount: user.isDemoAccount
	};
}

/**
 * Fetch the seeded Demo PIC account (`demo.pic@informatika.kampus.ac.id`) for 1-click portfolio login.
 */
export async function getDemoPicAccount(): Promise<AuthenticatedPicUser | null> {
	const user = await db.query.picUsers.findFirst({
		where: and(
			eq(picUsers.email, DEMO_PIC_EMAIL),
			eq(picUsers.isDemoAccount, true),
			eq(picUsers.isActive, true)
		)
	});

	if (!user) return null;

	return {
		id: user.id,
		name: user.name,
		nip: user.nip,
		email: user.email,
		labName: user.labName,
		role: user.role,
		isDemoAccount: user.isDemoAccount
	};
}

/**
 * Create a new database-backed PIC session in `pic_sessions`.
 */
export async function createPicSession(picUserId: string): Promise<{
	rawToken: string;
	sessionId: string;
	expiresAt: Date;
}> {
	const { rawToken, hashedId } = createSessionTokenPair();
	const expiresAt = computePicSessionExpiry();

	await db.insert(picSessions).values({
		id: hashedId,
		picUserId,
		expiresAt
	});

	return { rawToken, sessionId: hashedId, expiresAt };
}

/**
 * Validate a raw session cookie token against `pic_sessions` and `pic_users`.
 * Automatically cleans up expired sessions.
 */
export async function validatePicSession(rawToken: string | undefined): Promise<{
	sessionId: string;
	picUser: AuthenticatedPicUser;
} | null> {
	if (!rawToken || rawToken.length < 20) return null;

	const sessionId = hashSessionToken(rawToken);
	const row = await db.query.picSessions.findFirst({
		where: eq(picSessions.id, sessionId),
		with: {
			picUser: true
		}
	});

	if (!row || !row.picUser || !row.picUser.isActive) {
		return null;
	}

	if (!isPicSessionValid(row.expiresAt)) {
		await db.delete(picSessions).where(eq(picSessions.id, sessionId));
		return null;
	}

	return {
		sessionId,
		picUser: {
			id: row.picUser.id,
			name: row.picUser.name,
			nip: row.picUser.nip,
			email: row.picUser.email,
			labName: row.picUser.labName,
			role: row.picUser.role,
			isDemoAccount: row.picUser.isDemoAccount
		}
	};
}

/**
 * Delete a session row from `pic_sessions` on logout.
 */
export async function invalidatePicSession(sessionId: string): Promise<void> {
	await db.delete(picSessions).where(eq(picSessions.id, sessionId));
}

/**
 * Set the HTTP-only PIC session cookie with SameSite=Lax and Secure in HTTPS.
 */
export function setPicSessionCookie(
	cookies: Cookies,
	rawToken: string,
	expiresAt: Date,
	isHttps: boolean
): void {
	cookies.set(PIC_SESSION_COOKIE, rawToken, {
		path: '/',
		httpOnly: true,
		sameSite: 'lax',
		secure: isHttps,
		expires: expiresAt
	});
}

/**
 * Clear the PIC session cookie.
 */
export function clearPicSessionCookie(cookies: Cookies): void {
	cookies.delete(PIC_SESSION_COOKIE, { path: '/' });
}
