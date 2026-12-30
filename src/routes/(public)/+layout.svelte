<script lang="ts">
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { Mail, MapPin, Menu, Phone, ShieldCheck, X } from 'lucide-svelte';
	import type { Snippet } from 'svelte';

	interface Props {
		children: Snippet;
	}

	let { children }: Props = $props();
	let mobileMenuOpen = $state(false);

	const pathname = $derived(page.url.pathname);

	const navLinks = [
		{ href: resolve('/(public)'), label: 'Beranda', match: (path: string) => path === '/' },
		{
			href: resolve('/(public)/equipment'),
			label: 'Katalog Peralatan',
			match: (path: string) => path === '/equipment' || path.startsWith('/equipment/')
		},
		{
			href: resolve('/(public)/guide'),
			label: 'Tata Cara',
			match: (path: string) => path === '/guide'
		},
		{
			href: resolve('/(public)/requests/lookup'),
			label: 'Cek Status',
			match: (path: string) => path.startsWith('/requests')
		}
	] as const;

	const picLoginHref = `${resolve('/(public)')}pic/login`;

	function closeMobileMenu() {
		mobileMenuOpen = false;
	}
</script>

<div class="flex min-h-screen flex-col bg-surface text-ink">
	<!-- Top Navigation Bar -->
	<header class="sticky top-0 z-40 border-b border-border-subtle bg-surface/95 backdrop-blur-sm">
		<div class="mx-auto flex h-18 max-w-7xl items-center justify-between px-4 sm:px-6">
			<!-- Brand Logo -->
			<a
				href={resolve('/(public)')}
				class="flex items-center gap-2.5 focus:outline-none"
				aria-label="SiPeraLab Beranda"
			>
				<img
					src="/images/siperalab-logo.png"
					alt="SiPeraLab"
					class="h-8 w-auto object-contain sm:h-9"
				/>
			</a>

			<!-- Desktop Center Links -->
			<nav class="hidden items-center gap-8 md:flex" aria-label="Navigasi Utama">
				<!-- eslint-disable svelte/no-navigation-without-resolve -- navLinks entries are pre-resolved via resolve() -->
				{#each navLinks as link (link.href)}
					<a
						href={link.href}
						class={[
							'relative py-1 text-sm font-medium transition-colors',
							link.match(pathname) ? 'font-semibold text-ink' : 'text-ink-muted hover:text-ink'
						]}
					>
						{link.label}
						{#if link.match(pathname)}
							<span
								class="absolute right-0 -bottom-0.5 left-0 h-0.5 rounded-full bg-brand"
								aria-hidden="true"
							></span>
						{/if}
					</a>
				{/each}
				<!-- eslint-enable svelte/no-navigation-without-resolve -->
			</nav>

			<!-- Right CTA & Mobile Menu Button -->
			<div class="flex items-center gap-3">
				<!-- eslint-disable svelte/no-navigation-without-resolve -- picLoginHref uses resolve('/') -->
				<a
					href={picLoginHref}
					class="hidden items-center gap-2 rounded-full bg-slate-dark px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-slate-elevated md:inline-flex"
				>
					<ShieldCheck size={16} strokeWidth={1.75} />
					<span>Login PIC</span>
				</a>
				<!-- eslint-enable svelte/no-navigation-without-resolve -->

				<button
					type="button"
					onclick={() => (mobileMenuOpen = !mobileMenuOpen)}
					class="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-border-subtle text-ink transition-colors hover:bg-surface-muted md:hidden"
					aria-label={mobileMenuOpen ? 'Tutup menu navigasi' : 'Buka menu navigasi'}
					aria-expanded={mobileMenuOpen}
				>
					{#if mobileMenuOpen}
						<X size={20} strokeWidth={1.75} />
					{:else}
						<Menu size={20} strokeWidth={1.75} />
					{/if}
				</button>
			</div>
		</div>

		<!-- Mobile Navigation Drawer -->
		{#if mobileMenuOpen}
			<div class="border-t border-border-subtle bg-surface px-4 py-4 md:hidden">
				<nav class="flex flex-col gap-1" aria-label="Navigasi Mobile">
					<!-- eslint-disable svelte/no-navigation-without-resolve -- links are pre-resolved via resolve() -->
					{#each navLinks as link (link.href)}
						<a
							href={link.href}
							onclick={closeMobileMenu}
							class={[
								'rounded-xl px-3.5 py-2.5 text-sm font-medium transition-colors',
								link.match(pathname)
									? 'bg-brand-soft font-semibold text-brand'
									: 'text-ink-muted hover:bg-surface-muted hover:text-ink'
							]}
						>
							{link.label}
						</a>
					{/each}
					<a
						href={picLoginHref}
						onclick={closeMobileMenu}
						class="mt-2 inline-flex items-center justify-center gap-2 rounded-full bg-slate-dark px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-slate-elevated"
					>
						<ShieldCheck size={16} strokeWidth={1.75} />
						<span>Login PIC</span>
					</a>
					<!-- eslint-enable svelte/no-navigation-without-resolve -->
				</nav>
			</div>
		{/if}
	</header>

	<!-- Main Content -->
	<main class="flex-1">
		{@render children()}
	</main>

	<!-- 3-Column Footer -->
	<footer class="mt-20 border-t border-border-subtle bg-surface">
		<div class="mx-auto max-w-7xl px-4 py-12 sm:px-6">
			<div class="grid grid-cols-1 gap-10 md:grid-cols-3">
				<!-- Column 1: Brand & Description -->
				<div class="space-y-3">
					<a href={resolve('/(public)')} class="inline-block" aria-label="SiPeraLab">
						<img
							src="/images/siperalab-logo.png"
							alt="SiPeraLab"
							class="h-8 w-auto object-contain"
						/>
					</a>
					<p class="max-w-sm text-sm leading-relaxed text-ink-muted">
						Sistem Informasi Peminjaman Peralatan Laboratorium Departemen Teknik Informatika untuk
						mendukung kegiatan praktikum dan riset kampus.
					</p>
				</div>

				<!-- Column 2: Jam Operasional Loket -->
				<div class="space-y-3">
					<h3 class="text-sm font-bold text-ink">Jam Operasional Loket</h3>
					<dl class="space-y-2 text-sm">
						<div class="flex items-center justify-between gap-4">
							<dt class="text-ink-muted">Senin – Kamis</dt>
							<dd class="font-semibold text-ink tabular-nums">07:30 – 21:00 WIB</dd>
						</div>
						<div class="flex items-center justify-between gap-4">
							<dt class="text-ink-muted">Jumat</dt>
							<dd class="font-semibold text-ink tabular-nums">07:30 – 16:30 WIB</dd>
						</div>
						<div class="flex items-center justify-between gap-4">
							<dt class="text-ink-muted">Sabtu – Minggu</dt>
							<dd class="font-semibold text-status-danger-text">Tutup</dd>
						</div>
					</dl>
				</div>

				<!-- Column 3: Kontak Laboratorium -->
				<div class="space-y-3">
					<h3 class="text-sm font-bold text-ink">Kontak Laboratorium</h3>
					<ul class="space-y-2.5 text-sm text-ink-muted">
						<li class="flex items-start gap-2.5">
							<MapPin size={16} strokeWidth={1.75} class="mt-0.5 shrink-0 text-ink-muted" />
							<span>Gedung Informatika Lt. 2, Ruang Lab Terpadu</span>
						</li>
						<li class="flex items-center gap-2.5">
							<Mail size={16} strokeWidth={1.75} class="shrink-0 text-ink-muted" />
							<a
								href="mailto:lab.informatika@kampus.ac.id"
								class="transition-colors hover:text-ink"
							>
								lab.informatika@kampus.ac.id
							</a>
						</li>
						<li class="flex items-center gap-2.5">
							<Phone size={16} strokeWidth={1.75} class="shrink-0 text-ink-muted" />
							<span class="tabular-nums">(021) 786-3420 ext. 214</span>
						</li>
					</ul>
				</div>
			</div>
		</div>
	</footer>
</div>
