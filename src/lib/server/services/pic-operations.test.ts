import { describe, expect, it } from 'vitest';
import type { LoanStatus } from '#lib/server/db/schema.ts';
import {
	PIC_SESSION_TTL_MS,
	computePicSessionExpiry,
	createSessionTokenPair,
	hashSessionToken,
	isPicSessionValid,
	isProtectedPicPath,
	picLoginSchema
} from './pic-auth.ts';
import {
	createHolidayInputSchema,
	equipmentStockUpdateSchema,
	equipmentUpsertSchema,
	parseAccessoriesLines,
	parseSpecsLines,
	slugifyEquipmentName
} from './pic-inventory.ts';
import {
	buildWhatsAppDeepLink,
	canApproveLoanStatus,
	canRejectLoanStatus,
	evaluateApprovalPreconditions,
	rejectRequestInputSchema
} from './pic-triage.ts';

describe('PIC Session Security & Route Guard (TRD-03)', () => {
	it('creates unique high-entropy session tokens with deterministic SHA-256 hashes', () => {
		const a = createSessionTokenPair();
		const b = createSessionTokenPair();

		expect(a.rawToken).not.toBe(b.rawToken);
		expect(a.hashedId).toMatch(/^[0-9a-f]{64}$/);
		expect(hashSessionToken(a.rawToken)).toBe(a.hashedId);
		expect(a.hashedId).not.toBe(b.hashedId);
	});

	it('computes 7-day session expiration and validates active vs expired sessions', () => {
		const now = new Date('2027-02-01T02:00:00.000Z');
		const expiresAt = computePicSessionExpiry(now);

		expect(expiresAt.getTime() - now.getTime()).toBe(PIC_SESSION_TTL_MS);
		expect(isPicSessionValid(expiresAt, new Date(now.getTime() + 60_000))).toBe(true);
		expect(isPicSessionValid(expiresAt, new Date(expiresAt.getTime() + 1000))).toBe(false);
	});

	it('protects all /pic/* and /api/v1/pic/* paths except /pic/login', () => {
		expect(isProtectedPicPath('/pic/dashboard')).toBe(true);
		expect(isProtectedPicPath('/pic/requests')).toBe(true);
		expect(isProtectedPicPath('/pic/inventory')).toBe(true);
		expect(isProtectedPicPath('/pic/scan')).toBe(true);
		expect(isProtectedPicPath('/pic')).toBe(true);
		expect(isProtectedPicPath('/api/v1/pic/qr/verify')).toBe(true);

		expect(isProtectedPicPath('/pic/login')).toBe(false);
		expect(isProtectedPicPath('/')).toBe(false);
		expect(isProtectedPicPath('/equipment')).toBe(false);
		expect(isProtectedPicPath('/requests/new')).toBe(false);
	});

	it('validates PIC login credentials schema', () => {
		expect(
			picLoginSchema.safeParse({
				email: 'demo.pic@informatika.kampus.ac.id',
				password: 'DemoPic#2026'
			}).success
		).toBe(true);

		expect(picLoginSchema.safeParse({ email: 'not-an-email', password: '123' }).success).toBe(
			false
		);
	});
});

describe('Approval Triage Guards, Stock Preconditions & Rejection Validation (PRD-03)', () => {
	it('only allows approval and rejection from PENDING_APPROVAL state', () => {
		const nonPending: LoanStatus[] = [
			'PENDING_VERIFICATION',
			'APPROVED',
			'BORROWED',
			'OVERDUE',
			'RETURNED',
			'REJECTED',
			'CANCELLED',
			'EXPIRED'
		];

		expect(canApproveLoanStatus('PENDING_APPROVAL')).toBe(true);
		expect(canRejectLoanStatus('PENDING_APPROVAL')).toBe(true);

		for (const status of nonPending) {
			expect(canApproveLoanStatus(status)).toBe(false);
			expect(canRejectLoanStatus(status)).toBe(false);
		}
	});

	it('blocks approval when stock is insufficient, borrower is penalized, or status is invalid', () => {
		// Happy path: 10 total, 1 maintenance, 7 reserved -> 2 available, requesting 2 succeeds
		const ok = evaluateApprovalPreconditions({
			status: 'PENDING_APPROVAL',
			requestedQuantity: 2,
			totalStock: 10,
			maintenanceStock: 1,
			maxReservedUnits: 7,
			hasPenalty: false
		});
		expect(ok).toEqual({ ok: true, availableUnits: 2 });

		// Race-condition / stock exhausted: only 1 free, requesting 2 fails with 409 INSUFFICIENT_STOCK
		const noStock = evaluateApprovalPreconditions({
			status: 'PENDING_APPROVAL',
			requestedQuantity: 2,
			totalStock: 10,
			maintenanceStock: 1,
			maxReservedUnits: 8,
			hasPenalty: false
		});
		expect(noStock.ok).toBe(false);
		if (!noStock.ok) {
			expect(noStock.status).toBe(409);
			expect(noStock.code).toBe('INSUFFICIENT_STOCK');
		}

		// Penalized borrower fails with 403 BORROWER_PENALIZED
		const penalized = evaluateApprovalPreconditions({
			status: 'PENDING_APPROVAL',
			requestedQuantity: 1,
			totalStock: 5,
			maintenanceStock: 0,
			maxReservedUnits: 0,
			hasPenalty: true
		});
		expect(penalized.ok).toBe(false);
		if (!penalized.ok) {
			expect(penalized.status).toBe(403);
			expect(penalized.code).toBe('BORROWER_PENALIZED');
		}

		// Already approved fails with 409 INVALID_STATE_TRANSITION
		const duplicate = evaluateApprovalPreconditions({
			status: 'APPROVED',
			requestedQuantity: 1,
			totalStock: 5,
			maintenanceStock: 0,
			maxReservedUnits: 0,
			hasPenalty: false
		});
		expect(duplicate.ok).toBe(false);
		if (!duplicate.ok) {
			expect(duplicate.status).toBe(409);
			expect(duplicate.code).toBe('INVALID_STATE_TRANSITION');
		}
	});

	it('requires a non-empty Indonesian rejection reason (min 10 chars)', () => {
		const validId = '11111111-2222-4333-8444-555555555555';
		expect(
			rejectRequestInputSchema.safeParse({
				requestId: validId,
				reason: 'Unit sedang digunakan untuk ujian praktikum kelas TI-3B.'
			}).success
		).toBe(true);

		expect(
			rejectRequestInputSchema.safeParse({
				requestId: validId,
				reason: 'Stok abis' // 9 chars < 10
			}).success
		).toBe(false);

		expect(
			rejectRequestInputSchema.safeParse({
				requestId: validId,
				reason: '   '
			}).success
		).toBe(false);
	});

	it('formats WhatsApp deep links cleanly with Indonesian country code', () => {
		const url = buildWhatsAppDeepLink('0812-3456-7890', 'Halo peminjam #REQ-2026-0398');
		expect(url).toBe('https://wa.me/6281234567890?text=Halo%20peminjam%20%23REQ-2026-0398');
	});
});

describe('Inventory & Lab Holiday Mutation Validation (PRD-03 FR-6)', () => {
	const picId = '11111111-2222-4333-8444-555555555555';

	it('parses specs, accessories, and equipment slugs cleanly', () => {
		expect(slugifyEquipmentName('Lenovo ThinkPad E14 Gen 4!')).toBe('lenovo-thinkpad-e14-gen-4');
		expect(parseSpecsLines('Prosesor: Intel Core i5\nRAM: 16GB DDR4')).toEqual([
			{ label: 'Prosesor', value: 'Intel Core i5' },
			{ label: 'RAM', value: '16GB DDR4' }
		]);
		expect(parseAccessoriesLines('Charger USB-C | 1\nBaterai Cadangan | 2')).toEqual([
			{ name: 'Charger USB-C', quantity: 1, required: true },
			{ name: 'Baterai Cadangan', quantity: 2, required: true }
		]);
	});

	it('validates equipment upsert and stock update constraints (maintenance <= total)', () => {
		const validEq = equipmentUpsertSchema.safeParse({
			name: 'Oscilloscope Rigol DS1054Z',
			sku: 'if-mt-010',
			category: 'MEASUREMENT_TOOLS',
			description: 'Osiloskop digital 4 kanal 50MHz untuk praktikum hardware.',
			totalStock: 5,
			maintenanceStock: 1,
			conditionStatus: 'GOOD',
			storageLocation: 'Gedung Informatika Lt. 2',
			picId,
			isActive: true
		});
		expect(validEq.success).toBe(true);
		if (validEq.success) {
			expect(validEq.data.sku).toBe('IF-MT-010');
		}

		// maintenanceStock > totalStock must fail
		const invalidStock = equipmentStockUpdateSchema.safeParse({
			equipmentId: picId,
			totalStock: 3,
			maintenanceStock: 4,
			conditionStatus: 'GOOD',
			isActive: true
		});
		expect(invalidStock.success).toBe(false);
	});

	it('validates lab holiday date format and rejects impossible calendar dates', () => {
		expect(
			createHolidayInputSchema.safeParse({
				holidayDate: '2027-08-17',
				name: 'Hari Kemerdekaan Republik Indonesia'
			}).success
		).toBe(true);

		expect(
			createHolidayInputSchema.safeParse({
				holidayDate: '2027-02-30',
				name: 'Tanggal Tidak Valid'
			}).success
		).toBe(false);

		expect(
			createHolidayInputSchema.safeParse({
				holidayDate: '2027-05-01',
				name: 'AB'
			}).success
		).toBe(false);
	});
});
