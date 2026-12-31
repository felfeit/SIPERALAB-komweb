import { json } from '@sveltejs/kit';
import { and, eq } from 'drizzle-orm';
import { z } from 'zod';
import {
	MAX_CALENDAR_LOOKAHEAD_MONTHS,
	getTodayWibDateString,
	isWithinLookaheadWindow,
	parseDateString
} from '#lib/domain/calendar.ts';
import { db } from '#lib/server/db/index.ts';
import { equipment } from '#lib/server/db/schema.ts';
import { getMonthlyAvailability } from '#lib/server/services/availability.ts';
import type { RequestHandler } from './$types';

const querySchema = z.object({
	year: z.coerce.number().int().min(2024).max(2100),
	month: z.coerce.number().int().min(1).max(12)
});

export const GET: RequestHandler = async ({ params, url }) => {
	const todayWib = getTodayWibDateString();
	const todayParts = parseDateString(todayWib)!;

	const rawYear = url.searchParams.get('year') ?? String(todayParts.year);
	const rawMonth = url.searchParams.get('month') ?? String(todayParts.month);

	const parsed = querySchema.safeParse({ year: rawYear, month: rawMonth });
	if (!parsed.success) {
		return json(
			{
				error: {
					code: 'INVALID_DATE_RANGE',
					message: 'Parameter year dan month harus berupa angka kalender yang valid.'
				}
			},
			{ status: 400 }
		);
	}

	const { year, month } = parsed.data;
	if (!isWithinLookaheadWindow(year, month, todayWib, MAX_CALENDAR_LOOKAHEAD_MONTHS)) {
		return json(
			{
				error: {
					code: 'INVALID_DATE_RANGE',
					message: `Kalender ketersediaan hanya dapat diakses hingga ${MAX_CALENDAR_LOOKAHEAD_MONTHS} bulan ke depan.`
				}
			},
			{ status: 400 }
		);
	}

	const item = await db.query.equipment.findFirst({
		where: and(eq(equipment.slug, params.slug), eq(equipment.isActive, true)),
		columns: {
			id: true,
			slug: true,
			totalStock: true,
			maintenanceStock: true
		}
	});

	if (!item) {
		return json(
			{
				error: {
					code: 'EQUIPMENT_NOT_FOUND',
					message: 'Peralatan tidak ditemukan atau sedang tidak aktif.'
				}
			},
			{ status: 404 }
		);
	}

	const days = await getMonthlyAvailability({
		equipmentId: item.id,
		totalStock: item.totalStock,
		maintenanceStock: item.maintenanceStock,
		year,
		month
	});

	const effectiveStock = Math.max(0, item.totalStock - item.maintenanceStock);

	return json({
		slug: item.slug,
		year,
		month,
		totalStock: item.totalStock,
		effectiveStock,
		days
	});
};
