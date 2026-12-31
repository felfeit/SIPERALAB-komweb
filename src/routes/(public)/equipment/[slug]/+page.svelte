<script lang="ts">
	import { resolve } from '$app/paths';
	import { SvelteURLSearchParams } from 'svelte/reactivity';
	import {
		TriangleAlert,
		ArrowRight,
		CalendarClock,
		CircleCheck,
		ChevronLeft,
		ChevronRight,
		Info,
		LoaderCircle,
		Minus,
		Package,
		Plus
	} from 'lucide-svelte';
	import AvailabilityBadge from '#lib/components/AvailabilityBadge.svelte';
	import EquipmentArtwork from '#lib/components/EquipmentArtwork.svelte';
	import {
		MAX_CALENDAR_LOOKAHEAD_MONTHS,
		buildHolidayMap,
		countWorkingDays,
		enumerateDateRange,
		formatIndonesianDate,
		formatMonthYearIndonesian,
		getDayOfWeek,
		getOperatingHoursForDate,
		isWithinLookaheadWindow,
		shiftToWorkingDay
	} from '#lib/domain/calendar.ts';
	import { CATEGORY_LABELS } from '#lib/domain/equipment.ts';
	import type { DailyAvailabilitySlot } from '#lib/server/services/availability.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	const galleryTabs = [
		{ id: 'unit', label: 'Tampilan Unit' },
		{ id: 'specs', label: 'Spesifikasi Utama' },
		{ id: 'accessories', label: 'Kelengkapan Aksesori' }
	] as const;

	let activeGalleryTab = $state<(typeof galleryTabs)[number]['id']>('unit');

	// Booking widget state (initialized via effect to stay in sync with route navigation)
	let pickupDate = $state('');
	let pickupTime = $state('09:00');
	let returnDate = $state('');
	let returnTime = $state('16:00');
	let quantity = $state(1);
	let selectionPhase = $state<'start' | 'end'>('start');

	// Calendar month state + client-side cache keyed by "YYYY-MM"
	let viewYear = $state(2026);
	let viewMonth = $state(1);
	let monthCache = $state<Record<string, DailyAvailabilitySlot[]>>({});
	let loadingMonth = $state(false);
	let monthError = $state<string | null>(null);

	function monthKey(y: number, m: number): string {
		return `${y}-${String(m).padStart(2, '0')}`;
	}

	$effect(() => {
		pickupDate = data.initialStartDate;
		returnDate = data.initialEndDate;
		viewYear = data.initialYear;
		viewMonth = data.initialMonth;
		monthCache = {
			[monthKey(data.initialYear, data.initialMonth)]: data.initialMonthDays
		};
		monthError = null;
	});

	const holidayMap = $derived(buildHolidayMap(data.holidays));

	const currentMonthDays = $derived(monthCache[monthKey(viewYear, viewMonth)] ?? []);

	// Leading blank slots so Monday = column 0 (Sen..Min)
	const leadingPadCount = $derived.by(() => {
		if (currentMonthDays.length === 0) return 0;
		const firstDow = getDayOfWeek(currentMonthDays[0].date); // 0=Sun..6=Sat
		return firstDow === 0 ? 6 : firstDow - 1;
	});

	const canGoPrev = $derived.by(() => {
		const prevMonth = viewMonth === 1 ? 12 : viewMonth - 1;
		const prevYear = viewMonth === 1 ? viewYear - 1 : viewYear;
		return isWithinLookaheadWindow(
			prevYear,
			prevMonth,
			data.todayWib,
			MAX_CALENDAR_LOOKAHEAD_MONTHS
		);
	});

	const canGoNext = $derived.by(() => {
		const nextMonth = viewMonth === 12 ? 1 : viewMonth + 1;
		const nextYear = viewMonth === 12 ? viewYear + 1 : viewYear;
		return isWithinLookaheadWindow(
			nextYear,
			nextMonth,
			data.todayWib,
			MAX_CALENDAR_LOOKAHEAD_MONTHS
		);
	});

	async function loadMonth(targetYear: number, targetMonth: number) {
		viewYear = targetYear;
		viewMonth = targetMonth;
		monthError = null;

		const key = monthKey(targetYear, targetMonth);
		if (monthCache[key]) return;

		loadingMonth = true;
		try {
			const res = await fetch(
				`/api/v1/equipment/${encodeURIComponent(data.equipment.slug)}/availability?year=${targetYear}&month=${targetMonth}`
			);
			const payload = (await res.json()) as {
				days?: DailyAvailabilitySlot[];
				error?: { message?: string };
			};

			if (!res.ok || !payload.days) {
				monthError = payload.error?.message ?? 'Gagal memuat kalender ketersediaan.';
				return;
			}

			monthCache = {
				...monthCache,
				[key]: payload.days
			};
		} catch {
			monthError = 'Tidak dapat terhubung ke server untuk memuat kalender.';
		} finally {
			loadingMonth = false;
		}
	}

	function handlePrevMonth() {
		if (!canGoPrev) return;
		const nextM = viewMonth === 1 ? 12 : viewMonth - 1;
		const nextY = viewMonth === 1 ? viewYear - 1 : viewYear;
		void loadMonth(nextY, nextM);
	}

	function handleNextMonth() {
		if (!canGoNext) return;
		const nextM = viewMonth === 12 ? 1 : viewMonth + 1;
		const nextY = viewMonth === 12 ? viewYear + 1 : viewYear;
		void loadMonth(nextY, nextM);
	}

	function handleDayClick(slot: DailyAvailabilitySlot) {
		if (slot.date < data.todayWib) return;

		if (selectionPhase === 'start' || !pickupDate || slot.date < pickupDate) {
			// Pickup date must be on an open working day
			if (slot.isHoliday) return;
			pickupDate = slot.date;
			returnDate = slot.date;
			selectionPhase = 'end';
		} else {
			returnDate = slot.date;
			selectionPhase = 'start';
		}
	}

	// Flatten cached days for quick lookup across selected range
	const cachedSlotByDate = $derived.by(() => {
		const record: Record<string, DailyAvailabilitySlot> = {};
		for (const slots of Object.values(monthCache)) {
			for (const slot of slots) {
				record[slot.date] = slot;
			}
		}
		return record;
	});

	const pickupHours = $derived(
		pickupDate ? getOperatingHoursForDate(pickupDate, holidayMap) : null
	);

	const shiftedReturn = $derived(returnDate ? shiftToWorkingDay(returnDate, holidayMap) : null);

	const effectiveReturnDate = $derived(shiftedReturn?.effectiveDate ?? returnDate);

	const isDateOrderValid = $derived(
		Boolean(pickupDate && returnDate && returnDate >= pickupDate && pickupDate >= data.todayWib)
	);

	const operationalDays = $derived.by(() => {
		if (!isDateOrderValid || !pickupDate || !effectiveReturnDate) return 0;
		return countWorkingDays(pickupDate, effectiveReturnDate, holidayMap);
	});

	const minAvailableInRange = $derived.by(() => {
		if (!isDateOrderValid || !pickupDate || !effectiveReturnDate) return 0;
		const rangeDates = enumerateDateRange(pickupDate, effectiveReturnDate);
		let minUnits = data.equipment.effectiveStock;

		for (const d of rangeDates) {
			const slot = cachedSlotByDate[d];
			if (slot && slot.availableUnits < minUnits) {
				minUnits = slot.availableUnits;
			}
		}
		return minUnits;
	});

	$effect(() => {
		if (minAvailableInRange > 0 && quantity > minAvailableInRange) {
			quantity = minAvailableInRange;
		}
	});

	const canProceedToRequest = $derived(
		isDateOrderValid &&
			Boolean(pickupHours?.isOpen) &&
			minAvailableInRange > 0 &&
			quantity >= 1 &&
			quantity <= minAvailableInRange
	);

	const proceedUrl = $derived.by(() => {
		const params = new SvelteURLSearchParams({
			equipment: data.equipment.slug,
			pickup: `${pickupDate}T${pickupTime}`,
			return: `${effectiveReturnDate}T${returnTime}`,
			qty: String(quantity)
		});
		return `${resolve('/(public)/requests/new')}?${params.toString()}`;
	});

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

	const weekdayHeaders = ['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min'] as const;

	const calendarCells = $derived(
		currentMonthDays.map((slot) => ({
			slot,
			dayNum: Number(slot.date.slice(8, 10)),
			isPast: slot.date < data.todayWib,
			isEndpoint:
				slot.date === pickupDate || slot.date === returnDate || slot.date === effectiveReturnDate,
			isInRange:
				Boolean(pickupDate && effectiveReturnDate) &&
				slot.date > pickupDate &&
				slot.date < effectiveReturnDate
		}))
	);
</script>

<svelte:head>
	<title>{data.equipment.name} — SiPeraLab</title>
	<meta name="description" content={data.equipment.description} />
</svelte:head>

<div class="mx-auto max-w-7xl px-4 pt-8 sm:px-6">
	<!-- Breadcrumb -->
	<nav aria-label="Breadcrumb" class="flex flex-wrap items-center gap-2 text-xs text-ink-muted">
		<a href={resolve('/(public)')} class="transition-colors hover:text-ink">Beranda</a>
		<span>/</span>
		<a href={resolve('/(public)/equipment')} class="transition-colors hover:text-ink">
			Katalog Peralatan
		</a>
		<span>/</span>
		<span class="font-semibold text-ink">{data.equipment.name}</span>
	</nav>

	<!-- Top Badges & Title -->
	<header class="mt-4">
		<div class="flex flex-wrap items-center gap-2">
			<span
				class="inline-flex items-center rounded-full border border-border-subtle bg-surface-muted px-3 py-1 text-xs font-semibold text-ink"
			>
				{CATEGORY_LABELS[data.equipment.category]}
			</span>
			<AvailabilityBadge
				availableUnits={data.equipment.availableToday}
				labelOverride={data.equipment.availableToday > 0
					? `${data.equipment.availableToday} Unit Tersedia Saat Ini`
					: 'Penuh Dipinjam Saat Ini'}
			/>
		</div>

		<h1 class="mt-3 text-3xl font-bold text-ink sm:text-4xl">{data.equipment.name}</h1>
		<p class="mt-2 max-w-3xl text-base leading-relaxed text-ink-muted">
			{data.equipment.description}
		</p>
	</header>

	<!-- 2-Column Main Layout -->
	<div class="mt-8 grid grid-cols-1 items-start gap-8 lg:grid-cols-[1fr_380px]">
		<!-- LEFT COLUMN: Gallery, Specs, Backup Notice, Monthly Calendar -->
		<div class="space-y-6">
			<!-- Photo / Visual Gallery -->
			<section aria-label="Galeri peralatan">
				{#if activeGalleryTab === 'unit'}
					<EquipmentArtwork
						name={data.equipment.name}
						sku={data.equipment.sku}
						category={data.equipment.category}
						imageUrl={data.equipment.imageUrl}
						variant="hero"
						caption={data.equipment.conditionNote ?? CATEGORY_LABELS[data.equipment.category]}
					/>
				{:else if activeGalleryTab === 'specs'}
					<div
						class="flex aspect-16/10 w-full flex-col justify-center rounded-2xl border border-border-subtle bg-surface-muted p-6 sm:p-8"
					>
						<p class="text-xs font-semibold tracking-wide text-brand uppercase">
							Ringkasan Teknis • {data.equipment.sku}
						</p>
						<div class="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
							{#each data.equipment.specs.slice(0, 4) as spec (spec.label)}
								<div class="rounded-xl border border-border-subtle bg-surface p-3.5">
									<p class="text-xs text-ink-muted">{spec.label}</p>
									<p class="mt-0.5 text-sm font-semibold text-ink">{spec.value}</p>
								</div>
							{/each}
						</div>
					</div>
				{:else}
					<div
						class="flex aspect-16/10 w-full flex-col justify-center rounded-2xl border border-border-subtle bg-surface-muted p-6 sm:p-8"
					>
						<p class="text-xs font-semibold tracking-wide text-brand uppercase">
							Checklist Kelengkapan BAST
						</p>
						<ul class="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
							{#each data.equipment.accessories as acc (acc.name)}
								<li
									class="flex items-center justify-between gap-2 rounded-xl border border-border-subtle bg-surface px-3.5 py-2.5 text-sm"
								>
									<span class="font-medium text-ink">{acc.name}</span>
									<span
										class="shrink-0 rounded-full bg-surface-muted px-2 py-0.5 text-xs font-semibold text-ink-muted tabular-nums"
									>
										x{acc.quantity}
									</span>
								</li>
							{/each}
						</ul>
					</div>
				{/if}

				<!-- 3 Selectable Thumbnails -->
				<div class="mt-3 grid grid-cols-3 gap-3">
					{#each galleryTabs as tab (tab.id)}
						<button
							type="button"
							onclick={() => (activeGalleryTab = tab.id)}
							class={[
								'overflow-hidden rounded-xl border text-left transition-all',
								activeGalleryTab === tab.id
									? 'border-brand ring-2 ring-brand/20'
									: 'border-border-subtle opacity-80 hover:opacity-100'
							]}
						>
							<EquipmentArtwork
								name={data.equipment.name}
								sku={data.equipment.sku}
								category={data.equipment.category}
								imageUrl={tab.id === 'unit' ? data.equipment.imageUrl : null}
								variant="thumb"
								caption={tab.label}
							/>
						</button>
					{/each}
				</div>
			</section>

			<!-- Spesifikasi & Kelengkapan Unit -->
			<section
				class="rounded-2xl border border-border-subtle bg-surface p-6"
				aria-labelledby="specs-heading"
			>
				<h2 id="specs-heading" class="text-xl font-bold text-ink">
					Spesifikasi & Kelengkapan Unit
				</h2>

				<dl class="mt-5 grid grid-cols-1 gap-x-6 gap-y-4 sm:grid-cols-2">
					{#each data.equipment.specs as spec (spec.label)}
						<div>
							<dt class="text-xs font-medium text-ink-muted">{spec.label}</dt>
							<dd class="mt-1 text-sm font-semibold text-ink">{spec.value}</dd>
						</div>
					{/each}

					<div>
						<dt class="text-xs font-medium text-ink-muted">Lokasi Penyimpanan</dt>
						<dd class="mt-1 text-sm font-semibold text-ink">{data.equipment.storageLocation}</dd>
					</div>

					<div>
						<dt class="text-xs font-medium text-ink-muted">Penanggung Jawab (PIC)</dt>
						<dd class="mt-1 text-sm font-semibold text-ink">
							{data.equipment.pic.name}
							<span class="font-normal text-ink-muted">({data.equipment.pic.email})</span>
						</dd>
					</div>
				</dl>

				{#if data.equipment.accessories.length > 0}
					<div class="mt-6 border-t border-border-subtle pt-5">
						<h3 class="text-xs font-semibold text-ink-muted">Aksesori Termasuk</h3>
						<div class="mt-3 flex flex-wrap gap-2">
							{#each data.equipment.accessories as acc (acc.name)}
								<span
									class="inline-flex items-center gap-1.5 rounded-xl border border-border-subtle bg-surface-muted px-3 py-1.5 text-xs font-medium text-ink"
								>
									<Package size={14} strokeWidth={1.75} class="text-ink-muted" />
									<span>{acc.name}</span>
									{#if acc.quantity > 1}
										<span class="font-semibold text-ink-muted tabular-nums">({acc.quantity}x)</span>
									{/if}
								</span>
							{/each}
						</div>
					</div>
				{/if}
			</section>

			<!-- Mandatory Backup & Physical Inspection Callout -->
			<div
				class="flex items-start gap-3 rounded-2xl border border-brand/25 bg-brand-soft p-5 text-sm"
			>
				<TriangleAlert size={20} strokeWidth={1.75} class="mt-0.5 shrink-0 text-brand" />
				<div>
					<p class="font-bold text-ink">Wajib Backup Data & Inspeksi Fisik</p>
					<p class="mt-1 leading-relaxed text-ink-muted">
						Peminjam wajib mencadangkan seluruh file pribadi sebelum pengembalian karena unit akan
						di-reset otomatis. Petugas lab akan melakukan inspeksi fisik dan kelengkapan aksesori
						bersama saat pengembalian.
					</p>
				</div>
			</div>

			<!-- Interactive Monthly Availability Calendar -->
			<section
				class="rounded-2xl border border-border-subtle bg-surface p-6"
				aria-labelledby="calendar-heading"
			>
				<div class="flex flex-wrap items-center justify-between gap-4">
					<div>
						<h2 id="calendar-heading" class="text-xl font-bold text-ink">
							Kalender Ketersediaan – {formatMonthYearIndonesian(viewYear, viewMonth)}
						</h2>
						<p class="mt-0.5 text-xs text-ink-muted">
							Klik tanggal untuk memilih periode ambil dan kembali pada bulan berjalan.
						</p>
					</div>

					<div class="flex items-center gap-2">
						<button
							type="button"
							onclick={handlePrevMonth}
							disabled={!canGoPrev || loadingMonth}
							aria-label="Bulan sebelumnya"
							class="inline-flex h-9 w-9 items-center justify-center rounded-full border border-border-subtle bg-surface text-ink transition-colors hover:bg-surface-muted disabled:cursor-not-allowed disabled:opacity-40"
						>
							<ChevronLeft size={16} strokeWidth={1.75} />
						</button>

						<span class="min-w-30 text-center text-sm font-semibold text-ink">
							{#if loadingMonth}
								<LoaderCircle
									size={16}
									strokeWidth={1.75}
									class="mx-auto animate-spin text-brand"
								/>
							{:else}
								{formatMonthYearIndonesian(viewYear, viewMonth)}
							{/if}
						</span>

						<button
							type="button"
							onclick={handleNextMonth}
							disabled={!canGoNext || loadingMonth}
							aria-label="Bulan berikutnya"
							class="inline-flex h-9 w-9 items-center justify-center rounded-full border border-border-subtle bg-surface text-ink transition-colors hover:bg-surface-muted disabled:cursor-not-allowed disabled:opacity-40"
						>
							<ChevronRight size={16} strokeWidth={1.75} />
						</button>
					</div>
				</div>

				<!-- Calendar Legend -->
				<div class="mt-4 flex flex-wrap items-center gap-4 text-xs text-ink-muted">
					<span class="inline-flex items-center gap-1.5">
						<span class="h-2.5 w-2.5 rounded-full bg-brand"></span>
						Tanggal Dipilih
					</span>
					<span class="inline-flex items-center gap-1.5">
						<span class="h-2.5 w-2.5 rounded-full border border-brand/40 bg-brand-soft"></span>
						Rentang Peminjaman
					</span>
					<span class="inline-flex items-center gap-1.5">
						<span
							class="h-2.5 w-2.5 rounded-full bg-status-danger-bg ring-1 ring-status-danger-text/30"
						></span>
						Akhir Pekan / Hari Libur
					</span>
				</div>

				{#if monthError}
					<div
						class="mt-4 rounded-xl bg-status-danger-bg px-4 py-3 text-sm text-status-danger-text"
						role="alert"
					>
						{monthError}
					</div>
				{/if}

				<!-- Weekday Headers (Mon-Sun) -->
				<div class="mt-5 grid grid-cols-7 gap-2 text-center text-xs font-semibold">
					{#each weekdayHeaders as dayLabel, idx (dayLabel)}
						<div class={idx >= 5 ? 'text-status-danger-text' : 'text-ink-muted'}>
							{dayLabel}
						</div>
					{/each}
				</div>

				<!-- Calendar Day Grid -->
				<div class="mt-2 grid grid-cols-7 gap-2">
					{#each Array.from({ length: leadingPadCount }, (_, i) => i) as padIndex (padIndex)}
						<div class="min-h-17 rounded-xl bg-surface-muted/40"></div>
					{/each}

					{#each calendarCells as cell (cell.slot.date)}
						<button
							type="button"
							disabled={cell.isPast}
							onclick={() => handleDayClick(cell.slot)}
							title={cell.slot.holidayName
								? `${cell.slot.date} — ${cell.slot.holidayName}`
								: `${cell.slot.date} — ${cell.slot.availableUnits} unit tersedia`}
							class={[
								'flex min-h-17 flex-col items-start justify-between rounded-xl border p-2 text-left transition-colors',
								cell.isPast &&
									'cursor-not-allowed border-border-subtle/50 bg-surface-muted/50 opacity-45',
								!cell.isPast && cell.isEndpoint && 'border-brand bg-brand text-white shadow-xs',
								!cell.isPast &&
									!cell.isEndpoint &&
									cell.isInRange &&
									!cell.slot.isHoliday &&
									'border-brand/30 bg-brand-soft text-ink',
								!cell.isPast &&
									!cell.isEndpoint &&
									cell.slot.isHoliday &&
									'border-status-danger-text/15 bg-status-danger-bg text-status-danger-text',
								!cell.isPast &&
									!cell.isEndpoint &&
									!cell.isInRange &&
									!cell.slot.isHoliday &&
									'border-border-subtle bg-surface text-ink hover:border-brand/60 hover:bg-brand-soft/40'
							]}
						>
							<span class="text-xs font-bold tabular-nums">{cell.dayNum}</span>

							{#if cell.slot.isHoliday}
								<span
									class={[
										'line-clamp-1 text-[11px] font-semibold',
										cell.isEndpoint ? 'text-white/90' : 'text-status-danger-text'
									]}
								>
									Libur
								</span>
							{:else if cell.slot.availableUnits <= 0}
								<span
									class={[
										'text-[11px] font-semibold',
										cell.isEndpoint ? 'text-white/90' : 'text-status-danger-text'
									]}
								>
									Penuh
								</span>
							{:else}
								<span
									class={[
										'text-[11px] font-semibold tabular-nums',
										cell.isEndpoint
											? 'text-white/95'
											: cell.slot.availableUnits <= 2
												? 'text-status-warning-text'
												: 'text-status-success-text'
									]}
								>
									{cell.slot.availableUnits} unit
								</span>
							{/if}
						</button>
					{/each}
				</div>

				<!-- Auto-Shift Footer Note -->
				<p class="mt-4 flex items-center gap-2 text-xs text-ink-muted">
					<Info size={14} strokeWidth={1.75} class="shrink-0" />
					<span>
						Auto-Shift Jatuh Tempo: jika tanggal kembali jatuh pada hari libur atau akhir pekan,
						batas pengembalian otomatis bergeser ke hari kerja berikutnya.
					</span>
				</p>
			</section>
		</div>

		<!-- RIGHT COLUMN: Sticky Rencana Peminjaman Panel -->
		<aside
			class="sticky top-24 rounded-2xl border border-border-subtle bg-surface p-6 shadow-sm"
			aria-labelledby="booking-panel-heading"
		>
			<h2 id="booking-panel-heading" class="text-xl font-bold text-ink">Rencana Peminjaman</h2>

			<div class="mt-5 space-y-4">
				<!-- Tanggal & Jam Ambil -->
				<div>
					<label for="plan-pickup-date" class="block text-xs font-semibold text-ink">
						Tanggal & Jam Ambil
					</label>
					<div class="mt-1.5 grid grid-cols-[1fr_110px] gap-2">
						<input
							id="plan-pickup-date"
							type="date"
							min={data.todayWib}
							bind:value={pickupDate}
							class="w-full rounded-xl border border-border-subtle bg-surface px-3 py-2.5 text-sm text-ink tabular-nums focus:border-brand focus:outline-none"
						/>
						<select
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
						<p class="mt-1.5 text-xs font-medium text-status-danger-text">
							Loket tutup pada tanggal ini ({pickupHours.label}). Pilih hari kerja Senin–Jumat.
						</p>
					{/if}
				</div>

				<!-- Tanggal & Jam Kembali -->
				<div>
					<label for="plan-return-date" class="block text-xs font-semibold text-ink">
						Tanggal & Jam Kembali
					</label>
					<div class="mt-1.5 grid grid-cols-[1fr_110px] gap-2">
						<input
							id="plan-return-date"
							type="date"
							min={pickupDate || data.todayWib}
							bind:value={returnDate}
							class="w-full rounded-xl border border-border-subtle bg-surface px-3 py-2.5 text-sm text-ink tabular-nums focus:border-brand focus:outline-none"
						/>
						<select
							aria-label="Jam Kembali"
							bind:value={returnTime}
							class="w-full rounded-xl border border-border-subtle bg-surface px-2.5 py-2.5 text-sm text-ink tabular-nums focus:border-brand focus:outline-none"
						>
							{#each returnTimeOptions as t (t)}
								<option value={t}>{t} WIB</option>
							{/each}
						</select>
					</div>
				</div>

				<!-- Auto-Shift Preview Callout (PRD-01 FR-5) -->
				{#if shiftedReturn?.wasShifted}
					<div
						class="rounded-xl border border-brand/30 bg-brand-soft p-3.5 text-xs leading-relaxed text-ink"
						role="status"
					>
						<div class="flex items-center gap-1.5 font-bold text-brand">
							<CalendarClock size={15} strokeWidth={1.75} />
							<span>Auto-Shift Jatuh Tempo Aktif</span>
						</div>
						<p class="mt-1 text-ink-muted">
							Tanggal kembali jatuh pada <strong class="text-ink">
								{shiftedReturn.shiftReason}
							</strong>. Batas pengembalian efektif digeser ke:
						</p>
						<p class="mt-1 font-bold text-ink">
							{formatIndonesianDate(shiftedReturn.effectiveDate, { includeDayName: true })}
							({shiftedReturn.operatingHours.label})
						</p>
					</div>
				{/if}

				<!-- Durasi Peminjaman -->
				<div
					class="flex items-center justify-between rounded-xl bg-surface-muted px-4 py-3 text-sm"
				>
					<span class="text-ink-muted">Durasi Peminjaman</span>
					<span class="font-bold text-ink tabular-nums">
						{operationalDays} Hari Operasional
					</span>
				</div>

				<!-- Jumlah Unit Stepper -->
				<div class="flex items-center justify-between">
					<span class="text-xs font-semibold text-ink">Jumlah Unit</span>
					<div class="inline-flex items-center gap-3 rounded-xl border border-border-subtle p-1">
						<button
							type="button"
							onclick={() => (quantity = Math.max(1, quantity - 1))}
							disabled={quantity <= 1}
							aria-label="Kurangi jumlah unit"
							class="inline-flex h-8 w-8 items-center justify-center rounded-lg text-ink transition-colors hover:bg-surface-muted disabled:opacity-40"
						>
							<Minus size={14} strokeWidth={1.75} />
						</button>
						<span class="min-w-6 text-center text-sm font-bold text-ink tabular-nums">
							{quantity}
						</span>
						<button
							type="button"
							onclick={() => (quantity = Math.min(Math.max(1, minAvailableInRange), quantity + 1))}
							disabled={quantity >= minAvailableInRange}
							aria-label="Tambah jumlah unit"
							class="inline-flex h-8 w-8 items-center justify-center rounded-lg text-ink transition-colors hover:bg-surface-muted disabled:opacity-40"
						>
							<Plus size={14} strokeWidth={1.75} />
						</button>
					</div>
				</div>

				<!-- Live Availability Status Box -->
				{#if !isDateOrderValid}
					<div
						class="flex items-center gap-2 rounded-xl bg-status-danger-bg px-3.5 py-2.5 text-xs font-semibold text-status-danger-text"
					>
						<TriangleAlert size={15} strokeWidth={1.75} class="shrink-0" />
						<span>Tanggal kembali harus sama atau setelah tanggal ambil.</span>
					</div>
				{:else if minAvailableInRange > 0}
					<div
						class="flex items-center gap-2 rounded-xl bg-status-success-bg px-3.5 py-2.5 text-xs font-semibold text-status-success-text tabular-nums"
					>
						<CircleCheck size={15} strokeWidth={1.75} class="shrink-0" />
						<span>Tersedia {minAvailableInRange} Unit pada tanggal tersebut</span>
					</div>
				{:else}
					<div
						class="flex items-center gap-2 rounded-xl bg-status-danger-bg px-3.5 py-2.5 text-xs font-semibold text-status-danger-text"
					>
						<TriangleAlert size={15} strokeWidth={1.75} class="shrink-0" />
						<span>Stok penuh pada periode tanggal yang dipilih.</span>
					</div>
				{/if}

				<!-- Primary CTA -->
				{#if canProceedToRequest}
					<!-- eslint-disable svelte/no-navigation-without-resolve -- proceedUrl uses resolve('/') -->
					<a
						href={proceedUrl}
						class="inline-flex w-full items-center justify-center gap-2 rounded-full bg-brand px-5 py-3 text-sm font-semibold text-white transition-colors hover:bg-brand-hover"
					>
						<span>Lanjutkan ke Formulir Peminjaman</span>
						<ArrowRight size={16} strokeWidth={1.75} />
					</a>
					<!-- eslint-enable svelte/no-navigation-without-resolve -->
				{:else}
					<button
						type="button"
						disabled
						class="inline-flex w-full cursor-not-allowed items-center justify-center gap-2 rounded-full bg-brand/40 px-5 py-3 text-sm font-semibold text-white"
					>
						<span>Lanjutkan ke Formulir Peminjaman</span>
						<ArrowRight size={16} strokeWidth={1.75} />
					</button>
				{/if}

				<p class="text-center text-xs leading-relaxed text-ink-muted">
					Tidak perlu login akun. Verifikasi pengajuan menggunakan tautan Magic Link ke email kampus
					Anda.
				</p>
			</div>
		</aside>
	</div>
</div>
