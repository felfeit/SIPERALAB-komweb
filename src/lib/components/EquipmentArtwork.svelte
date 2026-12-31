<script lang="ts">
	import { CATEGORY_LABELS } from '#lib/domain/equipment.ts';
	import type { EquipmentCategory } from '#lib/server/db/schema.ts';
	import CategoryIcon from './CategoryIcon.svelte';

	interface Props {
		name: string;
		sku: string;
		category: EquipmentCategory;
		imageUrl?: string | null;
		variant?: 'card' | 'hero' | 'thumb';
		caption?: string;
	}

	let { name, sku, category, imageUrl = null, variant = 'card', caption }: Props = $props();

	const categoryLabel = $derived(CATEGORY_LABELS[category]);
</script>

{#if imageUrl}
	<div
		class={[
			'relative overflow-hidden bg-[#ECEEF2]',
			variant === 'hero' && 'aspect-16/10 w-full rounded-2xl border border-border-subtle',
			variant === 'card' && 'aspect-16/10 w-full rounded-xl',
			variant === 'thumb' && 'aspect-16/10 w-full rounded-xl'
		]}
	>
		<img src={imageUrl} alt={name} class="h-full w-full object-cover" loading="lazy" />
	</div>
{:else}
	<div
		class={[
			'relative flex flex-col items-center justify-center overflow-hidden bg-linear-to-br from-[#F6F7F9] via-[#EEF0F4] to-[#E5E8EE] text-center',
			variant === 'hero' && 'aspect-16/10 w-full rounded-2xl border border-border-subtle p-8',
			variant === 'card' && 'aspect-16/10 w-full rounded-xl p-5',
			variant === 'thumb' && 'aspect-16/10 w-full rounded-xl p-3'
		]}
	>
		<!-- Subtle architectural grid backdrop -->
		<div
			class="pointer-events-none absolute inset-0 opacity-35"
			style="background-image: radial-gradient(#9ca3af 1px, transparent 1px); background-size: 16px 16px;"
		></div>

		<div
			class={[
				'relative flex items-center justify-center rounded-2xl border border-border-subtle bg-surface text-slate-dark shadow-xs',
				variant === 'hero' && 'h-24 w-24',
				variant === 'card' && 'h-16 w-16',
				variant === 'thumb' && 'h-10 w-10 rounded-xl'
			]}
		>
			<CategoryIcon
				{category}
				size={variant === 'hero' ? 42 : variant === 'card' ? 28 : 20}
				strokeWidth={1.75}
			/>
		</div>

		{#if variant !== 'thumb'}
			<div class="relative mt-4 flex flex-col items-center gap-1">
				<span
					class="rounded-full border border-border-subtle bg-surface/90 px-2.5 py-0.5 text-[11px] font-semibold tracking-wide text-ink-muted tabular-nums"
				>
					{sku}
				</span>
				{#if variant === 'hero'}
					<span class="mt-1 text-sm font-medium text-ink-muted">
						{caption ?? categoryLabel}
					</span>
				{/if}
			</div>
		{:else if caption}
			<span class="relative mt-2 line-clamp-1 text-[11px] font-medium text-ink-muted">
				{caption}
			</span>
		{/if}
	</div>
{/if}
