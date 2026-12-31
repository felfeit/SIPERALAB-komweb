<script lang="ts">
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import {
		Bell,
		Box,
		History,
		Inbox,
		LayoutGrid,
		LogOut,
		Menu,
		QrCode,
		Repeat,
		Search,
		ShieldAlert,
		X
	} from 'lucide-svelte';
	import BrandLogo from '#lib/components/BrandLogo.svelte';
	import type { LayoutProps } from './$types';

	let { data, children }: LayoutProps = $props();

	let mobileSidebarOpen = $state(false);
	let globalSearch = $state('');

	const pathname = $derived(page.url.pathname);
	const currentTab = $derived(page.url.searchParams.get('tab') ?? '');

	const picBase = resolve('/pic/dashboard').replace(/\/dashboard$/, '');
	const logoutAction = `${picBase}/logout`;

	function handleGlobalSearch(event: SubmitEvent) {
		event.preventDefault();
		const q = globalSearch.trim();
		const base = resolve('/pic/requests');
		const target = q ? `${base}?q=${encodeURIComponent(q)}` : base;
		// eslint-disable-next-line svelte/no-navigation-without-resolve -- built from resolve('/pic/requests')
		void goto(target);
	}

	function initialsFromName(name: string): string {
		const parts = name.replace(/,.*$/, '').trim().split(/\s+/).filter(Boolean);
		if (parts.length === 0) return 'PC';
		if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
		return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
	}

	const isDashboardActive = $derived(pathname === '/pic/dashboard');
	const isPendingNavActive = $derived(
		pathname === '/pic/requests' && currentTab !== 'borrowed' && currentTab !== 'overdue'
	);
	const isActiveLoansNavActive = $derived(
		pathname === '/pic/requests' && (currentTab === 'borrowed' || currentTab === 'overdue')
	);
	const isInventoryActive = $derived(pathname === '/pic/inventory');
	const isPenaltiesActive = $derived(pathname.startsWith('/pic/penalties'));
	const isAuditActive = $derived(pathname.startsWith('/pic/audit'));
</script>

{#if !data.picUser}
	<!-- Unauthenticated route (/pic/login) renders standalone full-screen -->
	{@render children()}
{:else}
	<div class="flex min-h-screen bg-surface-muted text-ink">
		<!-- Fixed Desktop Left Sidebar (260px) -->
		<aside
			class="fixed inset-y-0 left-0 z-40 hidden w-65 flex-col justify-between border-r border-border-subtle bg-surface lg:flex"
			aria-label="Navigasi Operasional PIC"
		>
			<div class="p-5">
				<a href={resolve('/pic/dashboard')} class="inline-block px-1" aria-label="SiPeraLab PIC">
					<BrandLogo size="sm" />
				</a>

				<nav class="mt-7 space-y-1.5">
					<a
						href={resolve('/pic/dashboard')}
						class={[
							'flex items-center justify-between rounded-xl px-3.5 py-2.5 text-sm font-medium transition-colors',
							isDashboardActive
								? 'border border-brand/25 bg-brand-soft font-semibold text-ink'
								: 'text-ink-muted hover:bg-surface-muted hover:text-ink'
						]}
					>
						<span class="flex items-center gap-3">
							<LayoutGrid
								size={18}
								strokeWidth={1.75}
								class={isDashboardActive ? 'text-brand' : 'text-ink-muted'}
							/>
							<span>Dashboard PIC</span>
						</span>
					</a>

					<!-- eslint-disable svelte/no-navigation-without-resolve -- uses resolve('/pic/requests') with tab param -->
					<a
						href={`${resolve('/pic/requests')}?tab=pending`}
						class={[
							'flex items-center justify-between rounded-xl px-3.5 py-2.5 text-sm font-medium transition-colors',
							isPendingNavActive
								? 'border border-brand/25 bg-brand-soft font-semibold text-ink'
								: 'text-ink-muted hover:bg-surface-muted hover:text-ink'
						]}
					>
						<span class="flex items-center gap-3">
							<Inbox
								size={18}
								strokeWidth={1.75}
								class={isPendingNavActive ? 'text-brand' : 'text-ink-muted'}
							/>
							<span>Permohonan Masuk</span>
						</span>
						{#if data.sidebarCounts.pendingCount > 0}
							<span
								class="rounded-full bg-brand-soft px-2 py-0.5 text-xs font-bold text-brand tabular-nums"
							>
								{data.sidebarCounts.pendingCount}
							</span>
						{/if}
					</a>

					<a
						href={`${resolve('/pic/requests')}?tab=borrowed`}
						class={[
							'flex items-center justify-between rounded-xl px-3.5 py-2.5 text-sm font-medium transition-colors',
							isActiveLoansNavActive
								? 'border border-brand/25 bg-brand-soft font-semibold text-ink'
								: 'text-ink-muted hover:bg-surface-muted hover:text-ink'
						]}
					>
						<span class="flex items-center gap-3">
							<Repeat
								size={18}
								strokeWidth={1.75}
								class={isActiveLoansNavActive ? 'text-brand' : 'text-ink-muted'}
							/>
							<span>Peminjaman Aktif</span>
						</span>
						{#if data.sidebarCounts.activeCount > 0}
							<span
								class="rounded-full bg-status-info-bg px-2 py-0.5 text-xs font-bold text-status-info-text tabular-nums"
							>
								{data.sidebarCounts.activeCount}
							</span>
						{/if}
					</a>
					<!-- eslint-enable svelte/no-navigation-without-resolve -->

					<a
						href={resolve('/pic/inventory')}
						class={[
							'flex items-center justify-between rounded-xl px-3.5 py-2.5 text-sm font-medium transition-colors',
							isInventoryActive
								? 'border border-brand/25 bg-brand-soft font-semibold text-ink'
								: 'text-ink-muted hover:bg-surface-muted hover:text-ink'
						]}
					>
						<span class="flex items-center gap-3">
							<Box
								size={18}
								strokeWidth={1.75}
								class={isInventoryActive ? 'text-brand' : 'text-ink-muted'}
							/>
							<span>Inventaris Lab</span>
						</span>
					</a>

					<a
						href={resolve('/pic/penalties')}
						class={[
							'flex items-center justify-between rounded-xl px-3.5 py-2.5 text-sm font-medium transition-colors',
							isPenaltiesActive
								? 'border border-brand/25 bg-brand-soft font-semibold text-ink'
								: 'text-ink-muted hover:bg-surface-muted hover:text-ink'
						]}
					>
						<span class="flex items-center gap-3">
							<ShieldAlert
								size={18}
								strokeWidth={1.75}
								class={isPenaltiesActive ? 'text-brand' : 'text-ink-muted'}
							/>
							<span>Penalti Aktif</span>
						</span>
						{#if data.sidebarCounts.activePenaltyCount > 0}
							<span
								class="rounded-full bg-status-danger-bg px-2 py-0.5 text-xs font-bold text-status-danger-text tabular-nums"
							>
								{data.sidebarCounts.activePenaltyCount}
							</span>
						{/if}
					</a>

					<a
						href={resolve('/pic/audit')}
						class={[
							'flex items-center justify-between rounded-xl px-3.5 py-2.5 text-sm font-medium transition-colors',
							isAuditActive
								? 'border border-brand/25 bg-brand-soft font-semibold text-ink'
								: 'text-ink-muted hover:bg-surface-muted hover:text-ink'
						]}
					>
						<span class="flex items-center gap-3">
							<History
								size={18}
								strokeWidth={1.75}
								class={isAuditActive ? 'text-brand' : 'text-ink-muted'}
							/>
							<span>Riwayat & Audit</span>
						</span>
					</a>
				</nav>
			</div>

			<!-- Bottom PIC Profile Card & Logout -->
			<div class="border-t border-border-subtle p-4">
				<div
					class="flex items-center gap-3 rounded-xl border border-border-subtle bg-surface-muted p-3"
				>
					<div
						class="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-slate-dark text-xs font-bold text-white"
					>
						{initialsFromName(data.picUser.name)}
					</div>
					<div class="min-w-0">
						<p class="truncate text-xs font-bold text-ink">{data.picUser.name}</p>
						<p class="truncate text-[11px] text-ink-muted">PIC {data.picUser.labName}</p>
					</div>
				</div>

				<div class="mt-3 flex items-center justify-between gap-2 px-1">
					<form method="POST" action={logoutAction}>
						<button
							type="submit"
							class="inline-flex items-center gap-1.5 text-xs font-semibold text-status-danger-text transition-opacity hover:opacity-80"
						>
							<LogOut size={14} strokeWidth={1.75} />
							<span>Keluar Sesi</span>
						</button>
					</form>

					<a
						href={resolve('/(public)')}
						class="text-xs font-medium text-ink-muted transition-colors hover:text-ink"
					>
						Portal Publik
					</a>
				</div>
			</div>
		</aside>

		<!-- Mobile Slide-Over Sidebar -->
		{#if mobileSidebarOpen}
			<div class="fixed inset-0 z-50 flex lg:hidden" role="dialog" aria-modal="true">
				<button
					type="button"
					class="fixed inset-0 bg-slate-dark/50"
					aria-label="Tutup menu sidebar"
					onclick={() => (mobileSidebarOpen = false)}
				></button>
				<aside class="relative flex w-65 flex-col justify-between bg-surface p-5 shadow-xl">
					<div>
						<div class="flex items-center justify-between">
							<BrandLogo size="sm" />
							<button
								type="button"
								onclick={() => (mobileSidebarOpen = false)}
								aria-label="Tutup navigasi"
								class="rounded-lg p-1.5 text-ink-muted hover:bg-surface-muted"
							>
								<X size={18} strokeWidth={1.75} />
							</button>
						</div>

						<nav class="mt-6 space-y-1.5">
							<a
								href={resolve('/pic/dashboard')}
								onclick={() => (mobileSidebarOpen = false)}
								class="flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium text-ink hover:bg-surface-muted"
							>
								<LayoutGrid size={18} strokeWidth={1.75} />
								<span>Dashboard PIC</span>
							</a>
							<!-- eslint-disable svelte/no-navigation-without-resolve -- uses resolve('/pic/requests') -->
							<a
								href={`${resolve('/pic/requests')}?tab=pending`}
								onclick={() => (mobileSidebarOpen = false)}
								class="flex items-center justify-between rounded-xl px-3.5 py-2.5 text-sm font-medium text-ink hover:bg-surface-muted"
							>
								<span class="flex items-center gap-3">
									<Inbox size={18} strokeWidth={1.75} />
									<span>Permohonan Masuk</span>
								</span>
								<span class="text-xs font-bold text-brand tabular-nums">
									{data.sidebarCounts.pendingCount}
								</span>
							</a>
							<a
								href={`${resolve('/pic/requests')}?tab=borrowed`}
								onclick={() => (mobileSidebarOpen = false)}
								class="flex items-center justify-between rounded-xl px-3.5 py-2.5 text-sm font-medium text-ink hover:bg-surface-muted"
							>
								<span class="flex items-center gap-3">
									<Repeat size={18} strokeWidth={1.75} />
									<span>Peminjaman Aktif</span>
								</span>
								<span class="text-xs font-bold text-status-info-text tabular-nums">
									{data.sidebarCounts.activeCount}
								</span>
							</a>
							<!-- eslint-enable svelte/no-navigation-without-resolve -->
							<a
								href={resolve('/pic/inventory')}
								onclick={() => (mobileSidebarOpen = false)}
								class="flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium text-ink hover:bg-surface-muted"
							>
								<Box size={18} strokeWidth={1.75} />
								<span>Inventaris Lab</span>
							</a>
							<a
								href={resolve('/pic/penalties')}
								onclick={() => (mobileSidebarOpen = false)}
								class="flex items-center justify-between rounded-xl px-3.5 py-2.5 text-sm font-medium text-ink hover:bg-surface-muted"
							>
								<span class="flex items-center gap-3">
									<ShieldAlert size={18} strokeWidth={1.75} />
									<span>Penalti Aktif</span>
								</span>
								{#if data.sidebarCounts.activePenaltyCount > 0}
									<span
										class="rounded-full bg-status-danger-bg px-2 py-0.5 text-xs font-bold text-status-danger-text tabular-nums"
									>
										{data.sidebarCounts.activePenaltyCount}
									</span>
								{/if}
							</a>
							<a
								href={resolve('/pic/audit')}
								onclick={() => (mobileSidebarOpen = false)}
								class="flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium text-ink hover:bg-surface-muted"
							>
								<History size={18} strokeWidth={1.75} />
								<span>Riwayat & Audit</span>
							</a>
						</nav>
					</div>

					<form method="POST" action={logoutAction} class="border-t border-border-subtle pt-4">
						<button
							type="submit"
							class="inline-flex w-full items-center justify-center gap-2 rounded-full border border-status-danger-text/30 py-2 text-xs font-semibold text-status-danger-text"
						>
							<LogOut size={14} strokeWidth={1.75} />
							<span>Keluar Sesi PIC</span>
						</button>
					</form>
				</aside>
			</div>
		{/if}

		<!-- Main Content Column (shifted 260px on lg) -->
		<div class="flex min-w-0 flex-1 flex-col lg:pl-65">
			<!-- Sticky Top Operational Bar -->
			<header
				class="sticky top-0 z-30 flex h-18 items-center justify-between gap-4 border-b border-border-subtle bg-surface/95 px-4 backdrop-blur-sm sm:px-8"
			>
				<div class="flex flex-1 items-center gap-3">
					<button
						type="button"
						onclick={() => (mobileSidebarOpen = true)}
						aria-label="Buka menu sidebar"
						class="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-border-subtle text-ink lg:hidden"
					>
						<Menu size={18} strokeWidth={1.75} />
					</button>

					<form onsubmit={handleGlobalSearch} class="relative w-full max-w-md">
						<Search
							size={16}
							strokeWidth={1.75}
							class="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-ink-muted"
						/>
						<input
							type="search"
							bind:value={globalSearch}
							placeholder="Cari #REQ-2026-..., NIM/NIP, atau perangkat..."
							aria-label="Cari transaksi atau perangkat"
							class="w-full rounded-full border border-border-subtle bg-surface-muted py-2.5 pr-4 pl-10 text-sm text-ink placeholder:text-ink-muted focus:border-brand focus:bg-surface focus:outline-none"
						/>
					</form>
				</div>

				<div class="flex items-center gap-3">
					<!-- eslint-disable svelte/no-navigation-without-resolve -- uses resolve('/pic/requests') and picBase/scan -->
					<a
						href={`${resolve('/pic/requests')}?tab=overdue`}
						aria-label="Lihat peringatan keterlambatan"
						class="relative inline-flex h-10 w-10 items-center justify-center rounded-full border border-border-subtle bg-surface text-ink-muted transition-colors hover:bg-surface-muted hover:text-ink"
					>
						<Bell size={18} strokeWidth={1.75} />
						{#if data.sidebarCounts.pendingCount > 0}
							<span class="absolute top-2 right-2 h-2 w-2 rounded-full bg-brand"></span>
						{/if}
					</a>

					<a
						href={resolve('/pic/scan')}
						class="inline-flex items-center gap-2 rounded-full bg-brand px-4 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-brand-hover sm:px-5 sm:text-sm"
					>
						<QrCode size={16} strokeWidth={1.75} />
						<span class="hidden sm:inline">Scan QR Pengambilan / Pengembalian</span>
						<span class="sm:hidden">Scan QR</span>
					</a>
					<!-- eslint-enable svelte/no-navigation-without-resolve -->
				</div>
			</header>

			<!-- Page Canvas (#F4F5F7) -->
			<main class="flex-1 p-4 sm:p-8">
				{@render children()}
			</main>
		</div>
	</div>
{/if}
