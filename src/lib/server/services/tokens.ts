import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { APP_SIGNING_SECRET } from '$app/env/private';
import type { MagicLinkPurpose } from '#lib/server/db/schema.ts';

export const VERIFY_TOKEN_TTL_MS = 30 * 60 * 1000; // 30 minutes (PRD-02 NFR-1)
export const STATUS_TOKEN_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours (TRD-02 N1)
export const BORROWER_ACCESS_COOKIE = 'siperalab_borrower_access';

export const RATE_LIMIT_MAX_REQUESTS = 5;
export const RATE_LIMIT_WINDOW_MS = 15 * 60 * 1000; // 15 minutes (PRD-02 NFR-2)

/**
 * Generate a cryptographically secure URL-safe random token (32 bytes = 256 bits).
 */
export function generateRawToken(byteLength = 32): string {
	return randomBytes(byteLength).toString('base64url');
}

/**
 * Hash a raw token using SHA-256 (hex) for safe database storage.
 */
export function hashToken(rawToken: string): string {
	return createHash('sha256').update(rawToken).digest('hex');
}

/**
 * Compute expiration timestamp for a Magic Link purpose.
 */
export function computeTokenExpiry(purpose: MagicLinkPurpose, now: Date = new Date()): Date {
	const ttlMs = purpose === 'VERIFY_REQUEST' ? VERIFY_TOKEN_TTL_MS : STATUS_TOKEN_TTL_MS;
	return new Date(now.getTime() + ttlMs);
}

/**
 * Check whether a stored Magic Link record is still valid (unused and unexpired).
 */
export function evaluateTokenStatus(
	record: { expiresAt: Date; usedAt: Date | null },
	now: Date = new Date()
): { valid: true } | { valid: false; reason: 'USED' | 'EXPIRED' } {
	if (record.usedAt !== null) {
		return { valid: false, reason: 'USED' };
	}
	if (record.expiresAt.getTime() <= now.getTime()) {
		return { valid: false, reason: 'EXPIRED' };
	}
	return { valid: true };
}

/**
 * Sign a QR handover payload (`requestId:requestCode:nonce`) with HMAC-SHA256.
 * Never exposes unsigned raw request codes inside QR codes (AGENTS.md Section 5).
 */
export function signQrPayload(
	params: { requestId: string; requestCode: string; nonce: string },
	secret: string = APP_SIGNING_SECRET
): string {
	const base = `${params.requestId}:${params.requestCode}:${params.nonce}`;
	const signature = createHmac('sha256', secret).update(base).digest('hex');
	return `v1:${base}:${signature}`;
}

export interface VerifiedQrPayload {
	requestId: string;
	requestCode: string;
	nonce: string;
	signature: string;
}

/**
 * Verify an HMAC-SHA256 signed QR payload using constant-time comparison.
 */
export function verifyQrPayload(
	payload: string,
	secret: string = APP_SIGNING_SECRET
): VerifiedQrPayload | null {
	const parts = payload.split(':');
	if (parts.length !== 5 || parts[0] !== 'v1') return null;

	const [, requestId, requestCode, nonce, providedSig] = parts;
	if (!requestId || !requestCode || !nonce || !providedSig) return null;
	if (!/^[0-9a-f]{64}$/i.test(providedSig)) return null;

	const base = `${requestId}:${requestCode}:${nonce}`;
	const expectedSig = createHmac('sha256', secret).update(base).digest('hex');

	const providedBuf = Buffer.from(providedSig, 'hex');
	const expectedBuf = Buffer.from(expectedSig, 'hex');
	if (providedBuf.length !== expectedBuf.length) return null;
	if (!timingSafeEqual(providedBuf, expectedBuf)) return null;

	return { requestId, requestCode, nonce, signature: providedSig };
}

export interface BorrowerAccessSession {
	email: string;
	exp: number; // Unix timestamp in ms
}

/**
 * Create an HMAC-SHA256 signed HTTP-only borrower access cookie payload.
 */
export function signBorrowerAccessCookie(
	session: BorrowerAccessSession,
	secret: string = APP_SIGNING_SECRET
): string {
	const encoded = Buffer.from(JSON.stringify(session), 'utf8').toString('base64url');
	const sig = createHmac('sha256', secret).update(encoded).digest('base64url');
	return `${encoded}.${sig}`;
}

/**
 * Verify and decode an HMAC-SHA256 signed borrower access cookie.
 */
export function verifyBorrowerAccessCookie(
	cookieValue: string | undefined,
	secret: string = APP_SIGNING_SECRET,
	now: Date = new Date()
): BorrowerAccessSession | null {
	if (!cookieValue) return null;
	const dotIdx = cookieValue.lastIndexOf('.');
	if (dotIdx <= 0) return null;

	const encoded = cookieValue.slice(0, dotIdx);
	const providedSig = cookieValue.slice(dotIdx + 1);
	if (!encoded || !providedSig) return null;

	const expectedSig = createHmac('sha256', secret).update(encoded).digest('base64url');
	const providedBuf = Buffer.from(providedSig, 'utf8');
	const expectedBuf = Buffer.from(expectedSig, 'utf8');
	if (providedBuf.length !== expectedBuf.length) return null;
	if (!timingSafeEqual(providedBuf, expectedBuf)) return null;

	try {
		const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as unknown;
		if (
			typeof parsed !== 'object' ||
			parsed === null ||
			typeof (parsed as BorrowerAccessSession).email !== 'string' ||
			typeof (parsed as BorrowerAccessSession).exp !== 'number'
		) {
			return null;
		}
		const session = parsed as BorrowerAccessSession;
		if (session.exp <= now.getTime()) return null;
		return session;
	} catch {
		return null;
	}
}

/**
 * Mask an email address for privacy-safe confirmations (TRD-02 Section 7),
 * e.g. `andi.pratama@student.kampus.ac.id` -> `a***@student.kampus.ac.id`.
 */
export function maskEmail(email: string): string {
	const trimmed = email.trim().toLowerCase();
	const atIndex = trimmed.indexOf('@');
	if (atIndex <= 0) return '***';
	const local = trimmed.slice(0, atIndex);
	const domain = trimmed.slice(atIndex + 1);
	const visiblePrefix = local.slice(0, Math.min(2, local.length));
	return `${visiblePrefix}***@${domain}`;
}

// ============================================================================
// Sliding-Window In-Memory Rate Limiter (PRD-02 NFR-2: 5 req / 15 min)
// ============================================================================

export interface RateLimitResult {
	allowed: boolean;
	remaining: number;
	retryAfterSeconds: number;
}

export class SlidingWindowRateLimiter {
	private readonly buckets = new Map<string, number[]>();
	private readonly maxRequests: number;
	private readonly windowMs: number;

	constructor(maxRequests = RATE_LIMIT_MAX_REQUESTS, windowMs = RATE_LIMIT_WINDOW_MS) {
		this.maxRequests = maxRequests;
		this.windowMs = windowMs;
	}

	check(key: string, nowMs: number = Date.now()): RateLimitResult {
		const cutoff = nowMs - this.windowMs;
		const existing = (this.buckets.get(key) ?? []).filter((ts) => ts > cutoff);

		if (existing.length >= this.maxRequests) {
			const oldest = existing[0] ?? nowMs;
			const retryAfterMs = Math.max(1000, oldest + this.windowMs - nowMs);
			this.buckets.set(key, existing);
			return {
				allowed: false,
				remaining: 0,
				retryAfterSeconds: Math.ceil(retryAfterMs / 1000)
			};
		}

		existing.push(nowMs);
		this.buckets.set(key, existing);

		return {
			allowed: true,
			remaining: Math.max(0, this.maxRequests - existing.length),
			retryAfterSeconds: 0
		};
	}

	reset(): void {
		this.buckets.clear();
	}
}

export const magicLinkRateLimiter = new SlidingWindowRateLimiter();
