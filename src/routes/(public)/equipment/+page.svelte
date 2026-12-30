<script lang="ts">
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { SvelteURLSearchParams } from 'svelte/reactivity';
	import {
		AlertTriangle,
		CalendarCheck,
		ChevronLeft,
		ChevronRight,
		Info,
		RotateCcw,
		Search
	} from 'lucide-svelte';
	import AvailabilityBadge from '#lib/components/AvailabilityBadge.svelte';
	import EquipmentArtwork from '#lib/components/EquipmentArtwork.svelte';
	import {
		CATEGORY_LABELS,
		CONDITION_LABELS,
		EQUIPMENT_CATEGORIES
	} from '#lib/domain/equipment.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	let q = $state('');
	let category = $state('');
	let start = $state('');
	let end = $state('');

	$effect(() => {
		q = data.filters.q;
		category = data.filters.category;
		start = data.filters.start;
		end = data.filters.end;
	});

	const statusPills = [
		{ value: 'all', label: 'Semua' },
		{ value: 'available', label: 'Tersedia (>3 Unit)' },
		{ value: 'limited', label: 'Terbatas (≤2 Unit)' },
		{ value: 'full', label: 'Penuh Dipinjam' }
	] as const;

	function buildCatalogUrl(overrides: {
		q?: string;
		category?: string;
		status?: string;
		start?: string;
		end?: string;
		page?: number;
	}): string {
		const params = new SvelteURLSearchParams();
		const nextQ = (overrides.q ?? q).trim();
		const nextCat = overrides.category ?? category;
		const nextStatus = overrides.status ?? data.filters.status;
		const nextStart = overrides.start ?? start;
		const nextEnd = overrides.end ?? end;
		const nextPage = overrides.page ?? 1;

		if (nextQ) params.set('q', nextQ);
		if (nextCat) params.set('category', nextCat);
		if (nextStatus && nextStatus !== 'all') params.set('status', nextStatus);
		if (nextStart) params.set('start', nextStart);
		if (nextEnd) params.set('end', nextEnd);
		if (nextPage > 1) params.set('page', String(nextPage));

		const qs = params.toString();
		const base = resolve('/(public)/equipment');
		return qs ? `${base}?${qs}` : base;
	}

	function handleFilterSubmit(event: SubmitEvent) {
		event.preventDefault();
		const target = buildCatalogUrl({ page: 1 });
		// eslint-disable-next-line svelte/no-navigation-without-resolve -- target is built using resolve('/equipment')
		void goto(target);
	}

	function selectStatus(nextStatus: string) {
		const target = buildCatalogUrl({ status: nextStatus, page: 1 });
		// eslint-disable-next-line svelte/no-navigation-without-resolve -- target is built using resolve('/equipment')
		void goto(target);
	}

	function detailHref(slug: string): string {
		const base = resolve('/(public)/equipment/[slug]', { slug });
		if (!data.filters.hasCustomDateRange) return base;
		const params = new SvelteURLSearchParams({
			start: data.filters.start,
			end: data.filters.end
		});
		return `${base}?${params.toString()}`;
	}

	const pageNumbers = $derived(Array.from({ length: data.pagination.totalPages }, (_, i) => i + 1));
</script>

<svelte:head>
	<title>Katalog Peralatan — SiPeraLab</title>
	<meta
		name="description"
		content="Telusuri katalog peralatan Laboratorium Informatika berdasarkan kategori, status ketersediaan, dan rentang tanggal peminjaman."
	/>
</svelte:head>

<div class="mx-auto max-w-[1280px] px-4 pt-10 sm:px-6">
	<!-- Two-Tone Section Heading -->
	<header>
		<h1 class="text-3xl font-bold text-ink sm:text-4xl">
			Katalog Peralatan <span class="text-ink-muted">Laboratorium Informatika</span>
		</h1>
	</header>

	<!-- Filter Bar -->
	<form
		onsubmit={handleFilterSubmit}
		class="mt-6 rounded-2xl border border-border-subtle bg-surface p-4"
	>
		<div class="grid grid-cols-1 gap-4 md:grid-cols-12 md:items-end">
			<!-- Keyword -->
			<div class="md:col-span-3">
				<label for="catalog-q" class="block text-xs font-semibold text-ink">Cari Perangkat</label>
				<div class="relative mt-1.5">
					<Search
						size={16}
						strokeWidth={1.75}
						class="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-ink-muted"
					/>
					<input
						id="catalog-q"
						name="q"
						type="text"
						bind:value={q}
						placeholder="Nama alat, seri, atau lab..."
						class="w-full rounded-xl border border-border-subtle bg-surface py-2.5 pr-3 pl-10 text-sm text-ink placeholder:text-ink-muted focus:border-brand focus:outline-none"
					/>
				</div>
			</div>

			<!-- Category -->
			<div class="md:col-span-3">
				<label for="catalog-category" class="block text-xs font-semibold text-ink">
					Kategori Lab
				</label>
				<select
					id="catalog-category"
					name="category"
					bind:value={category}
					class="mt-1.5 w-full rounded-xl border border-border-subtle bg-surface px-3.5 py-2.5 text-sm text-ink focus:border-brand focus:outline-none"
				>
					<option value="">Semua Kategori</option>
					{#each EQUIPMENT_CATEGORIES as cat (cat.value)}
						<option value={cat.value}>{cat.label}</option>
					{/each}
				</select>
			</div>

			<!-- Date Range -->
			<div class="md:col-span-4">
				<span class="block text-xs font-semibold text-ink">Tanggal Mulai – Tanggal Selesai</span>
				<div class="mt-1.5 grid grid-cols-2 gap-2">
					<input
						id="catalog-start"
						name="start"
						type="date"
						aria-label="Tanggal Mulai"
						min={data.todayWib}
						bind:value={start}
						class="w-full rounded-xl border border-border-subtle bg-surface px-3 py-2.5 text-sm text-ink tabular-nums focus:border-brand focus:outline-none"
					/>
					<input
						id="catalog-end"
						name="end"
						type="date"
						aria-label="Tanggal Selesai"
						min={start || data.todayWib}
						bind:value={end}
						class="w-full rounded-xl border border-border-subtle bg-surface px-3 py-2.5 text-sm text-ink tabular-nums focus:border-brand focus:outline-none"
					/>
				</div>
			</div>

			<!-- Submit CTA -->
			<div class="md:col-span-2">
				<button
					type="submit"
					class="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-brand px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-brand-hover"
				>
					<CalendarCheck size={16} strokeWidth={1.75} />
					<span>Cek Ketersediaan</span>
				</button>
			</div>
		</div>
	</form>

	<!-- Invalid Date Range Warning -->
	{#if data.dateRangeWarning}
		<div
			class="mt-4 flex items-center gap-2.5 rounded-xl border border-status-warning-text/20 bg-status-warning-bg px-4 py-3 text-sm text-status-warning-text"
			role="alert"
		>
			<AlertTriangle size={16} strokeWidth={1.75} class="shrink-0" />
			<span>{data.dateRangeWarning}</span>
		</div>
	{/if}

	<!-- Status Filter Pills -->
	<div class="mt-5 flex flex-wrap items-center gap-2" role="group" aria-label="Filter status stok">
		{#each statusPills as pill (pill.value)}
			<button
				type="button"
				onclick={() => selectStatus(pill.value)}
				class={[
					'rounded-full px-4 py-2 text-xs font-semibold transition-colors',
					data.filters.status === pill.value
						? 'bg-slate-dark text-white'
						: 'border border-border-subtle bg-surface text-ink hover:bg-surface-muted'
				]}
			>
				{pill.label}
			</button>
		{/each}
	</div>

	<!-- Single-Device Allocation Policy Banner -->
	<div
		class="mt-5 flex items-start gap-3 rounded-xl border border-brand/20 bg-brand-soft px-4 py-3.5 text-sm text-ink"
	>
		<Info size={18} strokeWidth={1.75} class="mt-0.5 shrink-0 text-brand" />
		<p>
			<strong class="font-semibold">Aturan Alokasi Tunggal:</strong> Satu pengajuan hanya berlaku untuk
			1 jenis peralatan. Jika membutuhkan jenis perangkat lain, silakan buat transaksi terpisah.
		</p>
	</div>

	<!-- 3-Column Equipment Grid -->
	{#if data.items.length === 0}
		<div
			class="mt-8 flex flex-col items-center justify-center rounded-2xl border border-border-subtle bg-surface-muted px-6 py-16 text-center"
		>
			<p class="text-lg font-bold text-ink">Tidak ada peralatan yang sesuai filter</p>
			<p class="mt-1.5 max-w-md text-sm text-ink-muted">
				Coba ubah kata kunci pencarian, pilih kategori lain, atau perluas rentang tanggal
				ketersediaan.
			</p>
			<a
				href={resolve('/(public)/equipment')}
				class="mt-5 inline-flex items-center gap-2 rounded-full bg-slate-dark px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-slate-elevated"
			>
				<RotateCcw size={16} strokeWidth={1.75} />
				<span>Reset Filter</span>
			</a>
		</div>
	{:else}
		<div class="mt-6 grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
			{#each data.items as item (item.id)}
				<article
					class="flex flex-col justify-between rounded-2xl border border-border-subtle bg-surface-muted p-5"
				>
					<div>
						<div class="flex items-center justify-between gap-2">
							<span class="text-xs font-medium text-ink-muted">
								{CATEGORY_LABELS[item.category]}
							</span>
							<AvailabilityBadge availableUnits={item.availableUnits} />
						</div>

						<div class="mt-3">
							<EquipmentArtwork
								name={item.name}
								sku={item.sku}
								category={item.category}
								imageUrl={item.imageUrl}
								variant="card"
							/>
						</div>

						<p class="mt-4 text-xs font-semibold text-status-success-text">
							Kondisi: {item.conditionNote ?? CONDITION_LABELS[item.conditionStatus]}
						</p>

						<h2 class="mt-1 text-lg leading-snug font-bold text-ink">{item.name}</h2>

						<p class="mt-1.5 line-clamp-2 text-sm leading-relaxed text-ink-muted">
							{item.description}
						</p>

						<div
							class="mt-4 flex items-center justify-between border-t border-border-subtle pt-3 text-xs text-ink-muted"
						>
							<span class="tabular-nums">Kapasitas: {item.totalStock} Unit</span>
							<span class="truncate pl-2">PIC: {item.picName}</span>
						</div>
					</div>

					<!-- eslint-disable svelte/no-navigation-without-resolve -- detailHref uses resolve('/equipment/[slug]') -->
					<a
						href={detailHref(item.slug)}
						class="mt-4 inline-flex w-full items-center justify-center rounded-full bg-slate-dark px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-slate-elevated"
					>
						Lihat Detail
					</a>
					<!-- eslint-enable svelte/no-navigation-without-resolve -->
				</article>
			{/each}
		</div>

		<!-- Pagination Footer -->
		<nav
			class="mt-8 flex flex-col items-center justify-between gap-4 border-t border-border-subtle pt-6 sm:flex-row"
			aria-label="Navigasi halaman katalog"
		>
			<p class="text-sm text-ink-muted tabular-nums">
				Menampilkan {data.pagination.showingFrom}–{data.pagination.showingTo} dari {data.pagination
					.totalItems} peralatan
			</p>

			<div class="flex items-center gap-1.5">
				<!-- eslint-disable svelte/no-navigation-without-resolve -- buildCatalogUrl uses resolve('/equipment') -->
				<a
					href={data.pagination.page > 1
						? buildCatalogUrl({ page: data.pagination.page - 1 })
						: undefined}
					aria-disabled={data.pagination.page <= 1}
					class={[
						'inline-flex h-9 w-9 items-center justify-center rounded-full border border-border-subtle text-sm transition-colors',
						data.pagination.page <= 1
							? 'pointer-events-none opacity-40'
							: 'bg-surface text-ink hover:bg-surface-muted'
					]}
					aria-label="Halaman sebelumnya"
				>
					<ChevronLeft size={16} strokeWidth={1.75} />
				</a>

				{#each pageNumbers as num (num)}
					<a
						href={buildCatalogUrl({ page: num })}
						aria-current={num === data.pagination.page ? 'page' : undefined}
						class={[
							'inline-flex h-9 w-9 items-center justify-center rounded-full text-sm font-semibold tabular-nums transition-colors',
							num === data.pagination.page
								? 'bg-brand text-white'
								: 'border border-border-subtle bg-surface text-ink hover:bg-surface-muted'
						]}
					>
						{num}
					</a>
				{/each}

				<a
					href={data.pagination.page < data.pagination.totalPages
						? buildCatalogUrl({ page: data.pagination.page + 1 })
						: undefined}
					aria-disabled={data.pagination.page >= data.pagination.totalPages}
					class={[
						'inline-flex h-9 w-9 items-center justify-center rounded-full border border-border-subtle text-sm transition-colors',
						data.pagination.page >= data.pagination.totalPages
							? 'pointer-events-none opacity-40'
							: 'bg-surface text-ink hover:bg-surface-muted'
					]}
					aria-label="Halaman berikutnya"
				>
					<ChevronRight size={16} strokeWidth={1.75} />
				</a>
				<!-- eslint-enable svelte/no-navigation-without-resolve -->
			</div>
		</nav>
	{/if}
</div>
