<script lang="ts">
	// A labelled range input that shows its value ("1.5×"). Applies as you drag.
	let {
		label,
		value,
		min,
		max,
		step = 0.05,
		unit = "×",
		onchange,
	}: { label: string; value: number; min: number; max: number; step?: number; unit?: string; onchange: (value: number) => void } = $props();

	const shown = $derived(`${+value.toFixed(2)}${unit === "×" ? "×" : ` ${unit}`}`);
</script>

<label class="slider">
	<span class="name">{label}</span>
	<input
		type="range"
		{min}
		{max}
		{step}
		{value}
		aria-label={label}
		aria-valuetext={shown}
		style:--fill="{((value - min) / (max - min)) * 100}%"
		oninput={(e) => onchange(Number(e.currentTarget.value))}
	/>
	<output>{shown}</output>
</label>

<style>
	.slider {
		display: grid;
		grid-template-columns: 84px minmax(0, 1fr) 42px;
		align-items: center;
		gap: 12px;
		color: var(--muted);
		font-size: 12px;
	}
	output {
		color: var(--text);
		font-family: var(--mono);
		font-size: 11.5px;
		text-align: right;
	}
	input {
		appearance: none;
		width: 100%;
		height: 18px;
		margin: 0;
		background: transparent;
		cursor: pointer;
	}
	input::-webkit-slider-runnable-track {
		height: 4px;
		border-radius: 999px;
		background: linear-gradient(to right, var(--accent) var(--fill), rgb(255 255 255 / 0.14) var(--fill));
	}
	input::-webkit-slider-thumb {
		appearance: none;
		width: 14px;
		height: 14px;
		margin-top: -5px;
		border-radius: 50%;
		border: 0;
		background: #e7e9ee;
		box-shadow: 0 1px 2px rgb(0 0 0 / 0.4);
	}
	input:focus-visible {
		outline: 2px solid var(--focus);
		outline-offset: 3px;
		border-radius: 4px;
	}
</style>
