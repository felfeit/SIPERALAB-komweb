import { desc, inArray } from 'drizzle-orm';
import { z } from 'zod';
import { WIB_TIMEZONE, parseDateString, toWibDateString } from '#lib/domain/calendar.ts';
import { db } from '#lib/server/db/index.ts';
import {
	auditEventTypeEnum,
	auditLogs,
	handoverInspections,
	type AuditActorType,
	type AuditEventType
} from '#lib/server/db/schema.ts';
import { getBastPdfPath } from '#lib/server/services/handover.ts';

export const auditFilterSchema = z.object({
	q: z.string().trim().max(120).optional().default(''),
	eventType: z
		.union([z.enum(auditEventTypeEnum.enumValues), z.literal(''), z.literal('all')])
		.optional()
		.default(''),
	from: z.string().trim().optional().default(''),
	to: z.string().trim().optional().default(''),
	page: z.coerce.number().int().min(1).catch(1)
});

export interface AuditLogViewRow {
	id: string;
	createdAtIso: string;
	createdAtWibDisplay: string;
	requestCode: string | null;
	borrowerIdNumber: string | null;
	eventType: AuditEventType;
	actorType: AuditActorType;
	actorName: string;
	summary: string;
	bastPdfUrl: string | null;
}

/**
 * Format timestamp with seconds in Asia/Jakarta (WIB), e.g. "16 Apr 2026, 09:12:04".
 */
export function formatAuditTimestampWib(date: Date): string {
	const datePart = new Intl.DateTimeFormat('id-ID', {
		timeZone: WIB_TIMEZONE,
		day: '2-digit',
		month: 'short',
		year: 'numeric'
	}).format(date);

	const timePart = new Intl.DateTimeFormat('id-ID', {
		timeZone: WIB_TIMEZONE,
		hour: '2-digit',
		minute: '2-digit',
		second: '2-digit',
		hour12: false
	})
		.format(date)
		.replaceAll('.', ':');

	return `${datePart}, ${timePart}`;
}

/**
 * Read-only append-only query for `audit_logs` (TRD-04 N2: SELECT only, no UPDATE/DELETE).
 */
export async function queryImmutableAuditLogs(rawParams: {
	q?: string | null;
	eventType?: string | null;
	from?: string | null;
	to?: string | null;
	page?: string | number | null;
	pageSize?: number;
	unbounded?: boolean;
}) {
	const parsed = auditFilterSchema.safeParse({
		q: rawParams.q ?? '',
		eventType: rawParams.eventType ?? '',
		from: rawParams.from ?? '',
		to: rawParams.to ?? '',
		page: rawParams.page ?? 1
	});

	const filters = parsed.success
		? parsed.data
		: { q: '', eventType: '' as const, from: '', to: '', page: 1 };

	const validFrom = parseDateString(filters.from) ? filters.from : '';
	const validTo = parseDateString(filters.to) ? filters.to : '';
	const activeEventType: AuditEventType | '' =
		filters.eventType && filters.eventType !== 'all' ? filters.eventType : '';

	const allRows = await db.query.auditLogs.findMany({
		orderBy: [desc(auditLogs.createdAt)],
		limit: rawParams.unbounded ? 5000 : 1000,
		with: {
			loanRequest: {
				columns: {
					id: true,
					requestCode: true,
					borrowerIdNumber: true,
					borrowerName: true
				}
			}
		}
	});

	// Identify which request IDs actually have handover inspections (so BAST PDF button only appears when ready)
	const requestIds = Array.from(
		new Set(
			allRows
				.map((r) => r.requestId)
				.filter((id): id is string => typeof id === 'string' && id.length > 0)
		)
	);

	const bastReadyRequestIds = new Set<string>();
	if (requestIds.length > 0) {
		const inspectionRows = await db
			.select({ requestId: handoverInspections.requestId })
			.from(handoverInspections)
			.where(inArray(handoverInspections.requestId, requestIds));
		for (const ins of inspectionRows) {
			bastReadyRequestIds.add(ins.requestId);
		}
	}

	const keyword = filters.q.replace(/^#/, '').toLowerCase();

	const filtered = allRows.filter((row) => {
		if (activeEventType && row.eventType !== activeEventType) {
			return false;
		}

		const dateWib = toWibDateString(row.createdAt);
		if (validFrom && dateWib < validFrom) return false;
		if (validTo && dateWib > validTo) return false;

		if (!keyword) return true;
		const reqCode = row.loanRequest?.requestCode ?? '';
		const borrowerId = row.loanRequest?.borrowerIdNumber ?? '';
		const borrowerName = row.loanRequest?.borrowerName ?? '';
		const haystack =
			`${reqCode} ${borrowerId} ${borrowerName} ${row.actorName} ${row.summary} ${row.eventType}`.toLowerCase();
		return haystack.includes(keyword);
	});

	const toViewRow = (row: (typeof filtered)[number]): AuditLogViewRow => {
		const reqCode = row.loanRequest?.requestCode ?? null;
		const hasBast =
			Boolean(row.requestId && reqCode && bastReadyRequestIds.has(row.requestId)) &&
			(row.eventType === 'CHECKOUT_BAST' ||
				row.eventType === 'CHECKIN_BAST' ||
				row.eventType === 'RETURNED');

		return {
			id: row.id,
			createdAtIso: row.createdAt.toISOString(),
			createdAtWibDisplay: formatAuditTimestampWib(row.createdAt),
			requestCode: reqCode,
			borrowerIdNumber: row.loanRequest?.borrowerIdNumber ?? null,
			eventType: row.eventType,
			actorType: row.actorType,
			actorName: row.actorName,
			summary: row.summary,
			bastPdfUrl: hasBast && reqCode ? getBastPdfPath(reqCode) : null
		};
	};

	const totalItems = filtered.length;
	const pageSize = rawParams.pageSize ?? 10;

	if (rawParams.unbounded) {
		return {
			filters: { q: filters.q, eventType: activeEventType, from: validFrom, to: validTo },
			items: filtered.map(toViewRow),
			pagination: {
				page: 1,
				pageSize: totalItems || 1,
				totalItems,
				totalPages: 1,
				showingFrom: totalItems === 0 ? 0 : 1,
				showingTo: totalItems
			}
		};
	}

	const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
	const currentPage = Math.min(filters.page, totalPages);
	const startIndex = (currentPage - 1) * pageSize;
	const pagedItems = filtered.slice(startIndex, startIndex + pageSize).map(toViewRow);

	return {
		filters: {
			q: filters.q,
			eventType: activeEventType,
			from: validFrom,
			to: validTo
		},
		items: pagedItems,
		pagination: {
			page: currentPage,
			pageSize,
			totalItems,
			totalPages,
			showingFrom: totalItems === 0 ? 0 : startIndex + 1,
			showingTo: Math.min(startIndex + pageSize, totalItems)
		}
	};
}

/**
 * Safely escape a cell for RFC 4180 CSV export while neutralizing spreadsheet formula injection.
 */
export function escapeCsvCell(value: string): string {
	const trimmed = value.replace(/\r?\n/g, ' ');
	const safe = /^[=+\-@\t\r]/.test(trimmed) ? `'${trimmed}` : trimmed;
	if (safe.includes(',') || safe.includes('"') || safe.includes('\n')) {
		return `"${safe.replaceAll('"', '""')}"`;
	}
	return safe;
}

/**
 * Serialize audit log rows into a UTF-8 CSV string with BOM for Excel compatibility.
 */
export function serializeAuditLogsToCsv(rows: readonly AuditLogViewRow[]): string {
	const header = [
		'Waktu (WIB)',
		'Kode Transaksi',
		'Aksi / Event',
		'Tipe Aktor',
		'Aktor',
		'NIM/NIP Peminjam',
		'Ringkasan Perubahan'
	];

	const lines = [header.map(escapeCsvCell).join(',')];

	for (const row of rows) {
		lines.push(
			[
				row.createdAtWibDisplay,
				row.requestCode ? `#${row.requestCode}` : '-',
				row.eventType,
				row.actorType,
				row.actorName,
				row.borrowerIdNumber ?? '-',
				row.summary
			]
				.map(escapeCsvCell)
				.join(',')
		);
	}

	return `\uFEFF${lines.join('\r\n')}\r\n`;
}
