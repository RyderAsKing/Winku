<script lang="ts">
	// The gallery's sequence player: a big pill driven by a real EyeController, one button per event
	// in the trigger map (docs/EYES.md), and a shake slider that sets the Confusion pressure. Every
	// button calls the same controller methods the app calls, so what plays here is what plays there.
	import { onDestroy, untrack } from "svelte";
	import type { Mood } from "../../../../engine/src/protocol.ts";
	import { EyeController } from "../lib/eyes/controller.svelte.ts";
	import Dots from "../lib/eyes/Dots.svelte";
	import Eyes from "../lib/eyes/Eyes.svelte";
	import { lookFor, MOOD_LOOKS, TINTS } from "../lib/eyes/look.ts";
	import { defaultMotion } from "../lib/eyes/motion.ts";

	const W = 300;
	const H = 150;
	const tint = TINTS.medium;
	const ctrl = new EyeController();
	let eyes: Eyes | undefined = $state();
	let saver = $state(false);
	let confusion = $state(true);
	let reduced = $state(false);
	let shakeLevel = $state(0);
	let peak = 0;
	let log: string[] = $state([]);
	let timers: ReturnType<typeof setTimeout>[] = [];

	$effect(() => {
		ctrl.attach(eyes);
		return () => ctrl.attach(undefined);
	});
	$effect(() => {
		const motion = defaultMotion();
		motion.confusion.on = confusion;
		ctrl.setBarVisible(true);
		ctrl.configure({ effects: saver ? "saver" : "lively", hidden: false, motion });
	});
	$effect(() => {
		ctrl.reduceMotion = reduced;
	});
	// A trace of what the eyes showed, newest first.
	$effect(() => {
		const s = ctrl.state;
		const t = (performance.now() / 1000).toFixed(1);
		untrack(() => (log = [`${t}s ${s}`, ...log.slice(0, 11)]));
	});
	onDestroy(() => {
		stop();
		ctrl.dispose();
	});

	const later = (ms: number, fn: () => void) => timers.push(setTimeout(fn, ms));

	/** Back to rest before each sequence. */
	function stop() {
		for (const t of timers) clearTimeout(t);
		timers = [];
		ctrl.answered();
		ctrl.setHeld(false);
		ctrl.sleeping = false;
		ctrl.setActivity("idle");
		ctrl.pressure = 0;
		shakeLevel = 0;
		peak = 0;
	}

	/** A run of `steps` tool steps, `gap` ms apart, then the reply lands. */
	function run(steps: number, gap: number, finish: () => void) {
		ctrl.setActivity("thinking");
		for (let i = 0; i < steps; i++)
			later(400 + i * gap, () => {
				ctrl.step();
				ctrl.setActivity(i % 3 === 2 ? "speaking" : "thinking");
			});
		later(400 + steps * gap, () => ctrl.setActivity("speaking"));
		later(900 + steps * gap, finish);
	}

	const EVENTS: { label: string; play: () => void }[] = [
		{ label: "Reply lands (no tag)", play: () => run(0, 0, () => ctrl.replyFinished(undefined, false)) },
		{ label: "User says thanks", play: () => run(0, 0, () => ctrl.replyFinished(undefined, true)) },
		{ label: "User is sad (no tag)", play: () => run(0, 0, () => ctrl.replyFinished(undefined, false, Date.now(), "sympathetic")) },
		{ label: "Reply opens with sorry / a tool failed", play: () => run(1, 500, () => ctrl.replyFinished(undefined, false, Date.now(), "sorry")) },
		{ label: "Error reply / failed task", play: () => run(1, 500, () => ctrl.error()) },
		{ label: "Long run succeeds (proud)", play: () => run(6, 450, () => ctrl.replyFinished(undefined, false)) },
		{ label: "Very long run (determined, then proud)", play: () => run(20, 220, () => ctrl.replyFinished(undefined, false)) },
		{
			label: "Permission prompt (answer after 3 s)",
			play: () => {
				ctrl.setActivity("thinking");
				later(500, () => ctrl.permissionAsked());
				later(3500, () => ctrl.permissionAnswered());
				later(4300, () => ctrl.replyFinished(undefined, false));
			},
		},
		{ label: "Listening", play: () => (ctrl.setActivity("listening"), later(2500, () => ctrl.setActivity("idle"))) },
		{ label: "Drawing a visual", play: () => (ctrl.setActivity("drawing"), later(2500, () => ctrl.setActivity("speaking")), later(3200, () => ctrl.replyFinished(undefined, false))) },
		{ label: "Compacting (yawn)", play: () => (ctrl.setActivity("thinking"), ctrl.yawn(), later(2000, () => ctrl.setActivity("idle"))) },
		{ label: "Cleared", play: () => ctrl.cleared() },
		{ label: "Saved to memory", play: () => ctrl.noted() },
		{ label: "Travel to the pointer", play: () => (ctrl.travelling(), later(800, () => ctrl.arrived())) },
		{ label: "Held (2 s)", play: () => (ctrl.setHeld(true), later(2000, () => ctrl.setHeld(false))) },
		{ label: "Late at night (sleepy)", play: () => ctrl.maybeSleepy(Date.now() + 3_600_000 * 24 * 365, 23) },
		{ label: "Fall asleep, wake up", play: () => ((ctrl.sleeping = true), later(1800, () => ctrl.touch())) },
	];

	let mood: Mood = $state("happy");
	const MOODS: Mood[] = ["neutral", "thinking", ...MOOD_LOOKS.filter((m) => m !== "pondering")] as Mood[];

	function setShake(v: number) {
		shakeLevel = v;
		peak = Math.max(peak, v);
		ctrl.pressure = v;
	}
	/** Let go: the puff from the highest level the slider reached. */
	function letGo() {
		const from = peak;
		ctrl.pressure = 0;
		shakeLevel = 0;
		peak = 0;
		if (from >= 0.35) ctrl.letOff(from);
	}
	/** A real shake through the pressure model, like Settings' Shake test. */
	let box: HTMLElement | undefined = $state();
	function shakeTest(n: number) {
		stop();
		const r = box?.getBoundingClientRect();
		if (!r) return;
		for (let i = 0; i < n; i++) later(i * 55, () => ctrl.pointerAt({ x: r.left + r.width / 2 + (i % 2 ? 160 : -160), y: r.top + r.height / 2 }, performance.now()));
	}
</script>

<div class="player">
	<div class="stage" bind:this={box}>
		<div class="pill" style:width="{W}px" style:height="{H}px">
			<Dots
				width={W}
				height={H}
				pillW={W}
				pillH={H}
				alignRight={false}
				above={false}
				expression={ctrl.state}
				colour={lookFor(ctrl.state, tint).colour}
				animate={ctrl.animate}
				reduceMotion={ctrl.reduceMotion}
				still={ctrl.hoverStill}
				pressure={ctrl.pressure}
			/>
			<Eyes
				bind:this={eyes}
				expression={ctrl.state}
				{tint}
				eyeSize={64}
				spacing={86}
				animate={ctrl.animate}
				reduceMotion={ctrl.reduceMotion}
				gaze={ctrl.gaze}
				motion={ctrl.motion}
				microScale={ctrl.microScale}
				hoverStill={ctrl.hoverStill}
				pressure={ctrl.pressure}
			/>
		</div>
		<p class="now">
			<b>{ctrl.state}</b> · activity {ctrl.activity}{ctrl.waiting ? ` · waiting (${ctrl.waiting})` : ""} · pressure {ctrl.pressure.toFixed(2)}
		</p>
		<ol class="log">
			{#each log as line, i (i)}<li>{line}</li>{/each}
		</ol>
	</div>

	<div class="controls">
		<div class="buttons">
			{#each EVENTS as e (e.label)}
				<button type="button" onclick={() => (stop(), e.play())}>{e.label}</button>
			{/each}
		</div>
		<div class="row">
			<label>Mood tag <select bind:value={mood}>{#each MOODS as m (m)}<option value={m}>{m}</option>{/each}</select></label>
			<button type="button" onclick={() => (stop(), run(0, 0, () => ctrl.replyFinished(mood, false)))}>Play reply with this tag</button>
		</div>
		<div class="row">
			<label>Shake <input type="range" min="0" max="1" step="0.01" value={shakeLevel} oninput={(e) => setShake(Number(e.currentTarget.value))} /> {shakeLevel.toFixed(2)}</label>
			<button type="button" onclick={letGo}>Let go (puff)</button>
			<button type="button" onclick={() => shakeTest(14)}>Real shake: medium</button>
			<button type="button" onclick={() => shakeTest(30)}>Real shake: hard</button>
		</div>
		<div class="row">
			<label><input type="checkbox" bind:checked={confusion} /> Confusion</label>
			<label><input type="checkbox" bind:checked={saver} /> Battery saver</label>
			<label><input type="checkbox" bind:checked={reduced} /> Reduced motion</label>
			<button type="button" onclick={stop}>Reset</button>
		</div>
	</div>
</div>

<style>
	.player {
		display: grid;
		grid-template-columns: auto 1fr;
		gap: 24px;
		align-items: start;
	}
	.stage {
		display: grid;
		justify-items: center;
		gap: 10px;
		min-width: 340px;
	}
	.pill {
		position: relative;
		display: grid;
		place-items: center;
		border: 1px solid var(--line);
		border-radius: 999px;
		overflow: hidden;
		background: radial-gradient(ellipse 72% 72% at 50% 28%, var(--face-hi), var(--face-lo));
	}
	.now {
		margin: 0;
		font-size: 13px;
		color: var(--text);
	}
	.log {
		margin: 0;
		padding: 0;
		list-style: none;
		font: 11.5px/1.5 ui-monospace, monospace;
		color: var(--muted);
		justify-self: stretch;
	}
	.controls {
		display: grid;
		gap: 14px;
	}
	.buttons {
		display: flex;
		flex-wrap: wrap;
		gap: 8px;
	}
	.row {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 10px;
		font-size: 13px;
		color: var(--text);
	}
	button {
		height: 30px;
		padding: 0 12px;
		border-radius: 7px;
		border: 1px solid var(--line-strong);
		background: rgb(var(--ink) / 0.05);
		color: var(--text);
		font-size: 12.5px;
		cursor: pointer;
	}
	button:hover {
		background: rgb(var(--ink) / 0.1);
	}
	input[type="range"] {
		width: 220px;
		vertical-align: middle;
	}
</style>
