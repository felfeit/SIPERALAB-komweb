import { createHash, timingSafeEqual } from 'node:crypto';
import { and, eq, lt, or } from 'drizzle-orm';
import { toWibDateString } from '#lib/domain/calendar.ts';
import { formatWibDateTime } from '#lib/domain/loan.ts';
import { db } from '#lib/server/db/index.ts';
import {
	auditLogs,
	loanRequests,
	notificationLogs,
	type LoanStatus,
	type NotificationType
} from '#lib/server/db/schema.ts';
import { sendAutomatedReminderEmail } from '#lib/server/services/mailer.ts';

// ============================================================================
// Pure Cron Security, Classification & Deduplication Helpers (Unit Tested)
// ============================================================================

/**
 * Constant-time verification of `Authorization: Bearer <CRON_SECRET>` header (TRD-05 N1).
 * Rejects missing header, wrong scheme, or empty configured secret.
 */
export function verifyCronBearerToken(
	authHeader: string | null | undefined,
	expectedSecret: string
): boolean {
	const cleanSecret = expectedSecret.trim();
	if (!cleanSecret || !authHeader) return false;

	const match = /^Bearer\s+(.+)$/i.exec(authHeader.trim());
	if (!match) return false;

	const provided = match[1].trim();
	if (!provided) return false;

	// Compare SHA-256 digests so timingSafeEqual always operates on equal 32-byte buffers
	const expectedDigest = createHash('sha256').update(cleanSecret).digest();
	const providedDigest = createHash('sha256').update(provided).digest();
	return timingSafeEqual(expectedDigest, providedDigest);
}

/**
 * Determine whether a `BORROWED` loan should transition to `OVERDUE`.
 */
export function isLoanPastDue(
	loan: { status: LoanStatus; effectiveDueAt: Date },
	now: Date = new Date()
): boolean {
	return loan.status === 'BORROWED' && loan.effectiveDueAt.getTime() < now.getTime();
}

/**
 * Determine which reminder type (`DUE_TODAY` or `OVERDUE`) applies to a loan at `now` (WIB).
 */
export function classifyReminderType(
	loan: { status: LoanStatus; effectiveDueAt: Date },
	now: Date = new Date()
): NotificationType | null {
	if (loan.status === 'OVERDUE') {
		return 'OVERDUE';
	}
	if (loan.status === 'BORROWED') {
		if (loan.effectiveDueAt.getTime() < now.getTime()) {
			return 'OVERDUE';
		}
		if (toWibDateString(loan.effectiveDueAt) === toWibDateString(now)) {
			return 'DUE_TODAY';
		}
	}
	return null;
}

/**
 * Canonical deduplication key matching the DB unique index
 * `UNIQUE (request_id, notification_type, sent_date_wib)`.
 */
export function buildNotificationDedupKey(
	requestId: string,
	notificationType: NotificationType,
	sentDateWib: string
): string {
	return `${requestId}:${notificationType}:${sentDateWib}`;
}

/**
 * Pure simulation helper for testing same-day reminder deduplication sets.
 */
export function filterDeduplicatedReminders<
	T extends { requestId: string; notificationType: NotificationType }
>(
	candidates: readonly T[],
	sentDateWib: string,
	alreadySentKeys: ReadonlySet<string>
): { toSend: T[]; skippedDuplicateCount: number } {
	const seen = new Set<string>(alreadySentKeys);
	const toSend: T[] = [];
	let skippedDuplicateCount = 0;

	for (const candidate of candidates) {
		const key = buildNotificationDedupKey(
			candidate.requestId,
			candidate.notificationType,
			sentDateWib
		);
		if (seen.has(key)) {
			skippedDuplicateCount += 1;
		} else {
			seen.add(key);
			toSend.push(candidate);
		}
	}

	return { toSend, skippedDuplicateCount };
}

// ============================================================================
// Idempotent Overdue Sweep & Reminder Worker (TRD-05)
// ============================================================================

export interface OverdueSweepSummary {
	transitionedToOverdue: number;
	remindersSent: number;
	dueTodayRemindersSent: number;
	overdueRemindersSent: number;
	remindersSkippedDuplicate: number;
	remindersFailed: number;
	todayWib: string;
	executedAtWib: string;
}

/**
 * Execute the idempotent overdue sweep:
 * 1. Commit `BORROWED` -> `OVERDUE` transitions for past-due loans + immutable `MARKED_OVERDUE` audit logs.
 * 2. Dispatch deduplicated `DUE_TODAY` (H-0) and `OVERDUE` reminder emails guarded by `notification_logs`.
 */
export async function runOverdueSweep(options?: {
	now?: Date;
	triggeredBy?: string;
}): Promise<OverdueSweepSummary> {
	const now = options?.now ?? new Date();
	const todayWib = toWibDateString(now);
	const executedAtWib = formatWibDateTime(now, { shortMonth: true });
	const actorName = options?.triggeredBy ?? 'System Cron';

	// -------------------------------------------------------------------------
	// Step 1: Commit status updates FIRST (TRD-05 Section 6)
	// -------------------------------------------------------------------------
	const transitionedToOverdue = await db.transaction(async (tx) => {
		const pastDueLoans = await tx.query.loanRequests.findMany({
			where: and(eq(loanRequests.status, 'BORROWED'), lt(loanRequests.effectiveDueAt, now)),
			with: {
				equipment: { columns: { name: true } }
			}
		});

		if (pastDueLoans.length === 0) return 0;

		for (const loan of pastDueLoans) {
			await tx
				.update(loanRequests)
				.set({
					status: 'OVERDUE',
					updatedAt: now
				})
				.where(and(eq(loanRequests.id, loan.id), eq(loanRequests.status, 'BORROWED')));

			await tx.insert(auditLogs).values({
				requestId: loan.id,
				eventType: 'MARKED_OVERDUE',
				actorType: 'SYSTEM',
				actorPicId: null,
				actorName,
				summary: `Peminjaman ${loan.equipment.name} (#${loan.requestCode}) melewati batas waktu jatuh tempo efektif dan otomatis ditandai terlambat.`,
				metadata: {
					requestCode: loan.requestCode,
					previousStatus: 'BORROWED',
					newStatus: 'OVERDUE',
					effectiveDueAt: loan.effectiveDueAt.toISOString(),
					sweptAtWib: executedAtWib
				}
			});
		}

		return pastDueLoans.length;
	});

	// -------------------------------------------------------------------------
	// Step 2: Send deduplicated H-0 (DUE_TODAY) & OVERDUE reminders individually
	// -------------------------------------------------------------------------
	const activeLoans = await db.query.loanRequests.findMany({
		where: or(eq(loanRequests.status, 'BORROWED'), eq(loanRequests.status, 'OVERDUE')),
		with: {
			equipment: { columns: { name: true } }
		}
	});

	let dueTodayRemindersSent = 0;
	let overdueRemindersSent = 0;
	let remindersSkippedDuplicate = 0;
	let remindersFailed = 0;

	for (const loan of activeLoans) {
		const notifType = classifyReminderType(loan, now);
		if (!notifType) continue;

		// Atomic deduplication via UNIQUE (request_id, notification_type, sent_date_wib)
		const inserted = await db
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
			})
			.returning({ id: notificationLogs.id });

		if (inserted.length === 0) {
			remindersSkippedDuplicate += 1;
			continue;
		}

		const daysLate =
			notifType === 'OVERDUE'
				? Math.max(
						1,
						Math.ceil((now.getTime() - loan.effectiveDueAt.getTime()) / (24 * 60 * 60 * 1000))
					)
				: undefined;

		try {
			await sendAutomatedReminderEmail({
				to: loan.borrowerEmail,
				borrowerName: loan.borrowerName,
				requestCode: loan.requestCode,
				equipmentName: loan.equipment.name,
				quantity: loan.quantity,
				effectiveDueDisplay: formatWibDateTime(loan.effectiveDueAt, { includeDayName: true }),
				notificationType: notifType,
				daysLate
			});

			if (notifType === 'DUE_TODAY') {
				dueTodayRemindersSent += 1;
			} else {
				overdueRemindersSent += 1;
			}
		} catch (err) {
			remindersFailed += 1;
			// Roll back notification_logs row for this failed email so a later retry can deliver it
			await db.delete(notificationLogs).where(eq(notificationLogs.id, inserted[0].id));
			console.error(
				'[cron] Failed to send reminder email for request:',
				loan.requestCode,
				err instanceof Error ? err.message : 'Unknown error'
			);
		}
	}

	return {
		transitionedToOverdue,
		remindersSent: dueTodayRemindersSent + overdueRemindersSent,
		dueTodayRemindersSent,
		overdueRemindersSent,
		remindersSkippedDuplicate,
		remindersFailed,
		todayWib,
		executedAtWib
	};
}
