import { fail } from '@sveltejs/kit';
import { liftBorrowerPenalty, listBorrowerPenalties } from '#lib/server/services/penalties.ts';
import type { Actions, PageServerLoad } from './$types';

function getFormString(formData: FormData, key: string): string {
	const value = formData.get(key);
	return typeof value === 'string' ? value : '';
}

export const load: PageServerLoad = async () => {
	const data = await listBorrowerPenalties();
	return data;
};

export const actions: Actions = {
	lift: async ({ request, locals }) => {
		if (!locals.picUser) {
			return fail(401, { errorMessage: 'Sesi PIC tidak valid.' });
		}

		const formData = await request.formData();
		const penaltyId = getFormString(formData, 'penaltyId').trim();
		const reason = getFormString(formData, 'reason').trim();

		const result = await liftBorrowerPenalty({
			penaltyId,
			reason,
			picUser: locals.picUser
		});

		if (!result.ok) {
			return fail(result.status, {
				errorMessage: result.message,
				failedPenaltyId: penaltyId,
				failedReason: reason
			});
		}

		return {
			lifted: true as const,
			borrowerIdNumber: result.borrowerIdNumber
		};
	}
};
