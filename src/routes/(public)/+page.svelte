<script lang="ts">
	import { enhance } from '$app/forms';
	import { resolve } from '$app/paths';
	import {
		ArrowRight,
		Calendar,
		CalendarClock,
		CircleCheck,
		Grid2x2,
		Layers,
		Link2,
		LoaderCircle,
		Mail,
		QrCode,
		Search,
		UserCheck
	} from 'lucide-svelte';
	import AvailabilityBadge from '#lib/components/AvailabilityBadge.svelte';
	import CategoryIcon from '#lib/components/CategoryIcon.svelte';
	import EquipmentArtwork from '#lib/components/EquipmentArtwork.svelte';
	import { EQUIPMENT_CATEGORIES } from '#lib/domain/equipment.ts';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	let searchKeyword = $state('');
	let searchCategory = $state('');
	let searchStart = $state('');
	let searchEnd = $state('');

	$effect(() => {
		if (!searchStart) searchStart = data.todayWib;
		if (!searchEnd) searchEnd = data.defaultEndDate;
	});

	let trackIdentifier = $state('');
	let trackingSubmit = $state(false);

	const policyCards = [
		{
			icon: 'layers',
			title: '1 Jenis Alat per Transaksi',
			description:
				'Setiap formulir pengajuan hanya mencakup satu jenis perangkat agar verifikasi ketersediaan dan persetujuan PIC lebih cepat.'
		},
		{
			icon: 'calendar',
			title: 'Auto-Shift Jatuh Tempo Hari Libur',
			description:
				'Jika tanggal kembali bertepatan dengan hari libur nasional atau akhir pekan, sistem otomatis menggeser ke hari kerja berikutnya.'
		},
		{
			icon: 'qr',
			title: 'Inspeksi Fisik & Tiket QR',
			description:
				'Serah-terima dan pengembalian wajib disertai pemindaian Tiket QR serta pemeriksaan kondisi fisik bersama petugas lab.'
		}
	] as const;

	const processSteps = [
		{
			step: '01',
			title: 'Pilih & Cek Jadwal',
			description:
				'Cari perangkat yang dibutuhkan dan pastikan stok tersedia pada tanggal praktikum.'
		},
		{
			step: '02',
			title: 'Isi Form & Magic Link',
			description:
				'Lengkapi data peminjam dan konfirmasi melalui tautan Magic Link di email kampus.'
		},
		{
			step: '03',
			title: 'Review PIC & Tiket QR',
			description: 'PIC laboratorium meninjau pengajuan dan menerbitkan Tiket QR transaksi Anda.'
		},
		{
			step: '04',
			title: 'Serah-Terima di Lab',
			description:
				'Tunjukkan Tiket QR ke loket laboratorium untuk inspeksi unit dan pengambilan alat.'
		}
	] as const;
</script>

<svelte:head>
	<title>Beranda — SiPeraLab | Peminjaman Peralatan Laboratorium Informatika</title>
	<meta
		name="description"
		content="Sistem Informasi Peminjaman Peralatan Laboratorium Departemen Teknik Informatika. Cek ketersediaan stok harian dan ajukan peminjaman tanpa kata sandi."
	/>
</svelte:head>

<div class="mx-auto max-w-7xl px-4 pt-6 sm:px-6">
	<!-- Hero Section (#1E222B dark slate card + overlapping floating search bar) -->
	<section aria-label="Pengenalan SiPeraLab">
		<div
			class="relative overflow-hidden rounded-3xl bg-slate-dark px-6 pt-12 pb-20 text-white sm:px-12 sm:pt-16 sm:pb-24"
		>
			<!-- Architectural subtle dark highlight -->
			<div
				class="pointer-events-none absolute -top-24 -right-24 h-96 w-96 rounded-full bg-brand/15 blur-3xl"
				aria-hidden="true"
			></div>
			<div
				class="pointer-events-none absolute inset-0 opacity-15"
				style="background-image: linear-gradient(to right, rgba(255,255,255,0.08) 1px, transparent 1px), linear-gradient(to bottom, rgba(255,255,255,0.08) 1px, transparent 1px); background-size: 40px 40px;"
				aria-hidden="true"
			></div>

			<div class="relative max-w-2xl">
				<h1 class="text-3xl leading-[1.12] font-bold tracking-tight text-white sm:text-5xl">
					Peminjaman Peralatan Laboratorium Informatika
				</h1>
				<p class="mt-5 max-w-xl text-base leading-relaxed text-white/75 sm:text-lg">
					Ajukan peminjaman perangkat praktikum, kamera riset, dan modul IoT tanpa kata sandi
					menggunakan email kampus untuk mahasiswa, dosen, dan staf.
				</p>

				<div class="mt-8 flex flex-wrap items-center gap-3">
					<a
						href={resolve('/(public)/equipment')}
						class="inline-flex items-center gap-2 rounded-full bg-brand px-6 py-3 text-sm font-semibold text-white transition-colors hover:bg-brand-hover"
					>
						<span>Jelajahi Katalog</span>
						<ArrowRight size={16} strokeWidth={1.75} />
					</a>
					<a
						href="#track-request"
						class="inline-flex items-center gap-2 rounded-full border border-white/15 bg-slate-elevated px-6 py-3 text-sm font-semibold text-white transition-colors hover:bg-white/15"
					>
						<Link2 size={16} strokeWidth={1.75} />
						<span>Lacak via Magic Link</span>
					</a>
				</div>
			</div>
		</div>

		<!-- Overlapping Floating Search Bar -->
		<form
			method="GET"
			action="/equipment"
			class="relative z-10 mx-2 -mt-10 rounded-2xl border border-border-subtle bg-surface p-3 shadow-lg sm:mx-8 sm:p-4"
		>
			<div
				class="grid grid-cols-1 gap-3 md:grid-cols-12 md:items-center md:gap-0 md:divide-x md:divide-border-subtle"
			>
				<!-- Keyword -->
				<div class="px-2 py-1 md:col-span-4 md:pr-4">
					<label
						for="home-search-q"
						class="flex items-center gap-1.5 text-xs font-semibold text-ink"
					>
						<Search size={14} strokeWidth={1.75} class="text-ink-muted" />
						<span>Cari Perangkat</span>
					</label>
					<input
						id="home-search-q"
						name="q"
						type="text"
						bind:value={searchKeyword}
						placeholder="ThinkPad, Sony A6400..."
						class="mt-1 w-full bg-transparent text-sm text-ink placeholder:text-ink-muted focus:outline-none"
					/>
				</div>

				<!-- Category -->
				<div class="px-2 py-1 md:col-span-3 md:px-4">
					<label
						for="home-search-category"
						class="flex items-center gap-1.5 text-xs font-semibold text-ink"
					>
						<Grid2x2 size={14} strokeWidth={1.75} class="text-ink-muted" />
						<span>Kategori Lab</span>
					</label>
					<select
						id="home-search-category"
						name="category"
						bind:value={searchCategory}
						class="mt-1 w-full bg-transparent text-sm text-ink focus:outline-none"
					>
						<option value="">Semua Kategori</option>
						{#each EQUIPMENT_CATEGORIES as cat (cat.value)}
							<option value={cat.value}>{cat.label}</option>
						{/each}
					</select>
				</div>

				<!-- Start Date -->
				<div class="px-2 py-1 md:col-span-2 md:px-4">
					<label
						for="home-search-start"
						class="flex items-center gap-1.5 text-xs font-semibold text-ink"
					>
						<Calendar size={14} strokeWidth={1.75} class="text-ink-muted" />
						<span>Tanggal Ambil</span>
					</label>
					<input
						id="home-search-start"
						name="start"
						type="date"
						min={data.todayWib}
						bind:value={searchStart}
						class="mt-1 w-full bg-transparent text-sm text-ink tabular-nums focus:outline-none"
					/>
				</div>

				<!-- End Date + Submit -->
				<div class="flex items-center justify-between gap-3 px-2 py-1 md:col-span-3 md:pl-4">
					<div class="min-w-0 flex-1">
						<label
							for="home-search-end"
							class="flex items-center gap-1.5 text-xs font-semibold text-ink"
						>
							<Calendar size={14} strokeWidth={1.75} class="text-ink-muted" />
							<span>Tanggal Kembali</span>
						</label>
						<input
							id="home-search-end"
							name="end"
							type="date"
							min={searchStart || data.todayWib}
							bind:value={searchEnd}
							class="mt-1 w-full bg-transparent text-sm text-ink tabular-nums focus:outline-none"
						/>
					</div>

					<button
						type="submit"
						class="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-brand text-white transition-colors hover:bg-brand-hover"
						aria-label="Cari peralatan tersedia"
					>
						<Search size={18} strokeWidth={1.75} />
					</button>
				</div>
			</div>
		</form>
	</section>

	<!-- 6-Category Strip -->
	<section class="mt-16" aria-labelledby="categories-heading">
		<h2 id="categories-heading" class="text-2xl font-bold text-ink sm:text-[28px]">
			Pilih kategori <span class="text-brand">sesuai kebutuhan praktikum</span>
		</h2>

		<div class="mt-6 grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-6">
			<!-- eslint-disable svelte/no-navigation-without-resolve -- uses resolve('/equipment') with query string -->
			{#each data.categories as cat (cat.value)}
				<a
					href={`${resolve('/(public)/equipment')}?category=${cat.value}`}
					class="group flex flex-col justify-between rounded-2xl border border-border-subtle bg-surface-muted p-5 transition-colors hover:border-brand/50 hover:bg-brand-soft/40"
				>
					<div
						class="flex h-10 w-10 items-center justify-center rounded-xl border border-border-subtle bg-surface text-ink transition-colors group-hover:border-brand/30 group-hover:text-brand"
					>
						<CategoryIcon category={cat.value} size={20} strokeWidth={1.75} />
					</div>
					<div class="mt-5">
						<h3 class="text-sm leading-snug font-bold text-ink">{cat.label}</h3>
						<p class="mt-1 text-xs font-medium text-ink-muted tabular-nums">
							{cat.availableUnits} Unit Tersedia
						</p>
					</div>
				</a>
			{/each}
			<!-- eslint-enable svelte/no-navigation-without-resolve -->
		</div>
	</section>

	<!-- Featured Equipment Grid (Top 3 Active Items) -->
	<section class="mt-16" aria-labelledby="featured-heading">
		<div class="flex flex-wrap items-end justify-between gap-4">
			<h2 id="featured-heading" class="text-2xl font-bold text-ink sm:text-[28px]">
				Peralatan Praktikum Populer
			</h2>
			<a
				href={resolve('/(public)/equipment')}
				class="inline-flex items-center gap-1.5 text-sm font-semibold text-ink transition-colors hover:text-brand"
			>
				<span>Lihat Semua Katalog</span>
				<ArrowRight size={16} strokeWidth={1.75} />
			</a>
		</div>

		<div class="mt-6 grid grid-cols-1 gap-6 md:grid-cols-3">
			{#each data.featuredEquipment as item (item.id)}
				<article
					class="flex flex-col justify-between rounded-2xl border border-border-subtle bg-surface-muted p-5"
				>
					<div>
						<div class="flex items-start justify-between gap-3">
							<div class="min-w-0">
								<h3 class="text-lg leading-snug font-bold text-ink">{item.name}</h3>
								<p class="mt-0.5 text-xs text-ink-muted">{item.labName}</p>
							</div>
							<div class="shrink-0">
								<AvailabilityBadge availableUnits={item.availableUnits} />
							</div>
						</div>

						<div class="mt-4">
							<EquipmentArtwork
								name={item.name}
								sku={item.sku}
								category={item.category}
								imageUrl={item.imageUrl}
								variant="card"
							/>
						</div>

						<p class="mt-4 line-clamp-2 text-sm leading-relaxed text-ink">
							{item.specsSummary || item.description}
						</p>

						<div class="mt-3 flex items-center gap-1.5 text-xs text-ink-muted">
							<UserCheck size={14} strokeWidth={1.75} />
							<span>PIC: {item.picName}</span>
						</div>
					</div>

					<a
						href={resolve('/(public)/equipment/[slug]', { slug: item.slug })}
						class="mt-5 inline-flex w-full items-center justify-center rounded-full bg-slate-dark px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-slate-elevated"
					>
						Lihat Detail
					</a>
				</article>
			{/each}
		</div>
	</section>

	<!-- 3-Card Policy Bento Grid -->
	<section class="mt-16" aria-labelledby="policy-heading">
		<h2 id="policy-heading" class="text-2xl font-bold text-ink sm:text-[28px]">
			Aturan peminjaman <span class="text-brand">yang transparan dan terukur</span>
		</h2>

		<div class="mt-6 grid grid-cols-1 gap-6 md:grid-cols-3">
			{#each policyCards as policy (policy.title)}
				<div class="rounded-2xl border border-border-subtle bg-surface-muted p-6">
					<div
						class="flex h-11 w-11 items-center justify-center rounded-xl bg-brand-soft text-brand"
					>
						{#if policy.icon === 'layers'}
							<Layers size={22} strokeWidth={1.75} />
						{:else if policy.icon === 'calendar'}
							<CalendarClock size={22} strokeWidth={1.75} />
						{:else}
							<QrCode size={22} strokeWidth={1.75} />
						{/if}
					</div>
					<h3 class="mt-5 text-base font-bold text-ink">{policy.title}</h3>
					<p class="mt-2 text-sm leading-relaxed text-ink-muted">{policy.description}</p>
				</div>
			{/each}
		</div>
	</section>

	<!-- 4-Step Process Cards -->
	<section class="mt-16" aria-labelledby="process-heading">
		<h2 id="process-heading" class="text-2xl font-bold text-ink sm:text-[28px]">Alur Peminjaman</h2>

		<div class="mt-6 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
			{#each processSteps as step (step.step)}
				<div class="rounded-2xl border border-border-subtle bg-surface p-6">
					<span class="text-2xl font-bold text-brand tabular-nums">{step.step}</span>
					<h3 class="mt-3 text-base font-bold text-ink">{step.title}</h3>
					<p class="mt-2 text-sm leading-relaxed text-ink-muted">{step.description}</p>
				</div>
			{/each}
		</div>
	</section>

	<!-- Dark Magic Link Tracking Banner -->
	<section id="track-request" class="mt-16 scroll-mt-24" aria-labelledby="track-heading">
		<div class="rounded-3xl bg-slate-dark px-6 py-10 text-white sm:px-10 sm:py-12">
			<div class="flex flex-col justify-between gap-8 lg:flex-row lg:items-center">
				<div class="max-w-lg">
					<h2 id="track-heading" class="text-2xl font-bold text-white sm:text-3xl">
						Lacak Pengajuan Tanpa Kata Sandi
					</h2>
					<p class="mt-2.5 text-sm leading-relaxed text-white/75 sm:text-base">
						Masukkan email kampus yang Anda gunakan saat mendaftar untuk menerima tautan akses
						langsung ke status peminjaman dan Tiket QR.
					</p>
				</div>

				<form
					method="POST"
					action="?/lookup"
					{@attach enhance(() => {
						trackingSubmit = true;
						return async ({ update }) => {
							trackingSubmit = false;
							await update();
						};
					})}
					class="flex w-full max-w-md flex-col gap-3 sm:flex-row"
				>
					<div class="relative flex-1">
						<Mail
							size={18}
							strokeWidth={1.75}
							class="pointer-events-none absolute top-1/2 left-4 -translate-y-1/2 text-ink-muted"
						/>
						<input
							name="identifier"
							type="text"
							required
							bind:value={trackIdentifier}
							placeholder="nama@mahasiswa.kampus.ac.id atau REQ-2026-..."
							aria-label="Email kampus atau kode transaksi peminjam"
							class="w-full rounded-full bg-surface py-3 pr-4 pl-11 text-sm text-ink placeholder:text-ink-muted focus:ring-2 focus:ring-brand focus:outline-none"
						/>
					</div>
					<button
						type="submit"
						disabled={trackingSubmit}
						class="inline-flex shrink-0 items-center justify-center gap-2 rounded-full bg-brand px-6 py-3 text-sm font-semibold text-white transition-colors hover:bg-brand-hover disabled:opacity-60"
					>
						{#if trackingSubmit}
							<LoaderCircle size={16} strokeWidth={1.75} class="animate-spin" />
							<span>Mengirim...</span>
						{:else}
							<span>Kirim Magic Link</span>
						{/if}
					</button>
				</form>
			</div>

			{#if form && 'lookupError' in form && form.lookupError}
				<p class="mt-4 text-sm font-medium text-red-300" role="alert">{form.lookupError}</p>
			{/if}

			{#if form && 'lookupSuccess' in form && form.lookupSuccess}
				<div
					class="mt-4 flex items-center gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-200"
					role="status"
				>
					<CircleCheck size={16} strokeWidth={1.75} class="shrink-0" />
					<span>
						{#if form.maskedEmail}
							Tautan Magic Link akses status (berlaku 24 jam) telah dikirim ke
							<strong>{form.maskedEmail}</strong>.
						{:else}
							Jika terdapat pengajuan aktif untuk data tersebut, tautan Magic Link akan dikirimkan
							ke email kampus terdaftar.
						{/if}
					</span>
				</div>
			{/if}
		</div>
	</section>
</div>
