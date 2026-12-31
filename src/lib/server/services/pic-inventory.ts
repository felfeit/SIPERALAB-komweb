import { eq } from 'drizzle-orm';
import { z } from 'zod';
import { parseDateString } from '#lib/domain/calendar.ts';
import { db } from '#lib/server/db/index.ts';
import {
	auditLogs,
	equipment,
	equipmentCategoryEnum,
	equipmentConditionEnum,
	labHolidays,
	type EquipmentAccessoryItem,
	type EquipmentSpecItem
} from '#lib/server/db/schema.ts';
import type { AuthenticatedPicUser } from '#lib/server/services/pic-auth.ts';

// ============================================================================
// Pure Parsers & Zod Validation Schemas (Unit Tested)
// ============================================================================

export function slugifyEquipmentName(name: string): string {
	return name
		.trim()
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, '-')
		.replace(/^-+|-+$/g, '')
		.slice(0, 80);
}

/**
 * Parse multiline specs (`Label: Value`) into structured `EquipmentSpecItem[]`.
 */
export function parseSpecsLines(raw: string): EquipmentSpecItem[] {
	return raw
		.split('\n')
		.map((line) => line.trim())
		.filter(Boolean)
		.map((line) => {
			const colonIdx = line.indexOf(':');
			if (colonIdx <= 0) {
				return { label: 'Spesifikasi', value: line };
			}
			return {
				label: line.slice(0, colonIdx).trim(),
				value: line.slice(colonIdx + 1).trim()
			};
		})
		.filter((item) => item.label.length > 0 && item.value.length > 0);
}

/**
 * Parse multiline accessories (`Name | Qty` or `Name`) into structured `EquipmentAccessoryItem[]`.
 */
export function parseAccessoriesLines(raw: string): EquipmentAccessoryItem[] {
	return raw
		.split('\n')
		.map((line) => line.trim())
		.filter(Boolean)
		.map((line) => {
			const [namePart, qtyPart] = line.split('|').map((s) => s.trim());
			const parsedQty = qtyPart ? Number(qtyPart) : 1;
			return {
				name: namePart,
				quantity: Number.isInteger(parsedQty) && parsedQty >= 1 ? parsedQty : 1,
				required: true
			};
		})
		.filter((item) => item.name.length > 0);
}

export const equipmentUpsertSchema = z
	.object({
		name: z.string().trim().min(3, 'Nama peralatan minimal 3 karakter.').max(140),
		sku: z
			.string()
			.trim()
			.min(3, 'Kode SKU minimal 3 karakter.')
			.max(40)
			.transform((val) => val.toUpperCase()),
		slug: z.string().trim().max(100).optional().default(''),
		category: z.enum(equipmentCategoryEnum.enumValues, {
			message: 'Pilih kategori peralatan yang valid.'
		}),
		description: z.string().trim().min(10, 'Deskripsi minimal 10 karakter.').max(1000),
		totalStock: z.coerce
			.number()
			.int('Total unit harus bilangan bulat.')
			.min(1, 'Total unit minimal 1.')
			.max(500),
		maintenanceStock: z.coerce
			.number()
			.int('Unit perbaikan harus bilangan bulat.')
			.min(0, 'Unit perbaikan tidak boleh negatif.')
			.max(500)
			.default(0),
		conditionStatus: z.enum(equipmentConditionEnum.enumValues).default('GOOD'),
		conditionNote: z.string().trim().max(120).optional().default(''),
		storageLocation: z.string().trim().min(3, 'Lokasi penyimpanan wajib diisi.').max(200),
		picId: z.string().uuid('Pilih PIC penanggung jawab yang valid.'),
		specsText: z.string().optional().default(''),
		accessoriesText: z.string().optional().default(''),
		isActive: z.boolean().default(true)
	})
	.refine((data) => data.maintenanceStock <= data.totalStock, {
		path: ['maintenanceStock'],
		message: 'Jumlah unit dalam perbaikan tidak boleh melebihi total unit fisik.'
	});

export const equipmentStockUpdateSchema = z
	.object({
		equipmentId: z.string().uuid('ID peralatan tidak valid.'),
		totalStock: z.coerce.number().int().min(1, 'Total unit minimal 1.').max(500),
		maintenanceStock: z.coerce.number().int().min(0).max(500),
		conditionStatus: z.enum(equipmentConditionEnum.enumValues),
		isActive: z.boolean()
	})
	.refine((data) => data.maintenanceStock <= data.totalStock, {
		path: ['maintenanceStock'],
		message: 'Unit dalam perbaikan tidak boleh melebihi total stok.'
	});

export const createHolidayInputSchema = z.object({
	holidayDate: z
		.string()
		.trim()
		.regex(/^\d{4}-\d{2}-\d{2}$/, 'Format tanggal libur harus YYYY-MM-DD.')
		.refine((val) => parseDateString(val) !== null, {
			message: 'Tanggal kalender tidak valid.'
		}),
	name: z
		.string()
		.trim()
		.min(3, 'Nama hari libur minimal 3 karakter.')
		.max(120, 'Nama hari libur maksimal 120 karakter.')
});

// ============================================================================
// Database Mutations with Immutable Audit Logs
// ============================================================================

export async function createEquipmentItem(
	rawInput: unknown,
	picUser: AuthenticatedPicUser
): Promise<
	{ ok: true; id: string; name: string } | { ok: false; status: 400 | 409; message: string }
> {
	const parsed = equipmentUpsertSchema.safeParse(rawInput);
	if (!parsed.success) {
		return {
			ok: false,
			status: 400,
			message: parsed.error.issues[0]?.message ?? 'Data peralatan tidak valid.'
		};
	}

	const input = parsed.data;
	const slug = input.slug ? slugifyEquipmentName(input.slug) : slugifyEquipmentName(input.name);
	if (!slug) {
		return { ok: false, status: 400, message: 'Slug peralatan tidak dapat dibuat dari nama.' };
	}

	try {
		const created = await db.transaction(async (tx) => {
			const [row] = await tx
				.insert(equipment)
				.values({
					slug,
					sku: input.sku,
					name: input.name,
					description: input.description,
					category: input.category,
					totalStock: input.totalStock,
					maintenanceStock: input.maintenanceStock,
					conditionStatus: input.conditionStatus,
					conditionNote: input.conditionNote || null,
					specs: parseSpecsLines(input.specsText),
					accessories: parseAccessoriesLines(input.accessoriesText),
					storageLocation: input.storageLocation,
					picId: input.picId,
					isActive: input.isActive
				})
				.returning();

			await tx.insert(auditLogs).values({
				requestId: null,
				eventType: 'INVENTORY_UPDATED',
				actorType: 'PIC',
				actorPicId: picUser.id,
				actorName: picUser.name,
				summary: `Menambahkan peralatan baru "${row.name}" (${row.sku}) dengan kapasitas ${row.totalStock} unit.`,
				metadata: {
					action: 'CREATE',
					equipmentId: row.id,
					sku: row.sku,
					totalStock: row.totalStock
				}
			});

			return row;
		});

		return { ok: true, id: created.id, name: created.name };
	} catch (err) {
		const pgErr = err as { code?: string };
		if (pgErr.code === '23505') {
			return {
				ok: false,
				status: 409,
				message: 'Kode SKU atau slug peralatan sudah terdaftar. Gunakan kode unik lain.'
			};
		}
		throw err;
	}
}

export async function updateEquipmentItem(
	equipmentId: string,
	rawInput: unknown,
	picUser: AuthenticatedPicUser
): Promise<{ ok: true; name: string } | { ok: false; status: 400 | 404 | 409; message: string }> {
	const idCheck = z.string().uuid().safeParse(equipmentId);
	if (!idCheck.success) {
		return { ok: false, status: 400, message: 'ID peralatan tidak valid.' };
	}

	const parsed = equipmentUpsertSchema.safeParse(rawInput);
	if (!parsed.success) {
		return {
			ok: false,
			status: 400,
			message: parsed.error.issues[0]?.message ?? 'Data pembaruan peralatan tidak valid.'
		};
	}

	const input = parsed.data;
	const now = new Date();

	try {
		const updated = await db.transaction(async (tx) => {
			const [row] = await tx
				.update(equipment)
				.set({
					sku: input.sku,
					name: input.name,
					description: input.description,
					category: input.category,
					totalStock: input.totalStock,
					maintenanceStock: input.maintenanceStock,
					conditionStatus: input.conditionStatus,
					conditionNote: input.conditionNote || null,
					specs: parseSpecsLines(input.specsText),
					accessories: parseAccessoriesLines(input.accessoriesText),
					storageLocation: input.storageLocation,
					picId: input.picId,
					isActive: input.isActive,
					updatedAt: now
				})
				.where(eq(equipment.id, idCheck.data))
				.returning();

			if (!row) return null;

			await tx.insert(auditLogs).values({
				requestId: null,
				eventType: 'INVENTORY_UPDATED',
				actorType: 'PIC',
				actorPicId: picUser.id,
				actorName: picUser.name,
				summary: `Memperbarui detail peralatan "${row.name}" (${row.sku}), stok: ${row.totalStock} unit, perbaikan: ${row.maintenanceStock} unit.`,
				metadata: {
					action: 'UPDATE',
					equipmentId: row.id,
					totalStock: row.totalStock,
					maintenanceStock: row.maintenanceStock,
					isActive: row.isActive
				}
			});

			return row;
		});

		if (!updated) {
			return { ok: false, status: 404, message: 'Peralatan tidak ditemukan.' };
		}

		return { ok: true, name: updated.name };
	} catch (err) {
		const pgErr = err as { code?: string };
		if (pgErr.code === '23505') {
			return { ok: false, status: 409, message: 'Kode SKU sudah digunakan oleh peralatan lain.' };
		}
		throw err;
	}
}

export async function updateEquipmentStock(
	rawInput: unknown,
	picUser: AuthenticatedPicUser
): Promise<{ ok: true; name: string } | { ok: false; status: 400 | 404; message: string }> {
	const parsed = equipmentStockUpdateSchema.safeParse(rawInput);
	if (!parsed.success) {
		return {
			ok: false,
			status: 400,
			message: parsed.error.issues[0]?.message ?? 'Data stok tidak valid.'
		};
	}

	const input = parsed.data;
	const now = new Date();

	const updated = await db.transaction(async (tx) => {
		const [row] = await tx
			.update(equipment)
			.set({
				totalStock: input.totalStock,
				maintenanceStock: input.maintenanceStock,
				conditionStatus: input.conditionStatus,
				isActive: input.isActive,
				updatedAt: now
			})
			.where(eq(equipment.id, input.equipmentId))
			.returning();

		if (!row) return null;

		await tx.insert(auditLogs).values({
			requestId: null,
			eventType: 'INVENTORY_UPDATED',
			actorType: 'PIC',
			actorPicId: picUser.id,
			actorName: picUser.name,
			summary: `Pembaruan stok "${row.name}": total ${row.totalStock} unit, perbaikan ${row.maintenanceStock} unit, katalog ${row.isActive ? 'Aktif' : 'Nonaktif'}.`,
			metadata: {
				action: 'STOCK_UPDATE',
				equipmentId: row.id,
				totalStock: row.totalStock,
				maintenanceStock: row.maintenanceStock,
				isActive: row.isActive
			}
		});

		return row;
	});

	if (!updated) {
		return { ok: false, status: 404, message: 'Peralatan tidak ditemukan.' };
	}

	return { ok: true, name: updated.name };
}

export async function createLabHoliday(
	rawInput: unknown,
	picUser: AuthenticatedPicUser
): Promise<
	| { ok: true; id: string; holidayDate: string; name: string }
	| { ok: false; status: 400 | 409; message: string }
> {
	const parsed = createHolidayInputSchema.safeParse(rawInput);
	if (!parsed.success) {
		return {
			ok: false,
			status: 400,
			message: parsed.error.issues[0]?.message ?? 'Data hari libur tidak valid.'
		};
	}

	try {
		const created = await db.transaction(async (tx) => {
			const [row] = await tx
				.insert(labHolidays)
				.values({
					holidayDate: parsed.data.holidayDate,
					name: parsed.data.name,
					createdBy: picUser.id
				})
				.returning();

			await tx.insert(auditLogs).values({
				requestId: null,
				eventType: 'HOLIDAY_UPDATED',
				actorType: 'PIC',
				actorPicId: picUser.id,
				actorName: picUser.name,
				summary: `Menambahkan hari libur lab ${row.holidayDate}: ${row.name}.`,
				metadata: { action: 'CREATE_HOLIDAY', holidayId: row.id, holidayDate: row.holidayDate }
			});

			return row;
		});

		return {
			ok: true,
			id: created.id,
			holidayDate: created.holidayDate,
			name: created.name
		};
	} catch (err) {
		const pgErr = err as { code?: string };
		if (pgErr.code === '23505') {
			return {
				ok: false,
				status: 409,
				message: `Tanggal ${parsed.data.holidayDate} sudah terdaftar sebagai hari libur laboratorium.`
			};
		}
		throw err;
	}
}

export async function deleteLabHoliday(
	holidayId: string,
	picUser: AuthenticatedPicUser
): Promise<{ ok: true; holidayDate: string } | { ok: false; status: 400 | 404; message: string }> {
	const idCheck = z.string().uuid().safeParse(holidayId);
	if (!idCheck.success) {
		return { ok: false, status: 400, message: 'ID hari libur tidak valid.' };
	}

	const deleted = await db.transaction(async (tx) => {
		const [row] = await tx.delete(labHolidays).where(eq(labHolidays.id, idCheck.data)).returning();

		if (!row) return null;

		await tx.insert(auditLogs).values({
			requestId: null,
			eventType: 'HOLIDAY_UPDATED',
			actorType: 'PIC',
			actorPicId: picUser.id,
			actorName: picUser.name,
			summary: `Menghapus hari libur lab ${row.holidayDate}: ${row.name}.`,
			metadata: { action: 'DELETE_HOLIDAY', holidayId: row.id, holidayDate: row.holidayDate }
		});

		return row;
	});

	if (!deleted) {
		return { ok: false, status: 404, message: 'Data hari libur tidak ditemukan.' };
	}

	return { ok: true, holidayDate: deleted.holidayDate };
}
