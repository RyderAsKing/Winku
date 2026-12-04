import { describe, expect, test } from "bun:test";
import { alphaFor, BURST_MS, burstField, type DotBurst, dotBurstFor, dotLoopFor, EDGE, type Field, loopField, noise, PITCH, quiet, quietFor, UNDER_TEXT } from "../src/lib/eyes/dots.ts";

const bar: Field = { length: 434, half: 28, level: 0.6, strength: 1 };
const pill: Field = { length: 46, half: 28, level: 0.6, strength: 0.5 };
const bursts = Object.keys(BURST_MS) as DotBurst[];

/** Every dot of a face, as offsets from the eyes. */
function grid(f: Field) {
	const dots: [number, number][] = [];
	for (let ax = -40; ax <= f.length; ax += PITCH) for (let ay = -f.half; ay <= f.half; ay += PITCH) dots.push([ax, ay]);
	return dots;
}

describe("dot field", () => {
	test.each(bursts)("%s stays 0…1 and is dark again when it ends", (kind) => {
		for (const f of [bar, pill]) {
			for (const p of [0, 0.25, 0.5, 0.75]) for (const [ax, ay] of grid(f)) {
				const b = burstField(kind, ax, ay, p, f);
				expect(b).toBeGreaterThanOrEqual(0);
				expect(b).toBeLessThanOrEqual(1);
			}
			for (const [ax, ay] of grid(f)) expect(burstField(kind, ax, ay, 1, f)).toBeCloseTo(0, 2);
		}
	});

	test.each(bursts)("%s lights something on the way", (kind) => {
		const lit = [0.15, 0.3, 0.5].some((p) => grid(bar).some(([ax, ay]) => burstField(kind, ax, ay, p, bar) > 0.2));
		expect(lit).toBe(true);
	});

	test.each(["listening", "thinking", "speaking"] as const)("%s stays 0…1 and is brightest by the eyes", (kind) => {
		let near = 0;
		let far = 0;
		for (const t of [0, 0.4, 0.9, 1.7]) for (const [ax, ay] of grid(bar)) {
			const b = loopField(kind, ax, ay, t, bar);
			expect(b).toBeGreaterThanOrEqual(0);
			expect(b).toBeLessThanOrEqual(1);
			if (ax < bar.length / 3) near += b;
			else if (ax > (bar.length * 2) / 3) far += b;
		}
		expect(near).toBeGreaterThan(far);
	});

	test("drawing plots bars along the bar that rise from the bottom, then go dark", () => {
		const f = { ...bar, eyes: 46 };
		const lit = (t: number) => grid(f).filter(([ax, ay]) => loopField("drawing", ax, ay, t, f) > 0.2);
		for (const t of [0.3, 1, 2, 2.9]) for (const [ax, ay] of grid(f)) {
			const b = loopField("drawing", ax, ay, t, f);
			expect(b).toBeGreaterThanOrEqual(0);
			expect(b).toBeLessThanOrEqual(1);
			// Nothing over the eyes.
			if (ax < 46) expect(b).toBe(0);
		}
		// It starts from nothing and plots further along the bar as it goes.
		expect(lit(0).length).toBe(0);
		const reach = (t: number) => Math.max(0, ...lit(t).map(([ax]) => ax));
		expect(reach(1.2)).toBeGreaterThan(reach(0.3));
		// Bars stand on the bottom edge.
		expect(lit(1.2).some(([, ay]) => ay > f.half - 10)).toBe(true);
		// Dark again at the end of each pass.
		expect(lit(2.999).length).toBe(0);
	});

	test("only Drawing may shine in full along the top and bottom edges, clear of the message", () => {
		expect(quietFor("drawing", 200, EDGE + 2, 46)).toBe(1);
		expect(quietFor("drawing", 200, -(EDGE + 2), 46)).toBe(1);
		expect(quietFor("drawing", 200, 0, 46)).toBe(quiet(200, 46));
		expect(quietFor("thinking", 200, EDGE + 2, 46)).toBe(quiet(200, 46));
		expect(dotLoopFor("drawing")).toBe("drawing");
	});

	test("listening grows with the voice", () => {
		const sum = (level: number) => grid(bar).reduce((n, [ax, ay]) => n + loopField("listening", ax, ay, 0.5, { ...bar, level }), 0);
		expect(sum(1)).toBeGreaterThan(sum(0));
	});

	test("a higher thinking level sweeps further", () => {
		const reach = (strength: number) => Math.max(...grid(bar).filter(([ax, ay]) => burstField("level", ax, ay, 0.6, { ...bar, strength }) > 0.1).map(([ax]) => ax));
		expect(reach(1)).toBeGreaterThan(reach(0));
	});

	test("noise is smooth and repeatable", () => {
		expect(noise(3.2, 1.7)).toBe(noise(3.2, 1.7));
		expect(Math.abs(noise(3.2, 1.7) - noise(3.21, 1.7))).toBeLessThan(0.05);
	});

	test("loops while working, bursts for moods; nothing at idle", () => {
		expect(dotLoopFor("thinking")).toBe("thinking");
		expect(dotLoopFor("idle")).toBeNull();
		expect(dotLoopFor("sleeping")).toBeNull();
		expect(dotBurstFor("error")).toBe("error");
		expect(dotBurstFor("idle")).toBeNull();
		expect(dotBurstFor("pondering")).toBeNull();
	});

	test("under the text the dots stay dim, around the eyes they may shine", () => {
		expect(quiet(-10, 46)).toBe(1);
		expect(quiet(30, 46)).toBe(1);
		expect(quiet(60, 46)).toBeCloseTo(UNDER_TEXT);
		expect(quiet(300, 46)).toBeCloseTo(UNDER_TEXT);
	});

	test("the faintest text in the bar still reads 4.5:1 over the brightest dot under it", () => {
		const lum = (hex: string) => {
			const [r, g, b] = [1, 3, 5].map((i) => {
				const c = Number.parseInt(hex.slice(i, i + 2), 16) / 255;
				return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
			});
			return 0.2126 * (r ?? 0) + 0.7152 * (g ?? 0) + 0.0722 * (b ?? 0);
		};
		const mix = (a: string, b: string, t: number) =>
			`#${[1, 3, 5].map((i) => Math.round(Number.parseInt(a.slice(i, i + 2), 16) * (1 - t) + Number.parseInt(b.slice(i, i + 2), 16) * t).toString(16).padStart(2, "0")).join("")}`;
		// The face's darkest tone under the palest dot colour the eyes use (cleared), at the most a
		// dot shows under text; --faint text over it.
		const behind = mix("#07080c", "#E7FFFB", alphaFor(UNDER_TEXT));
		const ratio = (lum("#979daa") + 0.05) / (lum(behind) + 0.05);
		expect(ratio).toBeGreaterThanOrEqual(4.5);
	});
});

describe("pressure dots", () => {
	const f: Field = { length: 200, half: 28, level: 0, strength: 1, eyes: 50 };
	test("the puff is a burst that dies by its end and rises above the eyes", () => {
		expect(dotBurstFor("relieved")).toBe("puff");
		expect(BURST_MS.puff).toBeGreaterThan(0);
		let above = 0;
		let below = 0;
		for (let ax = -20; ax <= 20; ax += 5) {
			for (let ay = -40; ay <= 40; ay += 5) {
				expect(burstField("puff", ax, ay, 1, f)).toBe(0);
				const b = burstField("puff", ax, ay, 0.5, f);
				expect(b).toBeGreaterThanOrEqual(0);
				expect(b).toBeLessThanOrEqual(1);
				if (ay < 0) above += b;
				else below += b;
			}
		}
		expect(above).toBeGreaterThan(below);
	});
	test("steam rises above the eyes, only within the pill, brighter with more pressure", () => {
		const sum = (strength: number, t: number) => {
			let s = 0;
			for (let ax = -48; ax <= 48; ax += 5) {
				for (let ay = -28; ay <= 28; ay += 5) {
					const b = loopField("steam", ax, ay, t, { ...f, strength });
					expect(b).toBeGreaterThanOrEqual(0);
					expect(b).toBeLessThanOrEqual(1);
					if (ay > 0) expect(b).toBe(0);
					s += b;
				}
			}
			return s;
		};
		let low = 0;
		let high = 0;
		for (let t = 0; t < 4; t += 0.5) {
			low += sum(0.1, t);
			high += sum(1, t);
		}
		expect(high).toBeGreaterThan(low);
		expect(loopField("steam", 200, -10, 1, f)).toBe(0);
	});
});

describe("emotion bursts", () => {
	test("the new looks get a burst; calm ones settle, angry ones puff", () => {
		expect(dotBurstFor("angry")).toBe("puff");
		expect(dotBurstFor("frustrated")).toBe("puff");
		expect(dotBurstFor("relieved")).toBe("puff");
		expect(dotBurstFor("dazed")).toBe("puff");
		expect(dotBurstFor("relievedSweat")).toBe(null);
		expect(dotBurstFor("sorry")).toBe("sad");
		expect(dotBurstFor("scared")).toBe("surprised");
		expect(dotBurstFor("calm")).toBe("calm");
		expect(dotBurstFor("laughing")).toBe("laugh");
		expect(dotBurstFor("amazed")).toBe("sparkle");
		expect(dotBurstFor("dizzy")).toBe("swirl");
		expect(dotBurstFor("determined")).toBeNull();
	});
});
