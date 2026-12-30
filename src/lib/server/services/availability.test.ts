import { describe, expect, it } from 'vitest';
import {
	computeDailyAvailability,
	computeRangeAvailability,
	countWorkingDays,
	getOperatingHoursForDate,
	shiftToWorkingDay,
	toWibDateString,
	validateDateRange,
	type HolidayEntry,
	type ReservationSlice
} from './availability';

/**
 * Helper to create a UTC Date from a WIB date + time string (Asia/Jakarta = UTC+7).
 */
function wib(dateStr: string, hour: number, minute = 0): Date {
	const [y, m, d] = dateStr.split('-').map(Number);
	return new Date(Date.UTC(y, m - 1, d, hour - 7, minute, 0, 0));
}

describe('Operating Hours & Holiday Auto-Shift (Asia/Jakarta WIB)', () => {
	const holidays: HolidayEntry[] = [
		{ holidayDate: '2027-01-01', name: 'Tahun Baru 2027 Masehi' }, // Friday
		{ holidayDate: '2027-03-10', name: 'Idul Fitri Hari 1' }, // Wednesday
		{ holidayDate: '2027-03-11', name: 'Idul Fitri Hari 2' }, // Thursday
		{ holidayDate: '2027-03-12', name: 'Cuti Bersama Idul Fitri' }, // Friday
		{ holidayDate: '2027-05-01', name: 'Hari Buruh Internasional' } // Saturday
	];

	it('returns Mon-Thu 07:30-21:00 WIB and Fri 07:30-16:30 WIB operating hours', () => {
		const monday = getOperatingHoursForDate('2027-01-04'); // Monday
		expect(monday.isOpen).toBe(true);
		expect(monday.openTime).toBe('07:30');
		expect(monday.closeTime).toBe('21:00');

		const thursday = getOperatingHoursForDate('2027-01-07'); // Thursday
		expect(thursday.isOpen).toBe(true);
		expect(thursday.closeTime).toBe('21:00');

		const friday = getOperatingHoursForDate('2027-01-08'); // Friday
		expect(friday.isOpen).toBe(true);
		expect(friday.openTime).toBe('07:30');
		expect(friday.closeTime).toBe('16:30');
	});

	it('marks Saturday, Sunday, and lab holidays as closed', () => {
		const sat = getOperatingHoursForDate('2027-01-02');
		const sun = getOperatingHoursForDate('2027-01-03');
		expect(sat.isOpen).toBe(false);
		expect(sun.isOpen).toBe(false);

		const holidayMap = new Map(holidays.map((h) => [h.holidayDate, h.name]));
		const newYear = getOperatingHoursForDate('2027-01-01', holidayMap);
		expect(newYear.isOpen).toBe(false);
		expect(newYear.label).toContain('Tahun Baru 2027 Masehi');
	});

	it('does not shift a normal open weekday', () => {
		const result = shiftToWorkingDay('2027-01-06', holidays); // Wednesday
		expect(result.wasShifted).toBe(false);
		expect(result.effectiveDate).toBe('2027-01-06');
		expect(result.shiftReason).toBeNull();
		expect(result.operatingHours.label).toBe('07:30–21:00 WIB');
	});

	it('auto-shifts Saturday and Sunday return dates to Monday', () => {
		const satResult = shiftToWorkingDay('2027-01-09', holidays); // Saturday
		expect(satResult.wasShifted).toBe(true);
		expect(satResult.effectiveDate).toBe('2027-01-11'); // Monday
		expect(satResult.shiftReason).toContain('Sabtu');

		const sunResult = shiftToWorkingDay('2027-01-10', holidays); // Sunday
		expect(sunResult.wasShifted).toBe(true);
		expect(sunResult.effectiveDate).toBe('2027-01-11'); // Monday
		expect(sunResult.shiftReason).toContain('Minggu');
	});

	it('auto-shifts a Friday national holiday across the weekend to Monday', () => {
		const result = shiftToWorkingDay('2027-01-01', holidays); // Friday holiday
		expect(result.wasShifted).toBe(true);
		expect(result.effectiveDate).toBe('2027-01-04'); // Monday
		expect(result.shiftReason).toContain('Tahun Baru 2027 Masehi');
	});

	it('auto-shifts across consecutive national holidays followed by a weekend', () => {
		// 2027-03-10 (Wed), 11 (Thu), 12 (Fri) are holidays; 13 (Sat), 14 (Sun) are weekend -> Mon 2027-03-15
		const result = shiftToWorkingDay('2027-03-10', holidays);
		expect(result.wasShifted).toBe(true);
		expect(result.effectiveDate).toBe('2027-03-15');
		expect(result.operatingHours.openTime).toBe('07:30');
		expect(result.operatingHours.closeTime).toBe('21:00');
	});

	it('counts only open operational working days between two dates', () => {
		// Mon 2027-01-04 to Fri 2027-01-08 = 5 working days
		expect(countWorkingDays('2027-01-04', '2027-01-08', holidays)).toBe(5);
		// Fri 2027-01-01 (holiday) to Tue 2027-01-05 -> Mon 04 & Tue 05 = 2 working days
		expect(countWorkingDays('2027-01-01', '2027-01-05', holidays)).toBe(2);
	});
});

describe('Daily & Range Availability Calculation (PRD-01 FR-3)', () => {
	it('returns full stock on weekdays with no overlapping bookings', () => {
		const summary = computeRangeAvailability({
			totalStock: 10,
			startDate: '2027-02-01',
			endDate: '2027-02-03',
			loans: []
		});

		expect(summary.minAvailableUnits).toBe(10);
		expect(summary.maxReservedUnits).toBe(0);
		expect(summary.isAvailable).toBe(true);
		expect(summary.days).toHaveLength(3);
		expect(summary.days.every((d) => d.availableUnits === 10)).toBe(true);
	});

	it('calculates minimum free units across overlapping bookings (PRD-01 FR-3)', () => {
		// 10 physical units; 4 units reserved on April 17 -> checking April 16..18 shows 6 available
		const loans: ReservationSlice[] = [
			{
				quantity: 4,
				status: 'APPROVED',
				pickupAt: wib('2027-04-17', 9, 0),
				effectiveDueAt: wib('2027-04-17', 16, 0)
			}
		];

		const summary = computeRangeAvailability({
			totalStock: 10,
			startDate: '2027-04-16',
			endDate: '2027-04-18',
			loans
		});

		expect(summary.minAvailableUnits).toBe(6);
		expect(summary.maxReservedUnits).toBe(4);
		expect(summary.days[0].availableUnits).toBe(10); // Apr 16
		expect(summary.days[1].availableUnits).toBe(6); // Apr 17
		expect(summary.days[2].availableUnits).toBe(10); // Apr 18
	});

	it('sums multiple overlapping APPROVED, BORROWED, and OVERDUE loans while ignoring non-active statuses', () => {
		const loans: ReservationSlice[] = [
			{
				quantity: 2,
				status: 'APPROVED',
				pickupAt: wib('2027-02-10', 8, 0),
				effectiveDueAt: wib('2027-02-12', 17, 0)
			},
			{
				quantity: 3,
				status: 'BORROWED',
				pickupAt: wib('2027-02-11', 9, 0),
				effectiveDueAt: wib('2027-02-13', 16, 0)
			},
			{
				quantity: 1,
				status: 'OVERDUE',
				pickupAt: wib('2027-02-08', 9, 0),
				effectiveDueAt: wib('2027-02-11', 16, 0)
			},
			// Non-blocking statuses should NOT deduct stock
			{
				quantity: 5,
				status: 'PENDING_APPROVAL',
				pickupAt: wib('2027-02-10', 9, 0),
				effectiveDueAt: wib('2027-02-12', 16, 0)
			},
			{
				quantity: 4,
				status: 'RETURNED',
				pickupAt: wib('2027-02-10', 9, 0),
				effectiveDueAt: wib('2027-02-12', 16, 0)
			},
			{
				quantity: 4,
				status: 'CANCELLED',
				pickupAt: wib('2027-02-10', 9, 0),
				effectiveDueAt: wib('2027-02-12', 16, 0)
			},
			{
				quantity: 4,
				status: 'REJECTED',
				pickupAt: wib('2027-02-10', 9, 0),
				effectiveDueAt: wib('2027-02-12', 16, 0)
			}
		];

		const summary = computeRangeAvailability({
			totalStock: 8,
			startDate: '2027-02-10',
			endDate: '2027-02-13',
			loans
		});

		// Feb 10: 2 + 1 = 3 reserved -> 5 free
		// Feb 11: 2 + 3 + 1 = 6 reserved -> 2 free (peak)
		// Feb 12: 2 + 3 = 5 reserved -> 3 free
		// Feb 13: 3 reserved -> 5 free
		expect(summary.maxReservedUnits).toBe(6);
		expect(summary.minAvailableUnits).toBe(2);
		expect(summary.days.map((d) => d.availableUnits)).toEqual([5, 2, 3, 5]);
	});

	it('clamps available units at 0 when capacity is full or maintenance units reduce effective stock', () => {
		const loans: ReservationSlice[] = [
			{
				quantity: 4,
				status: 'BORROWED',
				pickupAt: wib('2027-02-15', 9, 0),
				effectiveDueAt: wib('2027-02-16', 16, 0)
			}
		];

		const summary = computeRangeAvailability({
			totalStock: 4,
			maintenanceStock: 1, // effectiveStock = 3
			startDate: '2027-02-15',
			endDate: '2027-02-16',
			loans
		});

		expect(summary.effectiveStock).toBe(3);
		expect(summary.minAvailableUnits).toBe(0);
		expect(summary.isAvailable).toBe(false);
	});

	it('normalizes UTC timestamps near midnight strictly to Asia/Jakarta (WIB) calendar days', () => {
		// 2027-02-15T18:30:00Z is 2027-02-16 01:30 WIB!
		const utcLateNight = new Date('2027-02-15T18:30:00.000Z');
		expect(toWibDateString(utcLateNight)).toBe('2027-02-16');

		const days = computeDailyAvailability({
			totalStock: 5,
			startDate: '2027-02-15',
			endDate: '2027-02-16',
			loans: [
				{
					quantity: 2,
					status: 'BORROWED',
					pickupAt: utcLateNight,
					effectiveDueAt: new Date('2027-02-16T09:00:00.000Z') // 16:00 WIB on Feb 16
				}
			]
		});

		expect(days[0].date).toBe('2027-02-15');
		expect(days[0].availableUnits).toBe(5);
		expect(days[1].date).toBe('2027-02-16');
		expect(days[1].availableUnits).toBe(3);
	});
});

describe('Date Range Validation', () => {
	it('accepts valid future and today date ranges within 12 months', () => {
		const res = validateDateRange('2027-01-10', '2027-01-15', { todayWib: '2027-01-10' });
		expect(res.ok).toBe(true);
		expect(res.startDate).toBe('2027-01-10');
		expect(res.endDate).toBe('2027-01-15');
	});

	it('rejects end date earlier than start date, past dates, impossible dates, and >12 months ahead', () => {
		expect(
			validateDateRange('2027-01-15', '2027-01-10', { todayWib: '2027-01-10' }).errorCode
		).toBe('INVALID_DATE_RANGE');

		expect(
			validateDateRange('2027-01-09', '2027-01-12', { todayWib: '2027-01-10' }).errorCode
		).toBe('INVALID_DATE_RANGE');

		expect(
			validateDateRange('2027-02-30', '2027-03-01', { todayWib: '2027-01-10' }).errorCode
		).toBe('INVALID_DATE_RANGE');

		expect(
			validateDateRange('2028-02-01', '2028-02-05', { todayWib: '2027-01-10' }).errorCode
		).toBe('INVALID_DATE_RANGE');
	});
});
