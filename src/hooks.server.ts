import { json, redirect } from '@sveltejs/kit';
import type { Handle } from '@sveltejs/kit/hooks';
import {
	PIC_SESSION_COOKIE,
	clearPicSessionCookie,
	isProtectedPicPath,
	validatePicSession
} from '#lib/server/services/pic-auth.ts';

export const handle: Handle = async ({ event, resolve }) => {
	const rawSessionToken = event.cookies.get(PIC_SESSION_COOKIE);

	if (rawSessionToken) {
		const validated = await validatePicSession(rawSessionToken);
		if (validated) {
			event.locals.picUser = validated.picUser;
			event.locals.picSessionId = validated.sessionId;
		} else {
			clearPicSessionCookie(event.cookies);
			event.locals.picUser = null;
			event.locals.picSessionId = null;
		}
	} else {
		event.locals.picUser = null;
		event.locals.picSessionId = null;
	}

	const { pathname, search } = event.url;

	// Redirect already-authenticated PIC visiting /pic/login straight to /pic/dashboard
	if (pathname === '/pic/login' && event.request.method === 'GET' && event.locals.picUser) {
		redirect(303, '/pic/dashboard');
	}

	// Redirect bare /pic to /pic/dashboard (or /pic/login if unauthenticated)
	if (pathname === '/pic' && event.request.method === 'GET') {
		redirect(303, event.locals.picUser ? '/pic/dashboard' : '/pic/login');
	}

	// Guard all protected /pic/* and /api/v1/pic/* routes (TRD-03 F1)
	if (isProtectedPicPath(pathname) && !event.locals.picUser) {
		if (pathname.startsWith('/api/')) {
			return json(
				{
					error: {
						code: 'UNAUTHORIZED',
						message: 'Sesi PIC tidak valid atau sudah berakhir. Silakan masuk kembali.'
					}
				},
				{ status: 401 }
			);
		}

		const nextPath = `${pathname}${search}`;
		const redirectTarget =
			nextPath && nextPath !== '/pic/dashboard'
				? `/pic/login?next=${encodeURIComponent(nextPath)}`
				: '/pic/login';
		redirect(303, redirectTarget);
	}

	return resolve(event);
};
