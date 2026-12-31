<script lang="ts">
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { SvelteURLSearchParams } from 'svelte/reactivity';
	import {
		ChevronLeft,
		ChevronRight,
		Download,
		FileText,
		Lock,
		RotateCcw,
		Search
	} from 'lucide-svelte';
	import type { AuditEventType } from '#lib/server/db/schema.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	let q = $state('');
	let eventType = $state('');
	let fromDate = $state('');
	let toDate = $state('');

	$effect(() => {
		q = data.filters.q;
		eventType = data.filters.eventType;
		fromDate = data.filters.from;
		toDate = data.filters.to;
	});

	function buildAuditQuery(overrides: {
		q?: string;
		eventType?: string;
		from?: string;
		to?: string;
		page?: number;
		includePage?: boolean;
	}): string {
		const params = new SvelteURLSearchParams();
		const nextQ = (overrides.q ?? q).trim();
		const nextEvent = overrides.eventType ?? eventType;
		const nextFrom = overrides.from ?? fromDate;
		const nextTo = overrides.to ?? toDate;
		const nextPage = overrides.page ?? 1;

		if (nextQ) params.set('q', nextQ);
		if (nextEvent) params.set('eventType', nextEvent);
		if (nextFrom) params.set('from', nextFrom);
		if (nextTo) params.set('to', nextTo);
		if (overrides.includePage !== false && nextPage > 1) params.set('page', String(nextPage));

		return params.toString();
	}

	function buildAuditHref(overrides: {
		q?: string;
		eventType?: string;
		from?: string;
		to?: string;
		page?: number;
	}): string {
		const qs = buildAuditQuery(overrides);
		const base = resolve('/pic/audit');
		return qs ? `${base}?${qs}` : base;
	}

	const exportCsvHref = $derived.by(() => {
		const qs = buildAuditQuery({ includePage: false });
		const base = resolve('/pic/audit/export');
		return qs ? `${base}?${qs}` : base;
	});

	function handleFilterSubmit(event: SubmitEvent) {
		event.preventDefault();
		const target = buildAuditHref({ page: 1 });
		// eslint-disable-next-line svelte/no-navigation-without-resolve -- built from resolve('/pic/audit')
		void goto(target, { reset: false });
	}

	function getEventBadgeClass(type: AuditEventType): string {
		switch (type) {
			case 'APPROVED':
			case 'RETURNED':
			case 'EMAIL_VERIFIED':
			case 'PENALTY_LIFTED':
				return 'bg-status-success-bg text-status-success-text';
			case 'CHECKOUT_BAST':
			case 'CHECKIN_BAST':
				return 'bg-status-info-bg text-status-info-text';
			case 'PENALTY_APPLIED':
			case 'MARKED_OVERDUE':
			case 'REJECTED':
				return 'bg-status-danger-bg text-status-danger-text';
			case 'REQUEST_CREATED':
			case 'INVENTORY_UPDATED':
			case 'HOLIDAY_UPDATED':
				return 'bg-status-warning-bg text-status-warning-text';
			default:
				return 'bg-surface-muted text-ink-muted';
		}
	}

	const pageNumbers = $derived(Array.from({ length: data.pagination.totalPages }, (_, i) => i + 1));
</script>

<svelte:head>
	<title>Riwayat Sirkulasi & Log Audit — SiPeraLab PIC</title>
</svelte:head>

<div class="mx-auto max-w-300">
	<!-- Header Row -->
	<div class="flex flex-wrap items-center justify-between gap-4">
		<h1 class="text-2xl font-bold text-ink sm:text-3xl">Riwayat Sirkulasi & Log Audit</h1>

		<!-- eslint-disable svelte/no-navigation-without-resolve -- exportCsvHref built from resolve('/pic/audit/export') -->
		<a
			href={exportCsvHref}
			class="inline-flex items-center gap-2 rounded-full border border-slate-dark bg-surface px-5 py-2.5 text-xs font-semibold text-ink transition-colors hover:bg-slate-dark hover:text-white sm:text-sm"
		>
			<Download size={15} strokeWidth={1.75} />
			<span>Ekspor CSV</span>
		</a>
		<!-- eslint-enable svelte/no-navigation-without-resolve -->
	</div>

	<!-- Filter Card -->
	<form
		onsubmit={handleFilterSubmit}
		class="mt-6 rounded-2xl border border-border-subtle bg-surface p-4"
	>
		<div class="grid grid-cols-1 gap-4 md:grid-cols-12 md:items-end">
			<div class="md:col-span-4">
				<label for="audit-q" class="block text-xs font-semibold text-ink">
					Cari Kode #REQ atau NIM/NIP
				</label>
				<div class="relative mt-1.5">
					<Search
						size={16}
						strokeWidth={1.75}
						class="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-ink-muted"
					/>
					<input
						id="audit-q"
						type="search"
						bind:value={q}
						placeholder="Contoh: #REQ-2026-0412 atau 2305..."
						class="w-full rounded-xl border border-border-subtle bg-surface py-2.5 pr-3 pl-10 text-sm text-ink placeholder:text-ink-muted focus:border-brand focus:outline-none"
					/>
				</div>
			</div>

			<div class="md:col-span-3">
				<label for="audit-event" class="block text-xs font-semibold text-ink">Jenis Event</label>
				<select
					id="audit-event"
					bind:value={eventType}
					onchange={() => {
						const target = buildAuditHref({ eventType, page: 1 });
						// eslint-disable-next-line svelte/no-navigation-without-resolve -- built from resolve('/pic/audit')
						void goto(target, { reset: false });
					}}
					class="mt-1.5 w-full rounded-xl border border-border-subtle bg-surface px-3.5 py-2.5 text-sm text-ink focus:border-brand focus:outline-none"
				>
					<option value="">Semua Event</option>
					{#each data.eventTypes as type (type)}
						<option value={type}>{type}</option>
					{/each}
				</select>
			</div>

			<div class="md:col-span-4">
				<span class="block text-xs font-semibold text-ink">Rentang Tanggal (WIB)</span>
				<div class="mt-1.5 grid grid-cols-2 gap-2">
					<input
						aria-label="Dari tanggal"
						type="date"
						bind:value={fromDate}
						class="w-full rounded-xl border border-border-subtle bg-surface px-3 py-2.5 text-xs text-ink tabular-nums focus:border-brand focus:outline-none"
					/>
					<input
						aria-label="Sampai tanggal"
						type="date"
						bind:value={toDate}
						class="w-full rounded-xl border border-border-subtle bg-surface px-3 py-2.5 text-xs text-ink tabular-nums focus:border-brand focus:outline-none"
					/>
				</div>
			</div>

			<div class="flex items-center gap-2 md:col-span-1">
				<button
					type="submit"
					class="w-full rounded-xl bg-slate-dark px-3 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-slate-elevated"
				>
					Filter
				</button>
			</div>
		</div>
	</form>

	<!-- Immutable High-Density Audit Log Table -->
	<div class="mt-5 overflow-hidden rounded-2xl border border-border-subtle bg-surface">
		{#if data.items.length === 0}
			<div class="px-6 py-14 text-center">
				<p class="text-base font-bold text-ink">Tidak ada entri log audit yang cocok</p>
				<p class="mt-1 text-xs text-ink-muted">
					Coba ubah rentang tanggal, jenis event, atau kata kunci pencarian.
				</p>
				<a
					href={resolve('/pic/audit')}
					class="mt-4 inline-flex items-center gap-1.5 rounded-full bg-slate-dark px-4 py-2 text-xs font-semibold text-white"
				>
					<RotateCcw size={14} strokeWidth={1.75} />
					<span>Reset Filter</span>
				</a>
			</div>
		{:else}
			<div class="overflow-x-auto">
				<table class="w-full text-left text-xs sm:text-sm">
					<thead class="border-b border-border-subtle bg-surface-muted/70 text-xs text-ink-muted">
						<tr>
							<th class="px-5 py-3.5 font-semibold">Waktu (WIB)</th>
							<th class="px-5 py-3.5 font-semibold">Kode Transaksi</th>
							<th class="px-5 py-3.5 font-semibold">Aksi / Event</th>
							<th class="px-5 py-3.5 font-semibold">Aktor</th>
							<th class="px-5 py-3.5 font-semibold">Ringkasan Perubahan</th>
							<th class="px-5 py-3.5 text-right font-semibold">Dokumen</th>
						</tr>
					</thead>
					<tbody class="divide-y divide-border-subtle">
						{#each data.items as entry (entry.id)}
							<tr class="transition-colors hover:bg-surface-muted/50">
								<td
									class="px-5 py-4 align-top font-mono text-xs whitespace-nowrap text-ink-muted tabular-nums"
								>
									{entry.createdAtWibDisplay}
								</td>
								<td class="px-5 py-4 align-top font-bold whitespace-nowrap text-ink tabular-nums">
									{entry.requestCode ? `#${entry.requestCode}` : '—'}
								</td>
								<td class="px-5 py-4 align-top whitespace-nowrap">
									<span
										class={`inline-flex rounded-full px-2.5 py-0.5 text-[11px] font-bold tracking-wide ${getEventBadgeClass(entry.eventType)}`}
									>
										{entry.eventType}
									</span>
								</td>
								<td class="px-5 py-4 align-top text-xs font-medium whitespace-nowrap text-ink">
									{entry.actorName}
								</td>
								<td class="max-w-md px-5 py-4 align-top text-xs leading-relaxed text-ink-muted">
									{entry.summary}
								</td>
								<td class="px-5 py-4 text-right align-top whitespace-nowrap">
									{#if entry.bastPdfUrl}
										<!-- eslint-disable svelte/no-navigation-without-resolve -- API PDF endpoint -->
										<a
											href={entry.bastPdfUrl}
											target="_blank"
											rel="noopener noreferrer"
											class="inline-flex items-center gap-1.5 rounded-full border border-border-subtle bg-surface px-3 py-1.5 text-xs font-semibold text-ink transition-colors hover:border-brand hover:text-brand"
										>
											<FileText size={13} strokeWidth={1.75} />
											<span>Lihat BAST PDF</span>
										</a>
										<!-- eslint-enable svelte/no-navigation-without-resolve -->
									{:else}
										<span class="text-xs text-ink-muted">—</span>
									{/if}
								</td>
							</tr>
						{/each}
					</tbody>
				</table>
			</div>

			<!-- Immutable Footer + Pagination -->
			<div
				class="flex flex-col items-center justify-between gap-4 border-t border-border-subtle bg-surface-muted/40 px-5 py-4 sm:flex-row"
			>
				<p class="flex items-center gap-2 text-xs text-ink-muted">
					<Lock size={14} strokeWidth={1.75} class="shrink-0" />
					<span>Log audit bersifat permanen (immutable) dan tidak dapat diubah</span>
				</p>

				<div class="flex flex-wrap items-center gap-4">
					<span class="text-xs text-ink-muted tabular-nums">
						Menampilkan {data.pagination.showingFrom}–{data.pagination.showingTo} dari
						{data.pagination.totalItems} entri
					</span>

					<div class="flex items-center gap-1.5">
						<!-- eslint-disable svelte/no-navigation-without-resolve -- buildAuditHref uses resolve('/pic/audit') -->
						<a
							href={data.pagination.page > 1
								? buildAuditHref({ page: data.pagination.page - 1 })
								: undefined}
							aria-disabled={data.pagination.page <= 1}
							aria-label="Halaman sebelumnya"
							class={[
								'inline-flex h-8 w-8 items-center justify-center rounded-full border border-border-subtle text-xs transition-colors',
								data.pagination.page <= 1
									? 'pointer-events-none opacity-40'
									: 'bg-surface text-ink hover:bg-surface-muted'
							]}
						>
							<ChevronLeft size={15} strokeWidth={1.75} />
						</a>

						{#each pageNumbers as num (num)}
							<a
								href={buildAuditHref({ page: num })}
								aria-current={num === data.pagination.page ? 'page' : undefined}
								class={[
									'inline-flex h-8 w-8 items-center justify-center rounded-full text-xs font-bold tabular-nums transition-colors',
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
								? buildAuditHref({ page: data.pagination.page + 1 })
								: undefined}
							aria-disabled={data.pagination.page >= data.pagination.totalPages}
							aria-label="Halaman berikutnya"
							class={[
								'inline-flex h-8 w-8 items-center justify-center rounded-full border border-border-subtle text-xs transition-colors',
								data.pagination.page >= data.pagination.totalPages
									? 'pointer-events-none opacity-40'
									: 'bg-surface text-ink hover:bg-surface-muted'
							]}
						>
							<ChevronRight size={15} strokeWidth={1.75} />
						</a>
						<!-- eslint-enable svelte/no-navigation-without-resolve -->
					</div>
				</div>
			</div>
		{/if}
	</div>
</div>
