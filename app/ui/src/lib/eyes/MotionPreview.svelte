<script lang="ts">
	// Settings > Eyes > Motion preview: the pill with its own controller, driven by the motion
	// settings as they are dragged. The pointer is followed over the box; buttons play one motion.
	import { onDestroy } from "svelte";
	import type { Motion } from "../settings.ts";
	import { EyeController } from "./controller.svelte.ts";
	import Eyes from "./Eyes.svelte";
	import { gazeToward } from "./gaze.ts";
	import { TINTS } from "./look.ts";

	let { motion }: { motion: Motion } = $props();

	const ctrl = new EyeController();
	let eyes: Eyes | undefined = $state();
	$effect(() => {
		ctrl.attach(eyes);
		return () => ctrl.attach(undefined);
	});
	$effect(() => {
		ctrl.setBarVisible(true);
		ctrl.configure({ effects: "lively", hidden: false, motion });
	});
	let box: HTMLElement | undefined = $state();
	let shaking: ReturnType<typeof setTimeout> | undefined;
	onDestroy(() => {
		clearTimeout(shaking);
		ctrl.dispose();
	});

	/** A synthetic shake of the pointer across the box, through the same model as a real one. */
	function shakeTest() {
		clearTimeout(shaking);
		const r = box?.getBoundingClientRect();
		if (!r) return;
		let n = 0;
		const step = () => {
			ctrl.touch();
			ctrl.pointerAt({ x: r.left + r.width / 2 + (n % 2 ? 140 : -140), y: r.top + r.height / 2 }, performance.now());
			if (++n < 36) shaking = setTimeout(step, 55);
		};
		step();
	}

	// Where the eyes look while the pointer is over the box, like the pill's own follow.
	let toward: [number, number] = $state([0, 0]);
	const move = (e: PointerEvent) => {
		ctrl.touch();
		const c = eyes?.centre();
		toward = c ? gazeToward(e.clientX - c.x, e.clientY - c.y, c.size) : [0, 0];
		ctrl.pointerAt({ x: e.clientX, y: e.clientY });
	};
	const leave = () => (toward = [0, 0]);
</script>

<div class="preview" role="group" aria-label="Preview" bind:this={box} onpointermove={move} onpointerleave={leave}>
	<div class="pill" role="presentation" onpointerenter={() => ctrl.hoverEnter()} onpointerleave={() => ctrl.hoverLeave()}>
		<Eyes
			bind:this={eyes}
			expression={ctrl.state}
			tint={TINTS.medium}
			eyeSize={30}
			spacing={40}
			animate={ctrl.animate}
			reduceMotion={ctrl.reduceMotion}
			follow={ctrl.follows ? toward : [0, 0]}
			gaze={ctrl.gaze}
			motion={ctrl.motion}
			microScale={ctrl.microScale}
			hoverStill={ctrl.hoverStill}
			pressure={ctrl.pressure}
		/>
	</div>
	<div class="play">
		<button type="button" class="btn" onclick={() => ctrl.playBlink()}>Blink</button>
		<button type="button" class="btn" onclick={() => ctrl.playGlance()}>Glance</button>
		<button type="button" class="btn" onclick={() => ctrl.playMicro()}>Micro-face</button>
		<button type="button" class="btn" onclick={shakeTest}>Shake test</button>
	</div>
	<p class="hint">{ctrl.reduceMotion ? "Reduced motion is on in your system, so the preview stays still." : "Move the pointer over this box to see the eyes follow it, rest it on the pill for the hover look, or shake it to test Confusion."}</p>
</div>

<style>
	.preview {
		display: grid;
		justify-items: center;
		gap: 12px;
		padding: 18px 16px 12px;
		border-bottom: 1px solid var(--line);
	}
	.pill {
		display: grid;
		place-items: center;
		width: 200px;
		height: 84px;
		border-radius: 999px;
		border: 1px solid var(--line);
		background: linear-gradient(to bottom, var(--face-hi), var(--face-lo));
	}
	.play {
		display: flex;
		flex-wrap: wrap;
		justify-content: center;
		gap: 8px;
	}
	.btn {
		height: 28px;
		padding: 0 12px;
		border-radius: 7px;
		border: 1px solid var(--line-strong);
		background: rgb(255 255 255 / 0.04);
		color: var(--text);
		font-size: 12px;
		cursor: pointer;
	}
	.btn:hover {
		background: rgb(255 255 255 / 0.08);
	}
	.hint {
		margin: 0;
		color: var(--faint);
		font-size: 11.5px;
	}
</style>
