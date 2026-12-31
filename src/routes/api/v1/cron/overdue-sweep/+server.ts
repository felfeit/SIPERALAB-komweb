import { json } from '@sveltejs/kit';
import { CRON_SECRET } from '$app/env/private';
import { runOverdueSweep, verifyCronBearerToken } from '#lib/server/services/overdue-cron.ts';
import type { RequestHandler } from './$types';

export const POST: RequestHandler = async ({ request }) => {
	const authHeader = request.headers.get('authorization');

	if (!verifyCronBearerToken(authHeader, CRON_SECRET)) {
		return json(
			{
				error: {
					code: 'UNAUTHORIZED_CRON',
					message: 'Header Authorization Bearer CRON_SECRET tidak valid atau tidak ditemukan.'
				}
			},
			{ status: 401 }
		);
	}

	const summary = await runOverdueSweep({ triggeredBy: 'System Cron' });

	return json(summary, { status: 200 });
};
