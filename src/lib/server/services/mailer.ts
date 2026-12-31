import nodemailer from 'nodemailer';
import type { Transporter } from 'nodemailer';
import { SMTP_FROM, SMTP_HOST, SMTP_PASS, SMTP_PORT, SMTP_USER } from '$app/env/private';
import { PUBLIC_APP_URL } from '$app/env/public';

let cachedTransporter: Transporter | null = null;

function getTransporter(): Transporter {
	if (cachedTransporter) return cachedTransporter;

	const hasAuth = Boolean(SMTP_USER && SMTP_PASS);
	cachedTransporter = nodemailer.createTransport({
		host: SMTP_HOST,
		port: SMTP_PORT,
		secure: SMTP_PORT === 465,
		auth: hasAuth ? { user: SMTP_USER, pass: SMTP_PASS } : undefined
	});

	return cachedTransporter;
}

function escapeHtml(value: string): string {
	return value
		.replaceAll('&', '&amp;')
		.replaceAll('<', '&lt;')
		.replaceAll('>', '&gt;')
		.replaceAll('"', '&quot;')
		.replaceAll("'", '&#39;');
}

function renderEmailShell(params: {
	preheader: string;
	title: string;
	bodyHtml: string;
	ctaLabel?: string;
	ctaUrl?: string;
	footerNote: string;
}): string {
	const ctaBlock =
		params.ctaLabel && params.ctaUrl
			? `
				<div style="margin: 28px 0;">
					<a href="${escapeHtml(params.ctaUrl)}" style="display:inline-block;background-color:#F37021;color:#FFFFFF;font-family:'Public Sans',Arial,sans-serif;font-size:14px;font-weight:700;text-decoration:none;padding:13px 26px;border-radius:9999px;">
						${escapeHtml(params.ctaLabel)}
					</a>
				</div>
				<p style="margin:0 0 16px;font-size:12px;color:#6B7280;word-break:break-all;">
					Jika tombol di atas tidak berfungsi, salin dan buka tautan berikut di browser Anda:<br />
					<a href="${escapeHtml(params.ctaUrl)}" style="color:#F37021;">${escapeHtml(params.ctaUrl)}</a>
				</p>
			`
			: '';

	return `<!doctype html>
<html lang="id">
<head>
	<meta charset="utf-8" />
	<meta name="viewport" content="width=device-width, initial-scale=1.0" />
	<title>${escapeHtml(params.title)}</title>
</head>
<body style="margin:0;padding:24px;background-color:#F4F5F7;font-family:'Public Sans',Arial,sans-serif;color:#18181B;">
	<span style="display:none;max-height:0;overflow:hidden;">${escapeHtml(params.preheader)}</span>
	<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:600px;margin:0 auto;background-color:#FFFFFF;border:1px solid #E5E7EB;border-radius:16px;overflow:hidden;">
		<tr>
			<td style="background-color:#1E222B;padding:24px 28px;">
				<div style="font-size:18px;font-weight:700;color:#FFFFFF;letter-spacing:-0.02em;">
					SiPera<span style="color:#F37021;">Lab</span>
				</div>
				<div style="margin-top:4px;font-size:12px;color:#D1D5DB;">
					Laboratorium Departemen Teknik Informatika
				</div>
			</td>
		</tr>
		<tr>
			<td style="padding:28px;">
				<h1 style="margin:0 0 14px;font-size:20px;line-height:1.3;font-weight:700;color:#18181B;">
					${escapeHtml(params.title)}
				</h1>
				<div style="font-size:14px;line-height:1.65;color:#374151;">
					${params.bodyHtml}
				</div>
				${ctaBlock}
				<hr style="border:none;border-top:1px solid #E5E7EB;margin:24px 0 16px;" />
				<p style="margin:0;font-size:12px;line-height:1.5;color:#6B7280;">
					${escapeHtml(params.footerNote)}
				</p>
			</td>
		</tr>
	</table>
</body>
</html>`;
}

export interface VerificationEmailParams {
	to: string;
	borrowerName: string;
	requestCode: string;
	equipmentName: string;
	quantity: number;
	pickupDisplay: string;
	effectiveDueDisplay: string;
	rawToken: string;
}

/**
 * Send single-use 30-minute verification Magic Link email for a newly submitted borrowing request.
 */
export async function sendVerificationMagicLinkEmail(
	params: VerificationEmailParams
): Promise<void> {
	const baseUrl = PUBLIC_APP_URL.replace(/\/+$/, '');
	const verifyUrl = `${baseUrl}/requests/verify?token=${encodeURIComponent(params.rawToken)}`;

	const html = renderEmailShell({
		preheader: `Verifikasi pengajuan peminjaman #${params.requestCode} dalam 30 menit.`,
		title: `Verifikasi Pengajuan #${params.requestCode}`,
		bodyHtml: `
			<p style="margin:0 0 14px;">Halo <strong>${escapeHtml(params.borrowerName)}</strong>,</p>
			<p style="margin:0 0 16px;">
				Terima kasih telah mengajukan peminjaman peralatan di SiPeraLab. Klik tombol di bawah untuk
				memverifikasi email kampus Anda agar permohonan diteruskan ke antrean persetujuan PIC Laboratorium.
			</p>
			<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#F4F5F7;border:1px solid #E5E7EB;border-radius:12px;padding:14px 16px;font-size:13px;">
				<tr><td style="padding:4px 0;color:#6B7280;">Kode Pengajuan</td><td style="padding:4px 0;font-weight:700;text-align:right;">#${escapeHtml(params.requestCode)}</td></tr>
				<tr><td style="padding:4px 0;color:#6B7280;">Peralatan</td><td style="padding:4px 0;font-weight:600;text-align:right;">${escapeHtml(params.equipmentName)} (${params.quantity} unit)</td></tr>
				<tr><td style="padding:4px 0;color:#6B7280;">Jadwal Ambil</td><td style="padding:4px 0;font-weight:600;text-align:right;">${escapeHtml(params.pickupDisplay)}</td></tr>
				<tr><td style="padding:4px 0;color:#6B7280;">Jatuh Tempo Efektif</td><td style="padding:4px 0;font-weight:600;text-align:right;color:#D95D14;">${escapeHtml(params.effectiveDueDisplay)}</td></tr>
			</table>
		`,
		ctaLabel: 'Verifikasi Pengajuan Sekarang',
		ctaUrl: verifyUrl,
		footerNote:
			'Tautan verifikasi ini hanya berlaku selama 30 menit dan hanya dapat digunakan satu kali. Jika Anda tidak merasa mengajukan peminjaman, abaikan email ini.'
	});

	const text = [
		`Halo ${params.borrowerName},`,
		'',
		`Silakan verifikasi pengajuan peminjaman peralatan Anda di SiPeraLab (#${params.requestCode}):`,
		`- Peralatan: ${params.equipmentName} (${params.quantity} unit)`,
		`- Jadwal Ambil: ${params.pickupDisplay}`,
		`- Jatuh Tempo Efektif: ${params.effectiveDueDisplay}`,
		'',
		`Klik tautan berikut (berlaku 30 menit):`,
		verifyUrl,
		'',
		'Jika Anda tidak merasa mengajukan peminjaman ini, abaikan email ini.'
	].join('\n');

	await getTransporter().sendMail({
		from: SMTP_FROM,
		to: params.to,
		subject: `[SiPeraLab] Verifikasi Pengajuan Peminjaman #${params.requestCode}`,
		html,
		text
	});
}

export interface StatusLookupEmailItem {
	requestCode: string;
	equipmentName: string;
	statusLabel: string;
	rawToken: string;
}

export interface StatusLookupEmailParams {
	to: string;
	borrowerName: string;
	items: StatusLookupEmailItem[];
}

/**
 * Send a 24-hour status lookup Magic Link email listing the borrower's requests.
 */
export async function sendStatusLookupEmail(params: StatusLookupEmailParams): Promise<void> {
	const baseUrl = PUBLIC_APP_URL.replace(/\/+$/, '');
	const primaryItem = params.items[0];
	const primaryUrl = `${baseUrl}/requests/verify?token=${encodeURIComponent(primaryItem.rawToken)}`;

	const listRowsHtml = params.items
		.map((item) => {
			const itemUrl = `${baseUrl}/requests/verify?token=${encodeURIComponent(item.rawToken)}`;
			return `
				<tr>
					<td style="padding:10px 0;border-bottom:1px solid #E5E7EB;">
						<div style="font-weight:700;color:#18181B;">#${escapeHtml(item.requestCode)} — ${escapeHtml(item.equipmentName)}</div>
						<div style="font-size:12px;color:#6B7280;margin-top:2px;">Status: ${escapeHtml(item.statusLabel)}</div>
					</td>
					<td style="padding:10px 0;border-bottom:1px solid #E5E7EB;text-align:right;white-space:nowrap;">
						<a href="${escapeHtml(itemUrl)}" style="color:#F37021;font-weight:600;text-decoration:none;font-size:13px;">Buka Status &rarr;</a>
					</td>
				</tr>
			`;
		})
		.join('');

	const html = renderEmailShell({
		preheader: `Tautan akses status peminjaman SiPeraLab untuk #${primaryItem.requestCode}.`,
		title: 'Tautan Akses Status Peminjaman',
		bodyHtml: `
			<p style="margin:0 0 14px;">Halo <strong>${escapeHtml(params.borrowerName)}</strong>,</p>
			<p style="margin:0 0 16px;">
				Berikut adalah tautan Magic Link untuk memantau status pengajuan, mengunduh Tiket QR, atau
				mengelola permohonan peminjaman peralatan Anda di SiPeraLab:
			</p>
			<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="font-size:13px;">
				${listRowsHtml}
			</table>
		`,
		ctaLabel: `Buka Status #${primaryItem.requestCode}`,
		ctaUrl: primaryUrl,
		footerNote:
			'Tautan akses status ini berlaku selama 24 jam. Demi keamanan data peminjaman, jangan bagikan tautan ini kepada pihak lain.'
	});

	const textLines = [
		`Halo ${params.borrowerName},`,
		'',
		'Berikut adalah tautan Magic Link untuk melihat status peminjaman SiPeraLab Anda (berlaku 24 jam):',
		''
	];
	for (const item of params.items) {
		const itemUrl = `${baseUrl}/requests/verify?token=${encodeURIComponent(item.rawToken)}`;
		textLines.push(
			`- #${item.requestCode} (${item.equipmentName}) [${item.statusLabel}]: ${itemUrl}`
		);
	}

	await getTransporter().sendMail({
		from: SMTP_FROM,
		to: params.to,
		subject: `[SiPeraLab] Tautan Akses Status Peminjaman #${primaryItem.requestCode}`,
		html,
		text: textLines.join('\n')
	});
}

export interface CancellationEmailParams {
	to: string;
	borrowerName: string;
	requestCode: string;
	equipmentName: string;
	quantity: number;
}

/**
 * Send confirmation email after a borrower cancels a request before physical handover.
 */
export async function sendCancellationConfirmationEmail(
	params: CancellationEmailParams
): Promise<void> {
	const baseUrl = PUBLIC_APP_URL.replace(/\/+$/, '');
	const catalogUrl = `${baseUrl}/equipment`;

	const html = renderEmailShell({
		preheader: `Permohonan peminjaman #${params.requestCode} telah dibatalkan.`,
		title: `Permohonan #${params.requestCode} Dibatalkan`,
		bodyHtml: `
			<p style="margin:0 0 14px;">Halo <strong>${escapeHtml(params.borrowerName)}</strong>,</p>
			<p style="margin:0 0 16px;">
				Permohonan peminjaman Anda untuk <strong>${escapeHtml(params.equipmentName)} (${params.quantity} unit)</strong>
				dengan kode transaksi <strong>#${escapeHtml(params.requestCode)}</strong> telah berhasil dibatalkan.
			</p>
			<p style="margin:0;">
				Kuota unit telah dikembalikan ke katalog peralatan laboratorium. Anda dapat mengajukan peminjaman baru kapan saja.
			</p>
		`,
		ctaLabel: 'Lihat Katalog Peralatan',
		ctaUrl: catalogUrl,
		footerNote:
			'Email ini dikirim otomatis oleh sistem SiPeraLab sebagai bukti pembatalan transaksi sebelum serah-terima fisik.'
	});

	const text = [
		`Halo ${params.borrowerName},`,
		'',
		`Permohonan peminjaman #${params.requestCode} (${params.equipmentName}, ${params.quantity} unit) telah dibatalkan.`,
		'Kuota unit telah dikembalikan ke katalog peralatan laboratorium.',
		'',
		`Katalog Peralatan: ${catalogUrl}`
	].join('\n');

	await getTransporter().sendMail({
		from: SMTP_FROM,
		to: params.to,
		subject: `[SiPeraLab] Konfirmasi Pembatalan Peminjaman #${params.requestCode}`,
		html,
		text
	});
}

export interface ApprovalQrEmailParams {
	to: string;
	borrowerName: string;
	requestCode: string;
	equipmentName: string;
	quantity: number;
	pickupDisplay: string;
	effectiveDueDisplay: string;
	storageLocation: string;
	approverName: string;
	statusMagicToken: string;
}

/**
 * Send approval confirmation email with direct Magic Link to open the signed Digital QR Ticket.
 */
export async function sendApprovalWithQrEmail(params: ApprovalQrEmailParams): Promise<void> {
	const baseUrl = PUBLIC_APP_URL.replace(/\/+$/, '');
	const ticketUrl = `${baseUrl}/requests/verify?token=${encodeURIComponent(params.statusMagicToken)}`;

	const html = renderEmailShell({
		preheader: `Permohonan #${params.requestCode} disetujui! Tiket QR pengambilan Anda sudah siap.`,
		title: `Permohonan #${params.requestCode} Disetujui`,
		bodyHtml: `
			<p style="margin:0 0 14px;">Halo <strong>${escapeHtml(params.borrowerName)}</strong>,</p>
			<p style="margin:0 0 16px;">
				Kabar baik! Permohonan peminjaman Anda telah disetujui oleh <strong>${escapeHtml(params.approverName)}</strong>.
				Tiket QR bertanda tangan digital kini sudah aktif untuk pengambilan perangkat di loket laboratorium.
			</p>
			<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#F4F5F7;border:1px solid #E5E7EB;border-radius:12px;padding:14px 16px;font-size:13px;">
				<tr><td style="padding:4px 0;color:#6B7280;">Kode Transaksi</td><td style="padding:4px 0;font-weight:700;text-align:right;">#${escapeHtml(params.requestCode)}</td></tr>
				<tr><td style="padding:4px 0;color:#6B7280;">Peralatan</td><td style="padding:4px 0;font-weight:600;text-align:right;">${escapeHtml(params.equipmentName)} (${params.quantity} unit)</td></tr>
				<tr><td style="padding:4px 0;color:#6B7280;">Jadwal Ambil</td><td style="padding:4px 0;font-weight:600;text-align:right;">${escapeHtml(params.pickupDisplay)}</td></tr>
				<tr><td style="padding:4px 0;color:#6B7280;">Lokasi Loket</td><td style="padding:4px 0;font-weight:600;text-align:right;">${escapeHtml(params.storageLocation)}</td></tr>
				<tr><td style="padding:4px 0;color:#6B7280;">Jatuh Tempo Efektif</td><td style="padding:4px 0;font-weight:700;text-align:right;color:#D95D14;">${escapeHtml(params.effectiveDueDisplay)}</td></tr>
			</table>
		`,
		ctaLabel: 'Buka Tiket QR Pengambilan',
		ctaUrl: ticketUrl,
		footerNote:
			'Tunjukkan Tiket QR dari tautan di atas kepada petugas PIC saat pengambilan unit untuk inspeksi fisik dan penerbitan BAST.'
	});

	const text = [
		`Halo ${params.borrowerName},`,
		'',
		`Permohonan peminjaman #${params.requestCode} telah DISETUJUI oleh ${params.approverName}.`,
		`- Peralatan: ${params.equipmentName} (${params.quantity} unit)`,
		`- Jadwal Ambil: ${params.pickupDisplay}`,
		`- Lokasi: ${params.storageLocation}`,
		`- Jatuh Tempo Efektif: ${params.effectiveDueDisplay}`,
		'',
		'Buka Tiket QR Pengambilan Anda melalui tautan berikut:',
		ticketUrl
	].join('\n');

	await getTransporter().sendMail({
		from: SMTP_FROM,
		to: params.to,
		subject: `[SiPeraLab] Disetujui! Tiket QR Pengambilan #${params.requestCode}`,
		html,
		text
	});
}

export interface RejectionEmailParams {
	to: string;
	borrowerName: string;
	requestCode: string;
	equipmentName: string;
	quantity: number;
	rejectionReason: string;
	picName: string;
}

/**
 * Send rejection notification email containing the PIC's reason.
 */
export async function sendRejectionNotificationEmail(params: RejectionEmailParams): Promise<void> {
	const baseUrl = PUBLIC_APP_URL.replace(/\/+$/, '');
	const catalogUrl = `${baseUrl}/equipment`;

	const html = renderEmailShell({
		preheader: `Permohonan #${params.requestCode} belum dapat disetujui oleh PIC Laboratorium.`,
		title: `Permohonan #${params.requestCode} Ditolak`,
		bodyHtml: `
			<p style="margin:0 0 14px;">Halo <strong>${escapeHtml(params.borrowerName)}</strong>,</p>
			<p style="margin:0 0 16px;">
				Mohon maaf, permohonan peminjaman Anda untuk <strong>${escapeHtml(params.equipmentName)} (${params.quantity} unit)</strong>
				belum dapat disetujui oleh <strong>${escapeHtml(params.picName)}</strong>.
			</p>
			<div style="background-color:#FEE2E2;border:1px solid #FCA5A5;border-radius:12px;padding:14px 16px;font-size:13px;color:#991B1B;">
				<div style="font-weight:700;margin-bottom:4px;">Alasan Penolakan PIC:</div>
				<div>${escapeHtml(params.rejectionReason)}</div>
			</div>
			<p style="margin:16px 0 0;">
				Anda dapat memilih jadwal atau perangkat alternatif yang tersedia pada katalog peralatan SiPeraLab.
			</p>
		`,
		ctaLabel: 'Cari Peralatan Lain di Katalog',
		ctaUrl: catalogUrl,
		footerNote:
			'Jika membutuhkan klarifikasi lebih lanjut mengenai penolakan ini, silakan hubungi loket Laboratorium Informatika.'
	});

	const text = [
		`Halo ${params.borrowerName},`,
		'',
		`Mohon maaf, permohonan peminjaman #${params.requestCode} (${params.equipmentName}, ${params.quantity} unit) ditolak oleh ${params.picName}.`,
		`Alasan penolakan: ${params.rejectionReason}`,
		'',
		`Cari peralatan lain: ${catalogUrl}`
	].join('\n');

	await getTransporter().sendMail({
		from: SMTP_FROM,
		to: params.to,
		subject: `[SiPeraLab] Permohonan Peminjaman #${params.requestCode} Ditolak`,
		html,
		text
	});
}

export interface ManualReminderEmailParams {
	to: string;
	borrowerName: string;
	requestCode: string;
	equipmentName: string;
	quantity: number;
	effectiveDueDisplay: string;
	isOverdue: boolean;
	picName: string;
}

/**
 * Send manual PIC due-today or overdue reminder email to the borrower (PRD-03 FR-5).
 */
export async function sendManualReminderEmail(params: ManualReminderEmailParams): Promise<void> {
	const baseUrl = PUBLIC_APP_URL.replace(/\/+$/, '');
	const lookupUrl = `${baseUrl}/requests/lookup`;

	const title = params.isOverdue
		? `Peringatan Keterlambatan #${params.requestCode}`
		: `Pengingat Jatuh Tempo Hari Ini #${params.requestCode}`;

	const html = renderEmailShell({
		preheader: params.isOverdue
			? `Pengembalian ${params.equipmentName} telah melewati batas jatuh tempo.`
			: `Pengembalian ${params.equipmentName} jatuh tempo hari ini.`,
		title,
		bodyHtml: `
			<p style="margin:0 0 14px;">Halo <strong>${escapeHtml(params.borrowerName)}</strong>,</p>
			<p style="margin:0 0 16px;">
				${
					params.isOverdue
						? `Peminjaman perangkat <strong>${escapeHtml(params.equipmentName)} (${params.quantity} unit)</strong> telah melewati batas jatuh tempo efektif (<strong>${escapeHtml(params.effectiveDueDisplay)}</strong>). Mohon segera mengembalikan perangkat ke loket laboratorium untuk menghindari perpanjangan sanksi.`
						: `Mengingatkan bahwa peminjaman perangkat <strong>${escapeHtml(params.equipmentName)} (${params.quantity} unit)</strong> jatuh tempo pada <strong>${escapeHtml(params.effectiveDueDisplay)}</strong>. Harap kembalikan unit beserta seluruh aksesorinya sebelum loket tutup.`
				}
			</p>
			<p style="margin:0;font-size:13px;color:#6B7280;">
				Pengingat dikirim oleh PIC: <strong>${escapeHtml(params.picName)}</strong>
			</p>
		`,
		ctaLabel: 'Lihat Status Peminjaman',
		ctaUrl: lookupUrl,
		footerNote:
			'Keterlambatan pengembalian melewati batas jatuh tempo dikenakan sanksi penangguhan 14 hari kerja sesuai regulasi laboratorium.'
	});

	const text = [
		`Halo ${params.borrowerName},`,
		'',
		params.isOverdue
			? `PERINGATAN KETERLAMBATAN: Peminjaman #${params.requestCode} (${params.equipmentName}, ${params.quantity} unit) melewati jatuh tempo ${params.effectiveDueDisplay}. Segera kembalikan ke loket lab.`
			: `PENGINGAT JATUH TEMPO: Peminjaman #${params.requestCode} (${params.equipmentName}, ${params.quantity} unit) jatuh tempo pada ${params.effectiveDueDisplay}.`,
		'',
		`Dikirim oleh PIC: ${params.picName}`,
		`Cek status: ${lookupUrl}`
	].join('\n');

	await getTransporter().sendMail({
		from: SMTP_FROM,
		to: params.to,
		subject: params.isOverdue
			? `[SiPeraLab] Peringatan Terlambat Pengembalian #${params.requestCode}`
			: `[SiPeraLab] Pengingat Jatuh Tempo Hari Ini #${params.requestCode}`,
		html,
		text
	});
}

export interface HandoverConfirmationEmailParams {
	to: string;
	borrowerName: string;
	requestCode: string;
	equipmentName: string;
	quantity: number;
	picName: string;
	conditionLabel: string;
	checkedSummary: string;
	effectiveDueDisplay: string;
	bastPath: string;
	action: 'CHECKOUT' | 'CHECKIN';
	wasLate?: boolean;
}

/**
 * Send Indonesian handover (checkout) or return (checkin) confirmation email with BAST PDF notice.
 */
export async function sendHandoverConfirmationEmail(
	params: HandoverConfirmationEmailParams
): Promise<void> {
	const baseUrl = PUBLIC_APP_URL.replace(/\/+$/, '');
	const statusUrl = `${baseUrl}/requests/${encodeURIComponent(params.requestCode)}`;
	const isCheckout = params.action === 'CHECKOUT';

	const title = isCheckout
		? `Serah-Terima Pengambilan Selesai #${params.requestCode}`
		: `Pengembalian Unit Diterima #${params.requestCode}`;

	const intro = isCheckout
		? `Serah-terima fisik perangkat <strong>${escapeHtml(params.equipmentName)} (${params.quantity} unit)</strong> telah dikonfirmasi oleh PIC <strong>${escapeHtml(params.picName)}</strong>. Harap menjaga keutuhan unit dan mengembalikannya sebelum batas jatuh tempo efektif.`
		: `Pengembalian perangkat <strong>${escapeHtml(params.equipmentName)} (${params.quantity} unit)</strong> telah diperiksa dan diterima oleh PIC <strong>${escapeHtml(params.picName)}</strong>. Terima kasih telah menggunakan layanan SiPeraLab.`;

	const lateNotice =
		!isCheckout && params.wasLate
			? `<div style="margin:14px 0 0;background-color:#FEE2E2;border:1px solid #FCA5A5;border-radius:12px;padding:12px 14px;font-size:13px;color:#991B1B;">
					<strong>Catatan Keterlambatan:</strong> Pengembalian tercatat melewati batas jatuh tempo efektif. Sesuai regulasi lab, penangguhan 14 hari kerja dapat berlaku.
				</div>`
			: '';

	const html = renderEmailShell({
		preheader: isCheckout
			? `BAST pengambilan #${params.requestCode} telah diterbitkan.`
			: `BAST pengembalian #${params.requestCode} telah diterbitkan.`,
		title,
		bodyHtml: `
			<p style="margin:0 0 14px;">Halo <strong>${escapeHtml(params.borrowerName)}</strong>,</p>
			<p style="margin:0 0 16px;">${intro}</p>
			<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#F4F5F7;border:1px solid #E5E7EB;border-radius:12px;padding:14px 16px;font-size:13px;">
				<tr><td style="padding:4px 0;color:#6B7280;">Kode Transaksi</td><td style="padding:4px 0;font-weight:700;text-align:right;">#${escapeHtml(params.requestCode)}</td></tr>
				<tr><td style="padding:4px 0;color:#6B7280;">Kondisi Fisik</td><td style="padding:4px 0;font-weight:600;text-align:right;">${escapeHtml(params.conditionLabel)}</td></tr>
				<tr><td style="padding:4px 0;color:#6B7280;">Checklist Kelengkapan</td><td style="padding:4px 0;font-weight:600;text-align:right;">${escapeHtml(params.checkedSummary)}</td></tr>
				<tr><td style="padding:4px 0;color:#6B7280;">${isCheckout ? 'Batas Pengembalian' : 'Petugas Inspeksi'}</td><td style="padding:4px 0;font-weight:600;text-align:right;${isCheckout ? 'color:#D95D14;' : ''}">${escapeHtml(isCheckout ? params.effectiveDueDisplay : params.picName)}</td></tr>
			</table>
			${lateNotice}
		`,
		ctaLabel: 'Lihat Status & Unduh BAST PDF',
		ctaUrl: statusUrl,
		footerNote:
			'Dokumen Berita Acara Serah-Terima (BAST) PDF resmi kini aktif dan dapat diunduh melalui halaman status transaksi Anda.'
	});

	const text = [
		`Halo ${params.borrowerName},`,
		'',
		isCheckout
			? `Serah-terima pengambilan #${params.requestCode} (${params.equipmentName}, ${params.quantity} unit) selesai diperiksa oleh ${params.picName}.`
			: `Pengembalian #${params.requestCode} (${params.equipmentName}, ${params.quantity} unit) telah diterima oleh ${params.picName}.`,
		`- Kondisi Fisik: ${params.conditionLabel}`,
		`- Checklist Kelengkapan: ${params.checkedSummary}`,
		isCheckout ? `- Batas Pengembalian Efektif: ${params.effectiveDueDisplay}` : '',
		!isCheckout && params.wasLate
			? '- Catatan: Pengembalian melewati batas jatuh tempo efektif.'
			: '',
		'',
		`Lihat status & unduh BAST PDF: ${statusUrl}`
	]
		.filter(Boolean)
		.join('\n');

	await getTransporter().sendMail({
		from: SMTP_FROM,
		to: params.to,
		subject: isCheckout
			? `[SiPeraLab] BAST Pengambilan Unit #${params.requestCode}`
			: `[SiPeraLab] BAST Pengembalian Unit #${params.requestCode}`,
		html,
		text
	});
}

export interface PenaltyAppliedEmailParams {
	to: string;
	borrowerName: string;
	borrowerIdNumber: string;
	requestCode: string;
	equipmentName: string;
	daysLate: number;
	blockedUntilDisplay: string;
	reason: string;
}

/**
 * Send Indonesian 14-working-day penalty notification email after a late return (PRD-05 FR-3).
 */
export async function sendPenaltyAppliedEmail(params: PenaltyAppliedEmailParams): Promise<void> {
	const baseUrl = PUBLIC_APP_URL.replace(/\/+$/, '');
	const guideUrl = `${baseUrl}/guide`;

	const html = renderEmailShell({
		preheader: `Penangguhan 14 hari kerja diterapkan hingga ${params.blockedUntilDisplay}.`,
		title: `Pemberitahuan Penangguhan 14 Hari Kerja (#${params.requestCode})`,
		bodyHtml: `
			<p style="margin:0 0 14px;">Halo <strong>${escapeHtml(params.borrowerName)}</strong>,</p>
			<p style="margin:0 0 16px;">
				Karena pengembalian perangkat <strong>${escapeHtml(params.equipmentName)}</strong> pada transaksi
				<strong>#${escapeHtml(params.requestCode)}</strong> melewati batas jatuh tempo efektif
				(terlambat <strong>${params.daysLate} hari</strong>), sistem SiPeraLab menerapkan masa jeda
				(penangguhan hak peminjaman) selama <strong>14 hari kerja</strong>.
			</p>
			<div style="background-color:#FEE2E2;border:1px solid #FCA5A5;border-radius:12px;padding:14px 16px;font-size:13px;color:#991B1B;">
				<div style="font-weight:700;margin-bottom:6px;">Detail Penangguhan Akun Peminjam</div>
				<div>NIM / NIP: <strong>${escapeHtml(params.borrowerIdNumber)}</strong></div>
				<div>Alasan: ${escapeHtml(params.reason)}</div>
				<div style="margin-top:4px;">Berlaku Hingga: <strong>${escapeHtml(params.blockedUntilDisplay)}</strong></div>
			</div>
			<p style="margin:16px 0 0;font-size:13px;color:#6B7280;">
				Selama masa penangguhan berlangsung, pengajuan peminjaman baru tidak dapat diproses. Jika terdapat kendala administratif atau keadaan kahar, silakan hubungi PIC Laboratorium.
			</p>
		`,
		ctaLabel: 'Baca Regulasi Laboratorium',
		ctaUrl: guideUrl,
		footerNote:
			'Pemberitahuan ini dikirim otomatis oleh mesin penalti SiPeraLab (14 hari kerja tidak termasuk akhir pekan dan hari libur lab).'
	});

	const text = [
		`Halo ${params.borrowerName},`,
		'',
		`PEMBERITAHUAN PENANGGUHAN 14 HARI KERJA (#${params.requestCode})`,
		`Pengembalian ${params.equipmentName} tercatat terlambat ${params.daysLate} hari.`,
		`- NIM/NIP: ${params.borrowerIdNumber}`,
		`- Alasan: ${params.reason}`,
		`- Penangguhan Berlaku Hingga: ${params.blockedUntilDisplay}`,
		'',
		`Regulasi Laboratorium: ${guideUrl}`
	].join('\n');

	await getTransporter().sendMail({
		from: SMTP_FROM,
		to: params.to,
		subject: `[SiPeraLab] Penangguhan Peminjaman 14 Hari Kerja (#${params.requestCode})`,
		html,
		text
	});
}

export interface AutomatedReminderEmailParams {
	to: string;
	borrowerName: string;
	requestCode: string;
	equipmentName: string;
	quantity: number;
	effectiveDueDisplay: string;
	notificationType: 'DUE_TODAY' | 'OVERDUE';
	daysLate?: number;
}

/**
 * Send deduplicated automated H-0 (DUE_TODAY) or OVERDUE reminder email from the daily cron sweep.
 */
export async function sendAutomatedReminderEmail(
	params: AutomatedReminderEmailParams
): Promise<void> {
	const baseUrl = PUBLIC_APP_URL.replace(/\/+$/, '');
	const lookupUrl = `${baseUrl}/requests/lookup`;
	const isOverdue = params.notificationType === 'OVERDUE';

	const title = isOverdue
		? `Peringatan Keterlambatan Pengembalian #${params.requestCode}`
		: `Pengingat Jatuh Tempo Hari Ini #${params.requestCode}`;

	const html = renderEmailShell({
		preheader: isOverdue
			? `Peminjaman #${params.requestCode} telah melewati batas jatuh tempo efektif.`
			: `Peminjaman #${params.requestCode} jatuh tempo hari ini (${params.effectiveDueDisplay}).`,
		title,
		bodyHtml: `
			<p style="margin:0 0 14px;">Halo <strong>${escapeHtml(params.borrowerName)}</strong>,</p>
			<p style="margin:0 0 16px;">
				${
					isOverdue
						? `Peminjaman <strong>${escapeHtml(params.equipmentName)} (${params.quantity} unit)</strong> pada transaksi <strong>#${escapeHtml(params.requestCode)}</strong> telah melewati batas jatuh tempo efektif${params.daysLate ? ` (${params.daysLate} hari terlambat)` : ''}. Harap segera kembalikan perangkat ke loket Laboratorium Informatika.`
						: `Mengingatkan bahwa peminjaman <strong>${escapeHtml(params.equipmentName)} (${params.quantity} unit)</strong> pada transaksi <strong>#${escapeHtml(params.requestCode)}</strong> jatuh tempo hari ini. Pastikan seluruh aksesori lengkap saat pengembalian.`
				}
			</p>
			<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:${isOverdue ? '#FEE2E2' : '#FEF3C7'};border:1px solid ${isOverdue ? '#FCA5A5' : '#FCD34D'};border-radius:12px;padding:14px 16px;font-size:13px;">
				<tr><td style="padding:3px 0;color:#6B7280;">Kode Transaksi</td><td style="padding:3px 0;font-weight:700;text-align:right;color:#18181B;">#${escapeHtml(params.requestCode)}</td></tr>
				<tr><td style="padding:3px 0;color:#6B7280;">Batas Pengembalian Efektif</td><td style="padding:3px 0;font-weight:700;text-align:right;color:${isOverdue ? '#B91C1C' : '#B45309'};">${escapeHtml(params.effectiveDueDisplay)}</td></tr>
			</table>
		`,
		ctaLabel: 'Buka Status & Tiket QR',
		ctaUrl: lookupUrl,
		footerNote:
			'Keterlambatan pengembalian melewati batas jatuh tempo dikenakan sanksi penangguhan otomatis selama 14 hari kerja.'
	});

	const text = [
		`Halo ${params.borrowerName},`,
		'',
		isOverdue
			? `PERINGATAN TERLAMBAT (#${params.requestCode}): ${params.equipmentName} (${params.quantity} unit) telah melewati batas jatuh tempo ${params.effectiveDueDisplay}. Segera kembalikan ke loket lab.`
			: `PENGINGAT JATUH TEMPO HARI INI (#${params.requestCode}): ${params.equipmentName} (${params.quantity} unit) jatuh tempo pada ${params.effectiveDueDisplay}.`,
		'',
		`Buka status & tiket QR: ${lookupUrl}`
	].join('\n');

	await getTransporter().sendMail({
		from: SMTP_FROM,
		to: params.to,
		subject: isOverdue
			? `[SiPeraLab] Peringatan Terlambat #${params.requestCode}`
			: `[SiPeraLab] Pengingat Jatuh Tempo Hari Ini #${params.requestCode}`,
		html,
		text
	});
}
