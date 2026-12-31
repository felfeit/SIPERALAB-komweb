import { auditEventTypeEnum } from '#lib/server/db/schema.ts';
import { queryImmutableAuditLogs } from '#lib/server/services/audit-log.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ url }) => {
	const result = await queryImmutableAuditLogs({
		q: url.searchParams.get('q'),
		eventType: url.searchParams.get('eventType'),
		from: url.searchParams.get('from'),
		to: url.searchParams.get('to'),
		page: url.searchParams.get('page'),
		pageSize: 10
	});

	return {
		...result,
		eventTypes: auditEventTypeEnum.enumValues
	};
};
