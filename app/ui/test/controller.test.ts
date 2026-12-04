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

/** Timers in a delay range. With Math.random() at 0.5 a blink gap is 5000 ms and a glance gap 8500 ms (÷ frequency). */
const idle = (lo: number, hi: number) => timers.filter((t) => t.ms >= lo && t.ms <= hi);

function withRandom<T>(value: number | (() => number), fn: () => T): T {
	const real = Math.random;
	Math.random = typeof value === "number" ? () => value : value;
	try {
		return fn();
	} finally {
		Math.random = real;
	}
}

describe("idle blink and glance", () => {
	test("both off schedules nothing", () => {
		make(motion({ blink: { on: false }, glance: { on: false } }));
		expect(idle(0, 20_000)).toHaveLength(0);
	});
	test("each has its own timer: blink only, glance only, or both", () => {
		withRandom(0.5, () => {
			make(motion({ glance: { on: false } }));
			expect(idle(0, 20_000).map((t) => t.ms)).toEqual([5000]);
			timers = [];
			make(motion({ blink: { on: false } }));
			expect(idle(0, 20_000).map((t) => t.ms)).toEqual([8500]);
			timers = [];
			make(motion());
			expect(idle(0, 20_000).map((t) => t.ms).sort((a, b) => a - b)).toEqual([5000, 8500]);
		});
	});
	test("firing plays only its own move", () => {
		withRandom(0.5, () => {
			const { calls } = make(motion());
			idle(4000, 6000)[0]?.fn();
			expect(calls).toEqual(["blink"]);
			idle(8000, 9000)[0]?.fn();
			expect(calls).toEqual(["blink", "glance"]);
		});
	});
	test("a blink firing never restarts the glance timer", () => {
		withRandom(0.5, () => {
			make(motion());
			const glance = idle(8000, 9000)[0];
			for (let i = 0; i < 3; i++) idle(4000, 6000)[0]?.fn();
			expect(timers).toContain(glance!);
		});
	});
	test("each interval divides by its own frequency", () => {
		withRandom(0.5, () => {
			make(motion({ blink: { on: true, frequency: 2 }, glance: { on: true, frequency: 0.5 } }));
			expect(idle(0, 30_000).map((t) => t.ms).sort((a, b) => a - b)).toEqual([2500, 17_000]);
		});
	});
	test("blink gaps are uneven: short ones and rare long ones", () => {
		const short = withRandom(0.1, () => {
			make(motion({ glance: { on: false } }));
			return idle(0, 20_000)[0]?.ms ?? 0;
		});
		expect(short).toBeGreaterThanOrEqual(3000);
		expect(short).toBeLessThanOrEqual(7000);
		timers = [];
		const long = withRandom(0.95, () => {
			make(motion({ glance: { on: false } }));
			return idle(0, 20_000)[0]?.ms ?? 0;
		});
		expect(long).toBeGreaterThanOrEqual(8000);
	});
	test("some blinks are double or half", () => {
		const seen = new Set<string>();
		for (const [r, want] of [[0.05, "double"], [0.15, "blink"], [0.5, "blink"]] as const) {
			timers = [];
			const kinds: string[] = [];
			const c = new EyeController();
			c.attach({
				blink: (k) => kinds.push(`blink:${k}`),
				glance() {},
				noted() {},
				yawn() {},
				wipe() {},
				doubleBlink: (n) => kinds.push(`double:${n}`),
				centre: () => ({ x: 0, y: 0, size: 30 }),
			});
			withRandom(r, () => {
				c.configure({ effects: "lively", hidden: false, motion: motion({ glance: { on: false } }) });
				idle(0, 20_000)[0]?.fn();
			});
			seen.add(kinds[0] ?? "none");
			expect(kinds[0]?.startsWith(want === "double" ? "double" : "blink")).toBe(true);
		}
		expect(seen.has("blink:half")).toBe(true);
		expect(seen.has("double:true")).toBe(true);
	});
	test("reduce motion stops it", () => {
		const { c } = make(motion());
		c.reduceMotion = true;
		c.configure({ effects: "lively", hidden: false, motion: motion() });
		expect(idle(0, 20_000)).toHaveLength(0);
	});
});

describe("blink after a big saccade", () => {
	const jump = (m: Motion, r: number) => {
		const calls: string[] = [];
		const c = new EyeController();
		c.attach({
			blink: () => calls.push("blink"),
			glance() {},
			noted() {},
			yawn() {},
			wipe() {},
			doubleBlink: () => calls.push("double"),
			centre: () => ({ x: 0, y: 0, size: 30 }),
		});
		c.configure({ effects: "lively", hidden: false, motion: m });
		timers = [];
		withRandom(r, () => c.saccaded([0, 0], [0.2, 0])); // far: a big jump from centre
		const t = timers.find((x) => x.ms === 60);
		withRandom(0.5, () => t?.fn());
		return { calls, scheduled: t !== undefined };
	};
	test("sometimes (30%), a moment after the jump", () => {
		expect(jump(motion(), 0.1)).toEqual({ calls: ["blink"], scheduled: true });
		expect(jump(motion(), 0.5).scheduled).toBe(false);
	});
	test("needs saccades and blinks on", () => {
		expect(jump(motion({ saccade: { on: false } }), 0.1).scheduled).toBe(false);
		expect(jump(motion({ blink: { on: false } }), 0.1).scheduled).toBe(false);
	});
	test("a small move does not", () => {
		const c = new EyeController();
		c.attach({ blink() {}, glance() {}, noted() {}, yawn() {}, wipe() {}, doubleBlink() {}, centre: () => ({ x: 0, y: 0, size: 30 }) });
		c.configure({ effects: "lively", hidden: false, motion: motion() });
		timers = [];
		withRandom(0.1, () => c.saccaded([0, 0], [0.004, 0]));
		expect(timers.some((x) => x.ms === 60)).toBe(false);
	});
});

describe("micro-faces", () => {
	test("off schedules nothing; on schedules 45-75 s divided by frequency", () => {
		make(motion({ micro: { on: false }, blink: { on: false }, glance: { on: false } }));
		expect(timers.filter((t) => t.ms >= 13_000 && t.ms <= 100_000)).toHaveLength(0);
		timers = [];
		make(motion({ micro: { on: true, frequency: 3 }, blink: { on: false }, glance: { on: false } }));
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

describe("confusion", () => {
	const handle = (calls: string[]) => ({
		blink() {},
		glance() {},
		noted() {},
		yawn() {},
		wipe() {},
		doubleBlink() {},
		exhale: () => calls.push("exhale"),
		centre: () => ({ x: 0, y: 0, size: 30 }),
	});
	function make2(m: Motion, effects: "lively" | "saver" = "lively") {
		const calls: string[] = [];
		const c = new EyeController();
		c.attach(handle(calls));
		c.configure({ effects, hidden: false, motion: m });
		return { c, calls };
	}
	/** A very fast shake at 20 Hz, swings of 300 px reversing every other sample; returns the end time. */
	function shake(c: InstanceType<typeof EyeController>, from: number, swings: number) {
		let t = from;
		let x = 500;
		c.pointerAt({ x, y: 300 }, t);
		for (let i = 0; i < swings; i++) {
			t += 50;
			x += (Math.floor(i / 2) % 2 ? -1 : 1) * 300;
			c.pointerAt({ x, y: 300 }, t);
		}
		return t;
	}

	test("shaking builds pressure and the strained look; calm slow movement does not", () => {
		const { c } = make2(motion());
		let t = 0;
		for (let i = 0; i < 40; i++) c.pointerAt({ x: 100 + i * 10, y: 100 }, (t += 50));
		expect(c.pressure).toBe(0);
		expect(c.state).toBe("idle");
		shake(c, t, 16);
		expect(c.pressure).toBeGreaterThan(0.15);
		expect(c.state).toBe("strained");
	});
	test("a quick reach across the screen is not a shake", () => {
		const { c } = make2(motion());
		let t = 0;
		for (let i = 0; i < 16; i++) c.pointerAt({ x: (i % 2 ? 1 : 0) * 100, y: 300 }, (t += 50)); // 2000 px/s back and forth
		expect(c.pressure).toBe(0);
	});
	test("held, the eyes blush and shaking builds no pressure; dropped, they rest", () => {
		const { c } = make2(motion());
		c.setHeld(true);
		expect(c.state).toBe("embarrassed");
		shake(c, 0, 24);
		expect(c.pressure).toBe(0);
		c.setHeld(false);
		expect(c.state).toBe("idle");
		const { c: off } = make2(motion({ held: { on: false } }));
		off.setHeld(true);
		expect(off.state).toBe("idle");
	});
	test("when the shaking stops it lets off a puff, then a relieved look, then rest", () => {
		const { c, calls } = make2(motion());
		const end = shake(c, 0, 24);
		expect(c.pressure).toBeGreaterThan(0.35);
		c.advancePressure(end + 100);
		c.advancePressure(end + 800);
		expect(calls).toEqual(["exhale"]);
		expect(c.state).toBe("relieved");
		timers.find((t) => t.ms === 1000)?.fn();
		expect(c.relieved).toBe(false);
		c.advancePressure(end + 2200);
		c.advancePressure(end + 2400);
		c.advancePressure(end + 3000);
		expect(c.pressure).toBe(0);
		expect(c.state).toBe("idle");
	});
	test("while there is pressure it keeps itself going on one-off timers, and stops at 0", () => {
		const { c } = make2(motion());
		const end = shake(c, 0, 24);
		expect(timers.some((t) => t.ms === 100)).toBe(true);
		c.advancePressure(end + 800);
		c.advancePressure(end + 5000);
		timers = timers.filter((t) => t.ms !== 1000);
		c.advancePressure(end + 6000);
		expect(c.pressure).toBe(0);
		expect(timers.some((t) => t.ms === 100)).toBe(false);
	});
	test("off, Battery saver, hidden or no motion never build any", () => {
		const off = make2(motion({ confusion: { on: false } })).c;
		shake(off, 0, 24);
		expect(off.pressure).toBe(0);
		const saver = make2(motion(), "saver").c;
		shake(saver, 0, 24);
		expect(saver.pressure).toBe(0);
		const reduced = make2(motion()).c;
		reduced.reduceMotion = true;
		shake(reduced, 0, 24);
		expect(reduced.pressure).toBe(0);
	});
	test("it works with Follow the pointer off, and then the gaze does not follow", () => {
		const { c } = make2(motion({ pointer: { on: false } }));
		shake(c, 0, 24);
		expect(c.pressure).toBeGreaterThan(0.35);
		expect(c.gaze).toEqual([0, 0]);
	});
	test("sensitivity scales it", () => {
		const keen = make2(motion({ confusion: { on: true, intensity: 2 } })).c;
		const dull = make2(motion({ confusion: { on: true, intensity: 0.5 } })).c;
		shake(keen, 0, 10);
		shake(dull, 0, 10);
		expect(keen.pressure).toBeGreaterThan(dull.pressure);
	});
	test("any activity wins and clears it; a mood or micro-face shows over it", () => {
		const { c } = make2(motion());
		shake(c, 0, 16);
		expect(c.state).toBe("strained");
		c.playMicro("curious");
		expect(c.state).toBe("curious");
		timers.find((t) => t.ms === 1300)?.fn();
		expect(c.state).toBe("strained");
		c.setActivity("thinking");
		expect(c.state).toBe("thinking");
		expect(c.pressure).toBe(0);
		c.setActivity("idle");
		expect(c.state).toBe("idle");
		// While busy, shaking adds nothing.
		c.setActivity("speaking");
		shake(c, 10_000, 16);
		expect(c.pressure).toBe(0);
	});
	test("switching it off, or going to Battery saver, drops it at once", () => {
		const { c } = make2(motion());
		shake(c, 0, 16);
		c.configure({ effects: "lively", hidden: false, motion: motion({ confusion: { on: false } }) });
		expect(c.pressure).toBe(0);
		expect(c.state).toBe("idle");
		c.configure({ effects: "lively", hidden: false, motion: motion() });
		shake(c, 5000, 16);
		expect(c.pressure).toBeGreaterThan(0);
		c.configure({ effects: "saver", hidden: false, motion: motion() });
		expect(c.pressure).toBe(0);
	});
});
