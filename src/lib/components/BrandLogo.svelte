<script lang="ts">
	interface Props {
		variant?: 'default' | 'white';
		size?: 'sm' | 'md' | 'lg';
		iconOnly?: boolean;
		class?: string;
	}

	let {
		variant = 'default',
		size = 'md',
		iconOnly = false,
		class: className = ''
	}: Props = $props();

	const sizeConfig = {
		sm: { icon: 'h-6 w-8', text: 'text-lg', gap: 'gap-2' },
		md: { icon: 'h-8 w-10', text: 'text-2xl', gap: 'gap-2.5' },
		lg: { icon: 'h-10 w-13', text: 'text-3xl', gap: 'gap-3' }
	} as const;

	const currentSize = $derived(sizeConfig[size]);
	const primaryColor = $derived(variant === 'white' ? 'text-white' : 'text-slate-dark');
	const accentColor = $derived(variant === 'white' ? 'text-white' : 'text-brand');
</script>

<span
	class="inline-flex items-center select-none {currentSize.gap} {className}"
	aria-label="SiPeraLab"
>
	<svg
		viewBox="4 3 40 30"
		fill="none"
		xmlns="http://www.w3.org/2000/svg"
		class="shrink-0 {currentSize.icon}"
		aria-hidden="true"
	>
		<g
			transform="rotate(-45 24 18)"
			stroke-width="4.4"
			stroke-linecap="round"
			stroke-linejoin="round"
		>
			<!-- Link Kiri (Orange / White) -->
			<path d="M 16 6 H 15 A 8 8 0 0 0 15 22 H 33" class="stroke-current {accentColor}" />
			<!-- Link Kanan (Charcoal Slate / White) -->
			<path d="M 32 30 H 33 A 8 8 0 0 0 33 14 H 15" class="stroke-current {primaryColor}" />
		</g>
	</svg>

	{#if !iconOnly}
		<span class="font-display leading-none font-bold tracking-tight {currentSize.text}">
			<span class={primaryColor}>SiPera</span><span class={accentColor}>Lab</span>
		</span>
	{/if}
</span>
