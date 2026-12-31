import { and, desc, eq, gte, isNull, lte } from 'drizzle-orm';
import { z } from 'zod';
import {
	addDaysToDateString,
	buildHolidayMap,
	getOperatingHoursForDate,
	toWibDateString,
	wibDateTimeToUtcDate,
	type HolidayEntry
} from '#lib/domain/calendar.ts';
import { formatWibDateTime } from '#lib/domain/loan.ts';
import { db } from '#lib/server/db/index.ts';
import { auditLogs, borrowerPenalties, labHolidays } from '#lib/server/db/schema.ts';
import type { AuthenticatedPicUser } from '#lib/server/services/pic-auth.ts';

export const PENALTY_WORKING_DAYS = 14;

export const liftPenaltyInputSchema = z.object({
	penaltyId: z.string().uuid('ID penalti tidak valid.'),
	reason: z
		.string()
		.trim()
		.min(10, 'Alasan pencabutan penalti wajib diisi minimal 10 karakter.')
		.max(500, 'Alasan pencabutan penalti maksimal 500 karakter.')
});

// ============================================================================
// Pure 14-Working-Day Calculator (Asia/Jakarta WIB, Unit Tested)
// ============================================================================

/**
 * Add `workingDays` open operational days (Mon–Fri excluding `lab_holidays`)
 * starting from `startDateStr` (`YYYY-MM-DD` in Asia/Jakarta WIB).
 *
 * Example: Starting on Monday with 1 working day -> Tuesday (unless Tuesday is a holiday).
 */
export function addWorkingDays(
	startDateStr: string,
	workingDays: number,
	holidays: readonly HolidayEntry[] | ReadonlyMap<string, string> = []
): string {
	if (workingDays <= 0) return startDateStr;

	const holidayMap: ReadonlyMap<string, string> = Array.isArray(holidays)
		? buildHolidayMap(holidays)
		: (holidays as ReadonlyMap<string, string>);

	let cursor = startDateStr;
	let counted = 0;

	// Guard against pathological loops (366 days max)
	for (let guard = 0; guard < 366 && counted < workingDays; guard += 1) {
		cursor = addDaysToDateString(cursor, 1);
		if (getOperatingHoursForDate(cursor, holidayMap).isOpen) {
			counted += 1;
		}
	}

	return cursor;
}

/**
 * Compute the exact WIB end-of-day (`23:59:59 WIB`) expiration timestamp for a
 * 14-working-day borrower penalty starting from `returnedAt`.
 */
export function computePenaltyBlockedUntil(
	returnedAt: Date,
	holidays: readonly HolidayEntry[] | ReadonlyMap<string, string> = [],
	workingDays: number = PENALTY_WORKING_DAYS
): { startDateWib: string; endDateWib: string; blockedUntilUtc: Date } {
	const startDateWib = toWibDateString(returnedAt);
	const endDateWib = addWorkingDays(startDateWib, workingDays, holidays);
	// End of the 14th working day in WIB (23:59:59+07:00)
	const blockedUntilUtc = new Date(wibDateTimeToUtcDate(endDateWib, '23:59').getTime() + 59_000);
	return { startDateWib, endDateWib, blockedUntilUtc };
}

/**
 * Determine whether a physical check-in return triggers a 14-workday penalty.
 */
export function shouldApplyLatePenalty(params: { wasLate: boolean; daysLate: number }): boolean {
	return params.wasLate && params.daysLate > 0;
}

// ============================================================================
// Database Penalty Mutations & Queries
// ============================================================================

type DbOrTx = Pick<typeof db, 'select' | 'insert' | 'update'>;

export interface ApplyLatePenaltyResult {
	penaltyId: string;
	blockedUntil: Date;
	blockedUntilDisplay: string;
	endDateWib: string;
	reason: string;
}

/**
 * Upsert a 14-working-day penalty for a late return inside an existing DB transaction
 * (or standalone `db`) and write an immutable `PENALTY_APPLIED` audit log entry.
 * Idempotent on `source_loan_id`.
 */
export async function applyLateReturnPenalty(
	params: {
		loanId: string;
		requestCode: string;
		borrowerName: string;
		borrowerEmail: string;
		borrowerIdNumber: string;
		equipmentName: string;
		returnedAt: Date;
		daysLate: number;
	},
	executor: DbOrTx = db
): Promise<ApplyLatePenaltyResult> {
	const startWib = toWibDateString(params.returnedAt);
	const horizonWib = addDaysToDateString(startWib, 60);

	const holidayRows = await executor
		.select({
			holidayDate: labHolidays.holidayDate,
			name: labHolidays.name
		})
		.from(labHolidays)
		.where(and(gte(labHolidays.holidayDate, startWib), lte(labHolidays.holidayDate, horizonWib)));

	const { endDateWib, blockedUntilUtc } = computePenaltyBlockedUntil(
		params.returnedAt,
		holidayRows,
		PENALTY_WORKING_DAYS
	);

	const reason = `Pengembalian terlambat ${params.daysLate} hari untuk ${params.equipmentName} (#${params.requestCode}).`;
	const blockedUntilDisplay = formatWibDateTime(blockedUntilUtc, { includeDayName: true });

	const [savedPenalty] = await executor
		.insert(borrowerPenalties)
		.values({
			borrowerEmail: params.borrowerEmail.toLowerCase(),
			borrowerIdNumber: params.borrowerIdNumber,
			reason,
			startsAt: params.returnedAt,
			blockedUntil: blockedUntilUtc,
			sourceLoanId: params.loanId
		})
		.onConflictDoUpdate({
			target: borrowerPenalties.sourceLoanId,
			set: {
				reason,
				startsAt: params.returnedAt,
				blockedUntil: blockedUntilUtc
			}
		})
		.returning();

	await executor.insert(auditLogs).values({
		requestId: params.loanId,
		eventType: 'PENALTY_APPLIED',
		actorType: 'SYSTEM',
		actorPicId: null,
		actorName: 'System Penalty Engine',
		summary: `Penalti penangguhan 14 hari kerja diterapkan untuk ${params.borrowerName} (${params.borrowerIdNumber}) hingga ${blockedUntilDisplay} (terlambat ${params.daysLate} hari).`,
		metadata: {
			requestCode: params.requestCode,
			penaltyId: savedPenalty.id,
			daysLate: params.daysLate,
			blockedUntil: blockedUntilUtc.toISOString(),
			endDateWib
		}
	});

	return {
		penaltyId: savedPenalty.id,
		blockedUntil: blockedUntilUtc,
		blockedUntilDisplay,
		endDateWib,
		reason
	};
}

export interface PenaltyListItem {
	id: string;
	borrowerEmail: string;
	borrowerIdNumber: string;
	borrowerName: string;
	sourceRequestCode: string;
	equipmentName: string;
	reason: string;
	startsAtIso: string;
	blockedUntilIso: string;
	blockedUntilDisplay: string;
	status: 'ACTIVE' | 'LIFTED' | 'EXPIRED';
	liftedAtIso: string | null;
	liftedByName: string | null;
	liftReason: string | null;
}

/**
 * List all borrower penalties ordered with active cooldowns first.
 */
export async function listBorrowerPenalties(): Promise<{
	items: PenaltyListItem[];
	activeCount: number;
	liftedCount: number;
	expiredCount: number;
}> {
	const nowMs = Date.now();
	const rows = await db.query.borrowerPenalties.findMany({
		orderBy: [desc(borrowerPenalties.createdAt)],
		with: {
			sourceLoan: {
				columns: {
					requestCode: true,
					borrowerName: true
				},
				with: {
					equipment: {
						columns: { name: true }
					}
				}
			},
			liftedByPic: {
				columns: { name: true }
			}
		}
	});

	const mapped: PenaltyListItem[] = rows.map((row) => {
		const status: 'ACTIVE' | 'LIFTED' | 'EXPIRED' =
			row.liftedAt !== null ? 'LIFTED' : row.blockedUntil.getTime() > nowMs ? 'ACTIVE' : 'EXPIRED';

		return {
			id: row.id,
			borrowerEmail: row.borrowerEmail,
			borrowerIdNumber: row.borrowerIdNumber,
			borrowerName: row.sourceLoan.borrowerName,
			sourceRequestCode: row.sourceLoan.requestCode,
			equipmentName: row.sourceLoan.equipment.name,
			reason: row.reason,
			startsAtIso: row.startsAt.toISOString(),
			blockedUntilIso: row.blockedUntil.toISOString(),
			blockedUntilDisplay: formatWibDateTime(row.blockedUntil, { shortMonth: true }),
			status,
			liftedAtIso: row.liftedAt?.toISOString() ?? null,
			liftedByName: row.liftedByPic?.name ?? null,
			liftReason: row.liftReason
		};
	});

	// Sort ACTIVE penalties first, then LIFTED/EXPIRED by recency
	mapped.sort((a, b) => {
		if (a.status === 'ACTIVE' && b.status !== 'ACTIVE') return -1;
		if (a.status !== 'ACTIVE' && b.status === 'ACTIVE') return 1;
		return b.startsAtIso.localeCompare(a.startsAtIso);
	});

	return {
		items: mapped,
		activeCount: mapped.filter((i) => i.status === 'ACTIVE').length,
		liftedCount: mapped.filter((i) => i.status === 'LIFTED').length,
		expiredCount: mapped.filter((i) => i.status === 'EXPIRED').length
	};
}

/**
 * Count currently active borrower penalties (for sidebar badge & dashboard visibility).
 */
export async function countActivePenalties(): Promise<number> {
	const now = new Date();
	const rows = await db
		.select({ id: borrowerPenalties.id })
		.from(borrowerPenalties)
		.where(and(isNull(borrowerPenalties.liftedAt), gte(borrowerPenalties.blockedUntil, now)));
	return rows.length;
}

export type LiftPenaltyResult =
	| { ok: true; penaltyId: string; borrowerIdNumber: string }
	| {
			ok: false;
			status: 400 | 404 | 409;
			code: 'VALIDATION_ERROR' | 'NOT_FOUND' | 'PENALTY_ALREADY_LIFTED';
			message: string;
	  };

/**
 * Manually lift/waive an active borrower penalty with a mandatory Indonesian reason (PRD-05 FR-4).
 */
export async function liftBorrowerPenalty(params: {
	penaltyId: string;
	reason: string;
	picUser: AuthenticatedPicUser;
}): Promise<LiftPenaltyResult> {
	const parsed = liftPenaltyInputSchema.safeParse({
		penaltyId: params.penaltyId,
		reason: params.reason
	});
	if (!parsed.success) {
		return {
			ok: false,
			status: 400,
			code: 'VALIDATION_ERROR',
			message: parsed.error.issues[0]?.message ?? 'Alasan pencabutan penalti tidak valid.'
		};
	}

	const now = new Date();

	return db.transaction(async (tx) => {
		const [row] = await tx
			.select()
			.from(borrowerPenalties)
			.where(eq(borrowerPenalties.id, parsed.data.penaltyId))
			.for('update');

		if (!row) {
			return {
				ok: false as const,
				status: 404 as const,
				code: 'NOT_FOUND' as const,
				message: 'Data penalti peminjam tidak ditemukan.'
			};
		}

		if (row.liftedAt !== null) {
			return {
				ok: false as const,
				status: 409 as const,
				code: 'PENALTY_ALREADY_LIFTED' as const,
				message: 'Penalti ini sudah pernah dicabut sebelumnya.'
			};
		}

		await tx
			.update(borrowerPenalties)
			.set({
				liftedAt: now,
				liftedBy: params.picUser.id,
				liftReason: parsed.data.reason
			})
			.where(eq(borrowerPenalties.id, row.id));

		await tx.insert(auditLogs).values({
			requestId: row.sourceLoanId,
			eventType: 'PENALTY_LIFTED',
			actorType: 'PIC',
			actorPicId: params.picUser.id,
			actorName: params.picUser.name,
			summary: `Penalti penangguhan untuk NIM/NIP ${row.borrowerIdNumber} dicabut lebih awal oleh PIC. Alasan: ${parsed.data.reason}`,
			metadata: {
				penaltyId: row.id,
				borrowerIdNumber: row.borrowerIdNumber,
				liftReason: parsed.data.reason
			}
		});

		return {
			ok: true as const,
			penaltyId: row.id,
			borrowerIdNumber: row.borrowerIdNumber
		};
	});
}
