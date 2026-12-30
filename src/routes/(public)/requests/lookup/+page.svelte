<script lang="ts">
	import { enhance } from '$app/forms';
	import { resolve } from '$app/paths';
	import {
		TriangleAlert,
		ArrowRight,
		CircleCheck,
		Link2,
		LoaderCircle,
		Mail,
		ShieldCheck
	} from 'lucide-svelte';
	import type { PageProps } from './$types';

	let { form }: PageProps = $props();

	let identifier = $state('');
	let submitting = $state(false);

	$effect(() => {
		if (form && 'identifier' in form && typeof form.identifier === 'string') {
			identifier = form.identifier;
		}
	});
</script>

<svelte:head>
	<title>Cek Status Peminjaman — SiPeraLab</title>
	<meta
		name="description"
		content="Lacak status pengajuan peminjaman peralatan dan akses Tiket QR melalui tautan Magic Link ke email kampus Anda."
	/>
</svelte:head>

<div class="mx-auto max-w-7xl px-4 pt-10 sm:px-6">
	<div class="mx-auto max-w-xl">
		<div class="rounded-3xl bg-slate-dark px-6 py-8 text-white sm:px-8">
			<div
				class="inline-flex items-center gap-2 rounded-full bg-slate-elevated px-3.5 py-1 text-xs font-semibold text-white/90"
			>
				<Link2 size={14} strokeWidth={1.75} class="text-brand" />
				<span>Akses Tanpa Kata Sandi</span>
			</div>
			<h1 class="mt-4 text-2xl font-bold text-white sm:text-3xl">
				Lacak Status & Tiket QR Peminjaman
			</h1>
			<p class="mt-2 text-sm leading-relaxed text-white/75">
				Masukkan email institusi atau kode transaksi <span class="font-semibold text-white">
					#REQ-YYYY-NNNN
				</span>
				untuk menerima tautan Magic Link akses langsung ke status peminjaman Anda.
			</p>
		</div>

		<div class="mt-6 rounded-2xl border border-border-subtle bg-surface p-6 sm:p-8">
			<form
				method="POST"
				action="?/lookup"
				{@attach enhance(() => {
					submitting = true;
					return async ({ update }) => {
						submitting = false;
						await update();
					};
				})}
				class="space-y-4"
			>
				<div>
					<label for="lookup-identifier" class="block text-xs font-semibold text-ink">
						Email Institusi atau Kode Transaksi
					</label>
					<div class="relative mt-1.5">
						<Mail
							size={18}
							strokeWidth={1.75}
							class="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-ink-muted"
						/>
						<input
							id="lookup-identifier"
							name="identifier"
							type="text"
							required
							bind:value={identifier}
							placeholder="nama@student.kampus.ac.id atau REQ-2026-0412"
							class="w-full rounded-xl border border-border-subtle bg-surface py-3 pr-4 pl-11 text-sm text-ink placeholder:text-ink-muted focus:border-brand focus:outline-none"
						/>
					</div>
				</div>

				{#if form && 'errorMessage' in form && form.errorMessage}
					<div
						class="flex items-start gap-2.5 rounded-xl bg-status-danger-bg px-4 py-3 text-xs font-medium text-status-danger-text"
						role="alert"
					>
						<TriangleAlert size={16} strokeWidth={1.75} class="mt-0.5 shrink-0" />
						<span>{form.errorMessage}</span>
					</div>
				{/if}

				{#if form && 'success' in form && form.success}
					<div
						class="rounded-xl border border-status-success-text/20 bg-status-success-bg p-4 text-xs leading-relaxed text-status-success-text"
						role="status"
					>
						<div class="flex items-center gap-2 font-bold">
							<CircleCheck size={16} strokeWidth={1.75} />
							<span>Permintaan Magic Link Diproses</span>
						</div>
						<p class="mt-1">
							{#if form.maskedEmail}
								Jika data cocok, tautan akses status (berlaku 24 jam) telah dikirim ke
								<strong>{form.maskedEmail}</strong>.
							{:else}
								Jika terdapat pengajuan yang cocok dengan data tersebut, tautan Magic Link akan
								dikirimkan ke email institusi terdaftar.
							{/if}
						</p>
						<p class="mt-1.5 text-status-success-text/90">
							Mode dev lokal: periksa kotak masuk di
							<a
								href="http://localhost:8025"
								target="_blank"
								rel="noopener noreferrer"
								class="font-bold underline"
							>
								Mailpit (localhost:8025)
							</a>.
						</p>
					</div>
				{/if}

				<button
					type="submit"
					disabled={submitting}
					class="inline-flex w-full items-center justify-center gap-2 rounded-full bg-brand px-6 py-3 text-sm font-semibold text-white transition-colors hover:bg-brand-hover disabled:opacity-60"
				>
					{#if submitting}
						<LoaderCircle size={16} strokeWidth={1.75} class="animate-spin" />
						<span>Mengirim Magic Link...</span>
					{:else}
						<span>Kirim Tautan Magic Link</span>
						<ArrowRight size={16} strokeWidth={1.75} />
					{/if}
				</button>
			</form>

			<div
				class="mt-6 flex items-start gap-2.5 border-t border-border-subtle pt-5 text-xs text-ink-muted"
			>
				<ShieldCheck size={16} strokeWidth={1.75} class="mt-0.5 shrink-0 text-ink-muted" />
				<p class="leading-relaxed">
					Demi privasi data peminjam (NIM/NIP & WhatsApp), detail transaksi dan Tiket QR hanya dapat
					dibuka melalui tautan Magic Link bertanda tangan yang dikirim ke email kampus pemilik
					transaksi.
				</p>
			</div>

			<div class="mt-5 text-center">
				<a
					href={resolve('/(public)/equipment')}
					class="text-xs font-semibold text-ink-muted transition-colors hover:text-brand"
				>
					Belum mengajukan peminjaman? Jelajahi Katalog Peralatan &rarr;
				</a>
			</div>
		</div>
	</div>
</div>
