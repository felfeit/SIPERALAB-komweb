import { fail } from '@sveltejs/kit';
import { asc, eq } from 'drizzle-orm';
import { addDaysToDateString, getTodayWibDateString } from '#lib/domain/calendar.ts';
import { EQUIPMENT_CATEGORIES } from '#lib/domain/equipment.ts';
import { db } from '#lib/server/db/index.ts';
import { equipment } from '#lib/server/db/schema.ts';
import { getMaxReservedUnitsForEquipmentBatch } from '#lib/server/services/availability.ts';
import {
	issueStatusLookupMagicLinks,
	statusLookupInputSchema
} from '#lib/server/services/loan-requests.ts';
import { magicLinkRateLimiter } from '#lib/server/services/tokens.ts';
import type { Actions, PageServerLoad } from './$types';

const FEATURED_SLUGS = [
	'lenovo-thinkpad-e14-gen-4',
	'sony-alpha-a6400',
	'epson-eb-x06-projector'
] as const;

export const load: PageServerLoad = async () => {
	const todayWib = getTodayWibDateString();
	const defaultEndDate = addDaysToDateString(todayWib, 2);

	const activeItems = await db.query.equipment.findMany({
		where: eq(equipment.isActive, true),
		orderBy: [asc(equipment.createdAt)],
		with: {
			pic: {
				columns: {
					id: true,
					name: true,
					labName: true
				}
			}
		}
	});

	const reservedTodayMap = await getMaxReservedUnitsForEquipmentBatch(
		activeItems.map((item) => item.id),
		todayWib,
		todayWib
	);

	// Aggregate real-time available units per category
	const categoryTotals = new Map<string, number>();
	for (const item of activeItems) {
		const effective = Math.max(0, item.totalStock - item.maintenanceStock);
		const reserved = reservedTodayMap.get(item.id) ?? 0;
		const available = Math.max(0, effective - reserved);
		categoryTotals.set(item.category, (categoryTotals.get(item.category) ?? 0) + available);
	}

	const categories = EQUIPMENT_CATEGORIES.map((cat) => ({
		...cat,
		availableUnits: categoryTotals.get(cat.value) ?? 0
	}));

	// Pick top 3 featured equipment items (preferring canonical showcase items)
	const featuredOrdered = FEATURED_SLUGS.map((slug) =>
		activeItems.find((item) => item.slug === slug)
	).filter((item): item is (typeof activeItems)[number] => item !== undefined);

	const fallbackItems = activeItems.filter(
		(item) => !featuredOrdered.some((picked) => picked.id === item.id)
	);

	const featuredEquipment = [...featuredOrdered, ...fallbackItems].slice(0, 3).map((item) => {
		const effective = Math.max(0, item.totalStock - item.maintenanceStock);
		const reserved = reservedTodayMap.get(item.id) ?? 0;
		const availableUnits = Math.max(0, effective - reserved);

		return {
			id: item.id,
			slug: item.slug,
			sku: item.sku,
			name: item.name,
			description: item.description,
			category: item.category,
			totalStock: item.totalStock,
			availableUnits,
			conditionNote: item.conditionNote,
			imageUrl: item.imageUrl,
			specsSummary: item.specs
				.slice(0, 3)
				.map((s) => s.value)
				.join(', '),
			picName: item.pic.name,
			labName: item.pic.labName
		};
	});

	return {
		todayWib,
		defaultEndDate,
		categories,
		featuredEquipment
	};
};

export const actions: Actions = {
	lookup: async ({ request, getClientAddress }) => {
		const formData = await request.formData();
		const rawIdentifier = formData.get('identifier');
		const identifier = typeof rawIdentifier === 'string' ? rawIdentifier.trim() : '';

		const parsed = statusLookupInputSchema.safeParse({ identifier });
		if (!parsed.success) {
			return fail(400, {
				identifier,
				lookupError:
					parsed.error.flatten().fieldErrors.identifier?.[0] ??
					'Masukkan alamat email kampus atau kode transaksi yang valid.'
			});
		}

		const clientIp = getClientAddress();
		const ipLimit = magicLinkRateLimiter.check(`home-lookup:ip:${clientIp}`);
		if (!ipLimit.allowed) {
			return fail(429, {
				identifier,
				lookupError: 'Terlalu banyak permintaan Magic Link. Coba lagi beberapa menit lagi.'
			});
		}

		const result = await issueStatusLookupMagicLinks(parsed.data.identifier);
		return {
			lookupSuccess: true as const,
			identifier,
			maskedEmail: result.maskedEmail
		};
	}
};
