<script lang="ts">
	import { enhance } from '$app/forms';
	import { refreshAll } from '$app/navigation';
	import { onDestroy } from 'svelte';
	import {
		TriangleAlert,
		Camera,
		CameraOff,
		Check,
		CircleCheck,
		Download,
		FileCheck,
		LoaderCircle,
		QrCode,
		RefreshCw
	} from 'lucide-svelte';
	import { BORROWER_ROLE_LABELS, formatWibDateTime } from '#lib/domain/loan.ts';
	import type {
		HandoverType,
		InspectionChecklistItem,
		InspectionCondition
	} from '#lib/server/db/schema.ts';
	import type { VerifiedHandoverLoan } from '#lib/server/services/handover.ts';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	let manualToken = $state('');
	let manualInputEl = $state<HTMLInputElement | null>(null);

	// Verified scan state
	let verifiedLoan = $state<VerifiedHandoverLoan | null>(null);
	let detectedAction = $state<HandoverType>('CHECKOUT');
	let checklist = $state<InspectionChecklistItem[]>([]);
	let conditionRating = $state<InspectionCondition>('EXCELLENT');
	let notes = $state('');
	let scanError = $state<string | null>(null);
	let readOnlyReturnedLoan = $state<VerifiedHandoverLoan | null>(null);
	let verifying = $state(false);
	let confirming = $state(false);

	// Camera scanner state (html5-qrcode loaded dynamically on browser)
	let cameraActive = $state(false);
	let cameraStarting = $state(false);
	let cameraError = $state<string | null>(null);
	let cameraDevices = $state<Array<{ id: string; label: string }>>([]);
	let selectedCameraId = $state('');

	interface Html5QrcodeLike {
		start: (
			cameraIdOrConfig: string | { facingMode: string },
			config: { fps: number; qrbox: { width: number; height: number } },
			onSuccess: (decodedText: string) => void,
			onError: () => void
		) => Promise<null>;
		stop: () => Promise<void>;
		clear: () => void;
	}

	let scannerInstance: Html5QrcodeLike | null = null;

	function applyVerifiedLoan(loan: VerifiedHandoverLoan, action: HandoverType) {
		verifiedLoan = loan;
		detectedAction = action;
		checklist = loan.defaultChecklist.map((item) => ({ ...item }));
		conditionRating = 'EXCELLENT';
		notes = '';
		scanError = null;
		readOnlyReturnedLoan = null;
	}

	$effect(() => {
		if (data.initialCode && !manualToken) {
			manualToken = data.initialCode;
		}
		if (data.initialScan) {
			if (data.initialScan.ok) {
				applyVerifiedLoan(data.initialScan.loan, data.initialScan.action);
			} else {
				scanError = data.initialScan.message;
				if (data.initialScan.code === 'ALREADY_RETURNED' && data.initialScan.loan) {
					readOnlyReturnedLoan = data.initialScan.loan;
				}
			}
		}
	});

	$effect(() => {
		if (!form) return;
		if ('action' in form && form.action === 'verify') {
			if ('verified' in form && form.verified && form.loan) {
				applyVerifiedLoan(form.loan, form.handoverAction);
			} else if ('errorMessage' in form && form.errorMessage) {
				verifiedLoan = null;
				scanError = form.errorMessage;
				readOnlyReturnedLoan =
					'code' in form && form.code === 'ALREADY_RETURNED' && 'loan' in form && form.loan
						? form.loan
						: null;
			}
		}
		if ('action' in form && form.action === 'confirm') {
			if ('confirmed' in form && form.confirmed) {
				verifiedLoan = null;
				scanError = null;
				readOnlyReturnedLoan = null;
				manualToken = '';
			} else if ('errorMessage' in form && form.errorMessage) {
				scanError = form.errorMessage;
			}
		}
	});

	async function verifyTokenViaApi(token: string) {
		const trimmed = token.trim();
		if (!trimmed) return;
		verifying = true;
		scanError = null;
		readOnlyReturnedLoan = null;
		manualToken = trimmed;

		try {
			const res = await fetch('/api/v1/pic/qr/verify', {
				method: 'POST',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify({ token: trimmed })
			});
			const payload = (await res.json()) as {
				action?: HandoverType;
				loan?: VerifiedHandoverLoan | null;
				error?: { code?: string; message?: string };
			};

			if (!res.ok || !payload.action || !payload.loan) {
				verifiedLoan = null;
				scanError = payload.error?.message ?? 'Gagal memverifikasi Tiket QR.';
				if (payload.error?.code === 'ALREADY_RETURNED' && payload.loan) {
					readOnlyReturnedLoan = payload.loan;
				}
				return;
			}

			applyVerifiedLoan(payload.loan, payload.action);
			if (cameraActive) {
				await stopCamera();
			}
		} catch {
			scanError = 'Terjadi kesalahan jaringan saat memverifikasi token QR.';
		} finally {
			verifying = false;
		}
	}

	async function startCamera() {
		cameraError = null;
		cameraStarting = true;
		try {
			const mod = await import('html5-qrcode');
			if (cameraDevices.length === 0) {
				try {
					const devices = await mod.Html5Qrcode.getCameras();
					cameraDevices = devices.map((d) => ({
						id: d.id,
						label: d.label || 'Kamera Loket Lab'
					}));
					if (!selectedCameraId && devices[0]) {
						selectedCameraId = devices[0].id;
					}
				} catch {
					// Fallback to facingMode environment if camera enumeration is restricted
				}
			}

			const instance = new mod.Html5Qrcode('siperalab-qr-reader');
			scannerInstance = instance;

			const cameraTarget = selectedCameraId || { facingMode: 'environment' };
			await instance.start(
				cameraTarget,
				{ fps: 10, qrbox: { width: 220, height: 220 } },
				(decodedText) => {
					void verifyTokenViaApi(decodedText);
				},
				() => {
					// Ignore per-frame decode misses
				}
			);
			cameraActive = true;
		} catch {
			cameraError =
				'Akses kamera tidak tersedia atau ditolak browser. Gunakan input token/kode manual di bawah.';
			cameraActive = false;
			manualInputEl?.focus();
		} finally {
			cameraStarting = false;
		}
	}

	async function stopCamera() {
		if (scannerInstance && cameraActive) {
			try {
				await scannerInstance.stop();
				scannerInstance.clear();
			} catch {
				// Ignore stop errors when already stopped
			}
		}
		scannerInstance = null;
		cameraActive = false;
	}

	onDestroy(() => {
		void stopCamera();
	});

	function toggleChecklistItem(index: number) {
		checklist = checklist.map((item, idx) =>
			idx === index ? { ...item, checked: !item.checked } : item
		);
	}

	const conditionOptions: readonly { value: InspectionCondition; label: string }[] = [
		{ value: 'EXCELLENT', label: 'Sangat Baik' },
		{ value: 'GOOD', label: 'Baik' },
		{ value: 'MINOR_DAMAGE', label: 'Perlu Catatan' },
		{ value: 'MAJOR_DAMAGE', label: 'Rusak Berat' }
	] as const;

	const serializedChecklist = $derived(JSON.stringify(checklist));
	const checkedCount = $derived(checklist.filter((c) => c.checked).length);
</script>

<svelte:head>
	<title>Scan QR & BAST — SiPeraLab PIC</title>
</svelte:head>

<div class="mx-auto max-w-300">
	<!-- Page Header + Auto-Detected Mode Pill -->
	<header>
		<h1 class="text-2xl font-bold text-ink sm:text-3xl">
			Scan QR & Berita Acara Serah-Terima (BAST)
		</h1>

		<div class="mt-4 inline-flex rounded-full border border-border-subtle bg-surface p-1">
			<span
				class={[
					'rounded-full px-4 py-1.5 text-xs font-semibold transition-colors',
					detectedAction === 'CHECKOUT' ? 'bg-brand text-white' : 'text-ink-muted'
				]}
			>
				Checkout Pengambilan
			</span>
			<span
				class={[
					'rounded-full px-4 py-1.5 text-xs font-semibold transition-colors',
					detectedAction === 'CHECKIN' ? 'bg-brand text-white' : 'text-ink-muted'
				]}
			>
				Check-in Pengembalian
			</span>
		</div>
	</header>

	<!-- 12-Col Workspace (5 cols scanner | 7 cols inspection & BAST) -->
	<div class="mt-6 grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
		<!-- LEFT 5 COLS: Camera QR Scanner + Manual Fallback + Quick Counter Queue -->
		<section
			class="rounded-2xl border border-border-subtle bg-surface p-5 lg:col-span-5"
			aria-labelledby="scanner-heading"
		>
			<h2 id="scanner-heading" class="text-lg font-bold text-ink">Pemindai Tiket QR</h2>

			<!-- Camera Viewport (#1E222B with orange corner viewfinder brackets) -->
			<div
				class="relative mt-4 flex min-h-62.5 flex-col items-center justify-center overflow-hidden rounded-2xl bg-slate-dark text-white"
			>
				<div id="siperalab-qr-reader" class="w-full"></div>

				{#if !cameraActive}
					<div
						class="pointer-events-none absolute inset-0 flex flex-col items-center justify-center p-6"
					>
						<!-- Orange Corner Brackets -->
						<div class="relative flex h-36 w-36 items-center justify-center">
							<span
								class="absolute top-0 left-0 h-6 w-6 rounded-tl-lg border-t-4 border-l-4 border-brand"
							></span>
							<span
								class="absolute top-0 right-0 h-6 w-6 rounded-tr-lg border-t-4 border-r-4 border-brand"
							></span>
							<span
								class="absolute bottom-0 left-0 h-6 w-6 rounded-bl-lg border-b-4 border-l-4 border-brand"
							></span>
							<span
								class="absolute right-0 bottom-0 h-6 w-6 rounded-br-lg border-r-4 border-b-4 border-brand"
							></span>
							<QrCode size={44} strokeWidth={1.5} class="text-white/40" />
						</div>
						<p class="mt-4 text-center text-xs font-medium text-white/80">
							Arahkan kamera ke Tiket QR Peminjam
						</p>
					</div>
				{/if}
			</div>

			<!-- Camera Controls -->
			<div class="mt-3.5 flex items-center gap-2">
				{#if cameraDevices.length > 0}
					<select
						aria-label="Pilih kamera loket"
						bind:value={selectedCameraId}
						class="min-w-0 flex-1 rounded-xl border border-border-subtle bg-surface px-3 py-2 text-xs font-medium text-ink focus:border-brand focus:outline-none"
					>
						{#each cameraDevices as cam (cam.id)}
							<option value={cam.id}>{cam.label}</option>
						{/each}
					</select>
				{:else}
					<span
						class="flex-1 truncate rounded-xl border border-border-subtle bg-surface-muted px-3 py-2 text-xs text-ink-muted"
					>
						Webcam Loket Lab (Browser Camera)
					</span>
				{/if}

				{#if cameraActive}
					<button
						type="button"
						onclick={() => void stopCamera()}
						class="inline-flex items-center gap-1.5 rounded-xl border border-status-danger-text/30 bg-status-danger-bg px-3.5 py-2 text-xs font-semibold text-status-danger-text"
					>
						<CameraOff size={15} strokeWidth={1.75} />
						<span>Stop</span>
					</button>
				{:else}
					<button
						type="button"
						disabled={cameraStarting}
						onclick={() => void startCamera()}
						class="inline-flex items-center gap-1.5 rounded-xl border border-border-subtle bg-surface px-3.5 py-2 text-xs font-semibold text-ink transition-colors hover:border-brand hover:text-brand disabled:opacity-60"
					>
						{#if cameraStarting}
							<LoaderCircle size={15} strokeWidth={1.75} class="animate-spin" />
							<span>Membuka...</span>
						{:else}
							<Camera size={15} strokeWidth={1.75} />
							<span>Aktifkan Kamera</span>
						{/if}
					</button>
				{/if}
			</div>

			{#if cameraError}
				<p
					class="mt-2.5 rounded-xl bg-status-warning-bg px-3 py-2 text-xs text-status-warning-text"
					role="status"
				>
					{cameraError}
				</p>
			{/if}

			<!-- Manual Token / Request Code Input Fallback -->
			<form
				method="POST"
				action="?/verify"
				{@attach enhance(() => {
					verifying = true;
					return async ({ update }) => {
						verifying = false;
						await update();
					};
				})}
				class="mt-5 border-t border-border-subtle pt-4"
			>
				<label for="manual-token-input" class="block text-xs font-semibold text-ink">
					Atau masukkan kode token / kode transaksi manual
				</label>
				<div class="mt-2 flex items-center gap-2">
					<input
						bind:this={manualInputEl}
						id="manual-token-input"
						name="token"
						type="text"
						required
						bind:value={manualToken}
						placeholder="REQ-2026-0413 atau v1:..."
						class="min-w-0 flex-1 rounded-xl border border-border-subtle bg-surface px-3.5 py-2.5 text-xs font-medium text-ink tabular-nums placeholder:text-ink-muted focus:border-brand focus:outline-none"
					/>
					<button
						type="submit"
						disabled={verifying}
						class="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-slate-dark px-4 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-slate-elevated disabled:opacity-60"
					>
						{#if verifying}
							<LoaderCircle size={14} strokeWidth={1.75} class="animate-spin" />
							<span>Cek...</span>
						{:else}
							<span>Verifikasi Token</span>
						{/if}
					</button>
				</div>
			</form>

			<!-- Quick Counter Queue (Active APPROVED / BORROWED / OVERDUE items) -->
			{#if data.readyQueue.length > 0}
				<div class="mt-5 border-t border-border-subtle pt-4">
					<p class="text-xs font-semibold text-ink-muted">Antrean Loket Siap Dipindai</p>
					<div class="mt-2.5 space-y-2">
						{#each data.readyQueue as item (item.requestCode)}
							<button
								type="button"
								onclick={() => void verifyTokenViaApi(item.requestCode)}
								class="flex w-full items-center justify-between gap-2 rounded-xl border border-border-subtle bg-surface-muted/60 px-3 py-2 text-left text-xs transition-colors hover:border-brand hover:bg-brand-soft/40"
							>
								<div class="min-w-0">
									<p class="font-bold text-ink tabular-nums">
										#{item.requestCode}
										<span class="font-normal text-ink-muted">• {item.borrowerName}</span>
									</p>
									<p class="truncate text-[11px] text-ink-muted">
										{item.equipmentName} ({item.quantity} unit)
									</p>
								</div>
								<span
									class={[
										'shrink-0 rounded-full px-2.5 py-0.5 text-[10px] font-bold',
										item.expectedAction === 'CHECKOUT'
											? 'bg-status-success-bg text-status-success-text'
											: item.status === 'OVERDUE'
												? 'bg-status-danger-bg text-status-danger-text'
												: 'bg-status-info-bg text-status-info-text'
									]}
								>
									{item.expectedAction === 'CHECKOUT' ? 'Ambil' : 'Kembali'}
								</span>
							</button>
						{/each}
					</div>
				</div>
			{/if}
		</section>

		<!-- RIGHT 7 COLS: Verified Loan Inspection Checklist & BAST Generation -->
		<section
			class="rounded-2xl border border-border-subtle bg-surface p-6 lg:col-span-7"
			aria-label="Inspeksi fisik dan konfirmasi BAST"
		>
			{#if form && 'action' in form && form.action === 'confirm' && 'confirmed' in form && form.confirmed}
				<!-- Post-Confirmation Success State with Immediate BAST PDF Download -->
				<div class="py-4 text-center sm:px-6">
					<div
						class="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-status-success-bg text-status-success-text"
					>
						<FileCheck size={28} strokeWidth={1.75} />
					</div>

					<h2 class="mt-4 text-2xl font-bold text-ink">
						{form.handoverAction === 'CHECKOUT'
							? 'Serah-Terima Pengambilan Berhasil!'
							: 'Pengembalian Unit Berhasil Dikonfirmasi!'}
					</h2>
					<p class="mt-2 text-sm text-ink-muted">
						Transaksi <strong class="text-ink tabular-nums">#{form.requestCode}</strong> kini
						berstatus
						<strong class="text-ink">
							{form.newStatus === 'BORROWED' ? 'Sedang Dipinjam' : 'Dikembalikan'}
						</strong>. Dokumen Berita Acara Serah-Terima (BAST) PDF resmi telah aktif dan log audit
						permanen telah dicatat.
					</p>

					{#if form.handoverAction === 'CHECKIN' && form.wasLate}
						<div
							class="mx-auto mt-4 max-w-md rounded-xl border border-status-danger-text/25 bg-status-danger-bg px-4 py-3 text-xs font-semibold text-status-danger-text"
						>
							<p>
								Pengembalian tercatat terlambat {form.daysLate} hari dari batas jatuh tempo efektif.
							</p>
							{#if form.penaltyApplied && form.penaltyBlockedUntilDisplay}
								<p class="mt-1 font-bold">
									Penalti 14 hari kerja otomatis diterapkan hingga {form.penaltyBlockedUntilDisplay}.
								</p>
							{/if}
						</div>
					{/if}

					<div class="mt-6 flex flex-wrap items-center justify-center gap-3">
						<!-- eslint-disable svelte/no-navigation-without-resolve -- API PDF stream endpoint -->
						<a
							href={form.bastPdfUrl}
							target="_blank"
							rel="noopener noreferrer"
							class="inline-flex items-center gap-2 rounded-full bg-brand px-6 py-3 text-sm font-semibold text-white transition-colors hover:bg-brand-hover"
						>
							<Download size={16} strokeWidth={1.75} />
							<span>Lihat / Unduh BAST PDF</span>
						</a>
						<!-- eslint-enable svelte/no-navigation-without-resolve -->

						<button
							type="button"
							onclick={() => {
								manualToken = '';
								scanError = null;
								manualInputEl?.focus();
							}}
							class="inline-flex items-center gap-2 rounded-full border border-border-subtle bg-surface px-5 py-3 text-sm font-semibold text-ink hover:bg-surface-muted"
						>
							<RefreshCw size={15} strokeWidth={1.75} />
							<span>Pindai Tiket Lain</span>
						</button>
					</div>
				</div>
			{:else if readOnlyReturnedLoan}
				<!-- Already RETURNED read-only summary + BAST download (TRD-04 Section 6) -->
				<div class="space-y-4">
					<div
						class="flex items-center gap-2.5 rounded-xl bg-status-info-bg px-4 py-3 text-xs font-semibold text-status-info-text"
					>
						<CircleCheck size={16} strokeWidth={1.75} />
						<span>
							Transaksi #{readOnlyReturnedLoan.requestCode} telah selesai dikembalikan.
						</span>
					</div>

					<div
						class="grid grid-cols-1 gap-4 rounded-xl border border-border-subtle p-4 sm:grid-cols-2"
					>
						<div>
							<p class="text-xs text-ink-muted">Peminjam</p>
							<p class="mt-0.5 text-sm font-bold text-ink">{readOnlyReturnedLoan.borrowerName}</p>
							<p class="text-xs text-ink-muted tabular-nums">
								{readOnlyReturnedLoan.borrowerIdNumber} •
								{BORROWER_ROLE_LABELS[readOnlyReturnedLoan.borrowerRole]}
							</p>
						</div>
						<div>
							<p class="text-xs text-ink-muted">Perangkat</p>
							<p class="mt-0.5 text-sm font-bold text-ink">
								{readOnlyReturnedLoan.equipment.name}
							</p>
							<p class="text-xs text-ink-muted tabular-nums">
								{readOnlyReturnedLoan.quantity} Unit • SKU {readOnlyReturnedLoan.equipment.sku}
							</p>
						</div>
					</div>

					{#if readOnlyReturnedLoan.bastPdfUrl}
						<!-- eslint-disable svelte/no-navigation-without-resolve -- API PDF stream endpoint -->
						<a
							href={readOnlyReturnedLoan.bastPdfUrl}
							target="_blank"
							rel="noopener noreferrer"
							class="inline-flex items-center gap-2 rounded-full bg-slate-dark px-5 py-2.5 text-xs font-semibold text-white hover:bg-slate-elevated"
						>
							<Download size={15} strokeWidth={1.75} />
							<span>Unduh BAST PDF #{readOnlyReturnedLoan.requestCode}</span>
						</a>
						<!-- eslint-enable svelte/no-navigation-without-resolve -->
					{/if}
				</div>
			{:else if verifiedLoan}
				<!-- Verified Ticket Banner -->
				<div
					class={[
						'flex items-center gap-2.5 rounded-xl px-4 py-3 text-xs font-bold',
						detectedAction === 'CHECKOUT'
							? 'bg-status-success-bg text-status-success-text'
							: 'bg-status-info-bg text-status-info-text'
					]}
				>
					<CircleCheck size={16} strokeWidth={1.75} class="shrink-0" />
					<span class="tabular-nums">
						Tiket QR Valid — #{verifiedLoan.requestCode} (Mode:
						{detectedAction === 'CHECKOUT' ? 'Pengambilan Unit' : 'Pengembalian Unit'})
					</span>
				</div>

				{#if scanError}
					<div
						class="mt-4 flex items-center gap-2 rounded-xl bg-status-danger-bg px-4 py-3 text-xs font-semibold text-status-danger-text"
						role="alert"
					>
						<TriangleAlert size={16} strokeWidth={1.75} class="shrink-0" />
						<span>{scanError}</span>
					</div>
				{/if}

				<!-- Borrower & Equipment Summary Box -->
				<div
					class="mt-4 grid grid-cols-1 gap-4 rounded-xl border border-border-subtle bg-surface-muted/40 p-4 sm:grid-cols-2"
				>
					<div>
						<p class="text-xs text-ink-muted">Peminjam</p>
						<p class="mt-0.5 text-base font-bold text-ink">{verifiedLoan.borrowerName}</p>
						<p class="mt-0.5 text-xs text-ink-muted tabular-nums">
							{verifiedLoan.borrowerIdNumber} • {BORROWER_ROLE_LABELS[verifiedLoan.borrowerRole]}
						</p>
					</div>
					<div>
						<p class="text-xs text-ink-muted">Perangkat</p>
						<p class="mt-0.5 text-base font-bold text-ink">{verifiedLoan.equipment.name}</p>
						<p class="mt-0.5 text-xs text-ink-muted tabular-nums">
							{verifiedLoan.quantity} Unit • SKU {verifiedLoan.equipment.sku}
						</p>
					</div>
					<div class="border-t border-border-subtle pt-2.5 text-xs text-ink-muted sm:col-span-2">
						Jatuh Tempo Efektif:
						<strong class="text-ink tabular-nums">
							{formatWibDateTime(verifiedLoan.effectiveDueAt, { shortMonth: true })}
						</strong>
					</div>
				</div>

				<!-- Inspection Form -->
				<form
					method="POST"
					action="?/confirm"
					{@attach enhance(() => {
						confirming = true;
						return async ({ result, update }) => {
							confirming = false;
							await update();
							if (result.type === 'success') {
								await refreshAll();
							}
						};
					})}
					class="mt-5 space-y-5"
				>
					<input type="hidden" name="requestId" value={verifiedLoan.id} />
					<input type="hidden" name="handoverAction" value={detectedAction} />
					<input type="hidden" name="conditionRating" value={conditionRating} />
					<input type="hidden" name="checklistJson" value={serializedChecklist} />

					<!-- Checklist Inspeksi Fisik & Kelengkapan -->
					<div>
						<div class="flex items-center justify-between gap-2">
							<span class="text-xs font-bold text-ink">Checklist Inspeksi Fisik & Kelengkapan</span>
							<span class="text-xs font-semibold text-ink-muted tabular-nums">
								{checkedCount}/{checklist.length} Lengkap
							</span>
						</div>

						<div class="mt-2.5 space-y-2">
							{#each checklist as item, idx (item.itemName)}
								<button
									type="button"
									onclick={() => toggleChecklistItem(idx)}
									class={[
										'flex w-full items-center gap-3 rounded-xl border px-4 py-3 text-left text-sm transition-colors',
										item.checked
											? 'border-border-subtle bg-surface text-ink'
											: 'border-status-warning-text/30 bg-status-warning-bg/30 text-ink-muted'
									]}
								>
									<span
										class={[
											'flex h-5 w-5 shrink-0 items-center justify-center rounded-full transition-colors',
											item.checked
												? 'bg-brand text-white'
												: 'border border-border-subtle bg-surface'
										]}
									>
										{#if item.checked}
											<Check size={12} strokeWidth={2.5} />
										{/if}
									</span>
									<span class="flex-1 font-medium">
										{item.itemName}
										{#if item.expectedQuantity > 1}
											<span class="ml-1 text-xs font-semibold text-ink-muted tabular-nums">
												({item.expectedQuantity}x)
											</span>
										{/if}
									</span>
								</button>
							{/each}
						</div>
					</div>

					<!-- Penilaian Kondisi Unit -->
					<div>
						<span class="block text-xs font-bold text-ink">Penilaian Kondisi Unit</span>
						<div
							class="mt-2 flex flex-wrap gap-2"
							role="radiogroup"
							aria-label="Penilaian Kondisi Unit"
						>
							{#each conditionOptions as opt (opt.value)}
								<button
									type="button"
									role="radio"
									aria-checked={conditionRating === opt.value}
									onclick={() => (conditionRating = opt.value)}
									class={[
										'rounded-full px-4 py-2 text-xs font-semibold transition-colors',
										conditionRating === opt.value
											? 'bg-slate-dark text-white'
											: 'border border-border-subtle bg-surface text-ink hover:bg-surface-muted'
									]}
								>
									{opt.label}
								</button>
							{/each}
						</div>
					</div>

					<!-- Catatan Kondisi Fisik PIC -->
					<div>
						<label for="pic-inspection-notes" class="block text-xs font-bold text-ink">
							Catatan Kondisi Fisik PIC
						</label>
						<textarea
							id="pic-inspection-notes"
							name="notes"
							rows={3}
							bind:value={notes}
							placeholder="Contoh: Unit mulus, baterai 98%, seluruh port USB-C dan HDMI diuji normal sebelum diserahkan."
							class="mt-1.5 w-full rounded-xl border border-border-subtle bg-surface p-3.5 text-sm text-ink placeholder:text-ink-muted focus:border-brand focus:outline-none"
						></textarea>
					</div>

					<!-- Primary Orange Submit Button -->
					<button
						type="submit"
						disabled={confirming}
						class="inline-flex w-full items-center justify-center gap-2 rounded-full bg-brand px-6 py-3.5 text-sm font-semibold text-white transition-colors hover:bg-brand-hover disabled:opacity-60"
					>
						{#if confirming}
							<LoaderCircle size={16} strokeWidth={1.75} class="animate-spin" />
							<span>Menyimpan BAST & Memperbarui Stok...</span>
						{:else}
							<FileCheck size={17} strokeWidth={1.75} />
							<span>
								{detectedAction === 'CHECKOUT'
									? 'Konfirmasi Serah-Terima & Generate BAST PDF'
									: 'Konfirmasi Pengembalian & Generate BAST PDF'}
							</span>
						{/if}
					</button>
				</form>
			{:else}
				<!-- Empty State waiting for scan -->
				<div class="flex min-h-95 flex-col items-center justify-center px-6 text-center">
					{#if scanError}
						<div
							class="mb-5 flex max-w-md items-start gap-2.5 rounded-xl border border-status-danger-text/25 bg-status-danger-bg px-4 py-3 text-left text-xs font-medium text-status-danger-text"
							role="alert"
						>
							<TriangleAlert size={16} strokeWidth={1.75} class="mt-0.5 shrink-0" />
							<span>{scanError}</span>
						</div>
					{/if}

					<div
						class="flex h-14 w-14 items-center justify-center rounded-2xl border border-border-subtle bg-surface-muted text-ink-muted"
					>
						<QrCode size={26} strokeWidth={1.75} />
					</div>
					<h2 class="mt-4 text-lg font-bold text-ink">Siap Memverifikasi Tiket QR</h2>
					<p class="mt-1.5 max-w-md text-sm leading-relaxed text-ink-muted">
						Pindai Tiket QR peminjam melalui kamera, masukkan kode transaksi secara manual, atau
						pilih transaksi dari daftar antrean loket di sebelah kiri untuk memulai inspeksi fisik
						dan penerbitan BAST PDF.
					</p>
				</div>
			{/if}
		</section>
	</div>
</div>
