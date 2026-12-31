import { and, asc, desc, eq, gt, isNull, or, sql } from 'drizzle-orm';
import { z } from 'zod';
import {
	addDaysToDateString,
	getTodayWibDateString,
	toWibDateString
} from '#lib/domain/calendar.ts';
import { LOAN_STATUS_META, formatWibDateTime } from '#lib/domain/loan.ts';
import { db } from '#lib/server/db/index.ts';
import {
	auditLogs,
	borrowerPenalties,
	equipment,
	loanRequests,
	magicLinks,
	notificationLogs,
	type LoanStatus
} from '#lib/server/db/schema.ts';
import { findActivePenalty } from '#lib/server/services/loan-requests.ts';
import {
	sendApprovalWithQrEmail,
	sendManualReminderEmail,
	sendRejectionNotificationEmail
} from '#lib/server/services/mailer.ts';
import type { AuthenticatedPicUser } from '#lib/server/services/pic-auth.ts';
import {
	computeTokenExpiry,
	generateRawToken,
	hashToken,
	maskEmail
} from '#lib/server/services/tokens.ts';

// ============================================================================
// Pure Guards, Schemas & Formatters (Unit Tested)
// ============================================================================

export function canApproveLoanStatus(status: LoanStatus): boolean {
	return status === 'PENDING_APPROVAL';
}

export function canRejectLoanStatus(status: LoanStatus): boolean {
	return status === 'PENDING_APPROVAL';
}

export const approveRequestInputSchema = z.object({
	requestId: z.string().uuid('ID permohonan tidak valid.'),
	note: z.string().trim().max(500, 'Catatan maksimal 500 karakter.').optional().default('')
});

export const rejectRequestInputSchema = z.object({
	requestId: z.string().uuid('ID permohonan tidak valid.'),
	reason: z
		.string()
		.trim()
		.min(10, 'Alasan penolakan wajib diisi minimal 10 karakter.')
		.max(500, 'Alasan penolakan maksimal 500 karakter.')
});

/**
 * Evaluate whether an approval can proceed given effective stock, overlapping reserved units,
 * requested quantity, current status, and active penalty state.
 */
export function evaluateApprovalPreconditions(params: {
	status: LoanStatus;
	requestedQuantity: number;
	totalStock: number;
	maintenanceStock: number;
	maxReservedUnits: number;
	hasPenalty: boolean;
	penaltyBlockedUntilDisplay?: string | null;
}):
	| { ok: true; availableUnits: number }
	| {
			ok: false;
			status: 403 | 409;
			code: 'INVALID_STATE_TRANSITION' | 'BORROWER_PENALIZED' | 'INSUFFICIENT_STOCK';
			message: string;
	  } {
	if (!canApproveLoanStatus(params.status)) {
		return {
			ok: false,
			status: 409,
			code: 'INVALID_STATE_TRANSITION',
			message: `Permohonan dengan status "${LOAN_STATUS_META[params.status].label}" tidak dapat disetujui.`
		};
	}

	if (params.hasPenalty) {
		const untilPart = params.penaltyBlockedUntilDisplay
			? ` hingga ${params.penaltyBlockedUntilDisplay}`
			: '';
		return {
			ok: false,
			status: 403,
			code: 'BORROWER_PENALIZED',
			message: `Peminjam memiliki penalti penangguhan 14 hari kerja yang masih aktif${untilPart}. Permohonan tidak dapat disetujui.`
		};
	}

	const effectiveStock = Math.max(0, params.totalStock - Math.max(0, params.maintenanceStock));
	const availableUnits = Math.max(0, effectiveStock - Math.max(0, params.maxReservedUnits));

	if (params.requestedQuantity > availableUnits) {
		return {
			ok: false,
			status: 409,
			code: 'INSUFFICIENT_STOCK',
			message: `Stok tidak mencukupi pada rentang jadwal ini (tersedia ${availableUnits} unit, diminta ${params.requestedQuantity} unit).`
		};
	}

	return { ok: true, availableUnits };
}

/**
 * Build a prefilled `https://wa.me/<phone>?text=<encoded>` link for PIC follow-ups (TRD-03 F5).
 */
export function buildWhatsAppDeepLink(rawPhone: string, message: string): string {
	let digits = rawPhone.replace(/[^0-9]/g, '');
	if (digits.startsWith('08')) {
		digits = `62${digits.slice(1)}`;
	} else if (digits.startsWith('8')) {
		digits = `62${digits}`;
	}
	return `https://wa.me/${digits}?text=${encodeURIComponent(message)}`;
}

// ============================================================================
// Dashboard & Sidebar KPI Aggregations (TRD-03 F2 single FILTER query)
// ============================================================================

interface SidebarCountRow extends Record<string, unknown> {
	pending_count: number;
	active_count: number;
}

export async function getPicSidebarCounts(): Promise<{
	pendingCount: number;
	activeCount: number;
}> {
	const rows = await db.execute<SidebarCountRow>(sql`
		SELECT
			COUNT(*) FILTER (WHERE status = 'PENDING_APPROVAL')::int AS pending_count,
			COUNT(*) FILTER (WHERE status IN ('BORROWED', 'OVERDUE'))::int AS active_count
		FROM loan_requests
	`);

	return {
		pendingCount: Number(rows[0]?.pending_count ?? 0),
		activeCount: Number(rows[0]?.active_count ?? 0)
	};
}

interface DashboardKpiRow extends Record<string, unknown> {
	pending_approval_count: number;
	active_borrowed_units: number;
	due_today_count: number;
	overdue_count: number;
	tomorrow_returns_count: number;
}

export async function getPicDashboardData() {
	const todayWib = getTodayWibDateString();
	const tomorrowWib = addDaysToDateString(todayWib, 1);

	const [kpiRows, pendingRequests, activeAndOverdueLoans] = await Promise.all([
		db.execute<DashboardKpiRow>(sql`
			SELECT
				COUNT(*) FILTER (WHERE status = 'PENDING_APPROVAL')::int AS pending_approval_count,
				COALESCE(SUM(quantity) FILTER (WHERE status IN ('BORROWED', 'OVERDUE')), 0)::int AS active_borrowed_units,
				COUNT(*) FILTER (
					WHERE status = 'BORROWED'
					AND (effective_due_at AT TIME ZONE 'Asia/Jakarta')::date = ${todayWib}::date
				)::int AS due_today_count,
				COUNT(*) FILTER (
					WHERE status = 'OVERDUE'
					OR (status = 'BORROWED' AND effective_due_at < NOW())
				)::int AS overdue_count,
				COUNT(*) FILTER (
					WHERE status IN ('BORROWED', 'APPROVED')
					AND (effective_due_at AT TIME ZONE 'Asia/Jakarta')::date = ${tomorrowWib}::date
				)::int AS tomorrow_returns_count
			FROM loan_requests
		`),
		db.query.loanRequests.findMany({
			where: eq(loanRequests.status, 'PENDING_APPROVAL'),
			orderBy: [desc(loanRequests.createdAt)],
			limit: 5,
			with: {
				equipment: {
					columns: {
						name: true,
						sku: true,
						slug: true
					}
				}
			}
		}),
		db.query.loanRequests.findMany({
			where: or(eq(loanRequests.status, 'OVERDUE'), eq(loanRequests.status, 'BORROWED')),
			orderBy: [asc(loanRequests.effectiveDueAt)],
			with: {
				equipment: {
					columns: {
						name: true,
						sku: true
					}
				}
			}
		})
	]);

	const nowMs = Date.now();

	const overdueAlerts = activeAndOverdueLoans
		.filter((loan) => loan.status === 'OVERDUE' || loan.effectiveDueAt.getTime() < nowMs)
		.map((loan) => {
			const daysLate = Math.max(
				1,
				Math.ceil((nowMs - loan.effectiveDueAt.getTime()) / (24 * 60 * 60 * 1000))
			);
			const waMessage = `Halo ${loan.borrowerName}, ini pengingat dari PIC Lab Informatika SiPeraLab. Peminjaman ${loan.equipment.name} (#${loan.requestCode}) telah melewati jatuh tempo (${formatWibDateTime(loan.effectiveDueAt, { shortMonth: true })}). Mohon segera dikembalikan ke loket lab.`;
			return {
				id: loan.id,
				requestCode: loan.requestCode,
				borrowerName: loan.borrowerName,
				borrowerWhatsapp: loan.borrowerWhatsapp,
				equipmentName: loan.equipment.name,
				quantity: loan.quantity,
				daysLate,
				effectiveDueDisplay: formatWibDateTime(loan.effectiveDueAt, { shortMonth: true }),
				whatsappUrl: buildWhatsAppDeepLink(loan.borrowerWhatsapp, waMessage)
			};
		});

	const dueTodayAlerts = activeAndOverdueLoans
		.filter(
			(loan) =>
				loan.status === 'BORROWED' &&
				loan.effectiveDueAt.getTime() >= nowMs &&
				toWibDateString(loan.effectiveDueAt) === todayWib
		)
		.map((loan) => {
			const waMessage = `Halo ${loan.borrowerName}, mengingatkan peminjaman ${loan.equipment.name} (#${loan.requestCode}) jatuh tempo hari ini (${formatWibDateTime(loan.effectiveDueAt, { shortMonth: true })}).`;
			return {
				id: loan.id,
				requestCode: loan.requestCode,
				borrowerName: loan.borrowerName,
				equipmentName: loan.equipment.name,
				quantity: loan.quantity,
				effectiveDueDisplay: formatWibDateTime(loan.effectiveDueAt, { shortMonth: true }),
				whatsappUrl: buildWhatsAppDeepLink(loan.borrowerWhatsapp, waMessage)
			};
		});

	const kpi = kpiRows[0];

	return {
		todayWib,
		tomorrowWib,
		kpis: {
			pendingApprovalCount: Number(kpi?.pending_approval_count ?? 0),
			activeBorrowedUnits: Number(kpi?.active_borrowed_units ?? 0),
			dueTodayCount: Number(kpi?.due_today_count ?? 0),
			overdueCount: Number(kpi?.overdue_count ?? 0),
			tomorrowReturnsCount: Number(kpi?.tomorrow_returns_count ?? 0)
		},
		pendingRequests: pendingRequests.map((req) => ({
			id: req.id,
			requestCode: req.requestCode,
			borrowerRole: req.borrowerRole,
			borrowerName: req.borrowerName,
			borrowerIdNumber: req.borrowerIdNumber,
			equipmentName: req.equipment.name,
			equipmentSku: req.equipment.sku,
			quantity: req.quantity,
			pickupAt: req.pickupAt.toISOString(),
			effectiveDueAt: req.effectiveDueAt.toISOString()
		})),
		overdueAlerts,
		dueTodayAlerts
	};
}

// ============================================================================
// Transactional Approval & Rejection Actions (PRD-03 FR-3, FR-4 / TRD-03 F3, F4)
// ============================================================================

export type ApproveLoanResult =
	| {
			ok: true;
			requestCode: string;
			emailSent: boolean;
			maskedEmail: string;
	  }
	| {
			ok: false;
			status: 400 | 403 | 404 | 409;
			code:
				| 'VALIDATION_ERROR'
				| 'NOT_FOUND'
				| 'INVALID_STATE_TRANSITION'
				| 'BORROWER_PENALIZED'
				| 'INSUFFICIENT_STOCK';
			message: string;
	  };

/**
 * Concurrency-safe PIC approval:
 * Locks the target `equipment` row (`SELECT ... FOR UPDATE`), re-verifies active penalties
 * and overlapping stock inside the same transaction, transitions `PENDING_APPROVAL` -> `APPROVED`,
 * stores HMAC QR token hash, creates a status Magic Link, writes an immutable audit log,
 * and dispatches the approval + QR ticket email via Mailpit.
 */
export async function approveLoanRequest(params: {
	requestId: string;
	picUser: AuthenticatedPicUser;
	note?: string;
}): Promise<ApproveLoanResult> {
	const parsed = approveRequestInputSchema.safeParse({
		requestId: params.requestId,
		note: params.note
	});
	if (!parsed.success) {
		return {
			ok: false,
			status: 400,
			code: 'VALIDATION_ERROR',
			message: parsed.error.issues[0]?.message ?? 'Data persetujuan tidak valid.'
		};
	}

	const now = new Date();
	const qrNonce = generateRawToken(24);
	const qrTokenHash = hashToken(qrNonce);
	const statusMagicRawToken = generateRawToken(32);
	const statusMagicHash = hashToken(statusMagicRawToken);
	const statusMagicExpiresAt = computeTokenExpiry('STATUS_ACCESS', now);

	const txResult = await db.transaction(async (tx) => {
		// 1. Fetch & lock loan_requests row
		const [loan] = await tx
			.select()
			.from(loanRequests)
			.where(eq(loanRequests.id, parsed.data.requestId))
			.for('update');

		if (!loan) {
			return {
				ok: false as const,
				status: 404 as const,
				code: 'NOT_FOUND' as const,
				message: 'Permohonan peminjaman tidak ditemukan.'
			};
		}

		// 2. Lock parent equipment row with FOR UPDATE to serialize concurrent approvals (TRD-03)
		const [lockedEquipment] = await tx
			.select()
			.from(equipment)
			.where(eq(equipment.id, loan.equipmentId))
			.for('update');

		if (!lockedEquipment) {
			return {
				ok: false as const,
				status: 404 as const,
				code: 'NOT_FOUND' as const,
				message: 'Data peralatan tidak ditemukan.'
			};
		}

		// 3. Re-check active penalties inside transaction
		const penaltyRows = await tx
			.select({
				blockedUntil: borrowerPenalties.blockedUntil,
				liftedAt: borrowerPenalties.liftedAt,
				reason: borrowerPenalties.reason
			})
			.from(borrowerPenalties)
			.where(
				and(
					isNull(borrowerPenalties.liftedAt),
					gt(borrowerPenalties.blockedUntil, now),
					or(
						eq(borrowerPenalties.borrowerIdNumber, loan.borrowerIdNumber),
						eq(borrowerPenalties.borrowerEmail, loan.borrowerEmail)
					)
				)
			);
		const activePenalty = findActivePenalty(penaltyRows, now);

		// 4. Re-verify real-time overlapping stock inside the locked transaction
		const startWib = toWibDateString(loan.pickupAt);
		const endWib = toWibDateString(loan.effectiveDueAt);

		const overlapRows = await tx.execute<{ max_reserved: number }>(sql`
			WITH calendar_days AS (
				SELECT gs::date AS day_date
				FROM generate_series(${startWib}::date, ${endWib}::date, interval '1 day') AS gs
			),
			daily_totals AS (
				SELECT
					cd.day_date,
					COALESCE(SUM(lr.quantity), 0)::int AS reserved_units
				FROM calendar_days cd
				LEFT JOIN loan_requests lr
					ON lr.equipment_id = ${lockedEquipment.id}::uuid
					AND lr.id <> ${loan.id}::uuid
					AND lr.status IN ('APPROVED', 'BORROWED', 'OVERDUE')
					AND (lr.pickup_at AT TIME ZONE 'Asia/Jakarta')::date <= cd.day_date
					AND (lr.effective_due_at AT TIME ZONE 'Asia/Jakarta')::date >= cd.day_date
				GROUP BY cd.day_date
			)
			SELECT COALESCE(MAX(reserved_units), 0)::int AS max_reserved
			FROM daily_totals
		`);
		const maxReservedUnits = Number(overlapRows[0]?.max_reserved ?? 0);

		const precondition = evaluateApprovalPreconditions({
			status: loan.status,
			requestedQuantity: loan.quantity,
			totalStock: lockedEquipment.totalStock,
			maintenanceStock: lockedEquipment.maintenanceStock,
			maxReservedUnits,
			hasPenalty: activePenalty !== null,
			penaltyBlockedUntilDisplay: activePenalty
				? formatWibDateTime(activePenalty.blockedUntil, { includeDayName: true })
				: null
		});

		if (!precondition.ok) {
			return precondition;
		}

		// 5. Commit APPROVED transition & store qrTokenHash
		await tx
			.update(loanRequests)
			.set({
				status: 'APPROVED',
				qrTokenHash,
				approvedBy: params.picUser.id,
				approvedAt: now,
				updatedAt: now
			})
			.where(eq(loanRequests.id, loan.id));

		// 6. Issue 24-hour status Magic Link so approval email opens the QR pass directly
		await tx.insert(magicLinks).values({
			requestId: loan.id,
			tokenHash: statusMagicHash,
			purpose: 'STATUS_ACCESS',
			expiresAt: statusMagicExpiresAt
		});

		// 7. Write immutable audit log
		await tx.insert(auditLogs).values({
			requestId: loan.id,
			eventType: 'APPROVED',
			actorType: 'PIC',
			actorPicId: params.picUser.id,
			actorName: params.picUser.name,
			summary: `Permohonan #${loan.requestCode} (${loan.quantity} unit ${lockedEquipment.name}) disetujui dan Tiket QR diterbitkan ke email peminjam.`,
			metadata: {
				requestCode: loan.requestCode,
				previousStatus: 'PENDING_APPROVAL',
				newStatus: 'APPROVED',
				note: parsed.data.note || null,
				remainingUnitsAfterApproval: precondition.availableUnits - loan.quantity
			}
		});

		return {
			ok: true as const,
			loan,
			equipment: lockedEquipment
		};
	});

	if (!txResult.ok) {
		return txResult;
	}

	let emailSent = true;
	try {
		await sendApprovalWithQrEmail({
			to: txResult.loan.borrowerEmail,
			borrowerName: txResult.loan.borrowerName,
			requestCode: txResult.loan.requestCode,
			equipmentName: txResult.equipment.name,
			quantity: txResult.loan.quantity,
			pickupDisplay: formatWibDateTime(txResult.loan.pickupAt, { includeDayName: true }),
			effectiveDueDisplay: formatWibDateTime(txResult.loan.effectiveDueAt, {
				includeDayName: true
			}),
			storageLocation: txResult.equipment.storageLocation,
			approverName: params.picUser.name,
			statusMagicToken: statusMagicRawToken
		});
	} catch (err) {
		emailSent = false;
		console.error(
			'[mailer] Failed to send approval email for request:',
			txResult.loan.requestCode,
			err instanceof Error ? err.message : 'Unknown error'
		);
	}

	return {
		ok: true,
		requestCode: txResult.loan.requestCode,
		emailSent,
		maskedEmail: maskEmail(txResult.loan.borrowerEmail)
	};
}

export type RejectLoanResult =
	| {
			ok: true;
			requestCode: string;
			emailSent: boolean;
			maskedEmail: string;
	  }
	| {
			ok: false;
			status: 400 | 404 | 409;
			code: 'VALIDATION_ERROR' | 'NOT_FOUND' | 'INVALID_STATE_TRANSITION';
			message: string;
	  };

/**
 * Reject a `PENDING_APPROVAL` loan request with a mandatory Indonesian reason,
 * write an immutable `REJECTED` audit log, and send rejection email via Mailpit.
 */
export async function rejectLoanRequest(params: {
	requestId: string;
	picUser: AuthenticatedPicUser;
	reason: string;
}): Promise<RejectLoanResult> {
	const parsed = rejectRequestInputSchema.safeParse({
		requestId: params.requestId,
		reason: params.reason
	});
	if (!parsed.success) {
		return {
			ok: false,
			status: 400,
			code: 'VALIDATION_ERROR',
			message: parsed.error.issues[0]?.message ?? 'Alasan penolakan tidak valid.'
		};
	}

	const now = new Date();

	const txResult = await db.transaction(async (tx) => {
		const [loan] = await tx
			.select()
			.from(loanRequests)
			.where(eq(loanRequests.id, parsed.data.requestId))
			.for('update');

		if (!loan) {
			return {
				ok: false as const,
				status: 404 as const,
				code: 'NOT_FOUND' as const,
				message: 'Permohonan peminjaman tidak ditemukan.'
			};
		}

		if (!canRejectLoanStatus(loan.status)) {
			return {
				ok: false as const,
				status: 409 as const,
				code: 'INVALID_STATE_TRANSITION' as const,
				message: `Permohonan dengan status "${LOAN_STATUS_META[loan.status].label}" tidak dapat ditolak.`
			};
		}

		const [eqRow] = await tx
			.select({ name: equipment.name })
			.from(equipment)
			.where(eq(equipment.id, loan.equipmentId));

		await tx
			.update(loanRequests)
			.set({
				status: 'REJECTED',
				rejectionReason: parsed.data.reason,
				approvedBy: params.picUser.id,
				updatedAt: now
			})
			.where(eq(loanRequests.id, loan.id));

		await tx.insert(auditLogs).values({
			requestId: loan.id,
			eventType: 'REJECTED',
			actorType: 'PIC',
			actorPicId: params.picUser.id,
			actorName: params.picUser.name,
			summary: `Permohonan #${loan.requestCode} (${eqRow?.name ?? 'peralatan'}) ditolak oleh PIC. Alasan: ${parsed.data.reason}`,
			metadata: {
				requestCode: loan.requestCode,
				previousStatus: 'PENDING_APPROVAL',
				newStatus: 'REJECTED',
				reason: parsed.data.reason
			}
		});

		return {
			ok: true as const,
			loan,
			equipmentName: eqRow?.name ?? 'Peralatan Lab'
		};
	});

	if (!txResult.ok) {
		return txResult;
	}

	let emailSent = true;
	try {
		await sendRejectionNotificationEmail({
			to: txResult.loan.borrowerEmail,
			borrowerName: txResult.loan.borrowerName,
			requestCode: txResult.loan.requestCode,
			equipmentName: txResult.equipmentName,
			quantity: txResult.loan.quantity,
			rejectionReason: parsed.data.reason,
			picName: params.picUser.name
		});
	} catch (err) {
		emailSent = false;
		console.error(
			'[mailer] Failed to send rejection email for request:',
			txResult.loan.requestCode,
			err instanceof Error ? err.message : 'Unknown error'
		);
	}

	return {
		ok: true,
		requestCode: txResult.loan.requestCode,
		emailSent,
		maskedEmail: maskEmail(txResult.loan.borrowerEmail)
	};
}

/**
 * Send a manual due-today / overdue reminder email from PIC dashboard (PRD-03 FR-5).
 */
export async function sendBorrowerManualReminder(params: {
	requestId: string;
	picUser: AuthenticatedPicUser;
}): Promise<
	| { ok: true; requestCode: string; maskedEmail: string }
	| { ok: false; status: 400 | 404; message: string }
> {
	const idCheck = z.string().uuid().safeParse(params.requestId);
	if (!idCheck.success) {
		return { ok: false, status: 400, message: 'ID peminjaman tidak valid.' };
	}

	const loan = await db.query.loanRequests.findFirst({
		where: eq(loanRequests.id, idCheck.data),
		with: {
			equipment: { columns: { name: true } }
		}
	});

	if (!loan) {
		return { ok: false, status: 404, message: 'Peminjaman tidak ditemukan.' };
	}

	const isOverdue = loan.status === 'OVERDUE' || loan.effectiveDueAt.getTime() < Date.now();
	const todayWib = getTodayWibDateString();
	const notifType = isOverdue ? 'OVERDUE' : 'DUE_TODAY';

	await sendManualReminderEmail({
		to: loan.borrowerEmail,
		borrowerName: loan.borrowerName,
		requestCode: loan.requestCode,
		equipmentName: loan.equipment.name,
		quantity: loan.quantity,
		effectiveDueDisplay: formatWibDateTime(loan.effectiveDueAt, { includeDayName: true }),
		isOverdue,
		picName: params.picUser.name
	});

	// Record notification deduplication & audit trail cleanly
	await db
		.insert(notificationLogs)
		.values({
			requestId: loan.id,
			notificationType: notifType,
			sentDateWib: todayWib
		})
		.onConflictDoNothing({
			target: [
				notificationLogs.requestId,
				notificationLogs.notificationType,
				notificationLogs.sentDateWib
			]
		});

	await db.insert(auditLogs).values({
		requestId: loan.id,
		eventType: isOverdue ? 'MARKED_OVERDUE' : 'APPROVED',
		actorType: 'PIC',
		actorPicId: params.picUser.id,
		actorName: params.picUser.name,
		summary: `Email pengingat manual (${isOverdue ? 'keterlambatan' : 'jatuh tempo hari ini'}) dikirim ke peminjam #${loan.requestCode}.`,
		metadata: {
			requestCode: loan.requestCode,
			action: 'MANUAL_REMINDER',
			notificationType: notifType,
			sentDateWib: todayWib
		}
	});

	return {
		ok: true,
		requestCode: loan.requestCode,
		maskedEmail: maskEmail(loan.borrowerEmail)
	};
}
