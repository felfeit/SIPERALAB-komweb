import { eq } from 'drizzle-orm';
import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from 'pdf-lib';
import { CATEGORY_LABELS } from '#lib/domain/equipment.ts';
import { BORROWER_ROLE_LABELS, LOAN_STATUS_META, formatWibDateTime } from '#lib/domain/loan.ts';
import { db } from '#lib/server/db/index.ts';
import {
	loanRequests,
	type BorrowerRole,
	type EquipmentCategory,
	type EquipmentSpecItem,
	type InspectionChecklistItem,
	type InspectionCondition,
	type LoanStatus
} from '#lib/server/db/schema.ts';
import { INSPECTION_CONDITION_LABELS } from '#lib/server/services/handover.ts';
import type { AuthenticatedPicUser } from '#lib/server/services/pic-auth.ts';
import type { BorrowerAccessSession } from '#lib/server/services/tokens.ts';

// ============================================================================
// BAST Access Control Guard (Unit Tested)
// ============================================================================

export type BastAccessResult =
	| { allowed: true; actor: 'PIC' | 'BORROWER' }
	| { allowed: false; status: 401 | 403; code: 'UNAUTHORIZED' | 'FORBIDDEN'; message: string };

/**
 * Authorize access to a request's BAST PDF:
 * - Any authenticated PIC session is allowed.
 * - A verified borrower Magic Link cookie matching `loanBorrowerEmail` is allowed.
 * - Unauthenticated requests return `401`; mismatched borrower cookies return `403`.
 */
export function evaluateBastAccess(params: {
	picUser: Pick<AuthenticatedPicUser, 'id'> | null;
	borrowerSession: BorrowerAccessSession | null;
	loanBorrowerEmail: string;
}): BastAccessResult {
	if (params.picUser) {
		return { allowed: true, actor: 'PIC' };
	}

	if (!params.borrowerSession) {
		return {
			allowed: false,
			status: 401,
			code: 'UNAUTHORIZED',
			message: 'Autentikasi PIC atau tautan Magic Link peminjam diperlukan untuk mengunduh BAST.'
		};
	}

	if (params.borrowerSession.email.toLowerCase() !== params.loanBorrowerEmail.toLowerCase()) {
		return {
			allowed: false,
			status: 403,
			code: 'FORBIDDEN',
			message: 'Anda tidak memiliki izin untuk mengakses dokumen BAST transaksi ini.'
		};
	}

	return { allowed: true, actor: 'BORROWER' };
}

// ============================================================================
// Pure PDF-Lib Indonesian BAST Generator (Unit Tested)
// ============================================================================

export interface BastInspectionRecord {
	type: 'CHECKOUT' | 'CHECKIN';
	inspectedAt: Date;
	inspectorName: string;
	conditionRating: InspectionCondition;
	notes: string | null;
	checklist: InspectionChecklistItem[];
}

export interface BastDocumentData {
	requestCode: string;
	status: LoanStatus;
	borrowerName: string;
	borrowerRole: BorrowerRole;
	borrowerIdNumber: string;
	borrowerEmail: string;
	borrowerWhatsapp: string;
	quantity: number;
	purpose: string;
	pickupAt: Date;
	effectiveDueAt: Date;
	equipment: {
		name: string;
		sku: string;
		category: EquipmentCategory;
		storageLocation: string;
		specs: EquipmentSpecItem[];
		picName: string;
	};
	checkoutInspection: BastInspectionRecord | null;
	checkinInspection: BastInspectionRecord | null;
}

/**
 * Sanitize text to WinAnsi-safe ASCII/Latin-1 characters for pdf-lib standard fonts.
 */
function sanitizeWinAnsi(text: string): string {
	return text
		.replaceAll('\u2022', '-')
		.replaceAll('\u2013', '-')
		.replaceAll('\u2014', '-')
		.replaceAll('\u2264', '<=')
		.replaceAll('\u2265', '>=')
		.replaceAll('\u2713', 'YA')
		.replaceAll('\u00B1', '+/-')
		.replace(/[^\x20-\x7E\xA0-\xFF]/g, ' ');
}

function wrapText(text: string, maxChars: number): string[] {
	const cleaned = sanitizeWinAnsi(text).replace(/\s+/g, ' ').trim();
	if (!cleaned) return [];
	const words = cleaned.split(' ');
	const lines: string[] = [];
	let current = '';

	for (const word of words) {
		const candidate = current ? `${current} ${word}` : word;
		if (candidate.length <= maxChars) {
			current = candidate;
		} else {
			if (current) lines.push(current);
			current = word;
		}
	}
	if (current) lines.push(current);
	return lines;
}

/**
 * Generate a formal A4 Indonesian Berita Acara Serah-Terima (BAST) PDF buffer.
 */
export async function generateBastPdfBytes(data: BastDocumentData): Promise<Uint8Array> {
	const pdfDoc = await PDFDocument.create();
	pdfDoc.setTitle(`BAST ${data.requestCode} - SiPeraLab`);
	pdfDoc.setAuthor('SiPeraLab - Laboratorium Teknik Informatika');
	pdfDoc.setSubject(`Berita Acara Serah-Terima Peralatan #${data.requestCode}`);

	const fontRegular = await pdfDoc.embedFont(StandardFonts.Helvetica);
	const fontBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);

	const PAGE_W = 595.28; // A4 width in pt
	const PAGE_H = 841.89; // A4 height in pt
	const MARGIN_X = 44;
	const CONTENT_W = PAGE_W - MARGIN_X * 2;

	const colorDark = rgb(0.118, 0.133, 0.169); // #1E222B
	const colorBrand = rgb(0.953, 0.439, 0.129); // #F37021
	const colorInk = rgb(0.094, 0.094, 0.106); // #18181B
	const colorMuted = rgb(0.42, 0.447, 0.502); // #6B7280
	const colorBorder = rgb(0.898, 0.906, 0.922); // #E5E7EB
	const colorSurface = rgb(0.957, 0.961, 0.969); // #F4F5F7
	const colorSuccess = rgb(0.082, 0.502, 0.239); // #15803D
	const colorDanger = rgb(0.725, 0.11, 0.11); // #B91C1C

	let page: PDFPage = pdfDoc.addPage([PAGE_W, PAGE_H]);
	let y = PAGE_H;

	const ensureSpace = (needed: number) => {
		if (y - needed < 64) {
			page = pdfDoc.addPage([PAGE_W, PAGE_H]);
			y = PAGE_H - 48;
		}
	};

	const drawText = (
		text: string,
		x: number,
		yPos: number,
		size: number,
		font: PDFFont = fontRegular,
		color = colorInk
	) => {
		page.drawText(sanitizeWinAnsi(text), { x, y: yPos, size, font, color });
	};

	// --- Top Letterhead Banner (#1E222B + #F37021 accent stripe) ---
	page.drawRectangle({ x: 0, y: PAGE_H - 86, width: PAGE_W, height: 86, color: colorDark });
	page.drawRectangle({ x: 0, y: PAGE_H - 90, width: PAGE_W, height: 4, color: colorBrand });

	drawText('SiPeraLab', MARGIN_X, PAGE_H - 36, 20, fontBold, rgb(1, 1, 1));
	drawText(
		'SISTEM INFORMASI PEMINJAMAN PERALATAN LABORATORIUM INFORMATIKA',
		MARGIN_X,
		PAGE_H - 53,
		8.5,
		fontRegular,
		rgb(0.82, 0.84, 0.87)
	);
	drawText(
		'BERITA ACARA SERAH-TERIMA (BAST) PERALATAN',
		MARGIN_X,
		PAGE_H - 72,
		11.5,
		fontBold,
		colorBrand
	);

	// Right-aligned Document Code
	const codeText = `#${data.requestCode}`;
	const codeW = fontBold.widthOfTextAtSize(codeText, 14);
	drawText(codeText, PAGE_W - MARGIN_X - codeW, PAGE_H - 40, 14, fontBold, rgb(1, 1, 1));
	const statusLabel = sanitizeWinAnsi(LOAN_STATUS_META[data.status].label);
	const statusW = fontRegular.widthOfTextAtSize(statusLabel, 9);
	drawText(
		statusLabel,
		PAGE_W - MARGIN_X - statusW,
		PAGE_H - 56,
		9,
		fontRegular,
		rgb(0.85, 0.87, 0.9)
	);

	y = PAGE_H - 114;

	const drawSectionHeading = (title: string) => {
		ensureSpace(34);
		drawText(title, MARGIN_X, y, 11, fontBold, colorDark);
		y -= 6;
		page.drawLine({
			start: { x: MARGIN_X, y },
			end: { x: PAGE_W - MARGIN_X, y },
			thickness: 1,
			color: colorBorder
		});
		y -= 14;
	};

	const drawKeyValueRow = (
		leftLabel: string,
		leftVal: string,
		rightLabel: string,
		rightVal: string
	) => {
		ensureSpace(28);
		const midX = MARGIN_X + CONTENT_W / 2 + 8;
		drawText(leftLabel, MARGIN_X, y, 8, fontBold, colorMuted);
		drawText(rightLabel, midX, y, 8, fontBold, colorMuted);
		y -= 12;
		drawText(leftVal, MARGIN_X, y, 9.5, fontRegular, colorInk);
		drawText(rightVal, midX, y, 9.5, fontRegular, colorInk);
		y -= 16;
	};

	// --- Section 1: Data Peminjam & Transaksi ---
	drawSectionHeading('1. Data Peminjam & Jadwal Sirkulasi');
	drawKeyValueRow(
		'NAMA PENANGGUNG JAWAB',
		`${data.borrowerName} (${BORROWER_ROLE_LABELS[data.borrowerRole]})`,
		'NIM / NIP / NIDN',
		data.borrowerIdNumber
	);
	drawKeyValueRow('EMAIL INSTITUSI', data.borrowerEmail, 'NOMOR WHATSAPP', data.borrowerWhatsapp);
	drawKeyValueRow(
		'JADWAL PENGAMBILAN',
		formatWibDateTime(data.pickupAt, { shortMonth: true }),
		'BATAS PENGEMBALIAN EFEKTIF',
		formatWibDateTime(data.effectiveDueAt, { shortMonth: true })
	);

	// --- Section 2: Spesifikasi Perangkat ---
	y -= 4;
	drawSectionHeading('2. Informasi Peralatan Laboratorium');
	drawKeyValueRow(
		'NAMA PERALATAN',
		data.equipment.name,
		'KODE SKU & JUMLAH UNIT',
		`${data.equipment.sku} - ${data.quantity} Unit`
	);
	drawKeyValueRow(
		'KATEGORI',
		CATEGORY_LABELS[data.equipment.category],
		'PIC PENANGGUNG JAWAB',
		data.equipment.picName
	);
	drawKeyValueRow(
		'LOKASI PENYIMPANAN',
		data.equipment.storageLocation,
		'RINGKASAN SPESIFIKASI',
		data.equipment.specs
			.slice(0, 2)
			.map((s) => `${s.label}: ${s.value}`)
			.join('; ') || '-'
	);

	ensureSpace(32);
	drawText('KEPERLUAN PENGGUNAAN', MARGIN_X, y, 8, fontBold, colorMuted);
	y -= 12;
	for (const line of wrapText(data.purpose, 92)) {
		ensureSpace(14);
		drawText(line, MARGIN_X, y, 9.2, fontRegular, colorInk);
		y -= 13;
	}

	// Helper to render Checkout / Check-in inspection sections
	const drawInspectionSection = (
		sectionNumber: string,
		title: string,
		rec: BastInspectionRecord
	) => {
		y -= 8;
		drawSectionHeading(`${sectionNumber}. ${title}`);

		drawKeyValueRow(
			'WAKTU INSPEKSI (WIB)',
			formatWibDateTime(rec.inspectedAt, { shortMonth: true }),
			'PETUGAS PIC PEMERIKSA',
			rec.inspectorName
		);

		ensureSpace(22);
		drawText('PENILAIAN KONDISI FISIK:', MARGIN_X, y, 8.5, fontBold, colorMuted);
		const condText = INSPECTION_CONDITION_LABELS[rec.conditionRating];
		const condColor =
			rec.conditionRating === 'EXCELLENT' || rec.conditionRating === 'GOOD'
				? colorSuccess
				: colorDanger;
		drawText(condText, MARGIN_X + 128, y, 9.5, fontBold, condColor);
		y -= 16;

		// Checklist box
		const rowH = 16;
		const boxHeight = Math.max(24, rec.checklist.length * rowH + 16);
		ensureSpace(boxHeight + 16);

		page.drawRectangle({
			x: MARGIN_X,
			y: y - boxHeight + 8,
			width: CONTENT_W,
			height: boxHeight,
			color: colorSurface,
			borderColor: colorBorder,
			borderWidth: 0.75
		});

		let cy = y - 6;
		for (const item of rec.checklist) {
			const statusMark = item.checked ? '[LENGKAP]' : '[TIDAK]';
			const markColor = item.checked ? colorSuccess : colorDanger;
			drawText(statusMark, MARGIN_X + 10, cy, 8.5, fontBold, markColor);
			const qtySuffix = item.expectedQuantity > 1 ? ` (${item.expectedQuantity}x)` : '';
			drawText(`${item.itemName}${qtySuffix}`, MARGIN_X + 74, cy, 8.8, fontRegular, colorInk);
			cy -= rowH;
		}
		y -= boxHeight + 6;

		if (rec.notes) {
			ensureSpace(28);
			drawText('CATATAN PIC:', MARGIN_X, y, 8, fontBold, colorMuted);
			y -= 11;
			for (const line of wrapText(rec.notes, 92)) {
				ensureSpace(13);
				drawText(line, MARGIN_X, y, 8.8, fontRegular, colorInk);
				y -= 12;
			}
		}
	};

	if (data.checkoutInspection) {
		drawInspectionSection('3', 'Berita Acara Pengambilan Unit (Checkout)', data.checkoutInspection);
	}

	if (data.checkinInspection) {
		drawInspectionSection(
			data.checkoutInspection ? '4' : '3',
			'Berita Acara Pengembalian Unit (Check-in)',
			data.checkinInspection
		);
	}

	// --- Signature & Digital Authenticity Footer ---
	ensureSpace(78);
	y -= 14;
	page.drawLine({
		start: { x: MARGIN_X, y },
		end: { x: PAGE_W - MARGIN_X, y },
		thickness: 0.75,
		color: colorBorder
	});
	y -= 16;

	const midX = MARGIN_X + CONTENT_W / 2 + 8;
	drawText('Peminjam / Penanggung Jawab,', MARGIN_X, y, 8.5, fontRegular, colorMuted);
	drawText('Petugas PIC Laboratorium,', midX, y, 8.5, fontRegular, colorMuted);
	y -= 28;
	drawText(data.borrowerName, MARGIN_X, y, 9.5, fontBold, colorInk);
	drawText(
		data.checkinInspection?.inspectorName ??
			data.checkoutInspection?.inspectorName ??
			data.equipment.picName,
		midX,
		y,
		9.5,
		fontBold,
		colorInk
	);
	y -= 12;
	drawText(`NIM/NIP: ${data.borrowerIdNumber}`, MARGIN_X, y, 8, fontRegular, colorMuted);
	drawText('Terverifikasi Digital via Tiket QR', midX, y, 8, fontRegular, colorMuted);

	// Bottom page stamp
	drawText(
		`Dokumen BAST digital resmi SiPeraLab - Dicetak pada ${formatWibDateTime(new Date(), { shortMonth: true })}`,
		MARGIN_X,
		26,
		7.5,
		fontRegular,
		colorMuted
	);

	return pdfDoc.save();
}

/**
 * Load a loan request & its handover inspections from PostgreSQL and generate its BAST PDF.
 */
export async function loadAndGenerateBastPdf(params: {
	requestCode: string;
	picUser: Pick<AuthenticatedPicUser, 'id'> | null;
	borrowerSession: BorrowerAccessSession | null;
}): Promise<
	| { ok: true; requestCode: string; pdfBytes: Uint8Array }
	| {
			ok: false;
			status: 401 | 403 | 404;
			code: 'UNAUTHORIZED' | 'FORBIDDEN' | 'REQUEST_NOT_FOUND' | 'BAST_NOT_READY';
			message: string;
	  }
> {
	const code = params.requestCode.trim().toUpperCase();
	const loan = await db.query.loanRequests.findFirst({
		where: eq(loanRequests.requestCode, code),
		with: {
			equipment: {
				with: {
					pic: { columns: { name: true } }
				}
			},
			inspections: {
				with: {
					inspector: { columns: { name: true } }
				}
			}
		}
	});

	if (!loan) {
		return {
			ok: false,
			status: 404,
			code: 'REQUEST_NOT_FOUND',
			message: 'Kode permohonan peminjaman tidak ditemukan.'
		};
	}

	const access = evaluateBastAccess({
		picUser: params.picUser,
		borrowerSession: params.borrowerSession,
		loanBorrowerEmail: loan.borrowerEmail
	});

	if (!access.allowed) {
		return {
			ok: false,
			status: access.status,
			code: access.code,
			message: access.message
		};
	}

	const checkout = loan.inspections.find((ins) => ins.type === 'CHECKOUT') ?? null;
	const checkin = loan.inspections.find((ins) => ins.type === 'CHECKIN') ?? null;

	if (!checkout && !checkin) {
		return {
			ok: false,
			status: 404,
			code: 'BAST_NOT_READY',
			message: 'Dokumen BAST belum tersedia karena serah-terima fisik belum dilakukan.'
		};
	}

	const pdfBytes = await generateBastPdfBytes({
		requestCode: loan.requestCode,
		status: loan.status,
		borrowerName: loan.borrowerName,
		borrowerRole: loan.borrowerRole,
		borrowerIdNumber: loan.borrowerIdNumber,
		borrowerEmail: loan.borrowerEmail,
		borrowerWhatsapp: loan.borrowerWhatsapp,
		quantity: loan.quantity,
		purpose: loan.purpose,
		pickupAt: loan.pickupAt,
		effectiveDueAt: loan.effectiveDueAt,
		equipment: {
			name: loan.equipment.name,
			sku: loan.equipment.sku,
			category: loan.equipment.category,
			storageLocation: loan.equipment.storageLocation,
			specs: loan.equipment.specs,
			picName: loan.equipment.pic.name
		},
		checkoutInspection: checkout
			? {
					type: 'CHECKOUT',
					inspectedAt: checkout.inspectedAt,
					inspectorName: checkout.inspector.name,
					conditionRating: checkout.conditionRating,
					notes: checkout.notes,
					checklist: checkout.checklist
				}
			: null,
		checkinInspection: checkin
			? {
					type: 'CHECKIN',
					inspectedAt: checkin.inspectedAt,
					inspectorName: checkin.inspector.name,
					conditionRating: checkin.conditionRating,
					notes: checkin.notes,
					checklist: checkin.checklist
				}
			: null
	});

	return {
		ok: true,
		requestCode: loan.requestCode,
		pdfBytes
	};
}
