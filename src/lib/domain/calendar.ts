export const WIB_TIMEZONE = 'Asia/Jakarta';
export const MAX_CALENDAR_LOOKAHEAD_MONTHS = 12;

export const DATE_STRING_REGEX = /^\d{4}-\d{2}-\d{2}$/;

export interface HolidayEntry {
	holidayDate: string; // YYYY-MM-DD
	name: string;
}

export interface OperatingHoursInfo {
	isOpen: boolean;
	dayOfWeek: number; // 0 = Sun, 1 = Mon, ..., 6 = Sat
	openTime: string | null; // HH:mm
	closeTime: string | null; // HH:mm
	label: string;
}

export interface ShiftedReturnResult {
	requestedDate: string;
	effectiveDate: string;
	wasShifted: boolean;
	shiftReason: string | null;
	operatingHours: OperatingHoursInfo;
}

const INDONESIAN_MONTHS = [
	'Januari',
	'Februari',
	'Maret',
	'April',
	'Mei',
	'Juni',
	'Juli',
	'Agustus',
	'September',
	'Oktober',
	'November',
	'Desember'
] as const;

const INDONESIAN_MONTHS_SHORT = [
	'Jan',
	'Feb',
	'Mar',
	'Apr',
	'Mei',
	'Jun',
	'Jul',
	'Agu',
	'Sep',
	'Okt',
	'Nov',
	'Des'
] as const;

const INDONESIAN_DAYS = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'] as const;

/**
 * Parse a strict YYYY-MM-DD string into numeric components, returning null if invalid
 * (including impossible calendar dates such as 2026-02-30).
 */
export function parseDateString(
	dateStr: string
): { year: number; month: number; day: number } | null {
	if (!DATE_STRING_REGEX.test(dateStr)) return null;
	const [yearStr, monthStr, dayStr] = dateStr.split('-');
	const year = Number(yearStr);
	const month = Number(monthStr);
	const day = Number(dayStr);

	if (month < 1 || month > 12 || day < 1 || day > 31) return null;

	const utc = new Date(Date.UTC(year, month - 1, day));
	if (
		utc.getUTCFullYear() !== year ||
		utc.getUTCMonth() !== month - 1 ||
		utc.getUTCDate() !== day
	) {
		return null;
	}

	return { year, month, day };
}

/**
 * Format numeric year, month (1-12), day (1-31) to YYYY-MM-DD.
 */
export function toDateString(year: number, month: number, day: number): string {
	const y = String(year).padStart(4, '0');
	const m = String(month).padStart(2, '0');
	const d = String(day).padStart(2, '0');
	return `${y}-${m}-${d}`;
}

/**
 * Convert any JS Date (UTC instant) into its YYYY-MM-DD calendar date in Asia/Jakarta (WIB).
 */
export function toWibDateString(date: Date): string {
	const parts = new Intl.DateTimeFormat('en-US', {
		timeZone: WIB_TIMEZONE,
		year: 'numeric',
		month: '2-digit',
		day: '2-digit'
	}).formatToParts(date);

	const year = parts.find((p) => p.type === 'year')?.value ?? '1970';
	const month = parts.find((p) => p.type === 'month')?.value ?? '01';
	const day = parts.find((p) => p.type === 'day')?.value ?? '01';
	return `${year}-${month}-${day}`;
}

/**
 * Get today's date string (YYYY-MM-DD) in Asia/Jakarta (WIB).
 */
export function getTodayWibDateString(now: Date = new Date()): string {
	return toWibDateString(now);
}

/**
 * Add `days` calendar days to a YYYY-MM-DD date string using timezone-neutral UTC arithmetic.
 */
export function addDaysToDateString(dateStr: string, days: number): string {
	const parsed = parseDateString(dateStr);
	if (!parsed) {
		throw new Error(`Invalid date string: ${dateStr}`);
	}
	const utc = new Date(Date.UTC(parsed.year, parsed.month - 1, parsed.day + days));
	return toDateString(utc.getUTCFullYear(), utc.getUTCMonth() + 1, utc.getUTCDate());
}

/**
 * Get day of week for a YYYY-MM-DD string (0 = Sunday, 1 = Monday, ..., 6 = Saturday).
 */
export function getDayOfWeek(dateStr: string): number {
	const parsed = parseDateString(dateStr);
	if (!parsed) {
		throw new Error(`Invalid date string: ${dateStr}`);
	}
	return new Date(Date.UTC(parsed.year, parsed.month - 1, parsed.day)).getUTCDay();
}

/**
 * Return the lab's operating hours for a given YYYY-MM-DD date string in WIB.
 * - Mon–Thu: 07:30–21:00 WIB
 * - Fri: 07:30–16:30 WIB
 * - Sat/Sun or lab holiday: Closed
 */
export function getOperatingHoursForDate(
	dateStr: string,
	holidayMap: ReadonlyMap<string, string> = new Map()
): OperatingHoursInfo {
	const dayOfWeek = getDayOfWeek(dateStr);
	const holidayName = holidayMap.get(dateStr);

	if (holidayName) {
		return {
			isOpen: false,
			dayOfWeek,
			openTime: null,
			closeTime: null,
			label: `Tutup (${holidayName})`
		};
	}

	if (dayOfWeek === 0 || dayOfWeek === 6) {
		return {
			isOpen: false,
			dayOfWeek,
			openTime: null,
			closeTime: null,
			label: 'Tutup (Akhir Pekan)'
		};
	}

	if (dayOfWeek === 5) {
		return {
			isOpen: true,
			dayOfWeek,
			openTime: '07:30',
			closeTime: '16:30',
			label: '07:30–16:30 WIB'
		};
	}

	return {
		isOpen: true,
		dayOfWeek,
		openTime: '07:30',
		closeTime: '21:00',
		label: '07:30–21:00 WIB'
	};
}

/**
 * Build a Map<YYYY-MM-DD, holidayName> from an array of HolidayEntry records.
 */
export function buildHolidayMap(holidays: readonly HolidayEntry[]): Map<string, string> {
	const map = new Map<string, string>();
	for (const holiday of holidays) {
		map.set(holiday.holidayDate, holiday.name);
	}
	return map;
}

/**
 * Shift a return date that falls on a weekend (Sat/Sun) or a lab holiday
 * forward to the next open working day in Asia/Jakarta (WIB).
 */
export function shiftToWorkingDay(
	dateStr: string,
	holidays: readonly HolidayEntry[] | ReadonlyMap<string, string> = []
): ShiftedReturnResult {
	const holidayMap: ReadonlyMap<string, string> = Array.isArray(holidays)
		? buildHolidayMap(holidays)
		: (holidays as ReadonlyMap<string, string>);

	const initialHours = getOperatingHoursForDate(dateStr, holidayMap);
	if (initialHours.isOpen) {
		return {
			requestedDate: dateStr,
			effectiveDate: dateStr,
			wasShifted: false,
			shiftReason: null,
			operatingHours: initialHours
		};
	}

	const initialHoliday = holidayMap.get(dateStr);
	const initialDayName = INDONESIAN_DAYS[initialHours.dayOfWeek];
	const shiftReason = initialHoliday
		? `Hari Libur (${initialHoliday})`
		: `Akhir Pekan (${initialDayName})`;

	let cursor = dateStr;
	// Guard against pathological infinite loops (366 days max)
	for (let step = 0; step < 366; step += 1) {
		cursor = addDaysToDateString(cursor, 1);
		const hours = getOperatingHoursForDate(cursor, holidayMap);
		if (hours.isOpen) {
			return {
				requestedDate: dateStr,
				effectiveDate: cursor,
				wasShifted: true,
				shiftReason,
				operatingHours: hours
			};
		}
	}

	throw new Error(`Unable to find an open working day after ${dateStr}`);
}

/**
 * Count open operational working days (inclusive) between startDate and endDate.
 */
export function countWorkingDays(
	startDate: string,
	endDate: string,
	holidays: readonly HolidayEntry[] | ReadonlyMap<string, string> = []
): number {
	if (endDate < startDate) return 0;
	const holidayMap: ReadonlyMap<string, string> = Array.isArray(holidays)
		? buildHolidayMap(holidays)
		: (holidays as ReadonlyMap<string, string>);

	let count = 0;
	let cursor = startDate;
	for (let guard = 0; guard < 366 && cursor <= endDate; guard += 1) {
		if (getOperatingHoursForDate(cursor, holidayMap).isOpen) {
			count += 1;
		}
		cursor = addDaysToDateString(cursor, 1);
	}
	return count;
}

/**
 * Check if a target (year, month) is within the allowed calendar lookahead window
 * relative to `todayWib` (default 12 months ahead, and not older than 1 month back).
 */
export function isWithinLookaheadWindow(
	year: number,
	month: number,
	todayWib: string = getTodayWibDateString(),
	maxMonthsAhead: number = MAX_CALENDAR_LOOKAHEAD_MONTHS
): boolean {
	const today = parseDateString(todayWib);
	if (!today) return false;
	const todayIndex = today.year * 12 + (today.month - 1);
	const targetIndex = year * 12 + (month - 1);
	return targetIndex >= todayIndex - 1 && targetIndex <= todayIndex + maxMonthsAhead;
}

/**
 * Get the first and last YYYY-MM-DD dates of a calendar month (month is 1-12).
 */
export function getMonthBounds(
	year: number,
	month: number
): {
	firstDay: string;
	lastDay: string;
	daysInMonth: number;
} {
	const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
	return {
		firstDay: toDateString(year, month, 1),
		lastDay: toDateString(year, month, daysInMonth),
		daysInMonth
	};
}

/**
 * Enumerate every YYYY-MM-DD date string from startDate through endDate (inclusive).
 */
export function enumerateDateRange(startDate: string, endDate: string): string[] {
	if (endDate < startDate) return [];
	const dates: string[] = [];
	let cursor = startDate;
	for (let guard = 0; guard < 366 && cursor <= endDate; guard += 1) {
		dates.push(cursor);
		cursor = addDaysToDateString(cursor, 1);
	}
	return dates;
}

/**
 * Format a YYYY-MM-DD string in Indonesian, e.g. "16 April 2026" or "Senin, 16 Apr 2026".
 */
export function formatIndonesianDate(
	dateStr: string,
	options: { includeDayName?: boolean; shortMonth?: boolean } = {}
): string {
	const parsed = parseDateString(dateStr);
	if (!parsed) return dateStr;

	const monthLabel = options.shortMonth
		? INDONESIAN_MONTHS_SHORT[parsed.month - 1]
		: INDONESIAN_MONTHS[parsed.month - 1];

	const base = `${parsed.day} ${monthLabel} ${parsed.year}`;
	if (options.includeDayName) {
		const dayName = INDONESIAN_DAYS[getDayOfWeek(dateStr)];
		return `${dayName}, ${base}`;
	}
	return base;
}

/**
 * Format month and year in Indonesian, e.g. "April 2026".
 */
export function formatMonthYearIndonesian(year: number, month: number): string {
	const label = INDONESIAN_MONTHS[month - 1] ?? '';
	return `${label} ${year}`;
}

/**
 * Convert a WIB date + time string (YYYY-MM-DD, HH:mm) into a UTC Date object.
 */
export function wibDateTimeToUtcDate(dateStr: string, timeStr: string): Date {
	const parsed = parseDateString(dateStr);
	if (!parsed) {
		throw new Error(`Invalid date string: ${dateStr}`);
	}
	const [hourStr = '09', minuteStr = '00'] = timeStr.split(':');
	const hour = Number(hourStr);
	const minute = Number(minuteStr);
	return new Date(Date.UTC(parsed.year, parsed.month - 1, parsed.day, hour - 7, minute, 0, 0));
}
