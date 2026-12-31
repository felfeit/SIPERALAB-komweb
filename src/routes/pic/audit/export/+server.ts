import { getTodayWibDateString } from '#lib/domain/calendar.ts';
import {
	queryImmutableAuditLogs,
	serializeAuditLogsToCsv
} from '#lib/server/services/audit-log.ts';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = async ({ url }) => {
	const result = await queryImmutableAuditLogs({
		q: url.searchParams.get('q'),
		eventType: url.searchParams.get('eventType'),
		from: url.searchParams.get('from'),
		to: url.searchParams.get('to'),
		unbounded: true
	});

	const csv = serializeAuditLogsToCsv(result.items);
	const filename = `siperalab-audit-log-${getTodayWibDateString()}.csv`;

	return new Response(csv, {
		status: 200,
		headers: {
			'Content-Type': 'text/csv; charset=utf-8',
			'Content-Disposition': `attachment; filename="${filename}"`,
			'Cache-Control': 'private, no-store'
		}
	});
};
