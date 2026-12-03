import { describe, expect, test } from "bun:test";
import { type Env, FrameClock, getFps, setFps } from "../src/lib/eyes/clock.ts";

/** A fake display and timer queue: `run(ms)` advances time, delivering vsync frames and timeouts. */
function display(hz = 60) {
	let rafs: { id: number; cb: (t: number) => void }[] = [];
	let timeouts: { id: number; at: number; cb: () => void }[] = [];
	let next = 1;
	let t = 0;
	let vsyncs = 0;
	const env: Env = {
		raf: (cb) => {
			rafs.push({ id: next, cb });
			return next++;
		},
		caf: (id) => {
			rafs = rafs.filter((q) => q.id !== id);
		},
		now: () => t,
		setTimeout: (cb, ms) => {
			timeouts.push({ id: next, at: t + ms, cb });
			return next++;
		},
		clearTimeout: (id) => {
			timeouts = timeouts.filter((q) => q.id !== id);
		},
	};
	return {
		env,
		/** rAF callbacks the page was woken for. */
		wakes: () => vsyncs,
		pending: () => rafs.length + timeouts.length,
		run(ms: number) {
			const end = t + ms;
			const step = 1000 / hz;
			let frameAt = (Math.floor(t / step) + 1) * step;
			for (;;) {
				const nextTimeout = Math.min(...timeouts.map((q) => q.at), Number.POSITIVE_INFINITY);
				const at = Math.min(frameAt, nextTimeout);
				if (at > end + 1e-6) break;
				t = at;
				if (nextTimeout <= frameAt) {
					const due = timeouts.filter((q) => q.at <= t);
					timeouts = timeouts.filter((q) => q.at > t);
					for (const q of due) q.cb();
				} else {
					const due = rafs;
					rafs = [];
					vsyncs += due.length;
					for (const q of due) q.cb(t);
					frameAt += step;
				}
			}
			t = end;
		},
	};
}

/** Draw times over `seconds` by a loop that asks for the next frame each time. */
function drawsAt(fps: number, seconds = 10, hz = 60) {
	setFps(fps);
	const d = display(hz);
	const clock = new FrameClock(d.env);
	const times: number[] = [];
	const draw = (now: number) => {
		times.push(now);
		clock.request(draw);
	};
	clock.request(draw);
	d.run(seconds * 1000);
	return { times, wakes: d.wakes() };
}

describe("FrameClock", () => {
	test("draws at the cap on a 60 Hz display", () => {
		for (const fps of [15, 24, 30]) {
			const n = drawsAt(fps).times.length / 10;
			expect(Math.abs(n - fps)).toBeLessThanOrEqual(1);
		}
	});
	test("sleeps between frames: the page is woken about as often as it draws", () => {
		for (const fps of [15, 24, 30]) {
			const { times, wakes } = drawsAt(fps);
			expect(wakes).toBeLessThanOrEqual(times.length * 1.5);
		}
	});
	test("a display slower than the cap is not slowed further", () => {
		const n = drawsAt(30, 10, 24).times.length / 10;
		expect(n).toBeGreaterThanOrEqual(23);
	});
	test("hands over the real frame time, so effects keep their speed", () => {
		const { times } = drawsAt(15, 2);
		const gaps = times.slice(1).map((t, i) => t - (times[i] ?? 0));
		for (const g of gaps) expect(g).toBeGreaterThanOrEqual(60);
		expect(times.at(-1)).toBeGreaterThan(1900);
	});
	test("anything else reads as 30", () => {
		setFps(60);
		expect(getFps()).toBe(30);
		setFps(undefined);
		expect(getFps()).toBe(30);
		setFps(24);
		expect(getFps()).toBe(24);
	});
	test("a waiting request is not doubled, cancel stops it, and it can restart", () => {
		setFps(30);
		const d = display();
		const clock = new FrameClock(d.env);
		let calls = 0;
		const cb = () => calls++;
		clock.request(cb);
		clock.request(cb);
		expect(d.pending()).toBe(1);
		clock.cancel();
		expect(d.pending()).toBe(0);
		d.run(200);
		expect(calls).toBe(0);
		clock.request(cb);
		d.run(100);
		expect(calls).toBe(1);
	});
	test("cancel also stops a sleeping request", () => {
		setFps(15);
		const d = display();
		const clock = new FrameClock(d.env);
		let calls = 0;
		const draw = () => {
			calls++;
			clock.request(draw);
		};
		clock.request(draw);
		d.run(40); // drew once; now asleep until the next frame is due
		expect(calls).toBe(1);
		clock.cancel();
		expect(d.pending()).toBe(0);
		d.run(500);
		expect(calls).toBe(1);
	});
	test("after a long idle the first frame draws at once", () => {
		setFps(15);
		const d = display();
		const clock = new FrameClock(d.env);
		const seen: number[] = [];
		clock.request((t) => seen.push(t));
		d.run(100);
		d.run(5000);
		clock.request((t) => seen.push(t));
		d.run(40);
		expect(seen).toHaveLength(2);
	});
});
