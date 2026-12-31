import { getPicSidebarCounts } from '#lib/server/services/pic-triage.ts';
import type { LayoutServerLoad } from './$types';

export const load: LayoutServerLoad = async ({ locals }) => {
	if (!locals.picUser) {
		return {
			picUser: null,
			sidebarCounts: {
				pendingCount: 0,
				activeCount: 0
			}
		};
	}

	const sidebarCounts = await getPicSidebarCounts();

	return {
		picUser: locals.picUser,
		sidebarCounts
	};
};
