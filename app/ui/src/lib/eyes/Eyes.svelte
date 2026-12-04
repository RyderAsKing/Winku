<script lang="ts">
	// The eyes. Each eye is its own compositor layer (will-change: transform), so the glow is
	// rasterised once per state and every animation only moves transform or opacity.
	// Continuous loops run only while `animate` is true; everything else is a one-off. State
	// changes ease: colours cross-fade, the eye opening tweens and a loop settles instead of
	// snapping back.
	import { untrack } from "svelte";
	import { cubicOut } from "svelte/easing";
	import { Tween } from "svelte/motion";
	import { type BrowId, type LashId, onFace, partColours, THEMES, type ThemeId } from "../appearance.ts";
	import { browParts, lashParts, type LashShape } from "./addons.ts";
	import { faceState } from "../appearance.svelte.ts";
	import type { Motion } from "./motion.ts";
	import { glanceFrames, holdIfSmall, saccadeFrames } from "./gaze.ts";
	import { lookFor, type EyeState } from "./look.ts";

	interface Props {
		expression: EyeState;
		tint: string;
		/** 0 = wide open, up to about 0.3 when context is full. */
		lid?: number;
		/** Eye body size in px. */
		eyeSize: number;
		/** Distance between eye centres in px. */
		spacing: number;
		/** A voice model downloading, 0…1: the eyes fill from the bottom. null = not downloading. */
		progress?: number | null;
		/** Allow continuous loops (pulse, bounce). */
		animate?: boolean;
		reduceMotion?: boolean;
		/** Where the eyes look, toward the pointer, in eye-size units (gaze.ts). On top of the look's own gaze. */
		follow?: [number, number];
		/** The theme whose face the eyes sit on, when not the page's own (the gallery). */
		theme?: ThemeId;
		/** Eyelashes and eyebrows (SPEC §4, Appearance), off by default; when not given, the page's own choice.
		 * Hair, mustache and beard sit outside the eyes: Hair.svelte, FaceParts.svelte. */
		lashes?: LashId;
		brows?: BrowId;
		/** `#RRGGBB` for the lashes and brows; when not given, the page's own choice (automatic: dark on a
		 * light face, a soft light colour on a dark one). */
		lashColour?: string | null;
		browColour?: string | null;
		/** Extra gaze in eye-size units while glancing at the caret; used while the face is at rest. */
		gaze?: [number, number];
		/** The motion tuning (motion.ts): scales the blink, glance, micro-face and gaze-ease gestures. */
		motion?: Motion;
		/** Size multiplier of the micro-emotion face showing now (curious tilt, squint). */
		microScale?: number;
		/** Show the hover pose with no transition (reduced motion). */
		hoverStill?: boolean;
		/** The pointer follow jumped (saccades on), in eye-size units: the controller may blink. */
		onsaccade?: (from: [number, number], to: [number, number]) => void;
		/** Confusion pressure, 0…1 (the shake stages come in as `expression`). */
		pressure?: number;
	}

	let { expression, tint, lid = 0, progress = null, eyeSize, spacing, animate = false, reduceMotion = false, follow = [0, 0], theme, lashes, brows, lashColour, browColour, gaze = [0, 0], motion, microScale = 1, hoverStill = false, onsaccade, pressure = 0 }: Props = $props();

	const uid = $props.id();
	const rawLook = $derived(lookFor(expression, tint, motion?.hover.intensity ?? 1));
	// On a light face the colour is darkened to stay visible; dark faces draw it as it is.
	const look = $derived.by(() => {
		const t = theme ?? faceState.theme;
		return THEMES[t].light ? { ...rawLook, colour: onFace(rawLook.colour, t) } : rawLook;
	});
	// The caret glance only adds to the resting face, not to a state with its own pose.
	const aim = $derived(expression === "idle" || expression === "squint" ? gaze : ([0, 0] as const));
	// Motion tuning; undefined (the gallery) means today's behaviour.
	const blinkMs = $derived(300 / (motion?.blink.speed ?? 1));
	const glanceK = $derived(motion?.glance.intensity ?? 1);
	const microK = $derived(motion?.micro.intensity ?? 1);
	// Follow the pointer: range scales how far the eyes turn, ease how fast they get there.
	const followK = $derived(motion?.pointer.intensity ?? 1);
	const easeMs = $derived(240 / (motion?.pointer.speed ?? 1));
	// Saccades: the pointer follow jumps (one animation per change) instead of easing. Without them
	// the smooth ease applies. The moving highlight drifts against the gaze on the same timing.
	const saccadeOn = $derived(motion?.saccade.on ?? false);
	const saccadeSpeed = $derived(motion?.saccade.speed ?? 1);
	const highlightK = $derived(motion?.highlight.on ? motion.highlight.intensity : 0);
	const hlMs = $derived(saccadeOn ? 120 / saccadeSpeed : easeMs);
	// The gaze on show: a change too small to matter is ignored while saccades are on (a fixation).
	let shown: [number, number] = $state([0, 0]);
	$effect(() => {
		const next: [number, number] = [follow[0] * followK, follow[1] * followK];
		const on = saccadeOn;
		untrack(() => {
			const to = on ? holdIfSmall(shown, next) : next;
			// Only a real change moves the eyes: the same gaze again (each pointer report makes a
			// new array, even for a pill that is not following) starts no animation.
			if (to[0] !== shown[0] || to[1] !== shown[1]) shown = [to[0], to[1]];
		});
	});
	let gazer: HTMLElement | undefined = $state();
	let lastShown: [number, number] = [0, 0];
	$effect(() => {
		const to: [number, number] = [shown[0], shown[1]];
		untrack(() => {
			let from = lastShown;
			lastShown = to;
			const el = gazer;
			if (!el || !saccadeOn || reduceMotion || (from[0] === to[0] && from[1] === to[1])) return;
			// A jump during a jump starts from where the eyes are now.
			const running = el.getAnimations().find((a) => a.id === "saccade");
			if (running) {
				const m = new DOMMatrixReadOnly(getComputedStyle(el).transform);
				from = [m.m41 / eyeSize, m.m42 / eyeSize];
				running.cancel();
			}
			onsaccade?.(from, to);
			const f = saccadeFrames(from, to, eyeSize, saccadeSpeed);
			el.animate(f.keyframes, { id: "saccade", duration: f.duration });
		});
	});
	// The shine drifts against the gaze (pointer and caret): about a third of its travel, in the
	// eye's 68-unit body. It is its own small layer over the eye (in px of the 108-unit box), so
	// the drift moves a layer instead of repainting the glow on every frame.
	const shine = $derived.by(() => {
		const k = 68 * 0.35 * highlightK * (box / 108);
		return `translate(${(-(shown[0] + aim[0]) * k).toFixed(2)}px, ${(-(shown[1] + aim[1]) * k).toFixed(2)}px)`;
	});
	// A micro-emotion face scales its tilt and gaze; moods and states keep theirs.
	const faceK = $derived((expression === "curious" || expression === "squint") && microScale !== 1 ? microScale : 1);
	// Shaken (Confusion), both eyes always the same size and moving as one, like a jostled head:
	// rattled jiggles the pair side to side; reeling jiggles harder and circles the gaze; overloaded
	// keeps a small jiggle while the spirals spin. The animations exist only while their stage
	// holds and are cancelled after (motion budget); reduced motion leaves still frames.
	const strain = $derived(expression === "rattled" ? 1 : expression === "reeling" ? 2 : expression === "overloaded" ? 3 : 0);
	$effect(() => {
		const level = strain;
		const el = pair;
		const g = gazer;
		if (!level || !el || !g || reduceMotion) return;
		const a = (level === 2 ? 0.07 : level === 3 ? 0.05 : 0.04) * eyeSize;
		const wobble = el.animate([{ translate: `${(-a).toFixed(2)}px 0` }, { translate: `${a.toFixed(2)}px 0` }], {
			id: "wobble",
			duration: level === 1 ? 150 : 115,
			iterations: Number.POSITIVE_INFINITY,
			direction: "alternate",
			easing: "ease-in-out",
		});
		let spin: Animation | null = null;
		if (level === 2) {
			const r = 0.08 * eyeSize;
			const ring = Array.from({ length: 9 }, (_, k) => ({ translate: `${(Math.cos((k / 8) * Math.PI * 2) * r).toFixed(2)}px ${(Math.sin((k / 8) * Math.PI * 2) * r).toFixed(2)}px` }));
			spin = g.animate(ring, { id: "spin", duration: 900, iterations: Number.POSITIVE_INFINITY });
		}
		return () => {
			wobble.cancel();
			spin?.cancel();
		};
	});
	const shapeOf = (side: number) => look.shapes?.[side] ?? look.shape;
	// The lashes and eyebrows: their own colour, or dark on a light face and a soft light colour on a dark one.
	const lashKind = $derived(lashes ?? faceState.lashes);
	const browKind = $derived(brows ?? faceState.brows);
	const inks = $derived(
		partColours({ ...faceState, lashColour: lashColour === undefined ? faceState.lashColour : lashColour, browColour: browColour === undefined ? faceState.browColour : browColour }, theme ?? faceState.theme),
	);
	const lashInk = $derived(inks.lashes);
	const browInk = $derived(inks.brows);
	// The lashes and brows follow the eye's shape: open (rect), happy (arc), hearts, or closed.
	const lashShape = $derived<LashShape>(look.shape === "rect" || look.shape === "arc" || look.shape === "heart" ? look.shape : "closed");
	const box = $derived((eyeSize * 108) / 68);
	const width = $derived(spacing + box);
	const loop = $derived(animate && !reduceMotion ? look.loop : "none");
	// Lid edge in % of the eye box; a soft mask rather than a dark cap, so it works on any face.
	const lidEdge = $derived(lid > 0.01 && (look.shapes ?? [look.shape]).includes("rect") ? ((14 + lid * 68) / 108) * 100 : 0);
	// Download progress: the lit part rises through the eye body (20..88 of the box); the rest is dim.
	const fillEdge = $derived(progress === null ? null : ((20 + Math.min(Math.max(progress, 0), 1) * 68) / 108) * 100);
	const lidMask = $derived(
		fillEdge !== null
			? `linear-gradient(to top, #000 ${fillEdge}%, rgb(0 0 0 / 0.22) ${fillEdge}%)`
			: lidEdge
				? `linear-gradient(to bottom, transparent ${lidEdge}%, #000 ${lidEdge + 7}%)`
				: "none",
	);
	const label = $derived(
		progress === null ? `Winku is ${expression}` : `Downloading a voice model, ${Math.round(Math.min(Math.max(progress, 0), 1) * 100)}%`,
	);

	// The eye body sits in 20..88 of a 108-unit box; the margin leaves room for the glow.
	const C = 54;
	const opening = Tween.of(() => look.open, { duration: 260, easing: cubicOut });
	const bodyH = $derived(68 * opening.current);
	const bodyY = $derived(20 + (68 - bodyH) * 0.35);

	// A new expression shape (open eyes, happy arcs, hearts, closed) cross-fades with a small
	// scale instead of swapping on one frame.
	function morph(_node: SVGGElement, { out = false, ms = 0 } = {}) {
		return {
			duration: reduceMotion ? 0 : ms || (out ? 140 : 200),
			easing: cubicOut,
			css: (t: number) => `opacity: ${t}; transform: scale(${(out ? 0.94 : 0.86) + (out ? 0.06 : 0.14) * t})`,
		};
	}

	function filledArc(cx: number, cy: number, w: number, h: number, t: number): string {
		const l = cx - w / 2;
		const r = cx + w / 2;
		return `M ${l} ${cy} Q ${cx} ${cy - h} ${r} ${cy} Q ${cx} ${cy - h + t} ${l} ${cy} Z`;
	}

	function heartPath(cx: number, cy: number, s: number): string {
		const p = (dx: number, dy: number) => `${cx + s * dx} ${cy + s * dy}`;
		return [
			`M ${p(0, 0.38)}`,
			`C ${p(-0.08, 0.18)}, ${p(-0.52, -0.02)}, ${p(-0.48, -0.22)}`,
			`C ${p(-0.44, -0.46)}, ${p(-0.16, -0.48)}, ${p(0, -0.22)}`,
			`C ${p(0.16, -0.48)}, ${p(0.44, -0.46)}, ${p(0.48, -0.22)}`,
			`C ${p(0.52, -0.02)}, ${p(0.08, 0.18)}, ${p(0, 0.38)} Z`,
		].join(" ");
	}

	// A spiral for the dizzy eyes: `turns` turns out from the centre to radius `r`.
	function spiralPath(cx: number, cy: number, r: number, turns: number): string {
		const steps = 48;
		let d = "";
		for (let i = 0; i <= steps; i++) {
			const t = i / steps;
			const a = t * turns * Math.PI * 2;
			d += `${i ? "L" : "M"} ${(cx + Math.cos(a) * r * t).toFixed(1)} ${(cy + Math.sin(a) * r * t).toFixed(1)} `;
		}
		return d;
	}

	/**
	 * The spirals. Dizzy: turns twice, once, easing to a stop. Overloaded: spins while the pressure
	 * holds (cancelled when it falls). Dazed (after the puff): slows to a stop and fades.
	 */
	type Reel = "once" | "spin" | "settle";
	function reel(node: SVGGElement, mode: Reel) {
		let running: Animation[] = [];
		const start = (m: Reel) => {
			if (reduceMotion) return;
			// Carry on from the angle a spin has reached (a one-off "once" ends at a full turn).
			const spinning = running.find((a) => a.id === "reel-spin");
			const at = spinning ? -360 * ((Number(spinning.currentTime ?? 0) % 900) / 900) : 0;
			for (const a of running) a.cancel();
			if (m === "spin") running = [node.animate([{ rotate: `${at}deg` }, { rotate: `${at - 360}deg` }], { id: "reel-spin", duration: 900, iterations: Number.POSITIVE_INFINITY })];
			else if (m === "settle")
				running = [
					node.animate([{ rotate: `${at}deg` }, { rotate: `${at - 300}deg` }], { duration: 1000, easing: "cubic-bezier(0.1, 0.6, 0.3, 1)", fill: "forwards" }),
					node.animate([{ opacity: 1 }, { opacity: 0.4 }], { duration: 1000, easing: "ease-in", fill: "forwards" }),
				];
			else running = [node.animate([{ rotate: "0deg" }, { rotate: "-720deg" }], { duration: 1600, easing: "cubic-bezier(0.2, 0.6, 0.3, 1)" })];
		};
		start(mode);
		return {
			update: (m: Reel) => start(m),
			destroy: () => running.forEach((a) => a.cancel()),
		};
	}
	const reelMode = $derived<Reel>(expression === "overloaded" ? "spin" : expression === "dazed" ? "settle" : "once");

	// ── loops ──
	// Driven from script so that stopping one eases back to rest from wherever it was.
	let pair: HTMLElement | undefined = $state();
	const LOOPS = {
		pulse: { duration: 1500, frames: [{ scale: "1" }, { scale: "1.06" }, { scale: "1" }] },
		bounce: {
			duration: 720,
			frames: [
				{ translate: "0 0", scale: "1 1" },
				{ translate: "0 -8%", scale: "1.05 0.93", offset: 0.4 },
				{ translate: "0 2%", scale: "0.98 1.05", offset: 0.7 },
				{ translate: "0 0", scale: "1 1" },
			],
		},
	} as const;
	// Drawing: the pair follows the point it plots, in eye-size units, along the bar and back.
	const PLOT: [number, number, number][] = [
		[-0.1, 0.04, 0],
		[-0.04, -0.04, 0.15],
		[0.02, 0.02, 0.3],
		[0.08, -0.06, 0.45],
		[0.14, -0.02, 0.6],
		[0.14, -0.02, 0.85],
		[-0.1, 0.04, 1],
	];
	function loopSpec(kind: "pulse" | "bounce" | "plot"): { duration: number; frames: Keyframe[]; easing: string } {
		if (kind === "plot")
			return {
				duration: 3000,
				easing: "cubic-bezier(0.4, 0, 0.3, 1)",
				frames: PLOT.map(([x, y, offset]) => ({ translate: `${x * eyeSize}px ${y * eyeSize}px`, offset })),
			};
		return { ...LOOPS[kind], frames: LOOPS[kind].frames as unknown as Keyframe[], easing: "ease-in-out" };
	}

	$effect(() => {
		const el = pair;
		const kind = loop;
		if (!el || kind === "none") return;
		const spec = loopSpec(kind);
		let running: Animation;
		if (kind === "plot") {
			// Ease into the path instead of jumping to its first point.
			const into = el.animate([{ translate: "0 0" }, { translate: (spec.frames[0] as { translate: string }).translate }], { duration: SLOW_MS, easing: "ease-out", fill: "forwards" });
			running = el.animate(spec.frames, { id: kind, duration: spec.duration, delay: SLOW_MS, iterations: Infinity, easing: spec.easing });
			running.ready.then(() => into.cancel()).catch(() => {});
		} else {
			running = el.animate(spec.frames, { id: kind, duration: spec.duration, iterations: Infinity, easing: spec.easing });
		}
		return () => {
			const now = getComputedStyle(el);
			const from = { scale: now.scale === "none" ? "1" : now.scale, translate: now.translate === "none" ? "0 0" : now.translate };
			// The loop and any ease into it.
			el.getAnimations().forEach((a) => a.cancel());
			el.animate([from, { scale: "1", translate: "0 0" }], { duration: kind === "plot" ? SLOW_MS : 200, easing: "ease-out" });
		};
	});

	// ── into and out of Drawing (SPEC §4) ──
	// A quick half blink as the eyes pick up the pen or put it down, then a slower change of pose
	// and colour than usual, so it reads as one gesture.
	const SLOW_MS = 520;
	let slow = $state(false);
	let wasDrawing: boolean | null = null;
	$effect(() => {
		const drawing = expression === "drawing";
		if (wasDrawing !== null && wasDrawing !== drawing) {
			untrack(() => noted());
			slow = true;
			const timer = setTimeout(() => (slow = false), SLOW_MS + 120);
			wasDrawing = drawing;
			return () => clearTimeout(timer);
		}
		wasDrawing = drawing;
	});

	// ── one-off animations ──
	let blinkers: HTMLElement[] = $state([]);
	let glancer: HTMLElement | undefined = $state();
	/** The sweat drop beside the left eye, when the look has one. */
	let drop: SVGPathElement | undefined = $state();
	let root: HTMLElement | undefined = $state();

	function play(targets: (HTMLElement | undefined)[], keyframes: Keyframe[], duration: number) {
		if (reduceMotion) return;
		for (const el of targets) el?.animate(keyframes, { duration, easing: "ease-in-out" });
	}

	/** A blink: closes faster than it opens, and the eye widens a hair as it closes. `half` stops part-way. */
	export function blink(kind: "full" | "half" = "full") {
		if (kind === "half") play(blinkers, [{ transform: "scale(1, 1)" }, { transform: "scale(1.02, 0.5)", offset: 0.35 }, { transform: "scale(1, 1)" }], blinkMs * 0.9);
		else play(blinkers, [{ transform: "scale(1, 1)" }, { transform: "scale(1.04, 0.08)", offset: 0.3 }, { transform: "scale(1, 1)" }], blinkMs);
	}

	/** Two quick blinks: an idle micro-emotion. */
	export function doubleBlink(natural = false) {
		const shut = natural ? "scale(1.04, 0.08)" : `scaleY(${Math.max(0, 1 - 0.92 * microK)})`;
		play(
			blinkers,
			[
				{ transform: "scaleY(1)" },
				{ transform: shut, offset: 0.18 },
				{ transform: "scaleY(1)", offset: 0.36 },
				{ transform: "scaleY(1)", offset: 0.5 },
				{ transform: shut, offset: 0.68 },
				{ transform: "scaleY(1)" },
			],
			560,
		);
	}

	/** Letting off the pressure: a squash and an exhale. */
	export function exhale() {
		if (reduceMotion || !glancer) return;
		glancer.animate(
			[
				{ scale: "1 1", translate: "0 0" },
				{ scale: "1.1 0.86", translate: "0 4%", offset: 0.3 },
				{ scale: "0.97 1.04", translate: "0 -2%", offset: 0.65 },
				{ scale: "1 1", translate: "0 0" },
			],
			{ duration: 700, easing: "ease-in-out" },
		);
	}

	/** Shaking off a big build-up: a quick blink with a shake of the head. */
	export function shakeOff() {
		if (reduceMotion) return;
		blink("full");
		glancer?.animate([{ rotate: "0deg" }, { rotate: "-6deg", offset: 0.25 }, { rotate: "6deg", offset: 0.55 }, { rotate: "-3deg", offset: 0.8 }, { rotate: "0deg" }], { duration: 480, easing: "ease-in-out" });
	}

	/** After a big puff: the sweat drop is wiped away with a small shake of the head. */
	export function mop() {
		if (reduceMotion) return;
		drop?.animate([{ translate: "0 0", opacity: 0.9 }, { translate: "-10px -8px", opacity: 0 }], { duration: 500, easing: "ease-in", fill: "forwards" });
		glancer?.animate([{ rotate: "0deg" }, { rotate: "-5deg", offset: 0.3 }, { rotate: "4deg", offset: 0.65 }, { rotate: "0deg" }], { duration: 560, easing: "ease-in-out" });
	}

	/** Centre of the eyes in window px and the eye size, to aim the caret glance from. */
	export function centre(): { x: number; y: number; size: number } | null {
		if (!root) return null;
		const r = root.getBoundingClientRect();
		return { x: r.left + r.width / 2, y: r.top + r.height / 2, size: eyeSize };
	}

	export function noted() {
		play(blinkers, [{ transform: "scaleY(1)" }, { transform: "scaleY(0.45)", offset: 0.5 }, { transform: "scaleY(1)" }], 220);
	}

	export function wipe() {
		play(
			blinkers,
			[
				{ transform: "scaleY(1)" },
				{ transform: "scaleY(0.04)", offset: 0.3 },
				{ transform: "scaleY(0.04)", offset: 0.45 },
				{ transform: "scaleY(1.06)", offset: 0.75 },
				{ transform: "scaleY(1)" },
			],
			900,
		);
	}

	export function yawn() {
		play(
			blinkers,
			[
				{ transform: "scaleY(1)" },
				{ transform: "scaleY(0.32)", offset: 0.3 },
				{ transform: "scaleY(0.32)", offset: 0.7 },
				{ transform: "scaleY(1)" },
			],
			1400,
		);
		play([glancer], [{ transform: "rotate(0deg)" }, { transform: "rotate(-5deg)", offset: 0.5 }, { transform: "rotate(0deg)" }], 1400);
	}

	/**
	 * A new thinking level. Up a level the eyes perk up: a crouch, a hop with a stretch, a squashy
	 * landing, bigger for higher levels (`strength` 0…1), while the colour moves to the new tint.
	 * Back to the bottom they settle instead, with a slow half blink.
	 */
	export function perk(strength: number, calm = false) {
		if (reduceMotion || !glancer) return;
		if (calm) {
			play(blinkers, [{ transform: "scaleY(1)" }, { transform: "scaleY(0.5)", offset: 0.45 }, { transform: "scaleY(1)" }], 560);
			glancer.animate([{ translate: "0 0" }, { translate: "0 5%", offset: 0.45 }, { translate: "0 0" }], { duration: 560, easing: "ease-in-out" });
			return;
		}
		const s = Math.min(Math.max(strength, 0), 1);
		const amp = 0.06 + 0.08 * s;
		const lift = 7 + 9 * s;
		const r = (n: number) => Math.round(n * 1000) / 1000;
		glancer.animate(
			[
				{ scale: "1 1", translate: "0 0" },
				{ scale: `${r(1 + amp * 0.6)} ${r(1 - amp)}`, translate: "0 3%", offset: 0.18 },
				{ scale: `${r(1 - amp * 0.5)} ${r(1 + amp * 1.4)}`, translate: `0 -${lift}%`, offset: 0.45 },
				{ scale: `${r(1 + amp * 0.4)} ${r(1 - amp * 0.6)}`, translate: "0 1%", offset: 0.72 },
				{ scale: "1 1", translate: "0 0" },
			],
			{ duration: 560, easing: "cubic-bezier(0.3, 0.7, 0.4, 1)" },
		);
	}

	/** Tickled: a quick wriggle side to side with a squash. */
	export function giggle() {
		if (reduceMotion || !glancer) return;
		const w = eyeSize * 0.07;
		glancer.animate(
			[
				{ translate: "0 0", scale: "1 1" },
				{ translate: `${-w}px 0`, scale: "1.06 0.92", offset: 0.15 },
				{ translate: `${w}px 0`, scale: "0.96 1.05", offset: 0.35 },
				{ translate: `${-w * 0.6}px 0`, scale: "1.04 0.95", offset: 0.55 },
				{ translate: `${w * 0.3}px 0`, scale: "1 1", offset: 0.75 },
				{ translate: "0 0", scale: "1 1" },
			],
			{ duration: 520, easing: "ease-in-out" },
		);
	}

	export function glance() {
		const dx = (Math.random() < 0.5 ? -1 : 1) * eyeSize * 0.16 * glanceK;
		const dy = eyeSize * (Math.random() * 0.1 - 0.05) * glanceK;
		if (saccadeOn && !reduceMotion) {
			// The same jump out and back as the gaze makes.
			const f = glanceFrames([dx / eyeSize, dy / eyeSize], eyeSize, saccadeSpeed);
			glancer?.animate(f.keyframes, { duration: f.duration });
			return;
		}
		play(
			[glancer],
			[
				{ transform: "translate(0, 0)" },
				{ transform: `translate(${dx}px, ${dy}px)`, offset: 0.2 },
				{ transform: `translate(${dx}px, ${dy}px)`, offset: 0.8 },
				{ transform: "translate(0, 0)" },
			],
			1100,
		);
	}
</script>

<div
	class="eyes"
	bind:this={root}
	class:still={reduceMotion || (hoverStill && expression === "hover")}
	class:slow
	class:asleep={expression === "sleeping"}
	style:width="{width}px"
	style:height="{box}px"
	style:--c={look.colour}
	style:--slow="{SLOW_MS}ms"
	style:--ease="{easeMs}ms"
	style:--hl="{hlMs}ms"
	role="img"
	aria-label={label}
>
	<div
		class="pair"
		bind:this={pair}
		style:transform="rotate({look.tilt * faceK}deg) translate({look.gaze[0] * faceK * eyeSize}px, {look.gaze[1] * faceK * eyeSize}px)"
	>
		<div
			class="follow"
			class:ease={!saccadeOn}
			bind:this={gazer}
			style:transform="translate({shown[0] * eyeSize}px, {shown[1] * eyeSize}px)"
		>
			<div class="glancer" bind:this={glancer}>
				{#each [0, 1] as side}
					<div
						class="eye"
						style:left="{side === 0 ? 0 : spacing}px"
						style:width="{box}px"
						style:height="{box}px"
						style:transform="rotate({look.slant[side]}deg) scale({look.scales?.[side] ?? look.scale})"
					>
						<div class="blinker" bind:this={blinkers[side]}>
							<svg
								viewBox="0 0 108 108"
								width={box}
								height={box}
								style:mask-image={lidMask}
								style:-webkit-mask-image={lidMask}
								aria-hidden="true"
							>
								<defs>
									<linearGradient id="{uid}-fill-{side}" x1="0" y1="0" x2="0" y2="1">
										<stop offset="0%" stop-color="#FFFFFF" />
										<stop offset="22%" stop-color="#E8FFFC" />
										<stop offset="55%" style:stop-color={look.colour} />
										<stop offset="100%" style:stop-color={look.colour} />
									</linearGradient>
									<linearGradient id="{uid}-sheen-{side}" x1="0" y1="0" x2="0" y2="1">
										<stop offset="0%" stop-color="#fff" stop-opacity="0.95" />
										<stop offset="100%" stop-color="#fff" stop-opacity="0" />
									</linearGradient>
									<filter id="{uid}-bloom-{side}" x="-70%" y="-70%" width="240%" height="240%">
										<feGaussianBlur stdDeviation="5.5" result="b" />
										<feMerge>
											<feMergeNode in="b" />
											<feMergeNode in="b" />
											<feMergeNode in="SourceGraphic" />
										</feMerge>
									</filter>
								</defs>

								{#if shapeOf(side) === "rect"}
									<g class="shape" in:morph out:morph={{ out: true }}>
										{#if look.ring}
											<rect x="13" y={bodyY - 7} width="82" height={bodyH + 14} rx="25" fill="none" style:stroke={look.colour} stroke-width="2" opacity="0.35" />
										{/if}
										<rect x="20" y={bodyY} width="68" height={bodyH} rx="21" style:fill={look.colour} filter="url(#{uid}-bloom-{side})" opacity={look.glow} />
										<rect x="20" y={bodyY} width="68" height={bodyH} rx="21" fill="url(#{uid}-fill-{side})" />
										<rect x="26" y={bodyY + 5} width="56" height={bodyH * 0.46} rx="14" fill="url(#{uid}-sheen-{side})" opacity="0.65" />
										{#if look.sweat && side === 0}
											<path bind:this={drop} d="M 16 22 Q 22 34 14 40 Q 10 30 16 22 Z" fill="#7FD4FF" opacity="0.9" />
										{/if}
										{#if look.tear && side === 1}
											<path d="M 90 64 Q 96 76 88 82 Q 84 72 90 64 Z" fill="#7FD4FF" opacity="0.9" />
										{/if}
									</g>
								{:else if shapeOf(side) === "arc"}
									<g class="shape" in:morph out:morph={{ out: true }}>
										<path d={filledArc(C, 68, 74, 46, 30)} style:fill={look.colour} filter="url(#{uid}-bloom-{side})" opacity="0.95" />
										<path d={filledArc(C, 68, 74, 46, 30)} fill="url(#{uid}-fill-{side})" />
										<path d={filledArc(C - 6, 58, 30, 14, 6)} fill="#fff" opacity="0.6" />
									</g>
								{:else if shapeOf(side) === "heart"}
									<g class="shape" in:morph out:morph={{ out: true }}>
										<path d={heartPath(C, 56, 62)} style:fill={look.colour} filter="url(#{uid}-bloom-{side})" opacity="0.9" />
										<path d={heartPath(C, 56, 62)} fill="url(#{uid}-fill-{side})" />
									</g>
								{:else if shapeOf(side) === "spiral"}
									<g class="shape" in:morph out:morph={{ out: true, ms: 320 }}>
										<g use:reel={reelMode} style:transform-origin="{C}px 54px">
											<circle cx={C} cy="54" r="31" style:fill={look.colour} opacity="0.16" />
											<path d={spiralPath(C, 54, 29, 2.6)} fill="none" style:stroke={look.colour} stroke-width="11" stroke-linecap="round" filter="url(#{uid}-bloom-{side})" opacity="0.9" />
											<path d={spiralPath(C, 54, 29, 2.6)} fill="none" stroke="#fff" stroke-width="4" stroke-linecap="round" opacity="0.85" />
										</g>
									</g>
								{:else}
									<g class="shape" in:morph out:morph={{ out: true }}>
										<path d={filledArc(C, 64, 72, 16, 11)} style:fill={look.colour} filter="url(#{uid}-bloom-{side})" opacity="0.85" />
										<path d={filledArc(C, 64, 72, 16, 11)} fill="url(#{uid}-fill-{side})" />
									</g>
								{/if}
							</svg>
							<div class="shine-layer" style:mask-image={lidMask} style:-webkit-mask-image={lidMask} aria-hidden="true">
								<svg class="shine" viewBox="0 0 108 108" width={box} height={box} style:transform={shine}>
									{#if shapeOf(side) === "rect"}
										<g class="shape" in:morph out:morph={{ out: true }}>
											<ellipse cx={C - 12} cy={bodyY + 18} rx="14" ry="10" fill="#fff" opacity="0.82" />
											<circle cx={C + 12} cy={bodyY + 24} r="3.2" fill="#fff" opacity="0.95" />
										</g>
									{:else if shapeOf(side) === "heart"}
										<g class="shape" in:morph out:morph={{ out: true }}>
											<ellipse cx={C - 13} cy="44" rx="9" ry="6.5" fill="#fff" opacity="0.88" />
											<circle cx={C + 12} cy="49" r="2.8" fill="#fff" opacity="0.95" />
										</g>
									{/if}
								</svg>
							</div>
							{#if lashKind !== "none"}
								{@const parts = lashParts(lashKind, lashShape, bodyY)}
								<svg class="lashes" viewBox="0 0 108 108" width={box} height={box} aria-hidden="true">
									<g transform={side === 1 ? "translate(108 0) scale(-1 1)" : undefined} style:fill={lashInk} style:stroke={lashInk} stroke-linecap="round" opacity="0.88">
										{#each parts.fills as d}<path {d} stroke="none" />{/each}
										{#each parts.strokes as l}<path d={l.d} fill="none" stroke-width={l.width} />{/each}
									</g>
								</svg>
							{/if}
						</div>
					</div>
					{#if browKind !== "none"}
						{@const brow = browParts(browKind, lashShape, expression, side)}
						{#if brow.d}
							<div
								class="brow-slot"
								style:left="{side === 0 ? 0 : spacing}px"
								style:width="{box}px"
								style:height="{box}px"
								style:transform="scale({look.scales?.[side] ?? look.scale})"
							>
								<svg class="brows" viewBox="0 0 108 108" width={box} height={box} aria-hidden="true">
									<g transform={side === 1 ? "translate(108 0) scale(-1 1)" : undefined}>
										<g
											class="brow-pose"
											style:transform="translateY({brow.dy}px) rotate({brow.angle}deg)"
											style:transform-origin="54px 6px"
										>
											<path d={brow.d} fill={browInk} opacity="0.9" />
										</g>
									</g>
								</svg>
							</div>
						{/if}
					{/if}
				{/each}
			</div>
		</div>
	</div>

	{#if expression === "sleeping" && !reduceMotion}
		<div class="zzz" style:left="{spacing + box * 0.82}px" style:--size="{eyeSize}px" aria-hidden="true">
			<span>z</span><span>z</span><span>z</span>
		</div>
	{/if}

	<div class="blush" class:on={look.blush} style:--size="{eyeSize}px" aria-hidden="true">
		<span style:left="{box / 2 - eyeSize * 0.45}px"></span>
		<span style:left="{spacing + box / 2 + eyeSize * 0.45}px"></span>
	</div>
</div>

<style>
	.eyes {
		position: relative;
		flex: none;
	}
	.pair,
	.follow,
	.glancer {
		position: absolute;
		inset: 0;
		transform-origin: 50% 55%;
	}
	.follow,
	.glancer {
		will-change: transform;
	}
	.pair {
		transition: transform 260ms ease;
	}
	/* Following the pointer: eased without saccades, so the pointer's jumps between reports don't
	   show; with them each change is one jump animation. */
	.follow.ease {
		transition: transform var(--ease, 240ms) cubic-bezier(0.2, 0.8, 0.2, 1);
	}
	.shine-layer {
		position: absolute;
		inset: 0;
		pointer-events: none;
	}
	.shine {
		will-change: transform;
		transition: transform var(--hl, 260ms) cubic-bezier(0.1, 0.7, 0.3, 1);
	}
	.still .shine {
		transition: none;
	}
	.eye,
	.brow-slot {
		position: absolute;
		top: 0;
		will-change: transform;
		transition: transform 260ms ease;
	}
	.brow-slot {
		pointer-events: none;
	}
	.brow-pose {
		transition: transform 260ms ease;
	}
	/* The blink animates this, as the glance and the gaze jump do .glancer and .follow: each has
	   its own layer up front, so a blink, a glance or a jump neither relayouts nor repaints the
	   glow when it starts and ends. It only moves a layer. */
	.blinker {
		position: relative;
		width: 100%;
		height: 100%;
		transform-origin: 50% 50%;
		will-change: transform;
	}
	svg {
		display: block;
		overflow: visible;
	}
	/* The lashes and brows sit over the eye and don't take the pointer. */
	svg.lashes,
	svg.brows {
		position: absolute;
		top: 0;
		left: 0;
		pointer-events: none;
	}
	.shape {
		transform-box: view-box;
		transform-origin: 50% 50%;
	}
	.slow .pair,
	.slow .eye,
	.slow .brow-slot,
	.slow .brow-pose {
		transition-duration: var(--slow);
		transition-timing-function: cubic-bezier(0.3, 0.7, 0.4, 1);
	}
	.slow stop,
	.slow rect,
	.slow path {
		transition-duration: var(--slow);
	}
	.still .pair,
	.still .follow,
	.still .eye,
	.still .brow-slot,
	.still .brow-pose,
	.still svg {
		transition: none;
	}

	/* State colours cross-fade rather than switch. */
	stop,
	rect,
	path {
		transition:
			stop-color 320ms ease,
			fill 320ms ease,
			stroke 320ms ease,
			opacity 320ms ease;
	}
	.still stop,
	.still rect,
	.still path {
		transition: none;
	}

	/* Asleep: the pair breathes slowly (its own scale, so it adds to any transform). */
	.asleep:not(.still) .glancer {
		animation: breathe 4.2s ease-in-out infinite;
	}
	@keyframes breathe {
		0%,
		100% {
			scale: 1;
			translate: 0 0;
		}
		50% {
			scale: 1.045 1.08;
			translate: 0 1px;
		}
	}
	/* Three small z's drift up and fade beside the right eye, one after another. */
	.zzz {
		position: absolute;
		top: 0;
		pointer-events: none;
	}
	.zzz span {
		position: absolute;
		left: 0;
		top: calc(var(--size) * 0.1);
		font: 800 calc(var(--size) * 0.42) / 1 var(--font, system-ui);
		color: var(--c);
		opacity: 0;
		text-shadow: 0 0 6px var(--c);
		animation: zfloat 3.6s ease-out infinite;
	}
	.zzz span:nth-child(2) {
		animation-delay: 1.2s;
		font-size: calc(var(--size) * 0.52);
	}
	.zzz span:nth-child(3) {
		animation-delay: 2.4s;
		font-size: calc(var(--size) * 0.62);
	}
	@keyframes zfloat {
		0% {
			opacity: 0;
			translate: 0 0;
			rotate: -8deg;
		}
		20% {
			opacity: 0.85;
		}
		100% {
			opacity: 0;
			translate: calc(var(--size) * 0.35) calc(var(--size) * -0.75);
			rotate: 10deg;
		}
	}

	.blush span {
		position: absolute;
		top: 72%;
		width: calc(var(--size) * 0.64);
		height: calc(var(--size) * 0.3);
		translate: -50% 0;
		border-radius: 50%;
		background: #ff8aa8;
		filter: blur(calc(var(--size) * 0.1));
		opacity: 0;
		transition: opacity 300ms ease;
		will-change: opacity;
	}
	.blush.on span {
		opacity: 0.28;
	}
</style>
