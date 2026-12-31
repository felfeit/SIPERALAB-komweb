import { and, desc, eq, gt, isNull, or, sql } from 'drizzle-orm';
import { z } from 'zod';
import {
	addDaysToDateString,
	buildHolidayMap,
	formatIndonesianDate,
	getOperatingHoursForDate,
	getTodayWibDateString,
	parseDateString,
	shiftToWorkingDay,
	wibDateTimeToUtcDate
} from '#lib/domain/calendar.ts';
import { LOAN_STATUS_META, canBorrowerCancelStatus, formatWibDateTime } from '#lib/domain/loan.ts';
import { db } from '#lib/server/db/index.ts';
import {
	auditLogs,
	borrowerPenalties,
	borrowerRoleEnum,
	equipment,
	labHolidays,
	loanRequests,
	magicLinks,
	type BorrowerPenalty,
	type LoanRequest,
	type LoanStatus
} from '#lib/server/db/schema.ts';
import {
	getMaxReservedUnitsForEquipmentBatch,
	validateDateRange
} from '#lib/server/services/availability.ts';
import {
	sendCancellationConfirmationEmail,
	sendStatusLookupEmail,
	sendVerificationMagicLinkEmail
} from '#lib/server/services/mailer.ts';
import {
	computeTokenExpiry,
	evaluateTokenStatus,
	generateRawToken,
	hashToken,
	maskEmail
} from '#lib/server/services/tokens.ts';

// ============================================================================
// Pure Validation & Normalization Helpers
// ============================================================================

const INSTITUTIONAL_DOMAIN_SUFFIXES = ['.ac.id', '.edu', '.edu.id', '.sch.id'] as const;
const TIME_REGEX = /^([01]\d|2[0-3]):([0-5]\d)$/;

/**
 * Validate whether an email address belongs to an institutional campus domain
 * (`.ac.id`, `.edu`, `.edu.id`, `.sch.id`, or explicitly configured domains).
 */
export function isInstitutionalEmail(
	email: string,
	allowedDomains: readonly string[] = []
): boolean {
	const normalized = email.trim().toLowerCase();
	const atIdx = normalized.lastIndexOf('@');
	if (atIdx <= 0) return false;
	const domain = normalized.slice(atIdx + 1);
	if (!domain || !domain.includes('.')) return false;

	if (allowedDomains.length > 0) {
		return allowedDomains.some((allowed) => {
			const clean = allowed.trim().toLowerCase();
			return domain === clean || domain.endsWith(`.${clean}`);
		});
	}

	return INSTITUTIONAL_DOMAIN_SUFFIXES.some((suffix) => domain.endsWith(suffix));
}

/**
 * Normalize Indonesian NIM/NIP/NIDN identifiers (trim whitespace, uppercase).
 */
export function normalizeBorrowerIdNumber(raw: string): string {
	return raw.trim().replace(/\s+/g, '').toUpperCase();
}

/**
 * Normalize Indonesian WhatsApp numbers into `628...` digits.
 * Returns null if not a valid Indonesian mobile number.
 */
export function normalizeIndonesianWhatsapp(raw: string): string | null {
	const digits = raw.replace(/[^0-9]/g, '');
	let normalized = digits;
	if (normalized.startsWith('08')) {
		normalized = `62${normalized.slice(1)}`;
	} else if (normalized.startsWith('8')) {
		normalized = `62${normalized}`;
	}
	if (!normalized.startsWith('628') || normalized.length < 10 || normalized.length > 15) {
		return null;
	}
	return normalized;
}

/**
 * Check whether an HH:mm time falls within open operating hours (`openTime`..`closeTime`).
 */
export function isTimeWithinOperatingHours(
	timeStr: string,
	openTime: string | null,
	closeTime: string | null
): boolean {
	if (!openTime || !closeTime || !TIME_REGEX.test(timeStr)) return false;
	return timeStr >= openTime && timeStr <= closeTime;
}

/**
 * Format sequential request code (`REQ-YYYY-NNNN`).
 */
export function formatRequestCode(year: number, seqNumber: number): string {
	return `REQ-${year}-${String(seqNumber).padStart(4, '0')}`;
}

/**
 * Check whether any penalty record is currently active (not lifted and `blockedUntil > now`).
 */
export function findActivePenalty(
	penalties: readonly Pick<BorrowerPenalty, 'blockedUntil' | 'liftedAt' | 'reason'>[],
	now: Date = new Date()
): Pick<BorrowerPenalty, 'blockedUntil' | 'liftedAt' | 'reason'> | null {
	const active = penalties
		.filter((p) => p.liftedAt === null && p.blockedUntil.getTime() > now.getTime())
		.sort((a, b) => b.blockedUntil.getTime() - a.blockedUntil.getTime());
	return active[0] ?? null;
}

/**
 * State machine guard: only `PENDING_VERIFICATION` can transition to `PENDING_APPROVAL`.
 */
export function canVerifyLoanStatus(status: LoanStatus): boolean {
	return status === 'PENDING_VERIFICATION';
}

export { canBorrowerCancelStatus };

// ============================================================================
// Zod Input Schemas
// ============================================================================

export const borrowingRequestInputSchema = z.object({
	equipmentSlug: z
		.string()
		.trim()
		.min(1, 'Peralatan harus dipilih.')
		.refine((val) => !val.includes(','), {
			message: 'Aturan Alokasi Tunggal: satu transaksi hanya berlaku untuk 1 jenis peralatan.'
		}),
	borrowerRole: z.enum(borrowerRoleEnum.enumValues, {
		message: 'Pilih peran peminjam yang valid.'
	}),
	borrowerName: z
		.string()
		.trim()
		.min(3, 'Nama lengkap minimal 3 karakter.')
		.max(120, 'Nama lengkap maksimal 120 karakter.'),
	borrowerIdNumber: z
		.string()
		.trim()
		.min(5, 'NIM / NIP / NIDN minimal 5 karakter.')
		.max(32, 'NIM / NIP / NIDN maksimal 32 karakter.')
		.regex(
			/^[A-Za-z0-9.\-/ ]+$/,
			'NIM / NIP / NIDN hanya boleh berisi huruf, angka, titik, atau strip.'
		),
	borrowerEmail: z
		.string()
		.trim()
		.toLowerCase()
		.email('Format email institusi tidak valid.')
		.refine((val) => isInstitutionalEmail(val), {
			message: 'Gunakan email institusi kampus (misalnya @student.kampus.ac.id atau @upj.ac.id).'
		}),
	borrowerWhatsapp: z
		.string()
		.trim()
		.refine((val) => normalizeIndonesianWhatsapp(val) !== null, {
			message: 'Masukkan nomor WhatsApp Indonesia yang valid (contoh: 081234567890).'
		}),
	quantity: z.coerce
		.number()
		.int('Jumlah unit harus bilangan bulat.')
		.min(1, 'Jumlah unit minimal 1.')
		.max(50, 'Jumlah unit melebihi batas transaksi.'),
	pickupDate: z
		.string()
		.trim()
		.regex(/^\d{4}-\d{2}-\d{2}$/, 'Tanggal ambil tidak valid.'),
	pickupTime: z.string().trim().regex(TIME_REGEX, 'Jam ambil tidak valid.'),
	returnDate: z
		.string()
		.trim()
		.regex(/^\d{4}-\d{2}-\d{2}$/, 'Tanggal kembali tidak valid.'),
	returnTime: z.string().trim().regex(TIME_REGEX, 'Jam kembali tidak valid.'),
	purpose: z
		.string()
		.trim()
		.min(10, 'Jelaskan keperluan penggunaan peralatan minimal 10 karakter.')
		.max(1000, 'Keperluan penggunaan maksimal 1000 karakter.'),
	integrityAgreed: z.literal(true, {
		message: 'Anda wajib menyetujui Pakta Integritas Peminjam.'
	})
});

export type BorrowingRequestInput = z.infer<typeof borrowingRequestInputSchema>;

export const statusLookupInputSchema = z.object({
	identifier: z
		.string()
		.trim()
		.min(4, 'Masukkan email institusi atau kode pengajuan (#REQ-YYYY-NNNN).')
		.max(120, 'Input terlalu panjang.')
});

// ============================================================================
// Result Types
// ============================================================================

export type CreateBorrowingResult =
	| {
			ok: true;
			requestCode: string;
			maskedEmail: string;
			equipmentName: string;
			quantity: number;
			pickupDisplay: string;
			effectiveDueDisplay: string;
			wasDueDateShifted: boolean;
			emailSent: boolean;
	  }
	| {
			ok: false;
			status: 400 | 403 | 404 | 409;
			code:
				| 'VALIDATION_ERROR'
				| 'EQUIPMENT_NOT_FOUND'
				| 'BORROWER_PENALIZED'
				| 'INSUFFICIENT_STOCK'
				| 'INVALID_OPERATING_HOURS'
				| 'INVALID_DATE_RANGE';
			message: string;
			fieldErrors?: Record<string, string[]>;
			blockedUntilDisplay?: string;
	  };

export type ConsumeMagicLinkResult =
	| {
			ok: true;
			purpose: 'VERIFY_REQUEST' | 'STATUS_ACCESS';
			alreadyVerified: boolean;
			requestCode: string;
			borrowerEmail: string;
	  }
	| {
			ok: false;
			code: 'TOKEN_INVALID' | 'TOKEN_USED' | 'TOKEN_EXPIRED' | 'INVALID_STATE_TRANSITION';
			message: string;
			requestCode?: string;
	  };

export type CancelLoanResult =
	| {
			ok: true;
			requestCode: string;
	  }
	| {
			ok: false;
			status: 403 | 404 | 409;
			code: 'NOT_FOUND' | 'FORBIDDEN' | 'INVALID_STATE_TRANSITION';
			message: string;
	  };

// ============================================================================
// Database Transactional Domain Services
// ============================================================================

/**
 * Create a new passwordless borrowing request in `PENDING_VERIFICATION` status,
 * enforce active penalty & locked stock checks, issue a 30-minute verification Magic Link,
 * log an immutable audit event, and send the verification email.
 */
export async function createBorrowingRequest(rawInput: unknown): Promise<CreateBorrowingResult> {
	const parsed = borrowingRequestInputSchema.safeParse(rawInput);
	if (!parsed.success) {
		const flattened = parsed.error.flatten().fieldErrors;
		const fieldErrors: Record<string, string[]> = {};
		for (const [key, errs] of Object.entries(flattened)) {
			if (errs && errs.length > 0) fieldErrors[key] = errs;
		}
		return {
			ok: false,
			status: 400,
			code: 'VALIDATION_ERROR',
			message: 'Periksa kembali data formulir peminjaman Anda.',
			fieldErrors
		};
	}

	const input = parsed.data;
	const todayWib = getTodayWibDateString();
	const dateCheck = validateDateRange(input.pickupDate, input.returnDate, { todayWib });
	if (!dateCheck.ok) {
		return {
			ok: false,
			status: 400,
			code: 'INVALID_DATE_RANGE',
			message: dateCheck.errorMessage ?? 'Rentang tanggal peminjaman tidak valid.',
			fieldErrors: {
				returnDate: [dateCheck.errorMessage ?? 'Rentang tanggal peminjaman tidak valid.']
			}
		};
	}

	const normalizedId = normalizeBorrowerIdNumber(input.borrowerIdNumber);
	const normalizedEmail = input.borrowerEmail.trim().toLowerCase();
	const normalizedWhatsapp = normalizeIndonesianWhatsapp(input.borrowerWhatsapp)!;

	const now = new Date();
	const rawToken = generateRawToken(32);
	const tokenHash = hashToken(rawToken);
	const tokenExpiresAt = computeTokenExpiry('VERIFY_REQUEST', now);

	// Load holidays covering the pickup..return+14d window for auto-shift
	const holidayHorizon = addDaysToDateString(input.returnDate, 21);
	const holidayRows = await db
		.select({ holidayDate: labHolidays.holidayDate, name: labHolidays.name })
		.from(labHolidays)
		.where(
			and(
				sql`${labHolidays.holidayDate} >= ${input.pickupDate}::date`,
				sql`${labHolidays.holidayDate} <= ${holidayHorizon}::date`
			)
		);
	const holidayMap = buildHolidayMap(holidayRows);

	// Validate pickup day & hours
	const pickupHours = getOperatingHoursForDate(input.pickupDate, holidayMap);
	if (!pickupHours.isOpen) {
		return {
			ok: false,
			status: 400,
			code: 'INVALID_OPERATING_HOURS',
			message: `Loket laboratorium tutup pada tanggal ambil (${pickupHours.label}). Pilih hari kerja Senin–Jumat.`,
			fieldErrors: {
				pickupDate: [`Loket tutup pada tanggal ini (${pickupHours.label}).`]
			}
		};
	}
	if (!isTimeWithinOperatingHours(input.pickupTime, pickupHours.openTime, pickupHours.closeTime)) {
		return {
			ok: false,
			status: 400,
			code: 'INVALID_OPERATING_HOURS',
			message: `Jam pengambilan harus berada dalam jam operasional loket (${pickupHours.label}).`,
			fieldErrors: {
				pickupTime: [`Pilih jam antara ${pickupHours.openTime}–${pickupHours.closeTime} WIB.`]
			}
		};
	}

	// Compute effective return date (auto-shift if weekend/holiday)
	const shiftedReturn = shiftToWorkingDay(input.returnDate, holidayMap);
	const effectiveReturnDate = shiftedReturn.effectiveDate;
	const effectiveReturnHours = shiftedReturn.operatingHours;

	// Clamp return time to closing time if auto-shifted onto Friday or validate strictly if not shifted
	let effectiveReturnTime = input.returnTime;
	if (effectiveReturnHours.closeTime && effectiveReturnTime > effectiveReturnHours.closeTime) {
		if (shiftedReturn.wasShifted) {
			effectiveReturnTime = effectiveReturnHours.closeTime;
		} else {
			return {
				ok: false,
				status: 400,
				code: 'INVALID_OPERATING_HOURS',
				message: `Jam pengembalian melebihi jam operasional loket (${effectiveReturnHours.label}).`,
				fieldErrors: {
					returnTime: [
						`Pilih jam antara ${effectiveReturnHours.openTime}–${effectiveReturnHours.closeTime} WIB.`
					]
				}
			};
		}
	}
	if (effectiveReturnHours.openTime && effectiveReturnTime < effectiveReturnHours.openTime) {
		return {
			ok: false,
			status: 400,
			code: 'INVALID_OPERATING_HOURS',
			message: `Jam pengembalian lebih awal dari jam buka loket (${effectiveReturnHours.label}).`,
			fieldErrors: {
				returnTime: [
					`Pilih jam antara ${effectiveReturnHours.openTime}–${effectiveReturnHours.closeTime} WIB.`
				]
			}
		};
	}

	const pickupAt = wibDateTimeToUtcDate(input.pickupDate, input.pickupTime);
	const plannedReturnAt = wibDateTimeToUtcDate(input.returnDate, input.returnTime);
	const effectiveDueAt = wibDateTimeToUtcDate(effectiveReturnDate, effectiveReturnTime);

	if (effectiveDueAt.getTime() <= pickupAt.getTime()) {
		return {
			ok: false,
			status: 400,
			code: 'INVALID_DATE_RANGE',
			message: 'Waktu pengembalian harus lebih akhir dari waktu pengambilan.',
			fieldErrors: {
				returnTime: ['Jam kembali harus setelah jam ambil.']
			}
		};
	}

	const txResult = await db.transaction(async (tx) => {
		// 1. Lock the target equipment row with FOR UPDATE (AGENTS.md Section 4)
		const [lockedEquipment] = await tx
			.select()
			.from(equipment)
			.where(and(eq(equipment.slug, input.equipmentSlug), eq(equipment.isActive, true)))
			.for('update');

		if (!lockedEquipment) {
			return {
				ok: false as const,
				status: 404 as const,
				code: 'EQUIPMENT_NOT_FOUND' as const,
				message: 'Peralatan yang dipilih tidak ditemukan atau sedang tidak aktif.'
			};
		}

		// 2. Check active 14-workday penalty on normalized NIM/NIP or email
		const penaltyRows = await tx
			.select({
				blockedUntil: borrowerPenalties.blockedUntil,
				liftedAt: borrowerPenalties.liftedAt,
				reason: borrowerPenalties.reason
			})
			.from(borrowerPenalties)
			.where(
				and(
					isNull(borrowerPenalties.liftedAt),
					gt(borrowerPenalties.blockedUntil, now),
					or(
						eq(borrowerPenalties.borrowerIdNumber, normalizedId),
						eq(borrowerPenalties.borrowerEmail, normalizedEmail)
					)
				)
			);

		const activePenalty = findActivePenalty(penaltyRows, now);
		if (activePenalty) {
			const untilStr = formatWibDateTime(activePenalty.blockedUntil, { includeDayName: true });
			return {
				ok: false as const,
				status: 403 as const,
				code: 'BORROWER_PENALIZED' as const,
				message: `Pengajuan ditolak. NIM/NIP atau email Anda sedang dalam masa penangguhan 14 hari kerja hingga ${untilStr}.`,
				blockedUntilDisplay: untilStr
			};
		}

		// Also block if borrower still holds an unreturned OVERDUE loan (PRD-05 Constraint C2)
		const [unreturnedOverdue] = await tx
			.select({ requestCode: loanRequests.requestCode })
			.from(loanRequests)
			.where(
				and(
					eq(loanRequests.status, 'OVERDUE'),
					or(
						eq(loanRequests.borrowerIdNumber, normalizedId),
						eq(loanRequests.borrowerEmail, normalizedEmail)
					)
				)
			)
			.limit(1);

		if (unreturnedOverdue) {
			return {
				ok: false as const,
				status: 403 as const,
				code: 'BORROWER_PENALIZED' as const,
				message: `Pengajuan ditolak. Anda masih memiliki peminjaman terlambat yang belum dikembalikan (#${unreturnedOverdue.requestCode}). Kembalikan unit terlebih dahulu ke loket lab.`
			};
		}

		// 3. Verify available stock across [pickupDate, effectiveReturnDate]
		const effectiveStock = Math.max(
			0,
			lockedEquipment.totalStock - lockedEquipment.maintenanceStock
		);
		const reservedMap = await getMaxReservedUnitsForEquipmentBatch(
			[lockedEquipment.id],
			input.pickupDate,
			effectiveReturnDate
		);
		const maxReserved = reservedMap.get(lockedEquipment.id) ?? 0;
		const availableUnits = Math.max(0, effectiveStock - maxReserved);

		if (input.quantity > availableUnits) {
			return {
				ok: false as const,
				status: 409 as const,
				code: 'INSUFFICIENT_STOCK' as const,
				message:
					availableUnits === 0
						? 'Stok peralatan penuh pada rentang tanggal yang dipilih.'
						: `Jumlah unit melebihi stok tersedia (${availableUnits} unit tersedia pada jadwal tersebut).`,
				fieldErrors: {
					quantity: [`Maksimal ${availableUnits} unit tersedia pada tanggal tersebut.`]
				}
			};
		}

		// 4. Generate collision-free sequential REQ-YYYY-NNNN under transaction advisory lock
		await tx.execute(sql`SELECT pg_advisory_xact_lock(9021042)`);
		const currentYear = parseDateString(todayWib)?.year ?? now.getUTCFullYear();
		const yearPrefix = `REQ-${currentYear}-`;

		const seqRows = await tx.execute<{ max_seq: number }>(sql`
			SELECT COALESCE(
				MAX(CAST(split_part(request_code, '-', 3) AS integer)),
				413
			)::int AS max_seq
			FROM loan_requests
			WHERE request_code LIKE ${yearPrefix + '%'}
		`);
		const nextSeq = Number(seqRows[0]?.max_seq ?? 413) + 1;
		const requestCode = formatRequestCode(currentYear, nextSeq);

		// 5. Insert loan_requests in PENDING_VERIFICATION status
		const [createdLoan] = await tx
			.insert(loanRequests)
			.values({
				requestCode,
				borrowerRole: input.borrowerRole,
				borrowerName: input.borrowerName,
				borrowerIdNumber: normalizedId,
				borrowerEmail: normalizedEmail,
				borrowerWhatsapp: normalizedWhatsapp,
				equipmentId: lockedEquipment.id,
				quantity: input.quantity,
				purpose: input.purpose,
				pickupAt,
				plannedReturnAt,
				effectiveDueAt,
				status: 'PENDING_VERIFICATION',
				verificationTokenHash: tokenHash
			})
			.returning();

		// 6. Insert hashed single-use 30-min Magic Link
		await tx.insert(magicLinks).values({
			requestId: createdLoan.id,
			tokenHash,
			purpose: 'VERIFY_REQUEST',
			expiresAt: tokenExpiresAt
		});

		// 7. Insert immutable audit log entry
		await tx.insert(auditLogs).values({
			requestId: createdLoan.id,
			eventType: 'REQUEST_CREATED',
			actorType: 'BORROWER',
			actorPicId: null,
			actorName: input.borrowerName,
			summary: `Pengajuan baru #${requestCode} untuk ${input.quantity} unit ${lockedEquipment.name} dibuat (menunggu verifikasi email).`,
			metadata: {
				requestCode,
				equipmentSlug: lockedEquipment.slug,
				quantity: input.quantity,
				wasDueDateShifted: shiftedReturn.wasShifted
			}
		});

		return {
			ok: true as const,
			loan: createdLoan,
			equipmentName: lockedEquipment.name
		};
	});

	if (!txResult.ok) {
		return txResult;
	}

	const pickupDisplay = `${formatIndonesianDate(input.pickupDate, { includeDayName: true })}, ${input.pickupTime} WIB`;
	const effectiveDueDisplay = `${formatIndonesianDate(effectiveReturnDate, { includeDayName: true })}, ${effectiveReturnTime} WIB`;

	// Dispatch verification Magic Link email (keep request in PENDING_VERIFICATION if SMTP fails)
	let emailSent = true;
	try {
		await sendVerificationMagicLinkEmail({
			to: normalizedEmail,
			borrowerName: input.borrowerName,
			requestCode: txResult.loan.requestCode,
			equipmentName: txResult.equipmentName,
			quantity: input.quantity,
			pickupDisplay,
			effectiveDueDisplay,
			rawToken
		});
	} catch (err) {
		emailSent = false;
		console.error(
			'[mailer] Failed to send verification email for request:',
			txResult.loan.requestCode,
			err instanceof Error ? err.message : 'Unknown error'
		);
	}

	return {
		ok: true,
		requestCode: txResult.loan.requestCode,
		maskedEmail: maskEmail(normalizedEmail),
		equipmentName: txResult.equipmentName,
		quantity: input.quantity,
		pickupDisplay,
		effectiveDueDisplay,
		wasDueDateShifted: shiftedReturn.wasShifted,
		emailSent
	};
}

/**
 * Consume a Magic Link token (`VERIFY_REQUEST` or `STATUS_ACCESS`).
 * For `VERIFY_REQUEST`: transitions `PENDING_VERIFICATION` -> `PENDING_APPROVAL` atomically.
 * Handles double-click gracefully per TRD-02 Section 6.
 */
export async function consumeMagicLinkToken(rawToken: string): Promise<ConsumeMagicLinkResult> {
	const cleaned = rawToken.trim();
	if (!cleaned || cleaned.length < 16) {
		return {
			ok: false,
			code: 'TOKEN_INVALID',
			message: 'Tautan Magic Link tidak valid atau tidak lengkap.'
		};
	}

	const tokenHash = hashToken(cleaned);
	const linkRecord = await db.query.magicLinks.findFirst({
		where: eq(magicLinks.tokenHash, tokenHash),
		with: {
			loanRequest: {
				with: {
					equipment: {
						columns: { name: true }
					}
				}
			}
		}
	});

	if (!linkRecord || !linkRecord.loanRequest) {
		return {
			ok: false,
			code: 'TOKEN_INVALID',
			message: 'Tautan Magic Link tidak ditemukan atau sudah tidak berlaku.'
		};
	}

	const loan = linkRecord.loanRequest;
	const now = new Date();
	const tokenCheck = evaluateTokenStatus(linkRecord, now);

	// Graceful double-click handling for VERIFY_REQUEST already moved to PENDING_APPROVAL (TRD-02)
	if (
		!tokenCheck.valid &&
		tokenCheck.reason === 'USED' &&
		linkRecord.purpose === 'VERIFY_REQUEST' &&
		loan.status === 'PENDING_APPROVAL'
	) {
		return {
			ok: true,
			purpose: 'VERIFY_REQUEST',
			alreadyVerified: true,
			requestCode: loan.requestCode,
			borrowerEmail: loan.borrowerEmail
		};
	}

	if (!tokenCheck.valid) {
		if (tokenCheck.reason === 'EXPIRED') {
			return {
				ok: false,
				code: 'TOKEN_EXPIRED',
				message:
					linkRecord.purpose === 'VERIFY_REQUEST'
						? 'Tautan verifikasi sudah kedaluwarsa (melebihi 30 menit). Silakan minta tautan baru di bawah.'
						: 'Tautan akses status sudah kedaluwarsa (melebihi 24 jam). Silakan minta tautan baru di bawah.',
				requestCode: loan.requestCode
			};
		}

		return {
			ok: false,
			code: 'TOKEN_USED',
			message:
				'Tautan Magic Link ini sudah pernah digunakan. Minta tautan akses baru untuk melihat status terkini.',
			requestCode: loan.requestCode
		};
	}

	if (linkRecord.purpose === 'STATUS_ACCESS') {
		await db.update(magicLinks).set({ usedAt: now }).where(eq(magicLinks.id, linkRecord.id));

		return {
			ok: true,
			purpose: 'STATUS_ACCESS',
			alreadyVerified: false,
			requestCode: loan.requestCode,
			borrowerEmail: loan.borrowerEmail
		};
	}

	// VERIFY_REQUEST flow: atomically transition PENDING_VERIFICATION -> PENDING_APPROVAL
	if (!canVerifyLoanStatus(loan.status)) {
		return {
			ok: false,
			code: 'INVALID_STATE_TRANSITION',
			message: `Permohonan #${loan.requestCode} tidak dapat diverifikasi karena saat ini berstatus ${LOAN_STATUS_META[loan.status].label}.`,
			requestCode: loan.requestCode
		};
	}

	await db.transaction(async (tx) => {
		await tx.update(magicLinks).set({ usedAt: now }).where(eq(magicLinks.id, linkRecord.id));

		await tx
			.update(loanRequests)
			.set({
				status: 'PENDING_APPROVAL',
				verifiedAt: now,
				updatedAt: now
			})
			.where(eq(loanRequests.id, loan.id));

		await tx.insert(auditLogs).values({
			requestId: loan.id,
			eventType: 'EMAIL_VERIFIED',
			actorType: 'BORROWER',
			actorPicId: null,
			actorName: loan.borrowerName,
			summary: `Email kampus terverifikasi via Magic Link. Permohonan ${loan.quantity} unit ${loan.equipment.name} (#${loan.requestCode}) masuk antrean persetujuan PIC.`,
			metadata: {
				requestCode: loan.requestCode,
				previousStatus: 'PENDING_VERIFICATION',
				newStatus: 'PENDING_APPROVAL'
			}
		});
	});

	return {
		ok: true,
		purpose: 'VERIFY_REQUEST',
		alreadyVerified: false,
		requestCode: loan.requestCode,
		borrowerEmail: loan.borrowerEmail
	};
}

/**
 * Look up borrower requests by institutional email or request code (`REQ-YYYY-NNNN`),
 * issue fresh 24-hour `STATUS_ACCESS` Magic Link(s), and send them via SMTP/Mailpit.
 * Never reveals whether an email exists to unauthenticated callers beyond masking if matched.
 */
export async function issueStatusLookupMagicLinks(rawIdentifier: string): Promise<{
	ok: true;
	matchedCount: number;
	maskedEmail: string | null;
	emailSent: boolean;
}> {
	const cleaned = rawIdentifier.trim();
	const upperCode = cleaned.replace(/^#/, '').toUpperCase();
	const isCodeLookup = /^REQ-\d{4}-\d{4,}$/.test(upperCode);

	let matchingLoans: Array<LoanRequest & { equipment: { name: string } }> = [];

	if (isCodeLookup) {
		const single = await db.query.loanRequests.findFirst({
			where: eq(loanRequests.requestCode, upperCode),
			with: { equipment: { columns: { name: true } } }
		});
		if (single) {
			matchingLoans = [single];
		}
	} else {
		const normalizedEmail = cleaned.toLowerCase();
		matchingLoans = await db.query.loanRequests.findMany({
			where: eq(loanRequests.borrowerEmail, normalizedEmail),
			orderBy: [desc(loanRequests.createdAt)],
			limit: 5,
			with: { equipment: { columns: { name: true } } }
		});
	}

	if (matchingLoans.length === 0) {
		return {
			ok: true,
			matchedCount: 0,
			maskedEmail: null,
			emailSent: false
		};
	}

	const primaryBorrowerEmail = matchingLoans[0].borrowerEmail;
	const primaryBorrowerName = matchingLoans[0].borrowerName;
	const now = new Date();

	const emailItems: Array<{
		requestCode: string;
		equipmentName: string;
		statusLabel: string;
		rawToken: string;
	}> = [];

	for (const loan of matchingLoans) {
		// If the request is still awaiting initial email verification, issue a fresh VERIFY_REQUEST link
		const purpose = loan.status === 'PENDING_VERIFICATION' ? 'VERIFY_REQUEST' : 'STATUS_ACCESS';
		const rawToken = generateRawToken(32);
		const tokenHash = hashToken(rawToken);
		const expiresAt = computeTokenExpiry(purpose, now);

		await db.insert(magicLinks).values({
			requestId: loan.id,
			tokenHash,
			purpose,
			expiresAt
		});

		emailItems.push({
			requestCode: loan.requestCode,
			equipmentName: loan.equipment.name,
			statusLabel: LOAN_STATUS_META[loan.status].label,
			rawToken
		});
	}

	let emailSent = true;
	try {
		await sendStatusLookupEmail({
			to: primaryBorrowerEmail,
			borrowerName: primaryBorrowerName,
			items: emailItems
		});
	} catch (err) {
		emailSent = false;
		console.error(
			'[mailer] Failed to send status lookup email:',
			err instanceof Error ? err.message : 'Unknown error'
		);
	}

	return {
		ok: true,
		matchedCount: matchingLoans.length,
		maskedEmail: maskEmail(primaryBorrowerEmail),
		emailSent
	};
}

/**
 * Borrower self-cancellation before physical handover (`PENDING_VERIFICATION`, `PENDING_APPROVAL`, `APPROVED`).
 * Returns HTTP 409 Conflict for any state after physical handover (AGENTS.md Section 5).
 */
export async function cancelLoanRequestByBorrower(params: {
	requestCode: string;
	borrowerEmail: string;
}): Promise<CancelLoanResult> {
	const code = params.requestCode.trim().toUpperCase();
	const normalizedEmail = params.borrowerEmail.trim().toLowerCase();
	const now = new Date();

	const txResult = await db.transaction(async (tx) => {
		const [loan] = await tx
			.select()
			.from(loanRequests)
			.where(eq(loanRequests.requestCode, code))
			.for('update');

		if (!loan) {
			return {
				ok: false as const,
				status: 404 as const,
				code: 'NOT_FOUND' as const,
				message: 'Permohonan peminjaman tidak ditemukan.'
			};
		}

		if (loan.borrowerEmail.toLowerCase() !== normalizedEmail) {
			return {
				ok: false as const,
				status: 403 as const,
				code: 'FORBIDDEN' as const,
				message: 'Anda tidak memiliki izin untuk membatalkan permohonan ini.'
			};
		}

		if (!canBorrowerCancelStatus(loan.status)) {
			return {
				ok: false as const,
				status: 409 as const,
				code: 'INVALID_STATE_TRANSITION' as const,
				message: `Permohonan dengan status "${LOAN_STATUS_META[loan.status].label}" tidak dapat dibatalkan.`
			};
		}

		const [eqRow] = await tx
			.select({ name: equipment.name })
			.from(equipment)
			.where(eq(equipment.id, loan.equipmentId));

		await tx
			.update(loanRequests)
			.set({
				status: 'CANCELLED',
				cancelledAt: now,
				updatedAt: now
			})
			.where(eq(loanRequests.id, loan.id));

		await tx.insert(auditLogs).values({
			requestId: loan.id,
			eventType: 'CANCELLED',
			actorType: 'BORROWER',
			actorPicId: null,
			actorName: loan.borrowerName,
			summary: `Peminjam membatalkan permohonan #${loan.requestCode} (${loan.quantity} unit ${eqRow?.name ?? 'peralatan'}) sebelum serah-terima fisik.`,
			metadata: {
				requestCode: loan.requestCode,
				previousStatus: loan.status,
				newStatus: 'CANCELLED'
			}
		});

		return {
			ok: true as const,
			requestCode: loan.requestCode,
			borrowerEmail: loan.borrowerEmail,
			borrowerName: loan.borrowerName,
			equipmentName: eqRow?.name ?? 'Peralatan Lab',
			quantity: loan.quantity
		};
	});

	if (!txResult.ok) {
		return txResult;
	}

	try {
		await sendCancellationConfirmationEmail({
			to: txResult.borrowerEmail,
			borrowerName: txResult.borrowerName,
			requestCode: txResult.requestCode,
			equipmentName: txResult.equipmentName,
			quantity: txResult.quantity
		});
	} catch (err) {
		console.error(
			'[mailer] Failed to send cancellation email for request:',
			txResult.requestCode,
			err instanceof Error ? err.message : 'Unknown error'
		);
	}

	return {
		ok: true,
		requestCode: txResult.requestCode
	};
}
