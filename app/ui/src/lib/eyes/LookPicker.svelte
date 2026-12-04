<script lang="ts">
	// Settings > Eyes > Look: the face theme and the resting eye colour, with a preview that shows
	// the choice at once. The preview is a still pill (nothing animates here).
	import {
		customColourOf,
		EYE_COLOUR_IDS,
		EYE_COLOUR_LABELS,
		FIXED_COLOURS,
		restingTint,
		THEME_IDS,
		THEMES,
		themeOf,
		themeStyle,
		type EyeColourId,
		type ThemeId,
	} from "../appearance.ts";
	import type { Settings } from "../settings.ts";
	import Eyes from "./Eyes.svelte";

	let { eyes, onchange }: { eyes: Settings["eyes"]; onchange: (patch: Partial<Settings["eyes"]>) => void } = $props();

	const tint = $derived(restingTint("medium", eyes.eyeColour, eyes.customColour));
	const swatch = (id: Exclude<EyeColourId, "level" | "custom">) => FIXED_COLOURS[id];
	const customValue = $derived(customColourOf(eyes.customColour));
</script>

<div class="look">
	<!-- The chosen theme on the preview only: the Settings page itself follows the OS scheme. -->
	<div class="preview" style={themeStyle(themeOf(eyes.theme), true)}>
		<div class="pill" role="img" aria-label="Preview of the eyes with the chosen theme and colour">
			<Eyes expression="idle" {tint} eyeSize={20} spacing={27} />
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

	<div class="block">
		<span class="title" id="colour-label">Eye colour</span>
		<div class="swatches" role="radiogroup" aria-labelledby="colour-label">
			<button type="button" role="radio" aria-checked={eyes.eyeColour === "level"} class="theme" class:on={eyes.eyeColour === "level"} onclick={() => onchange({ eyeColour: "level" })}>
				<span class="chip rainbow"></span>
				{EYE_COLOUR_LABELS.level}
			</button>
			{#each EYE_COLOUR_IDS.filter((id) => id !== "level" && id !== "custom") as id (id)}
				<button type="button" role="radio" aria-checked={eyes.eyeColour === id} class="theme" class:on={eyes.eyeColour === id} onclick={() => onchange({ eyeColour: id })}>
					<span class="chip" style:background={swatch(id as Exclude<EyeColourId, "level" | "custom">)}></span>
					{EYE_COLOUR_LABELS[id]}
				</button>
			{/each}
			<label class="theme" class:on={eyes.eyeColour === "custom"}>
				<input
					type="color"
					aria-label="Custom eye colour"
					value={customValue.toLowerCase()}
					oninput={(e) => onchange({ eyeColour: "custom", customColour: customColourOf(e.currentTarget.value) })}
				/>
				Custom
			</label>
		</div>
		<p class="note">Listening, thinking, error and the other state colours stay as they are; this sets the resting colour.</p>
	</div>
</div>

<style>
	.look {
		display: grid;
		gap: 14px;
		padding: 16px;
	}
	.preview {
		display: flex;
		align-items: center;
		justify-content: center;
		gap: 16px;
		flex-wrap: wrap;
		/* The theme's own panel, so the sample bubble shows as it will in the bar. */
		padding: 14px;
		border-radius: 14px;
		background: var(--panel);
	}
	.pill {
		display: grid;
		place-items: center;
		/* The small pill, at its real size (stage.ts). */
		width: 92px;
		height: 56px;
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
