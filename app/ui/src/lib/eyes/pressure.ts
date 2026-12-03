// The pressure model behind Confusion (SPEC §4): shaking the mouse over and over builds pressure in
// the eyes; when the shaking stops they let it off. Pure: samples and the clock come in as
// arguments, nothing here reads the time.
//
//   sample(x, y, now)  a pointer position (px) at `now` (ms); the shell sends them at most 20 a second
//   advance(now)       moves the level on to `now`: drains it and says when to let off a puff

/** Pointer speed, px/s, that a shake's strokes must beat (÷ sensitivity). */
export const BASE_SPEED = 2200;
/** Samples closer together than this, s, are skipped (a browser reports far more often than the shell). */
export const MIN_DT_S = 0.03;
/** The shell polls the pointer every 40 ms while it moves (`gaze.rs`); events that arrive bunched
 * up are taken as this far apart, so a late event never looks faster than it was. */
export const POLL_S = 0.04;
/** A reversal is a turn sharper than this: the cosine between the two strokes is below it (about 120°+). */
export const REVERSAL_COS = -0.5;
/** Only a run of reversals is a shake: this many within `SHAKE_WINDOW_MS` before any pressure builds. */
export const SHAKE_REVERSALS = 3;
export const SHAKE_WINDOW_MS = 1000;
/** A gap longer than this, s, is a pause: the speed across it means nothing. */
export const MAX_DT_S = 0.5;
/** Pressure added by one reversal in a shake, before the speed factor. */
export const BUILD = 0.09;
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
	/** On a release: the level it was let off from (a big one also sweats). */
	peak: number;
}

export class Pressure {
	/** The Confusion intensity: 0 never builds, 2 builds at half the speed. */
	sensitivity = 1;
	level = 0;

	#last: { x: number; y: number; t: number } | null = null;
	#prev: [number, number] | null = null;
	#lastFast = Number.NEGATIVE_INFINITY;
	#reversals: number[] = [];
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
		const gap = (now - last.t) / 1000;
		if (gap < MIN_DT_S) return;
		this.#last = { x, y, t: now };
		if (gap > MAX_DT_S) {
			this.#prev = null;
			this.#reversals = [];
			return;
		}
		const dt = Math.max(gap, POLL_S);
		const vx = (x - last.x) / dt;
		const vy = (y - last.y) / dt;
		const speed = Math.hypot(vx, vy);
		const limit = BASE_SPEED / this.sensitivity;
		const prev = this.#prev;
		this.#prev = [vx, vy];
		// Moving the mouse about, however fast, is not shaking: only fast strokes that turn sharply
		// back on themselves, several in a row, count.
		if (!prev || speed <= limit) return;
		const prevSpeed = Math.hypot(prev[0], prev[1]);
		if (prevSpeed <= limit * 0.6) return;
		if ((prev[0] * vx + prev[1] * vy) / (speed * prevSpeed) >= REVERSAL_COS) return;
		this.#reversals = this.#reversals.filter((t) => now - t < SHAKE_WINDOW_MS);
		this.#reversals.push(now);
		this.#lastFast = now;
		if (this.#reversals.length < SHAKE_REVERSALS) return;
		this.level = Math.min(1, this.level + BUILD * (0.5 + Math.min(1, (speed - limit) / limit)));
		this.#releasing = false;
	}

	advance(now: number): Advance {
		const at = this.#at ?? now;
		this.#at = now;
		const dt = Math.max(0, (now - at) / 1000);
		let release = false;
		let peak = 0;
		if (this.level > 0) {
			if (this.#releasing) {
				this.level -= this.#rate * dt;
			} else if (now - this.#lastFast < STILL_MS) {
				this.level -= SLOW_DECAY * dt;
			} else if (this.level >= RELEASE_AT) {
				release = true;
				peak = this.level;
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
		return { level: this.level, release, peak };
	}

	/** Forget everything (the eyes got busy, or Confusion was switched off). */
	reset() {
		this.level = 0;
		this.#last = null;
		this.#prev = null;
		this.#lastFast = Number.NEGATIVE_INFINITY;
		this.#reversals = [];
		this.#releasing = false;
		this.#at = null;
	}
}
