import { describe, expect, it } from 'vitest';
import type { LoanStatus } from '#lib/server/db/schema.ts';
import { evaluateBastAccess, generateBastPdfBytes, type BastDocumentData } from './bast-pdf.ts';
import {
	buildDefaultInspectionChecklist,
	computeReturnLateness,
	confirmHandoverInputSchema,
	determineHandoverEligibility,
	parseHandoverScanInput
} from './handover.ts';
import { signQrPayload } from './tokens.ts';

describe('QR Payload Verification & Handover State Machine (TRD-04)', () => {
	const secret = 'test-qr-handover-secret-key-0123456789';

	it('accepts valid HMAC-signed QR payloads and manual REQ-YYYY-NNNN codes', () => {
		const signed = signQrPayload(
			{
				requestId: '11111111-2222-4333-8444-555555555555',
				requestCode: 'REQ-2026-0412',
				nonce: 'deadbeef1234'
			},
			secret
		);

		const qrResult = parseHandoverScanInput(signed, secret);
		expect(qrResult.ok).toBe(true);
		if (qrResult.ok && qrResult.mode === 'SIGNED_QR') {
			expect(qrResult.requestCode).toBe('REQ-2026-0412');
			expect(qrResult.requestId).toBe('11111111-2222-4333-8444-555555555555');
		}

		const manualResult = parseHandoverScanInput('#req-2026-0412', secret);
		expect(manualResult).toEqual({
			ok: true,
			mode: 'MANUAL_CODE',
			requestCode: 'REQ-2026-0412'
		});
	});

	it('rejects tampered QR signatures and malformed tokens with 400 INVALID_QR_SIGNATURE', () => {
		const signed = signQrPayload(
			{
				requestId: '11111111-2222-4333-8444-555555555555',
				requestCode: 'REQ-2026-0412',
				nonce: 'deadbeef1234'
			},
			secret
		);

		// Modify a single character in the request code
		const tampered = signed.replace('REQ-2026-0412', 'REQ-2026-0413');
		const tamperedRes = parseHandoverScanInput(tampered, secret);
		expect(tamperedRes.ok).toBe(false);
		if (!tamperedRes.ok) {
			expect(tamperedRes.status).toBe(400);
			expect(tamperedRes.code).toBe('INVALID_QR_SIGNATURE');
		}

		// Garbage string
		const invalidRes = parseHandoverScanInput('NOT-A-VALID-TOKEN', secret);
		expect(invalidRes.ok).toBe(false);
		if (!invalidRes.ok) {
			expect(invalidRes.status).toBe(400);
			expect(invalidRes.code).toBe('INVALID_QR_SIGNATURE');
		}
	});

	it('enforces valid Checkout and Check-in state transitions', () => {
		expect(determineHandoverEligibility('APPROVED')).toEqual({
			eligible: true,
			action: 'CHECKOUT'
		});
		expect(determineHandoverEligibility('BORROWED')).toEqual({
			eligible: true,
			action: 'CHECKIN'
		});
		expect(determineHandoverEligibility('OVERDUE')).toEqual({
			eligible: true,
			action: 'CHECKIN'
		});

		const returnedRes = determineHandoverEligibility('RETURNED');
		expect(returnedRes.eligible).toBe(false);
		if (!returnedRes.eligible) {
			expect(returnedRes.httpStatus).toBe(409);
			expect(returnedRes.code).toBe('ALREADY_RETURNED');
		}

		const invalidStates: LoanStatus[] = [
			'PENDING_VERIFICATION',
			'PENDING_APPROVAL',
			'REJECTED',
			'CANCELLED',
			'EXPIRED'
		];
		for (const status of invalidStates) {
			const res = determineHandoverEligibility(status);
			expect(res.eligible).toBe(false);
			if (!res.eligible) {
				expect(res.httpStatus).toBe(409);
				expect(res.code).toBe('INVALID_STATE_FOR_SCAN');
			}
		}
	});

	it('validates handover inspection checklists and computes return lateness', () => {
		const defaults = buildDefaultInspectionChecklist([
			{ name: 'Charger 65W USB-C', quantity: 1, required: true },
			{ name: 'Tas Sleeve', quantity: 1, required: true }
		]);
		expect(defaults).toHaveLength(4);
		expect(defaults.every((i) => i.checked)).toBe(true);

		const validConfirm = confirmHandoverInputSchema.safeParse({
			requestId: '11111111-2222-4333-8444-555555555555',
			action: 'CHECKOUT',
			conditionRating: 'EXCELLENT',
			notes: 'Unit mulus tanpa goresan.',
			checklist: defaults
		});
		expect(validConfirm.success).toBe(true);

		// Empty checklist rejected
		const emptyChecklist = confirmHandoverInputSchema.safeParse({
			requestId: '11111111-2222-4333-8444-555555555555',
			action: 'CHECKOUT',
			conditionRating: 'GOOD',
			notes: '',
			checklist: []
		});
		expect(emptyChecklist.success).toBe(false);

		// Lateness check
		const due = new Date('2027-02-10T09:00:00.000Z');
		expect(computeReturnLateness(due, new Date('2027-02-10T08:30:00.000Z'), 'BORROWED')).toEqual({
			wasLate: false,
			daysLate: 0
		});
		const late = computeReturnLateness(due, new Date('2027-02-12T10:00:00.000Z'), 'OVERDUE');
		expect(late.wasLate).toBe(true);
		expect(late.daysLate).toBeGreaterThanOrEqual(2);
	});
});

describe('Digital BAST PDF Generator & Access Authorization (PRD-04 FR-6)', () => {
	const sampleBastData: BastDocumentData = {
		requestCode: 'REQ-2026-0412',
		status: 'RETURNED',
		borrowerName: 'Andi Pratama',
		borrowerRole: 'STUDENT',
		borrowerIdNumber: '23051204021',
		borrowerEmail: 'andi.pratama@student.kampus.ac.id',
		borrowerWhatsapp: '6281298765401',
		quantity: 1,
		purpose: 'Praktikum Pemrograman Web Lanjut dan pengujian REST API pada ruang Lab RPL.',
		pickupAt: new Date('2027-01-05T02:00:00.000Z'),
		effectiveDueAt: new Date('2027-01-07T09:00:00.000Z'),
		equipment: {
			name: 'Lenovo ThinkPad E14 Gen 4',
			sku: 'IF-LAB-042',
			category: 'COMPUTING_LAPTOP',
			storageLocation: 'Gedung Informatika Lt. 2, Lemari A1 (Lab RPL)',
			specs: [
				{ label: 'Prosesor', value: 'Intel Core i5-1235U' },
				{ label: 'RAM', value: '16GB DDR4' }
			],
			picName: 'Rian Hidayat, S.Kom.'
		},
		checkoutInspection: {
			type: 'CHECKOUT',
			inspectedAt: new Date('2027-01-05T02:15:00.000Z'),
			inspectorName: 'Rian Hidayat, S.Kom.',
			conditionRating: 'EXCELLENT',
			notes: 'Unit mulus, baterai 98%, seluruh port USB-C dan HDMI normal.',
			checklist: [
				{ itemName: 'Charger USB-C 65W', expectedQuantity: 1, checked: true },
				{ itemName: 'Tas Sleeve 14 inci', expectedQuantity: 1, checked: true }
			]
		},
		checkinInspection: {
			type: 'CHECKIN',
			inspectedAt: new Date('2027-01-07T08:40:00.000Z'),
			inspectorName: 'Rian Hidayat, S.Kom.',
			conditionRating: 'GOOD',
			notes: 'Unit kembali lengkap tepat waktu.',
			checklist: [
				{ itemName: 'Charger USB-C 65W', expectedQuantity: 1, checked: true },
				{ itemName: 'Tas Sleeve 14 inci', expectedQuantity: 1, checked: true }
			]
		}
	};

	it('generates a valid PDF byte buffer starting with %PDF- header', async () => {
		const bytes = await generateBastPdfBytes(sampleBastData);
		expect(bytes).toBeInstanceOf(Uint8Array);
		expect(bytes.byteLength).toBeGreaterThan(1000);

		const header = Buffer.from(bytes.slice(0, 5)).toString('ascii');
		expect(header).toBe('%PDF-');
	});

	it('enforces strict BAST download authorization (PIC or matching borrower cookie only)', () => {
		// Unauthenticated -> 401
		const unauth = evaluateBastAccess({
			picUser: null,
			borrowerSession: null,
			loanBorrowerEmail: 'andi.pratama@student.kampus.ac.id'
		});
		expect(unauth.allowed).toBe(false);
		if (!unauth.allowed) {
			expect(unauth.status).toBe(401);
		}

		// Wrong borrower cookie -> 403
		const wrongBorrower = evaluateBastAccess({
			picUser: null,
			borrowerSession: { email: 'other@student.kampus.ac.id', exp: Date.now() + 60_000 },
			loanBorrowerEmail: 'andi.pratama@student.kampus.ac.id'
		});
		expect(wrongBorrower.allowed).toBe(false);
		if (!wrongBorrower.allowed) {
			expect(wrongBorrower.status).toBe(403);
		}

		// Matching borrower cookie -> allowed
		const matchingBorrower = evaluateBastAccess({
			picUser: null,
			borrowerSession: { email: 'ANDI.PRATAMA@student.kampus.ac.id', exp: Date.now() + 60_000 },
			loanBorrowerEmail: 'andi.pratama@student.kampus.ac.id'
		});
		expect(matchingBorrower).toEqual({ allowed: true, actor: 'BORROWER' });

		// Authenticated PIC -> allowed
		const picAccess = evaluateBastAccess({
			picUser: { id: '11111111-2222-4333-8444-555555555555' },
			borrowerSession: null,
			loanBorrowerEmail: 'andi.pratama@student.kampus.ac.id'
		});
		expect(picAccess).toEqual({ allowed: true, actor: 'PIC' });
	});
});
