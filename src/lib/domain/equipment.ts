import type { EquipmentCategory, EquipmentCondition } from '#lib/server/db/schema.ts';

export interface CategoryMeta {
	value: EquipmentCategory;
	label: string;
	shortLabel: string;
}

export const EQUIPMENT_CATEGORIES: readonly CategoryMeta[] = [
	{
		value: 'COMPUTING_LAPTOP',
		label: 'Komputasi & Laptop',
		shortLabel: 'Komputasi'
	},
	{
		value: 'CAMERA_MULTIMEDIA',
		label: 'Kamera & Multimedia',
		shortLabel: 'Kamera'
	},
	{
		value: 'AUDIO_VISUAL',
		label: 'Audio & Visual',
		shortLabel: 'Audio & Visual'
	},
	{
		value: 'NETWORKING_IOT',
		label: 'Jaringan & IoT',
		shortLabel: 'Jaringan & IoT'
	},
	{
		value: 'STUDIO_ACCESSORIES',
		label: 'Aksesori Studio',
		shortLabel: 'Aksesori Studio'
	},
	{
		value: 'MEASUREMENT_TOOLS',
		label: 'Alat Ukur',
		shortLabel: 'Alat Ukur'
	}
] as const;

export const CATEGORY_LABELS: Record<EquipmentCategory, string> = {
	COMPUTING_LAPTOP: 'Komputasi & Laptop',
	CAMERA_MULTIMEDIA: 'Kamera & Multimedia',
	AUDIO_VISUAL: 'Audio & Visual',
	NETWORKING_IOT: 'Jaringan & IoT',
	STUDIO_ACCESSORIES: 'Aksesori Studio',
	MEASUREMENT_TOOLS: 'Alat Ukur'
};

export const CONDITION_LABELS: Record<EquipmentCondition, string> = {
	EXCELLENT: 'Sangat Baik',
	GOOD: 'Baik',
	FAIR: 'Cukup',
	UNDER_MAINTENANCE: 'Dalam Perbaikan'
};

export type AvailabilityBadgeStatus = 'available' | 'limited' | 'full';

export interface AvailabilityBadgeInfo {
	status: AvailabilityBadgeStatus;
	label: string;
	shortLabel: string;
}

/**
 * Derive catalog availability badge status from remaining free units.
 * - >= 3 units: available (green)
 * - 1..2 units: limited (amber)
 * - 0 units: full (red)
 */
export function getAvailabilityBadge(availableUnits: number): AvailabilityBadgeInfo {
	if (availableUnits <= 0) {
		return {
			status: 'full',
			label: 'Penuh Dipinjam',
			shortLabel: 'Penuh'
		};
	}

	if (availableUnits <= 2) {
		return {
			status: 'limited',
			label: `Terbatas (${availableUnits})`,
			shortLabel: `${availableUnits} unit`
		};
	}

	return {
		status: 'available',
		label: `Tersedia (${availableUnits})`,
		shortLabel: `${availableUnits} unit`
	};
}
