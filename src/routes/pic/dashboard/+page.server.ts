import { fail } from '@sveltejs/kit';
import { getOperatingHoursForDate } from '#lib/domain/calendar.ts';
import {
	getPicDashboardData,
	sendBorrowerManualReminder
} from '#lib/server/services/pic-triage.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async () => {
	const dashboard = await getPicDashboardData();
	const todayHours = getOperatingHoursForDate(dashboard.todayWib);

	return {
		...dashboard,
		todayCloseLabel: todayHours.closeTime
			? `Batas terima ${todayHours.closeTime} WIB`
			: 'Loket tutup hari ini'
	};
};

export const actions: Actions = {
	sendReminder: async ({ request, locals }) => {
		if (!locals.picUser) {
			return fail(401, { errorMessage: 'Sesi PIC tidak valid.' });
		}

		const formData = await request.formData();
		const rawId = formData.get('requestId');
		const requestId = typeof rawId === 'string' ? rawId : '';

		const result = await sendBorrowerManualReminder({
			requestId,
			picUser: locals.picUser
		});

		if (!result.ok) {
			return fail(result.status, { errorMessage: result.message });
		}

		return {
			reminderSent: true as const,
			requestCode: result.requestCode,
			maskedEmail: result.maskedEmail
		};
	}
};
