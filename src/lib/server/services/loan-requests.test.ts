import { describe, expect, it } from 'vitest';
import type { LoanStatus } from '#lib/server/db/schema.ts';
import {
	borrowingRequestInputSchema,
	canBorrowerCancelStatus,
	canVerifyLoanStatus,
	findActivePenalty,
	formatRequestCode,
	isInstitutionalEmail,
	isTimeWithinOperatingHours,
	normalizeBorrowerIdNumber,
	normalizeIndonesianWhatsapp
} from './loan-requests.ts';
import {
	STATUS_TOKEN_TTL_MS,
	SlidingWindowRateLimiter,
	VERIFY_TOKEN_TTL_MS,
	computeTokenExpiry,
	evaluateTokenStatus,
	generateRawToken,
	hashToken,
	maskEmail,
	signBorrowerAccessCookie,
	signQrPayload,
	verifyBorrowerAccessCookie,
	verifyQrPayload
} from './tokens.ts';

describe('Token Security, QR HMAC Signing & Rate Limiter (TRD-02)', () => {
	const testSecret = 'test-hmac-secret-for-unit-tests-only-1234567890';

	it('generates high-entropy random tokens and deterministic SHA-256 hashes', () => {
		const tokenA = generateRawToken(32);
		const tokenB = generateRawToken(32);

		expect(tokenA).not.toBe(tokenB);
		expect(tokenA.length).toBeGreaterThanOrEqual(40);
		expect(hashToken(tokenA)).toMatch(/^[0-9a-f]{64}$/);
		expect(hashToken(tokenA)).toBe(hashToken(tokenA));
		expect(hashToken(tokenA)).not.toBe(hashToken(tokenB));
	});

	it('computes 30-minute TTL for VERIFY_REQUEST and 24-hour TTL for STATUS_ACCESS', () => {
		const now = new Date('2027-02-01T02:00:00.000Z');

		const verifyExp = computeTokenExpiry('VERIFY_REQUEST', now);
		expect(verifyExp.getTime() - now.getTime()).toBe(VERIFY_TOKEN_TTL_MS);

		const statusExp = computeTokenExpiry('STATUS_ACCESS', now);
		expect(statusExp.getTime() - now.getTime()).toBe(STATUS_TOKEN_TTL_MS);
	});

	it('rejects expired and already-used single-use tokens', () => {
		const issuedAt = new Date('2027-02-01T02:00:00.000Z');
		const expiresAt = computeTokenExpiry('VERIFY_REQUEST', issuedAt);

		// Valid 10 minutes after issue
		const withinTtl = new Date(issuedAt.getTime() + 10 * 60 * 1000);
		expect(evaluateTokenStatus({ expiresAt, usedAt: null }, withinTtl)).toEqual({ valid: true });

		// Expired at 31 minutes after issue (PRD-02 NFR-1)
		const afterTtl = new Date(issuedAt.getTime() + 31 * 60 * 1000);
		expect(evaluateTokenStatus({ expiresAt, usedAt: null }, afterTtl)).toEqual({
			valid: false,
			reason: 'EXPIRED'
		});

		// Already consumed
		expect(evaluateTokenStatus({ expiresAt, usedAt: withinTtl }, withinTtl)).toEqual({
			valid: false,
			reason: 'USED'
		});
	});

	it('signs QR payloads with HMAC-SHA256 and rejects tampered payloads', () => {
		const signed = signQrPayload(
			{
				requestId: '11111111-2222-4333-8444-555555555555',
				requestCode: 'REQ-2027-0420',
				nonce: 'abc123def456'
			},
			testSecret
		);

		expect(signed).toContain('v1:');
		const verified = verifyQrPayload(signed, testSecret);
		expect(verified).not.toBeNull();
		expect(verified?.requestCode).toBe('REQ-2027-0420');

		// Tampering with request code must fail
		const tampered = signed.replace('REQ-2027-0420', 'REQ-2027-0421');
		expect(verifyQrPayload(tampered, testSecret)).toBeNull();

		// Raw unsigned code must fail (AGENTS.md Section 5)
		expect(verifyQrPayload('REQ-2027-0420', testSecret)).toBeNull();

		// Wrong secret must fail
		expect(verifyQrPayload(signed, 'wrong-secret')).toBeNull();
	});

	it('signs and verifies HTTP-only borrower access cookies with expiration', () => {
		const now = new Date('2027-02-01T02:00:00.000Z');
		const cookie = signBorrowerAccessCookie(
			{ email: 'andi@student.kampus.ac.id', exp: now.getTime() + 60_000 },
			testSecret
		);

		expect(verifyBorrowerAccessCookie(cookie, testSecret, now)?.email).toBe(
			'andi@student.kampus.ac.id'
		);

		// Expired cookie rejected
		const later = new Date(now.getTime() + 120_000);
		expect(verifyBorrowerAccessCookie(cookie, testSecret, later)).toBeNull();

		// Tampered signature rejected
		expect(verifyBorrowerAccessCookie(`${cookie}x`, testSecret, now)).toBeNull();
	});

	it('masks email addresses for privacy-safe confirmations', () => {
		expect(maskEmail('andi.pratama@student.kampus.ac.id')).toBe('an***@student.kampus.ac.id');
		expect(maskEmail('a@upj.ac.id')).toBe('a***@upj.ac.id');
	});

	it('enforces sliding-window rate limit (5 requests per 15 minutes)', () => {
		const limiter = new SlidingWindowRateLimiter(5, 15 * 60 * 1000);
		const t0 = 1_700_000_000_000;

		for (let i = 0; i < 5; i += 1) {
			const res = limiter.check('ip:127.0.0.1', t0 + i * 1000);
			expect(res.allowed).toBe(true);
		}

		// 6th consecutive request within window must be blocked
		const sixth = limiter.check('ip:127.0.0.1', t0 + 10_000);
		expect(sixth.allowed).toBe(false);
		expect(sixth.remaining).toBe(0);
		expect(sixth.retryAfterSeconds).toBeGreaterThan(0);

		// After 15 minutes window elapses, requests are allowed again
		const afterWindow = limiter.check('ip:127.0.0.1', t0 + 15 * 60 * 1000 + 5_000);
		expect(afterWindow.allowed).toBe(true);
	});
});

describe('Borrowing Request Validation, Penalties & State Machine Guards (PRD-02)', () => {
	const validPayload = {
		equipmentSlug: 'lenovo-thinkpad-e14-gen-4',
		borrowerRole: 'STUDENT' as const,
		borrowerName: 'Bagas Pratama Putra',
		borrowerIdNumber: '23051204018',
		borrowerEmail: 'bagas.pratama@student.kampus.ac.id',
		borrowerWhatsapp: '0812-3456-7890',
		quantity: 1,
		pickupDate: '2027-02-10',
		pickupTime: '09:00',
		returnDate: '2027-02-12',
		returnTime: '16:00',
		purpose: 'Praktikum Pemrograman Web Lanjut dan pengujian API pada ruang Lab RPL.',
		integrityAgreed: true as const
	};

	it('validates complete borrowing form payloads and normalizes NIM & WhatsApp', () => {
		const res = borrowingRequestInputSchema.safeParse(validPayload);
		expect(res.success).toBe(true);
		expect(normalizeBorrowerIdNumber(' 23.11.1234 ')).toBe('23.11.1234');
		expect(normalizeIndonesianWhatsapp('0812-3456-7890')).toBe('6281234567890');
		expect(normalizeIndonesianWhatsapp('+62 813 9999 0001')).toBe('6281399990001');
		expect(normalizeIndonesianWhatsapp('12345')).toBeNull();
		expect(formatRequestCode(2027, 414)).toBe('REQ-2027-0414');
	});

	it('rejects non-institutional emails, multi-device payloads, and unchecked Pakta Integritas', () => {
		expect(isInstitutionalEmail('mahasiswa@upj.ac.id')).toBe(true);
		expect(isInstitutionalEmail('user@student.kampus.ac.id')).toBe(true);
		expect(isInstitutionalEmail('random@gmail.com')).toBe(false);

		const personalEmail = borrowingRequestInputSchema.safeParse({
			...validPayload,
			borrowerEmail: 'bagas@gmail.com'
		});
		expect(personalEmail.success).toBe(false);

		const multiDevice = borrowingRequestInputSchema.safeParse({
			...validPayload,
			equipmentSlug: 'lenovo-thinkpad-e14-gen-4,sony-alpha-a6400'
		});
		expect(multiDevice.success).toBe(false);

		const uncheckedPact = borrowingRequestInputSchema.safeParse({
			...validPayload,
			integrityAgreed: false
		});
		expect(uncheckedPact.success).toBe(false);
	});

	it('checks operating hours bounds accurately', () => {
		expect(isTimeWithinOperatingHours('09:00', '07:30', '21:00')).toBe(true);
		expect(isTimeWithinOperatingHours('07:00', '07:30', '21:00')).toBe(false);
		expect(isTimeWithinOperatingHours('17:00', '07:30', '16:30')).toBe(false);
		expect(isTimeWithinOperatingHours('16:30', '07:30', '16:30')).toBe(true);
	});

	it('blocks borrowers with active penalties and ignores expired or lifted penalties', () => {
		const now = new Date('2027-02-10T05:00:00.000Z');

		const active = findActivePenalty(
			[
				{
					blockedUntil: new Date('2027-02-25T14:00:00.000Z'),
					liftedAt: null,
					reason: 'Terlambat 2 hari'
				}
			],
			now
		);
		expect(active).not.toBeNull();
		expect(active?.reason).toBe('Terlambat 2 hari');

		// Lifted penalty must not block
		const lifted = findActivePenalty(
			[
				{
					blockedUntil: new Date('2027-02-25T14:00:00.000Z'),
					liftedAt: new Date('2027-02-09T04:00:00.000Z'),
					reason: 'Dicabut oleh PIC'
				}
			],
			now
		);
		expect(lifted).toBeNull();

		// Expired penalty must not block
		const expired = findActivePenalty(
			[
				{
					blockedUntil: new Date('2027-02-01T14:00:00.000Z'),
					liftedAt: null,
					reason: 'Sudah berakhir'
				}
			],
			now
		);
		expect(expired).toBeNull();
	});

	it('enforces verification and borrower self-cancellation state machine guards', () => {
		expect(canVerifyLoanStatus('PENDING_VERIFICATION')).toBe(true);
		expect(canVerifyLoanStatus('PENDING_APPROVAL')).toBe(false);
		expect(canVerifyLoanStatus('APPROVED')).toBe(false);

		const allowedCancel: LoanStatus[] = ['PENDING_VERIFICATION', 'PENDING_APPROVAL', 'APPROVED'];
		const blockedCancel: LoanStatus[] = [
			'BORROWED',
			'OVERDUE',
			'RETURNED',
			'REJECTED',
			'CANCELLED',
			'EXPIRED'
		];

		for (const status of allowedCancel) {
			expect(canBorrowerCancelStatus(status)).toBe(true);
		}
		for (const status of blockedCancel) {
			expect(canBorrowerCancelStatus(status)).toBe(false);
		}
	});
});
