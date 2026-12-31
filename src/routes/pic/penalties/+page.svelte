<script lang="ts">
	import { enhance } from '$app/forms';
	import { refreshAll } from '$app/navigation';
	import { resolve } from '$app/paths';
	import {
		CircleAlert,
		CircleCheck,
		Clock,
		LoaderCircle,
		Search,
		ShieldAlert,
		ShieldCheck,
		X
	} from 'lucide-svelte';
	import type { PenaltyListItem } from '#lib/server/services/penalties.ts';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	type FilterTab = 'ALL' | 'ACTIVE' | 'LIFTED' | 'EXPIRED';

	let activeTab = $state<FilterTab>('ALL');
	let searchQuery = $state('');
	let liftingTarget = $state<PenaltyListItem | null>(null);
	let liftReason = $state('');
	let submittingLift = $state(false);

	const filteredItems = $derived.by(() => {
		const q = searchQuery.trim().toLowerCase();
		return data.items.filter((item) => {
			if (activeTab !== 'ALL' && item.status !== activeTab) {
				return false;
			}
			if (!q) return true;
			return (
				item.borrowerName.toLowerCase().includes(q) ||
				item.borrowerIdNumber.toLowerCase().includes(q) ||
				item.borrowerEmail.toLowerCase().includes(q) ||
				item.sourceRequestCode.toLowerCase().includes(q) ||
				item.equipmentName.toLowerCase().includes(q)
			);
		});
	});

	function openLiftModal(item: PenaltyListItem) {
		liftingTarget = item;
		liftReason = '';
	}

	function closeLiftModal() {
		if (submittingLift) return;
		liftingTarget = null;
		liftReason = '';
	}
</script>

<svelte:head>
	<title>Manajemen Penalti Peminjam — SiPeraLab</title>
</svelte:head>

<div class="mx-auto max-w-300">
	<!-- Header -->
	<div class="flex flex-wrap items-start justify-between gap-4">
		<div>
			<h1 class="text-2xl font-bold text-ink sm:text-3xl">Penalti Peminjam</h1>
			<p class="mt-1 text-sm text-ink-muted">
				Peminjam yang mengembalikan perangkat terlambat dikenakan masa jeda otomatis selama
				<strong class="font-semibold text-ink">14 hari kerja</strong> (Senin–Jumat, melewati hari libur
				lab).
			</p>
		</div>
	</div>

	<!-- Feedback Banners -->
	{#if form && 'lifted' in form && form.lifted}
		<div
			class="mt-5 flex items-center gap-2.5 rounded-2xl border border-status-success-text/20 bg-status-success-bg px-4 py-3 text-sm font-medium text-status-success-text"
			role="status"
		>
			<CircleCheck size={18} strokeWidth={1.75} class="shrink-0" />
			<span>
				Penalti untuk NIM/NIP <strong class="tabular-nums">{form.borrowerIdNumber}</strong> berhasil dicabut
				dan dicatat ke Audit Log.
			</span>
		</div>
	{:else if form && 'errorMessage' in form && form.errorMessage}
		<div
			class="mt-5 flex items-center gap-2.5 rounded-2xl border border-status-danger-text/20 bg-status-danger-bg px-4 py-3 text-sm font-medium text-status-danger-text"
			role="alert"
		>
			<CircleAlert size={18} strokeWidth={1.75} class="shrink-0" />
			<span>{form.errorMessage}</span>
		</div>
	{/if}

	<!-- 3-Stat Summary Strip -->
	<section class="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-3" aria-label="Ringkasan penalti">
		<div class="rounded-2xl border border-border-subtle bg-surface p-5">
			<div class="flex items-center justify-between">
				<span class="text-xs font-medium text-ink-muted">Penalti Aktif</span>
				<span
					class="rounded-full bg-status-danger-bg px-2.5 py-0.5 text-[11px] font-semibold text-status-danger-text"
				>
					Diblokir
				</span>
			</div>
			<p
				class={[
					'mt-3 text-2xl font-bold tabular-nums',
					data.activeCount > 0 ? 'text-status-danger-text' : 'text-ink'
				]}
			>
				{data.activeCount} Peminjam
			</p>
		</div>

		<div class="rounded-2xl border border-border-subtle bg-surface p-5">
			<div class="flex items-center justify-between">
				<span class="text-xs font-medium text-ink-muted">Dicabut oleh PIC</span>
				<span
					class="rounded-full bg-status-info-bg px-2.5 py-0.5 text-[11px] font-semibold text-status-info-text"
				>
					Dispensasi
				</span>
			</div>
			<p class="mt-3 text-2xl font-bold text-ink tabular-nums">{data.liftedCount} Riwayat</p>
		</div>

		<div class="rounded-2xl border border-border-subtle bg-surface p-5">
			<div class="flex items-center justify-between">
				<span class="text-xs font-medium text-ink-muted">Masa Jeda Selesai</span>
				<span
					class="rounded-full bg-surface-muted px-2.5 py-0.5 text-[11px] font-semibold text-ink-muted"
				>
					Berakhir
				</span>
			</div>
			<p class="mt-3 text-2xl font-bold text-ink tabular-nums">{data.expiredCount} Riwayat</p>
		</div>
	</section>

	<!-- Filter & Search Card -->
	<section class="mt-6 rounded-2xl border border-border-subtle bg-surface">
		<div
			class="flex flex-wrap items-center justify-between gap-4 border-b border-border-subtle p-4 sm:px-6"
		>
			<!-- Status Filter Pills -->
			<div
				class="flex flex-wrap items-center gap-2"
				role="tablist"
				aria-label="Filter status penalti"
			>
				<button
					type="button"
					role="tab"
					aria-selected={activeTab === 'ALL'}
					onclick={() => (activeTab = 'ALL')}
					class={[
						'rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors',
						activeTab === 'ALL'
							? 'bg-slate-dark text-white'
							: 'bg-surface-muted text-ink-muted hover:text-ink'
					]}
				>
					Semua ({data.items.length})
				</button>
				<button
					type="button"
					role="tab"
					aria-selected={activeTab === 'ACTIVE'}
					onclick={() => (activeTab = 'ACTIVE')}
					class={[
						'rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors',
						activeTab === 'ACTIVE'
							? 'bg-brand text-white'
							: 'bg-surface-muted text-ink-muted hover:text-ink'
					]}
				>
					Aktif ({data.activeCount})
				</button>
				<button
					type="button"
					role="tab"
					aria-selected={activeTab === 'LIFTED'}
					onclick={() => (activeTab = 'LIFTED')}
					class={[
						'rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors',
						activeTab === 'LIFTED'
							? 'bg-slate-dark text-white'
							: 'bg-surface-muted text-ink-muted hover:text-ink'
					]}
				>
					Dicabut ({data.liftedCount})
				</button>
				<button
					type="button"
					role="tab"
					aria-selected={activeTab === 'EXPIRED'}
					onclick={() => (activeTab = 'EXPIRED')}
					class={[
						'rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors',
						activeTab === 'EXPIRED'
							? 'bg-slate-dark text-white'
							: 'bg-surface-muted text-ink-muted hover:text-ink'
					]}
				>
					Berakhir ({data.expiredCount})
				</button>
			</div>

			<!-- Local Search -->
			<div class="relative w-full sm:w-72">
				<Search
					size={15}
					strokeWidth={1.75}
					class="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-ink-muted"
				/>
				<input
					type="search"
					bind:value={searchQuery}
					placeholder="Cari nama, NIM/NIP, atau #REQ..."
					aria-label="Cari data penalti peminjam"
					class="w-full rounded-full border border-border-subtle bg-surface-muted py-2 pr-4 pl-9 text-xs text-ink placeholder:text-ink-muted focus:border-brand focus:bg-surface focus:outline-none"
				/>
			</div>
		</div>

		<!-- Table / Empty State -->
		{#if filteredItems.length === 0}
			<div class="px-6 py-14 text-center">
				<div
					class="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-surface-muted text-ink-muted"
				>
					<ShieldCheck size={22} strokeWidth={1.75} />
				</div>
				<p class="mt-3 text-sm font-bold text-ink">Tidak ada data penalti pada filter ini</p>
				<p class="mt-1 text-xs text-ink-muted">
					Penalti otomatis tercatat ketika perangkat dikembalikan melewati tanggal jatuh tempo
					efektif.
				</p>
			</div>
		{:else}
			<div class="overflow-x-auto">
				<table class="w-full min-w-195 border-collapse text-left text-xs">
					<thead>
						<tr class="border-b border-border-subtle bg-surface-muted/60 text-ink-muted">
							<th class="px-5 py-3 font-semibold">Peminjam</th>
							<th class="px-5 py-3 font-semibold">Sumber Transaksi & Alasan</th>
							<th class="px-5 py-3 font-semibold">Berlaku Hingga (WIB)</th>
							<th class="px-5 py-3 font-semibold">Status</th>
							<th class="px-5 py-3 text-right font-semibold">Aksi</th>
						</tr>
					</thead>
					<tbody class="divide-y divide-border-subtle">
						{#each filteredItems as item (item.id)}
							<tr class="align-top transition-colors hover:bg-surface-muted/40">
								<td class="px-5 py-4">
									<p class="font-bold text-ink">{item.borrowerName}</p>
									<p class="mt-0.5 text-ink-muted tabular-nums">{item.borrowerIdNumber}</p>
									<p class="mt-0.5 text-[11px] text-ink-muted">{item.borrowerEmail}</p>
								</td>

								<td class="max-w-sm px-5 py-4">
									<div class="flex flex-wrap items-center gap-2">
										<!-- eslint-disable svelte/no-navigation-without-resolve -- built from resolve('/pic/requests') -->
										<a
											href={`${resolve('/pic/requests')}?q=${encodeURIComponent(item.sourceRequestCode)}`}
											class="font-bold text-brand tabular-nums hover:underline"
										>
											#{item.sourceRequestCode}
										</a>
										<!-- eslint-enable svelte/no-navigation-without-resolve -->
										<span class="text-ink-muted">•</span>
										<span class="font-semibold text-ink">{item.equipmentName}</span>
									</div>
									<p class="mt-1 leading-relaxed text-ink-muted">{item.reason}</p>
									{#if item.status === 'LIFTED' && item.liftReason}
										<p
											class="mt-2 rounded-lg bg-status-info-bg/60 px-2.5 py-1.5 text-[11px] text-status-info-text"
										>
											<strong>Dicabut oleh {item.liftedByName ?? 'PIC'}:</strong>
											{item.liftReason}
										</p>
									{/if}
								</td>

								<td class="px-5 py-4 whitespace-nowrap">
									<span
										class="inline-flex items-center gap-1.5 font-semibold text-ink tabular-nums"
									>
										<Clock size={13} strokeWidth={1.75} class="text-ink-muted" />
										<span>{item.blockedUntilDisplay}</span>
									</span>
								</td>

								<td class="px-5 py-4 whitespace-nowrap">
									{#if item.status === 'ACTIVE'}
										<span
											class="inline-flex items-center gap-1 rounded-full bg-status-danger-bg px-2.5 py-0.5 text-[11px] font-semibold text-status-danger-text"
										>
											<ShieldAlert size={12} strokeWidth={1.75} />
											<span>Aktif</span>
										</span>
									{:else if item.status === 'LIFTED'}
										<span
											class="inline-flex items-center rounded-full bg-status-info-bg px-2.5 py-0.5 text-[11px] font-semibold text-status-info-text"
										>
											Dicabut PIC
										</span>
									{:else}
										<span
											class="inline-flex items-center rounded-full bg-surface-muted px-2.5 py-0.5 text-[11px] font-semibold text-ink-muted"
										>
											Berakhir
										</span>
									{/if}
								</td>

								<td class="px-5 py-4 text-right whitespace-nowrap">
									{#if item.status === 'ACTIVE'}
										<button
											type="button"
											onclick={() => openLiftModal(item)}
											class="rounded-full border border-brand/30 bg-brand-soft px-3.5 py-1.5 text-xs font-semibold text-brand transition-colors hover:bg-brand hover:text-white"
										>
											Cabut Penalti
										</button>
									{:else}
										<span class="text-[11px] text-ink-muted">—</span>
									{/if}
								</td>
							</tr>
						{/each}
					</tbody>
				</table>
			</div>
		{/if}
	</section>
</div>

<!-- Modal Cabut Penalti -->
{#if liftingTarget}
	<div
		class="fixed inset-0 z-50 flex items-center justify-center p-4"
		role="dialog"
		aria-modal="true"
		aria-labelledby="lift-penalty-modal-title"
	>
		<button
			type="button"
			class="fixed inset-0 bg-slate-dark/60"
			aria-label="Tutup modal pencabutan penalti"
			onclick={closeLiftModal}
		></button>

		<div
			class="relative z-10 w-full max-w-lg rounded-2xl border border-border-subtle bg-surface p-6 shadow-2xl"
		>
			<div class="flex items-start justify-between gap-4">
				<div>
					<h2 id="lift-penalty-modal-title" class="text-lg font-bold text-ink">
						Cabut Penalti Lebih Awal
					</h2>
					<p class="mt-1 text-xs text-ink-muted">
						Pencabutan ini akan membuka kembali akses peminjaman dan tercatat permanen di Audit Log.
					</p>
				</div>
				<button
					type="button"
					onclick={closeLiftModal}
					aria-label="Tutup dialog"
					class="rounded-lg p-1.5 text-ink-muted hover:bg-surface-muted hover:text-ink"
				>
					<X size={18} strokeWidth={1.75} />
				</button>
			</div>

			<div class="mt-4 rounded-xl border border-border-subtle bg-surface-muted p-3.5 text-xs">
				<p class="font-bold text-ink">
					{liftingTarget.borrowerName}
					<span class="font-normal text-ink-muted tabular-nums">
						({liftingTarget.borrowerIdNumber})
					</span>
				</p>
				<p class="mt-1 text-ink-muted">
					Sumber: <strong class="text-ink tabular-nums">#{liftingTarget.sourceRequestCode}</strong>
					• {liftingTarget.equipmentName}
				</p>
				<p class="mt-1 text-ink-muted">
					Berlaku hingga: <strong class="text-status-danger-text tabular-nums">
						{liftingTarget.blockedUntilDisplay}
					</strong>
				</p>
			</div>

			<form
				method="POST"
				action="?/lift"
				class="mt-4 space-y-4"
				{@attach enhance(() => {
					submittingLift = true;
					return async ({ result, update }) => {
						submittingLift = false;
						await update();
						if (result.type === 'success') {
							liftingTarget = null;
							liftReason = '';
							await refreshAll();
						}
					};
				})}
			>
				<input type="hidden" name="penaltyId" value={liftingTarget.id} />

				<div>
					<label for="lift-reason" class="block text-xs font-semibold text-ink">
						Alasan Pencabutan (Wajib, minimal 10 karakter)
					</label>
					<textarea
						id="lift-reason"
						name="reason"
						rows={3}
						required
						minlength={10}
						maxlength={500}
						bind:value={liftReason}
						placeholder="Contoh: Peminjam melampirkan surat keterangan sakit dari dokter kampus dan telah mengembalikan perangkat lengkap."
						class="mt-1.5 w-full rounded-xl border border-border-subtle bg-surface px-3.5 py-2.5 text-sm text-ink placeholder:text-ink-muted focus:border-brand focus:outline-none"
					></textarea>
					<p class="mt-1 text-right text-[11px] text-ink-muted tabular-nums">
						{liftReason.trim().length}/500 karakter
					</p>
				</div>

				<div class="flex items-center justify-end gap-2.5 pt-2">
					<button
						type="button"
						onclick={closeLiftModal}
						disabled={submittingLift}
						class="rounded-full border border-border-subtle bg-surface px-4 py-2 text-xs font-semibold text-ink transition-colors hover:bg-surface-muted disabled:opacity-60"
					>
						Batal
					</button>
					<button
						type="submit"
						disabled={submittingLift || liftReason.trim().length < 10}
						class="inline-flex items-center gap-2 rounded-full bg-brand px-5 py-2 text-xs font-semibold text-white transition-colors hover:bg-brand-hover disabled:opacity-60"
					>
						{#if submittingLift}
							<LoaderCircle size={14} strokeWidth={1.75} class="animate-spin" />
							<span>Memproses...</span>
						{:else}
							<span>Konfirmasi Cabut Penalti</span>
						{/if}
					</button>
				</div>
			</form>
		</div>
	</div>
{/if}
