<script lang="ts">
	// Settings > Appearance (SPEC §4): Hair (head hair, mustache, beard), Eyes (eye colour, lashes,
	// brows) and Face (room for the face's shape, nose and mouth, which come later), under one
	// preview of the pill on the chosen theme that shows each pick at once. Every part has its own
	// colour. The preview is a still pill (nothing animates here).
	import {
		type Appearance,
		BEARD_IDS,
		BEARD_LABELS,
		BROW_IDS,
		BROW_LABELS,
		customColourOf,
		EYE_COLOUR_IDS,
		EYE_COLOUR_LABELS,
		type EyeColourId,
		FIXED_COLOURS,
		HAIR_COLOURS,
		HAIR_IDS,
		HAIR_LABELS,
		isHexColour,
		LASH_IDS,
		LASH_LABELS,
		MUSTACHE_IDS,
		MUSTACHE_LABELS,
		partColours,
		restingTint,
		themeOf,
		themeStyle,
	} from "../appearance.ts";
	import type { Settings } from "../settings.ts";
	import { SIZES } from "../../main/stage.ts";
	import { beardBelow, hairAbove, hairReach } from "./addons.ts";
	import Eyes from "./Eyes.svelte";
	import FaceParts from "./FaceParts.svelte";
	import Hair from "./Hair.svelte";

	let {
		eyes,
		appearance,
		oneyes,
		onchange,
		tab = $bindable("hair"),
	}: {
		eyes: Settings["eyes"];
		appearance: Appearance;
		oneyes: (patch: Partial<Settings["eyes"]>) => void;
		onchange: (patch: Partial<Appearance>) => void;
		tab?: "hair" | "eyes" | "face";
	} = $props();

	/** The pill at the size chosen in Settings > Eyes > Size, as it is on screen. */
	const d = $derived(SIZES[eyes.size] ?? SIZES.small);
	const TABS = [
		{ id: "hair", label: "Hair" },
		{ id: "eyes", label: "Eyes" },
		{ id: "face", label: "Face" },
	] as const;

	const theme = $derived(themeOf(eyes.theme));
	const inks = $derived(partColours(appearance, theme));
	const tint = $derived(restingTint("medium", eyes.eyeColour, eyes.customColour));
	const customValue = $derived(customColourOf(eyes.customColour));
	const swatch = (id: Exclude<EyeColourId, "level" | "custom">) => FIXED_COLOURS[id];
	/** The automatic lash and brow colour on this theme, for the Auto chip. */
	const autoInk = $derived(partColours({ ...appearance, lashColour: null, browColour: null }, theme).lashes);
</script>

{#snippet styles<T extends string>(title: string, ids: readonly T[], labels: Record<T, string>, value: T, pick: (id: T) => void)}
	{@const labelId = `${title.toLowerCase()}-style`}
	<div class="block">
		<span class="title" id={labelId}>{title}</span>
		<div class="swatches" role="radiogroup" aria-labelledby={labelId}>
			{#each ids as id (id)}
				<button type="button" role="radio" aria-checked={value === id} class="chipbtn text" class:on={value === id} onclick={() => pick(id)}>{labels[id]}</button>
			{/each}
		</div>
	</div>
{/snippet}

<!-- A colour row: the swatches, an optional "follow" chip for null (`follow` names it), and a picker. -->
{#snippet colours(title: string, value: string | null, shown: string, pick: (hex: string | null) => void, follow: { label: string; colour: string } | null)}
	{@const labelId = `${title.toLowerCase().replace(/\s+/g, "-")}-colour`}
	<div class="colour-row">
		<span class="sub" id={labelId}>{title} colour</span>
		<div class="swatches" role="radiogroup" aria-labelledby={labelId}>
			{#if follow}
				<button type="button" role="radio" aria-checked={value === null} class="chipbtn" class:on={value === null} onclick={() => pick(null)}>
					<span class="chip" style:background={follow.colour}></span>
					{follow.label}
				</button>
			{/if}
			{#each HAIR_COLOURS as c (c.hex)}
				<button type="button" role="radio" aria-checked={value === c.hex} aria-label={c.label} title={c.label} class="dot-btn" class:on={value === c.hex} onclick={() => pick(c.hex)}>
					<span class="chip" style:background={c.hex}></span>
				</button>
			{/each}
			<label class="chipbtn" class:on={value !== null && !HAIR_COLOURS.some((c) => c.hex === value)}>
				<input type="color" aria-label="Custom {title.toLowerCase()} colour" value={shown.toLowerCase()} oninput={(e) => isHexColour(e.currentTarget.value) && pick(e.currentTarget.value.toUpperCase())} />
				Custom
			</label>
		</div>
	</div>
{/snippet}

<div class="appearance">
	<!-- The chosen theme on the preview only: the Settings page itself follows the OS scheme. -->
	<div class="preview" style={themeStyle(theme, true)} style:padding-top="{hairAbove(d.pillW)}px" style:padding-bottom="{Math.max(beardBelow(d.pillW), hairReach(appearance.hair, d.pillW).down - d.pillH)}px">
		<div class="pill" role="img" aria-label="Preview of Winku with the chosen hair, eyes and face" style:width="{d.pillW}px" style:height="{d.pillH}px">
			<Eyes expression="idle" {tint} eyeSize={d.eye} spacing={d.spacing} {theme} lashes={appearance.lashes} brows={appearance.brows} lashColour={appearance.lashColour} browColour={appearance.browColour} />
			<Hair kind={appearance.hair} pillW={d.pillW} colour={inks.hair} />
			<FaceParts mustache={appearance.mustache} beard={appearance.beard} pillW={d.pillW} pillH={d.pillH} mustacheColour={inks.mustache} beardColour={inks.beard} />
		</div>
	</div>

	<div class="tabs" role="tablist" aria-label="Appearance">
		{#each TABS as t (t.id)}
			<button type="button" role="tab" id="appearance-tab-{t.id}" aria-selected={tab === t.id} aria-controls="appearance-panel" class:on={tab === t.id} onclick={() => (tab = t.id)}>{t.label}</button>
		{/each}
	</div>

	<div class="panel" role="tabpanel" id="appearance-panel" aria-labelledby="appearance-tab-{tab}">
		{#if tab === "hair"}
			{@render styles("Hair", HAIR_IDS, HAIR_LABELS, appearance.hair, (hair) => onchange({ hair }))}
			{@render colours("Hair", appearance.hairColour, appearance.hairColour, (hex) => onchange({ hairColour: hex ?? appearance.hairColour }), null)}
			{@render styles("Mustache", MUSTACHE_IDS, MUSTACHE_LABELS, appearance.mustache, (mustache) => onchange({ mustache }))}
			{#if appearance.mustache !== "none"}
				{@render colours("Mustache", appearance.mustacheColour, inks.mustache, (hex) => onchange({ mustacheColour: hex }), { label: "Same as hair", colour: appearance.hairColour })}
			{/if}
			{@render styles("Beard", BEARD_IDS, BEARD_LABELS, appearance.beard, (beard) => onchange({ beard }))}
			{#if appearance.beard !== "none"}
				{@render colours("Beard", appearance.beardColour, inks.beard, (hex) => onchange({ beardColour: hex }), { label: "Same as hair", colour: appearance.hairColour })}
			{/if}
		{:else if tab === "eyes"}
			<div class="block">
				<span class="title" id="colour-label">Eye colour</span>
				<div class="swatches" role="radiogroup" aria-labelledby="colour-label">
					<button type="button" role="radio" aria-checked={eyes.eyeColour === "level"} class="chipbtn" class:on={eyes.eyeColour === "level"} onclick={() => oneyes({ eyeColour: "level" })}>
						<span class="chip rainbow"></span>
						{EYE_COLOUR_LABELS.level}
					</button>
					{#each EYE_COLOUR_IDS.filter((id) => id !== "level" && id !== "custom") as id (id)}
						<button type="button" role="radio" aria-checked={eyes.eyeColour === id} class="chipbtn" class:on={eyes.eyeColour === id} onclick={() => oneyes({ eyeColour: id })}>
							<span class="chip" style:background={swatch(id as Exclude<EyeColourId, "level" | "custom">)}></span>
							{EYE_COLOUR_LABELS[id]}
						</button>
					{/each}
					<label class="chipbtn" class:on={eyes.eyeColour === "custom"}>
						<input type="color" aria-label="Custom eye colour" value={customValue.toLowerCase()} oninput={(e) => oneyes({ eyeColour: "custom", customColour: customColourOf(e.currentTarget.value) })} />
						Custom
					</label>
				</div>
				<p class="note">Listening, thinking, error and the other state colours stay as they are; this sets the resting colour.</p>
			</div>
			{@render styles("Eyelashes", LASH_IDS, LASH_LABELS, appearance.lashes, (lashes) => onchange({ lashes }))}
			{#if appearance.lashes !== "none"}
				{@render colours("Eyelash", appearance.lashColour, inks.lashes, (hex) => onchange({ lashColour: hex }), { label: "Auto", colour: autoInk })}
			{/if}
			{@render styles("Eyebrows", BROW_IDS, BROW_LABELS, appearance.brows, (brows) => onchange({ brows }))}
			{#if appearance.brows !== "none"}
				{@render colours("Eyebrow", appearance.browColour, inks.brows, (hex) => onchange({ browColour: hex }), { label: "Auto", colour: autoInk })}
			{/if}
		{:else}
			<div class="soon">
				<span class="title">Face shape, nose and mouth</span>
				<p class="note">Coming next: the pill itself becomes Winku's face, with a shape, a nose and a mouth you can pick here, each in its own colour.</p>
			</div>
		{/if}
	</div>
</div>

<style>
	.appearance {
		display: grid;
		gap: 14px;
		padding: 16px;
	}
	.preview {
		/* Its own stacking context, so the back hair sits behind the pill, not behind this panel. */
		isolation: isolate;
		display: flex;
		justify-content: center;
	}
	.pill {
		position: relative;
		display: grid;
		place-items: center;
		border-radius: 999px;
		background: radial-gradient(ellipse 72% 72% at 50% 28%, var(--face-hi), var(--face-lo));
		box-shadow: inset 0 0 0 1px var(--rim);
	}
	.tabs {
		display: flex;
		gap: 4px;
		padding: 3px;
		border-radius: 999px;
		background: rgb(var(--ink) / 0.06);
		justify-self: start;
	}
	.tabs button {
		height: 30px;
		padding: 0 16px;
		border: 0;
		border-radius: 999px;
		background: none;
		color: var(--muted);
		font: inherit;
		font-size: 12.5px;
		font-weight: 600;
		cursor: pointer;
	}
	.tabs button.on {
		background: var(--panel-raised);
		color: var(--text);
		box-shadow: 0 0 0 1px var(--line-strong);
	}
	.panel {
		display: grid;
		gap: 14px;
	}
	.block,
	.colour-row,
	.soon {
		display: grid;
		gap: 8px;
	}
	.colour-row {
		margin-top: -4px;
		padding-left: 12px;
		border-left: 2px solid var(--line);
	}
	.title {
		font-size: 13px;
		font-weight: 600;
	}
	.sub {
		font-size: 12px;
		color: var(--muted);
	}
	.swatches {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 8px;
	}
	.chipbtn {
		display: inline-flex;
		align-items: center;
		gap: 8px;
		height: 32px;
		padding: 0 12px 0 6px;
		border-radius: 999px;
		border: 1px solid var(--line-strong);
		background: rgb(var(--ink) / 0.04);
		color: var(--text);
		font-size: 12.5px;
		cursor: pointer;
	}
	.chipbtn.text {
		padding: 0 13px;
	}
	.chipbtn.on,
	.dot-btn.on {
		border-color: var(--accent);
		box-shadow: 0 0 0 1px var(--accent);
	}
	.dot-btn {
		display: grid;
		place-items: center;
		width: 32px;
		height: 32px;
		padding: 0;
		border-radius: 50%;
		border: 1px solid var(--line-strong);
		background: rgb(var(--ink) / 0.04);
		cursor: pointer;
	}
	.chip {
		width: 20px;
		height: 20px;
		border-radius: 50%;
		border: 1px solid var(--line-strong);
		flex: none;
	}
	.rainbow {
		background: conic-gradient(#c4ffe8, #5ef6f0, #3cc6ff, #7c7cff, #c4ffe8);
	}
	input[type="color"] {
		width: 20px;
		height: 20px;
		padding: 0;
		border: 1px solid var(--line-strong);
		border-radius: 50%;
		background: none;
		cursor: pointer;
	}
	input[type="color"]::-webkit-color-swatch-wrapper {
		padding: 0;
	}
	input[type="color"]::-webkit-color-swatch {
		border: 0;
		border-radius: 50%;
	}
	.note {
		margin: 0;
		color: var(--faint);
		font-size: 11.5px;
	}
</style>
