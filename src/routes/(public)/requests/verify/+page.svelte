<script lang="ts">
	import { enhance } from '$app/forms';
	import { resolve } from '$app/paths';
	import { ArrowRight, CircleCheck, Clock, LoaderCircle, Mail, TriangleAlert } from 'lucide-svelte';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	let identifier = $state('');
	let submitting = $state(false);

	$effect(() => {
		if (data.requestCode && !identifier) {
			identifier = data.requestCode;
		}
	});
</script>

<svelte:head>
	<title>Verifikasi Magic Link — SiPeraLab</title>
</svelte:head>

<div class="mx-auto max-w-7xl px-4 pt-12 sm:px-6">
	<div
		class="mx-auto max-w-lg rounded-2xl border border-border-subtle bg-surface p-6 shadow-xs sm:p-8"
	>
		<div
			class="flex h-12 w-12 items-center justify-center rounded-2xl bg-status-warning-bg text-status-warning-text"
		>
			{#if data.code === 'TOKEN_EXPIRED'}
				<Clock size={24} strokeWidth={1.75} />
			{:else}
				<TriangleAlert size={24} strokeWidth={1.75} />
			{/if}
		</div>

		<h1 class="mt-4 text-2xl font-bold text-ink">
			{#if data.code === 'TOKEN_EXPIRED'}
				Tautan Magic Link Kedaluwarsa
			{:else if data.code === 'TOKEN_USED'}
				Tautan Sudah Pernah Digunakan
			{:else}
				Tautan Verifikasi Tidak Valid
			{/if}
		</h1>

		<p class="mt-2 text-sm leading-relaxed text-ink-muted">{data.message}</p>

		<form
			method="POST"
			action="?/resend"
			{@attach enhance(() => {
				submitting = true;
				return async ({ update }) => {
					submitting = false;
					await update();
				};
			})}
			class="mt-6 space-y-4 border-t border-border-subtle pt-5"
		>
			<div>
				<label for="verify-resend-id" class="block text-xs font-semibold text-ink">
					Minta Tautan Magic Link Baru
				</label>
				<div class="relative mt-1.5">
					<Mail
						size={16}
						strokeWidth={1.75}
						class="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-ink-muted"
					/>
					<input
						id="verify-resend-id"
						name="identifier"
						type="text"
						required
						bind:value={identifier}
						placeholder="Email institusi atau kode REQ-2026-..."
						class="w-full rounded-xl border border-border-subtle bg-surface py-2.5 pr-3.5 pl-10 text-sm text-ink placeholder:text-ink-muted focus:border-brand focus:outline-none"
					/>
				</div>
			</div>

			{#if form && 'errorMessage' in form && form.errorMessage}
				<p class="text-xs font-medium text-status-danger-text" role="alert">{form.errorMessage}</p>
			{/if}

			{#if form && 'success' in form && form.success}
				<div
					class="flex items-start gap-2 rounded-xl bg-status-success-bg px-3.5 py-3 text-xs text-status-success-text"
					role="status"
				>
					<CircleCheck size={16} strokeWidth={1.75} class="mt-0.5 shrink-0" />
					<span>
						Tautan Magic Link baru telah diproses
						{#if form.maskedEmail}
							dan dikirim ke <strong>{form.maskedEmail}</strong>
						{/if}. Periksa email kampus Anda (atau Mailpit di mode dev).
					</span>
				</div>
			{/if}

			<button
				type="submit"
				disabled={submitting}
				class="inline-flex w-full items-center justify-center gap-2 rounded-full bg-brand px-5 py-3 text-sm font-semibold text-white transition-colors hover:bg-brand-hover disabled:opacity-60"
			>
				{#if submitting}
					<LoaderCircle size={16} strokeWidth={1.75} class="animate-spin" />
					<span>Mengirim Tautan Baru...</span>
				{:else}
					<span>Kirim Ulang Magic Link</span>
					<ArrowRight size={16} strokeWidth={1.75} />
				{/if}
			</button>
		</form>

		<div class="mt-5 text-center">
			<a
				href={resolve('/(public)/equipment')}
				class="text-xs font-semibold text-ink-muted hover:text-ink"
			>
				Kembali ke Katalog Peralatan
			</a>
		</div>
	</div>
</div>
