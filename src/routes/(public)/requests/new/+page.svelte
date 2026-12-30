<script lang="ts">
	import { enhance } from '$app/forms';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import {
		AlertTriangle,
		ArrowLeft,
		Ban,
		CalendarClock,
		CheckCircle2,
		FileText,
		Headphones,
		Info,
		Loader2,
		Mail,
		Minus,
		Phone,
		Plus,
		Send
	} from 'lucide-svelte';
	import EquipmentArtwork from '#lib/components/EquipmentArtwork.svelte';
	import {
		buildHolidayMap,
		countWorkingDays,
		formatIndonesianDate,
		getOperatingHoursForDate,
		shiftToWorkingDay
	} from '#lib/domain/calendar.ts';
	import { CONDITION_LABELS } from '#lib/domain/equipment.ts';
	import { BORROWER_ROLES } from '#lib/domain/loan.ts';
	import type { BorrowerRole } from '#lib/server/db/schema.ts';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	let borrowerRole = $state<BorrowerRole>('STUDENT');
	let borrowerName = $state('');
	let borrowerIdNumber = $state('');
	let borrowerEmail = $state('');
	let borrowerWhatsapp = $state('');
	let quantity = $state(1);
	let pickupDate = $state('');
	let pickupTime = $state('09:00');
	let returnDate = $state('');
	let returnTime = $state('16:00');
	let purpose = $state('');
	let integrityAgreed = $state(false);
	let submitting = $state(false);

	$effect(() => {
		if (form && 'values' in form && form.values) {
			const roleVal = form.values.borrowerRole;
			if (roleVal === 'STUDENT' || roleVal === 'LECTURER' || roleVal === 'STAFF') {
				borrowerRole = roleVal;
			}
			borrowerName = form.values.borrowerName;
			borrowerIdNumber = form.values.borrowerIdNumber;
			borrowerEmail = form.values.borrowerEmail;
			borrowerWhatsapp = form.values.borrowerWhatsapp;
			quantity = form.values.quantity;
			pickupDate = form.values.pickupDate;
			pickupTime = form.values.pickupTime;
			returnDate = form.values.returnDate;
			returnTime = form.values.returnTime;
			purpose = form.values.purpose;
			integrityAgreed = form.values.integrityAgreed;
		} else {
			quantity = data.initialForm.quantity;
			pickupDate = data.initialForm.pickupDate;
			pickupTime = data.initialForm.pickupTime;
			returnDate = data.initialForm.returnDate;
			returnTime = data.initialForm.returnTime;
		}
	});

	const holidayMap = $derived(buildHolidayMap(data.holidays));

	const pickupHours = $derived(
		pickupDate ? getOperatingHoursForDate(pickupDate, holidayMap) : null
	);

	const shiftedReturn = $derived(returnDate ? shiftToWorkingDay(returnDate, holidayMap) : null);

	const effectiveReturnDate = $derived(shiftedReturn?.effectiveDate ?? returnDate);

	const effectiveReturnTime = $derived.by(() => {
		const close = shiftedReturn?.operatingHours.closeTime;
		if (shiftedReturn?.wasShifted && close && returnTime > close) {
			return close;
		}
		return returnTime;
	});

	const operationalDays = $derived.by(() => {
		if (!pickupDate || !effectiveReturnDate || effectiveReturnDate < pickupDate) return 0;
		return countWorkingDays(pickupDate, effectiveReturnDate, holidayMap);
	});

	const maxSelectableQty = $derived(
		Math.max(
			1,
			data.selectedEquipment?.availableUnits ?? data.selectedEquipment?.effectiveStock ?? 1
		)
	);

	const fieldErrors = $derived(
		form && 'fieldErrors' in form && form.fieldErrors
			? (form.fieldErrors as Record<string, string[] | undefined>)
			: {}
	);

	const pickupTimeOptions = [
		'07:30',
		'08:00',
		'09:00',
		'10:00',
		'11:00',
		'13:00',
		'14:00',
		'15:00',
		'16:00'
	] as const;

	const returnTimeOptions = $derived.by(() => {
		const isFriday = shiftedReturn?.operatingHours.dayOfWeek === 5;
		const base = ['09:00', '11:00', '13:00', '15:00', '16:00', '16:30'];
		return isFriday ? base : [...base, '18:00', '20:00', '21:00'];
	});

	function handleEquipmentSwitch(event: Event) {
		const selectEl = event.currentTarget as HTMLSelectElement;
		const nextSlug = selectEl.value;
		const target = `${resolve('/(public)/requests/new')}?equipment=${encodeURIComponent(nextSlug)}`;
		// eslint-disable-next-line svelte/no-navigation-without-resolve -- built from resolve('/(public)/requests/new')
		void goto(target);
	}

	const afterSubmitSteps = [
		{ num: '01', text: 'Magic Link konfirmasi dikirim otomatis ke email institusi Anda.' },
		{ num: '02', text: 'PIC laboratorium meninjau ketersediaan dan kebutuhan Anda.' },
		{ num: '03', text: 'Tiket QR diterbitkan setelah pengajuan disetujui.' },
		{ num: '04', text: 'Pindai Tiket QR di loket lab untuk serah-terima unit.' }
	] as const;
</script>

<svelte:head>
	<title>Pengajuan Peminjaman Peralatan — SiPeraLab</title>
	<meta
		name="description"
		content="Ajukan peminjaman peralatan Laboratorium Informatika tanpa kata sandi melalui verifikasi Magic Link email kampus."
	/>
</svelte:head>

<div class="mx-auto max-w-7xl px-4 pt-8 sm:px-6">
	<!-- Top Page Header -->
	<div class="flex flex-wrap items-center justify-between gap-4">
		<h1 class="text-3xl font-bold text-ink sm:text-4xl">Pengajuan Peminjaman Peralatan</h1>
		<span
			class="inline-flex items-center gap-1.5 rounded-full border border-border-subtle bg-surface-muted px-3.5 py-1.5 text-xs font-semibold text-ink-muted"
		>
			<FileText size={14} strokeWidth={1.75} />
			<span>
				{form && 'success' in form && form.success ? 'Menunggu Verifikasi' : 'Draft Pengajuan'}
			</span>
		</span>
	</div>

	{#if !data.selectedEquipment}
		<div class="mt-8 rounded-2xl border border-border-subtle bg-surface-muted p-10 text-center">
			<p class="text-lg font-bold text-ink">Belum ada peralatan aktif yang tersedia</p>
			<p class="mt-2 text-sm text-ink-muted">
				Silakan kembali ke katalog untuk melihat daftar perangkat laboratorium.
			</p>
			<a
				href={resolve('/(public)/equipment')}
				class="mt-5 inline-flex items-center gap-2 rounded-full bg-brand px-6 py-2.5 text-sm font-semibold text-white hover:bg-brand-hover"
			>
				Buka Katalog Peralatan
			</a>
		</div>
	{:else if form && 'success' in form && form.success}
		<!-- Success Confirmation State -->
		<section
			class="mx-auto mt-8 max-w-2xl rounded-2xl border border-border-subtle bg-surface p-6 shadow-xs sm:p-10"
			aria-live="polite"
		>
			<div
				class="flex h-14 w-14 items-center justify-center rounded-2xl bg-status-success-bg text-status-success-text"
			>
				<CheckCircle2 size={28} strokeWidth={1.75} />
			</div>

			<h2 class="mt-5 text-2xl font-bold text-ink">
				Pengajuan #{form.requestCode} Berhasil Dibuat!
			</h2>
			<p class="mt-2 text-sm leading-relaxed text-ink-muted">
				{#if form.emailSent}
					Tautan verifikasi <strong>Magic Link</strong> (berlaku 30 menit) telah dikirim ke email
					institusi <strong class="text-ink">{form.maskedEmail}</strong>. Klik tautan tersebut agar
					permohonan Anda diteruskan ke antrean persetujuan PIC Laboratorium.
				{:else}
					Pengajuan Anda tersimpan dengan status <strong>Menunggu Verifikasi Email</strong>, namun
					pengiriman email sementara terkendala. Gunakan halaman
					<a href={resolve('/(public)/requests/lookup')} class="font-semibold text-brand underline">
						Cek Status
					</a>
					untuk mengirim ulang tautan verifikasi.
				{/if}
			</p>

			<dl
				class="mt-6 space-y-2.5 rounded-2xl border border-border-subtle bg-surface-muted p-5 text-sm"
			>
				<div class="flex items-center justify-between gap-4">
					<dt class="text-ink-muted">Kode Transaksi</dt>
					<dd class="font-bold text-ink tabular-nums">#{form.requestCode}</dd>
				</div>
				<div class="flex items-center justify-between gap-4">
					<dt class="text-ink-muted">Peralatan</dt>
					<dd class="font-semibold text-ink">{form.equipmentName} ({form.quantity} unit)</dd>
				</div>
				<div class="flex items-center justify-between gap-4">
					<dt class="text-ink-muted">Jadwal Ambil</dt>
					<dd class="font-semibold text-ink">{form.pickupDisplay}</dd>
				</div>
				<div class="flex items-center justify-between gap-4">
					<dt class="text-ink-muted">Jatuh Tempo Efektif</dt>
					<dd class="font-semibold text-brand">{form.effectiveDueDisplay}</dd>
				</div>
			</dl>

			<div
				class="mt-5 flex items-start gap-3 rounded-xl border border-brand/25 bg-brand-soft p-4 text-xs leading-relaxed text-ink"
			>
				<Mail size={16} strokeWidth={1.75} class="mt-0.5 shrink-0 text-brand" />
				<div>
					<p class="font-bold">Cek Kotak Masuk Email Anda</p>
					<p class="mt-0.5 text-ink-muted">
						Untuk pengujian lokal (development), Anda dapat membuka kotak masuk email di
						<a
							href="http://localhost:8025"
							target="_blank"
							rel="noopener noreferrer"
							class="font-semibold text-brand underline"
						>
							Mailpit (http://localhost:8025)
						</a>
						untuk mengklik tautan verifikasi secara langsung.
					</p>
				</div>
			</div>

			<div class="mt-7 flex flex-wrap items-center gap-3">
				<a
					href={resolve('/(public)/equipment')}
					class="inline-flex items-center gap-2 rounded-full bg-slate-dark px-6 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-slate-elevated"
				>
					Kembali ke Katalog
				</a>
				<a
					href={resolve('/(public)/requests/lookup')}
					class="inline-flex items-center gap-2 rounded-full border border-border-subtle bg-surface px-6 py-2.5 text-sm font-semibold text-ink transition-colors hover:bg-surface-muted"
				>
					Kirim Ulang / Lacak Status
				</a>
			</div>
		</section>
	{:else}
		<!-- Policy Callout Banner -->
		<div
			class="mt-5 flex items-start gap-3 rounded-2xl border border-brand/25 bg-brand-soft px-4 py-3.5 text-sm text-ink"
		>
			<Info size={18} strokeWidth={1.75} class="mt-0.5 shrink-0 text-brand" />
			<p class="leading-relaxed">
				<strong class="font-semibold">Ketentuan Pengajuan:</strong> Satu transaksi hanya berlaku untuk
				1 jenis peralatan. Jatuh tempo yang bertepatan dengan hari libur otomatis bergeser ke hari kerja
				berikutnya, dan pengajuan dapat dibatalkan kapan saja sebelum serah-terima fisik di loket lab.
			</p>
		</div>

		<!-- Penalty / Global Form Error Alert -->
		{#if form && 'message' in form && form.message}
			<div
				class={[
					'mt-5 flex items-start gap-3 rounded-2xl border p-4 text-sm',
					form.code === 'BORROWER_PENALIZED'
						? 'border-status-danger-text/30 bg-status-danger-bg text-status-danger-text'
						: 'border-status-danger-text/25 bg-status-danger-bg text-status-danger-text'
				]}
				role="alert"
			>
				{#if form.code === 'BORROWER_PENALIZED'}
					<Ban size={20} strokeWidth={1.75} class="mt-0.5 shrink-0" />
				{:else}
					<AlertTriangle size={20} strokeWidth={1.75} class="mt-0.5 shrink-0" />
				{/if}
				<div>
					<p class="font-bold">
						{form.code === 'BORROWER_PENALIZED'
							? 'Akun Peminjam Sedang Ditangguhkan (Penalti 14 Hari Kerja)'
							: 'Pengajuan Belum Dapat Diproses'}
					</p>
					<p class="mt-0.5 leading-relaxed">{form.message}</p>
				</div>
			</div>
		{/if}

		<!-- 2-Column Form Layout -->
		<form
			method="POST"
			action="?/submit"
			{@attach enhance(() => {
				submitting = true;
				return async ({ update }) => {
					submitting = false;
					await update();
				};
			})}
			class="mt-6 grid grid-cols-1 items-start gap-8 lg:grid-cols-[1fr_360px]"
		>
			<input type="hidden" name="equipmentSlug" value={data.selectedEquipment.slug} />
			<input type="hidden" name="borrowerRole" value={borrowerRole} />
			<input type="hidden" name="quantity" value={quantity} />

			<!-- LEFT COLUMN: Step 1 & Step 2 Cards -->
			<div class="space-y-6">
				<!-- STEP 1: Data Penanggung Jawab (PJ) -->
				<section
					class="rounded-2xl border border-border-subtle bg-surface p-6"
					aria-labelledby="step-1-heading"
				>
					<h2 id="step-1-heading" class="text-xl font-bold text-ink">
						1. Data Penanggung Jawab (PJ)
					</h2>
					<p class="mt-1 text-sm text-ink-muted">
						Identitas peminjam yang bertanggung jawab atas perangkat selama masa peminjaman.
					</p>

					<!-- Role Pill Selector -->
					<div class="mt-5">
						<span class="block text-xs font-semibold text-ink">Peran Peminjam</span>
						<div class="mt-2 flex flex-wrap gap-2" role="radiogroup" aria-label="Peran Peminjam">
							{#each BORROWER_ROLES as roleOpt (roleOpt.value)}
								<button
									type="button"
									role="radio"
									aria-checked={borrowerRole === roleOpt.value}
									onclick={() => (borrowerRole = roleOpt.value)}
									class={[
										'rounded-full px-4 py-2 text-xs font-semibold transition-colors',
										borrowerRole === roleOpt.value
											? 'bg-slate-dark text-white'
											: 'border border-border-subtle bg-surface text-ink hover:bg-surface-muted'
									]}
								>
									{roleOpt.label}
								</button>
							{/each}
						</div>
					</div>

					<div class="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2">
						<!-- Nama Lengkap PJ -->
						<div>
							<label for="borrowerName" class="block text-xs font-semibold text-ink">
								Nama Lengkap PJ
							</label>
							<input
								id="borrowerName"
								name="borrowerName"
								type="text"
								required
								bind:value={borrowerName}
								placeholder="Contoh: Bagas Pratama Putra"
								class="mt-1.5 w-full rounded-xl border border-border-subtle bg-surface px-3.5 py-2.5 text-sm text-ink placeholder:text-ink-muted focus:border-brand focus:outline-none"
							/>
							{#if fieldErrors.borrowerName?.[0]}
								<p class="mt-1 text-xs font-medium text-status-danger-text">
									{fieldErrors.borrowerName[0]}
								</p>
							{/if}
						</div>

						<!-- NIM / NIP / NIDN -->
						<div>
							<label for="borrowerIdNumber" class="block text-xs font-semibold text-ink">
								NIM / NIP / NIDN
							</label>
							<input
								id="borrowerIdNumber"
								name="borrowerIdNumber"
								type="text"
								required
								bind:value={borrowerIdNumber}
								placeholder="Contoh: 23051204018"
								class="mt-1.5 w-full rounded-xl border border-border-subtle bg-surface px-3.5 py-2.5 text-sm text-ink tabular-nums placeholder:text-ink-muted focus:border-brand focus:outline-none"
							/>
							{#if fieldErrors.borrowerIdNumber?.[0]}
								<p class="mt-1 text-xs font-medium text-status-danger-text">
									{fieldErrors.borrowerIdNumber[0]}
								</p>
							{/if}
						</div>

						<!-- Email Institusi -->
						<div>
							<label for="borrowerEmail" class="block text-xs font-semibold text-ink">
								Email Institusi
							</label>
							<div class="relative mt-1.5">
								<Mail
									size={16}
									strokeWidth={1.75}
									class="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-ink-muted"
								/>
								<input
									id="borrowerEmail"
									name="borrowerEmail"
									type="email"
									required
									bind:value={borrowerEmail}
									placeholder="nama@mahasiswa.kampus.ac.id"
									class="w-full rounded-xl border border-border-subtle bg-surface py-2.5 pr-3.5 pl-10 text-sm text-ink placeholder:text-ink-muted focus:border-brand focus:outline-none"
								/>
							</div>
							<p class="mt-1 text-[11px] text-ink-muted">
								Tautan Magic Link & Tiket QR akan dikirim ke email ini.
							</p>
							{#if fieldErrors.borrowerEmail?.[0]}
								<p class="mt-1 text-xs font-medium text-status-danger-text">
									{fieldErrors.borrowerEmail[0]}
								</p>
							{/if}
						</div>

						<!-- Nomor WhatsApp Aktif -->
						<div>
							<label for="borrowerWhatsapp" class="block text-xs font-semibold text-ink">
								Nomor WhatsApp Aktif
							</label>
							<div class="relative mt-1.5">
								<Phone
									size={16}
									strokeWidth={1.75}
									class="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-ink-muted"
								/>
								<input
									id="borrowerWhatsapp"
									name="borrowerWhatsapp"
									type="tel"
									required
									bind:value={borrowerWhatsapp}
									placeholder="0812-3456-7890"
									class="w-full rounded-xl border border-border-subtle bg-surface py-2.5 pr-3.5 pl-10 text-sm text-ink tabular-nums placeholder:text-ink-muted focus:border-brand focus:outline-none"
								/>
							</div>
							<p class="mt-1 text-[11px] text-ink-muted">
								Digunakan PIC untuk koordinasi cepat saat serah-terima.
							</p>
							{#if fieldErrors.borrowerWhatsapp?.[0]}
								<p class="mt-1 text-xs font-medium text-status-danger-text">
									{fieldErrors.borrowerWhatsapp[0]}
								</p>
							{/if}
						</div>
					</div>
				</section>

				<!-- STEP 2: Detail Peminjaman & Kebutuhan -->
				<section
					class="rounded-2xl border border-border-subtle bg-surface p-6"
					aria-labelledby="step-2-heading"
				>
					<h2 id="step-2-heading" class="text-xl font-bold text-ink">
						2. Detail Peminjaman & Kebutuhan
					</h2>
					<p class="mt-1 text-sm text-ink-muted">
						Tentukan jumlah unit, jadwal pengambilan dan pengembalian, serta tujuan penggunaan.
					</p>

					<!-- Quantity Row -->
					<div
						class="mt-5 flex flex-wrap items-center justify-between gap-4 rounded-xl border border-border-subtle bg-surface-muted/60 px-4 py-3.5"
					>
						<div class="flex items-center gap-4">
							<span class="text-xs font-semibold text-ink">Jumlah Unit Dipinjam</span>
							<div
								class="inline-flex items-center gap-2 rounded-xl border border-border-subtle bg-surface p-1"
							>
								<button
									type="button"
									onclick={() => (quantity = Math.max(1, quantity - 1))}
									disabled={quantity <= 1}
									aria-label="Kurangi jumlah unit"
									class="inline-flex h-8 w-8 items-center justify-center rounded-lg text-ink hover:bg-surface-muted disabled:opacity-40"
								>
									<Minus size={14} strokeWidth={1.75} />
								</button>
								<span class="min-w-6 text-center text-sm font-bold text-ink tabular-nums">
									{quantity}
								</span>
								<button
									type="button"
									onclick={() => (quantity = Math.min(maxSelectableQty, quantity + 1))}
									disabled={quantity >= maxSelectableQty}
									aria-label="Tambah jumlah unit"
									class="inline-flex h-8 w-8 items-center justify-center rounded-lg text-ink hover:bg-surface-muted disabled:opacity-40"
								>
									<Plus size={14} strokeWidth={1.75} />
								</button>
							</div>
						</div>

						<span
							class={[
								'inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold tabular-nums',
								data.selectedEquipment.availableUnits > 0
									? 'bg-status-success-bg text-status-success-text'
									: 'bg-status-danger-bg text-status-danger-text'
							]}
						>
							<CheckCircle2 size={14} strokeWidth={1.75} />
							<span>
								{data.selectedEquipment.availableUnits > 0
									? `Tersedia ${data.selectedEquipment.availableUnits} Unit pada jadwal dipilih`
									: 'Stok penuh pada jadwal dipilih'}
							</span>
						</span>
					</div>
					{#if fieldErrors.quantity?.[0]}
						<p class="mt-1.5 text-xs font-medium text-status-danger-text">
							{fieldErrors.quantity[0]}
						</p>
					{/if}

					<!-- Pickup & Return Dates/Times -->
					<div class="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2">
						<div>
							<label for="pickupDate" class="block text-xs font-semibold text-ink">
								Tanggal & Jam Ambil
							</label>
							<div class="mt-1.5 grid grid-cols-[1fr_112px] gap-2">
								<input
									id="pickupDate"
									name="pickupDate"
									type="date"
									required
									min={data.todayWib}
									bind:value={pickupDate}
									class="w-full rounded-xl border border-border-subtle bg-surface px-3 py-2.5 text-sm text-ink tabular-nums focus:border-brand focus:outline-none"
								/>
								<select
									name="pickupTime"
									aria-label="Jam Ambil"
									bind:value={pickupTime}
									class="w-full rounded-xl border border-border-subtle bg-surface px-2.5 py-2.5 text-sm text-ink tabular-nums focus:border-brand focus:outline-none"
								>
									{#each pickupTimeOptions as t (t)}
										<option value={t}>{t} WIB</option>
									{/each}
								</select>
							</div>
							{#if pickupHours && !pickupHours.isOpen}
								<p class="mt-1 text-xs font-medium text-status-danger-text">
									Loket tutup pada tanggal ini ({pickupHours.label}).
								</p>
							{/if}
							{#if fieldErrors.pickupDate?.[0]}
								<p class="mt-1 text-xs font-medium text-status-danger-text">
									{fieldErrors.pickupDate[0]}
								</p>
							{/if}
							{#if fieldErrors.pickupTime?.[0]}
								<p class="mt-1 text-xs font-medium text-status-danger-text">
									{fieldErrors.pickupTime[0]}
								</p>
							{/if}
						</div>

						<div>
							<label for="returnDate" class="block text-xs font-semibold text-ink">
								Tanggal & Jam Kembali
							</label>
							<div class="mt-1.5 grid grid-cols-[1fr_112px] gap-2">
								<input
									id="returnDate"
									name="returnDate"
									type="date"
									required
									min={pickupDate || data.todayWib}
									bind:value={returnDate}
									class="w-full rounded-xl border border-border-subtle bg-surface px-3 py-2.5 text-sm text-ink tabular-nums focus:border-brand focus:outline-none"
								/>
								<select
									name="returnTime"
									aria-label="Jam Kembali"
									bind:value={returnTime}
									class="w-full rounded-xl border border-border-subtle bg-surface px-2.5 py-2.5 text-sm text-ink tabular-nums focus:border-brand focus:outline-none"
								>
									{#each returnTimeOptions as t (t)}
										<option value={t}>{t} WIB</option>
									{/each}
								</select>
							</div>
							{#if fieldErrors.returnDate?.[0]}
								<p class="mt-1 text-xs font-medium text-status-danger-text">
									{fieldErrors.returnDate[0]}
								</p>
							{/if}
							{#if fieldErrors.returnTime?.[0]}
								<p class="mt-1 text-xs font-medium text-status-danger-text">
									{fieldErrors.returnTime[0]}
								</p>
							{/if}
						</div>
					</div>

					<!-- Effective Due Date Preview Box -->
					{#if effectiveReturnDate}
						<div
							class="mt-4 flex items-start gap-3 rounded-xl border border-status-info-text/20 bg-status-info-bg/50 p-4 text-xs leading-relaxed text-ink"
						>
							<CalendarClock
								size={18}
								strokeWidth={1.75}
								class="mt-0.5 shrink-0 text-status-info-text"
							/>
							<div>
								<p class="font-bold text-ink">
									Jatuh Tempo Efektif:
									{formatIndonesianDate(effectiveReturnDate, { includeDayName: true })} pukul
									{effectiveReturnTime} WIB ({operationalDays} Hari Operasional)
								</p>
								{#if shiftedReturn?.wasShifted}
									<p class="mt-0.5 font-medium text-brand">
										Auto-Shift aktif: tanggal kembali jatuh pada {shiftedReturn.shiftReason},
										otomatis digeser ke hari kerja berikutnya ({shiftedReturn.operatingHours
											.label}).
									</p>
								{/if}
								<p class="mt-0.5 text-ink-muted">
									Keterlambatan pengembalian tanpa konfirmasi PIC dikenakan sanksi penangguhan hak
									peminjaman selama 14 hari kerja.
								</p>
							</div>
						</div>
					{/if}

					<!-- Keperluan -->
					<div class="mt-5">
						<label for="purpose" class="block text-xs font-semibold text-ink">
							Keperluan / Rencana Penggunaan Peralatan
						</label>
						<textarea
							id="purpose"
							name="purpose"
							rows={3}
							required
							bind:value={purpose}
							placeholder="Contoh: Digunakan untuk praktikum Pemrograman Web Lanjut dan pengujian API pada ruang Lab RPL."
							class="mt-1.5 w-full rounded-xl border border-border-subtle bg-surface px-3.5 py-2.5 text-sm text-ink placeholder:text-ink-muted focus:border-brand focus:outline-none"
						></textarea>
						{#if fieldErrors.purpose?.[0]}
							<p class="mt-1 text-xs font-medium text-status-danger-text">
								{fieldErrors.purpose[0]}
							</p>
						{/if}
					</div>

					<!-- Pakta Integritas Peminjam -->
					<div class="mt-5 rounded-xl border border-border-subtle bg-surface-muted/60 p-4">
						<label class="flex cursor-pointer items-start gap-3 text-xs leading-relaxed text-ink">
							<input
								type="checkbox"
								name="integrityAgreed"
								bind:checked={integrityAgreed}
								class="mt-0.5 h-4 w-4 shrink-0 rounded border-border-subtle accent-brand"
							/>
							<span>
								<strong class="font-semibold">Pakta Integritas Peminjam:</strong> Saya bertanggung jawab
								penuh atas keutuhan perangkat dan kelengkapan aksesori, bersedia mengganti jika terjadi
								kerusakan akibat kelalaian, dan mematuhi aturan jam operasional lab.
							</span>
						</label>
						{#if fieldErrors.integrityAgreed?.[0]}
							<p class="mt-2 text-xs font-medium text-status-danger-text">
								{fieldErrors.integrityAgreed[0]}
							</p>
						{/if}
					</div>
				</section>

				<!-- Bottom Action Bar -->
				<div class="flex flex-wrap items-center justify-between gap-4 pt-1">
					<a
						href={resolve('/(public)/equipment/[slug]', { slug: data.selectedEquipment.slug })}
						class="inline-flex items-center gap-2 text-sm font-semibold text-ink-muted transition-colors hover:text-ink"
					>
						<ArrowLeft size={16} strokeWidth={1.75} />
						<span>Kembali ke Detail Peralatan</span>
					</a>

					<button
						type="submit"
						disabled={submitting}
						class="inline-flex items-center gap-2 rounded-full bg-brand px-7 py-3 text-sm font-semibold text-white transition-colors hover:bg-brand-hover disabled:opacity-60"
					>
						{#if submitting}
							<Loader2 size={16} strokeWidth={1.75} class="animate-spin" />
							<span>Mengirim Pengajuan...</span>
						{:else}
							<span>Kirim Pengajuan Peminjaman</span>
							<Send size={15} strokeWidth={1.75} />
						{/if}
					</button>
				</div>
			</div>

			<!-- RIGHT COLUMN: Sticky Selected Equipment Summary + Process + Helpdesk -->
			<aside class="space-y-5 lg:sticky lg:top-24">
				<!-- Perangkat Dipilih -->
				<div class="rounded-2xl border border-border-subtle bg-surface p-5 shadow-xs">
					<div class="flex items-center justify-between gap-2">
						<span class="text-xs font-semibold text-ink-muted">Perangkat Dipilih</span>
						<span
							class="rounded-full border border-border-subtle bg-surface-muted px-2.5 py-0.5 text-[11px] font-bold text-ink tabular-nums"
						>
							{data.selectedEquipment.sku}
						</span>
					</div>

					<div class="mt-3">
						<EquipmentArtwork
							name={data.selectedEquipment.name}
							sku={data.selectedEquipment.sku}
							category={data.selectedEquipment.category}
							imageUrl={data.selectedEquipment.imageUrl}
							variant="card"
						/>
					</div>

					<h3 class="mt-4 text-lg font-bold text-ink">{data.selectedEquipment.name}</h3>
					<p class="mt-1 text-xs leading-relaxed text-ink-muted">
						{data.selectedEquipment.specsSummary}
					</p>

					<!-- Quick switcher if user wants to change the single device -->
					<div class="mt-3">
						<label for="switch-equipment" class="sr-only">Ganti Peralatan</label>
						<select
							id="switch-equipment"
							value={data.selectedEquipment.slug}
							onchange={handleEquipmentSwitch}
							class="w-full rounded-xl border border-border-subtle bg-surface-muted px-3 py-2 text-xs font-medium text-ink focus:border-brand focus:outline-none"
						>
							{#each data.equipmentOptions as opt (opt.slug)}
								<option value={opt.slug}>{opt.name} ({opt.sku})</option>
							{/each}
						</select>
					</div>

					<div
						class="mt-4 flex items-center justify-between border-t border-border-subtle pt-3 text-xs"
					>
						<span class="text-ink-muted">Kondisi Fisik</span>
						<span
							class="rounded-full bg-status-success-bg px-2.5 py-0.5 font-semibold text-status-success-text"
						>
							{CONDITION_LABELS[data.selectedEquipment.conditionStatus]}
						</span>
					</div>

					<div
						class="mt-4 flex items-center gap-3 rounded-xl border border-border-subtle bg-surface-muted p-3"
					>
						<div
							class="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-slate-dark text-xs font-bold text-white"
						>
							{data.selectedEquipment.pic.name.slice(0, 2).toUpperCase()}
						</div>
						<div class="min-w-0">
							<p class="truncate text-xs font-bold text-ink">{data.selectedEquipment.pic.name}</p>
							<p class="truncate text-[11px] text-ink-muted">
								PIC {data.selectedEquipment.pic.labName}
							</p>
						</div>
					</div>
				</div>

				<!-- Setelah Pengajuan Dikirim -->
				<div class="rounded-2xl border border-border-subtle bg-surface p-5">
					<h3 class="text-sm font-bold text-ink">Setelah Pengajuan Dikirim</h3>
					<ol class="mt-3.5 space-y-2.5 text-xs leading-relaxed text-ink-muted">
						{#each afterSubmitSteps as step (step.num)}
							<li class="flex items-start gap-2.5">
								<span
									class="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-brand-soft text-[11px] font-bold text-brand tabular-nums"
								>
									{step.num}
								</span>
								<span>{step.text}</span>
							</li>
						{/each}
					</ol>
				</div>

				<!-- Dark Helpdesk Card -->
				<div class="rounded-2xl bg-slate-dark p-5 text-white">
					<div class="flex items-center gap-2.5">
						<Headphones size={18} strokeWidth={1.75} class="text-brand" />
						<h3 class="text-sm font-bold text-white">Helpdesk Lab Informatika</h3>
					</div>
					<p class="mt-2 text-xs leading-relaxed text-white/75">
						Butuh bantuan mendesak untuk jadwal praktikum atau perubahan unit? Hubungi petugas
						loket:
					</p>
					<div class="mt-3 space-y-1 text-xs text-white/90">
						<p class="tabular-nums">WhatsApp: +62 812-3456-7801</p>
						<p>Email: lab.informatika@kampus.ac.id</p>
					</div>
				</div>
			</aside>
		</form>
	{/if}
</div>
