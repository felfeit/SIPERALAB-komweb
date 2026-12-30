import { WIB_TIMEZONE } from '#lib/domain/calendar.ts';
import type { BorrowerRole, LoanStatus } from '#lib/server/db/schema.ts';

export const BORROWER_ROLES: readonly { value: BorrowerRole; label: string }[] = [
	{ value: 'STUDENT', label: 'Mahasiswa' },
	{ value: 'LECTURER', label: 'Dosen' },
	{ value: 'STAFF', label: 'Staff / Asisten' }
] as const;

export const BORROWER_ROLE_LABELS: Record<BorrowerRole, string> = {
	STUDENT: 'Mahasiswa',
	LECTURER: 'Dosen',
	STAFF: 'Staff / Asisten'
};

export type LoanStatusTone = 'success' | 'warning' | 'danger' | 'info' | 'neutral';

export const LOAN_STATUS_META: Record<
	LoanStatus,
	{ label: string; shortLabel: string; tone: LoanStatusTone }
> = {
	PENDING_VERIFICATION: {
		label: 'Menunggu Verifikasi Email',
		shortLabel: 'Perlu Verifikasi',
		tone: 'warning'
	},
	PENDING_APPROVAL: {
		label: 'Menunggu Persetujuan PIC',
		shortLabel: 'Menunggu Review',
		tone: 'warning'
	},
	APPROVED: {
		label: 'Disetujui - Siap Diambil',
		shortLabel: 'Disetujui',
		tone: 'success'
	},
	BORROWED: {
		label: 'Sedang Dipinjam',
		shortLabel: 'Dipinjam',
		tone: 'info'
	},
	OVERDUE: {
		label: 'Terlambat Dikembalikan',
		shortLabel: 'Terlambat',
		tone: 'danger'
	},
	RETURNED: {
		label: 'Dikembalikan',
		shortLabel: 'Selesai',
		tone: 'success'
	},
	REJECTED: {
		label: 'Ditolak oleh PIC',
		shortLabel: 'Ditolak',
		tone: 'danger'
	},
	CANCELLED: {
		label: 'Dibatalkan Peminjam',
		shortLabel: 'Dibatalkan',
		tone: 'neutral'
	},
	EXPIRED: {
		label: 'Kedaluwarsa',
		shortLabel: 'Kedaluwarsa',
		tone: 'neutral'
	}
};

export const CANCELLABLE_LOAN_STATUSES: readonly LoanStatus[] = [
	'PENDING_VERIFICATION',
	'PENDING_APPROVAL',
	'APPROVED'
] as const;

export function canBorrowerCancelStatus(status: LoanStatus): boolean {
	return CANCELLABLE_LOAN_STATUSES.includes(status);
}

/**
 * Format a UTC Date into Indonesian WIB date + time string, e.g. "16 Apr 2026, 08:30 WIB".
 */
export function formatWibDateTime(
	date: Date | string,
	options: { includeDayName?: boolean; shortMonth?: boolean } = {}
): string {
	const d = typeof date === 'string' ? new Date(date) : date;
	const dateFmt = new Intl.DateTimeFormat('id-ID', {
		timeZone: WIB_TIMEZONE,
		weekday: options.includeDayName ? 'long' : undefined,
		day: 'numeric',
		month: options.shortMonth ? 'short' : 'long',
		year: 'numeric'
	}).format(d);

	const timeFmt = new Intl.DateTimeFormat('id-ID', {
		timeZone: WIB_TIMEZONE,
		hour: '2-digit',
		minute: '2-digit',
		hour12: false
	})
		.format(d)
		.replace('.', ':');

	return `${dateFmt}, ${timeFmt} WIB`;
}

/**
 * Format short WIB date + time for stepper subtitles, e.g. "15 Apr, 10:15".
 */
export function formatWibShortStamp(date: Date | string): string {
	const d = typeof date === 'string' ? new Date(date) : date;
	const dateFmt = new Intl.DateTimeFormat('id-ID', {
		timeZone: WIB_TIMEZONE,
		day: 'numeric',
		month: 'short'
	}).format(d);

	const timeFmt = new Intl.DateTimeFormat('id-ID', {
		timeZone: WIB_TIMEZONE,
		hour: '2-digit',
		minute: '2-digit',
		hour12: false
	})
		.format(d)
		.replace('.', ':');

	return `${dateFmt}, ${timeFmt}`;
}
