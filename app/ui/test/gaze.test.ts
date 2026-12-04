import { describe, expect, test } from "bun:test";
import {
	BIG_SACCADE,
	blinkGap,
	blinkKind,
	FIXATION_MIN,
	GAZE_MAX,
	gazeToward,
	glanceFrames,
	holdIfSmall,
	jumpMs,
	SACCADE_OVERSHOOT,
	SACCADE_SETTLE_MS,
	saccadeFrames,
	TICKLE_COOLDOWN_MS,
	TickleDetector,
} from "../src/lib/eyes/gaze.ts";

const EYE = 24;

describe("gazeToward", () => {
	test("a pointer on the eyes keeps them centred", () => {
		expect(gazeToward(0, 0, EYE)).toEqual([0, 0]);
		expect(gazeToward(1, 1, EYE)).toEqual([0, 0]);
	});
	test("looks toward the pointer", () => {
		const [x, y] = gazeToward(200, 0, EYE);
		expect(x).toBeGreaterThan(0);
		expect(y).toBe(0);
		const [a, b] = gazeToward(-100, -100, EYE);
		expect(a).toBeLessThan(0);
		expect(b).toBeLessThan(0);
	});
	test("turns more with distance, smoothly, and never past the range", () => {
		let before = 0;
		for (let px = 10; px <= 2000; px += 10) {
			const x = gazeToward(px, 0, EYE)[0];
			expect(x).toBeGreaterThanOrEqual(before);
			// No sudden stop: each 10 px step changes the turn by a small amount.
			expect(x - before).toBeLessThan(0.02);
			before = x;
		}
		for (const [dx, dy] of [[1e6, 1e6], [-1e6, 5], [5, -1e6]]) {
			const [x, y] = gazeToward(dx, dy, EYE);
			expect(Math.abs(x)).toBeLessThanOrEqual(GAZE_MAX[0]);
			expect(Math.abs(y)).toBeLessThanOrEqual(GAZE_MAX[1]);
		}
		expect(gazeToward(1e6, 0, EYE)[0]).toBeCloseTo(GAZE_MAX[0], 3);
	});
	test("bigger eyes reach further", () => {
		expect(gazeToward(100, 0, EYE * 2)[0]).toBeLessThan(gazeToward(100, 0, EYE)[0]);
	});
	test("bad sizes and positions don't produce NaN", () => {
		expect(gazeToward(10, 10, 0)).toEqual([0, 0]);
		expect(gazeToward(Number.NaN, 1, EYE)).toEqual([0, 0]);
		expect(gazeToward(Number.POSITIVE_INFINITY, 1, EYE)).toEqual([0, 0]);
	});
});

/** Rubs back and forth across `width` px, `strokes` times, `stepMs` apart per 6 px step. */
function rub(d: TickleDetector, { start = 0, strokes = 6, width = 60, stepMs = 8 } = {}): { tickled: boolean; t: number } {
	let t = start;
	let tickled = false;
	let x = 0;
	for (let s = 0; s < strokes; s++) {
		const dir = s % 2 === 0 ? 1 : -1;
		for (let moved = 0; moved < width; moved += 6) {
			x += 6 * dir;
			t += stepMs;
			if (d.move(t, x, 10)) tickled = true;
		}
	}
	return { tickled, t };
}

describe("TickleDetector", () => {
	test("a quick rub back and forth tickles", () => {
		const d = new TickleDetector(EYE);
		d.move(0, 0, 10);
		expect(rub(d).tickled).toBe(true);
	});
	test("passing over the eyes once doesn't", () => {
		const d = new TickleDetector(EYE);
		let tickled = false;
		for (let i = 0; i <= 40; i++) tickled ||= d.move(i * 10, i * 6, 10);
		expect(tickled).toBe(false);
	});
	test("a slow rub doesn't", () => {
		const d = new TickleDetector(EYE);
		d.move(0, 0, 10);
		expect(rub(d, { stepMs: 120 }).tickled).toBe(false);
	});
	test("jitter in place doesn't", () => {
		const d = new TickleDetector(EYE);
		let tickled = false;
		for (let i = 0; i < 200; i++) tickled ||= d.move(i * 5, i % 2 === 0 ? 0 : 2, 10);
		expect(tickled).toBe(false);
	});
	test("one tickle, then a cooldown", () => {
		const d = new TickleDetector(EYE);
		d.move(0, 0, 10);
		const first = rub(d, { strokes: 6 });
		expect(first.tickled).toBe(true);
		// Keeps rubbing straight on: no second tickle inside the cooldown.
		const again = rub(d, { start: first.t, strokes: 4 });
		expect(again.tickled).toBe(false);
		d.reset();
		d.move(first.t + TICKLE_COOLDOWN_MS + 10, 0, 10);
		expect(rub(d, { start: first.t + TICKLE_COOLDOWN_MS + 10 }).tickled).toBe(true);
	});
});

describe("saccades", () => {
	test("tiny changes hold still, real ones move", () => {
		expect(holdIfSmall([0.1, 0], [0.1 + FIXATION_MIN / 2, 0])).toEqual([0.1, 0]);
		expect(holdIfSmall([0.1, 0], [0.1 + FIXATION_MIN * 2, 0])).toEqual([0.1 + FIXATION_MIN * 2, 0]);
		expect(BIG_SACCADE).toBeGreaterThan(FIXATION_MIN);
	});
	test("the jump takes 40-70 ms, longer for longer jumps, divided by the speed", () => {
		expect(jumpMs(0, 1)).toBe(40);
		expect(jumpMs(10, 1)).toBe(70);
		expect(jumpMs(0.1, 1)).toBeGreaterThan(40);
		expect(jumpMs(0.1, 1)).toBeLessThan(70);
		expect(jumpMs(0.1, 2)).toBeCloseTo(jumpMs(0.1, 1) / 2, 6);
	});
	test("a saccade starts at the old gaze, overshoots by about 5%, settles on the new one", () => {
		const f = saccadeFrames([0, 0], [0.2, 0.1], 30, 1);
		const [a, over, end] = f.keyframes;
		expect(a?.transform).toBe("translate(0px, 0px)");
		expect(SACCADE_OVERSHOOT).toBe(0.05);
		expect(over?.transform).toBe("translate(6.3px, 3.15px)");
		expect(end?.transform).toBe("translate(6px, 3px)");
		expect(a?.offset).toBe(0);
		expect(end?.offset).toBe(1);
		const jump = jumpMs(Math.hypot(0.2, 0.1), 1);
		expect(f.duration).toBe(jump + SACCADE_SETTLE_MS);
		expect(over?.offset).toBeCloseTo(jump / f.duration, 3);
	});
	test("a faster speed shortens the jump but not the settle", () => {
		const slow = saccadeFrames([0, 0], [0.2, 0], 30, 0.5);
		const fast = saccadeFrames([0, 0], [0.2, 0], 30, 2);
		expect(fast.duration).toBeLessThan(slow.duration);
		expect(fast.duration).toBeGreaterThan(SACCADE_SETTLE_MS);
	});
	test("a glance jumps out, holds, and jumps back to rest, with ordered offsets", () => {
		const f = glanceFrames([0.16, 0.02], 30, 1, 1100);
		expect(f.duration).toBe(1100);
		expect(f.keyframes[0]?.transform).toBe("translate(0px, 0px)");
		expect(f.keyframes.at(-1)?.transform).toBe("translate(0px, 0px)");
		const offsets = f.keyframes.map((k) => k.offset);
		expect(offsets).toEqual([...offsets].sort((x, y) => x - y));
		expect(offsets[0]).toBe(0);
		expect(offsets.at(-1)).toBe(1);
		expect(f.keyframes.some((k) => k.transform === "translate(4.8px, 0.6px)")).toBe(true);
	});
});

describe("natural blinks", () => {
	test("gaps are mostly 3-7 s with occasional 8-15 s ones", () => {
		expect(blinkGap(0, 0)).toBe(3000);
		expect(blinkGap(0.84, 1)).toBe(7000);
		expect(blinkGap(0.85, 0)).toBe(8000);
		expect(blinkGap(0.99, 1)).toBe(15000);
		// A seeded run: about 85% short, and the long tail pulls the mean above the short range's.
		let seed = 12345;
		const rand = () => ((seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296);
		const gaps = Array.from({ length: 4000 }, () => blinkGap(rand(), rand()));
		const short = gaps.filter((g) => g <= 7000).length / gaps.length;
		expect(short).toBeGreaterThan(0.8);
		expect(short).toBeLessThan(0.9);
		const mean = gaps.reduce((s, g) => s + g, 0) / gaps.length;
		expect(mean).toBeGreaterThan(5000);
		expect(mean).toBeLessThan(7500);
	});
	test("about 12% double and 8% half blinks", () => {
		let seed = 777;
		const rand = () => ((seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296);
		const kinds = Array.from({ length: 10000 }, () => blinkKind(rand()));
		const share = (k: string) => kinds.filter((x) => x === k).length / kinds.length;
		expect(share("double")).toBeGreaterThan(0.1);
		expect(share("double")).toBeLessThan(0.14);
		expect(share("half")).toBeGreaterThan(0.06);
		expect(share("half")).toBeLessThan(0.1);
	});
});
