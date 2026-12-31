import { eq } from 'drizzle-orm';
import { z } from 'zod';
import { LOAN_STATUS_META, formatWibDateTime } from '#lib/domain/loan.ts';
import { db } from '#lib/server/db/index.ts';
import {
	auditLogs,
	equipment,
	handoverInspections,
	inspectionConditionEnum,
	loanRequests,
	type EquipmentAccessoryItem,
	type EquipmentCategory,
	type HandoverType,
	type InspectionChecklistItem,
	type InspectionCondition,
	type LoanStatus
} from '#lib/server/db/schema.ts';
import {
	sendHandoverConfirmationEmail,
	sendPenaltyAppliedEmail
} from '#lib/server/services/mailer.ts';
import {
	applyLateReturnPenalty,
	shouldApplyLatePenalty,
	type ApplyLatePenaltyResult
} from '#lib/server/services/penalties.ts';
import type { AuthenticatedPicUser } from '#lib/server/services/pic-auth.ts';
import { verifyQrPayload } from '#lib/server/services/tokens.ts';

// ============================================================================
// Pure Domain Rules, Labels & Zod Validation (Unit Tested)
// ============================================================================

export const INSPECTION_CONDITION_LABELS: Record<InspectionCondition, string> = {
	EXCELLENT: 'Sangat Baik',
	GOOD: 'Baik',
	MINOR_DAMAGE: 'Perlu Catatan / Rusak Ringan',
	MAJOR_DAMAGE: 'Rusak Berat'
};

export function getBastPdfPath(requestCode: string): string {
	return `/api/v1/requests/${encodeURIComponent(requestCode)}/bast`;
}

export type HandoverEligibility =
	| { eligible: true; action: HandoverType }
	| {
			eligible: false;
			httpStatus: 409;
			code: 'ALREADY_RETURNED' | 'INVALID_STATE_FOR_SCAN';
			message: string;
	  };

/**
 * Determine whether a loan status is eligible for QR Checkout or Check-in.
 * - `APPROVED` -> `CHECKOUT`
 * - `BORROWED` or `OVERDUE` -> `CHECKIN`
 * - `RETURNED` -> `409 ALREADY_RETURNED` (UI displays read-only summary + BAST download)
 * - Other statuses -> `409 INVALID_STATE_FOR_SCAN`
 */
export function determineHandoverEligibility(status: LoanStatus): HandoverEligibility {
	if (status === 'APPROVED') {
		return { eligible: true, action: 'CHECKOUT' };
	}
	if (status === 'BORROWED' || status === 'OVERDUE') {
		return { eligible: true, action: 'CHECKIN' };
	}
	if (status === 'RETURNED') {
		return {
			eligible: false,
			httpStatus: 409,
			code: 'ALREADY_RETURNED',
			message: 'Transaksi ini sudah selesai dikembalikan. Anda dapat mengunduh dokumen BAST PDF.'
		};
	}
	return {
		eligible: false,
		httpStatus: 409,
		code: 'INVALID_STATE_FOR_SCAN',
		message: `Permohonan berstatus "${LOAN_STATUS_META[status].label}" tidak dapat diproses untuk serah-terima QR.`
	};
}

export type ParsedScanInput =
	| {
			ok: true;
			mode: 'SIGNED_QR';
			requestId: string;
			requestCode: string;
			nonce: string;
	  }
	| {
			ok: true;
			mode: 'MANUAL_CODE';
			requestCode: string;
	  }
	| {
			ok: false;
			status: 400;
			code: 'INVALID_QR_SIGNATURE';
			message: string;
	  };

const MANUAL_REQUEST_CODE_REGEX = /^#?(REQ-\d{4}-\d{4,})$/i;

/**
 * Parse and cryptographically verify either a signed QR payload (`v1:id:code:nonce:hmac`)
 * or a manual counter request code (`REQ-YYYY-NNNN`).
 * Any malformed or tampered `v1:` payload is rejected immediately with `400 INVALID_QR_SIGNATURE`.
 */
export function parseHandoverScanInput(rawInput: string, secret?: string): ParsedScanInput {
	const trimmed = rawInput.trim();
	if (!trimmed) {
		return {
			ok: false,
			status: 400,
			code: 'INVALID_QR_SIGNATURE',
			message: 'Masukkan kode transaksi atau pindai Tiket QR yang valid.'
		};
	}

	if (trimmed.startsWith('v1:') || trimmed.includes(':')) {
		const verified = verifyQrPayload(trimmed, secret);
		if (!verified) {
			return {
				ok: false,
				status: 400,
				code: 'INVALID_QR_SIGNATURE',
				message: 'Tanda tangan HMAC Tiket QR tidak valid atau telah dimodifikasi.'
			};
		}
		return {
			ok: true,
			mode: 'SIGNED_QR',
			requestId: verified.requestId,
			requestCode: verified.requestCode.toUpperCase(),
			nonce: verified.nonce
		};
	}

	const manualMatch = MANUAL_REQUEST_CODE_REGEX.exec(trimmed);
	if (manualMatch) {
		return {
			ok: true,
			mode: 'MANUAL_CODE',
			requestCode: manualMatch[1].toUpperCase()
		};
	}

	return {
		ok: false,
		status: 400,
		code: 'INVALID_QR_SIGNATURE',
		message:
			'Format token QR atau kode transaksi tidak dikenali. Gunakan Tiket QR resmi atau kode REQ-YYYY-NNNN.'
	};
}

/**
 * Build default physical inspection checklist items from `equipment.accessories`.
 */
export function buildDefaultInspectionChecklist(
	accessories: readonly EquipmentAccessoryItem[]
): InspectionChecklistItem[] {
	const baseChecks: InspectionChecklistItem[] = [
		{
			itemName: 'Fisik bodi, layar, dan casing unit dalam kondisi utuh',
			expectedQuantity: 1,
			checked: true
		}
	];

	const accessoryChecks: InspectionChecklistItem[] = accessories.map((acc) => ({
		itemName: acc.name,
		expectedQuantity: acc.quantity,
		checked: true
	}));

	const functionalCheck: InspectionChecklistItem = {
		itemName: 'Uji fungsi daya, port koneksi, dan kelengkapan operasi normal',
		expectedQuantity: 1,
		checked: true
	};

	return [...baseChecks, ...accessoryChecks, functionalCheck];
}

export const checklistItemSchema = z.object({
	itemName: z.string().trim().min(1, 'Nama item checklist tidak boleh kosong.').max(200),
	expectedQuantity: z.coerce.number().int().min(1).max(100).default(1),
	checked: z.boolean(),
	note: z.string().trim().max(200).optional()
});

export const confirmHandoverInputSchema = z.object({
	requestId: z.string().uuid('ID permohonan tidak valid.'),
	action: z.enum(['CHECKOUT', 'CHECKIN']),
	conditionRating: z.enum(inspectionConditionEnum.enumValues, {
		message: 'Pilih penilaian kondisi fisik unit.'
	}),
	notes: z.string().trim().max(1000, 'Catatan maksimal 1000 karakter.').optional().default(''),
	checklist: z
		.array(checklistItemSchema)
		.min(1, 'Minimal satu item checklist inspeksi fisik harus tercatat.')
});

export type ConfirmHandoverInput = z.infer<typeof confirmHandoverInputSchema>;

/**
 * Determine whether a physical return is late relative to `effectiveDueAt`.
 */
export function computeReturnLateness(
	effectiveDueAt: Date,
	returnedAt: Date,
	currentStatus: LoanStatus
): { wasLate: boolean; daysLate: number } {
	const diffMs = returnedAt.getTime() - effectiveDueAt.getTime();
	if (currentStatus === 'OVERDUE' || diffMs > 0) {
		const daysLate = Math.max(1, Math.ceil(Math.max(diffMs, 1) / (24 * 60 * 60 * 1000)));
		return { wasLate: true, daysLate };
	}
	return { wasLate: false, daysLate: 0 };
}

// ============================================================================
// Database Verification & Transactional Checkout / Check-in Services
// ============================================================================

export interface VerifiedHandoverLoan {
	id: string;
	requestCode: string;
	status: LoanStatus;
	borrowerRole: 'STUDENT' | 'LECTURER' | 'STAFF';
	borrowerName: string;
	borrowerIdNumber: string;
	borrowerEmail: string;
	quantity: number;
	pickupAt: string;
	effectiveDueAt: string;
	equipment: {
		name: string;
		sku: string;
		category: EquipmentCategory;
		storageLocation: string;
		imageUrl: string | null;
	};
	defaultChecklist: InspectionChecklistItem[];
	existingCheckout: {
		conditionRating: InspectionCondition;
		notes: string | null;
		inspectedAt: string;
		checklist: InspectionChecklistItem[];
	} | null;
	existingCheckin: {
		conditionRating: InspectionCondition;
		notes: string | null;
		inspectedAt: string;
		checklist: InspectionChecklistItem[];
	} | null;
	bastPdfUrl: string | null;
}

export type VerifyHandoverResult =
	| {
			ok: true;
			action: HandoverType;
			verificationMode: 'SIGNED_QR' | 'MANUAL_CODE';
			loan: VerifiedHandoverLoan;
	  }
	| {
			ok: false;
			status: 400 | 404 | 409;
			code:
				| 'INVALID_QR_SIGNATURE'
				| 'REQUEST_NOT_FOUND'
				| 'ALREADY_RETURNED'
				| 'INVALID_STATE_FOR_SCAN';
			message: string;
			loan?: VerifiedHandoverLoan;
	  };

/**
 * Verify a scanned HMAC QR payload or manual request code and return the loan details
 * plus auto-detected `CHECKOUT` / `CHECKIN` mode and inspection checklist items.
 */
export async function verifyHandoverScan(rawInput: string): Promise<VerifyHandoverResult> {
	const parsed = parseHandoverScanInput(rawInput);
	if (!parsed.ok) {
		return parsed;
	}

	const loanRow = await db.query.loanRequests.findFirst({
		where: eq(loanRequests.requestCode, parsed.requestCode),
		with: {
			equipment: true,
			inspections: true
		}
	});

	if (!loanRow) {
		return {
			ok: false,
			status: 404,
			code: 'REQUEST_NOT_FOUND',
			message: `Permohonan #${parsed.requestCode} tidak ditemukan di sistem.`
		};
	}

	// Extra integrity check for signed QR payloads: ID must match database record
	if (parsed.mode === 'SIGNED_QR' && parsed.requestId !== loanRow.id) {
		return {
			ok: false,
			status: 400,
			code: 'INVALID_QR_SIGNATURE',
			message: 'Token QR tidak cocok dengan identitas transaksi di database.'
		};
	}

	const checkoutRec = loanRow.inspections.find((ins) => ins.type === 'CHECKOUT') ?? null;
	const checkinRec = loanRow.inspections.find((ins) => ins.type === 'CHECKIN') ?? null;
	const hasBast = Boolean(checkoutRec || checkinRec);

	const loanPayload: VerifiedHandoverLoan = {
		id: loanRow.id,
		requestCode: loanRow.requestCode,
		status: loanRow.status,
		borrowerRole: loanRow.borrowerRole,
		borrowerName: loanRow.borrowerName,
		borrowerIdNumber: loanRow.borrowerIdNumber,
		borrowerEmail: loanRow.borrowerEmail,
		quantity: loanRow.quantity,
		pickupAt: loanRow.pickupAt.toISOString(),
		effectiveDueAt: loanRow.effectiveDueAt.toISOString(),
		equipment: {
			name: loanRow.equipment.name,
			sku: loanRow.equipment.sku,
			category: loanRow.equipment.category,
			storageLocation: loanRow.equipment.storageLocation,
			imageUrl: loanRow.equipment.imageUrl
		},
		defaultChecklist: buildDefaultInspectionChecklist(loanRow.equipment.accessories),
		existingCheckout: checkoutRec
			? {
					conditionRating: checkoutRec.conditionRating,
					notes: checkoutRec.notes,
					inspectedAt: checkoutRec.inspectedAt.toISOString(),
					checklist: checkoutRec.checklist
				}
			: null,
		existingCheckin: checkinRec
			? {
					conditionRating: checkinRec.conditionRating,
					notes: checkinRec.notes,
					inspectedAt: checkinRec.inspectedAt.toISOString(),
					checklist: checkinRec.checklist
				}
			: null,
		bastPdfUrl: hasBast ? getBastPdfPath(loanRow.requestCode) : null
	};

	const eligibility = determineHandoverEligibility(loanRow.status);
	if (!eligibility.eligible) {
		return {
			ok: false,
			status: eligibility.httpStatus,
			code: eligibility.code,
			message: eligibility.message,
			loan: loanPayload
		};
	}

	return {
		ok: true,
		action: eligibility.action,
		verificationMode: parsed.mode,
		loan: loanPayload
	};
}

export type ConfirmHandoverResult =
	| {
			ok: true;
			action: HandoverType;
			requestCode: string;
			newStatus: 'BORROWED' | 'RETURNED';
			bastPdfUrl: string;
			wasLate: boolean;
			daysLate: number;
			penaltyApplied: boolean;
			penaltyBlockedUntilDisplay: string | null;
			emailSent: boolean;
	  }
	| {
			ok: false;
			status: 400 | 404 | 409;
			code: 'VALIDATION_ERROR' | 'REQUEST_NOT_FOUND' | 'INVALID_STATE_FOR_SCAN';
			message: string;
	  };

/**
 * Execute transactional Checkout (`APPROVED` -> `BORROWED`) or Check-in (`BORROWED`/`OVERDUE` -> `RETURNED`),
 * persist `handover_inspections`, append immutable `audit_logs`, and dispatch Indonesian BAST email via Mailpit.
 */
export async function confirmHandoverInspection(
	rawInput: unknown,
	picUser: AuthenticatedPicUser
): Promise<ConfirmHandoverResult> {
	const parsed = confirmHandoverInputSchema.safeParse(rawInput);
	if (!parsed.success) {
		return {
			ok: false,
			status: 400,
			code: 'VALIDATION_ERROR',
			message: parsed.error.issues[0]?.message ?? 'Data inspeksi fisik tidak valid.'
		};
	}

	const input = parsed.data;
	const checkedCount = input.checklist.filter((item) => item.checked).length;
	const totalItems = input.checklist.length;

	// For checkout, require at least one verified checklist item (and warn/reject if all unchecked)
	if (input.action === 'CHECKOUT' && checkedCount === 0) {
		return {
			ok: false,
			status: 400,
			code: 'VALIDATION_ERROR',
			message: 'Centang kelengkapan fisik dan aksesori sebelum mengonfirmasi pengambilan unit.'
		};
	}

	const now = new Date();

	const txResult = await db.transaction(async (tx) => {
		// Lock loan row FOR UPDATE
		const [loan] = await tx
			.select()
			.from(loanRequests)
			.where(eq(loanRequests.id, input.requestId))
			.for('update');

		if (!loan) {
			return {
				ok: false as const,
				status: 404 as const,
				code: 'REQUEST_NOT_FOUND' as const,
				message: 'Permohonan peminjaman tidak ditemukan.'
			};
		}

		const eligibility = determineHandoverEligibility(loan.status);
		if (!eligibility.eligible || eligibility.action !== input.action) {
			return {
				ok: false as const,
				status: 409 as const,
				code: 'INVALID_STATE_FOR_SCAN' as const,
				message: `Status permohonan saat ini (${LOAN_STATUS_META[loan.status].label}) tidak cocok dengan aksi ${input.action === 'CHECKOUT' ? 'Pengambilan' : 'Pengembalian'}.`
			};
		}

		const [eqRow] = await tx
			.select({ name: equipment.name, sku: equipment.sku })
			.from(equipment)
			.where(eq(equipment.id, loan.equipmentId));

		const bastPdfUrl = getBastPdfPath(loan.requestCode);
		const lateness =
			input.action === 'CHECKIN'
				? computeReturnLateness(loan.effectiveDueAt, now, loan.status)
				: { wasLate: false, daysLate: 0 };

		// Insert handover inspection (idempotency protected by unique (request_id, type))
		await tx.insert(handoverInspections).values({
			requestId: loan.id,
			type: input.action,
			checklist: input.checklist,
			conditionRating: input.conditionRating,
			notes: input.notes || null,
			bastPdfUrl,
			inspectedBy: picUser.id,
			inspectedAt: now
		});

		const newStatus: 'BORROWED' | 'RETURNED' =
			input.action === 'CHECKOUT' ? 'BORROWED' : 'RETURNED';

		await tx
			.update(loanRequests)
			.set({
				status: newStatus,
				checkedOutAt: input.action === 'CHECKOUT' ? now : loan.checkedOutAt,
				returnedAt: input.action === 'CHECKIN' ? now : loan.returnedAt,
				updatedAt: now
			})
			.where(eq(loanRequests.id, loan.id));

		const conditionLabel = INSPECTION_CONDITION_LABELS[input.conditionRating];
		const eqName = eqRow?.name ?? 'Peralatan Lab';
		const auditSummary =
			input.action === 'CHECKOUT'
				? `Serah-terima ${loan.quantity} unit ${eqName} (${checkedCount}/${totalItems} checklist aksesori terverifikasi, kondisi ${conditionLabel}).`
				: `Pengembalian ${loan.quantity} unit ${eqName} selesai${lateness.wasLate ? ` (terlambat ${lateness.daysLate} hari)` : ' tepat waktu'}, ${checkedCount}/${totalItems} checklist lengkap, kondisi ${conditionLabel}.`;

		await tx.insert(auditLogs).values({
			requestId: loan.id,
			eventType: input.action === 'CHECKOUT' ? 'CHECKOUT_BAST' : 'RETURNED',
			actorType: 'PIC',
			actorPicId: picUser.id,
			actorName: picUser.name,
			summary: auditSummary,
			metadata: {
				requestCode: loan.requestCode,
				action: input.action,
				conditionRating: input.conditionRating,
				checkedCount,
				totalItems,
				wasLate: lateness.wasLate,
				daysLate: lateness.daysLate,
				bastPdfUrl
			}
		});

		// Automatically apply 14-workday penalty on late check-in (PRD-05 FR-3)
		let penaltyResult: ApplyLatePenaltyResult | null = null;
		if (input.action === 'CHECKIN' && shouldApplyLatePenalty(lateness)) {
			penaltyResult = await applyLateReturnPenalty(
				{
					loanId: loan.id,
					requestCode: loan.requestCode,
					borrowerName: loan.borrowerName,
					borrowerEmail: loan.borrowerEmail,
					borrowerIdNumber: loan.borrowerIdNumber,
					equipmentName: eqName,
					returnedAt: now,
					daysLate: lateness.daysLate
				},
				tx
			);
		}

		return {
			ok: true as const,
			loan,
			equipmentName: eqName,
			newStatus,
			bastPdfUrl,
			lateness,
			conditionLabel,
			penaltyResult
		};
	});

	if (!txResult.ok) {
		return txResult;
	}

	let emailSent = true;
	try {
		await sendHandoverConfirmationEmail({
			to: txResult.loan.borrowerEmail,
			borrowerName: txResult.loan.borrowerName,
			requestCode: txResult.loan.requestCode,
			equipmentName: txResult.equipmentName,
			quantity: txResult.loan.quantity,
			picName: picUser.name,
			conditionLabel: txResult.conditionLabel,
			checkedSummary: `${checkedCount}/${totalItems} item terverifikasi`,
			effectiveDueDisplay: formatWibDateTime(txResult.loan.effectiveDueAt, {
				includeDayName: true
			}),
			bastPath: txResult.bastPdfUrl,
			action: input.action,
			wasLate: txResult.lateness.wasLate
		});
	} catch (err) {
		emailSent = false;
		console.error(
			'[mailer] Failed to send handover confirmation email for request:',
			txResult.loan.requestCode,
			err instanceof Error ? err.message : 'Unknown error'
		);
	}

	// Send dedicated 14-workday penalty notice email when late return triggers penalty
	if (txResult.penaltyResult) {
		try {
			await sendPenaltyAppliedEmail({
				to: txResult.loan.borrowerEmail,
				borrowerName: txResult.loan.borrowerName,
				borrowerIdNumber: txResult.loan.borrowerIdNumber,
				requestCode: txResult.loan.requestCode,
				equipmentName: txResult.equipmentName,
				daysLate: txResult.lateness.daysLate,
				blockedUntilDisplay: txResult.penaltyResult.blockedUntilDisplay,
				reason: txResult.penaltyResult.reason
			});
		} catch (err) {
			console.error(
				'[mailer] Failed to send penalty notice email for request:',
				txResult.loan.requestCode,
				err instanceof Error ? err.message : 'Unknown error'
			);
		}
	}

	return {
		ok: true,
		action: input.action,
		requestCode: txResult.loan.requestCode,
		newStatus: txResult.newStatus,
		bastPdfUrl: txResult.bastPdfUrl,
		wasLate: txResult.lateness.wasLate,
		daysLate: txResult.lateness.daysLate,
		penaltyApplied: txResult.penaltyResult !== null,
		penaltyBlockedUntilDisplay: txResult.penaltyResult?.blockedUntilDisplay ?? null,
		emailSent
	};
}
