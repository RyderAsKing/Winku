// The pressure model behind Confusion (SPEC §4): shaking the mouse over and over builds pressure in
// the eyes; when the shaking stops they let it off. Pure: samples and the clock come in as
// arguments, nothing here reads the time.
//
//   sample(x, y, now)  a pointer position (px) at `now` (ms); the shell sends them at most 20 a second
//   advance(now)       moves the level on to `now`: drains it and says when to let off a puff

/** Pointer speed, px/s, above which movement builds pressure (÷ sensitivity): only a very fast
 * shake counts, not a quick reach for a button. */
export const BASE_SPEED = 2600;
/** Samples closer together than this, s, are skipped (a browser reports far more often than the shell). */
export const MIN_DT_S = 0.03;
/** A gap longer than this, s, is a pause: the speed across it means nothing. */
export const MAX_DT_S = 0.5;
/** Pressure added by one fast sample, before the speed and direction factors. */
export const BUILD = 0.015;
/** A fast sample that reverses the last direction adds this many times more: that is a shake. */
export const REVERSAL_BOOST = 6;
/** Drain, per second, while fast movement is recent / once it has stopped. */
export const SLOW_DECAY = 0.1;
export const IDLE_DECAY = 0.35;
/** Fast movement must have stopped this long, ms, before the pressure is let off. */
export const STILL_MS = 600;
/** The pressure at which letting off is a puff rather than a quiet drain. */
export const RELEASE_AT = 0.35;
/** After a puff the pressure falls to 0 over this long, s. */
export const RELEASE_S = 1.5;

/** The levels at which the looks change (SPEC §4). */
export const UNEVEN_AT = 0.15;
export const SPIN_AT = 0.4;
export const STEAM_AT = 0.7;

export interface Advance {
	level: number;
	/** True once per build-up, when the pressure is let off. */
	release: boolean;
}

export class Pressure {
	/** The Confusion intensity: 0 never builds, 2 builds at half the speed. */
	sensitivity = 1;
	level = 0;

	#last: { x: number; y: number; t: number } | null = null;
	#prev: [number, number] | null = null;
	#lastFast = Number.NEGATIVE_INFINITY;
	#releasing = false;
	#rate = 0;
	#at: number | null = null;

	/** The level is above 0 or a puff is draining: keep advancing it. */
	get active(): boolean {
		return this.level > 0;
	}

	sample(x: number, y: number, now: number) {
		if (!(this.sensitivity > 0) || !Number.isFinite(x) || !Number.isFinite(y)) return;
		const last = this.#last;
		if (!last) {
			this.#last = { x, y, t: now };
			return;
		}
		const dt = (now - last.t) / 1000;
		if (dt < MIN_DT_S) return;
		this.#last = { x, y, t: now };
		if (dt > MAX_DT_S) {
			this.#prev = null;
			return;
		}
		const vx = (x - last.x) / dt;
		const vy = (y - last.y) / dt;
		const speed = Math.hypot(vx, vy);
		const limit = BASE_SPEED / this.sensitivity;
		const prev = this.#prev;
		this.#prev = [vx, vy];
		if (speed <= limit) return;
		let add = BUILD * (0.5 + Math.min(1, (speed - limit) / limit));
		if (prev && prev[0] * vx + prev[1] * vy < 0 && Math.hypot(prev[0], prev[1]) > limit * 0.5) add *= REVERSAL_BOOST;
		this.level = Math.min(1, this.level + add);
		this.#lastFast = now;
		this.#releasing = false;
	}

	advance(now: number): Advance {
		const at = this.#at ?? now;
		this.#at = now;
		const dt = Math.max(0, (now - at) / 1000);
		let release = false;
		if (this.level > 0) {
			if (this.#releasing) {
				this.level -= this.#rate * dt;
			} else if (now - this.#lastFast < STILL_MS) {
				this.level -= SLOW_DECAY * dt;
			} else if (this.level >= RELEASE_AT) {
				release = true;
				this.#releasing = true;
				this.#rate = this.level / RELEASE_S;
			} else {
				this.level -= IDLE_DECAY * dt;
			}
		}
		if (this.level <= 0) {
			this.level = 0;
			this.#releasing = false;
			// Nothing to drain until the next build-up, which must not inherit the quiet gap.
			this.#at = null;
		}
		return { level: this.level, release };
	}

	/** Forget everything (the eyes got busy, or Confusion was switched off). */
	reset() {
		this.level = 0;
		this.#last = null;
		this.#prev = null;
		this.#lastFast = Number.NEGATIVE_INFINITY;
		this.#releasing = false;
		this.#at = null;
	}
}
