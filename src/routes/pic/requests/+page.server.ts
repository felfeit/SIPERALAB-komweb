import { fail } from '@sveltejs/kit';
import { and, desc, eq, gt, isNull, or } from 'drizzle-orm';
import { z } from 'zod';
import { toWibDateString } from '#lib/domain/calendar.ts';
import { db } from '#lib/server/db/index.ts';
import {
	borrowerPenalties,
	equipmentCategoryEnum,
	loanRequests,
	type EquipmentCategory,
	type LoanStatus
} from '#lib/server/db/schema.ts';
import { getEquipmentAvailabilityForRange } from '#lib/server/services/availability.ts';
import {
	approveLoanRequest,
	buildWhatsAppDeepLink,
	rejectLoanRequest,
	sendBorrowerManualReminder
} from '#lib/server/services/pic-triage.ts';
import type { Actions, PageServerLoad } from './$types';

const TAB_STATUS_MAP: Record<string, readonly LoanStatus[]> = {
	pending: ['PENDING_APPROVAL'],
	approved: ['APPROVED'],
	borrowed: ['BORROWED'],
	overdue: ['OVERDUE'],
	completed: ['RETURNED', 'REJECTED', 'CANCELLED', 'EXPIRED']
};

const querySchema = z.object({
	tab: z.enum(['pending', 'approved', 'borrowed', 'overdue', 'completed']).catch('pending'),
	q: z.string().trim().max(120).optional().default(''),
	category: z
		.union([z.enum(equipmentCategoryEnum.enumValues), z.literal(''), z.literal('all')])
		.optional()
		.default(''),
	inspect: z.string().trim().max(40).optional().default('')
});

export const load: PageServerLoad = async ({ url }) => {
	const parsed = querySchema.safeParse({
		tab: url.searchParams.get('tab') ?? 'pending',
		q: url.searchParams.get('q') ?? '',
		category: url.searchParams.get('category') ?? '',
		inspect: url.searchParams.get('inspect') ?? ''
	});

	const filters = parsed.success
		? parsed.data
		: { tab: 'pending' as const, q: '', category: '' as const, inspect: '' };

	const activeCategory: EquipmentCategory | '' =
		filters.category && filters.category !== 'all' ? filters.category : '';

	const allLoans = await db.query.loanRequests.findMany({
		orderBy: [desc(loanRequests.createdAt)],
		with: {
			equipment: {
				with: {
					pic: {
						columns: { name: true, labName: true }
					}
				}
			}
		}
	});

	// Compute tab counts across all loans
	const tabCounts = {
		pending: allLoans.filter((l) => TAB_STATUS_MAP.pending.includes(l.status)).length,
		approved: allLoans.filter((l) => TAB_STATUS_MAP.approved.includes(l.status)).length,
		borrowed: allLoans.filter((l) => TAB_STATUS_MAP.borrowed.includes(l.status)).length,
		overdue: allLoans.filter((l) => TAB_STATUS_MAP.overdue.includes(l.status)).length,
		completed: allLoans.filter((l) => TAB_STATUS_MAP.completed.includes(l.status)).length
	};

	const keyword = filters.q.toLowerCase();
	const allowedStatuses = TAB_STATUS_MAP[filters.tab];

	// If user ran global search without specifying tab, match across all statuses when q is set and tab isn't explicitly chosen
	const explicitTab = url.searchParams.has('tab');
	const filteredLoans = allLoans.filter((loan) => {
		if (explicitTab || !keyword) {
			if (!allowedStatuses.includes(loan.status)) return false;
		}
		if (activeCategory && loan.equipment.category !== activeCategory) {
			return false;
		}
		if (!keyword) return true;

		const hay =
			`${loan.requestCode} ${loan.borrowerName} ${loan.borrowerIdNumber} ${loan.borrowerEmail} ${loan.equipment.name} ${loan.equipment.sku}`.toLowerCase();
		return hay.includes(keyword);
	});

	// Determine inspected loan (for the 440px slide-over drawer)
	const inspectCode = filters.inspect.replace(/^#/, '').toUpperCase();
	const inspectedRaw = inspectCode
		? (allLoans.find((l) => l.requestCode === inspectCode) ?? null)
		: null;

	let inspectedDetail: {
		id: string;
		requestCode: string;
		status: LoanStatus;
		borrowerRole: (typeof allLoans)[number]['borrowerRole'];
		borrowerName: string;
		borrowerIdNumber: string;
		borrowerEmail: string;
		borrowerWhatsapp: string;
		whatsappUrl: string;
		emailVerified: boolean;
		hasActivePenalty: boolean;
		penaltyBlockedUntil: string | null;
		quantity: number;
		purpose: string;
		rejectionReason: string | null;
		pickupAt: string;
		effectiveDueAt: string;
		pickupDateWib: string;
		effectiveDueDateWib: string;
		availableForRange: number;
		equipment: {
			id: string;
			name: string;
			sku: string;
			category: EquipmentCategory;
			imageUrl: string | null;
			totalStock: number;
			storageLocation: string;
		};
	} | null = null;

	if (inspectedRaw) {
		const now = new Date();
		const pickupDateWib = toWibDateString(inspectedRaw.pickupAt);
		const effectiveDueDateWib = toWibDateString(inspectedRaw.effectiveDueAt);

		const [availability, activePenalties] = await Promise.all([
			getEquipmentAvailabilityForRange({
				equipmentId: inspectedRaw.equipmentId,
				totalStock: inspectedRaw.equipment.totalStock,
				maintenanceStock: inspectedRaw.equipment.maintenanceStock,
				startDate: pickupDateWib,
				endDate: effectiveDueDateWib
			}),
			db
				.select({ blockedUntil: borrowerPenalties.blockedUntil })
				.from(borrowerPenalties)
				.where(
					and(
						isNull(borrowerPenalties.liftedAt),
						gt(borrowerPenalties.blockedUntil, now),
						or(
							eq(borrowerPenalties.borrowerIdNumber, inspectedRaw.borrowerIdNumber),
							eq(borrowerPenalties.borrowerEmail, inspectedRaw.borrowerEmail)
						)
					)
				)
		]);

		const waMsg = `Halo ${inspectedRaw.borrowerName}, ini PIC Lab Informatika terkait permohonan peminjaman ${inspectedRaw.equipment.name} (#${inspectedRaw.requestCode}).`;

		inspectedDetail = {
			id: inspectedRaw.id,
			requestCode: inspectedRaw.requestCode,
			status: inspectedRaw.status,
			borrowerRole: inspectedRaw.borrowerRole,
			borrowerName: inspectedRaw.borrowerName,
			borrowerIdNumber: inspectedRaw.borrowerIdNumber,
			borrowerEmail: inspectedRaw.borrowerEmail,
			borrowerWhatsapp: inspectedRaw.borrowerWhatsapp,
			whatsappUrl: buildWhatsAppDeepLink(inspectedRaw.borrowerWhatsapp, waMsg),
			emailVerified: inspectedRaw.verifiedAt !== null,
			hasActivePenalty: activePenalties.length > 0,
			penaltyBlockedUntil: activePenalties[0]?.blockedUntil.toISOString() ?? null,
			quantity: inspectedRaw.quantity,
			purpose: inspectedRaw.purpose,
			rejectionReason: inspectedRaw.rejectionReason,
			pickupAt: inspectedRaw.pickupAt.toISOString(),
			effectiveDueAt: inspectedRaw.effectiveDueAt.toISOString(),
			pickupDateWib,
			effectiveDueDateWib,
			availableForRange: availability.availableUnits,
			equipment: {
				id: inspectedRaw.equipment.id,
				name: inspectedRaw.equipment.name,
				sku: inspectedRaw.equipment.sku,
				category: inspectedRaw.equipment.category,
				imageUrl: inspectedRaw.equipment.imageUrl,
				totalStock: inspectedRaw.equipment.totalStock,
				storageLocation: inspectedRaw.equipment.storageLocation
			}
		};
	}

	return {
		filters: {
			tab: filters.tab,
			q: filters.q,
			category: activeCategory,
			inspect: inspectCode
		},
		tabCounts,
		requests: filteredLoans.map((loan) => ({
			id: loan.id,
			requestCode: loan.requestCode,
			status: loan.status,
			borrowerRole: loan.borrowerRole,
			borrowerName: loan.borrowerName,
			borrowerIdNumber: loan.borrowerIdNumber,
			equipmentName: loan.equipment.name,
			equipmentSku: loan.equipment.sku,
			equipmentCategory: loan.equipment.category,
			quantity: loan.quantity,
			pickupAt: loan.pickupAt.toISOString(),
			effectiveDueAt: loan.effectiveDueAt.toISOString(),
			createdAt: loan.createdAt.toISOString()
		})),
		inspectedDetail
	};
};

export const actions: Actions = {
	approve: async ({ request, locals }) => {
		if (!locals.picUser) {
			return fail(401, { errorMessage: 'Sesi PIC tidak valid.' });
		}

		const formData = await request.formData();
		const rawId = formData.get('requestId');
		const rawNote = formData.get('note');
		const requestId = typeof rawId === 'string' ? rawId : '';
		const note = typeof rawNote === 'string' ? rawNote : '';

		const result = await approveLoanRequest({
			requestId,
			picUser: locals.picUser,
			note
		});

		if (!result.ok) {
			return fail(result.status, {
				action: 'approve' as const,
				code: result.code,
				errorMessage: result.message
			});
		}

		return {
			action: 'approve' as const,
			success: true as const,
			requestCode: result.requestCode,
			maskedEmail: result.maskedEmail,
			emailSent: result.emailSent
		};
	},

	reject: async ({ request, locals }) => {
		if (!locals.picUser) {
			return fail(401, { errorMessage: 'Sesi PIC tidak valid.' });
		}

		const formData = await request.formData();
		const rawId = formData.get('requestId');
		const rawReason = formData.get('reason');
		const requestId = typeof rawId === 'string' ? rawId : '';
		const reason = typeof rawReason === 'string' ? rawReason : '';

		const result = await rejectLoanRequest({
			requestId,
			picUser: locals.picUser,
			reason
		});

		if (!result.ok) {
			return fail(result.status, {
				action: 'reject' as const,
				code: result.code,
				errorMessage: result.message,
				reason
			});
		}

		return {
			action: 'reject' as const,
			success: true as const,
			requestCode: result.requestCode,
			maskedEmail: result.maskedEmail,
			emailSent: result.emailSent
		};
	},

	sendReminder: async ({ request, locals }) => {
		if (!locals.picUser) {
			return fail(401, { errorMessage: 'Sesi PIC tidak valid.' });
		}

		const formData = await request.formData();
		const rawId = formData.get('requestId');
		const requestId = typeof rawId === 'string' ? rawId : '';

		const result = await sendBorrowerManualReminder({
			requestId,
			picUser: locals.picUser
		});

		if (!result.ok) {
			return fail(result.status, {
				action: 'remind' as const,
				errorMessage: result.message
			});
		}

		return {
			action: 'remind' as const,
			success: true as const,
			requestCode: result.requestCode,
			maskedEmail: result.maskedEmail
		};
	}
};
