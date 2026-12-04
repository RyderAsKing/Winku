<script lang="ts">
	// The mustache and beard (SPEC §4, Appearance) on the pill's end. Put it inside a positioned box
	// the size of the pill: the beard hugs the pill's lower curve and hangs a little below it, the
	// mustache sits under the eyes. SVG only, no timer or animation of its own.
	import { type BeardId, DEFAULT_HAIR_COLOUR, hairInk, type MustacheId } from "../appearance.ts";
	import { beardShapes, FACE_VIEW, mustacheShapes } from "./addons.ts";

	let {
		mustache,
		beard,
		pillW,
		pillH,
		mustacheColour = DEFAULT_HAIR_COLOUR,
		beardColour = DEFAULT_HAIR_COLOUR,
	}: { mustache: MustacheId; beard: BeardId; pillW: number; pillH: number; mustacheColour?: string; beardColour?: string } = $props();

	const uid = $props.id();
	const scale = $derived(pillW / FACE_VIEW.w);
	const parts = $derived([
		{ id: "beard", art: beardShapes(beard), ink: hairInk(beardColour) },
		{ id: "mustache", art: mustacheShapes(mustache), ink: hairInk(mustacheColour) },
	]);
</script>

{#if mustache !== "none" || beard !== "none"}
	<svg
		class="face-parts"
		viewBox="0 0 {FACE_VIEW.w} {FACE_VIEW.h}"
		width={pillW}
		height={FACE_VIEW.h * scale}
		style:top="{pillH - FACE_VIEW.pill * scale}px"
		aria-hidden="true"
	>
		<defs>
			{#each parts as p (p.id)}
				<linearGradient id="{uid}-{p.id}" gradientUnits="userSpaceOnUse" x1="0" y1="30" x2="0" y2={FACE_VIEW.h}>
					<stop offset="0" stop-color={p.ink.hi} />
					<stop offset="1" stop-color={p.ink.lo} />
				</linearGradient>
			{/each}
		</defs>
		{#each parts as p (p.id)}
			<g opacity={p.art.soft ? 0.42 : 1}>
				{#each p.art.fills as d}
					<path {d} fill="url(#{uid}-{p.id})" stroke={p.art.soft ? "none" : p.ink.edge} stroke-width="0.5" stroke-linejoin="round" />
				{/each}
				{#each p.art.strands as d}
					<path {d} fill="none" stroke={p.ink.strand} stroke-width="0.7" stroke-linecap="round" opacity="0.7" />
				{/each}
				{#each p.art.shines as d}
					<path {d} fill="none" stroke="#fff" stroke-width="0.9" stroke-linecap="round" opacity={p.ink.shine} />
				{/each}
			</g>
		{/each}
	</svg>
{/if}

<style>
	.face-parts {
		position: absolute;
		left: 0;
		display: block;
		overflow: visible;
		pointer-events: none;
		z-index: 2;
	}
</style>
