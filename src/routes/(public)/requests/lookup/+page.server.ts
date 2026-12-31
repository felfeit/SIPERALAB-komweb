import { fail } from '@sveltejs/kit';
import {
	issueStatusLookupMagicLinks,
	statusLookupInputSchema
} from '#lib/server/services/loan-requests.ts';
import { magicLinkRateLimiter } from '#lib/server/services/tokens.ts';
import type { Actions } from './$types';

export const actions: Actions = {
	lookup: async ({ request, getClientAddress }) => {
		const formData = await request.formData();
		const rawIdentifier = formData.get('identifier');
		const identifier = typeof rawIdentifier === 'string' ? rawIdentifier.trim() : '';

		const parsed = statusLookupInputSchema.safeParse({ identifier });
		if (!parsed.success) {
			return fail(400, {
				identifier,
				errorMessage:
					parsed.error.flatten().fieldErrors.identifier?.[0] ??
					'Masukkan email institusi atau kode pengajuan yang valid.'
			});
		}

		const clientIp = getClientAddress();
		const ipLimit = magicLinkRateLimiter.check(`lookup:ip:${clientIp}`);
		const idLimit = magicLinkRateLimiter.check(`lookup:id:${identifier.toLowerCase()}`);

		if (!ipLimit.allowed || !idLimit.allowed) {
			const waitSeconds = Math.max(ipLimit.retryAfterSeconds, idLimit.retryAfterSeconds);
			const waitMinutes = Math.max(1, Math.ceil(waitSeconds / 60));
			return fail(429, {
				identifier,
				errorMessage: `Terlalu banyak permintaan Magic Link. Coba lagi dalam ${waitMinutes} menit.`
			});
		}

		const result = await issueStatusLookupMagicLinks(parsed.data.identifier);

		return {
			success: true as const,
			identifier,
			maskedEmail: result.maskedEmail,
			matchedCount: result.matchedCount,
			emailSent: result.emailSent
		};
	}
};
