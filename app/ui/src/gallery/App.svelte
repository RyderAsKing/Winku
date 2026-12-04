<script lang="ts">
	// Dev-only gallery (served by `vite`, not part of the build): every eye state, thinking-level
	// tint and lid level at pill size, for design review and screenshots. `?animate=1` turns on
	// the loops (listening pulse, speaking bounce).
	import type { ThinkingLevel } from "../../../../engine/src/protocol.ts";
	import Eyes from "../lib/eyes/Eyes.svelte";
	import Player from "./Player.svelte";
	import FaceParts from "../lib/eyes/FaceParts.svelte";
	import Hair from "../lib/eyes/Hair.svelte";
	import { faceState } from "../lib/appearance.svelte.ts";
	import { type EyeState, lidFor, TINTS } from "../lib/eyes/look.ts";
	import {
		BEARD_IDS,
		BEARD_LABELS,
		beardOf,
		BROW_IDS,
		BROW_LABELS,
		browsOf,
		DEFAULT_HAIR_COLOUR,
		hairOf,
		HAIR_COLOURS,
		isHexColour,
		lashesOf,
		EYE_COLOUR_LABELS,
		HAIR_IDS,
		HAIR_LABELS,
		LASH_IDS,
		LASH_LABELS,
		MUSTACHE_IDS,
		MUSTACHE_LABELS,
		mustacheOf,
		type BeardId,
		type BrowId,
		type HairId,
		type LashId,
		type MustacheId,
		FIXED_COLOURS,
		THEME_IDS,
		THEMES,
		themeStyle,
		type ThemeId,
	} from "../lib/appearance.ts";
	import { beardBelow, hairAbove, hairReach } from "../lib/eyes/addons.ts";
	import "../lib/theme.css";

	const animate = new URLSearchParams(location.search).has("animate");

	const STATES: { state: EyeState; label: string }[] = [
		{ state: "idle", label: "Idle" },
		{ state: "listening", label: "Listening" },
		{ state: "thinking", label: "Thinking" },
		{ state: "speaking", label: "Speaking" },
		{ state: "happy", label: "Happy" },
		{ state: "hearts", label: "Hearts" },
		{ state: "sad", label: "Sad (mood)" },
		{ state: "surprised", label: "Surprised (mood)" },
		{ state: "pondering", label: "Pondering (mood)" },
		{ state: "curious", label: "Curious (mood)" },
		{ state: "confused", label: "Confused (mood)" },
		{ state: "proud", label: "Proud (mood)" },
		{ state: "excited", label: "Excited (mood)" },
		{ state: "annoyed", label: "Annoyed (mood)" },
		{ state: "embarrassed", label: "Embarrassed (mood)" },
		{ state: "bored", label: "Bored (mood)" },
		{ state: "wink", label: "Wink (mood)" },
		{ state: "angry", label: "Angry (mood)" },
		{ state: "scared", label: "Scared (mood)" },
		{ state: "disgusted", label: "Disgusted (mood)" },
		{ state: "sorry", label: "Sorry (mood)" },
		{ state: "grateful", label: "Grateful (mood)" },
		{ state: "calm", label: "Calm (mood)" },
		{ state: "laughing", label: "Laughing (mood)" },
		{ state: "amazed", label: "Amazed (mood)" },
		{ state: "determined", label: "Determined (mood)" },
		{ state: "nervous", label: "Nervous (mood)" },
		{ state: "sympathetic", label: "Sympathetic (mood)" },
		{ state: "disappointed", label: "Disappointed (mood)" },
		{ state: "frustrated", label: "Frustrated (mood)" },
		{ state: "dizzy", label: "Dizzy (for the toss) (mood)" },
		{ state: "sleepy", label: "Sleepy (mood)" },
		{ state: "squint", label: "Squint (idle micro-emotion)" },
		{ state: "error", label: "Error" },
		{ state: "cleared", label: "Cleared" },
		{ state: "rattled", label: "Rattled (shake 0.15–0.4)" },
		{ state: "reeling", label: "Reeling (shake 0.4–0.7)" },
		{ state: "overloaded", label: "Overloaded (shake over 0.7)" },
		{ state: "dazed", label: "Dazed (after a big puff)" },
		{ state: "relieved", label: "Relieved (after the puff)" },
		{ state: "relievedSweat", label: "Relieved + sweat (after a hard shake)" },
		{ state: "sleeping", label: "Sleeping" },
		{ state: "drawing", label: "Drawing" },
	];
	const LEVELS = Object.keys(TINTS) as ThinkingLevel[];
	const CONTEXT = [0, 20, 50, 80, 100];

	// Add-ons: one pick for every tile below (?lashes=feminine&brows=natural&hair=bun also sets it).
	const params = new URLSearchParams(location.search);
	let lashes = $state<LashId>(lashesOf(params.get("lashes")));
	let brows = $state<BrowId>(browsOf(params.get("brows")));
	let hair = $state<HairId>(hairOf(params.get("hair")));
	let mustache = $state<MustacheId>(mustacheOf(params.get("mustache")));
	let beard = $state<BeardId>(beardOf(params.get("beard")));
	const hexParam = `#${params.get("hairhex") ?? ""}`;
	let hairColour = $state(isHexColour(hexParam) ? hexParam.toUpperCase() : DEFAULT_HAIR_COLOUR);
	// Eyes drawn without their own props read the page's own choice.
	$effect(() => {
		faceState.lashes = lashes;
		faceState.brows = brows;
		faceState.hair = hair;
		faceState.mustache = mustache;
		faceState.beard = beard;
		faceState.hairColour = hairColour;
	});
</script>

{#snippet face(state: EyeState, tint: string, lid: number, label: string, theme?: ThemeId)}
	<figure>
		<div class="pill">
			<Eyes expression={state} {tint} {lid} eyeSize={30} spacing={40} {animate} {theme} {lashes} {brows} />
			<Hair kind={hair} pillW={140} colour={hairColour} />
			<FaceParts {mustache} {beard} pillW={140} pillH={84} mustacheColour={hairColour} beardColour={hairColour} />
		</div>
		<figcaption>{label}</figcaption>
	</figure>
{/snippet}

<main>
	<h1>Winku eyes</h1>

	<section class="addons">
		<h2>Add-ons (apply to every tile below)</h2>
		<div class="picks" role="radiogroup" aria-label="Eyelashes">
			<span>Eyelashes</span>
			{#each LASH_IDS as id (id)}
				<button type="button" role="radio" aria-checked={lashes === id} class:on={lashes === id} onclick={() => (lashes = id)}>{LASH_LABELS[id]}</button>
			{/each}
		</div>
		<div class="picks" role="radiogroup" aria-label="Eyebrows">
			<span>Eyebrows</span>
			{#each BROW_IDS as id (id)}
				<button type="button" role="radio" aria-checked={brows === id} class:on={brows === id} onclick={() => (brows = id)}>{BROW_LABELS[id]}</button>
			{/each}
		</div>
		<div class="picks" role="radiogroup" aria-label="Hair">
			<span>Hair</span>
			{#each HAIR_IDS as id (id)}
				<button type="button" role="radio" aria-checked={hair === id} class:on={hair === id} onclick={() => (hair = id)}>{HAIR_LABELS[id]}</button>
			{/each}
		</div>
		<div class="picks" role="radiogroup" aria-label="Mustache">
			<span>Mustache</span>
			{#each MUSTACHE_IDS as id (id)}
				<button type="button" role="radio" aria-checked={mustache === id} class:on={mustache === id} onclick={() => (mustache = id)}>{MUSTACHE_LABELS[id]}</button>
			{/each}
		</div>
		<div class="picks" role="radiogroup" aria-label="Beard">
			<span>Beard</span>
			{#each BEARD_IDS as id (id)}
				<button type="button" role="radio" aria-checked={beard === id} class:on={beard === id} onclick={() => (beard = id)}>{BEARD_LABELS[id]}</button>
			{/each}
		</div>
		<div class="picks" role="radiogroup" aria-label="Hair colour">
			<span>Colour</span>
			{#each HAIR_COLOURS as c (c.hex)}
				<button type="button" role="radio" aria-checked={hairColour === c.hex} class:on={hairColour === c.hex} onclick={() => (hairColour = c.hex)}>{c.label}</button>
			{/each}
		</div>
	</section>

	<section class="styles" data-shot="appearance">
		<h2>Appearance styles, on Midnight and Snow (each part alone, in the chosen colour)</h2>
		{#each [{ label: "Hair", ids: HAIR_IDS.filter((id) => id !== "none"), names: HAIR_LABELS as Record<string, string>, part: "hair" }, { label: "Mustache", ids: MUSTACHE_IDS.filter((id) => id !== "none"), names: MUSTACHE_LABELS as Record<string, string>, part: "mustache" }, { label: "Beard", ids: BEARD_IDS.filter((id) => id !== "none"), names: BEARD_LABELS as Record<string, string>, part: "beard" }] as row (row.label)}
			<div class="grid" data-shot={row.part}>
				{#each ["midnight", "snow"] as const as t (t)}
					{#each row.ids as id (id)}
						<figure style={themeStyle(t, true)} class="tile">
							<div class="pill" style:margin-top="{hairAbove(140) + 6}px" style:margin-bottom="{Math.max(beardBelow(140), row.part === "hair" ? hairReach(id as HairId, 140).down - 84 : 0)}px">
								<Eyes expression="idle" tint={TINTS.medium} lid={0} eyeSize={30} spacing={40} theme={t} {lashes} {brows} />
								<Hair kind={row.part === "hair" ? (id as HairId) : "none"} pillW={140} colour={hairColour} />
								<FaceParts mustache={row.part === "mustache" ? (id as MustacheId) : "none"} beard={row.part === "beard" ? (id as BeardId) : "none"} pillW={140} pillH={84} mustacheColour={hairColour} beardColour={hairColour} />
							</div>
							<figcaption>{row.names[id]} · {THEMES[t].label}</figcaption>
						</figure>
					{/each}
				{/each}
			</div>
		{/each}
	</section>

	<section>
		<h2>Sequence player (the real controller; see docs/EYES.md)</h2>
		<Player />
	</section>

	<section>
		<h2>States</h2>
		<div class="grid">
			{#each STATES as s (s.state)}
				{@render face(s.state, TINTS.medium, 0, s.label)}
			{/each}
		</div>
	</section>

	<section>
		<h2>Resting tint by thinking level</h2>
		<div class="grid">
			{#each LEVELS as level (level)}
				{@render face("idle", TINTS[level], 0, level)}
			{/each}
		</div>
	</section>

	<section>
		<h2>Themes × eye colours (one row per theme; text samples show the contrast)</h2>
		{#each THEME_IDS as id (id)}
			<div class="theme-row" style={themeStyle(id)}>
				<h3>{THEMES[id].label}{THEMES[id].light ? " (light)" : ""}</h3>
				<p class="sample"><span>Text</span> <span class="m">muted</span> <span class="f">faint</span> <span class="a">accent</span> <span class="e">error</span></p>
				<div class="grid">
					{@render face("idle", TINTS.medium, 0, EYE_COLOUR_LABELS.level, id)}
					{#each Object.entries(FIXED_COLOURS) as [name, hex] (name)}
						{@render face("idle", hex, 0, EYE_COLOUR_LABELS[name as keyof typeof EYE_COLOUR_LABELS], id)}
					{/each}
					{@render face("listening", TINTS.medium, 0, "Listening", id)}
					{@render face("thinking", TINTS.medium, 0, "Thinking", id)}
					{@render face("error", TINTS.medium, 0, "Error", id)}
				</div>
			</div>
		{/each}
	</section>

	<section>
		<h2>Lids by context fullness</h2>
		<div class="grid">
			{#each CONTEXT as percent (percent)}
				{@render face("idle", TINTS.medium, lidFor(percent), `${percent}% ctx`)}
			{/each}
		</div>
	</section>
</main>

<style>
	:global(body) {
		background: var(--panel);
		overflow-y: auto;
	}
	main {
		padding: 28px 32px 40px;
	}
	h1 {
		margin: 0 0 8px;
		font-size: 20px;
		font-weight: 600;
	}
	section {
		padding: 18px 0;
		border-top: 1px solid var(--line);
	}
	h2 {
		margin: 0 0 14px;
		font-size: 13px;
		font-weight: 600;
		color: var(--muted);
		text-transform: uppercase;
		letter-spacing: 0.06em;
	}
	.grid {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(150px, 1fr));
		gap: 18px 14px;
	}
	.styles .grid {
		margin-bottom: 18px;
	}
	.tile {
		padding: 8px 4px 10px;
		border-radius: 12px;
		background: var(--panel);
		color: var(--text);
	}
	.theme-row {
		margin: 0 -12px 14px;
		padding: 12px;
		border-radius: 14px;
		background: var(--panel);
		color: var(--text);
	}
	.theme-row h3 {
		margin: 0 0 6px;
		font-size: 14px;
	}
	.sample {
		margin: 0 0 12px;
		font-size: 13px;
	}
	.sample .m {
		color: var(--muted);
	}
	.sample .f {
		color: var(--faint);
	}
	.sample .a {
		color: var(--accent);
	}
	.sample .e {
		color: var(--error);
	}
	.picks {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 8px;
		margin-bottom: 8px;
	}
	.picks span {
		width: 80px;
		font-size: 13px;
		color: var(--muted);
	}
	.picks button {
		padding: 5px 12px;
		border: 1px solid var(--line-strong);
		border-radius: 999px;
		background: transparent;
		color: var(--text);
		font: inherit;
		font-size: 13px;
		cursor: pointer;
	}
	.picks button.on {
		background: var(--accent);
		border-color: var(--accent);
		color: var(--on-accent);
	}
	figure {
		/* Its own stacking context, so the back hair sits behind the pill, not behind the tile. */
		isolation: isolate;
		display: grid;
		justify-items: center;
		gap: 8px;
		margin: 0;
	}
	.pill {
		position: relative;
		margin-top: 40px;
		display: grid;
		place-items: center;
		width: 140px;
		height: 84px;
		border: 1px solid var(--line);
		border-radius: 999px;
		background: radial-gradient(ellipse 72% 72% at 50% 28%, var(--face-hi), var(--face-lo));
	}
	figcaption {
		font-size: 12px;
		color: var(--muted);
	}
</style>
