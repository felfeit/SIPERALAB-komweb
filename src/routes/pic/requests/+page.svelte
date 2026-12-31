<script lang="ts">
	import { enhance } from '$app/forms';
	import { goto, refreshAll } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { SvelteURLSearchParams } from 'svelte/reactivity';
	import {
		TriangleAlert,
		Ban,
		CircleCheck,
		LoaderCircle,
		Mail,
		MessageCircle,
		PackageCheck,
		Search,
		ShieldCheck,
		X
	} from 'lucide-svelte';
	import EquipmentArtwork from '#lib/components/EquipmentArtwork.svelte';
	import { formatIndonesianDate } from '#lib/domain/calendar.ts';
	import { EQUIPMENT_CATEGORIES } from '#lib/domain/equipment.ts';
	import {
		BORROWER_ROLE_LABELS,
		LOAN_STATUS_META,
		formatWibDateTime,
		formatWibShortStamp
	} from '#lib/domain/loan.ts';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	let searchQuery = $state('');
	let selectedCategory = $state('');
	let showRejectForm = $state(false);
	let rejectionReason = $state('');
	let processingAction = $state<'approve' | 'reject' | 'remind' | null>(null);

	$effect(() => {
		searchQuery = data.filters.q;
		selectedCategory = data.filters.category;
	});

	$effect(() => {
		// Reset rejection form when switching inspected request
		if (data.inspectedDetail?.requestCode) {
			showRejectForm = false;
			rejectionReason = '';
		}
	});

	const tabs = $derived([
		{ id: 'pending', label: 'Menunggu Persetujuan', count: data.tabCounts.pending },
		{ id: 'approved', label: 'Disetujui', count: data.tabCounts.approved },
		{ id: 'borrowed', label: 'Sedang Dipinjam', count: data.tabCounts.borrowed },
		{ id: 'overdue', label: 'Terlambat', count: data.tabCounts.overdue },
		{ id: 'completed', label: 'Selesai / Ditolak', count: data.tabCounts.completed }
	] as const);

	function buildRequestsUrl(overrides: {
		tab?: string;
		q?: string;
		category?: string;
		inspect?: string;
	}): string {
		const params = new SvelteURLSearchParams();
		const nextTab = overrides.tab ?? data.filters.tab;
		const nextQ = (overrides.q ?? searchQuery).trim();
		const nextCat = overrides.category ?? selectedCategory;
		const nextInspect = overrides.inspect !== undefined ? overrides.inspect : data.filters.inspect;

		params.set('tab', nextTab);
		if (nextQ) params.set('q', nextQ);
		if (nextCat) params.set('category', nextCat);
		if (nextInspect) params.set('inspect', nextInspect);

		return `${resolve('/pic/requests')}?${params.toString()}`;
	}

	function navigateRequests(overrides: {
		tab?: string;
		q?: string;
		category?: string;
		inspect?: string;
	}) {
		const target = buildRequestsUrl(overrides);
		// eslint-disable-next-line svelte/no-navigation-without-resolve -- built from resolve('/pic/requests')
		void goto(target, { reset: false });
	}

	function handleFilterSubmit(event: SubmitEvent) {
		event.preventDefault();
		navigateRequests({ q: searchQuery, category: selectedCategory, inspect: '' });
	}

	function openDrawer(requestCode: string) {
		navigateRequests({ inspect: requestCode });
	}

	function closeDrawer() {
		showRejectForm = false;
		rejectionReason = '';
		navigateRequests({ inspect: '' });
	}
</script>

<svelte:head>
	<title>Manajemen Permohonan & Sirkulasi — SiPeraLab PIC</title>
</svelte:head>

<div class="mx-auto max-w-300">
	<header>
		<h1 class="text-2xl font-bold text-ink sm:text-3xl">Manajemen Permohonan & Sirkulasi</h1>
	</header>

	<!-- Action Feedback Banner -->
	{#if form && 'success' in form && form.success}
		<div
			class="mt-5 flex items-center gap-2.5 rounded-2xl border border-status-success-text/20 bg-status-success-bg px-4 py-3 text-sm font-medium text-status-success-text"
			role="status"
		>
			<CircleCheck size={18} strokeWidth={1.75} class="shrink-0" />
			<span>
				{#if form.action === 'approve'}
					Permohonan <strong>#{form.requestCode}</strong> berhasil disetujui dan Tiket QR telah
					dikirim ke <strong>{form.maskedEmail}</strong>.
				{:else if form.action === 'remind'}
					Email pengingat untuk <strong>#{form.requestCode}</strong> berhasil dikirim ke
					<strong>{form.maskedEmail}</strong> dan tercatat di log notifikasi.
				{:else}
					Permohonan <strong>#{form.requestCode}</strong> telah ditolak dan notifikasi alasan
					dikirim ke <strong>{form.maskedEmail}</strong>.
				{/if}
			</span>
		</div>
	{:else if form && 'errorMessage' in form && form.errorMessage}
		<div
			class="mt-5 flex items-center gap-2.5 rounded-2xl border border-status-danger-text/20 bg-status-danger-bg px-4 py-3 text-sm font-medium text-status-danger-text"
			role="alert"
		>
			<TriangleAlert size={18} strokeWidth={1.75} class="shrink-0" />
			<span>{form.errorMessage}</span>
		</div>
	{/if}

	<!-- Status Filter Tabs -->
	<div
		class="mt-6 flex flex-wrap items-center gap-1 border-b border-border-subtle"
		role="tablist"
		aria-label="Filter status permohonan"
	>
		{#each tabs as tab (tab.id)}
			<button
				type="button"
				role="tab"
				aria-selected={data.filters.tab === tab.id}
				onclick={() => navigateRequests({ tab: tab.id, inspect: '' })}
				class={[
					'relative px-4 py-3 text-sm font-medium transition-colors',
					data.filters.tab === tab.id ? 'font-bold text-ink' : 'text-ink-muted hover:text-ink'
				]}
			>
				<span>{tab.label}</span>
				<span class="ml-1 text-xs tabular-nums">({tab.count})</span>
				{#if data.filters.tab === tab.id}
					<span class="absolute right-3 bottom-0 left-3 h-0.5 rounded-full bg-brand"></span>
				{/if}
			</button>
		{/each}
	</div>

	<!-- Search & Category Filter Row -->
	<form onsubmit={handleFilterSubmit} class="mt-5 flex flex-wrap items-center gap-3">
		<div class="relative min-w-60 flex-1 sm:max-w-sm">
			<Search
				size={16}
				strokeWidth={1.75}
				class="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-ink-muted"
			/>
			<input
				type="search"
				bind:value={searchQuery}
				placeholder="Cari kode #REQ atau NIM/NIP..."
				aria-label="Cari kode transaksi atau NIM/NIP"
				class="w-full rounded-xl border border-border-subtle bg-surface py-2.5 pr-4 pl-10 text-sm text-ink placeholder:text-ink-muted focus:border-brand focus:outline-none"
			/>
		</div>

		<select
			aria-label="Filter kategori perangkat"
			bind:value={selectedCategory}
			onchange={() => navigateRequests({ category: selectedCategory, inspect: '' })}
			class="rounded-xl border border-border-subtle bg-surface px-3.5 py-2.5 text-sm text-ink focus:border-brand focus:outline-none"
		>
			<option value="">Semua Kategori</option>
			{#each EQUIPMENT_CATEGORIES as cat (cat.value)}
				<option value={cat.value}>{cat.label}</option>
			{/each}
		</select>

		<button
			type="submit"
			class="rounded-xl bg-slate-dark px-4 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-slate-elevated"
		>
			Filter
		</button>
	</form>

	<!-- Requests Data Table -->
	<div class="mt-5 overflow-hidden rounded-2xl border border-border-subtle bg-surface">
		{#if data.requests.length === 0}
			<div class="px-6 py-14 text-center">
				<p class="text-base font-bold text-ink">Tidak ada permohonan pada filter ini</p>
				<p class="mt-1 text-xs text-ink-muted">
					Coba pilih tab status lain atau hapus kata kunci pencarian.
				</p>
			</div>
		{:else}
			<div class="overflow-x-auto">
				<table class="w-full text-left text-sm">
					<thead class="border-b border-border-subtle bg-surface-muted/70 text-xs text-ink-muted">
						<tr>
							<th class="px-5 py-3.5 font-semibold">Kode & Tanggal</th>
							<th class="px-5 py-3.5 font-semibold">Pemohon (NIM/NIP)</th>
							<th class="px-5 py-3.5 font-semibold">Peralatan & Qty</th>
							<th class="px-5 py-3.5 font-semibold">Jadwal</th>
							<th class="px-5 py-3.5 font-semibold">Status</th>
							<th class="px-5 py-3.5 text-right font-semibold">Aksi</th>
						</tr>
					</thead>
					<tbody class="divide-y divide-border-subtle">
						{#each data.requests as req (req.id)}
							<tr
								class={[
									'transition-colors hover:bg-surface-muted/60',
									data.inspectedDetail?.requestCode === req.requestCode && 'bg-brand-soft/60'
								]}
							>
								<td class="px-5 py-4 align-top">
									<p class="font-bold text-ink tabular-nums">#{req.requestCode}</p>
									<p class="mt-0.5 text-xs text-ink-muted tabular-nums">
										{formatWibShortStamp(req.createdAt)}
									</p>
								</td>
								<td class="px-5 py-4 align-top">
									<p class="font-semibold text-ink">{req.borrowerName}</p>
									<p class="mt-0.5 text-xs text-ink-muted tabular-nums">
										{BORROWER_ROLE_LABELS[req.borrowerRole]} • {req.borrowerIdNumber}
									</p>
								</td>
								<td class="px-5 py-4 align-top">
									<p class="font-semibold text-ink">{req.equipmentName}</p>
									<p class="mt-0.5 text-xs text-ink-muted tabular-nums">
										{req.quantity} Unit • {req.equipmentSku}
									</p>
								</td>
								<td class="px-5 py-4 align-top text-xs text-ink-muted tabular-nums">
									{formatWibShortStamp(req.pickupAt).split(',')[0]} –
									{formatWibShortStamp(req.effectiveDueAt).split(',')[0]}
								</td>
								<td class="px-5 py-4 align-top">
									<span
										class={[
											'inline-flex rounded-full px-2.5 py-0.5 text-[11px] font-semibold',
											LOAN_STATUS_META[req.status].tone === 'success' &&
												'bg-status-success-bg text-status-success-text',
											LOAN_STATUS_META[req.status].tone === 'warning' &&
												'bg-status-warning-bg text-status-warning-text',
											LOAN_STATUS_META[req.status].tone === 'danger' &&
												'bg-status-danger-bg text-status-danger-text',
											LOAN_STATUS_META[req.status].tone === 'info' &&
												'bg-status-info-bg text-status-info-text',
											LOAN_STATUS_META[req.status].tone === 'neutral' &&
												'bg-surface-muted text-ink-muted'
										]}
									>
										{LOAN_STATUS_META[req.status].shortLabel}
									</span>
								</td>
								<td class="px-5 py-4 text-right align-top">
									<button
										type="button"
										onclick={() => openDrawer(req.requestCode)}
										class="rounded-full border border-border-subtle bg-surface px-4 py-1.5 text-xs font-semibold text-ink transition-colors hover:border-brand hover:text-brand"
									>
										Tinjau
									</button>
								</td>
							</tr>
						{/each}
					</tbody>
				</table>
			</div>
		{/if}
	</div>
</div>

<!-- 440px Right-Side Slide-Over Inspection Drawer (09-pic-request-management.png) -->
{#if data.inspectedDetail}
	<div
		class="fixed inset-0 z-50 flex justify-end bg-slate-dark/45 backdrop-blur-[1px]"
		role="dialog"
		aria-modal="true"
		aria-labelledby="drawer-request-code"
	>
		<button
			type="button"
			class="flex-1 cursor-default"
			aria-label="Tutup panel tinjauan"
			onclick={closeDrawer}
		></button>

		<aside
			class="flex h-full w-full max-w-110 flex-col border-l border-border-subtle bg-surface shadow-2xl"
		>
			<!-- Drawer Header -->
			<div class="flex items-center justify-between border-b border-border-subtle px-6 py-4">
				<div class="flex items-center gap-2.5">
					<h2 id="drawer-request-code" class="text-lg font-bold text-ink tabular-nums">
						#{data.inspectedDetail.requestCode}
					</h2>
					<span
						class={[
							'inline-flex rounded-full px-2.5 py-0.5 text-[11px] font-semibold',
							LOAN_STATUS_META[data.inspectedDetail.status].tone === 'success' &&
								'bg-status-success-bg text-status-success-text',
							LOAN_STATUS_META[data.inspectedDetail.status].tone === 'warning' &&
								'bg-status-warning-bg text-status-warning-text',
							LOAN_STATUS_META[data.inspectedDetail.status].tone === 'danger' &&
								'bg-status-danger-bg text-status-danger-text',
							LOAN_STATUS_META[data.inspectedDetail.status].tone === 'info' &&
								'bg-status-info-bg text-status-info-text',
							LOAN_STATUS_META[data.inspectedDetail.status].tone === 'neutral' &&
								'bg-surface-muted text-ink-muted'
						]}
					>
						{LOAN_STATUS_META[data.inspectedDetail.status].shortLabel}
					</span>
				</div>

				<button
					type="button"
					onclick={closeDrawer}
					aria-label="Tutup drawer"
					class="rounded-lg p-1.5 text-ink-muted hover:bg-surface-muted hover:text-ink"
				>
					<X size={18} strokeWidth={1.75} />
				</button>
			</div>

			<!-- Drawer Scrollable Body -->
			<div class="flex-1 space-y-5 overflow-y-auto px-6 py-5">
				<!-- Data Pemohon Card -->
				<div>
					<p class="text-xs font-semibold text-ink-muted">Data Pemohon</p>
					<div class="mt-2 rounded-2xl border border-border-subtle bg-surface p-4">
						<div class="flex items-start justify-between gap-2">
							<div>
								<p class="text-base font-bold text-ink">{data.inspectedDetail.borrowerName}</p>
								<p class="mt-0.5 text-xs text-ink-muted tabular-nums">
									{BORROWER_ROLE_LABELS[data.inspectedDetail.borrowerRole]} •
									{data.inspectedDetail.borrowerIdNumber}
								</p>
							</div>
							{#if data.inspectedDetail.hasActivePenalty}
								<span
									class="inline-flex items-center gap-1 rounded-full bg-status-danger-bg px-2.5 py-1 text-[11px] font-semibold text-status-danger-text"
								>
									<Ban size={12} strokeWidth={1.75} />
									<span>Penalti Aktif</span>
								</span>
							{:else}
								<span
									class="inline-flex items-center gap-1 rounded-full bg-status-success-bg px-2.5 py-1 text-[11px] font-semibold text-status-success-text"
								>
									<ShieldCheck size={12} strokeWidth={1.75} />
									<span>Bebas Penalti - Aman</span>
								</span>
							{/if}
						</div>

						<div
							class="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-border-subtle pt-3 text-xs"
						>
							<span class="truncate text-ink">{data.inspectedDetail.borrowerEmail}</span>
							{#if data.inspectedDetail.emailVerified}
								<span
									class="rounded-full bg-status-success-bg px-2 py-0.5 text-[11px] font-semibold text-status-success-text"
								>
									Email Terverifikasi
								</span>
							{/if}
						</div>

						<div class="mt-3">
							<a
								href={`https://wa.me/${data.inspectedDetail.whatsappUrl.replace(/^https:\/\/wa\.me\//, '')}`}
								target="_blank"
								rel="noopener noreferrer"
								class="inline-flex items-center gap-1.5 text-xs font-semibold text-brand hover:underline"
							>
								<MessageCircle size={14} strokeWidth={1.75} />
								<span>Hubungi Peminjam via WhatsApp</span>
							</a>
						</div>
					</div>
				</div>

				<!-- Perangkat Diminta Card -->
				<div>
					<p class="text-xs font-semibold text-ink-muted">Perangkat Diminta</p>
					<div class="mt-2 rounded-2xl border border-border-subtle bg-surface p-4">
						<div class="flex items-center gap-3.5">
							<div class="w-16 shrink-0">
								<EquipmentArtwork
									name={data.inspectedDetail.equipment.name}
									sku={data.inspectedDetail.equipment.sku}
									category={data.inspectedDetail.equipment.category}
									imageUrl={data.inspectedDetail.equipment.imageUrl}
									variant="thumb"
								/>
							</div>
							<div class="min-w-0">
								<p class="text-sm font-bold text-ink">{data.inspectedDetail.equipment.name}</p>
								<p class="mt-0.5 text-xs text-ink-muted tabular-nums">
									{data.inspectedDetail.quantity} Unit • SKU {data.inspectedDetail.equipment.sku}
								</p>
							</div>
						</div>

						<!-- Live Real-Time Availability Bar -->
						<div
							class={[
								'mt-3.5 flex items-center gap-2 rounded-xl px-3.5 py-2.5 text-xs font-semibold tabular-nums',
								data.inspectedDetail.availableForRange >= data.inspectedDetail.quantity
									? 'bg-status-success-bg text-status-success-text'
									: 'bg-status-danger-bg text-status-danger-text'
							]}
						>
							<PackageCheck size={15} strokeWidth={1.75} class="shrink-0" />
							<span>
								Tersedia {data.inspectedDetail.availableForRange} unit pada
								{formatIndonesianDate(data.inspectedDetail.pickupDateWib, { shortMonth: true })} –
								{formatIndonesianDate(data.inspectedDetail.effectiveDueDateWib, {
									shortMonth: true
								})}
							</span>
						</div>

						<dl class="mt-3 space-y-1.5 text-xs text-ink-muted">
							<div class="flex justify-between gap-2">
								<dt>Jadwal Ambil</dt>
								<dd class="font-semibold text-ink tabular-nums">
									{formatWibDateTime(data.inspectedDetail.pickupAt, { shortMonth: true })}
								</dd>
							</div>
							<div class="flex justify-between gap-2">
								<dt>Jatuh Tempo Efektif</dt>
								<dd class="font-semibold text-brand tabular-nums">
									{formatWibDateTime(data.inspectedDetail.effectiveDueAt, { shortMonth: true })}
								</dd>
							</div>
						</dl>
					</div>
				</div>

				<!-- Keperluan Akademik -->
				<div>
					<p class="text-xs font-semibold text-ink-muted">Keperluan Akademik</p>
					<div
						class="mt-2 rounded-2xl border border-border-subtle bg-surface p-4 text-sm leading-relaxed text-ink"
					>
						{data.inspectedDetail.purpose}
					</div>
				</div>

				{#if data.inspectedDetail.rejectionReason}
					<div
						class="rounded-2xl border border-status-danger-text/25 bg-status-danger-bg p-4 text-xs text-status-danger-text"
					>
						<p class="font-bold">Alasan Penolakan</p>
						<p class="mt-1">{data.inspectedDetail.rejectionReason}</p>
					</div>
				{/if}

				<!-- Inline Rejection Reason Input -->
				{#if showRejectForm && data.inspectedDetail.status === 'PENDING_APPROVAL'}
					<form
						method="POST"
						action="?/reject"
						{@attach enhance(() => {
							processingAction = 'reject';
							return async ({ result, update }) => {
								processingAction = null;
								await update();
								if (result.type === 'success') {
									showRejectForm = false;
									await refreshAll();
								}
							};
						})}
						class="space-y-3 rounded-2xl border border-status-danger-text/30 bg-status-danger-bg/40 p-4"
					>
						<input type="hidden" name="requestId" value={data.inspectedDetail.id} />
						<label
							for="reject-reason-input"
							class="block text-xs font-bold text-status-danger-text"
						>
							Alasan Penolakan (Wajib, min. 10 karakter)
						</label>
						<textarea
							id="reject-reason-input"
							name="reason"
							rows={3}
							required
							minlength={10}
							bind:value={rejectionReason}
							placeholder="Contoh: Unit dijadwalkan untuk ujian praktikum wajib kelas TI-3A pada tanggal tersebut."
							class="w-full rounded-xl border border-border-subtle bg-surface p-3 text-xs text-ink placeholder:text-ink-muted focus:border-status-danger-text focus:outline-none"
						></textarea>
						<div class="flex items-center justify-end gap-2">
							<button
								type="button"
								onclick={() => (showRejectForm = false)}
								class="rounded-full border border-border-subtle bg-surface px-3.5 py-1.5 text-xs font-semibold text-ink"
							>
								Batal
							</button>
							<button
								type="submit"
								disabled={processingAction !== null || rejectionReason.trim().length < 10}
								class="inline-flex items-center gap-1.5 rounded-full bg-status-danger-text px-4 py-1.5 text-xs font-semibold text-white disabled:opacity-50"
							>
								{#if processingAction === 'reject'}
									<LoaderCircle size={13} strokeWidth={1.75} class="animate-spin" />
									<span>Memproses...</span>
								{:else}
									<span>Konfirmasi Penolakan</span>
								{/if}
							</button>
						</div>
					</form>
				{/if}
			</div>

			<!-- Sticky Bottom Action Footer (PENDING_APPROVAL only) -->
			{#if data.inspectedDetail.status === 'PENDING_APPROVAL'}
				<div
					class="flex items-center justify-between gap-3 border-t border-border-subtle bg-surface px-6 py-4"
				>
					<button
						type="button"
						onclick={() => (showRejectForm = !showRejectForm)}
						disabled={processingAction !== null}
						class="flex-1 rounded-full border border-status-danger-text/50 bg-surface px-4 py-2.5 text-xs font-semibold text-status-danger-text transition-colors hover:bg-status-danger-bg disabled:opacity-50"
					>
						Tolak Permohonan
					</button>

					<form
						method="POST"
						action="?/approve"
						{@attach enhance(() => {
							processingAction = 'approve';
							return async ({ result, update }) => {
								processingAction = null;
								await update();
								if (result.type === 'success') {
									await refreshAll();
								}
							};
						})}
						class="flex-1"
					>
						<input type="hidden" name="requestId" value={data.inspectedDetail.id} />
						<button
							type="submit"
							disabled={processingAction !== null || data.inspectedDetail.hasActivePenalty}
							class="inline-flex w-full items-center justify-center gap-1.5 rounded-full bg-brand px-4 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-brand-hover disabled:opacity-50"
						>
							{#if processingAction === 'approve'}
								<LoaderCircle size={14} strokeWidth={1.75} class="animate-spin" />
								<span>Menyetujui...</span>
							{:else}
								<span>Setujui & Terbitkan Tiket QR</span>
							{/if}
						</button>
					</form>
				</div>
			{:else if data.inspectedDetail.status === 'BORROWED' || data.inspectedDetail.status === 'OVERDUE'}
				<div
					class="flex items-center justify-between gap-3 border-t border-border-subtle bg-surface px-6 py-4"
				>
					<form
						method="POST"
						action="?/sendReminder"
						{@attach enhance(() => {
							processingAction = 'remind';
							return async ({ result, update }) => {
								processingAction = null;
								await update();
								if (result.type === 'success') {
									await refreshAll();
								}
							};
						})}
						class="w-full"
					>
						<input type="hidden" name="requestId" value={data.inspectedDetail.id} />
						<button
							type="submit"
							disabled={processingAction !== null}
							class="inline-flex w-full items-center justify-center gap-2 rounded-full bg-slate-dark px-4 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-slate-elevated disabled:opacity-50"
						>
							{#if processingAction === 'remind'}
								<LoaderCircle size={14} strokeWidth={1.75} class="animate-spin" />
								<span>Mengirim Pengingat...</span>
							{:else}
								<Mail size={14} strokeWidth={1.75} />
								<span>Kirim Email Pengingat Pengembalian</span>
							{/if}
						</button>
					</form>
				</div>
			{/if}
		</aside>
	</div>
{/if}
