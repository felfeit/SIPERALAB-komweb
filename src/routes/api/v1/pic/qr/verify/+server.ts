import { json } from '@sveltejs/kit';
import { z } from 'zod';
import { verifyHandoverScan } from '#lib/server/services/handover.ts';
import type { RequestHandler } from './$types';

const bodySchema = z.object({
	token: z.string().trim().min(1, 'Token QR atau kode transaksi wajib diisi.')
});

export const POST: RequestHandler = async ({ request, locals }) => {
	if (!locals.picUser) {
		return json(
			{
				error: {
					code: 'UNAUTHORIZED',
					message: 'Sesi PIC tidak valid.'
				}
			},
			{ status: 401 }
		);
	}

	let rawBody: unknown;
	try {
		rawBody = await request.json();
	} catch {
		return json(
			{
				error: {
					code: 'INVALID_JSON',
					message: 'Body permintaan harus berupa JSON yang valid.'
				}
			},
			{ status: 400 }
		);
	}

	const parsed = bodySchema.safeParse(rawBody);
	if (!parsed.success) {
		return json(
			{
				error: {
					code: 'INVALID_QR_SIGNATURE',
					message: parsed.error.issues[0]?.message ?? 'Token QR tidak valid.'
				}
			},
			{ status: 400 }
		);
	}

	const result = await verifyHandoverScan(parsed.data.token);
	if (!result.ok) {
		return json(
			{
				error: {
					code: result.code,
					message: result.message
				},
				loan: result.loan ?? null
			},
			{ status: result.status }
		);
	}

	return json({
		action: result.action,
		verificationMode: result.verificationMode,
		loan: result.loan
	});
};
