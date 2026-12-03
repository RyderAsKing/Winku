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
