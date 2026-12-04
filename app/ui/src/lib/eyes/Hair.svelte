<script lang="ts">
	// Hair (SPEC §4, Appearance). Put it inside a positioned box the size of the pill: the hair box
	// is laid over it in pill units, reaching above the pill and, for long styles, down both sides
	// and past its bottom edge. The back hair is drawn behind the pill and the rest in front, so it
	// frames the face. `open` (the bar is open, growing past one side of the eyes): the back hair
	// is drawn over the bar too, except over the eyes' own pill-sized box, so the locks frame the
	// eyes on both sides. The surrounding stacking context must let z-index -1 sit behind the pill.
	// SVG only, no timer or animation of its own.
	import { DEFAULT_HAIR_COLOUR, type HairId, hairInk } from "../appearance.ts";
	import { HAIR_BOX, HAIR_VIEW, hairShapes } from "./addons.ts";

	let { kind, pillW, colour = DEFAULT_HAIR_COLOUR, open = false }: { kind: HairId; pillW: number; colour?: string; open?: boolean } = $props();

	const uid = $props.id();
	const shapes = $derived(hairShapes(kind));
	const scale = $derived(pillW / HAIR_VIEW.w);
	// One colour makes the whole look: a gradient lighter on top, a deeper shade behind, darker
	// strands and a soft sheen.
	const ink = $derived(hairInk(colour));
	const box = $derived({ width: HAIR_BOX.w * scale, height: HAIR_BOX.h * scale, left: HAIR_BOX.x * scale, top: -HAIR_VIEW.top * scale });
</script>

{#snippet layer(which: "back" | "front", z: number)}
	<svg
		class="hair"
		viewBox="{HAIR_BOX.x} 0 {HAIR_BOX.w} {HAIR_BOX.h}"
		width={box.width}
		height={box.height}
		style:left="{box.left}px"
		style:top="{box.top}px"
		style:z-index={z}
		aria-hidden="true"
	>
		<defs>
			<!-- In the box's own units, so every curl and lock shares one light from above. -->
			<linearGradient id="{uid}-{which}" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="0" y2={HAIR_BOX.h}>
				<stop offset="0" stop-color={ink.hi} />
				<stop offset="0.45" stop-color={ink.lo} />
				<stop offset="1" stop-color={ink.shade} />
			</linearGradient>
			{#if which === "back" && open}
				<!-- Over the open bar, but never over the eyes' box: there the back hair stays behind. -->
				<mask id="{uid}-face" maskUnits="userSpaceOnUse" x={HAIR_BOX.x} y="0" width={HAIR_BOX.w} height={HAIR_BOX.h}>
					<rect x={HAIR_BOX.x} y="0" width={HAIR_BOX.w} height={HAIR_BOX.h} fill="#fff" />
					<rect x="0" y={HAIR_VIEW.top} width={HAIR_VIEW.w} height={HAIR_VIEW.pill} rx={HAIR_VIEW.pill / 2} fill="#000" />
				</mask>
			{/if}
		</defs>
		{#if which === "back"}
			<g mask={open ? `url(#${uid}-face)` : undefined}>
				{#each shapes.back as d}
					<path {d} fill="url(#{uid}-back)" stroke={ink.edge} stroke-width="0.4" stroke-linejoin="round" />
				{/each}
			</g>
		{:else}
			{#each shapes.fills as d}
				<path {d} fill="url(#{uid}-front)" stroke={shapes.outline === false ? "none" : ink.edge} stroke-width="0.5" stroke-linejoin="round" />
			{/each}
			{#each shapes.strands as d}
				<path {d} fill="none" stroke={ink.strand} stroke-width="0.8" stroke-linecap="round" opacity="0.7" />
			{/each}
			{#if shapes.tie}
				<path d={shapes.tie.path} fill="#ff8aa8" stroke="rgb(130 35 65 / 0.3)" stroke-width="0.4" stroke-linejoin="round" />
				<path d={shapes.tie.highlight} fill="none" stroke="#fff" stroke-width="0.7" stroke-linecap="round" opacity="0.5" />
			{/if}
			{#each shapes.ties ?? [] as d}
				<path {d} fill="#ff8aa8" stroke="rgb(130 35 65 / 0.3)" stroke-width="0.4" stroke-linejoin="round" />
			{/each}
			{#each shapes.shines as d}
				<path {d} fill="none" stroke="#fff" stroke-width="1.1" stroke-linecap="round" opacity={ink.shine} />
			{/each}
		{/if}
	</svg>
{/snippet}

{#if kind !== "none"}
	{#if shapes.back.length > 0}
		{@render layer("back", open ? 2 : -1)}
	{/if}
	{@render layer("front", 2)}
{/if}

<style>
	.hair {
		position: absolute;
		display: block;
		overflow: visible;
		pointer-events: none;
	}
</style>
