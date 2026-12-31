<script lang="ts">
	import { enhance } from '$app/forms';
	import { resolve } from '$app/paths';
	import {
		TriangleAlert,
		ArrowLeft,
		ArrowRight,
		ClipboardCheck,
		Eye,
		EyeOff,
		History,
		LoaderCircle,
		Lock,
		Mail,
		QrCode,
		Sparkles
	} from 'lucide-svelte';
	import BrandLogo from '#lib/components/BrandLogo.svelte';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	let email = $state('');
	let password = $state('');
	let showPassword = $state(false);
	let loggingIn = $state(false);
	let demoLoggingIn = $state(false);

	$effect(() => {
		if (form && 'email' in form && typeof form.email === 'string' && form.email) {
			email = form.email;
		}
	});

	const highlights = [
		{
			icon: 'review',
			text: 'Review & persetujuan antrean peminjaman'
		},
		{
			icon: 'qr',
			text: 'Verifikasi serah-terima via QR & BAST digital'
		},
		{
			icon: 'audit',
			text: 'Pantau jatuh tempo serta audit inventaris'
		}
	] as const;
</script>

<svelte:head>
	<title>Login PIC Laboratorium — SiPeraLab</title>
	<meta
		name="description"
		content="Masuk ke Portal Operasional PIC Laboratorium Informatika SiPeraLab."
	/>
</svelte:head>

<div class="grid min-h-screen grid-cols-1 lg:grid-cols-2">
	<!-- LEFT 50%: Charcoal Slate Branding Panel (#1E222B) -->
	<section
		class="relative flex flex-col justify-between overflow-hidden bg-slate-dark px-8 py-10 text-white sm:px-14 sm:py-12"
		aria-label="Informasi Portal PIC"
	>
		<!-- Subtle warm radial glow -->
		<div
			class="pointer-events-none absolute -right-24 -bottom-24 h-80 w-80 rounded-full bg-brand/15 blur-3xl"
			aria-hidden="true"
		></div>

		<!-- White Logo -->
		<div class="relative">
			<a href={resolve('/(public)')} class="inline-block" aria-label="SiPeraLab Portal Publik">
				<BrandLogo variant="white" size="md" />
			</a>
		</div>

		<!-- Center Copy & 3 Highlights -->
		<div class="relative my-12 max-w-md">
			<h1 class="text-3xl leading-[1.15] font-bold tracking-tight text-white sm:text-4xl">
				Portal Operasional PIC Laboratorium
			</h1>
			<p class="mt-4 text-sm leading-relaxed text-white/75 sm:text-base">
				Kelola sirkulasi peralatan praktikum, verifikasi QR serah-terima, dan kendali stok unit
				dalam satu ruang kerja terpusat.
			</p>

			<ul class="mt-8 space-y-4">
				{#each highlights as item (item.text)}
					<li class="flex items-center gap-3.5 text-sm text-white/90">
						<span
							class="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-slate-elevated text-brand"
						>
							{#if item.icon === 'review'}
								<ClipboardCheck size={18} strokeWidth={1.75} />
							{:else if item.icon === 'qr'}
								<QrCode size={18} strokeWidth={1.75} />
							{:else}
								<History size={18} strokeWidth={1.75} />
							{/if}
						</span>
						<span>{item.text}</span>
					</li>
				{/each}
			</ul>
		</div>

		<!-- Back to Public Portal -->
		<div class="relative">
			<a
				href={resolve('/(public)')}
				class="inline-flex items-center gap-2 text-xs font-semibold text-white/70 transition-colors hover:text-white"
			>
				<ArrowLeft size={15} strokeWidth={1.75} />
				<span>Kembali ke Portal Publik</span>
			</a>
		</div>
	</section>

	<!-- RIGHT 50%: White Login Form -->
	<section class="flex items-center justify-center bg-surface px-6 py-12 sm:px-12">
		<div class="w-full max-w-md">
			<h2 class="text-3xl font-bold text-ink">Masuk sebagai PIC Lab</h2>
			<p class="mt-1.5 text-sm text-ink-muted">Gunakan akun staf laboratorium terverifikasi</p>

			{#if form && 'errorMessage' in form && form.errorMessage}
				<div
					class="mt-6 flex items-start gap-2.5 rounded-xl border border-status-danger-text/20 bg-status-danger-bg px-4 py-3 text-xs font-medium text-status-danger-text"
					role="alert"
				>
					<TriangleAlert size={16} strokeWidth={1.75} class="mt-0.5 shrink-0" />
					<span>{form.errorMessage}</span>
				</div>
			{/if}

			<form
				method="POST"
				action="?/login"
				{@attach enhance(() => {
					loggingIn = true;
					return async ({ update }) => {
						loggingIn = false;
						await update();
					};
				})}
				class="mt-7 space-y-5"
			>
				<input type="hidden" name="next" value={data.nextPath} />

				<div>
					<label for="pic-email" class="block text-xs font-semibold text-ink">
						Email Institusi PIC
					</label>
					<div class="relative mt-1.5">
						<Mail
							size={18}
							strokeWidth={1.75}
							class="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-ink-muted"
						/>
						<input
							id="pic-email"
							name="email"
							type="email"
							required
							autocomplete="username"
							bind:value={email}
							placeholder="pic.lab@informatika.kampus.ac.id"
							class="w-full rounded-xl border border-border-subtle bg-surface py-3 pr-4 pl-11 text-sm text-ink placeholder:text-ink-muted focus:border-brand focus:outline-none"
						/>
					</div>
				</div>

				<div>
					<label for="pic-password" class="block text-xs font-semibold text-ink">Kata Sandi</label>
					<div class="relative mt-1.5">
						<Lock
							size={18}
							strokeWidth={1.75}
							class="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-ink-muted"
						/>
						<input
							id="pic-password"
							name="password"
							type={showPassword ? 'text' : 'password'}
							required
							autocomplete="current-password"
							bind:value={password}
							placeholder="Masukkan kata sandi staf"
							class="w-full rounded-xl border border-border-subtle bg-surface py-3 pr-11 pl-11 text-sm text-ink placeholder:text-ink-muted focus:border-brand focus:outline-none"
						/>
						<button
							type="button"
							onclick={() => (showPassword = !showPassword)}
							aria-label={showPassword ? 'Sembunyikan kata sandi' : 'Tampilkan kata sandi'}
							class="absolute top-1/2 right-3 -translate-y-1/2 rounded-lg p-1 text-ink-muted hover:text-ink"
						>
							{#if showPassword}
								<EyeOff size={18} strokeWidth={1.75} />
							{:else}
								<Eye size={18} strokeWidth={1.75} />
							{/if}
						</button>
					</div>
				</div>

				<button
					type="submit"
					disabled={loggingIn || demoLoggingIn}
					class="inline-flex w-full items-center justify-center gap-2 rounded-full bg-brand px-6 py-3.5 text-sm font-semibold text-white transition-colors hover:bg-brand-hover disabled:opacity-60"
				>
					{#if loggingIn}
						<LoaderCircle size={16} strokeWidth={1.75} class="animate-spin" />
						<span>Memverifikasi Akun...</span>
					{:else}
						<span>Masuk ke Dashboard</span>
						<ArrowRight size={16} strokeWidth={1.75} />
					{/if}
				</button>
			</form>

			{#if data.demoAvailable}
				<div class="my-7 flex items-center gap-3">
					<div class="h-px flex-1 bg-border-subtle"></div>
					<span class="text-xs font-medium text-ink-muted">Mode Demo Portfolio</span>
					<div class="h-px flex-1 bg-border-subtle"></div>
				</div>

				<form
					method="POST"
					action="?/demoLogin"
					{@attach enhance(() => {
						demoLoggingIn = true;
						return async ({ update }) => {
							demoLoggingIn = false;
							await update();
						};
					})}
				>
					<input type="hidden" name="next" value={data.nextPath} />
					<button
						type="submit"
						disabled={loggingIn || demoLoggingIn}
						class="inline-flex w-full items-center justify-center gap-2 rounded-full border border-slate-dark bg-surface px-6 py-3 text-sm font-semibold text-ink transition-colors hover:bg-surface-muted disabled:opacity-60"
					>
						{#if demoLoggingIn}
							<LoaderCircle size={16} strokeWidth={1.75} class="animate-spin" />
							<span>Masuk sebagai Demo PIC...</span>
						{:else}
							<Sparkles size={16} strokeWidth={1.75} />
							<span>Login Cepat sebagai Demo PIC (1-Klik)</span>
						{/if}
					</button>
					{#if data.demoEmail}
						<p class="mt-2.5 text-center text-[11px] text-ink-muted">
							Akun demo: <span class="font-semibold text-ink">{data.demoEmail}</span>
						</p>
					{/if}
				</form>
			{/if}
		</div>
	</section>
</div>
