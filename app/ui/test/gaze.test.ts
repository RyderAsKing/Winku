import { describe, expect, test } from "bun:test";
import { GAZE_REACH, gazeToward, TICKLE_COOLDOWN_MS, TickleDetector } from "../src/lib/eyes/gaze.ts";

const EYE = 24;

describe("gazeToward", () => {
	test("a pointer on the eyes keeps them centred", () => {
		expect(gazeToward(0, 0, EYE)).toEqual([0, 0]);
	});
	test("far away, the eyes turn all the way, and never further", () => {
		const [x, y] = gazeToward(5000, 0, EYE);
		expect(x).toBeCloseTo(GAZE_REACH, 3);
		expect(y).toBe(0);
		const [dx, dy] = gazeToward(-3000, -3000, EYE);
		expect(Math.hypot(dx, dy / 0.65)).toBeLessThanOrEqual(GAZE_REACH + 1e-3);
		expect(dx).toBeLessThan(0);
		expect(dy).toBeLessThan(0);
	});
	test("nearer, a smaller turn", () => {
		expect(gazeToward(EYE * 2, 0, EYE)[0]).toBeLessThan(gazeToward(EYE * 8, 0, EYE)[0]);
	});
	test("vertical movement is a little smaller", () => {
		expect(gazeToward(0, 5000, EYE)[1]).toBeCloseTo(GAZE_REACH * 0.65, 3);
	});
	test("bad sizes don't produce NaN", () => {
		expect(gazeToward(10, 10, 0)).toEqual([0, 0]);
		expect(gazeToward(Number.NaN, 1, EYE)).toEqual([0, 0]);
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
