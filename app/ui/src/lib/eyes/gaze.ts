// The eyes follow the pointer, and a quick rub back and forth over them tickles (SPEC §4).
// Pure, so the feel can be tuned and tested without a window.

/** The furthest the eyes turn toward the pointer, [x, y], in eye-size units. Less up and down, as the pill is wider than it is tall. */
export const GAZE_MAX: readonly [number, number] = [0.2, 0.12];
/** At this many eye sizes away the eyes turn about 76% of the way; further, they ease toward all of it. */
export const GAZE_REACH = 7.5;
/** After the pointer has been still this long, the eyes drift back to the middle. */
export const GAZE_REST_MS = 4000;

/**
 * Where the eyes look for a pointer `dx`, `dy` px from their centre, in eye-size units. The turn
 * grows smoothly with distance (tanh), with no point where it suddenly stops, and never leaves
 * `GAZE_MAX`. A pointer right on the eyes keeps them centred.
 */
export function gazeToward(dx: number, dy: number, eyeSize: number): [number, number] {
	const dist = Math.hypot(dx, dy);
	if (!(dist >= 2) || !Number.isFinite(dist) || !(eyeSize > 0)) return [0, 0];
	const ease = Math.tanh(dist / (eyeSize * GAZE_REACH));
	const r = (n: number) => Math.round(n * 1000) / 1000 || 0;
	return [r((dx / dist) * ease * GAZE_MAX[0]), r((dy / dist) * ease * GAZE_MAX[1])];
}

/** How recent a movement still counts toward a tickle. */
export const TICKLE_WINDOW_MS = 900;
/** Turns of direction (either axis) that make a tickle. */
export const TICKLE_TURNS = 4;
/** A movement this many px in the new direction counts as a turn; less is jitter. */
const TURN_PX = 5;
/** After a tickle, this long before the next one can start. */
export const TICKLE_COOLDOWN_MS = 1400;

interface Axis {
	dir: number;
	/** px moved against `dir` since the last turn. */
	against: number;
}

/**
 * Feed it pointer positions over the eyes (no button down); it says when the movement was a
 * tickle: quick turns back and forth, `TICKLE_TURNS` of them within `TICKLE_WINDOW_MS`, covering
 * at least a few eye widths.
 */
export class TickleDetector {
	#last: { x: number; y: number } | null = null;
	#turns: number[] = [];
	#path: { t: number; d: number }[] = [];
	#axes: [Axis, Axis] = [
		{ dir: 0, against: 0 },
		{ dir: 0, against: 0 },
	];
	#quietUntil = Number.NEGATIVE_INFINITY;

	constructor(readonly eyeSize: number) {}

	/** The pointer left the eyes: start over. */
	reset() {
		this.#last = null;
		this.#turns = [];
		this.#path = [];
		this.#axes = [
			{ dir: 0, against: 0 },
			{ dir: 0, against: 0 },
		];
	}

	/** A pointer position at time `t` (ms). True when this movement completes a tickle. */
	move(t: number, x: number, y: number): boolean {
		const last = this.#last;
		this.#last = { x, y };
		if (!last) return false;
		const delta = [x - last.x, y - last.y];
		this.#path.push({ t, d: Math.hypot(delta[0], delta[1]) });
		for (let i = 0; i < 2; i++) {
			const axis = this.#axes[i];
			const d = delta[i];
			if (d === 0) continue;
			const sign = Math.sign(d);
			if (axis.dir === 0 || sign === axis.dir) {
				axis.dir = sign;
				axis.against = 0;
				continue;
			}
			axis.against += Math.abs(d);
			if (axis.against >= TURN_PX) {
				axis.dir = sign;
				axis.against = 0;
				this.#turns.push(t);
			}
		}
		const since = t - TICKLE_WINDOW_MS;
		this.#turns = this.#turns.filter((at) => at >= since);
		this.#path = this.#path.filter((p) => p.t >= since);
		if (t < this.#quietUntil) return false;
		const travelled = this.#path.reduce((sum, p) => sum + p.d, 0);
		if (this.#turns.length >= TICKLE_TURNS && travelled >= this.eyeSize * 5) {
			this.#quietUntil = t + TICKLE_COOLDOWN_MS;
			this.#turns = [];
			this.#path = [];
			return true;
		}
		return false;
	}
}

const round = (n: number) => Math.round(n * 1000) / 1000 || 0;

// ── Saccades (SPEC §4) ──
// A jump of the gaze: fast, a small overshoot, a short settle. One animation per jump.

/** Gaze changes smaller than this, in eye-size units, are ignored: the eyes hold still. */
export const FIXATION_MIN = 0.012;
/** The jump takes `SACCADE_MIN_MS`..`SACCADE_MAX_MS` (longer for a longer jump), ÷ speed. */
export const SACCADE_MIN_MS = 40;
export const SACCADE_MAX_MS = 70;
/** After the jump the eyes settle back from the overshoot for this long. */
export const SACCADE_SETTLE_MS = 80;
export const SACCADE_OVERSHOOT = 0.05;
/** A jump this far, in eye-size units, counts as a big one (it can be followed by a blink). */
export const BIG_SACCADE = 0.12;

export type Vec = readonly [number, number];

export const distance = (a: Vec, b: Vec) => Math.hypot(a[0] - b[0], a[1] - b[1]);

/** The gaze to show after a change from `shown` to `next`: `shown` again when the move is tiny. */
export function holdIfSmall(shown: Vec, next: Vec, min = FIXATION_MIN): [number, number] {
	return distance(shown, next) < min ? [shown[0], shown[1]] : [next[0], next[1]];
}

/** How long the jump itself takes over `dist` eye-size units at `speed` (0.5-2), ms. */
export function jumpMs(dist: number, speed: number): number {
	const reach = Math.hypot(GAZE_MAX[0], GAZE_MAX[1]);
	const k = Math.min(1, Math.max(0, dist / reach));
	return (SACCADE_MIN_MS + (SACCADE_MAX_MS - SACCADE_MIN_MS) * k) / (speed > 0 ? speed : 1);
}

export interface Frames {
	keyframes: { transform: string; offset: number; easing?: string }[];
	duration: number;
}

/** The translate, in px, for a gaze in eye-size units. */
const at = (g: Vec, eyeSize: number) => `translate(${round(g[0] * eyeSize)}px, ${round(g[1] * eyeSize)}px)`;

/** From `from` to `to` in a fast ease-out jump, past it by `SACCADE_OVERSHOOT`, then back to it. */
export function saccadeFrames(from: Vec, to: Vec, eyeSize: number, speed = 1): Frames {
	const dist = distance(from, to);
	const jump = jumpMs(dist, speed);
	const total = jump + SACCADE_SETTLE_MS;
	const over: [number, number] = [to[0] + (to[0] - from[0]) * SACCADE_OVERSHOOT, to[1] + (to[1] - from[1]) * SACCADE_OVERSHOOT];
	return {
		duration: total,
		keyframes: [
			{ transform: at(from, eyeSize), offset: 0, easing: "cubic-bezier(0.1, 0.7, 0.3, 1)" },
			{ transform: at(over, eyeSize), offset: round(jump / total), easing: "ease-in-out" },
			{ transform: at(to, eyeSize), offset: 1 },
		],
	};
}

/** A glance: the same jump out to `by`, a hold, and the same jump back, over `holdMs` in all. */
export function glanceFrames(by: Vec, eyeSize: number, speed = 1, holdMs = 1100): Frames {
	const out = saccadeFrames([0, 0], by, eyeSize, speed);
	const back = saccadeFrames(by, [0, 0], eyeSize, speed);
	const total = Math.max(holdMs, 2 * out.duration + 100);
	const o = (ms: number) => round(ms / total);
	const frames = [
		...out.keyframes.map((f) => ({ ...f, offset: o(f.offset * out.duration) })),
		{ transform: at(by, eyeSize), offset: o(total - back.duration), easing: back.keyframes[0]?.easing },
		...back.keyframes.slice(1).map((f) => ({ ...f, offset: o(total - back.duration + f.offset * back.duration) })),
	];
	return { duration: total, keyframes: frames };
}

// ── Natural blinks ──

/** The gap to the next blink, ms: mostly 3-7 s, now and then 8-15 s. `r1` picks which, `r2` where in it. */
export function blinkGap(r1: number, r2: number): number {
	return r1 < 0.85 ? 3000 + r2 * 4000 : 8000 + r2 * 7000;
}

export type BlinkKind = "full" | "double" | "half";

/** About 12% double blinks and 8% half blinks. */
export function blinkKind(r: number): BlinkKind {
	return r < 0.12 ? "double" : r < 0.2 ? "half" : "full";
}
