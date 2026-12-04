import { describe, expect, test } from "bun:test";
import { BASE_SPEED, Pressure, RELEASE_AT, RELEASE_S, STEAM_AT, STILL_MS } from "../src/lib/eyes/pressure.ts";

const DT = 50; // the shell's pointer events: 20 Hz
/** The speeds below were written for a 900 px/s threshold; they scale with it. */
const K = BASE_SPEED / 900;

/** Shake the pointer: `swings` moves of `amp` px, one every 50 ms, alternating direction. Returns the end time. */
function shake(p: Pressure, from: number, swings: number, amp = 150 * K, every = 1) {
	let t = from;
	let x = 500;
	let dir = 1;
	p.sample(x, 300, t);
	for (let i = 0; i < swings; i++) {
		t += DT;
		if (i % every === 0) dir = -dir;
		x += dir * amp;
		p.sample(x, 300, t);
	}
	return t;
}

function drain(p: Pressure, from: number, ms: number) {
	let t = from;
	let release = false;
	for (; t < from + ms; t += 100) release = p.advance(t).release || release;
	return { t, release };
}

describe("pressure", () => {
	test("small or slow movement never builds any", () => {
		const p = new Pressure();
		let t = 0;
		p.sample(0, 0, t);
		for (let i = 0; i < 400; i++) {
			t += DT;
			p.sample(i % 2 ? 30 : 0, 0, t); // 30 px every 50 ms is 600 px/s, back and forth
		}
		expect(p.level).toBe(0);
		const q = new Pressure();
		q.sample(0, 0, 0);
		for (let i = 1; i <= 400; i++) q.sample(i * 20, 0, i * DT); // steady 400 px/s
		expect(q.level).toBe(0);
	});
	test("a fast swipe in one direction adds almost nothing, a shake adds a lot", () => {
		const swipe = new Pressure();
		swipe.sample(0, 0, 0);
		for (let i = 1; i <= 6; i++) swipe.sample(i * 120 * K, 0, i * DT); // 2.7× the threshold for 0.3 s
		expect(swipe.level).toBe(0);
		const shaken = new Pressure();
		shake(shaken, 0, 20);
		expect(shaken.level).toBeGreaterThan(0.7);
	});
	test("ordinary mouse use never builds any, however fast", () => {
		// A long reach across the screen at about 4000 px/s, curving a little.
		const reach = new Pressure();
		let t = 0;
		for (let i = 0; i <= 16; i++) {
			reach.sample(i * 200, 300 + Math.sin(i / 3) * 60, t);
			t += DT;
		}
		expect(reach.level).toBe(0);
		// Darting between links: 90° turns every 200 ms at 2500–5000 px/s, for 5 s.
		const browse = new Pressure();
		const dirs = [[1, 0], [0, 1], [-1, 0.2], [0.3, -1]];
		let x = 500;
		let y = 500;
		t = 0;
		for (let i = 0; i < 100; i++) {
			const [dx, dy] = dirs[Math.floor(i / 4) % 4];
			const step = i % 2 ? 125 : 250;
			x += dx * step;
			y += dy * step;
			browse.sample(x, y, t);
			t += DT;
		}
		expect(browse.level).toBe(0);
		// Events that arrive bunched up (the webview was busy) don't look faster than they were.
		const bunched = new Pressure();
		t = 0;
		for (let i = 0; i < 40; i++) {
			bunched.sample(i % 2 ? 90 : 0, 0, t); // 90 px per 50 ms poll is 1800 px/s, a brisk wiggle
			t += i % 2 ? 31 : 69;
		}
		expect(bunched.level).toBe(0);
	});
	test("one or two flicks back and forth are not a shake", () => {
		const p = new Pressure();
		shake(p, 0, 3);
		expect(p.level).toBe(0);
	});
	test("a harder shake builds faster than a lighter one", () => {
		const hard = new Pressure();
		const light = new Pressure();
		shake(hard, 0, 5, 200 * K);
		shake(light, 0, 5, 70 * K);
		expect(hard.level).toBeGreaterThan(light.level);
	});
	test("sensitivity scales the speed that counts, and 0 never builds", () => {
		const keen = new Pressure();
		keen.sensitivity = 2;
		const dull = new Pressure();
		dull.sensitivity = 0.5;
		const off = new Pressure();
		off.sensitivity = 0;
		for (const p of [keen, dull, off]) shake(p, 0, 12, 60 * K); // 1.3× the threshold
		expect(keen.level).toBeGreaterThan(0.2);
		expect(dull.level).toBe(0);
		expect(off.level).toBe(0);
	});
	test("samples closer than 30 ms are skipped, so a busy browser doesn't count extra", () => {
		const p = new Pressure();
		p.sample(0, 0, 0);
		for (let i = 1; i <= 60; i++) p.sample(i % 2 ? 40 : 0, 0, i * 5); // 5 ms apart: 8000 px/s if taken at face value
		expect(p.level).toBeLessThan(0.5);
		const q = new Pressure();
		q.sample(0, 0, 0);
		q.sample(1e9, 0, 5);
		expect(q.level).toBe(0);
	});
	test("a pause breaks the speed: nothing builds across a gap", () => {
		const p = new Pressure();
		p.sample(0, 0, 0);
		p.sample(5000, 0, 2000);
		expect(p.level).toBe(0);
	});
	test("garbage is ignored", () => {
		const p = new Pressure();
		p.sample(Number.NaN, 3, 0);
		p.sample(0, 0, 100);
		p.sample(Number.POSITIVE_INFINITY, 0, 200);
		expect(p.level).toBe(0);
	});
	test("it drains slowly while fast movement is recent", () => {
		const p = new Pressure();
		const end = shake(p, 0, 20);
		const before = p.level;
		p.advance(end);
		p.advance(end + 400);
		expect(p.level).toBeLessThan(before);
		expect(p.level).toBeGreaterThan(before - 0.1);
	});
	test("no release before the shaking has stopped for 600 ms", () => {
		const p = new Pressure();
		const end = shake(p, 0, 20);
		p.advance(end);
		expect(p.advance(end + STILL_MS - 50).release).toBe(false);
	});
	test("stopping with enough pressure lets off once, then falls to 0 over about 1.5 s", () => {
		const p = new Pressure();
		const end = shake(p, 0, 20);
		p.advance(end);
		const first = drain(p, end, STILL_MS + 200);
		expect(first.release).toBe(true);
		const peak = p.level;
		expect(peak).toBeGreaterThanOrEqual(RELEASE_AT);
		const rest = drain(p, first.t, RELEASE_S * 1000 + 300);
		expect(rest.release).toBe(false);
		expect(p.level).toBe(0);
		expect(p.active).toBe(false);
	});
	test("below the release level it only drains away, no puff", () => {
		const p = new Pressure();
		const end = shake(p, 0, 4, 120 * K, 1);
		p.advance(end);
		expect(p.level).toBeGreaterThan(0);
		expect(p.level).toBeLessThan(RELEASE_AT);
		const r = drain(p, end, 5000);
		expect(r.release).toBe(false);
		expect(p.level).toBe(0);
	});
	test("shaking again during the fall builds on from where it is", () => {
		const p = new Pressure();
		const end = shake(p, 0, 20);
		p.advance(end);
		const { t } = drain(p, end, STILL_MS + 300);
		const mid = p.level;
		expect(mid).toBeGreaterThan(0);
		shake(p, t + 100, 10);
		expect(p.level).toBeGreaterThan(mid);
	});
	test("a shake long after the last one builds again", () => {
		const p = new Pressure();
		let t = shake(p, 0, 30);
		p.advance(t);
		t = drain(p, t, 5000).t;
		expect(p.level).toBe(0);
		t += 10 * 60_000;
		t = shake(p, t, 30);
		expect(p.advance(t).level).toBeGreaterThan(RELEASE_AT);
	});
	test("it can reach steam, and reset forgets it", () => {
		const p = new Pressure();
		shake(p, 0, 30);
		expect(p.level).toBeGreaterThan(STEAM_AT);
		expect(p.level).toBeLessThanOrEqual(1);
		p.reset();
		expect(p.level).toBe(0);
		expect(p.advance(10_000)).toEqual({ level: 0, release: false, peak: 0 });
	});
});
