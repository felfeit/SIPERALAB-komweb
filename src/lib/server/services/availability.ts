import { and, eq, gte, inArray, lte, sql } from 'drizzle-orm';
import { z } from 'zod';
import {
	MAX_CALENDAR_LOOKAHEAD_MONTHS,
	addDaysToDateString,
	buildHolidayMap,
	countWorkingDays,
	enumerateDateRange,
	getDayOfWeek,
	getMonthBounds,
	getOperatingHoursForDate,
	getTodayWibDateString,
	isWithinLookaheadWindow,
	parseDateString,
	shiftToWorkingDay,
	toWibDateString,
	type HolidayEntry,
	type OperatingHoursInfo,
	type ShiftedReturnResult
} from '#lib/domain/calendar.ts';
import { db } from '#lib/server/db/index.ts';
import { labHolidays, type LoanStatus } from '#lib/server/db/schema.ts';

export {
	MAX_CALENDAR_LOOKAHEAD_MONTHS,
	addDaysToDateString,
	buildHolidayMap,
	countWorkingDays,
	getDayOfWeek,
	getMonthBounds,
	getOperatingHoursForDate,
	getTodayWibDateString,
	isWithinLookaheadWindow,
	parseDateString,
	shiftToWorkingDay,
	toWibDateString,
	type HolidayEntry,
	type OperatingHoursInfo,
	type ShiftedReturnResult
};

/**
 * Only reservations in these statuses actively deduct from available stock
 * per PRD-01 Constraint C3 and TRD-01.
 */
export const ACTIVE_RESERVATION_STATUSES: readonly LoanStatus[] = [
	'APPROVED',
	'BORROWED',
	'OVERDUE'
] as const;

const ACTIVE_STATUS_SET = new Set<LoanStatus>(ACTIVE_RESERVATION_STATUSES);

export interface ReservationSlice {
	quantity: number;
	status: LoanStatus;
	pickupAt: Date;
	effectiveDueAt: Date;
}

export interface DailyAvailabilitySlot {
	date: string; // YYYY-MM-DD in Asia/Jakarta
	availableUnits: number;
	reservedUnits: number;
	isWeekend: boolean;
	isHoliday: boolean;
	holidayName: string | null;
}

export interface RangeAvailabilitySummary {
	startDate: string;
	endDate: string;
	totalStock: number;
	maintenanceStock: number;
	effectiveStock: number;
	minAvailableUnits: number;
	maxReservedUnits: number;
	isAvailable: boolean;
	days: DailyAvailabilitySlot[];
}

export interface DateRangeValidationResult {
	ok: boolean;
	startDate: string;
	endDate: string;
	errorCode?: 'INVALID_DATE_RANGE';
	errorMessage?: string;
}

const dateStringSchema = z
	.string()
	.regex(/^\d{4}-\d{2}-\d{2}$/)
	.refine((val) => parseDateString(val) !== null, { message: 'Format tanggal tidak valid.' });

/**
 * Validate a borrowing date range (YYYY-MM-DD) in Asia/Jakarta (WIB).
 */
export function validateDateRange(
	start: string | null | undefined,
	end: string | null | undefined,
	options: {
		todayWib?: string;
		allowPast?: boolean;
		maxMonthsAhead?: number;
	} = {}
): DateRangeValidationResult {
	const todayWib = options.todayWib ?? getTodayWibDateString();
	const allowPast = options.allowPast ?? false;
	const maxMonthsAhead = options.maxMonthsAhead ?? MAX_CALENDAR_LOOKAHEAD_MONTHS;

	const startParsed = dateStringSchema.safeParse(start);
	const endParsed = dateStringSchema.safeParse(end);

	if (!startParsed.success || !endParsed.success) {
		return {
			ok: false,
			startDate: todayWib,
			endDate: todayWib,
			errorCode: 'INVALID_DATE_RANGE',
			errorMessage: 'Format tanggal harus YYYY-MM-DD yang valid.'
		};
	}

	const startDate = startParsed.data;
	const endDate = endParsed.data;

	if (endDate < startDate) {
		return {
			ok: false,
			startDate: todayWib,
			endDate: todayWib,
			errorCode: 'INVALID_DATE_RANGE',
			errorMessage: 'Tanggal kembali tidak boleh lebih awal dari tanggal ambil.'
		};
	}

	if (!allowPast && startDate < todayWib) {
		return {
			ok: false,
			startDate: todayWib,
			endDate: todayWib,
			errorCode: 'INVALID_DATE_RANGE',
			errorMessage: 'Tanggal peminjaman tidak boleh berada di masa lalu.'
		};
	}

	const endParts = parseDateString(endDate)!;
	if (!isWithinLookaheadWindow(endParts.year, endParts.month, todayWib, maxMonthsAhead)) {
		return {
			ok: false,
			startDate: todayWib,
			endDate: todayWib,
			errorCode: 'INVALID_DATE_RANGE',
			errorMessage: `Rentang tanggal maksimal ${maxMonthsAhead} bulan ke depan.`
		};
	}

	return { ok: true, startDate, endDate };
}

/**
 * Pure domain calculation of daily unit availability across `[startDate, endDate]` (inclusive, WIB).
 * Subtracts overlapping active loans (`APPROVED`, `BORROWED`, `OVERDUE`) from effective stock.
 */
export function computeDailyAvailability(params: {
	totalStock: number;
	maintenanceStock?: number;
	startDate: string;
	endDate: string;
	loans: readonly ReservationSlice[];
	holidays?: readonly HolidayEntry[] | ReadonlyMap<string, string>;
}): DailyAvailabilitySlot[] {
	const maintenanceStock = Math.max(0, params.maintenanceStock ?? 0);
	const effectiveStock = Math.max(0, params.totalStock - maintenanceStock);
	const holidayMap: ReadonlyMap<string, string> = Array.isArray(params.holidays)
		? buildHolidayMap(params.holidays)
		: params.holidays
			? (params.holidays as ReadonlyMap<string, string>)
			: new Map<string, string>();

	const activeLoanRanges = params.loans
		.filter((loan) => ACTIVE_STATUS_SET.has(loan.status) && loan.quantity > 0)
		.map((loan) => ({
			quantity: loan.quantity,
			startWib: toWibDateString(loan.pickupAt),
			endWib: toWibDateString(loan.effectiveDueAt)
		}));

	const dates = enumerateDateRange(params.startDate, params.endDate);

	return dates.map((date) => {
		let reservedUnits = 0;
		for (const loan of activeLoanRanges) {
			if (loan.startWib <= date && date <= loan.endWib) {
				reservedUnits += loan.quantity;
			}
		}

		const dayOfWeek = getDayOfWeek(date);
		const isWeekend = dayOfWeek === 0 || dayOfWeek === 6;
		const holidayName = holidayMap.get(date) ?? null;

		return {
			date,
			availableUnits: Math.max(0, effectiveStock - reservedUnits),
			reservedUnits,
			isWeekend,
			isHoliday: isWeekend || holidayName !== null,
			holidayName
		};
	});
}

/**
 * Pure domain calculation of minimum available units across a date range (PRD-01 FR-3):
 * `effective_stock - max_concurrent_reserved_units`.
 */
export function computeRangeAvailability(params: {
	totalStock: number;
	maintenanceStock?: number;
	startDate: string;
	endDate: string;
	loans: readonly ReservationSlice[];
	holidays?: readonly HolidayEntry[] | ReadonlyMap<string, string>;
}): RangeAvailabilitySummary {
	const maintenanceStock = Math.max(0, params.maintenanceStock ?? 0);
	const effectiveStock = Math.max(0, params.totalStock - maintenanceStock);
	const days = computeDailyAvailability(params);

	let maxReservedUnits = 0;
	let minAvailableUnits = effectiveStock;

	for (const day of days) {
		if (day.reservedUnits > maxReservedUnits) {
			maxReservedUnits = day.reservedUnits;
		}
		if (day.availableUnits < minAvailableUnits) {
			minAvailableUnits = day.availableUnits;
		}
	}

	return {
		startDate: params.startDate,
		endDate: params.endDate,
		totalStock: params.totalStock,
		maintenanceStock,
		effectiveStock,
		minAvailableUnits,
		maxReservedUnits,
		isAvailable: minAvailableUnits > 0,
		days
	};
}

// ============================================================================
// PostgreSQL 18 Query Services (TRD-01 `generate_series` single-query approach)
// ============================================================================

interface MonthlySlotRow extends Record<string, unknown> {
	day_date: string;
	reserved_units: number;
	holiday_name: string | null;
}

/**
 * Fetch daily availability slots for one equipment item across an entire month
 * using a single PostgreSQL 18 `generate_series` query normalized to Asia/Jakarta.
 */
export async function getMonthlyAvailability(params: {
	equipmentId: string;
	totalStock: number;
	maintenanceStock: number;
	year: number;
	month: number;
}): Promise<DailyAvailabilitySlot[]> {
	const { firstDay, lastDay } = getMonthBounds(params.year, params.month);
	const effectiveStock = Math.max(0, params.totalStock - Math.max(0, params.maintenanceStock));

	const rows = await db.execute<MonthlySlotRow>(sql`
		WITH calendar_days AS (
			SELECT gs::date AS day_date
			FROM generate_series(${firstDay}::date, ${lastDay}::date, interval '1 day') AS gs
		)
		SELECT
			to_char(cd.day_date, 'YYYY-MM-DD') AS day_date,
			COALESCE(SUM(lr.quantity), 0)::int AS reserved_units,
			lh.name AS holiday_name
		FROM calendar_days cd
		LEFT JOIN loan_requests lr
			ON lr.equipment_id = ${params.equipmentId}::uuid
			AND lr.status IN ('APPROVED', 'BORROWED', 'OVERDUE')
			AND (lr.pickup_at AT TIME ZONE 'Asia/Jakarta')::date <= cd.day_date
			AND (lr.effective_due_at AT TIME ZONE 'Asia/Jakarta')::date >= cd.day_date
		LEFT JOIN lab_holidays lh
			ON lh.holiday_date = cd.day_date
		GROUP BY cd.day_date, lh.name
		ORDER BY cd.day_date ASC
	`);

	return rows.map((row) => {
		const date = String(row.day_date);
		const reservedUnits = Number(row.reserved_units ?? 0);
		const dayOfWeek = getDayOfWeek(date);
		const isWeekend = dayOfWeek === 0 || dayOfWeek === 6;
		const holidayName = row.holiday_name ? String(row.holiday_name) : null;

		return {
			date,
			availableUnits: Math.max(0, effectiveStock - reservedUnits),
			reservedUnits,
			isWeekend,
			isHoliday: isWeekend || holidayName !== null,
			holidayName
		};
	});
}

interface BatchReservedRow extends Record<string, unknown> {
	equipment_id: string;
	max_reserved: number;
}

/**
 * Compute maximum concurrent reserved units across `[startDate, endDate]` (WIB)
 * for a batch of equipment IDs in a single PostgreSQL 18 `generate_series` query.
 * Returns a Map<equipmentId, maxReservedUnits>.
 */
export async function getMaxReservedUnitsForEquipmentBatch(
	equipmentIds: readonly string[],
	startDate: string,
	endDate: string
): Promise<Map<string, number>> {
	const result = new Map<string, number>();
	if (equipmentIds.length === 0) return result;

	const idParams = sql.join(
		equipmentIds.map((id) => sql`${id}::uuid`),
		sql`, `
	);

	const rows = await db.execute<BatchReservedRow>(sql`
		WITH calendar_days AS (
			SELECT gs::date AS day_date
			FROM generate_series(${startDate}::date, ${endDate}::date, interval '1 day') AS gs
		),
		daily_totals AS (
			SELECT
				lr.equipment_id,
				cd.day_date,
				COALESCE(SUM(lr.quantity), 0)::int AS reserved_units
			FROM calendar_days cd
			JOIN loan_requests lr
				ON lr.equipment_id IN (${idParams})
				AND lr.status IN ('APPROVED', 'BORROWED', 'OVERDUE')
				AND (lr.pickup_at AT TIME ZONE 'Asia/Jakarta')::date <= cd.day_date
				AND (lr.effective_due_at AT TIME ZONE 'Asia/Jakarta')::date >= cd.day_date
			GROUP BY lr.equipment_id, cd.day_date
		)
		SELECT
			equipment_id::text AS equipment_id,
			COALESCE(MAX(reserved_units), 0)::int AS max_reserved
		FROM daily_totals
		GROUP BY equipment_id
	`);

	for (const row of rows) {
		result.set(String(row.equipment_id), Number(row.max_reserved ?? 0));
	}

	return result;
}

/**
 * Fetch lab holidays within `[startDate, endDate]` (YYYY-MM-DD) for auto-shift calculations.
 */
export async function getHolidaysInRange(
	startDate: string,
	endDate: string
): Promise<HolidayEntry[]> {
	const rows = await db
		.select({
			holidayDate: labHolidays.holidayDate,
			name: labHolidays.name
		})
		.from(labHolidays)
		.where(and(gte(labHolidays.holidayDate, startDate), lte(labHolidays.holidayDate, endDate)));

	return rows;
}

/**
 * Fetch a single equipment's availability summary for a given date range using PostgreSQL.
 */
export async function getEquipmentAvailabilityForRange(params: {
	equipmentId: string;
	totalStock: number;
	maintenanceStock: number;
	startDate: string;
	endDate: string;
}): Promise<{ effectiveStock: number; maxReservedUnits: number; availableUnits: number }> {
	const effectiveStock = Math.max(0, params.totalStock - Math.max(0, params.maintenanceStock));
	const batch = await getMaxReservedUnitsForEquipmentBatch(
		[params.equipmentId],
		params.startDate,
		params.endDate
	);
	const maxReservedUnits = batch.get(params.equipmentId) ?? 0;

	return {
		effectiveStock,
		maxReservedUnits,
		availableUnits: Math.max(0, effectiveStock - maxReservedUnits)
	};
}

/**
 * Convenience helper to compute real-time remaining units per category for today (WIB)
 * or a given date range without leaking any borrower data.
 */
export async function getActiveEquipmentStatusCountByCategory(): Promise<Map<string, number>> {
	const todayWib = getTodayWibDateString();
	const activeEquipment = await db.query.equipment.findMany({
		where: (eqTable) => eq(eqTable.isActive, true),
		columns: {
			id: true,
			category: true,
			totalStock: true,
			maintenanceStock: true
		}
	});

	const reservedMap = await getMaxReservedUnitsForEquipmentBatch(
		activeEquipment.map((item) => item.id),
		todayWib,
		todayWib
	);

	const totals = new Map<string, number>();
	for (const item of activeEquipment) {
		const effective = Math.max(0, item.totalStock - item.maintenanceStock);
		const reserved = reservedMap.get(item.id) ?? 0;
		const available = Math.max(0, effective - reserved);
		totals.set(item.category, (totals.get(item.category) ?? 0) + available);
	}

	return totals;
}

/**
 * Re-export Drizzle helpers used alongside availability queries if needed.
 */
export { inArray };
