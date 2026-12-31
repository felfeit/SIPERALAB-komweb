import { fail } from '@sveltejs/kit';
import { asc, eq } from 'drizzle-orm';
import { getTodayWibDateString } from '#lib/domain/calendar.ts';
import { db } from '#lib/server/db/index.ts';
import { equipment, labHolidays, picUsers } from '#lib/server/db/schema.ts';
import { getMaxReservedUnitsForEquipmentBatch } from '#lib/server/services/availability.ts';
import {
	createEquipmentItem,
	createLabHoliday,
	deleteLabHoliday,
	updateEquipmentItem,
	updateEquipmentStock
} from '#lib/server/services/pic-inventory.ts';
import type { Actions, PageServerLoad } from './$types';

function getStr(fd: FormData, key: string, fallback = ''): string {
	const v = fd.get(key);
	return typeof v === 'string' ? v : fallback;
}

export const load: PageServerLoad = async () => {
	const todayWib = getTodayWibDateString();

	const [allEquipment, allPics, allHolidays] = await Promise.all([
		db.query.equipment.findMany({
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
		}),
		db
			.select({
				id: picUsers.id,
				name: picUsers.name,
				labName: picUsers.labName
			})
			.from(picUsers)
			.where(eq(picUsers.isActive, true))
			.orderBy(asc(picUsers.name)),
		db
			.select({
				id: labHolidays.id,
				holidayDate: labHolidays.holidayDate,
				name: labHolidays.name
			})
			.from(labHolidays)
			.orderBy(asc(labHolidays.holidayDate))
	]);

	const reservedTodayMap = await getMaxReservedUnitsForEquipmentBatch(
		allEquipment.map((item) => item.id),
		todayWib,
		todayWib
	);

	const items = allEquipment.map((item) => {
		const effective = Math.max(0, item.totalStock - item.maintenanceStock);
		const reserved = reservedTodayMap.get(item.id) ?? 0;
		const availableToday = item.isActive ? Math.max(0, effective - reserved) : 0;

		return {
			id: item.id,
			slug: item.slug,
			sku: item.sku,
			name: item.name,
			description: item.description,
			category: item.category,
			totalStock: item.totalStock,
			maintenanceStock: item.maintenanceStock,
			availableToday,
			conditionStatus: item.conditionStatus,
			conditionNote: item.conditionNote ?? '',
			storageLocation: item.storageLocation,
			specsText: item.specs.map((s) => `${s.label}: ${s.value}`).join('\n'),
			accessoriesText: item.accessories.map((a) => `${a.name} | ${a.quantity}`).join('\n'),
			picId: item.picId,
			picName: item.pic.name,
			imageUrl: item.imageUrl,
			isActive: item.isActive
		};
	});

	const summary = {
		totalTypes: items.length,
		totalPhysicalUnits: items.reduce((sum, item) => sum + item.totalStock, 0),
		totalMaintenanceUnits: items.reduce((sum, item) => sum + item.maintenanceStock, 0)
	};

	return {
		todayWib,
		summary,
		items,
		pics: allPics,
		holidays: allHolidays
	};
};

export const actions: Actions = {
	createEquipment: async ({ request, locals }) => {
		if (!locals.picUser) return fail(401, { errorMessage: 'Sesi PIC tidak valid.' });

		const fd = await request.formData();
		const result = await createEquipmentItem(
			{
				name: getStr(fd, 'name'),
				sku: getStr(fd, 'sku'),
				slug: getStr(fd, 'slug'),
				category: getStr(fd, 'category'),
				description: getStr(fd, 'description'),
				totalStock: Number(getStr(fd, 'totalStock', '1')),
				maintenanceStock: Number(getStr(fd, 'maintenanceStock', '0')),
				conditionStatus: getStr(fd, 'conditionStatus', 'GOOD'),
				conditionNote: getStr(fd, 'conditionNote'),
				storageLocation: getStr(fd, 'storageLocation'),
				picId: getStr(fd, 'picId'),
				specsText: getStr(fd, 'specsText'),
				accessoriesText: getStr(fd, 'accessoriesText'),
				isActive: fd.get('isActive') === 'on'
			},
			locals.picUser
		);

		if (!result.ok) {
			return fail(result.status, { action: 'createEquipment', errorMessage: result.message });
		}

		return {
			action: 'createEquipment',
			success: true as const,
			message: `Peralatan "${result.name}" berhasil ditambahkan ke inventaris laboratorium.`
		};
	},

	updateEquipment: async ({ request, locals }) => {
		if (!locals.picUser) return fail(401, { errorMessage: 'Sesi PIC tidak valid.' });

		const fd = await request.formData();
		const equipmentId = getStr(fd, 'equipmentId');
		const result = await updateEquipmentItem(
			equipmentId,
			{
				name: getStr(fd, 'name'),
				sku: getStr(fd, 'sku'),
				category: getStr(fd, 'category'),
				description: getStr(fd, 'description'),
				totalStock: Number(getStr(fd, 'totalStock', '1')),
				maintenanceStock: Number(getStr(fd, 'maintenanceStock', '0')),
				conditionStatus: getStr(fd, 'conditionStatus', 'GOOD'),
				conditionNote: getStr(fd, 'conditionNote'),
				storageLocation: getStr(fd, 'storageLocation'),
				picId: getStr(fd, 'picId'),
				specsText: getStr(fd, 'specsText'),
				accessoriesText: getStr(fd, 'accessoriesText'),
				isActive: fd.get('isActive') === 'on'
			},
			locals.picUser
		);

		if (!result.ok) {
			return fail(result.status, { action: 'updateEquipment', errorMessage: result.message });
		}

		return {
			action: 'updateEquipment',
			success: true as const,
			message: `Detail peralatan "${result.name}" berhasil diperbarui.`
		};
	},

	updateStock: async ({ request, locals }) => {
		if (!locals.picUser) return fail(401, { errorMessage: 'Sesi PIC tidak valid.' });

		const fd = await request.formData();
		const result = await updateEquipmentStock(
			{
				equipmentId: getStr(fd, 'equipmentId'),
				totalStock: Number(getStr(fd, 'totalStock', '1')),
				maintenanceStock: Number(getStr(fd, 'maintenanceStock', '0')),
				conditionStatus: getStr(fd, 'conditionStatus', 'GOOD'),
				isActive: fd.get('isActive') === 'on'
			},
			locals.picUser
		);

		if (!result.ok) {
			return fail(result.status, { action: 'updateStock', errorMessage: result.message });
		}

		return {
			action: 'updateStock',
			success: true as const,
			message: `Stok dan status katalog "${result.name}" berhasil diperbarui.`
		};
	},

	createHoliday: async ({ request, locals }) => {
		if (!locals.picUser) return fail(401, { errorMessage: 'Sesi PIC tidak valid.' });

		const fd = await request.formData();
		const result = await createLabHoliday(
			{
				holidayDate: getStr(fd, 'holidayDate'),
				name: getStr(fd, 'name')
			},
			locals.picUser
		);

		if (!result.ok) {
			return fail(result.status, { action: 'createHoliday', errorMessage: result.message });
		}

		return {
			action: 'createHoliday',
			success: true as const,
			message: `Hari libur "${result.name}" (${result.holidayDate}) ditambahkan ke aturan Auto-Shift.`
		};
	},

	deleteHoliday: async ({ request, locals }) => {
		if (!locals.picUser) return fail(401, { errorMessage: 'Sesi PIC tidak valid.' });

		const fd = await request.formData();
		const result = await deleteLabHoliday(getStr(fd, 'holidayId'), locals.picUser);

		if (!result.ok) {
			return fail(result.status, { action: 'deleteHoliday', errorMessage: result.message });
		}

		return {
			action: 'deleteHoliday',
			success: true as const,
			message: `Hari libur tanggal ${result.holidayDate} berhasil dihapus.`
		};
	}
};
