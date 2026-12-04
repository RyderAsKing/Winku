// The capped frame clock for everything in the eyes that draws from script (SPEC §4, Motion
// budget: 30 fps at most, no setting). Today that is the dot field. CSS and Web
// Animations one-offs (blink, glance, the eye opening) are left alone: the compositor runs them.
//
// A loop asks for frames with `request`; the clock hands the callback the browser's own frame
// time, but only on frames that fall due at the cap, so an effect that works from the elapsed time
// it is given runs at the same speed whatever the cap, only drawn less often. Between frames the
// clock sleeps on a timer, so the page isn't woken at every vsync just to skip it.

/** The cap, frames per second. */
export const FPS = 30;

/** How early a frame may be taken and still count as due, ms: absorbs timer jitter. */
const SLACK_MS = 2;
/** The timer wakes this long before a frame is due, then the next vsync takes it, ms. */
const LEAD_MS = 5;

export interface Env {
	raf: (cb: (now: number) => void) => number;
	caf: (id: number) => void;
	now: () => number;
	setTimeout: (cb: () => void, ms: number) => number;
	clearTimeout: (id: number) => void;
}

const browser = (): Env => ({
	raf: (cb) => requestAnimationFrame(cb),
	caf: (id) => cancelAnimationFrame(id),
	now: () => performance.now(),
	setTimeout: (cb, ms) => window.setTimeout(cb, ms),
	clearTimeout: (id) => window.clearTimeout(id),
});

export class FrameClock {
	#raf = 0;
	#timer = 0;
	#waiting = false;
	#due = Number.NEGATIVE_INFINITY;
	readonly #env: Env;
	readonly #interval: number;

	constructor(env: Env = browser(), fps = FPS) {
		this.#env = env;
		this.#interval = 1000 / fps;
	}

	/** Calls `cb(now)` on the next frame that is due at the cap. A request while one is waiting is ignored. */
	request(cb: (now: number) => void) {
		if (this.#waiting) return;
		this.#waiting = true;
		const tick = (now: number) => {
			if (now < this.#due - SLACK_MS) {
				this.#raf = this.#env.raf(tick); // a touch early: take the next vsync
				return;
			}
			this.#waiting = false;
			this.#raf = 0;
			const interval = this.#interval;
			// Keep the average rate on frames that don't divide evenly; start over after a stall.
			this.#due = now - this.#due > interval ? now + interval : this.#due + interval;
			cb(now);
		};
		const sleep = this.#due - this.#env.now() - LEAD_MS;
		if (sleep > 0) {
			this.#timer = this.#env.setTimeout(() => {
				this.#timer = 0;
				this.#raf = this.#env.raf(tick);
			}, sleep);
		} else {
			this.#raf = this.#env.raf(tick);
		}
	}

	cancel() {
		if (this.#raf) this.#env.caf(this.#raf);
		if (this.#timer) this.#env.clearTimeout(this.#timer);
		this.#raf = 0;
		this.#timer = 0;
		this.#waiting = false;
	}
}
