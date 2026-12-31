import { error, fail } from '@sveltejs/kit';
import { eq } from 'drizzle-orm';
import QRCode from 'qrcode';
import { canBorrowerCancelStatus } from '#lib/domain/loan.ts';
import { db } from '#lib/server/db/index.ts';
import { loanRequests } from '#lib/server/db/schema.ts';
import { getBastPdfPath } from '#lib/server/services/handover.ts';
import {
	cancelLoanRequestByBorrower,
	issueStatusLookupMagicLinks
} from '#lib/server/services/loan-requests.ts';
import {
	BORROWER_ACCESS_COOKIE,
	hashToken,
	magicLinkRateLimiter,
	signQrPayload,
	verifyBorrowerAccessCookie
} from '#lib/server/services/tokens.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ params, cookies, url }) => {
	const code = params.code.trim().toUpperCase();
	const loan = await db.query.loanRequests.findFirst({
		where: eq(loanRequests.requestCode, code),
		with: {
			equipment: {
				with: {
					pic: {
						columns: {
							id: true,
							name: true,
							labName: true,
							email: true
						}
					}
				}
			},
			inspections: true
		}
	});

	if (!loan) {
		error(404, 'Kode permohonan peminjaman tidak ditemukan.', {
			code: 'REQUEST_NOT_FOUND'
		});
	}

	// Verify signed HTTP-only borrower session cookie before exposing personal data (AGENTS.md Section 5)
	const session = verifyBorrowerAccessCookie(cookies.get(BORROWER_ACCESS_COOKIE));
	const isAuthorized =
		session !== null && session.email.toLowerCase() === loan.borrowerEmail.toLowerCase();

	if (!isAuthorized) {
		return {
			authorized: false as const,
			requestCode: loan.requestCode
		};
	}

	// Generate scannable HMAC-SHA256 signed QR PNG when status is APPROVED, BORROWED, or OVERDUE
	const shouldRenderQr =
		loan.status === 'APPROVED' || loan.status === 'BORROWED' || loan.status === 'OVERDUE';

	let qrDataUrl: string | null = null;
	let qrTokenBadge: string | null = null;

	if (shouldRenderQr) {
		const nonce = (loan.qrTokenHash ?? hashToken(`${loan.id}:${loan.requestCode}`)).slice(0, 12);
		const signedPayload = signQrPayload({
			requestId: loan.id,
			requestCode: loan.requestCode,
			nonce
		});
		qrDataUrl = await QRCode.toDataURL(signedPayload, {
			width: 320,
			margin: 2,
			color: {
				dark: '#18181B',
				light: '#FFFFFF'
			}
		});
		qrTokenBadge = `QR-${loan.requestCode.slice(-4)}-${nonce.slice(0, 4).toUpperCase()}`;
	}

	const checkoutInspection = loan.inspections.find((ins) => ins.type === 'CHECKOUT') ?? null;
	const checkinInspection = loan.inspections.find((ins) => ins.type === 'CHECKIN') ?? null;
	const hasBast = Boolean(checkoutInspection || checkinInspection);

	return {
		authorized: true as const,
		justVerified: url.searchParams.get('verified') === '1',
		alreadyVerified: url.searchParams.get('alreadyVerified') === '1',
		loan: {
			id: loan.id,
			requestCode: loan.requestCode,
			status: loan.status,
			borrowerRole: loan.borrowerRole,
			borrowerName: loan.borrowerName,
			borrowerIdNumber: loan.borrowerIdNumber,
			borrowerEmail: loan.borrowerEmail,
			borrowerWhatsapp: loan.borrowerWhatsapp,
			quantity: loan.quantity,
			purpose: loan.purpose,
			pickupAt: loan.pickupAt.toISOString(),
			plannedReturnAt: loan.plannedReturnAt.toISOString(),
			effectiveDueAt: loan.effectiveDueAt.toISOString(),
			rejectionReason: loan.rejectionReason,
			createdAt: loan.createdAt.toISOString(),
			verifiedAt: loan.verifiedAt?.toISOString() ?? null,
			approvedAt: loan.approvedAt?.toISOString() ?? null,
			checkedOutAt: loan.checkedOutAt?.toISOString() ?? null,
			returnedAt: loan.returnedAt?.toISOString() ?? null,
			cancelledAt: loan.cancelledAt?.toISOString() ?? null,
			canCancel: canBorrowerCancelStatus(loan.status),
			hasBast,
			bastPdfUrl: hasBast ? getBastPdfPath(loan.requestCode) : null,
			equipment: {
				slug: loan.equipment.slug,
				sku: loan.equipment.sku,
				name: loan.equipment.name,
				category: loan.equipment.category,
				storageLocation: loan.equipment.storageLocation,
				imageUrl: loan.equipment.imageUrl,
				picName: loan.equipment.pic.name,
				labName: loan.equipment.pic.labName
			}
		},
		qrDataUrl,
		qrTokenBadge
	};
};

export const actions: Actions = {
	cancel: async ({ params, cookies }) => {
		const session = verifyBorrowerAccessCookie(cookies.get(BORROWER_ACCESS_COOKIE));
		if (!session) {
			return fail(401, {
				action: 'cancel',
				errorMessage: 'Sesi Magic Link Anda tidak valid atau sudah berakhir. Minta tautan baru.'
			});
		}

		const result = await cancelLoanRequestByBorrower({
			requestCode: params.code,
			borrowerEmail: session.email
		});

		if (!result.ok) {
			return fail(result.status, {
				action: 'cancel',
				code: result.code,
				errorMessage: result.message
			});
		}

		return {
			action: 'cancel',
			cancelled: true as const,
			requestCode: result.requestCode
		};
	},

	requestAccess: async ({ params, getClientAddress }) => {
		const clientIp = getClientAddress();
		const limit = magicLinkRateLimiter.check(`access:ip:${clientIp}:${params.code}`);
		if (!limit.allowed) {
			return fail(429, {
				action: 'requestAccess',
				errorMessage: 'Terlalu banyak permintaan akses. Coba lagi beberapa menit lagi.'
			});
		}

		const result = await issueStatusLookupMagicLinks(params.code);
		return {
			action: 'requestAccess',
			sent: true as const,
			maskedEmail: result.maskedEmail
		};
	}
};
