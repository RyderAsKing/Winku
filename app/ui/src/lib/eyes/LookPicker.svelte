<script lang="ts">
	// Settings > Eyes > Look: the face theme, with a preview that shows the choice at once (the
	// Appearance parts too, as they are chosen in Settings > Appearance). The preview is a still
	// pill (nothing animates here).
	import { partColours, restingTint, THEME_IDS, THEMES, themeOf, themeStyle, type ThemeId } from "../appearance.ts";
	import { faceState } from "../appearance.svelte.ts";
	import type { Settings } from "../settings.ts";
	import { SIZES } from "../../main/stage.ts";
	import { beardBelow, hairAbove, hairReach } from "./addons.ts";
	import Eyes from "./Eyes.svelte";
	import FaceParts from "./FaceParts.svelte";
	import Hair from "./Hair.svelte";

	let { eyes, onchange }: { eyes: Settings["eyes"]; onchange: (patch: Partial<Settings["eyes"]>) => void } = $props();

	const tint = $derived(restingTint("medium", eyes.eyeColour, eyes.customColour));
	const theme = $derived(themeOf(eyes.theme));
	const inks = $derived(partColours(faceState, theme));
	/** The pill at the size chosen above (Settings > Eyes > Size), as it is on screen. */
	const d = $derived(SIZES[eyes.size] ?? SIZES.small);
</script>

<div class="look">
	<!-- The chosen theme on the preview only: the Settings page itself follows the OS scheme. -->
	<div class="preview" style={themeStyle(themeOf(eyes.theme), true)}>
		<div class="pill" role="img" aria-label="Preview of the eyes with the chosen theme and colour" style:width="{d.pillW}px" style:height="{d.pillH}px" style:margin-top="{faceState.hair !== 'none' ? hairAbove(d.pillW) : 0}px" style:margin-bottom="{Math.max(faceState.beard !== 'none' ? beardBelow(d.pillW) : 0, hairReach(faceState.hair, d.pillW).down - d.pillH)}px">
			<Eyes expression="idle" {tint} eyeSize={d.eye} spacing={d.spacing} {theme} />
			<Hair kind={faceState.hair} pillW={d.pillW} colour={inks.hair} />
			<FaceParts mustache={faceState.mustache} beard={faceState.beard} pillW={d.pillW} pillH={d.pillH} mustacheColour={inks.mustache} beardColour={inks.beard} />
		</div>
		<div class="sample" aria-hidden="true">
			<span class="bubble">Hello, this is how replies look.</span>
		</div>
	</div>

	<div class="block">
		<span class="title" id="theme-label">Theme</span>
		<div class="swatches" role="radiogroup" aria-labelledby="theme-label">
			{#each THEME_IDS as id (id)}
				{@const t = THEMES[id]}
				<button type="button" role="radio" aria-checked={eyes.theme === id} class="theme" class:on={eyes.theme === id} onclick={() => onchange({ theme: id satisfies ThemeId })}>
					<span class="chip" style:background="linear-gradient(to bottom, {t.hi}, {t.lo})" style:border-color={t.light ? "rgb(20 30 50 / 0.3)" : t.accent}>
						<span class="dot" style:background={t.accent}></span>
					</span>
					{t.label}
				</button>
			{/each}
		</div>
	</div>
</div>

<style>
	.look {
		display: grid;
		gap: 14px;
		padding: 16px;
	}
	.preview {
		/* Its own stacking context, so the back hair sits behind the pill, not behind this panel. */
		isolation: isolate;
		display: flex;
		align-items: center;
		justify-content: center;
		gap: 16px;
		flex-wrap: wrap;
	}
	.pill {
		position: relative;
		display: grid;
		place-items: center;
		border-radius: 999px;
		background: radial-gradient(ellipse 72% 72% at 50% 28%, var(--face-hi), var(--face-lo));
		box-shadow: inset 0 0 0 1px var(--rim);
	}
	.bubble {
		display: inline-block;
		padding: 10px 14px;
		border-radius: 18px;
		background: rgb(var(--surface-rgb) / 0.88);
		border: 1px solid var(--line);
		color: var(--text);
		font-size: 13px;
	}
	.block {
		display: grid;
		gap: 8px;
	}
	.title {
		font-size: 13px;
		font-weight: 600;
	}
	.swatches {
		display: flex;
		flex-wrap: wrap;
		gap: 8px;
	}
	.theme {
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
	.theme.on {
		border-color: var(--accent);
		box-shadow: 0 0 0 1px var(--accent);
	}
	.chip {
		position: relative;
		width: 20px;
		height: 20px;
		border-radius: 50%;
		border: 1px solid var(--line-strong);
		flex: none;
	}
	.chip .dot {
		position: absolute;
		inset: 6px;
		border-radius: 50%;
	}
</style>
