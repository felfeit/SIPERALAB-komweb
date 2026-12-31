import { fail } from '@sveltejs/kit';
import { asc, eq } from 'drizzle-orm';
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
	getHolidaysInRange
} from '#lib/server/services/availability.ts';
import { createBorrowingRequest } from '#lib/server/services/loan-requests.ts';
import { magicLinkRateLimiter } from '#lib/server/services/tokens.ts';
import type { Actions, PageServerLoad } from './$types';

function splitDateTimeParam(
	raw: string | null,
	fallbackDate: string,
	fallbackTime: string
): { date: string; time: string } {
	if (!raw) return { date: fallbackDate, time: fallbackTime };
	const [datePart, timePart] = raw.split('T');
	const validDate = datePart && parseDateString(datePart) ? datePart : fallbackDate;
	const validTime =
		timePart && /^([01]\d|2[0-3]):([0-5]\d)$/.test(timePart.slice(0, 5))
			? timePart.slice(0, 5)
			: fallbackTime;
	return { date: validDate, time: validTime };
}

export const load: PageServerLoad = async ({ url }) => {
	const todayWib = getTodayWibDateString();
	const holidaysEndDate = addDaysToDateString(todayWib, 420);

	const [activeEquipment, holidays] = await Promise.all([
		db.query.equipment.findMany({
			where: eq(equipment.isActive, true),
			orderBy: [asc(equipment.createdAt)],
			with: {
				pic: {
					columns: {
						id: true,
						name: true,
						email: true,
						labName: true,
						phone: true
					}
				}
			}
		}),
		getHolidaysInRange(todayWib, holidaysEndDate)
	]);

	const requestedSlug = url.searchParams.get('equipment')?.trim() ?? '';
	const selected =
		activeEquipment.find((item) => item.slug === requestedSlug) ?? activeEquipment[0] ?? null;

	const defaultPickupDate = shiftToWorkingDay(todayWib, holidays).effectiveDate;
	const defaultReturnDate = shiftToWorkingDay(
		addDaysToDateString(defaultPickupDate, 2),
		holidays
	).effectiveDate;

	const pickupInit = splitDateTimeParam(url.searchParams.get('pickup'), defaultPickupDate, '09:00');
	const returnInit = splitDateTimeParam(url.searchParams.get('return'), defaultReturnDate, '16:00');

	const startForStock = pickupInit.date >= todayWib ? pickupInit.date : defaultPickupDate;
	const endForStock = returnInit.date >= startForStock ? returnInit.date : startForStock;
	const effectiveEndForStock = shiftToWorkingDay(endForStock, holidays).effectiveDate;

	let availableUnits = 0;
	if (selected) {
		const avail = await getEquipmentAvailabilityForRange({
			equipmentId: selected.id,
			totalStock: selected.totalStock,
			maintenanceStock: selected.maintenanceStock,
			startDate: startForStock,
			endDate: effectiveEndForStock
		});
		availableUnits = avail.availableUnits;
	}

	const rawQty = Number(url.searchParams.get('qty') ?? '1');
	const initialQty =
		Number.isInteger(rawQty) && rawQty >= 1 ? Math.min(rawQty, Math.max(1, availableUnits)) : 1;

	return {
		todayWib,
		holidays,
		equipmentOptions: activeEquipment.map((item) => ({
			slug: item.slug,
			sku: item.sku,
			name: item.name
		})),
		selectedEquipment: selected
			? {
					id: selected.id,
					slug: selected.slug,
					sku: selected.sku,
					name: selected.name,
					category: selected.category,
					totalStock: selected.totalStock,
					effectiveStock: Math.max(0, selected.totalStock - selected.maintenanceStock),
					availableUnits,
					conditionStatus: selected.conditionStatus,
					conditionNote: selected.conditionNote,
					specsSummary: selected.specs
						.slice(0, 3)
						.map((s) => s.value)
						.join(' • '),
					storageLocation: selected.storageLocation,
					imageUrl: selected.imageUrl,
					pic: selected.pic
				}
			: null,
		initialForm: {
			pickupDate: startForStock,
			pickupTime: pickupInit.time,
			returnDate: endForStock,
			returnTime: returnInit.time,
			quantity: initialQty
		}
	};
};

function getFormString(formData: FormData, key: string, fallback = ''): string {
	const val = formData.get(key);
	return typeof val === 'string' ? val : fallback;
}

export const actions: Actions = {
	submit: async ({ request, getClientAddress }) => {
		const formData = await request.formData();

		const values = {
			equipmentSlug: getFormString(formData, 'equipmentSlug'),
			borrowerRole: getFormString(formData, 'borrowerRole', 'STUDENT'),
			borrowerName: getFormString(formData, 'borrowerName'),
			borrowerIdNumber: getFormString(formData, 'borrowerIdNumber'),
			borrowerEmail: getFormString(formData, 'borrowerEmail'),
			borrowerWhatsapp: getFormString(formData, 'borrowerWhatsapp'),
			quantity: Number(getFormString(formData, 'quantity', '1')),
			pickupDate: getFormString(formData, 'pickupDate'),
			pickupTime: getFormString(formData, 'pickupTime', '09:00'),
			returnDate: getFormString(formData, 'returnDate'),
			returnTime: getFormString(formData, 'returnTime', '16:00'),
			purpose: getFormString(formData, 'purpose'),
			integrityAgreed: formData.get('integrityAgreed') === 'on'
		};

		// Rate limiting per IP and normalized email (PRD-02 NFR-2)
		const clientIp = getClientAddress();
		const ipLimit = magicLinkRateLimiter.check(`submit:ip:${clientIp}`);
		const emailKey = values.borrowerEmail.trim().toLowerCase();
		const emailLimit = emailKey
			? magicLinkRateLimiter.check(`submit:email:${emailKey}`)
			: { allowed: true, remaining: 5, retryAfterSeconds: 0 };

		const emptyFieldErrors: Record<string, string[]> = {};

		if (!ipLimit.allowed || !emailLimit.allowed) {
			const waitSeconds = Math.max(ipLimit.retryAfterSeconds, emailLimit.retryAfterSeconds);
			const waitMinutes = Math.max(1, Math.ceil(waitSeconds / 60));
			return fail(429, {
				code: 'RATE_LIMITED',
				message: `Terlalu banyak pengajuan dalam waktu singkat. Coba lagi dalam ${waitMinutes} menit.`,
				fieldErrors: emptyFieldErrors,
				values
			});
		}

		const result = await createBorrowingRequest(values);

		if (!result.ok) {
			return fail(result.status, {
				code: result.code,
				message: result.message,
				blockedUntilDisplay: result.blockedUntilDisplay,
				fieldErrors: result.fieldErrors ?? emptyFieldErrors,
				values
			});
		}

		return {
			success: true as const,
			requestCode: result.requestCode,
			maskedEmail: result.maskedEmail,
			equipmentName: result.equipmentName,
			quantity: result.quantity,
			pickupDisplay: result.pickupDisplay,
			effectiveDueDisplay: result.effectiveDueDisplay,
			wasDueDateShifted: result.wasDueDateShifted,
			emailSent: result.emailSent
		};
	}
};
