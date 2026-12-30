<script lang="ts">
	import { resolve } from '$app/paths';
	import {
		ArrowRight,
		Ban,
		CalendarClock,
		ChevronDown,
		Clock,
		Headphones,
		Layers,
		Mail,
		MessageCircle,
		QrCode,
		Search,
		ShieldAlert,
		UserCheck
	} from 'lucide-svelte';

	const workflowSteps = [
		{
			badge: 'Langkah 01',
			icon: 'search',
			title: 'Cari & Cek Jadwal',
			description:
				'Pilih perangkat pada Katalog Peralatan dan pastikan unit tersedia pada kalender operasional tanggal praktikum.'
		},
		{
			badge: 'Langkah 02',
			icon: 'mail',
			title: 'Verifikasi Magic Link',
			description:
				'Isi data Penanggung Jawab tanpa kata sandi, lalu klik tautan Magic Link yang dikirim ke email institusi Anda.'
		},
		{
			badge: 'Langkah 03',
			icon: 'user',
			title: 'Persetujuan PIC Lab',
			description:
				'PIC laboratorium meninjau permohonan Anda dan menerbitkan Tiket QR digital beserta jadwal pengambilan unit.'
		},
		{
			badge: 'Langkah 04',
			icon: 'qr',
			title: 'Serah-Terima & Inspeksi',
			description:
				'Tunjukkan Tiket QR di loket lab untuk inspeksi fisik unit bersama petugas, lalu BAST PDF aktif otomatis.'
		}
	] as const;

	const faqItems = [
		{
			question: 'Bagaimana jika lupa kode transaksi?',
			answer:
				'Buka halaman Cek Status atau gunakan formulir "Lacak via Magic Link" di Beranda. Masukkan email institusi yang Anda gunakan saat mengajukan peminjaman untuk menerima ulang tautan akses ke seluruh daftar transaksi aktif Anda.'
		},
		{
			question: 'Apakah bisa membatalkan pengajuan?',
			answer:
				'Ya. Anda dapat membatalkan pengajuan melalui halaman status Magic Link selama status masih Menunggu Persetujuan (Pending) atau Disetujui (Approved) sebelum serah-terima fisik unit dilakukan di loket.'
		},
		{
			question: 'Bagaimana jika tanggal kembali jatuh di hari libur?',
			answer:
				'Sistem SiPeraLab menerapkan aturan Auto-Shift otomatis. Jika tanggal kembali jatuh pada hari Sabtu, Minggu, atau hari libur nasional yang terdaftar di kalender laboratorium, batas jatuh tempo efektif otomatis bergeser ke hari kerja berikutnya.'
		},
		{
			question: 'Apakah boleh meminjam lebih dari 1 jenis alat sekaligus?',
			answer:
				'Sesuai aturan Alokasi Tunggal, satu formulir pengajuan hanya berlaku untuk satu jenis peralatan (dengan jumlah unit sesuai stok tersedia). Jika Anda memerlukan jenis perangkat lain, silakan ajukan transaksi terpisah agar verifikasi stok dan BAST tetap akurat.'
		},
		{
			question: 'Dokumen apa yang diterima saat serah-terima fisik?',
			answer:
				'Setelah petugas PIC memindai Tiket QR dan mencatat checklist kelengkapan aksesori pada saat pengambilan maupun pengembalian, sistem menerbitkan dokumen Berita Acara Serah Terima (BAST) berformat PDF yang dapat diunduh langsung dari halaman status transaksi Anda.'
		}
	] as const;

	let openFaqIndex = $state<number | null>(0);

	function toggleFaq(index: number) {
		openFaqIndex = openFaqIndex === index ? null : index;
	}
</script>

<svelte:head>
	<title>Tata Cara & Regulasi — SiPeraLab</title>
	<meta
		name="description"
		content="Panduan lengkap peminjaman peralatan Laboratorium Informatika, jam operasional loket, aturan penalti 14 hari kerja, dan FAQ."
	/>
</svelte:head>

<div class="mx-auto max-w-[1280px] px-4 pt-6 sm:px-6">
	<!-- Dark Hero Banner -->
	<section
		class="rounded-[24px] bg-slate-dark px-6 py-12 text-white sm:px-12 sm:py-16"
		aria-labelledby="guide-hero-heading"
	>
		<div class="flex flex-col justify-between gap-6 md:flex-row md:items-center">
			<div class="max-w-2xl">
				<h1
					id="guide-hero-heading"
					class="text-3xl leading-tight font-bold tracking-tight text-white sm:text-4xl"
				>
					Tata Cara & Regulasi Sirkulasi Peralatan
				</h1>
				<p class="mt-3.5 text-sm leading-relaxed text-white/75 sm:text-base">
					Panduan lengkap peminjaman perangkat Laboratorium Informatika tanpa kata sandi, mulai dari
					pengecekan jadwal hingga serah-terima fisik menggunakan Tiket QR.
				</p>
			</div>

			<a
				href={resolve('/(public)/equipment')}
				class="inline-flex shrink-0 items-center gap-2 self-start rounded-full bg-brand px-6 py-3 text-sm font-semibold text-white transition-colors hover:bg-brand-hover md:self-center"
			>
				<span>Mulai Cari Peralatan</span>
				<ArrowRight size={16} strokeWidth={1.75} />
			</a>
		</div>
	</section>

	<!-- 2-Column Operating Hours & Penalty Rules -->
	<section class="mt-8 grid grid-cols-1 gap-6 lg:grid-cols-2" aria-label="Jam layanan dan aturan">
		<!-- Jam Layanan Sirkulasi -->
		<div class="rounded-2xl border border-border-subtle bg-surface p-6">
			<div class="flex items-center justify-between gap-3">
				<h2 class="text-xl font-bold text-ink">Jam Layanan Sirkulasi</h2>
				<div
					class="flex h-10 w-10 items-center justify-center rounded-xl border border-border-subtle bg-surface-muted text-ink"
				>
					<Clock size={20} strokeWidth={1.75} />
				</div>
			</div>

			<p class="mt-2.5 text-sm leading-relaxed text-ink-muted">
				Pengambilan dan pengembalian perangkat hanya dilayani di loket Gedung Informatika Lt. 2
				(Ruang Lab Terpadu) pada jam operasional berikut:
			</p>

			<dl class="mt-5 divide-y divide-border-subtle rounded-xl border border-border-subtle">
				<div class="flex items-center justify-between px-4 py-3.5 text-sm">
					<dt class="font-medium text-ink">Senin – Kamis</dt>
					<dd class="font-bold text-ink tabular-nums">07:30 – 21:00 WIB</dd>
				</div>
				<div class="flex items-center justify-between px-4 py-3.5 text-sm">
					<dt class="font-medium text-ink">Jumat</dt>
					<dd class="font-bold text-ink tabular-nums">07:30 – 16:30 WIB</dd>
				</div>
				<div class="flex items-center justify-between px-4 py-3.5 text-sm">
					<dt class="font-medium text-ink">Sabtu – Minggu / Hari Libur</dt>
					<dd>
						<span
							class="inline-flex rounded-full bg-status-danger-bg px-3 py-0.5 text-xs font-semibold text-status-danger-text"
						>
							Tutup
						</span>
					</dd>
				</div>
			</dl>
		</div>

		<!-- Aturan Penalti & Kepatuhan -->
		<div class="rounded-2xl border border-border-subtle bg-surface p-6">
			<div class="flex items-center justify-between gap-3">
				<h2 class="text-xl font-bold text-ink">Aturan Penalti & Kepatuhan</h2>
				<div class="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-soft text-brand">
					<ShieldAlert size={20} strokeWidth={1.75} />
				</div>
			</div>

			<div class="mt-5 space-y-3">
				<div
					class="flex items-start gap-3.5 rounded-xl border border-border-subtle bg-surface-muted/60 p-4"
				>
					<div
						class="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-status-danger-bg text-status-danger-text"
					>
						<Ban size={18} strokeWidth={1.75} />
					</div>
					<div>
						<h3 class="text-sm font-bold text-ink">Penangguhan 14 Hari Kerja</h3>
						<p class="mt-1 text-xs leading-relaxed text-ink-muted">
							Keterlambatan pengembalian melewati batas waktu efektif dikenakan masa jeda (cooldown)
							NIM/NIP peminjam selama 14 hari kerja.
						</p>
					</div>
				</div>

				<div
					class="flex items-start gap-3.5 rounded-xl border border-border-subtle bg-surface-muted/60 p-4"
				>
					<div
						class="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-brand-soft text-brand"
					>
						<Layers size={18} strokeWidth={1.75} />
					</div>
					<div>
						<h3 class="text-sm font-bold text-ink">Batas 1 Jenis Alat per Transaksi</h3>
						<p class="mt-1 text-xs leading-relaxed text-ink-muted">
							Setiap formulir pengajuan hanya berlaku untuk satu jenis peralatan agar verifikasi
							stok dan BAST tetap terpisah.
						</p>
					</div>
				</div>

				<div
					class="flex items-start gap-3.5 rounded-xl border border-border-subtle bg-surface-muted/60 p-4"
				>
					<div
						class="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-status-info-bg text-status-info-text"
					>
						<CalendarClock size={18} strokeWidth={1.75} />
					</div>
					<div>
						<h3 class="text-sm font-bold text-ink">Auto-Shift Jatuh Tempo Hari Libur</h3>
						<p class="mt-1 text-xs leading-relaxed text-ink-muted">
							Jika tanggal kembali bertepatan dengan hari libur nasional atau akhir pekan, sistem
							otomatis menggeser ke hari kerja berikutnya.
						</p>
					</div>
				</div>
			</div>
		</div>
	</section>

	<!-- 4-Step Workflow -->
	<section class="mt-14" aria-labelledby="workflow-heading">
		<h2 id="workflow-heading" class="text-2xl font-bold text-ink sm:text-[28px]">
			Alur peminjaman <span class="text-ink-muted">dari pencarian hingga serah-terima</span>
		</h2>

		<div class="mt-6 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
			{#each workflowSteps as step (step.badge)}
				<div class="rounded-2xl border border-border-subtle bg-surface p-6">
					<div class="flex items-center justify-between gap-2">
						<span
							class="inline-flex rounded-full bg-brand-soft px-3 py-1 text-xs font-semibold text-brand"
						>
							{step.badge}
						</span>
						<span class="text-ink-muted">
							{#if step.icon === 'search'}
								<Search size={18} strokeWidth={1.75} />
							{:else if step.icon === 'mail'}
								<Mail size={18} strokeWidth={1.75} />
							{:else if step.icon === 'user'}
								<UserCheck size={18} strokeWidth={1.75} />
							{:else}
								<QrCode size={18} strokeWidth={1.75} />
							{/if}
						</span>
					</div>

					<h3 class="mt-4 text-base font-bold text-ink">{step.title}</h3>
					<p class="mt-2 text-sm leading-relaxed text-ink-muted">{step.description}</p>
				</div>
			{/each}
		</div>
	</section>

	<!-- Interactive FAQ Accordion -->
	<section class="mt-14" aria-labelledby="faq-heading">
		<h2 id="faq-heading" class="text-2xl font-bold text-ink sm:text-[28px]">
			Pertanyaan yang Sering Diajukan
		</h2>

		<div class="mt-6 space-y-3">
			{#each faqItems as item, index (item.question)}
				<div class="overflow-hidden rounded-2xl border border-border-subtle bg-surface">
					<button
						type="button"
						onclick={() => toggleFaq(index)}
						aria-expanded={openFaqIndex === index}
						class="flex w-full items-center justify-between gap-4 px-6 py-4 text-left transition-colors hover:bg-surface-muted/60"
					>
						<span class="text-sm font-bold text-ink sm:text-base">{item.question}</span>
						<ChevronDown
							size={18}
							strokeWidth={1.75}
							class={`shrink-0 text-ink-muted transition-transform duration-200 ${
								openFaqIndex === index ? 'rotate-180 text-brand' : ''
							}`}
						/>
					</button>

					{#if openFaqIndex === index}
						<div
							class="border-t border-border-subtle px-6 py-4 text-sm leading-relaxed text-ink-muted"
						>
							{item.answer}
						</div>
					{/if}
				</div>
			{/each}
		</div>
	</section>

	<!-- Helpdesk Contact Card -->
	<section class="mt-14" aria-labelledby="helpdesk-heading">
		<div
			class="flex flex-col justify-between gap-6 rounded-2xl border border-border-subtle bg-surface-muted p-6 sm:flex-row sm:items-center sm:p-8"
		>
			<div class="flex items-start gap-4">
				<div
					class="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-slate-dark text-white"
				>
					<Headphones size={22} strokeWidth={1.75} />
				</div>
				<div>
					<h2 id="helpdesk-heading" class="text-lg font-bold text-ink">
						Sekretariat Laboratorium & Tim PIC
					</h2>
					<p class="mt-1 max-w-xl text-sm leading-relaxed text-ink-muted">
						Memerlukan dukungan peminjaman massal untuk kelas praktikum atau pengecualian jadwal
						riset? Hubungi Sekretariat Lab di Gedung Informatika Lt. 2, Ruang Lab Terpadu.
					</p>
				</div>
			</div>

			<div class="flex flex-wrap items-center gap-3">
				<a
					href="mailto:lab.informatika@kampus.ac.id"
					class="inline-flex items-center gap-2 rounded-full border border-border-subtle bg-surface px-5 py-2.5 text-sm font-semibold text-ink transition-colors hover:bg-surface-muted"
				>
					<Mail size={16} strokeWidth={1.75} />
					<span>Email Sekretariat</span>
				</a>
				<a
					href="https://wa.me/6281234567801?text=Halo%20PIC%20Lab%20Informatika%2C%20saya%20ingin%20bertanya%20terkait%20peminjaman%20peralatan%20SiPeraLab."
					target="_blank"
					rel="noopener noreferrer"
					class="inline-flex items-center gap-2 rounded-full bg-slate-dark px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-slate-elevated"
				>
					<MessageCircle size={16} strokeWidth={1.75} />
					<span>WhatsApp Helpdesk</span>
				</a>
			</div>
		</div>
	</section>
</div>
