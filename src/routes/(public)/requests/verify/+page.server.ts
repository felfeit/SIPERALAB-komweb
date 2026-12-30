import { fail, redirect } from '@sveltejs/kit';
import {
	consumeMagicLinkToken,
	issueStatusLookupMagicLinks,
	statusLookupInputSchema
} from '#lib/server/services/loan-requests.ts';
import {
	BORROWER_ACCESS_COOKIE,
	STATUS_TOKEN_TTL_MS,
	magicLinkRateLimiter,
	signBorrowerAccessCookie
} from '#lib/server/services/tokens.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ url, cookies }) => {
	const rawToken = url.searchParams.get('token') ?? '';
	if (!rawToken) {
		return {
			status: 'error' as const,
			code: 'TOKEN_INVALID' as const,
			message: 'Token verifikasi tidak ditemukan pada tautan. Silakan minta Magic Link baru.',
			requestCode: null as string | null
		};
	}

	const result = await consumeMagicLinkToken(rawToken);
	if (!result.ok) {
		return {
			status: 'error' as const,
			code: result.code,
			message: result.message,
			requestCode: result.requestCode ?? null
		};
	}

	// Set HTTP-only HMAC-signed borrower access cookie (24h TTL)
	const cookieVal = signBorrowerAccessCookie({
		email: result.borrowerEmail.toLowerCase(),
		exp: Date.now() + STATUS_TOKEN_TTL_MS
	});

	cookies.set(BORROWER_ACCESS_COOKIE, cookieVal, {
		path: '/',
		httpOnly: true,
		sameSite: 'lax',
		secure: url.protocol === 'https:',
		maxAge: Math.floor(STATUS_TOKEN_TTL_MS / 1000)
	});

	const queryFlag =
		result.purpose === 'VERIFY_REQUEST'
			? result.alreadyVerified
				? '?alreadyVerified=1'
				: '?verified=1'
			: '';

	redirect(303, `/requests/${encodeURIComponent(result.requestCode)}${queryFlag}`);
};

export const actions: Actions = {
	resend: async ({ request, getClientAddress }) => {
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
		const ipLimit = magicLinkRateLimiter.check(`resend:ip:${clientIp}`);
		if (!ipLimit.allowed) {
			return fail(429, {
				identifier,
				errorMessage: 'Terlalu banyak permintaan kirim ulang. Coba lagi dalam beberapa menit.'
			});
		}

		const result = await issueStatusLookupMagicLinks(parsed.data.identifier);
		return {
			success: true as const,
			maskedEmail: result.maskedEmail,
			emailSent: result.emailSent
		};
	}
};
