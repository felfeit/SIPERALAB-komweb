<script lang="ts">
	import { enhance } from '$app/forms';
	import { refreshAll } from '$app/navigation';
	import {
		TriangleAlert,
		CalendarPlus,
		CircleCheck,
		Clock,
		LoaderCircle,
		Plus,
		Search,
		Trash2,
		X
	} from 'lucide-svelte';
	import EquipmentArtwork from '#lib/components/EquipmentArtwork.svelte';
	import { formatIndonesianDate } from '#lib/domain/calendar.ts';
	import {
		CATEGORY_LABELS,
		CONDITION_LABELS,
		EQUIPMENT_CATEGORIES
	} from '#lib/domain/equipment.ts';
	import type { EquipmentCategory, EquipmentCondition } from '#lib/server/db/schema.ts';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	type EquipmentRow = PageProps['data']['items'][number];

	let activeTab = $state<'equipment' | 'holidays'>('equipment');
	let searchText = $state('');
	let categoryFilter = $state('');
	let statusFilter = $state<'all' | 'active' | 'inactive'>('all');

	// Modal states
	let editorMode = $state<'closed' | 'create' | 'edit'>('closed');
	let editingItem = $state<EquipmentRow | null>(null);
	let stockModalItem = $state<EquipmentRow | null>(null);
	let holidayModalOpen = $state(false);
	let saving = $state(false);

	// Editor form fields
	let formName = $state('');
	let formSku = $state('');
	let formCategory = $state<EquipmentCategory>('COMPUTING_LAPTOP');
	let formTotalStock = $state(1);
	let formMaintenanceStock = $state(0);
	let formConditionStatus = $state<EquipmentCondition>('GOOD');
	let formConditionNote = $state('');
	let formStorageLocation = $state('');
	let formPicId = $state('');
	let formDescription = $state('');
	let formSpecsText = $state('');
	let formAccessoriesText = $state('');
	let formIsActive = $state(true);

	// Stock quick-manage fields
	let stockTotal = $state(1);
	let stockMaintenance = $state(0);
	let stockCondition = $state<EquipmentCondition>('GOOD');
	let stockIsActive = $state(true);

	// Holiday modal fields
	let holidayDate = $state('');
	let holidayName = $state('');

	const filteredItems = $derived.by(() => {
		const q = searchText.trim().toLowerCase();
		return data.items.filter((item) => {
			if (categoryFilter && item.category !== categoryFilter) return false;
			if (statusFilter === 'active' && !item.isActive) return false;
			if (statusFilter === 'inactive' && item.isActive) return false;
			if (!q) return true;
			return `${item.name} ${item.sku} ${item.picName} ${item.storageLocation}`
				.toLowerCase()
				.includes(q);
		});
	});

	const upcomingHolidays = $derived(data.holidays.filter((h) => h.holidayDate >= data.todayWib));

	function openCreateModal() {
		editingItem = null;
		formName = '';
		formSku = '';
		formCategory = 'COMPUTING_LAPTOP';
		formTotalStock = 1;
		formMaintenanceStock = 0;
		formConditionStatus = 'GOOD';
		formConditionNote = 'Baik • Siap Pakai';
		formStorageLocation = 'Gedung Informatika Lt. 2, Ruang Lab Terpadu';
		formPicId = data.pics[0]?.id ?? '';
		formDescription = '';
		formSpecsText = '';
		formAccessoriesText = '';
		formIsActive = true;
		editorMode = 'create';
	}

	function openEditModal(item: EquipmentRow) {
		editingItem = item;
		formName = item.name;
		formSku = item.sku;
		formCategory = item.category;
		formTotalStock = item.totalStock;
		formMaintenanceStock = item.maintenanceStock;
		formConditionStatus = item.conditionStatus;
		formConditionNote = item.conditionNote;
		formStorageLocation = item.storageLocation;
		formPicId = item.picId;
		formDescription = item.description;
		formSpecsText = item.specsText;
		formAccessoriesText = item.accessoriesText;
		formIsActive = item.isActive;
		editorMode = 'edit';
	}

	function openStockModal(item: EquipmentRow) {
		stockModalItem = item;
		stockTotal = item.totalStock;
		stockMaintenance = item.maintenanceStock;
		stockCondition = item.conditionStatus;
		stockIsActive = item.isActive;
	}

	function openHolidayModal() {
		holidayDate = data.todayWib;
		holidayName = '';
		holidayModalOpen = true;
	}
</script>

<svelte:head>
	<title>Inventaris & Kalender Operasional Lab — SiPeraLab PIC</title>
</svelte:head>

<div class="mx-auto max-w-300">
	<!-- Header Row -->
	<div class="flex flex-wrap items-center justify-between gap-4">
		<h1 class="text-2xl font-bold text-ink sm:text-3xl">Inventaris & Kalender Operasional Lab</h1>

		<button
			type="button"
			onclick={openCreateModal}
			class="inline-flex items-center gap-2 rounded-full bg-brand px-5 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-brand-hover sm:text-sm"
		>
			<Plus size={16} strokeWidth={1.75} />
			<span>Tambah Peralatan</span>
		</button>
	</div>

	<!-- Action Toast -->
	{#if form && 'success' in form && form.success}
		<div
			class="mt-5 flex items-center gap-2.5 rounded-2xl border border-status-success-text/20 bg-status-success-bg px-4 py-3 text-sm font-medium text-status-success-text"
			role="status"
		>
			<CircleCheck size={18} strokeWidth={1.75} class="shrink-0" />
			<span>{form.message}</span>
		</div>
	{:else if form && 'errorMessage' in form && form.errorMessage}
		<div
			class="mt-5 flex items-center gap-2.5 rounded-2xl border border-status-danger-text/20 bg-status-danger-bg px-4 py-3 text-sm font-medium text-status-danger-text"
			role="alert"
		>
			<TriangleAlert size={18} strokeWidth={1.75} class="shrink-0" />
			<span>{form.errorMessage}</span>
		</div>
	{/if}

	<!-- Two Main Tabs -->
	<div class="mt-6 flex items-center gap-2 border-b border-border-subtle" role="tablist">
		<button
			type="button"
			role="tab"
			aria-selected={activeTab === 'equipment'}
			onclick={() => (activeTab = 'equipment')}
			class={[
				'relative px-4 py-3 text-sm font-medium transition-colors',
				activeTab === 'equipment' ? 'font-bold text-ink' : 'text-ink-muted hover:text-ink'
			]}
		>
			<span>Daftar Peralatan ({data.summary.totalTypes})</span>
			{#if activeTab === 'equipment'}
				<span class="absolute right-3 bottom-0 left-3 h-0.5 rounded-full bg-brand"></span>
			{/if}
		</button>

		<button
			type="button"
			role="tab"
			aria-selected={activeTab === 'holidays'}
			onclick={() => (activeTab = 'holidays')}
			class={[
				'relative px-4 py-3 text-sm font-medium transition-colors',
				activeTab === 'holidays' ? 'font-bold text-ink' : 'text-ink-muted hover:text-ink'
			]}
		>
			<span>Hari Libur & Jam Operasional ({data.holidays.length})</span>
			{#if activeTab === 'holidays'}
				<span class="absolute right-3 bottom-0 left-3 h-0.5 rounded-full bg-brand"></span>
			{/if}
		</button>
	</div>

	{#if activeTab === 'equipment'}
		<!-- 3-Stat Summary Strip -->
		<section class="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-3" aria-label="Ringkasan inventaris">
			<div
				class="flex items-center justify-between rounded-2xl border border-border-subtle bg-surface px-5 py-4"
			>
				<span class="text-xs font-medium text-ink-muted">Total Jenis Alat</span>
				<span class="text-2xl font-bold text-ink tabular-nums">{data.summary.totalTypes}</span>
			</div>
			<div
				class="flex items-center justify-between rounded-2xl border border-border-subtle bg-surface px-5 py-4"
			>
				<span class="text-xs font-medium text-ink-muted">Total Unit Fisik</span>
				<span class="text-2xl font-bold text-ink tabular-nums">
					{data.summary.totalPhysicalUnits}
				</span>
			</div>
			<div
				class="flex items-center justify-between rounded-2xl border border-border-subtle bg-surface px-5 py-4"
			>
				<span class="text-xs font-medium text-ink-muted">Unit Dalam Perbaikan</span>
				<span class="text-2xl font-bold text-brand tabular-nums">
					{data.summary.totalMaintenanceUnits}
				</span>
			</div>
		</section>

		<!-- Filter Bar + Equipment Table Card -->
		<section class="mt-6 overflow-hidden rounded-2xl border border-border-subtle bg-surface">
			<div
				class="flex flex-wrap items-center justify-between gap-3 border-b border-border-subtle p-4"
			>
				<div class="relative min-w-55 flex-1 sm:max-w-sm">
					<Search
						size={16}
						strokeWidth={1.75}
						class="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-ink-muted"
					/>
					<input
						type="search"
						bind:value={searchText}
						placeholder="Cari nama peralatan atau SKU..."
						aria-label="Cari inventaris peralatan"
						class="w-full rounded-full border border-border-subtle bg-surface-muted py-2 pr-4 pl-10 text-sm text-ink placeholder:text-ink-muted focus:border-brand focus:bg-surface focus:outline-none"
					/>
				</div>

				<div class="flex flex-wrap items-center gap-2">
					<select
						aria-label="Filter kategori inventaris"
						bind:value={categoryFilter}
						class="rounded-full border border-border-subtle bg-surface px-3.5 py-2 text-xs font-semibold text-ink focus:border-brand focus:outline-none"
					>
						<option value="">Semua Kategori</option>
						{#each EQUIPMENT_CATEGORIES as cat (cat.value)}
							<option value={cat.value}>{cat.label}</option>
						{/each}
					</select>

					<select
						aria-label="Filter status katalog"
						bind:value={statusFilter}
						class="rounded-full border border-border-subtle bg-surface px-3.5 py-2 text-xs font-semibold text-ink focus:border-brand focus:outline-none"
					>
						<option value="all">Semua Status</option>
						<option value="active">Aktif</option>
						<option value="inactive">Nonaktif</option>
					</select>
				</div>
			</div>

			<div class="overflow-x-auto">
				<table class="w-full text-left text-sm">
					<thead class="border-b border-border-subtle bg-surface-muted/60 text-xs text-ink-muted">
						<tr>
							<th class="px-5 py-3.5 font-semibold">Peralatan & SKU</th>
							<th class="px-5 py-3.5 font-semibold">Kategori</th>
							<th class="px-5 py-3.5 font-semibold">Kapasitas / Tersedia</th>
							<th class="px-5 py-3.5 font-semibold">Kondisi</th>
							<th class="px-5 py-3.5 font-semibold">PIC Penanggung Jawab</th>
							<th class="px-5 py-3.5 font-semibold">Status Katalog</th>
							<th class="px-5 py-3.5 text-right font-semibold">Aksi</th>
						</tr>
					</thead>
					<tbody class="divide-y divide-border-subtle">
						{#each filteredItems as item (item.id)}
							<tr class="transition-colors hover:bg-surface-muted/50">
								<td class="px-5 py-3.5">
									<div class="flex items-center gap-3">
										<div class="w-12 shrink-0">
											<EquipmentArtwork
												name={item.name}
												sku={item.sku}
												category={item.category}
												imageUrl={item.imageUrl}
												variant="thumb"
											/>
										</div>
										<div class="min-w-0">
											<p class="font-bold text-ink">{item.name}</p>
											<p class="text-xs text-ink-muted tabular-nums">{item.sku}</p>
										</div>
									</div>
								</td>
								<td class="px-5 py-3.5 text-xs text-ink-muted">
									{CATEGORY_LABELS[item.category]}
								</td>
								<td class="px-5 py-3.5 text-xs font-bold text-ink tabular-nums">
									{item.totalStock} / {item.availableToday} Unit
								</td>
								<td class="px-5 py-3.5">
									{#if item.maintenanceStock > 0}
										<span
											class="inline-flex rounded-full bg-status-warning-bg px-2.5 py-0.5 text-[11px] font-semibold text-status-warning-text tabular-nums"
										>
											{item.maintenanceStock} Perbaikan
										</span>
									{:else}
										<span
											class="inline-flex rounded-full bg-status-success-bg px-2.5 py-0.5 text-[11px] font-semibold text-status-success-text"
										>
											{CONDITION_LABELS[item.conditionStatus]}
										</span>
									{/if}
								</td>
								<td class="px-5 py-3.5 text-xs text-ink-muted">{item.picName}</td>
								<td class="px-5 py-3.5">
									<span
										class={[
											'inline-flex rounded-full px-2.5 py-0.5 text-[11px] font-semibold',
											item.isActive
												? 'bg-status-success-bg text-status-success-text'
												: 'bg-surface-muted text-ink-muted'
										]}
									>
										{item.isActive ? 'Aktif' : 'Nonaktif'}
									</span>
								</td>
								<td class="px-5 py-3.5 text-right">
									<div class="inline-flex items-center gap-1.5">
										<button
											type="button"
											onclick={() => openEditModal(item)}
											class="rounded-full border border-border-subtle bg-surface px-3 py-1 text-xs font-semibold text-ink transition-colors hover:border-brand hover:text-brand"
										>
											Edit
										</button>
										<button
											type="button"
											onclick={() => openStockModal(item)}
											class="rounded-full border border-border-subtle bg-surface-muted px-3 py-1 text-xs font-semibold text-ink transition-colors hover:bg-slate-dark hover:text-white"
										>
											Kelola Stok
										</button>
									</div>
								</td>
							</tr>
						{/each}
					</tbody>
				</table>
			</div>
		</section>

		<!-- Upcoming Holidays Preview Strip (matches 11-pic-inventory-holidays.png) -->
		<section class="mt-6 rounded-2xl border border-border-subtle bg-surface p-6">
			<div class="flex flex-wrap items-center justify-between gap-4">
				<div>
					<h2 class="text-lg font-bold text-ink">Hari Libur Lab Mendatang & Aturan Auto-Shift</h2>
					<p class="mt-0.5 text-xs text-ink-muted">
						Tanggal libur di bawah ini otomatis memblokir jadwal pengembalian dan menggeser jatuh
						tempo ke hari kerja berikutnya.
					</p>
				</div>

				<button
					type="button"
					onclick={openHolidayModal}
					class="inline-flex items-center gap-2 rounded-full bg-slate-dark px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-slate-elevated"
				>
					<CalendarPlus size={15} strokeWidth={1.75} />
					<span>Tambah Hari Libur</span>
				</button>
			</div>

			<div class="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
				{#each upcomingHolidays.slice(0, 6) as holiday (holiday.id)}
					<div
						class="flex items-center justify-between gap-3 rounded-xl border border-status-danger-text/20 bg-status-danger-bg/45 px-4 py-3"
					>
						<div class="min-w-0">
							<p class="text-xs font-bold text-status-danger-text tabular-nums">
								{formatIndonesianDate(holiday.holidayDate, { shortMonth: true })}
							</p>
							<p class="mt-0.5 truncate text-xs font-medium text-ink">{holiday.name}</p>
						</div>
						<span
							class="shrink-0 rounded-full bg-surface px-2.5 py-0.5 text-[11px] font-semibold text-status-danger-text"
						>
							Libur
						</span>
					</div>
				{/each}
			</div>
		</section>
	{:else}
		<!-- TAB 2: Full Lab Holidays & Operating Hours Manager -->
		<div class="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-[1.5fr_1fr]">
			<!-- Holidays Full CRUD List -->
			<section class="rounded-2xl border border-border-subtle bg-surface p-6">
				<div class="flex flex-wrap items-center justify-between gap-3">
					<div>
						<h2 class="text-lg font-bold text-ink">Daftar Hari Libur Laboratorium</h2>
						<p class="mt-0.5 text-xs text-ink-muted">
							Terintegrasi langsung dengan mesin Auto-Shift & kalender ketersediaan publik.
						</p>
					</div>
					<button
						type="button"
						onclick={openHolidayModal}
						class="inline-flex items-center gap-2 rounded-full bg-slate-dark px-4 py-2 text-xs font-semibold text-white hover:bg-slate-elevated"
					>
						<CalendarPlus size={15} strokeWidth={1.75} />
						<span>Tambah Hari Libur</span>
					</button>
				</div>

				{#if data.holidays.length === 0}
					<p class="mt-6 text-center text-sm text-ink-muted">Belum ada hari libur terdaftar.</p>
				{:else}
					<ul class="mt-5 divide-y divide-border-subtle">
						{#each data.holidays as holiday (holiday.id)}
							<li class="flex items-center justify-between gap-4 py-3">
								<div>
									<p class="text-sm font-bold text-ink">{holiday.name}</p>
									<p class="text-xs font-medium text-status-danger-text tabular-nums">
										{formatIndonesianDate(holiday.holidayDate, { includeDayName: true })}
										({holiday.holidayDate})
									</p>
								</div>

								<form
									method="POST"
									action="?/deleteHoliday"
									{@attach enhance(() => {
										return async ({ result, update }) => {
											await update();
											if (result.type === 'success') {
												await refreshAll();
											}
										};
									})}
								>
									<input type="hidden" name="holidayId" value={holiday.id} />
									<button
										type="submit"
										aria-label={`Hapus hari libur ${holiday.name}`}
										class="inline-flex items-center gap-1 rounded-full border border-status-danger-text/30 px-3 py-1 text-xs font-semibold text-status-danger-text transition-colors hover:bg-status-danger-bg"
									>
										<Trash2 size={13} strokeWidth={1.75} />
										<span>Hapus</span>
									</button>
								</form>
							</li>
						{/each}
					</ul>
				{/if}
			</section>

			<!-- Operating Hours Reference Card -->
			<section class="rounded-2xl border border-border-subtle bg-surface p-6">
				<div class="flex items-center gap-2.5">
					<Clock size={18} strokeWidth={1.75} class="text-brand" />
					<h2 class="text-lg font-bold text-ink">Jam Operasional Loket</h2>
				</div>
				<p class="mt-2 text-xs leading-relaxed text-ink-muted">
					Seluruh perhitungan jatuh tempo dan validasi jam pengambilan menggunakan zona waktu
					<strong>Asia/Jakarta (WIB)</strong>.
				</p>

				<dl
					class="mt-4 divide-y divide-border-subtle rounded-xl border border-border-subtle text-sm"
				>
					<div class="flex items-center justify-between px-4 py-3">
						<dt class="text-ink-muted">Senin – Kamis</dt>
						<dd class="font-bold text-ink tabular-nums">07:30 – 21:00 WIB</dd>
					</div>
					<div class="flex items-center justify-between px-4 py-3">
						<dt class="text-ink-muted">Jumat</dt>
						<dd class="font-bold text-ink tabular-nums">07:30 – 16:30 WIB</dd>
					</div>
					<div class="flex items-center justify-between px-4 py-3">
						<dt class="text-ink-muted">Sabtu – Minggu</dt>
						<dd class="font-bold text-status-danger-text">Tutup (Auto-Shift)</dd>
					</div>
				</dl>
			</section>
		</div>
	{/if}
</div>

<!-- MODAL 1: Add / Edit Equipment Drawer -->
{#if editorMode !== 'closed'}
	<div
		class="fixed inset-0 z-50 flex justify-end bg-slate-dark/50 backdrop-blur-[1px]"
		role="dialog"
		aria-modal="true"
		aria-labelledby="equipment-editor-title"
	>
		<button
			type="button"
			class="flex-1 cursor-default"
			aria-label="Tutup form peralatan"
			onclick={() => (editorMode = 'closed')}
		></button>

		<div class="flex h-full w-full max-w-lg flex-col bg-surface shadow-2xl">
			<div class="flex items-center justify-between border-b border-border-subtle px-6 py-4">
				<h2 id="equipment-editor-title" class="text-lg font-bold text-ink">
					{editorMode === 'create' ? 'Tambah Peralatan Baru' : `Edit ${editingItem?.name ?? ''}`}
				</h2>
				<button
					type="button"
					onclick={() => (editorMode = 'closed')}
					aria-label="Tutup"
					class="rounded-lg p-1.5 text-ink-muted hover:bg-surface-muted"
				>
					<X size={18} strokeWidth={1.75} />
				</button>
			</div>

			<form
				method="POST"
				action={editorMode === 'create' ? '?/createEquipment' : '?/updateEquipment'}
				{@attach enhance(() => {
					saving = true;
					return async ({ result, update }) => {
						saving = false;
						await update();
						if (result.type === 'success') {
							editorMode = 'closed';
							await refreshAll();
						}
					};
				})}
				class="flex flex-1 flex-col overflow-hidden"
			>
				{#if editorMode === 'edit' && editingItem}
					<input type="hidden" name="equipmentId" value={editingItem.id} />
				{/if}

				<div class="flex-1 space-y-4 overflow-y-auto px-6 py-5 text-sm">
					<div class="grid grid-cols-1 gap-4 sm:grid-cols-2">
						<div class="sm:col-span-2">
							<label for="eq-name" class="block text-xs font-semibold text-ink">
								Nama Peralatan
							</label>
							<input
								id="eq-name"
								name="name"
								type="text"
								required
								bind:value={formName}
								placeholder="Contoh: Lenovo ThinkPad E14 Gen 4"
								class="mt-1 w-full rounded-xl border border-border-subtle px-3.5 py-2 text-sm focus:border-brand focus:outline-none"
							/>
						</div>

						<div>
							<label for="eq-sku" class="block text-xs font-semibold text-ink">Kode SKU</label>
							<input
								id="eq-sku"
								name="sku"
								type="text"
								required
								bind:value={formSku}
								placeholder="IF-LAB-050"
								class="mt-1 w-full rounded-xl border border-border-subtle px-3.5 py-2 text-sm uppercase focus:border-brand focus:outline-none"
							/>
						</div>

						<div>
							<label for="eq-category" class="block text-xs font-semibold text-ink">Kategori</label>
							<select
								id="eq-category"
								name="category"
								bind:value={formCategory}
								class="mt-1 w-full rounded-xl border border-border-subtle bg-surface px-3 py-2 text-sm focus:border-brand focus:outline-none"
							>
								{#each EQUIPMENT_CATEGORIES as cat (cat.value)}
									<option value={cat.value}>{cat.label}</option>
								{/each}
							</select>
						</div>

						<div>
							<label for="eq-stock" class="block text-xs font-semibold text-ink">
								Total Unit Fisik
							</label>
							<input
								id="eq-stock"
								name="totalStock"
								type="number"
								min="1"
								max="500"
								required
								bind:value={formTotalStock}
								class="mt-1 w-full rounded-xl border border-border-subtle px-3.5 py-2 text-sm tabular-nums focus:border-brand focus:outline-none"
							/>
						</div>

						<div>
							<label for="eq-maint" class="block text-xs font-semibold text-ink">
								Unit Dalam Perbaikan
							</label>
							<input
								id="eq-maint"
								name="maintenanceStock"
								type="number"
								min="0"
								max={formTotalStock}
								required
								bind:value={formMaintenanceStock}
								class="mt-1 w-full rounded-xl border border-border-subtle px-3.5 py-2 text-sm tabular-nums focus:border-brand focus:outline-none"
							/>
						</div>

						<div>
							<label for="eq-cond" class="block text-xs font-semibold text-ink">
								Kondisi Fisik
							</label>
							<select
								id="eq-cond"
								name="conditionStatus"
								bind:value={formConditionStatus}
								class="mt-1 w-full rounded-xl border border-border-subtle bg-surface px-3 py-2 text-sm focus:border-brand focus:outline-none"
							>
								<option value="EXCELLENT">Sangat Baik</option>
								<option value="GOOD">Baik</option>
								<option value="FAIR">Cukup</option>
								<option value="UNDER_MAINTENANCE">Dalam Perbaikan</option>
							</select>
						</div>

						<div>
							<label for="eq-pic" class="block text-xs font-semibold text-ink">
								PIC Penanggung Jawab
							</label>
							<select
								id="eq-pic"
								name="picId"
								bind:value={formPicId}
								class="mt-1 w-full rounded-xl border border-border-subtle bg-surface px-3 py-2 text-sm focus:border-brand focus:outline-none"
							>
								{#each data.pics as pic (pic.id)}
									<option value={pic.id}>{pic.name}</option>
								{/each}
							</select>
						</div>

						<div class="sm:col-span-2">
							<label for="eq-cond-note" class="block text-xs font-semibold text-ink">
								Label Kondisi Singkat
							</label>
							<input
								id="eq-cond-note"
								name="conditionNote"
								type="text"
								bind:value={formConditionNote}
								placeholder="Baik • Siap Pakai"
								class="mt-1 w-full rounded-xl border border-border-subtle px-3.5 py-2 text-sm focus:border-brand focus:outline-none"
							/>
						</div>

						<div class="sm:col-span-2">
							<label for="eq-loc" class="block text-xs font-semibold text-ink">
								Lokasi Penyimpanan
							</label>
							<input
								id="eq-loc"
								name="storageLocation"
								type="text"
								required
								bind:value={formStorageLocation}
								class="mt-1 w-full rounded-xl border border-border-subtle px-3.5 py-2 text-sm focus:border-brand focus:outline-none"
							/>
						</div>

						<div class="sm:col-span-2">
							<label for="eq-desc" class="block text-xs font-semibold text-ink">Deskripsi</label>
							<textarea
								id="eq-desc"
								name="description"
								rows={3}
								required
								bind:value={formDescription}
								class="mt-1 w-full rounded-xl border border-border-subtle px-3.5 py-2 text-sm focus:border-brand focus:outline-none"
							></textarea>
						</div>

						<div class="sm:col-span-2">
							<label for="eq-specs" class="block text-xs font-semibold text-ink">
								Spesifikasi (1 per baris, format <code>Label: Nilai</code>)
							</label>
							<textarea
								id="eq-specs"
								name="specsText"
								rows={3}
								bind:value={formSpecsText}
								placeholder="Prosesor: Intel Core i5&#10;RAM: 16GB DDR4"
								class="mt-1 w-full rounded-xl border border-border-subtle px-3.5 py-2 text-xs focus:border-brand focus:outline-none"
							></textarea>
						</div>

						<div class="sm:col-span-2">
							<label for="eq-acc" class="block text-xs font-semibold text-ink">
								Aksesori BAST (1 per baris, format <code>Nama Aksesori | Jumlah</code>)
							</label>
							<textarea
								id="eq-acc"
								name="accessoriesText"
								rows={3}
								bind:value={formAccessoriesText}
								placeholder="Charger USB-C 65W | 1&#10;Tas Pelindung | 1"
								class="mt-1 w-full rounded-xl border border-border-subtle px-3.5 py-2 text-xs focus:border-brand focus:outline-none"
							></textarea>
						</div>

						<div class="sm:col-span-2">
							<label
								class="flex cursor-pointer items-center gap-2.5 text-xs font-semibold text-ink"
							>
								<input
									type="checkbox"
									name="isActive"
									bind:checked={formIsActive}
									class="h-4 w-4 accent-brand"
								/>
								<span>Tampilkan di Katalog Publik (Aktif)</span>
							</label>
						</div>
					</div>
				</div>

				<div class="flex items-center justify-end gap-2.5 border-t border-border-subtle px-6 py-4">
					<button
						type="button"
						onclick={() => (editorMode = 'closed')}
						class="rounded-full border border-border-subtle px-4 py-2 text-xs font-semibold text-ink"
					>
						Batal
					</button>
					<button
						type="submit"
						disabled={saving}
						class="inline-flex items-center gap-1.5 rounded-full bg-brand px-5 py-2 text-xs font-semibold text-white hover:bg-brand-hover disabled:opacity-60"
					>
						{#if saving}
							<LoaderCircle size={14} strokeWidth={1.75} class="animate-spin" />
							<span>Menyimpan...</span>
						{:else}
							<span>Simpan Peralatan</span>
						{/if}
					</button>
				</div>
			</form>
		</div>
	</div>
{/if}

<!-- MODAL 2: Quick Stock & Catalog Status Manager -->
{#if stockModalItem}
	<div
		class="fixed inset-0 z-50 flex items-center justify-center bg-slate-dark/50 p-4 backdrop-blur-[1px]"
		role="dialog"
		aria-modal="true"
		aria-labelledby="stock-modal-title"
	>
		<div class="w-full max-w-md rounded-2xl border border-border-subtle bg-surface p-6 shadow-xl">
			<div class="flex items-center justify-between">
				<h2 id="stock-modal-title" class="text-lg font-bold text-ink">
					Kelola Stok: {stockModalItem.name}
				</h2>
				<button
					type="button"
					onclick={() => (stockModalItem = null)}
					aria-label="Tutup"
					class="rounded-lg p-1 text-ink-muted hover:bg-surface-muted"
				>
					<X size={18} strokeWidth={1.75} />
				</button>
			</div>

			<form
				method="POST"
				action="?/updateStock"
				{@attach enhance(() => {
					saving = true;
					return async ({ result, update }) => {
						saving = false;
						await update();
						if (result.type === 'success') {
							stockModalItem = null;
							await refreshAll();
						}
					};
				})}
				class="mt-5 space-y-4"
			>
				<input type="hidden" name="equipmentId" value={stockModalItem.id} />

				<div class="grid grid-cols-2 gap-3">
					<div>
						<label for="quick-total" class="block text-xs font-semibold text-ink">Total Unit</label>
						<input
							id="quick-total"
							name="totalStock"
							type="number"
							min="1"
							max="500"
							required
							bind:value={stockTotal}
							class="mt-1 w-full rounded-xl border border-border-subtle px-3 py-2 text-sm tabular-nums focus:border-brand focus:outline-none"
						/>
					</div>
					<div>
						<label for="quick-maint" class="block text-xs font-semibold text-ink">
							Dalam Perbaikan
						</label>
						<input
							id="quick-maint"
							name="maintenanceStock"
							type="number"
							min="0"
							max={stockTotal}
							required
							bind:value={stockMaintenance}
							class="mt-1 w-full rounded-xl border border-border-subtle px-3 py-2 text-sm tabular-nums focus:border-brand focus:outline-none"
						/>
					</div>
				</div>

				<div>
					<label for="quick-cond" class="block text-xs font-semibold text-ink">Kondisi Fisik</label>
					<select
						id="quick-cond"
						name="conditionStatus"
						bind:value={stockCondition}
						class="mt-1 w-full rounded-xl border border-border-subtle bg-surface px-3 py-2 text-sm focus:border-brand focus:outline-none"
					>
						<option value="EXCELLENT">Sangat Baik</option>
						<option value="GOOD">Baik</option>
						<option value="FAIR">Cukup</option>
						<option value="UNDER_MAINTENANCE">Dalam Perbaikan</option>
					</select>
				</div>

				<label class="flex cursor-pointer items-center gap-2.5 text-xs font-semibold text-ink">
					<input
						type="checkbox"
						name="isActive"
						bind:checked={stockIsActive}
						class="h-4 w-4 accent-brand"
					/>
					<span>Status Katalog Aktif (dapat dipinjam publik)</span>
				</label>

				<div class="flex justify-end gap-2.5 pt-2">
					<button
						type="button"
						onclick={() => (stockModalItem = null)}
						class="rounded-full border border-border-subtle px-4 py-2 text-xs font-semibold text-ink"
					>
						Batal
					</button>
					<button
						type="submit"
						disabled={saving}
						class="inline-flex items-center gap-1.5 rounded-full bg-brand px-5 py-2 text-xs font-semibold text-white hover:bg-brand-hover disabled:opacity-60"
					>
						{#if saving}
							<LoaderCircle size={14} strokeWidth={1.75} class="animate-spin" />
							<span>Menyimpan...</span>
						{:else}
							<span>Simpan Perubahan</span>
						{/if}
					</button>
				</div>
			</form>
		</div>
	</div>
{/if}

<!-- MODAL 3: Add Lab Holiday -->
{#if holidayModalOpen}
	<div
		class="fixed inset-0 z-50 flex items-center justify-center bg-slate-dark/50 p-4 backdrop-blur-[1px]"
		role="dialog"
		aria-modal="true"
		aria-labelledby="holiday-modal-title"
	>
		<div class="w-full max-w-md rounded-2xl border border-border-subtle bg-surface p-6 shadow-xl">
			<div class="flex items-center justify-between">
				<h2 id="holiday-modal-title" class="text-lg font-bold text-ink">Tambah Hari Libur Lab</h2>
				<button
					type="button"
					onclick={() => (holidayModalOpen = false)}
					aria-label="Tutup"
					class="rounded-lg p-1 text-ink-muted hover:bg-surface-muted"
				>
					<X size={18} strokeWidth={1.75} />
				</button>
			</div>

			<form
				method="POST"
				action="?/createHoliday"
				{@attach enhance(() => {
					saving = true;
					return async ({ result, update }) => {
						saving = false;
						await update();
						if (result.type === 'success') {
							holidayModalOpen = false;
							await refreshAll();
						}
					};
				})}
				class="mt-5 space-y-4"
			>
				<div>
					<label for="new-holiday-date" class="block text-xs font-semibold text-ink">
						Tanggal Libur (WIB)
					</label>
					<input
						id="new-holiday-date"
						name="holidayDate"
						type="date"
						required
						bind:value={holidayDate}
						class="mt-1 w-full rounded-xl border border-border-subtle px-3.5 py-2.5 text-sm tabular-nums focus:border-brand focus:outline-none"
					/>
				</div>

				<div>
					<label for="new-holiday-name" class="block text-xs font-semibold text-ink">
						Nama Hari Libur / Kegiatan Kampus
					</label>
					<input
						id="new-holiday-name"
						name="name"
						type="text"
						required
						minlength={3}
						bind:value={holidayName}
						placeholder="Contoh: Dies Natalis & Libur Kampus"
						class="mt-1 w-full rounded-xl border border-border-subtle px-3.5 py-2.5 text-sm focus:border-brand focus:outline-none"
					/>
				</div>

				<div class="flex justify-end gap-2.5 pt-2">
					<button
						type="button"
						onclick={() => (holidayModalOpen = false)}
						class="rounded-full border border-border-subtle px-4 py-2 text-xs font-semibold text-ink"
					>
						Batal
					</button>
					<button
						type="submit"
						disabled={saving}
						class="inline-flex items-center gap-1.5 rounded-full bg-slate-dark px-5 py-2 text-xs font-semibold text-white hover:bg-slate-elevated disabled:opacity-60"
					>
						{#if saving}
							<LoaderCircle size={14} strokeWidth={1.75} class="animate-spin" />
							<span>Menyimpan...</span>
						{:else}
							<span>Simpan Hari Libur</span>
						{/if}
					</button>
				</div>
			</form>
		</div>
	</div>
{/if}
