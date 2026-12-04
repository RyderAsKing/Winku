import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { defaultMotion, type Motion, type MotionName, type Tune } from "../src/lib/eyes/motion.ts";

// The controller reads matchMedia at construction.
(globalThis as unknown as { window: unknown }).window = {
	matchMedia: () => ({ matches: false, addEventListener() {} }),
};
const { EyeController } = await import("../src/lib/eyes/controller.svelte.ts");

interface Timer {
	id: number;
	ms: number;
	fn: () => void;
}
let timers: Timer[] = [];
let nextId = 1;
const realSet = globalThis.setTimeout;
const realClear = globalThis.clearTimeout;

beforeEach(() => {
	timers = [];
	(globalThis as unknown as { setTimeout: unknown }).setTimeout = (fn: () => void, ms: number) => {
		timers.push({ id: nextId, ms, fn });
		return nextId++;
	};
	(globalThis as unknown as { clearTimeout: unknown }).clearTimeout = (id: number) => {
		timers = timers.filter((t) => t.id !== id);
	};
});
afterEach(() => {
	globalThis.setTimeout = realSet;
	globalThis.clearTimeout = realClear;
});

function motion(patch: Partial<Record<MotionName, Partial<Tune>>> = {}): Motion {
	const m = defaultMotion();
	for (const [k, v] of Object.entries(patch)) Object.assign(m[k as MotionName], v);
	return m;
}

function make(m: Motion) {
	const calls: string[] = [];
	const c = new EyeController();
	c.attach({
		blink: () => calls.push("blink"),
		glance: () => calls.push("glance"),
		noted() {},
		yawn() {},
		wipe() {},
		doubleBlink: () => calls.push("double"),
		centre: () => ({ x: 0, y: 0, size: 30 }),
	});
	c.configure({ effects: "lively", hidden: false, motion: m });
	return { c, calls };
}

/** The idle timer: the one with a 5-12 s delay (scaled by frequency). */
const idle = (lo: number, hi: number) => timers.filter((t) => t.ms >= lo && t.ms <= hi);

describe("idle blink and glance", () => {
	test("both off schedules nothing", () => {
		make(motion({ blink: { on: false }, glance: { on: false } }));
		expect(idle(0, 20_000)).toHaveLength(0);
	});
	test("only blinks when glance is off, only glances when blink is off", () => {
		for (const [off, want] of [["glance", "blink"], ["blink", "glance"]] as const) {
			timers = [];
			const { calls } = make(motion({ [off]: { on: false } }));
			for (let i = 0; i < 5; i++) {
				const t = idle(0, 20_000).at(-1);
				expect(t).toBeDefined();
				t?.fn();
			}
			expect(calls.length).toBeGreaterThan(0);
			expect(new Set(calls)).toEqual(new Set([want]));
		}
	});
	test("the interval divides by the frequency", () => {
		make(motion({ blink: { on: true, frequency: 2 }, glance: { on: false } }));
		const t = idle(0, 20_000)[0];
		expect(t?.ms).toBeGreaterThanOrEqual(2500);
		expect(t?.ms).toBeLessThanOrEqual(6000);
		timers = [];
		make(motion({ blink: { on: true, frequency: 0.25 }, glance: { on: false } }));
		const slow = idle(0, 60_000)[0];
		expect(slow?.ms).toBeGreaterThanOrEqual(20_000);
	});
	test("reduce motion stops it", () => {
		const { c } = make(motion());
		c.reduceMotion = true;
		c.configure({ effects: "lively", hidden: false, motion: motion() });
		expect(idle(0, 20_000)).toHaveLength(0);
	});
});

describe("micro-faces", () => {
	test("off schedules nothing; on schedules 45-75 s divided by frequency", () => {
		make(motion({ micro: { on: false } }));
		expect(timers.filter((t) => t.ms >= 13_000 && t.ms <= 100_000)).toHaveLength(0);
		timers = [];
		make(motion({ micro: { on: true, frequency: 3 } }));
		const t = timers.find((x) => x.ms >= 13_000 && x.ms <= 100_000);
		expect(t?.ms).toBeGreaterThanOrEqual(15_000);
		expect(t?.ms).toBeLessThanOrEqual(25_000);
	});
	test("a micro face scales with intensity, then returns to 1", () => {
		const { c } = make(motion({ micro: { on: true, intensity: 1.5 } }));
		c.playMicro("curious");
		expect(c.microScale).toBe(1.5);
		const reset = timers.find((t) => t.ms === 1700);
		reset?.fn();
		expect(c.microScale).toBe(1);
	});
});

describe("pointer and caret", () => {
	test("the pointer switch decides whether the eyes follow", () => {
		expect(make(motion()).c.follows).toBe(true);
		expect(make(motion({ pointer: { on: false } })).c.follows).toBe(false);
	});
	test("a caret glance aims at the caret and pauses the pointer follow", () => {
		const c = make(motion()).c;
		c.caretAt({ x: 300, y: 0 });
		expect(c.gaze[0]).toBeGreaterThan(0);
		expect(c.follows).toBe(false);
	});
	test("caret glance holds 2.5 s divided by speed, and off ignores it", () => {
		const fast = make(motion({ caret: { on: true, speed: 2 } })).c;
		fast.caretAt({ x: 300, y: 0 });
		expect(timers.some((t) => t.ms === 1250)).toBe(true);
		timers = [];
		const off = make(motion({ caret: { on: false } })).c;
		off.caretAt({ x: 300, y: 0 });
		expect(off.gaze).toEqual([0, 0]);
		expect(timers.some((t) => t.ms === 2500)).toBe(false);
	});
	test("Battery saver ignores both whatever the switches say", () => {
		const c = new EyeController();
		c.attach({ blink() {}, glance() {}, noted() {}, yawn() {}, wipe() {}, doubleBlink() {}, centre: () => ({ x: 0, y: 0, size: 30 }) });
		c.configure({ effects: "saver", hidden: false, motion: motion() });
		c.caretAt({ x: 400, y: 0 });
		expect(c.gaze).toEqual([0, 0]);
		expect(c.follows).toBe(false);
	});
});

describe("hover", () => {
	const HOVER_MS = 250;
	test("shows after a short rest, and leaving clears it", () => {
		const { c } = make(motion());
		c.hoverEnter();
		expect(c.state).toBe("idle");
		timers.find((t) => t.ms === HOVER_MS)?.fn();
		expect(c.state).toBe("hover");
		c.hoverLeave();
		expect(c.state).toBe("idle");
	});
	test("leaving before the rest cancels it", () => {
		const { c } = make(motion());
		c.hoverEnter();
		c.hoverLeave();
		expect(timers.some((t) => t.ms === HOVER_MS)).toBe(false);
		expect(c.hovering).toBe(false);
	});
	test("off means never", () => {
		const { c } = make(motion({ hover: { on: false } }));
		c.hoverEnter();
		expect(timers.some((t) => t.ms === HOVER_MS)).toBe(false);
		expect(c.state).toBe("idle");
	});
	test("switching it off while hovering drops the look", () => {
		const { c } = make(motion());
		c.hoverEnter();
		timers.find((t) => t.ms === HOVER_MS)?.fn();
		c.configure({ effects: "lively", hidden: false, motion: motion({ hover: { on: false } }) });
		expect(c.state).toBe("idle");
	});
	test("yields to activity, moods and micro-faces, then comes back", () => {
		const { c } = make(motion());
		c.hoverEnter();
		timers.find((t) => t.ms === HOVER_MS)?.fn();
		c.setActivity("thinking");
		expect(c.state).toBe("thinking");
		c.setActivity("speaking");
		expect(c.state).toBe("speaking");
		c.setActivity("idle");
		expect(c.state).toBe("hover");
		c.playMicro("curious");
		expect(c.state).toBe("curious");
		timers.find((t) => t.ms === 1300)?.fn();
		expect(c.state).toBe("hover");
	});
	test("a sleeping pair stays asleep until woken, then shows it", () => {
		const { c } = make(motion());
		c.sleeping = true;
		c.hoverEnter();
		timers.find((t) => t.ms === HOVER_MS)?.fn();
		expect(c.state).toBe("sleeping");
		c.touch();
		expect(c.state).toBe("hover");
	});
	test("Battery saver and reduced motion get a still pose, Lively does not", () => {
		const lively = make(motion()).c;
		expect(lively.hoverStill).toBe(false);
		const saver = new EyeController();
		saver.configure({ effects: "saver", hidden: false, motion: motion() });
		expect(saver.hoverStill).toBe(true);
		lively.reduceMotion = true;
		expect(lively.hoverStill).toBe(true);
	});
});
