import { fail } from '@sveltejs/kit';
import { asc, inArray } from 'drizzle-orm';
import { db } from '#lib/server/db/index.ts';
import { loanRequests, type InspectionChecklistItem } from '#lib/server/db/schema.ts';
import {
	confirmHandoverInspection,
	verifyHandoverScan,
	type VerifyHandoverResult
} from '#lib/server/services/handover.ts';
import type { Actions, PageServerLoad } from './$types';

function getStr(fd: FormData, key: string, fallback = ''): string {
	const val = fd.get(key);
	return typeof val === 'string' ? val : fallback;
}

export const load: PageServerLoad = async ({ url }) => {
	const codeParam = url.searchParams.get('code')?.trim() ?? '';

	const [readyLoans, initialScan] = await Promise.all([
		db.query.loanRequests.findMany({
			where: inArray(loanRequests.status, ['APPROVED', 'BORROWED', 'OVERDUE']),
			orderBy: [asc(loanRequests.pickupAt)],
			limit: 12,
			with: {
				equipment: {
					columns: {
						name: true,
						sku: true
					}
				}
			}
		}),
		codeParam ? verifyHandoverScan(codeParam) : Promise.resolve<VerifyHandoverResult | null>(null)
	]);

	return {
		initialCode: codeParam,
		initialScan,
		readyQueue: readyLoans.map((loan) => ({
			requestCode: loan.requestCode,
			status: loan.status,
			borrowerName: loan.borrowerName,
			equipmentName: loan.equipment.name,
			quantity: loan.quantity,
			expectedAction: loan.status === 'APPROVED' ? ('CHECKOUT' as const) : ('CHECKIN' as const)
		}))
	};
};

export const actions: Actions = {
	verify: async ({ request, locals }) => {
		if (!locals.picUser) {
			return fail(401, { action: 'verify' as const, errorMessage: 'Sesi PIC tidak valid.' });
		}

		const fd = await request.formData();
		const token = getStr(fd, 'token').trim();
		const scanResult = await verifyHandoverScan(token);

		if (!scanResult.ok) {
			return fail(scanResult.status, {
				action: 'verify' as const,
				token,
				code: scanResult.code,
				errorMessage: scanResult.message,
				loan: scanResult.loan ?? null
			});
		}

		return {
			action: 'verify' as const,
			verified: true as const,
			token,
			handoverAction: scanResult.action,
			verificationMode: scanResult.verificationMode,
			loan: scanResult.loan
		};
	},

	confirm: async ({ request, locals }) => {
		if (!locals.picUser) {
			return fail(401, { action: 'confirm' as const, errorMessage: 'Sesi PIC tidak valid.' });
		}

		const fd = await request.formData();
		const requestId = getStr(fd, 'requestId');
		const handoverAction = getStr(fd, 'handoverAction');
		const conditionRating = getStr(fd, 'conditionRating', 'EXCELLENT');
		const notes = getStr(fd, 'notes');
		const rawChecklistJson = getStr(fd, 'checklistJson', '[]');

		let checklist: InspectionChecklistItem[] = [];
		try {
			const parsedJson: unknown = JSON.parse(rawChecklistJson);
			if (Array.isArray(parsedJson)) {
				checklist = parsedJson as InspectionChecklistItem[];
			}
		} catch {
			return fail(400, {
				action: 'confirm' as const,
				errorMessage: 'Format checklist inspeksi tidak valid.'
			});
		}

		const result = await confirmHandoverInspection(
			{
				requestId,
				action: handoverAction,
				conditionRating,
				notes,
				checklist
			},
			locals.picUser
		);

		if (!result.ok) {
			return fail(result.status, {
				action: 'confirm' as const,
				code: result.code,
				errorMessage: result.message
			});
		}

		return {
			action: 'confirm' as const,
			confirmed: true as const,
			handoverAction: result.action,
			requestCode: result.requestCode,
			newStatus: result.newStatus,
			bastPdfUrl: result.bastPdfUrl,
			wasLate: result.wasLate,
			daysLate: result.daysLate,
			penaltyApplied: result.penaltyApplied,
			penaltyBlockedUntilDisplay: result.penaltyBlockedUntilDisplay,
			emailSent: result.emailSent
		};
	}
};
