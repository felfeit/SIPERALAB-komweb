<script lang="ts">
	import { getAvailabilityBadge } from '#lib/domain/equipment.ts';

	interface Props {
		availableUnits: number;
		labelOverride?: string;
	}

	let { availableUnits, labelOverride }: Props = $props();

	const badge = $derived(getAvailabilityBadge(availableUnits));
	const displayLabel = $derived(labelOverride ?? badge.label);
</script>

<span
	class={[
		'inline-flex items-center rounded-full px-3 py-1 text-xs font-semibold tabular-nums',
		badge.status === 'available' && 'bg-status-success-bg text-status-success-text',
		badge.status === 'limited' && 'bg-status-warning-bg text-status-warning-text',
		badge.status === 'full' && 'bg-status-danger-bg text-status-danger-text'
	]}
>
	{displayLabel}
</span>
