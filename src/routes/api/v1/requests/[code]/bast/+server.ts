import { json } from '@sveltejs/kit';
import { loadAndGenerateBastPdf } from '#lib/server/services/bast-pdf.ts';
import { BORROWER_ACCESS_COOKIE, verifyBorrowerAccessCookie } from '#lib/server/services/tokens.ts';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = async ({ params, locals, cookies }) => {
	const borrowerSession = verifyBorrowerAccessCookie(cookies.get(BORROWER_ACCESS_COOKIE));

	const result = await loadAndGenerateBastPdf({
		requestCode: params.code,
		picUser: locals.picUser,
		borrowerSession
	});

	if (!result.ok) {
		return json(
			{
				error: {
					code: result.code,
					message: result.message
				}
			},
			{ status: result.status }
		);
	}

	const filename = `BAST-${result.requestCode}.pdf`;
	return new Response(Buffer.from(result.pdfBytes), {
		status: 200,
		headers: {
			'Content-Type': 'application/pdf',
			'Content-Disposition': `inline; filename="${filename}"`,
			'Cache-Control': 'private, no-store'
		}
	});
};
