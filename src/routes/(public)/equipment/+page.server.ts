import { asc, eq } from 'drizzle-orm';
import { z } from 'zod';
import { getTodayWibDateString } from '#lib/domain/calendar.ts';
import { getAvailabilityBadge } from '#lib/domain/equipment.ts';
import { db } from '#lib/server/db/index.ts';
import { equipment, equipmentCategoryEnum, type EquipmentCategory } from '#lib/server/db/schema.ts';
import {
	getMaxReservedUnitsForEquipmentBatch,
	validateDateRange
} from '#lib/server/services/availability.ts';
import type { PageServerLoad } from './$types';

const PAGE_SIZE = 6;

const catalogQuerySchema = z.object({
	q: z.string().trim().max(120).optional().default(''),
	category: z
		.union([z.enum(equipmentCategoryEnum.enumValues), z.literal(''), z.literal('all')])
		.optional()
		.default(''),
	status: z.enum(['all', 'available', 'limited', 'full']).optional().default('all'),
	start: z.string().trim().optional().default(''),
	end: z.string().trim().optional().default(''),
	page: z.coerce.number().int().min(1).catch(1)
});

export const load: PageServerLoad = async ({ url }) => {
	const todayWib = getTodayWibDateString();

	const parsed = catalogQuerySchema.safeParse({
		q: url.searchParams.get('q') ?? '',
		category: url.searchParams.get('category') ?? '',
		status: url.searchParams.get('status') ?? 'all',
		start: url.searchParams.get('start') ?? '',
		end: url.searchParams.get('end') ?? '',
		page: url.searchParams.get('page') ?? '1'
	});

	const filters = parsed.success
		? parsed.data
		: {
				q: '',
				category: '' as const,
				status: 'all' as const,
				start: '',
				end: '',
				page: 1
			};

	// Validate date range when provided; reset safely to today WIB on invalid dates (TRD-01)
	let startDate = todayWib;
	let endDate = todayWib;
	let hasCustomDateRange = false;
	let dateRangeWarning: string | null = null;

	if (filters.start || filters.end) {
		const candidateStart = filters.start || todayWib;
		const candidateEnd = filters.end || candidateStart;
		const validation = validateDateRange(candidateStart, candidateEnd, { todayWib });
		if (validation.ok) {
			startDate = validation.startDate;
			endDate = validation.endDate;
			hasCustomDateRange = true;
		} else {
			dateRangeWarning =
				validation.errorMessage ??
				'Rentang tanggal tidak valid. Menampilkan ketersediaan hari ini.';
		}
	}

	const activeCategory: EquipmentCategory | '' =
		filters.category && filters.category !== 'all' ? filters.category : '';

	const allActiveEquipment = await db.query.equipment.findMany({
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

	// Filter by category and keyword (name, description, SKU, specs, or PIC name)
	const keyword = filters.q.toLowerCase();
	const matchedItems = allActiveEquipment.filter((item) => {
		if (activeCategory && item.category !== activeCategory) {
			return false;
		}
		if (!keyword) return true;

		const specsText = item.specs.map((s) => `${s.label} ${s.value}`).join(' ');
		const searchable =
			`${item.name} ${item.sku} ${item.description} ${specsText} ${item.pic.name} ${item.pic.labName}`.toLowerCase();
		return searchable.includes(keyword);
	});

	// Batch calculate real-time availability across [startDate, endDate] in one PostgreSQL query
	const reservedMap = await getMaxReservedUnitsForEquipmentBatch(
		matchedItems.map((item) => item.id),
		startDate,
		endDate
	);

	const enrichedItems = matchedItems.map((item) => {
		const effectiveStock = Math.max(0, item.totalStock - item.maintenanceStock);
		const reservedUnits = reservedMap.get(item.id) ?? 0;
		const availableUnits = Math.max(0, effectiveStock - reservedUnits);
		const badge = getAvailabilityBadge(availableUnits);

		return {
			id: item.id,
			slug: item.slug,
			sku: item.sku,
			name: item.name,
			description: item.description,
			category: item.category,
			totalStock: item.totalStock,
			effectiveStock,
			availableUnits,
			availabilityStatus: badge.status,
			conditionStatus: item.conditionStatus,
			conditionNote: item.conditionNote,
			imageUrl: item.imageUrl,
			picName: item.pic.name,
			labName: item.pic.labName
		};
	});

	// Filter by availability status pill
	const statusFiltered =
		filters.status === 'all'
			? enrichedItems
			: enrichedItems.filter((item) => item.availabilityStatus === filters.status);

	const totalItems = statusFiltered.length;
	const totalPages = Math.max(1, Math.ceil(totalItems / PAGE_SIZE));
	const currentPage = Math.min(filters.page, totalPages);
	const startIndex = (currentPage - 1) * PAGE_SIZE;
	const pagedItems = statusFiltered.slice(startIndex, startIndex + PAGE_SIZE);

	return {
		todayWib,
		items: pagedItems,
		pagination: {
			page: currentPage,
			pageSize: PAGE_SIZE,
			totalItems,
			totalPages,
			showingFrom: totalItems === 0 ? 0 : startIndex + 1,
			showingTo: Math.min(startIndex + PAGE_SIZE, totalItems)
		},
		filters: {
			q: filters.q,
			category: activeCategory,
			status: filters.status,
			start: startDate,
			end: endDate,
			hasCustomDateRange
		},
		dateRangeWarning
	};
};
