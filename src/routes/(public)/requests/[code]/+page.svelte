<script lang="ts">
	import { enhance } from '$app/forms';
	import { resolve } from '$app/paths';
	import {
		TriangleAlert,
		Check,
		CircleCheck,
		Clock,
		Download,
		FileText,
		LoaderCircle,
		Lock,
		Mail,
		MapPin,
		QrCode,
		X,
		CircleX
	} from 'lucide-svelte';
	import EquipmentArtwork from '#lib/components/EquipmentArtwork.svelte';
	import {
		BORROWER_ROLE_LABELS,
		LOAN_STATUS_META,
		formatWibDateTime,
		formatWibShortStamp
	} from '#lib/domain/loan.ts';
	import type { LoanStatus } from '#lib/server/db/schema.ts';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	let cancelModalOpen = $state(false);
	let cancelling = $state(false);
	let requestingAccess = $state(false);

	// 5-Step Horizontal Stepper logic matching 05-public-request-status-qr.png
	function getActiveStepIndex(status: LoanStatus): number {
		switch (status) {
			case 'PENDING_VERIFICATION':
				return 0;
			case 'PENDING_APPROVAL':
				return 1;
			case 'APPROVED':
				return 2;
			case 'BORROWED':
			case 'OVERDUE':
				return 3;
			case 'RETURNED':
				return 5; // all 5 completed
			default:
				return -1; // CANCELLED / REJECTED / EXPIRED
		}
	}

	const statusMeta = $derived(data.authorized ? LOAN_STATUS_META[data.loan.status] : null);
	const activeStep = $derived(data.authorized ? getActiveStepIndex(data.loan.status) : -1);

	const stepperItems = $derived.by(() => {
		if (!data.authorized) return [];
		const loan = data.loan;
		const isTerminated =
			loan.status === 'CANCELLED' || loan.status === 'REJECTED' || loan.status === 'EXPIRED';

		return [
			{
				num: 1,
				title: 'Email Terverifikasi',
				subtitle: loan.verifiedAt ? formatWibShortStamp(loan.verifiedAt) : 'Menunggu klik tautan',
				state: loan.verifiedAt
					? ('done' as const)
					: activeStep === 0
						? ('current' as const)
						: ('upcoming' as const)
			},
			{
				num: 2,
				title: 'Review PIC Lab',
				subtitle: loan.approvedAt
					? formatWibShortStamp(loan.approvedAt)
					: loan.status === 'REJECTED'
						? 'Ditolak'
						: 'Menunggu persetujuan',
				state: loan.approvedAt
					? ('done' as const)
					: !isTerminated && activeStep === 1
						? ('current' as const)
						: ('upcoming' as const)
			},
			{
				num: 3,
				title: 'Tiket QR Terbit',
				subtitle:
					activeStep === 2
						? 'Tahap Saat Ini'
						: loan.checkedOutAt
							? 'QR Terverifikasi'
							: 'Menunggu disetujui',
				state:
					activeStep > 2
						? ('done' as const)
						: !isTerminated && activeStep === 2
							? ('current' as const)
							: ('upcoming' as const)
			},
			{
				num: 4,
				title: 'Sedang Dipinjam',
				subtitle: loan.checkedOutAt
					? formatWibShortStamp(loan.checkedOutAt)
					: 'Menunggu Pengambilan',
				state:
					activeStep > 3
						? ('done' as const)
						: !isTerminated && activeStep === 3
							? ('current' as const)
							: ('upcoming' as const)
			},
			{
				num: 5,
				title: 'Dikembalikan',
				subtitle: loan.returnedAt
					? formatWibShortStamp(loan.returnedAt)
					: `Batas ${formatWibShortStamp(loan.effectiveDueAt).split(',')[0]}`,
				state: loan.status === 'RETURNED' ? ('done' as const) : ('upcoming' as const)
			}
		];
	});
</script>

<svelte:head>
	<title>
		Status #{data.authorized ? data.loan.requestCode : data.requestCode} — SiPeraLab
	</title>
</svelte:head>

<div class="mx-auto max-w-7xl px-4 pt-8 sm:px-6">
	{#if !data.authorized}
		<!-- Protected Magic Link Gate (Zero borrower PII leaked!) -->
		<div
			class="mx-auto max-w-lg rounded-2xl border border-border-subtle bg-surface p-6 shadow-xs sm:p-8"
		>
			<div class="flex h-12 w-12 items-center justify-center rounded-2xl bg-slate-dark text-white">
				<Lock size={22} strokeWidth={1.75} />
			</div>
			<h1 class="mt-4 text-2xl font-bold text-ink">Akses Status #{data.requestCode}</h1>
			<p class="mt-2 text-sm leading-relaxed text-ink-muted">
				Halaman status dan Tiket QR dilindungi oleh Magic Link agar data pribadi peminjam tetap
				aman. Kirim tautan akses sekali klik ke email institusi yang terdaftar pada transaksi ini.
			</p>

			<form
				method="POST"
				action="?/requestAccess"
				{@attach enhance(() => {
					requestingAccess = true;
					return async ({ update }) => {
						requestingAccess = false;
						await update();
					};
				})}
				class="mt-6 space-y-4"
			>
				{#if form && 'action' in form && form.action === 'requestAccess' && 'sent' in form && form.sent}
					<div
						class="flex items-start gap-2.5 rounded-xl bg-status-success-bg p-4 text-xs text-status-success-text"
						role="status"
					>
						<CircleCheck size={16} strokeWidth={1.75} class="mt-0.5 shrink-0" />
						<span>
							Tautan Magic Link telah dikirim ke
							<strong>{form.maskedEmail ?? 'email institusi terdaftar'}</strong>. Buka email Anda
							(atau Mailpit di <code class="font-bold">localhost:8025</code>) untuk mengakses
							halaman ini.
						</span>
					</div>
				{:else if form && 'errorMessage' in form && form.errorMessage}
					<p class="text-xs font-medium text-status-danger-text" role="alert">
						{form.errorMessage}
					</p>
				{/if}

				<button
					type="submit"
					disabled={requestingAccess}
					class="inline-flex w-full items-center justify-center gap-2 rounded-full bg-brand px-5 py-3 text-sm font-semibold text-white transition-colors hover:bg-brand-hover disabled:opacity-60"
				>
					{#if requestingAccess}
						<LoaderCircle size={16} strokeWidth={1.75} class="animate-spin" />
						<span>Mengirim Magic Link...</span>
					{:else}
						<Mail size={16} strokeWidth={1.75} />
						<span>Kirim Magic Link ke Email Terdaftar</span>
					{/if}
				</button>
			</form>

			<div class="mt-5 text-center">
				<a
					href={resolve('/(public)/requests/lookup')}
					class="text-xs font-semibold text-ink-muted hover:text-brand"
				>
					Cari transaksi lain berdasarkan email &rarr;
				</a>
			</div>
		</div>
	{:else}
		<!-- Verified / Cancelled Toast Banners -->
		{#if data.justVerified}
			<div
				class="mb-5 flex items-center gap-2.5 rounded-2xl border border-status-success-text/20 bg-status-success-bg px-4 py-3 text-sm font-medium text-status-success-text"
				role="status"
			>
				<CircleCheck size={18} strokeWidth={1.75} class="shrink-0" />
				<span>
					Email kampus berhasil diverifikasi! Permohonan Anda kini berada dalam antrean persetujuan
					PIC Laboratorium.
				</span>
			</div>
		{:else if data.alreadyVerified}
			<div
				class="mb-5 flex items-center gap-2.5 rounded-2xl border border-status-info-text/20 bg-status-info-bg px-4 py-3 text-sm font-medium text-status-info-text"
				role="status"
			>
				<CircleCheck size={18} strokeWidth={1.75} class="shrink-0" />
				<span>Email untuk permohonan ini sudah terverifikasi sebelumnya.</span>
			</div>
		{/if}

		{#if form && 'cancelled' in form && form.cancelled}
			<div
				class="mb-5 flex items-center gap-2.5 rounded-2xl border border-border-subtle bg-surface-muted px-4 py-3 text-sm font-medium text-ink"
				role="status"
			>
				<CircleCheck size={18} strokeWidth={1.75} class="shrink-0 text-status-success-text" />
				<span>
					Permohonan #{data.loan.requestCode} berhasil dibatalkan dan kuota stok dikembalikan.
				</span>
			</div>
		{:else if form && 'errorMessage' in form && form.errorMessage}
			<div
				class="mb-5 flex items-center gap-2.5 rounded-2xl border border-status-danger-text/20 bg-status-danger-bg px-4 py-3 text-sm font-medium text-status-danger-text"
				role="alert"
			>
				<TriangleAlert size={18} strokeWidth={1.75} class="shrink-0" />
				<span>{form.errorMessage}</span>
			</div>
		{/if}

		<!-- Top Header Row -->
		<header class="flex flex-wrap items-end justify-between gap-4">
			<div>
				<p class="text-xs font-semibold text-ink-muted">Status Permohonan Peminjaman</p>
				<div class="mt-1 flex flex-wrap items-center gap-3">
					<h1 class="text-3xl font-bold text-ink tabular-nums sm:text-4xl">
						#{data.loan.requestCode}
					</h1>
					{#if statusMeta}
						<span
							class={[
								'inline-flex items-center gap-1.5 rounded-full px-3.5 py-1 text-xs font-semibold',
								statusMeta.tone === 'success' && 'bg-status-success-bg text-status-success-text',
								statusMeta.tone === 'warning' && 'bg-status-warning-bg text-status-warning-text',
								statusMeta.tone === 'danger' && 'bg-status-danger-bg text-status-danger-text',
								statusMeta.tone === 'info' && 'bg-status-info-bg text-status-info-text',
								statusMeta.tone === 'neutral' && 'bg-surface-muted text-ink-muted'
							]}
						>
							{#if statusMeta.tone === 'success'}
								<CircleCheck size={14} strokeWidth={1.75} />
							{:else if statusMeta.tone === 'danger'}
								<TriangleAlert size={14} strokeWidth={1.75} />
							{:else}
								<Clock size={14} strokeWidth={1.75} />
							{/if}
							<span>{statusMeta.label}</span>
						</span>
					{/if}
				</div>
			</div>

			<p class="text-xs text-ink-muted tabular-nums">
				Diajukan pada {formatWibDateTime(data.loan.createdAt, { shortMonth: true })}
			</p>
		</header>

		<!-- Rejection / Cancellation Banner -->
		{#if data.loan.status === 'REJECTED'}
			<div
				class="mt-5 flex items-start gap-3 rounded-2xl border border-status-danger-text/25 bg-status-danger-bg p-4 text-sm text-status-danger-text"
			>
				<CircleX size={20} strokeWidth={1.75} class="mt-0.5 shrink-0" />
				<div>
					<p class="font-bold">Permohonan Ditolak oleh PIC Laboratorium</p>
					{#if data.loan.rejectionReason}
						<p class="mt-1">Alasan: {data.loan.rejectionReason}</p>
					{/if}
				</div>
			</div>
		{:else if data.loan.status === 'CANCELLED'}
			<div
				class="mt-5 flex items-start gap-3 rounded-2xl border border-border-subtle bg-surface-muted p-4 text-sm text-ink-muted"
			>
				<CircleX size={20} strokeWidth={1.75} class="mt-0.5 shrink-0 text-ink-muted" />
				<div>
					<p class="font-bold text-ink">Permohonan Telah Dibatalkan</p>
					<p class="mt-0.5">
						Transaksi ini dibatalkan sebelum serah-terima fisik. Silakan ajukan permohonan baru di
						katalog jika Anda masih membutuhkan perangkat.
					</p>
				</div>
			</div>
		{/if}

		<!-- 5-Step Horizontal Status Stepper -->
		<section
			class="mt-6 rounded-2xl border border-border-subtle bg-surface p-5 sm:p-6"
			aria-label="Tahapan status peminjaman"
		>
			<ol class="grid grid-cols-1 gap-4 sm:grid-cols-5">
				{#each stepperItems as step (step.num)}
					<li class="flex items-center gap-3 sm:flex-col sm:text-center">
						<div
							class={[
								'flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-sm font-bold tabular-nums',
								step.state === 'done' && 'bg-status-success-text text-white',
								step.state === 'current' && 'bg-brand text-white ring-4 ring-brand-soft',
								step.state === 'upcoming' && 'bg-surface-muted text-ink-muted'
							]}
						>
							{#if step.state === 'done'}
								<Check size={18} strokeWidth={2.25} />
							{:else if step.state === 'current' && step.num === 3}
								<QrCode size={18} strokeWidth={1.75} />
							{:else}
								{step.num}
							{/if}
						</div>

						<div class="min-w-0">
							<p class="text-xs font-bold text-ink">{step.title}</p>
							{#if step.state === 'current'}
								<span
									class="mt-1 inline-block rounded-full bg-brand-soft px-2.5 py-0.5 text-[11px] font-semibold text-brand"
								>
									Tahap Saat Ini
								</span>
							{:else}
								<p class="mt-0.5 text-[11px] text-ink-muted tabular-nums">{step.subtitle}</p>
							{/if}
						</div>
					</li>
				{/each}
			</ol>
		</section>

		<!-- Main 2-Column Content -->
		<div class="mt-6 grid grid-cols-1 items-start gap-6 lg:grid-cols-[380px_1fr]">
			<!-- LEFT COLUMN: Digital QR Pass Card -->
			<section
				class="overflow-hidden rounded-2xl border border-border-subtle bg-surface shadow-sm"
				aria-labelledby="qr-ticket-heading"
			>
				<!-- Dark Charcoal Header -->
				<div class="flex items-center justify-between bg-slate-dark px-5 py-4 text-white">
					<div class="flex items-center gap-2.5">
						<div
							class="flex h-8 w-8 items-center justify-center rounded-lg bg-slate-elevated text-brand"
						>
							<QrCode size={16} strokeWidth={1.75} />
						</div>
						<h2 id="qr-ticket-heading" class="text-sm font-bold text-white">
							Tiket Pengambilan Unit
						</h2>
					</div>
					<span class="text-xs font-semibold text-white/75 tabular-nums">
						#{data.loan.requestCode}
					</span>
				</div>

				<div class="p-6 text-center">
					{#if data.qrDataUrl}
						<div
							class="mx-auto inline-flex rounded-2xl border border-border-subtle bg-surface p-4 shadow-xs"
						>
							<img
								src={data.qrDataUrl}
								alt={`Tiket QR bertanda tangan untuk ${data.loan.requestCode}`}
								class="h-52 w-52 object-contain"
							/>
						</div>

						<p class="mt-4 text-xs font-semibold text-ink">
							{data.loan.status === 'APPROVED'
								? 'Tunjukkan QR ini ke PIC Lab saat Pengambilan'
								: 'Tunjukkan QR ini ke PIC Lab saat Pengembalian'}
						</p>

						{#if data.qrTokenBadge}
							<div
								class="mt-2 inline-flex rounded-full border border-border-subtle bg-surface-muted px-3.5 py-1 text-[11px] font-bold tracking-wider text-ink-muted tabular-nums"
							>
								TOKEN: {data.qrTokenBadge}
							</div>
						{/if}
					{:else}
						<!-- Pending / Inactive QR Placeholder -->
						<div
							class="mx-auto flex h-56 w-56 flex-col items-center justify-center rounded-2xl border border-dashed border-border-subtle bg-surface-muted p-6 text-center"
						>
							<QrCode size={40} strokeWidth={1.5} class="text-ink-muted/60" />
							<p class="mt-3 text-xs font-bold text-ink">
								{#if data.loan.status === 'PENDING_APPROVAL'}
									Menunggu Persetujuan PIC
								{:else if data.loan.status === 'PENDING_VERIFICATION'}
									Menunggu Verifikasi Email
								{:else if data.loan.status === 'RETURNED'}
									Transaksi Selesai
								{:else}
									Tiket QR Tidak Aktif
								{/if}
							</p>
							<p class="mt-1 text-[11px] leading-relaxed text-ink-muted">
								{#if data.loan.status === 'PENDING_APPROVAL'}
									Tiket QR bertanda tangan HMAC-SHA256 akan otomatis muncul setelah PIC menyetujui
									pengajuan Anda.
								{:else if data.loan.status === 'RETURNED'}
									Unit telah dikembalikan dan diverifikasi oleh petugas laboratorium.
								{:else}
									Tiket QR hanya tersedia untuk permohonan yang disetujui.
								{/if}
							</p>
						</div>
					{/if}

					<!-- Pickup Schedule & Lab Location -->
					<dl
						class="mt-5 space-y-2.5 rounded-xl border border-border-subtle bg-surface-muted/70 p-4 text-left text-xs"
					>
						<div class="flex items-center justify-between gap-2">
							<dt class="flex items-center gap-1.5 text-ink-muted">
								<Clock size={14} strokeWidth={1.75} />
								<span>Jadwal Ambil</span>
							</dt>
							<dd class="font-bold text-ink tabular-nums">
								{formatWibDateTime(data.loan.pickupAt, { shortMonth: true })}
							</dd>
						</div>
						<div class="flex items-start justify-between gap-2">
							<dt class="flex shrink-0 items-center gap-1.5 text-ink-muted">
								<MapPin size={14} strokeWidth={1.75} />
								<span>Lokasi Lab</span>
							</dt>
							<dd class="text-right font-bold text-ink">{data.loan.equipment.storageLocation}</dd>
						</div>
					</dl>

					<!-- Download QR PNG CTA -->
					{#if data.qrDataUrl}
						<!-- eslint-disable svelte/no-navigation-without-resolve -- data URL PNG download -->
						<a
							href={data.qrDataUrl}
							download={`Tiket-QR-${data.loan.requestCode}.png`}
							class="mt-4 inline-flex w-full items-center justify-center gap-2 rounded-full border border-border-subtle bg-surface px-5 py-2.5 text-xs font-semibold text-ink transition-colors hover:bg-surface-muted"
						>
							<Download size={15} strokeWidth={1.75} />
							<span>Unduh Tiket QR (PNG)</span>
						</a>
						<!-- eslint-enable svelte/no-navigation-without-resolve -->
					{/if}
				</div>
			</section>

			<!-- RIGHT COLUMN: Borrower & Equipment Summary, BAST PDF, Cancel Action -->
			<div class="space-y-5">
				<!-- Data Peminjam & Perangkat -->
				<section
					class="rounded-2xl border border-border-subtle bg-surface p-6"
					aria-labelledby="borrower-summary-heading"
				>
					<h2 id="borrower-summary-heading" class="text-xl font-bold text-ink">
						Data Peminjam & Perangkat
					</h2>

					<dl class="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2">
						<div>
							<dt class="text-xs text-ink-muted">Nama Lengkap</dt>
							<dd class="mt-0.5 text-sm font-bold text-ink">
								{data.loan.borrowerName}
								<span class="ml-1 text-xs font-normal text-ink-muted">
									({BORROWER_ROLE_LABELS[data.loan.borrowerRole]})
								</span>
							</dd>
						</div>
						<div>
							<dt class="text-xs text-ink-muted">NIM / NIP / NIDN</dt>
							<dd class="mt-0.5 text-sm font-bold text-ink tabular-nums">
								{data.loan.borrowerIdNumber}
							</dd>
						</div>
						<div class="sm:col-span-2">
							<dt class="text-xs text-ink-muted">Email Institusi</dt>
							<dd class="mt-0.5 text-sm font-semibold text-ink">{data.loan.borrowerEmail}</dd>
						</div>
					</dl>

					<!-- Nested Equipment Card -->
					<div
						class="mt-5 flex flex-wrap items-center justify-between gap-4 rounded-xl border border-border-subtle bg-surface-muted/70 p-4"
					>
						<div class="flex items-center gap-4">
							<div class="w-20 shrink-0">
								<EquipmentArtwork
									name={data.loan.equipment.name}
									sku={data.loan.equipment.sku}
									category={data.loan.equipment.category}
									imageUrl={data.loan.equipment.imageUrl}
									variant="thumb"
								/>
							</div>
							<div>
								<a
									href={resolve('/(public)/equipment/[slug]', { slug: data.loan.equipment.slug })}
									class="text-sm font-bold text-ink hover:text-brand"
								>
									{data.loan.equipment.name}
								</a>
								<p class="mt-0.5 text-xs text-ink-muted tabular-nums">
									Jumlah: {data.loan.quantity} Unit • PIC: {data.loan.equipment.picName}
								</p>
							</div>
						</div>

						<span
							class="rounded-full border border-border-subtle bg-surface px-3 py-1 text-[11px] font-bold text-ink tabular-nums"
						>
							{data.loan.equipment.sku}
						</span>
					</div>

					<!-- Purpose -->
					<div class="mt-4">
						<p class="text-xs text-ink-muted">Keperluan Peminjaman</p>
						<p class="mt-1 text-sm leading-relaxed text-ink">{data.loan.purpose}</p>
					</div>

					<!-- Effective Return Deadline Bar -->
					<div
						class="mt-5 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-brand/25 bg-brand-soft px-4 py-3 text-xs"
					>
						<span class="inline-flex items-center gap-1.5 font-semibold text-brand">
							<Clock size={15} strokeWidth={1.75} />
							<span>Batas Pengembalian Efektif</span>
						</span>
						<span class="font-bold text-ink tabular-nums">
							{formatWibDateTime(data.loan.effectiveDueAt, { shortMonth: true })}
						</span>
					</div>
				</section>

				<!-- Berita Acara Serah-Terima (BAST PDF) Card -->
				<section
					class="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-border-subtle bg-surface p-5"
				>
					<div class="flex items-start gap-3.5">
						<div
							class="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-border-subtle bg-surface-muted text-ink-muted"
						>
							<FileText size={18} strokeWidth={1.75} />
						</div>
						<div>
							<h3 class="text-sm font-bold text-ink">Berita Acara Serah-Terima (BAST PDF)</h3>
							<p class="mt-0.5 text-xs text-ink-muted">
								{#if data.loan.hasBast}
									Dokumen BAST resmi telah diterbitkan setelah inspeksi fisik di loket lab.
								{:else}
									Dokumen resmi aktif otomatis setelah serah-terima fisik dan pemindaian QR selesai
									di loket lab.
								{/if}
							</p>
						</div>
					</div>

					{#if data.loan.hasBast && data.loan.bastPdfUrl}
						<!-- eslint-disable svelte/no-navigation-without-resolve -- API download endpoint -->
						<a
							href={data.loan.bastPdfUrl}
							target="_blank"
							rel="noopener noreferrer"
							class="inline-flex items-center gap-2 rounded-full bg-slate-dark px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-slate-elevated"
						>
							<Download size={14} strokeWidth={1.75} />
							<span>Unduh BAST</span>
						</a>
						<!-- eslint-enable svelte/no-navigation-without-resolve -->
					{:else}
						<button
							type="button"
							disabled
							class="inline-flex cursor-not-allowed items-center gap-2 rounded-full border border-border-subtle bg-surface-muted px-4 py-2 text-xs font-semibold text-ink-muted opacity-70"
						>
							<Lock size={14} strokeWidth={1.75} />
							<span>Unduh BAST</span>
						</button>
					{/if}
				</section>

				<!-- Cancel Footer Bar -->
				<div class="flex flex-wrap items-center justify-between gap-4 pt-1">
					<p class="text-xs text-ink-muted">
						Pembatalan hanya dapat dilakukan sebelum unit diserahkan secara fisik oleh PIC Lab.
					</p>

					{#if data.loan.canCancel}
						<button
							type="button"
							onclick={() => (cancelModalOpen = true)}
							class="inline-flex items-center gap-1.5 rounded-full border border-status-danger-text/40 bg-surface px-4 py-2 text-xs font-semibold text-status-danger-text transition-colors hover:bg-status-danger-bg"
						>
							<CircleX size={15} strokeWidth={1.75} />
							<span>Batalkan Permohonan</span>
						</button>
					{/if}
				</div>
			</div>
		</div>

		<!-- Cancellation Confirmation Modal -->
		{#if cancelModalOpen}
			<div
				class="fixed inset-0 z-50 flex items-center justify-center bg-slate-dark/60 p-4 backdrop-blur-xs"
				role="dialog"
				aria-modal="true"
				aria-labelledby="cancel-modal-title"
			>
				<div
					class="w-full max-w-md rounded-2xl border border-border-subtle bg-surface p-6 shadow-xl"
				>
					<div class="flex items-start justify-between gap-3">
						<div class="flex items-center gap-2.5 text-status-danger-text">
							<TriangleAlert size={20} strokeWidth={1.75} />
							<h3 id="cancel-modal-title" class="text-lg font-bold text-ink">
								Batalkan Permohonan?
							</h3>
						</div>
						<button
							type="button"
							onclick={() => (cancelModalOpen = false)}
							aria-label="Tutup dialog"
							class="rounded-lg p-1 text-ink-muted hover:bg-surface-muted hover:text-ink"
						>
							<X size={18} strokeWidth={1.75} />
						</button>
					</div>

					<p class="mt-3 text-sm leading-relaxed text-ink-muted">
						Anda yakin ingin membatalkan permohonan
						<strong class="text-ink">#{data.loan.requestCode}</strong> untuk
						<strong class="text-ink">
							{data.loan.equipment.name} ({data.loan.quantity} unit)
						</strong>? Tindakan ini tidak dapat dikembalikan, namun kuota stok akan langsung
						tersedia kembali.
					</p>

					<form
						method="POST"
						action="?/cancel"
						{@attach enhance(() => {
							cancelling = true;
							return async ({ update }) => {
								cancelling = false;
								cancelModalOpen = false;
								await update();
							};
						})}
						class="mt-6 flex items-center justify-end gap-2.5"
					>
						<button
							type="button"
							onclick={() => (cancelModalOpen = false)}
							class="rounded-full border border-border-subtle bg-surface px-4 py-2 text-xs font-semibold text-ink hover:bg-surface-muted"
						>
							Kembali
						</button>
						<button
							type="submit"
							disabled={cancelling}
							class="inline-flex items-center gap-1.5 rounded-full bg-status-danger-text px-5 py-2 text-xs font-semibold text-white transition-opacity hover:opacity-90 disabled:opacity-60"
						>
							{#if cancelling}
								<LoaderCircle size={14} strokeWidth={1.75} class="animate-spin" />
								<span>Membatalkan...</span>
							{:else}
								<span>Ya, Batalkan Permohonan</span>
							{/if}
						</button>
					</form>
				</div>
			</div>
		{/if}
	{/if}
</div>
