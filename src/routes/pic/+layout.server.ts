import { countActivePenalties } from '#lib/server/services/penalties.ts';
import { getPicSidebarCounts } from '#lib/server/services/pic-triage.ts';
import type { LayoutServerLoad } from './$types';

export const load: LayoutServerLoad = async ({ locals }) => {
	if (!locals.picUser) {
		return {
			picUser: null,
			sidebarCounts: {
				pendingCount: 0,
				activeCount: 0,
				activePenaltyCount: 0
			}
		};
	}

	const [counts, activePenaltyCount] = await Promise.all([
		getPicSidebarCounts(),
		countActivePenalties()
	]);

	return {
		picUser: locals.picUser,
		sidebarCounts: {
			...counts,
			activePenaltyCount
		}
	};
};
