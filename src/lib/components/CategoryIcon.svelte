<script lang="ts">
	import { Camera, Cpu, Gauge, Laptop, Mic, SlidersHorizontal } from 'lucide-svelte';
	import type { EquipmentCategory } from '#lib/server/db/schema.ts';

	interface Props {
		category: EquipmentCategory;
		size?: number;
		strokeWidth?: number;
		class?: string;
	}

	let { category, size = 20, strokeWidth = 1.75, class: className = '' }: Props = $props();
</script>

{#if category === 'COMPUTING_LAPTOP'}
	<Laptop {size} {strokeWidth} class={className} />
{:else if category === 'CAMERA_MULTIMEDIA'}
	<Camera {size} {strokeWidth} class={className} />
{:else if category === 'AUDIO_VISUAL'}
	<Mic {size} {strokeWidth} class={className} />
{:else if category === 'NETWORKING_IOT'}
	<Cpu {size} {strokeWidth} class={className} />
{:else if category === 'STUDIO_ACCESSORIES'}
	<SlidersHorizontal {size} {strokeWidth} class={className} />
{:else}
	<Gauge {size} {strokeWidth} class={className} />
{/if}
