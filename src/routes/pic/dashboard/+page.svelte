<script lang="ts">
	import { enhance } from '$app/forms';
	import { refreshAll } from '$app/navigation';
	import { resolve } from '$app/paths';
	import {
		CircleAlert,
		ArrowRight,
		Calendar,
		CircleCheck,
		LoaderCircle,
		Mail,
		MessageCircle,
		QrCode,
		RefreshCw,
		ShieldAlert
	} from 'lucide-svelte';
	import { formatIndonesianDate } from '#lib/domain/calendar.ts';
	import { BORROWER_ROLE_LABELS, formatWibShortStamp } from '#lib/domain/loan.ts';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	let sendingReminderId = $state<string | null>(null);
	let runningSweep = $state(false);
</script>

<svelte:head>
	<title>Dashboard Operasional PIC — SiPeraLab</title>
</svelte:head>

<div class="mx-auto max-w-300">
	<!-- Header Row -->
	<div class="flex flex-wrap items-center justify-between gap-4">
		<h1 class="text-2xl font-bold text-ink sm:text-3xl">Dashboard Operasional</h1>
		<div class="flex flex-wrap items-center gap-2.5">
			<form
				method="POST"
				action="?/runOverdueSweep"
				{@attach enhance(() => {
					runningSweep = true;
					return async ({ update }) => {
						runningSweep = false;
						await update();
						await refreshAll();
					};
				})}
			>
				<button
					type="submit"
					disabled={runningSweep}
					class="inline-flex items-center gap-1.5 rounded-full border border-border-subtle bg-surface px-3.5 py-2 text-xs font-semibold text-ink-muted transition-colors hover:border-brand hover:text-brand disabled:opacity-60"
				>
					<RefreshCw
						size={13}
						strokeWidth={1.75}
						class={runningSweep ? 'animate-spin text-brand' : ''}
					/>
					<span>{runningSweep ? 'Memeriksa...' : 'Jalankan Pengecekan Jatuh Tempo'}</span>
				</button>
			</form>

			<div
				class="inline-flex items-center gap-2 rounded-full border border-border-subtle bg-surface px-4 py-2 text-xs font-semibold text-ink"
			>
				<Calendar size={14} strokeWidth={1.75} class="text-ink-muted" />
				<span>{formatIndonesianDate(data.todayWib, { includeDayName: true })}</span>
			</div>
		</div>
	</div>

	{#if form && 'sweepCompleted' in form && form.sweepCompleted}
		<div
			class="mt-5 flex items-start gap-2.5 rounded-2xl border border-status-success-text/20 bg-status-success-bg px-4 py-3 text-sm font-medium text-status-success-text"
			role="status"
		>
			<CircleCheck size={18} strokeWidth={1.75} class="mt-0.5 shrink-0" />
			<span>
				Pengecekan jatuh tempo selesai ({form.sweepSummary.executedAtWib}):
				<strong class="tabular-nums">{form.sweepSummary.transitionedToOverdue}</strong> ditandai
				terlambat,
				<strong class="tabular-nums">{form.sweepSummary.remindersSent}</strong> email pengingat
				dikirim,
				<strong class="tabular-nums">{form.sweepSummary.remindersSkippedDuplicate}</strong> dilewati (sudah
				terkirim hari ini).
			</span>
		</div>
	{:else if form && 'reminderSent' in form && form.reminderSent}
		<div
			class="mt-5 flex items-center gap-2.5 rounded-2xl border border-status-success-text/20 bg-status-success-bg px-4 py-3 text-sm font-medium text-status-success-text"
			role="status"
		>
			<CircleCheck size={18} strokeWidth={1.75} class="shrink-0" />
			<span>
				Email pengingat untuk <strong>#{form.requestCode}</strong> berhasil dikirim ke
				<strong>{form.maskedEmail}</strong>.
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

	<!-- 4 Live KPI Cards -->
	<section
		class="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4"
		aria-label="Ringkasan KPI"
	>
		<!-- KPI 1: Menunggu Persetujuan -->
		<div class="rounded-2xl border border-border-subtle bg-surface p-5">
			<div class="flex items-start justify-between gap-2">
				<span class="text-xs font-medium text-ink-muted">Menunggu Persetujuan</span>
				<span
					class="rounded-full bg-status-warning-bg px-2.5 py-0.5 text-[11px] font-semibold text-status-warning-text"
				>
					Perlu Review
				</span>
			</div>
			<p class="mt-4 text-2xl font-bold text-ink tabular-nums">
				{data.kpis.pendingApprovalCount} Permohonan
			</p>
		</div>

		<!-- KPI 2: Sedang Dipinjam -->
		<div class="rounded-2xl border border-border-subtle bg-surface p-5">
			<div class="flex items-start justify-between gap-2">
				<span class="text-xs font-medium text-ink-muted">Sedang Dipinjam</span>
				<span
					class="rounded-full bg-status-info-bg px-2.5 py-0.5 text-[11px] font-semibold text-status-info-text"
				>
					Aktif
				</span>
			</div>
			<p class="mt-4 text-2xl font-bold text-ink tabular-nums">
				{data.kpis.activeBorrowedUnits} Unit
			</p>
		</div>

		<!-- KPI 3: Jatuh Tempo Hari Ini -->
		<div class="rounded-2xl border border-border-subtle bg-surface p-5">
			<div class="flex items-start justify-between gap-2">
				<span class="text-xs font-medium text-ink-muted">Jatuh Tempo Hari Ini</span>
				<span
					class="rounded-full bg-status-warning-bg px-2.5 py-0.5 text-[11px] font-semibold text-status-warning-text"
				>
					Hari Ini
				</span>
			</div>
			<p class="mt-4 text-2xl font-bold text-ink tabular-nums">
				{data.kpis.dueTodayCount} Peminjaman
			</p>
			<p class="mt-1 text-[11px] text-ink-muted">{data.todayCloseLabel}</p>
		</div>

		<!-- KPI 4: Pengembalian Terlambat -->
		<div class="rounded-2xl border border-border-subtle bg-surface p-5">
			<div class="flex items-start justify-between gap-2">
				<span class="text-xs font-medium text-ink-muted">Pengembalian Terlambat</span>
				<span
					class="rounded-full bg-status-danger-bg px-2.5 py-0.5 text-[11px] font-semibold text-status-danger-text"
				>
					Tindak Lanjut
				</span>
			</div>
			<p
				class={[
					'mt-4 text-2xl font-bold tabular-nums',
					data.kpis.overdueCount > 0 ? 'text-status-danger-text' : 'text-ink'
				]}
			>
				{data.kpis.overdueCount} Peminjaman
			</p>
		</div>
	</section>

	<!-- Lower 2-Column Operational Workspace -->
	<div class="mt-6 grid grid-cols-1 items-start gap-6 lg:grid-cols-[1.35fr_1fr]">
		<!-- LEFT: Daftar Pengajuan Masuk -->
		<section
			class="rounded-2xl border border-border-subtle bg-surface p-6"
			aria-labelledby="incoming-queue-heading"
		>
			<div class="flex items-center justify-between gap-3">
				<h2 id="incoming-queue-heading" class="text-lg font-bold text-ink">
					Daftar Pengajuan Masuk
				</h2>
				<span
					class="rounded-full border border-border-subtle bg-surface-muted px-3 py-1 text-xs font-semibold text-ink-muted tabular-nums"
				>
					{data.pendingRequests.length} Terbaru
				</span>
			</div>

			{#if data.pendingRequests.length === 0}
				<div
					class="mt-5 rounded-xl border border-dashed border-border-subtle bg-surface-muted/60 px-6 py-10 text-center"
				>
					<p class="text-sm font-semibold text-ink">Antrean persetujuan bersih</p>
					<p class="mt-1 text-xs text-ink-muted">
						Belum ada permohonan baru yang menunggu peninjauan PIC saat ini.
					</p>
				</div>
			{:else}
				<ul class="mt-4 divide-y divide-border-subtle">
					<!-- eslint-disable svelte/no-navigation-without-resolve -- uses resolve('/pic/requests') with inspect param -->
					{#each data.pendingRequests as req (req.id)}
						<li class="flex flex-wrap items-center justify-between gap-3 py-4 first:pt-2">
							<div class="min-w-0">
								<div class="flex items-center gap-2">
									<span class="text-xs font-bold text-ink tabular-nums">#{req.requestCode}</span>
									<span
										class="rounded-full bg-status-warning-bg px-2.5 py-0.5 text-[11px] font-semibold text-status-warning-text"
									>
										Menunggu
									</span>
								</div>
								<p class="mt-1 text-sm font-bold text-ink">
									{req.borrowerName} – {req.equipmentName}
									{#if req.quantity > 1}
										<span class="text-ink-muted">x{req.quantity}</span>
									{/if}
								</p>
								<p class="mt-0.5 text-xs text-ink-muted tabular-nums">
									{BORROWER_ROLE_LABELS[req.borrowerRole]} • {req.borrowerIdNumber} •
									{formatWibShortStamp(req.pickupAt).split(',')[0]} –
									{formatWibShortStamp(req.effectiveDueAt).split(',')[0]}
								</p>
							</div>

							<a
								href={`${resolve('/pic/requests')}?tab=pending&inspect=${encodeURIComponent(req.requestCode)}`}
								class="shrink-0 rounded-full border border-border-subtle bg-surface px-4 py-1.5 text-xs font-semibold text-ink transition-colors hover:border-brand hover:text-brand"
							>
								Tinjau
							</a>
						</li>
					{/each}
					<!-- eslint-enable svelte/no-navigation-without-resolve -->
				</ul>
			{/if}

			<div class="mt-4 flex justify-end border-t border-border-subtle pt-4">
				<a
					href={resolve('/pic/requests')}
					class="inline-flex items-center gap-1.5 text-xs font-bold text-brand transition-colors hover:text-brand-hover"
				>
					<span>Buka Seluruh Pengajuan</span>
					<ArrowRight size={14} strokeWidth={1.75} />
				</a>
			</div>
		</section>

		<!-- RIGHT: Peringatan & Jatuh Tempo -->
		<section
			class="rounded-2xl border border-border-subtle bg-surface p-6"
			aria-labelledby="alerts-heading"
		>
			<h2 id="alerts-heading" class="text-lg font-bold text-ink">Peringatan & Jatuh Tempo</h2>

			<div class="mt-4 space-y-3">
				<!-- Overdue Cards -->
				{#each data.overdueAlerts as alert (alert.id)}
					<div
						class="rounded-xl border border-status-danger-text/25 bg-status-danger-bg/60 p-4 text-xs"
					>
						<div class="flex items-start gap-2 text-status-danger-text">
							<CircleAlert size={16} strokeWidth={1.75} class="mt-0.5 shrink-0" />
							<div>
								<p class="font-bold">
									Terlambat {alert.daysLate} Hari – {alert.equipmentName}
								</p>
								<p class="mt-0.5 text-ink">
									Peminjam: {alert.borrowerName} (<span class="tabular-nums">
										#{alert.requestCode}
									</span>)
								</p>
							</div>
						</div>

						<div class="mt-3 flex flex-wrap items-center gap-2">
							<form
								method="POST"
								action="?/sendReminder"
								{@attach enhance(() => {
									sendingReminderId = alert.id;
									return async ({ update }) => {
										sendingReminderId = null;
										await update();
									};
								})}
							>
								<input type="hidden" name="requestId" value={alert.id} />
								<button
									type="submit"
									disabled={sendingReminderId === alert.id}
									class="inline-flex items-center gap-1.5 rounded-full border border-border-subtle bg-surface px-3 py-1.5 text-[11px] font-semibold text-ink transition-colors hover:bg-surface-muted disabled:opacity-60"
								>
									{#if sendingReminderId === alert.id}
										<LoaderCircle size={13} strokeWidth={1.75} class="animate-spin" />
										<span>Mengirim...</span>
									{:else}
										<Mail size={13} strokeWidth={1.75} />
										<span>Kirim Email Pengingat</span>
									{/if}
								</button>
							</form>

							<a
								href={`https://wa.me/${alert.whatsappUrl.replace(/^https:\/\/wa\.me\//, '')}`}
								target="_blank"
								rel="noopener noreferrer"
								class="inline-flex items-center gap-1.5 rounded-full border border-border-subtle bg-surface px-3 py-1.5 text-[11px] font-semibold text-ink transition-colors hover:bg-surface-muted"
							>
								<MessageCircle size={13} strokeWidth={1.75} />
								<span>Hubungi via WA</span>
							</a>
						</div>
					</div>
				{/each}

				<!-- Due Today Cards -->
				{#each data.dueTodayAlerts as due (due.id)}
					<div
						class="flex items-center justify-between gap-3 rounded-xl border border-border-subtle bg-surface-muted/70 p-4 text-xs"
					>
						<div>
							<p class="font-bold text-ink">{due.equipmentName}</p>
							<p class="mt-0.5 text-ink-muted">
								Jatuh tempo hari ini • {due.borrowerName} (#{due.requestCode})
							</p>
						</div>
						<span
							class="shrink-0 rounded-full bg-status-success-bg px-2.5 py-0.5 text-[11px] font-semibold text-status-success-text"
						>
							Siap
						</span>
					</div>
				{/each}

				{#if data.overdueAlerts.length === 0 && data.dueTodayAlerts.length === 0}
					<div
						class="rounded-xl border border-border-subtle bg-surface-muted/60 p-4 text-xs text-ink-muted"
					>
						Tidak ada keterlambatan atau jadwal jatuh tempo mendesak hari ini.
					</div>
				{/if}

				<!-- Tomorrow Schedule Summary -->
				<div
					class="flex items-center justify-between gap-2 rounded-xl border border-border-subtle bg-surface p-3.5 text-xs"
				>
					<span class="flex items-center gap-2 text-ink-muted">
						<Calendar size={14} strokeWidth={1.75} />
						<span>Besok ({formatIndonesianDate(data.tomorrowWib, { shortMonth: true })})</span>
					</span>
					<span class="font-bold text-ink tabular-nums">
						{data.kpis.tomorrowReturnsCount} pengembalian terjadwal
					</span>
				</div>

				<!-- Active Penalties Summary Link -->
				<a
					href={resolve('/pic/penalties')}
					class="flex items-center justify-between gap-2 rounded-xl border border-border-subtle bg-surface p-3.5 text-xs transition-colors hover:border-brand"
				>
					<span class="flex items-center gap-2 text-ink-muted">
						<ShieldAlert
							size={14}
							strokeWidth={1.75}
							class={data.activePenaltyCount > 0 ? 'text-status-danger-text' : 'text-ink-muted'}
						/>
						<span class="font-medium text-ink">Penalti Peminjam Aktif (14 Hari Kerja)</span>
					</span>
					<span
						class={[
							'rounded-full px-2.5 py-0.5 text-[11px] font-bold tabular-nums',
							data.activePenaltyCount > 0
								? 'bg-status-danger-bg text-status-danger-text'
								: 'bg-surface-muted text-ink-muted'
						]}
					>
						{data.activePenaltyCount} Aktif
					</span>
				</a>
			</div>

			<!-- Dark Pill CTA to /pic/scan -->
			<a
				href={resolve('/pic/scan')}
				class="mt-5 inline-flex w-full items-center justify-center gap-2 rounded-full bg-slate-dark px-5 py-3 text-xs font-semibold text-white transition-colors hover:bg-slate-elevated"
			>
				<QrCode size={15} strokeWidth={1.75} />
				<span>Konfirmasi Serah-Terima & Catat Kondisi Fisik</span>
			</a>
		</section>
	</div>
</div>
