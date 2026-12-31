import { fail, redirect } from '@sveltejs/kit';
import {
	authenticatePicCredentials,
	createPicSession,
	getDemoPicAccount,
	picLoginSchema,
	setPicSessionCookie
} from '#lib/server/services/pic-auth.ts';
import type { Actions, PageServerLoad } from './$types';

function getSafeNextPath(rawNext: string | null): string {
	if (!rawNext || !rawNext.startsWith('/pic/') || rawNext.startsWith('/pic/login')) {
		return '/pic/dashboard';
	}
	return rawNext;
}

export const load: PageServerLoad = async ({ url }) => {
	const demoUser = await getDemoPicAccount();
	return {
		nextPath: getSafeNextPath(url.searchParams.get('next')),
		demoAvailable: demoUser !== null,
		demoEmail: demoUser?.email ?? null
	};
};

export const actions: Actions = {
	login: async ({ request, cookies, url }) => {
		const formData = await request.formData();
		const rawEmail = formData.get('email');
		const rawPassword = formData.get('password');
		const rawNext = formData.get('next');

		const email = typeof rawEmail === 'string' ? rawEmail.trim() : '';
		const password = typeof rawPassword === 'string' ? rawPassword : '';
		const nextPath = getSafeNextPath(typeof rawNext === 'string' ? rawNext : null);

		const parsed = picLoginSchema.safeParse({ email, password });
		if (!parsed.success) {
			return fail(400, {
				email,
				errorMessage: parsed.error.issues[0]?.message ?? 'Email atau kata sandi tidak valid.'
			});
		}

		const picUser = await authenticatePicCredentials(parsed.data.email, parsed.data.password);
		if (!picUser) {
			return fail(401, {
				email,
				errorMessage: 'Email institusi atau kata sandi PIC salah. Periksa kembali kredensial Anda.'
			});
		}

		const session = await createPicSession(picUser.id);
		setPicSessionCookie(cookies, session.rawToken, session.expiresAt, url.protocol === 'https:');

		redirect(303, nextPath);
	},

	demoLogin: async ({ request, cookies, url }) => {
		const formData = await request.formData();
		const rawNext = formData.get('next');
		const nextPath = getSafeNextPath(typeof rawNext === 'string' ? rawNext : null);

		const demoUser = await getDemoPicAccount();
		if (!demoUser) {
			return fail(503, {
				email: '',
				errorMessage:
					'Akun Demo PIC belum tersedia di database. Jalankan npm run db:seed terlebih dahulu.'
			});
		}

		const session = await createPicSession(demoUser.id);
		setPicSessionCookie(cookies, session.rawToken, session.expiresAt, url.protocol === 'https:');

		redirect(303, nextPath);
	}
};
