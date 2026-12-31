import { describe, expect, it } from 'vitest';
import type { HolidayEntry } from '#lib/domain/calendar.ts';
import {
	buildNotificationDedupKey,
	classifyReminderType,
	filterDeduplicatedReminders,
	isLoanPastDue,
	verifyCronBearerToken
} from './overdue-cron.ts';
import {
	PENALTY_WORKING_DAYS,
	addWorkingDays,
	computePenaltyBlockedUntil,
	liftPenaltyInputSchema,
	shouldApplyLatePenalty
} from './penalties.ts';

describe('14-Working-Day Penalty Engine (Asia/Jakarta WIB, PRD-05 FR-3)', () => {
	const holidays: HolidayEntry[] = [
		{ holidayDate: '2027-01-05', name: 'Isra Mikraj Nabi Muhammad SAW' }, // Tuesday
		{ holidayDate: '2027-03-10', name: 'Idul Fitri Hari 1' }, // Wednesday
		{ holidayDate: '2027-03-11', name: 'Idul Fitri Hari 2' }, // Thursday
		{ holidayDate: '2027-03-12', name: 'Cuti Bersama Idul Fitri' } // Friday
	];

	it('adds 14 working days skipping Saturdays and Sundays cleanly', () => {
		// Starting Monday 2027-02-01 (no holidays in Feb 2027 in this fixture):
		// Week 1: Tue 2 (1), Wed 3 (2), Thu 4 (3), Fri 5 (4)
		// Week 2: Mon 8 (5), Tue 9 (6), Wed 10 (7), Thu 11 (8), Fri 12 (9)
		// Week 3: Mon 15 (10), Tue 16 (11), Wed 17 (12), Thu 18 (13), Fri 19 (14)
		const endDate = addWorkingDays('2027-02-01', PENALTY_WORKING_DAYS, []);
		expect(endDate).toBe('2027-02-19');
	});

	it('skips consecutive national lab_holidays and weekends accurately', () => {
		// Starting Tuesday 2027-03-09 with Wed 10, Thu 11, Fri 12 as consecutive holidays + Sat 13, Sun 14 weekend:
		// Day 1 = Mon Mar 15 .. Day 5 = Fri Mar 19
		// Day 6 = Mon Mar 22 .. Day 10 = Fri Mar 26
		// Day 11 = Mon Mar 29, Day 12 = Tue Mar 30, Day 13 = Wed Mar 31, Day 14 = Thu Apr 1
		const endDate = addWorkingDays('2027-03-09', 14, holidays);
		expect(endDate).toBe('2027-04-01');
	});

	it('normalizes late-night UTC return timestamps to Asia/Jakarta WIB before counting 14 working days', () => {
		// 2027-01-03T18:30:00Z = 2027-01-04 01:30 WIB (Monday)
		// With Tue 2027-01-05 as holiday:
		// Week 1: Wed 6(1), Thu 7(2), Fri 8(3)
		// Week 2: Mon 11(4)..Fri 15(8)
		// Week 3: Mon 18(9)..Fri 22(13)
		// Week 4: Mon 25(14)
		const utcLateNight = new Date('2027-01-03T18:30:00.000Z');
		const result = computePenaltyBlockedUntil(utcLateNight, holidays, 14);
		expect(result.startDateWib).toBe('2027-01-04');
		expect(result.endDateWib).toBe('2027-01-25');
		// 2027-01-25 23:59:59 WIB = 2027-01-25T16:59:59.000Z
		expect(result.blockedUntilUtc.toISOString()).toBe('2027-01-25T16:59:59.000Z');
	});

	it('triggers penalty creation on late return and skips penalty on on-time return', () => {
		expect(shouldApplyLatePenalty({ wasLate: true, daysLate: 1 })).toBe(true);
		expect(shouldApplyLatePenalty({ wasLate: true, daysLate: 3 })).toBe(true);
		expect(shouldApplyLatePenalty({ wasLate: false, daysLate: 0 })).toBe(false);
	});

	it('requires a mandatory Indonesian lift reason (min 10 chars)', () => {
		const validId = '11111111-2222-4333-8444-555555555555';
		expect(
			liftPenaltyInputSchema.safeParse({
				penaltyId: validId,
				reason: 'Peminjam melampirkan surat keterangan sakit dari klinik kampus.'
			}).success
		).toBe(true);

		expect(
			liftPenaltyInputSchema.safeParse({
				penaltyId: validId,
				reason: 'Singkat'
			}).success
		).toBe(false);
	});
});

describe('Cron Auth Guard, Overdue Transition & Reminder Deduplication (TRD-05)', () => {
	const cronSecret = 'super-secret-cron-token-987654321';

	it('rejects missing, malformed, empty, or mismatched CRON_SECRET headers (401)', () => {
		expect(verifyCronBearerToken(null, cronSecret)).toBe(false);
		expect(verifyCronBearerToken('', cronSecret)).toBe(false);
		expect(verifyCronBearerToken(`Basic ${cronSecret}`, cronSecret)).toBe(false);
		expect(verifyCronBearerToken('Bearer wrong-secret', cronSecret)).toBe(false);
		expect(verifyCronBearerToken(`Bearer ${cronSecret}`, '')).toBe(false);

		expect(verifyCronBearerToken(`Bearer ${cronSecret}`, cronSecret)).toBe(true);
	});

	it('identifies past-due BORROWED loans for OVERDUE transition and classifies H-0 vs OVERDUE reminders', () => {
		// Now = 2027-02-10 10:00 WIB (03:00Z)
		const now = new Date('2027-02-10T03:00:00.000Z');

		// Due yesterday (2027-02-09 16:00 WIB) -> past due & OVERDUE reminder
		const pastDueLoan = {
			status: 'BORROWED' as const,
			effectiveDueAt: new Date('2027-02-09T09:00:00.000Z')
		};
		expect(isLoanPastDue(pastDueLoan, now)).toBe(true);
		expect(classifyReminderType(pastDueLoan, now)).toBe('OVERDUE');

		// Due later today (2027-02-10 16:30 WIB = 09:30Z) -> not past due yet, DUE_TODAY (H-0)
		const dueTodayLoan = {
			status: 'BORROWED' as const,
			effectiveDueAt: new Date('2027-02-10T09:30:00.000Z')
		};
		expect(isLoanPastDue(dueTodayLoan, now)).toBe(false);
		expect(classifyReminderType(dueTodayLoan, now)).toBe('DUE_TODAY');

		// Due tomorrow -> neither past due nor reminded today
		const dueTomorrowLoan = {
			status: 'BORROWED' as const,
			effectiveDueAt: new Date('2027-02-11T09:30:00.000Z')
		};
		expect(isLoanPastDue(dueTomorrowLoan, now)).toBe(false);
		expect(classifyReminderType(dueTomorrowLoan, now)).toBeNull();

		// Already marked OVERDUE -> receives OVERDUE reminder
		const overdueLoan = {
			status: 'OVERDUE' as const,
			effectiveDueAt: new Date('2027-02-08T09:00:00.000Z')
		};
		expect(classifyReminderType(overdueLoan, now)).toBe('OVERDUE');
	});

	it('deduplicates same-day notification_logs keys on repeated cron runs', () => {
		const todayWib = '2027-02-10';
		const candidates = [
			{ requestId: 'req-1', notificationType: 'DUE_TODAY' as const },
			{ requestId: 'req-2', notificationType: 'OVERDUE' as const }
		];

		// First run: neither sent yet -> 2 sent, 0 skipped
		const run1 = filterDeduplicatedReminders(candidates, todayWib, new Set());
		expect(run1.toSend).toHaveLength(2);
		expect(run1.skippedDuplicateCount).toBe(0);

		// Second run same day: both keys already in notification_logs -> 0 sent, 2 skipped
		const sentKeys = new Set(
			run1.toSend.map((c) => buildNotificationDedupKey(c.requestId, c.notificationType, todayWib))
		);
		const run2 = filterDeduplicatedReminders(candidates, todayWib, sentKeys);
		expect(run2.toSend).toHaveLength(0);
		expect(run2.skippedDuplicateCount).toBe(2);

		// Next day (2027-02-11): overdue reminder allowed again
		const runNextDay = filterDeduplicatedReminders(
			[{ requestId: 'req-2', notificationType: 'OVERDUE' as const }],
			'2027-02-11',
			sentKeys
		);
		expect(runNextDay.toSend).toHaveLength(1);
		expect(runNextDay.skippedDuplicateCount).toBe(0);
	});
});
