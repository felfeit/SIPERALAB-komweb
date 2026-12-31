import { error } from '@sveltejs/kit';
import { and, eq } from 'drizzle-orm';
import {
	addDaysToDateString,
	getTodayWibDateString,
	parseDateString,
	shiftToWorkingDay
} from '#lib/domain/calendar.ts';
import { db } from '#lib/server/db/index.ts';
import { equipment } from '#lib/server/db/schema.ts';
import {
	getEquipmentAvailabilityForRange,
	getHolidaysInRange,
	getMonthlyAvailability,
	validateDateRange
} from '#lib/server/services/availability.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ params, url }) => {
	const item = await db.query.equipment.findFirst({
		where: and(eq(equipment.slug, params.slug), eq(equipment.isActive, true)),
		with: {
			pic: {
				columns: {
					id: true,
					name: true,
					email: true,
					labName: true
				}
			}
		}
	});

	if (!item) {
		error(404, 'Peralatan tidak ditemukan atau sedang tidak aktif.', {
			code: 'EQUIPMENT_NOT_FOUND'
		});
	}

	const todayWib = getTodayWibDateString();
	const todayParts = parseDateString(todayWib)!;

	// Fetch upcoming holidays for auto-shift calculations (today through +14 months)
	const holidaysEndDate = addDaysToDateString(todayWib, 420);
	const holidays = await getHolidaysInRange(todayWib, holidaysEndDate);

	// Default pickup/return dates from URL params if valid, else next open weekday -> +2 days
	const rawStart = url.searchParams.get('start');
	const rawEnd = url.searchParams.get('end');

	let initialStartDate = shiftToWorkingDay(todayWib, holidays).effectiveDate;
	let initialEndDate = addDaysToDateString(initialStartDate, 2);

	if (rawStart || rawEnd) {
		const candidateStart = rawStart ?? todayWib;
		const candidateEnd = rawEnd ?? candidateStart;
		const validation = validateDateRange(candidateStart, candidateEnd, { todayWib });
		if (validation.ok) {
			initialStartDate = validation.startDate;
			initialEndDate = validation.endDate;
		}
	}

	const initialStartParts = parseDateString(initialStartDate) ?? todayParts;
	const initialYear = initialStartParts.year;
	const initialMonth = initialStartParts.month;

	const [todayAvailability, initialMonthDays] = await Promise.all([
		getEquipmentAvailabilityForRange({
			equipmentId: item.id,
			totalStock: item.totalStock,
			maintenanceStock: item.maintenanceStock,
			startDate: todayWib,
			endDate: todayWib
		}),
		getMonthlyAvailability({
			equipmentId: item.id,
			totalStock: item.totalStock,
			maintenanceStock: item.maintenanceStock,
			year: initialYear,
			month: initialMonth
		})
	]);

	return {
		todayWib,
		initialYear,
		initialMonth,
		initialStartDate,
		initialEndDate,
		holidays,
		initialMonthDays,
		equipment: {
			id: item.id,
			slug: item.slug,
			sku: item.sku,
			name: item.name,
			description: item.description,
			category: item.category,
			totalStock: item.totalStock,
			maintenanceStock: item.maintenanceStock,
			effectiveStock: todayAvailability.effectiveStock,
			availableToday: todayAvailability.availableUnits,
			conditionStatus: item.conditionStatus,
			conditionNote: item.conditionNote,
			specs: item.specs,
			accessories: item.accessories,
			storageLocation: item.storageLocation,
			imageUrl: item.imageUrl,
			pic: item.pic
		}
	};
};
