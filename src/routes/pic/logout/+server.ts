import { redirect } from '@sveltejs/kit';
import { clearPicSessionCookie, invalidatePicSession } from '#lib/server/services/pic-auth.ts';
import type { RequestHandler } from './$types';

export const POST: RequestHandler = async ({ locals, cookies }) => {
	if (locals.picSessionId) {
		await invalidatePicSession(locals.picSessionId);
	}
	clearPicSessionCookie(cookies);
	redirect(303, '/pic/login');
};
