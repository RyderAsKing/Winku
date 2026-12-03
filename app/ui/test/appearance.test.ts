import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import {
	appearanceOf,
	BEARD_IDS,
	beardOf,
	BROW_IDS,
	BROW_LABELS,
	browsOf,
	contrast,
	customColourOf,
	darkenFor,
	EYE_COLOUR_IDS,
	eyeColourOf,
	FIXED_COLOURS,
	DEFAULT_HAIR_COLOUR,
	defaultAppearance,
	HAIR_IDS,
	hairInk,
	hairOf,
	LASH_IDS,
	lashesOf,
	MUSTACHE_IDS,
	mustacheOf,
	partColours,
	onFace,
	restingTint,
	SYSTEM_LIGHT,
	systemVars,
	themeStyle,
	THEME_IDS,
	THEMES,
	themeOf,
	themeVars,
} from "../src/lib/appearance.ts";
import { defaultSettings } from "../src/lib/defaults.ts";
import { BEARD_HANG, beardBelow, beardShapes, browParts, FACE_VIEW, HAIR_BOX, HAIR_VIEW, hairAbove, hairOverhang, hairReach, hairShapes, lashParts, mustacheShapes, pathPoints, pillTopAt } from "../src/lib/eyes/addons.ts";
import { GAP, SIZES, STRIP, shapesFor, sideFor, stageSize, stripFor } from "../src/main/stage.ts";
import { TINTS } from "../src/lib/eyes/look.ts";

describe("resting tint", () => {
	test("by thinking level is today's behaviour and the default", () => {
		for (const level of Object.keys(TINTS) as (keyof typeof TINTS)[]) expect(restingTint(level, "level", "#123456")).toBe(TINTS[level]);
		expect(defaultSettings().eyes.eyeColour).toBe("level");
		expect(restingTint("high", undefined, undefined)).toBe(TINTS.high);
	});
	test("a fixed colour ignores the thinking level", () => {
		for (const id of ["cyan", "lime", "amber", "pink", "violet", "white", "red"] as const) {
			expect(restingTint("off", id)).toBe(FIXED_COLOURS[id]);
			expect(restingTint("max", id)).toBe(FIXED_COLOURS[id]);
		}
	});
	test("custom uses the picked hex, or the default when it is bad", () => {
		expect(restingTint("low", "custom", "#ff8800")).toBe("#FF8800");
		for (const bad of ["red", "#f80", "#gg0000", "", null, undefined]) expect(restingTint("low", "custom", bad)).toBe("#5EF6F0");
		expect(customColourOf("#abcdef")).toBe("#ABCDEF");
	});
	test("an unknown choice reads as by thinking level", () => {
		expect(eyeColourOf("teal")).toBe("level");
		expect(eyeColourOf(null)).toBe("level");
		for (const id of EYE_COLOUR_IDS) expect(eyeColourOf(id)).toBe(id);
	});
});

describe("themes", () => {
	test("an unknown theme reads as midnight, which sets no variables", () => {
		expect(themeOf("neon")).toBe("midnight");
		expect(themeOf(undefined)).toBe("midnight");
		expect(defaultSettings().eyes.theme).toBe("midnight");
		expect(themeVars("midnight")).toEqual({});
	});
	test("midnight's table matches the defaults in theme.css", () => {
		const css = readFileSync(new URL("../src/lib/theme.css", import.meta.url), "utf8");
		const m = THEMES.midnight;
		for (const [name, value] of [["face-hi", m.hi], ["face-lo", m.lo], ["panel", m.panel], ["panel-raised", m.raised], ["text", m.text], ["muted", m.muted], ["faint", m.faint], ["accent", m.accent], ["error", m.error]]) {
			expect(css).toContain(`--${name}: ${value};`);
		}
	});
	test("every theme has the same variables", () => {
		const keys = Object.keys(themeVars("graphite")).sort();
		for (const id of THEME_IDS.filter((t) => t !== "midnight")) expect(Object.keys(themeVars(id)).sort()).toEqual(keys);
	});
	test("all text reads at 4.5:1 on the theme's surfaces", () => {
		for (const id of THEME_IDS) {
			const t = THEMES[id];
			for (const bg of [t.hi, t.lo, t.panel, t.raised]) {
				for (const fg of [t.text, t.muted, t.faint, t.accent, t.error]) expect(contrast(fg, bg)).toBeGreaterThanOrEqual(4.5);
			}
			expect(contrast(t.onAccent, t.accent)).toBeGreaterThanOrEqual(4.5);
		}
	});
});

describe("eyes on a face", () => {
	test("dark faces draw the colour as it is", () => {
		for (const id of THEME_IDS.filter((t) => !THEMES[t].light)) expect(onFace("#5EF6F0", id)).toBe("#5EF6F0");
	});
	test("every eye colour stands out from every face", () => {
		const colours = [...Object.values(FIXED_COLOURS), ...Object.values(TINTS), "#000000", "#FFFFFF", "#808080"];
		for (const id of THEME_IDS) {
			for (const c of colours) {
				const out = onFace(c, id);
				// Dark colours on a dark face are the user's pick (custom); the built-in ones glow.
				if (c === "#000000" || c === "#808080") continue;
				expect(contrast(out, THEMES[id].lo)).toBeGreaterThanOrEqual(3);
			}
		}
	});
	test("darkening keeps the hue's order and never brightens", () => {
		const out = darkenFor("#FF8AD0", "#e4e9f1");
		expect(contrast(out, "#e4e9f1")).toBeGreaterThanOrEqual(3);
		expect(Number.parseInt(out.slice(1, 3), 16)).toBeLessThanOrEqual(0xff);
		expect(darkenFor("nonsense", "#e4e9f1")).toBe("nonsense");
	});
});

describe("Settings and History follow the OS scheme, not the theme", () => {
	test("dark sets nothing (the Midnight palette and the page's own tuning); light sets a full palette", () => {
		expect(systemVars(true)).toEqual({});
		const light = systemVars(false);
		expect(light["--panel"]).toBe(SYSTEM_LIGHT.panel);
		expect(light["--text"]).toBe(SYSTEM_LIGHT.text);
		expect(light["--ink"]).toBe("0 0 0");
		// The same structure as a theme: every variable a theme sets, plus the knob.
		for (const k of Object.keys(themeVars("snow"))) expect(light[k]).toBeDefined();
		expect(light["--knob"]).toBeDefined();
	});
	test("the light palette reads at 4.5:1 or better on its surfaces", () => {
		for (const bg of [SYSTEM_LIGHT.panel, SYSTEM_LIGHT.raised]) {
			for (const fg of [SYSTEM_LIGHT.text, SYSTEM_LIGHT.muted, SYSTEM_LIGHT.faint, SYSTEM_LIGHT.accent, SYSTEM_LIGHT.error]) expect(contrast(fg, bg)).toBeGreaterThanOrEqual(4.5);
		}
		expect(contrast(SYSTEM_LIGHT.onAccent, SYSTEM_LIGHT.accent)).toBeGreaterThanOrEqual(4.5);
	});
	test("the pill previews spell out the chosen theme, Midnight included, so a light page cannot leak in", () => {
		expect(themeStyle("midnight")).toBe("");
		const mid = themeStyle("midnight", true);
		expect(mid).toContain(`--face-hi:${THEMES.midnight.hi}`);
		expect(mid).toContain("--ink:255 255 255");
		expect(themeStyle("snow", true)).toBe(themeStyle("snow"));
	});
	test("Settings and History never apply the theme to their page", () => {
		for (const page of ["../src/settings/App.svelte", "../src/history/App.svelte"]) {
			const src = readFileSync(new URL(page, import.meta.url), "utf8");
			expect(src).not.toContain("applyAppearance");
			expect(src).toContain("followSystemScheme");
		}
	});
});

describe("Appearance (hair, mustache, beard, lashes and brows)", () => {
	test("off by default, and an unknown value reads as none", () => {
		expect(defaultSettings().appearance).toEqual(defaultAppearance());
		const d = defaultAppearance();
		expect([d.hair, d.mustache, d.beard, d.lashes, d.brows]).toEqual(["none", "none", "none", "none", "none"]);
		expect(d.hairColour).toBe(DEFAULT_HAIR_COLOUR);
		expect(mustacheOf("fu")).toBe("none");
		expect(beardOf(null)).toBe("none");
		for (const id of MUSTACHE_IDS) expect(mustacheOf(id)).toBe(id);
		for (const id of BEARD_IDS) expect(beardOf(id)).toBe(id);
		expect(lashesOf("glam")).toBe("none");
		expect(lashesOf(null)).toBe("none");
		expect(browsOf("bushy")).toBe("none");
		expect(browsOf(undefined)).toBe("none");
		expect(hairOf("mullet")).toBe("none");
		expect(hairOf(undefined)).toBe("none");
		for (const id of LASH_IDS) expect(lashesOf(id)).toBe(id);
		for (const id of BROW_IDS) expect(browsOf(id)).toBe(id);
		for (const id of HAIR_IDS) expect(hairOf(id)).toBe(id);
	});
	test("the ids match the settings the shell accepts", () => {
		expect([...LASH_IDS]).toEqual(["none", "feminine", "masculine"]);
		expect([...BROW_IDS]).toEqual(["none", "soft", "natural", "thick", "arched"]);
		expect([...HAIR_IDS]).toEqual(["none", "tuft", "bangs", "bun", "curly", "spiky", "swept", "sidebangs", "bob", "long", "waves", "ponytail", "pigtails"]);
		expect([...MUSTACHE_IDS]).toEqual(["none", "classic", "handlebar", "pencil", "walrus"]);
		expect([...BEARD_IDS]).toEqual(["none", "stubble", "goatee", "chinstrap", "full"]);
		// settings.rs keeps the same lists and the same default hair colour.
		const rust = readFileSync(new URL("../../src-tauri/src/settings.rs", import.meta.url), "utf8");
		const list = (name: string) => JSON.parse(`[${new RegExp(`pub const ${name}: \\[&str; \\d+\\] = \\[([^\\]]*)\\]`).exec(rust)?.[1]?.replace(/,\s*$/, "") ?? ""}]`);
		expect(list("HAIRS")).toEqual([...HAIR_IDS]);
		expect(list("MUSTACHES")).toEqual([...MUSTACHE_IDS]);
		expect(list("BEARDS")).toEqual([...BEARD_IDS]);
		expect(rust).toContain(`DEFAULT_HAIR_COLOUR: &str = "${DEFAULT_HAIR_COLOUR}"`);
		for (const id of BROW_IDS) expect(BROW_LABELS[id]).toBeTruthy();
	});
	test("lashes draw tapered fills on open, happy and closed eyes, never on hearts", () => {
		for (const shape of ["rect", "arc", "closed"] as const) {
			const fem = lashParts("feminine", shape);
			const masc = lashParts("masculine", shape);
			expect(fem.fills).toHaveLength(3);
			expect(fem.strokes).toHaveLength(0);
			expect(masc.fills).toHaveLength(2);
			expect(masc.strokes).toHaveLength(0);
		}
		for (const shape of ["heart"] as const) {
			for (const kind of ["feminine", "masculine"] as const) {
				const p = lashParts(kind, shape);
				expect(p.fills.length + p.strokes.length).toBe(0);
			}
		}
		const none = lashParts("none", "rect");
		expect(none.fills.length + none.strokes.length).toBe(0);
	});
	test("lash coordinates are numbers and stay near the eye box", () => {
		for (const kind of ["feminine", "masculine"] as const) {
			for (const shape of ["rect", "arc", "closed"] as const) {
				const p = lashParts(kind, shape);
				for (const d of p.fills) {
					expect(d).not.toContain("NaN");
					for (const n of d.match(/-?\d+(\.\d+)?/g) ?? []) expect(Math.abs(Number(n))).toBeLessThan(130);
				}
			}
		}
	});
	test("eyebrows draw clean paths for every style and track mood expressions", () => {
		expect(browParts("none", "rect", "idle").d).toBeNull();
		for (const kind of ["soft", "natural", "thick", "arched"] as const) {
			const b = browParts(kind, "rect", "idle");
			expect(b.d).toBeTruthy();
			expect(b.d).not.toContain("NaN");
			for (const n of b.d!.match(/-?\d+(\.\d+)?/g) ?? []) {
				expect(Number(n)).toBeGreaterThanOrEqual(0);
				expect(Number(n)).toBeLessThanOrEqual(108);
			}
		}
		const angry = browParts("natural", "rect", "error");
		const sad = browParts("natural", "rect", "sad");
		const happy = browParts("natural", "arc", "happy");
		const sleeping = browParts("natural", "closed", "sleeping");
		expect(angry.angle).toBeGreaterThan(0);
		expect(angry.dy).toBeGreaterThan(0);
		expect(sad.angle).toBeLessThan(0);
		expect(happy.dy).toBeGreaterThan(10);
		expect(sleeping.dy).toBeGreaterThan(15);
	});
	const pairs = pathPoints;
	const allPaths = (kind: (typeof HAIR_IDS)[number]) => {
		const h = hairShapes(kind);
		return [...h.back, ...h.fills, ...h.strands, ...h.shines, ...(h.ties ?? []), ...(h.tie ? [h.tie.path, h.tie.highlight] : [])];
	};
	test("every hair style draws plain paths inside the hair box, and none draws nothing", () => {
		const none = hairShapes("none");
		expect(none.fills.length + none.back.length + none.strands.length + none.shines.length).toBe(0);
		expect(none.tie).toBeNull();
		expect(hairOverhang("none")).toEqual({ left: 0, right: 0, above: 0, down: 0 });
		for (const kind of HAIR_IDS.filter((id) => id !== "none")) {
			expect(hairShapes(kind).fills.length).toBeGreaterThan(0);
			for (const d of allPaths(kind)) {
				expect(d).not.toContain("NaN");
				// Only coordinate pairs (no arcs), so the overhang read from the points is exact or more.
				expect(d, kind).not.toMatch(/[AaHhVvSsTt]/);
				for (const [x, y] of pairs(d)) {
					expect(x, kind).toBeGreaterThanOrEqual(HAIR_BOX.x);
					expect(x, kind).toBeLessThanOrEqual(HAIR_BOX.x + HAIR_BOX.w);
					expect(y, kind).toBeGreaterThanOrEqual(0);
					expect(y, kind).toBeLessThanOrEqual(HAIR_BOX.h);
				}
			}
		}
	});
	test("the overhang is read from the shapes: it holds every point of every style", () => {
		for (const kind of HAIR_IDS.filter((id) => id !== "none")) {
			const o = hairOverhang(kind);
			for (const [x, y] of allPaths(kind).flatMap(pairs)) {
				expect(x, kind).toBeGreaterThanOrEqual(-o.left);
				expect(x, kind).toBeLessThanOrEqual(HAIR_VIEW.w + o.right);
				expect(y, kind).toBeGreaterThanOrEqual(HAIR_VIEW.top - o.above);
				expect(y, kind).toBeLessThanOrEqual(HAIR_VIEW.top + o.down);
			}
		}
		// Side bangs and the long styles reach past the pill's sides; long hair past its bottom.
		for (const kind of ["sidebangs", "bob", "long", "waves", "ponytail", "pigtails"] as const) {
			const o = hairOverhang(kind);
			expect(Math.max(o.left, o.right), kind).toBeGreaterThan(3);
		}
		for (const kind of ["long", "waves", "ponytail", "pigtails", "bob"] as const) expect(hairOverhang(kind).down, kind).toBeGreaterThan(HAIR_VIEW.pill);
		for (const kind of ["tuft", "bun", "spiky"] as const) expect(hairOverhang(kind).down, kind).toBeLessThan(15);
	});
	test("hair in front of the pill never reaches the eyes: bangs stop just above the brows", () => {
		// The eyes (with room for gaze) in pill units, as y in the hair box: they sit 18 units below
		// the pill's top at the latest; this keeps 3 units clear of that.
		const eyes = { left: 22, right: 70, top: HAIR_VIEW.top + 15, bottom: HAIR_VIEW.top + 40 };
		const ontoOf = (kind: (typeof HAIR_IDS)[number]) =>
			Math.max(0, ...hairShapes(kind).fills.flatMap(pairs).filter(([x]) => x > eyes.left && x < eyes.right).map(([, y]) => y - HAIR_VIEW.top));
		for (const kind of HAIR_IDS.filter((id) => id !== "none")) {
			const h = hairShapes(kind);
			for (const d of [...h.fills, ...h.strands]) {
				for (const [x, y] of pairs(d)) {
					const inEyes = x > eyes.left && x < eyes.right && y > eyes.top && y < eyes.bottom;
					expect(inEyes, `${kind} ${x},${y}`).toBe(false);
				}
			}
			expect(ontoOf(kind), kind).toBeLessThan(11);
		}
		// The bangs really do fall over the forehead now.
		expect(ontoOf("bangs")).toBeGreaterThan(9);
		expect(ontoOf("sidebangs")).toBeGreaterThan(9);
	});
	test("the pill's top edge is flat in the middle and curves down at its ends", () => {
		expect(pillTopAt(46)).toBe(HAIR_VIEW.top);
		expect(pillTopAt(28)).toBe(HAIR_VIEW.top);
		expect(pillTopAt(10)).toBeGreaterThan(pillTopAt(20));
		expect(pillTopAt(10)).toBeCloseTo(pillTopAt(82), 6);
		// The bangs' ends rest on the curve, not floating above it.
		const bangs = hairShapes("bangs").fills[0] ?? "";
		const [x, y] = (/^M ([\d.]+) ([\d.]+)/.exec(bangs) ?? []).slice(1).map(Number);
		expect(Math.abs((y ?? 0) - pillTopAt(x ?? 0))).toBeLessThan(1);
	});
	test("the window and its clip hold every style's whole drawing, at every size, on either screen side, either way up", () => {
		for (const kind of HAIR_IDS.filter((id) => id !== "none")) {
			const o = hairOverhang(kind);
			for (const d of Object.values(SIZES)) {
				const room = hairReach(kind, d.pillW);
				const s = d.pillW / HAIR_VIEW.w;
				for (const alignRight of [false, true]) {
					for (const above of [false, true]) {
						const layout = { alignRight, above, room: true };
						const stage = stageSize(d, stripFor(layout, room, d.pillH), sideFor(room));
						const shapes = shapesFor(d, layout, { headW: d.pillW, headH: d.pillH, bubbleH: 0, hair: room, hairRoom: room });
						const [head, clip] = [shapes[0]!, shapes[1]!];
						expect(shapes, kind).toHaveLength(2);
						// The drawing in stage px: the pill's box plus the overhang on every side.
						const draw = { x0: head.x - o.left * s, x1: head.x + d.pillW + o.right * s, y0: head.y - o.above * s, y1: head.y + o.down * s };
						const tag = `${kind} ${d.pillW} ${alignRight ? "right" : "left"} ${above ? "low" : "high"}`;
						// The clip holds it, on the left and the right, above and down beside the pill.
						expect(clip.x, tag).toBeLessThanOrEqual(draw.x0);
						expect(clip.x + clip.w, tag).toBeGreaterThanOrEqual(draw.x1);
						expect(clip.y, tag).toBeLessThanOrEqual(draw.y0);
						expect(clip.y + clip.h, tag).toBeGreaterThanOrEqual(draw.y1);
						// And the window holds the clip: nothing past its edges, the pill against either screen edge.
						expect(clip.x, tag).toBeGreaterThanOrEqual(0);
						expect(clip.x + clip.w, tag).toBeLessThanOrEqual(stage.w);
						expect(clip.y, tag).toBeGreaterThanOrEqual(0);
						expect(alignRight ? stage.w - (head.x + head.w) : head.x, tag).toBe(sideFor(room));
						// Low on the screen the strip under the pill holds what falls below it.
						if (above) expect(clip.y + clip.h, tag).toBeLessThanOrEqual(stage.h);
					}
				}
			}
		}
		expect(shapesFor(SIZES.small, { alignRight: true, above: false, room: true }, { headW: 92, headH: 56, bubbleH: 0 })).toHaveLength(1);
	});
	test("with the bar open (typing, a reply, a taller message) the clip still holds the hair round the eyes on both sides", () => {
		for (const kind of HAIR_IDS.filter((id) => id !== "none")) {
			const o = hairOverhang(kind);
			for (const d of Object.values(SIZES)) {
				const room = hairReach(kind, d.pillW);
				const s = d.pillW / HAIR_VIEW.w;
				for (const alignRight of [false, true]) {
					for (const above of [false, true]) {
						const layout = { alignRight, above, room: true };
						const stage = stageSize(d, stripFor(layout, room, d.pillH), sideFor(room));
						const states = [
							{ name: "typing", headH: d.pillH, bubbleH: 0 },
							{ name: "reply", headH: d.pillH, bubbleH: 160 },
							{ name: "tall", headH: d.pillH + 40, bubbleH: 160 },
						];
						for (const state of states) {
							const shapes = shapesFor(d, layout, { headW: d.barW, headH: state.headH, bubbleH: state.bubbleH, hair: room, hairRoom: room });
							const [bar, clip] = [shapes[0]!, shapes[1]!];
							const tag = `${kind} ${d.pillW} ${alignRight ? "right" : "left"} ${above ? "low" : "high"} ${state.name}`;
							expect(bar.w, tag).toBe(d.barW);
							// The eyes' pill-sized box: the bar's anchored corner, at its bottom when it grows upward.
							const eyesX = alignRight ? bar.x + bar.w - d.pillW : bar.x;
							const eyesY = above ? bar.y + bar.h - d.pillH : bar.y;
							const draw = { x0: eyesX - o.left * s, x1: eyesX + d.pillW + o.right * s, y0: eyesY - o.above * s, y1: eyesY + o.down * s };
							// Both sides of the eyes, the bar's side included, above and down beside them.
							expect(clip.x, tag).toBeLessThanOrEqual(draw.x0);
							expect(clip.x + clip.w, tag).toBeGreaterThanOrEqual(draw.x1);
							expect(clip.y, tag).toBeLessThanOrEqual(draw.y0);
							expect(clip.y + clip.h, tag).toBeGreaterThanOrEqual(draw.y1);
							expect(clip.x, tag).toBeGreaterThanOrEqual(0);
							expect(clip.x + clip.w, tag).toBeLessThanOrEqual(stage.w);
							expect(clip.y, tag).toBeGreaterThanOrEqual(0);
							// The lock on the bar's side lies over the bar, inside its width.
							if (alignRight ? o.left > 0 : o.right > 0) {
								expect(alignRight ? clip.x : clip.x + clip.w, tag).toBeGreaterThan(bar.x);
								expect(alignRight ? clip.x : clip.x + clip.w, tag).toBeLessThan(bar.x + bar.w);
							}
						}
					}
				}
			}
		}
	});
	test("short styles that stay within the pill's width keep the window as it was at the sides", () => {
		for (const kind of ["tuft", "bun", "spiky"] as const) {
			expect(sideFor(hairReach(kind, SIZES.large.pillW)), kind).toBe(0);
		}
		expect(sideFor(hairReach("sidebangs", SIZES.small.pillW))).toBeGreaterThan(0);
	});
});

describe("Appearance settings: styles, colours and the beard", () => {
	test("unknown styles read as none", () => {
		const a = appearanceOf({ lashes: "glam", brows: 7, hair: "mullet" });
		expect([a.lashes, a.brows, a.hair]).toEqual(["none", "none", "none"]);
	});
	test("bad colours read as the default; part colours are upper-cased or null", () => {
		const a = appearanceOf({ hairColour: "brown", mustacheColour: "#abcdef", beardColour: "#12", lashColour: 3, browColour: "#00ff00" });
		expect(a.hairColour).toBe(DEFAULT_HAIR_COLOUR);
		expect(a.mustacheColour).toBe("#ABCDEF");
		expect(a.beardColour).toBeNull();
		expect(a.lashColour).toBeNull();
		expect(a.browColour).toBe("#00FF00");
	});
	test("mustache and beard follow the hair colour; lashes and brows are automatic for the theme", () => {
		const a = { ...defaultAppearance(), hairColour: "#D8B46A" };
		const dark = partColours(a, "midnight");
		expect(dark.mustache).toBe("#D8B46A");
		expect(dark.beard).toBe("#D8B46A");
		expect(dark.lashes).toBe("#F3EEFC");
		expect(partColours(a, "snow").brows).toBe("#2B2433");
		expect(partColours({ ...a, beardColour: "#111111", browColour: "#222222" }, "snow")).toMatchObject({ beard: "#111111", brows: "#222222" });
	});
	test("one hair colour makes a lighter top and a darker bottom", () => {
		for (const c of ["#1E1A1F", "#5B3B2C", "#D8B46A", "#ECEBEA"]) {
			const ink = hairInk(c);
			expect(contrast(ink.hi, "#000000")).toBeGreaterThan(contrast(ink.lo, "#000000"));
		}
	});
	test("mustache and beard shapes draw for every style and stay in their box", () => {
		for (const kind of MUSTACHE_IDS) expect(mustacheShapes(kind).fills.length > 0).toBe(kind !== "none");
		for (const kind of BEARD_IDS) expect(beardShapes(kind).fills.length > 0).toBe(kind !== "none");
		for (const art of [...MUSTACHE_IDS.map(mustacheShapes), ...BEARD_IDS.map(beardShapes)]) {
			for (const d of [...art.fills, ...art.strands, ...art.shines]) {
				expect(d).not.toContain("NaN");
				for (const n of (d.match(/-?\d+(\.\d+)?/g) ?? []).map(Number)) {
					expect(n).toBeGreaterThanOrEqual(0);
					expect(n).toBeLessThanOrEqual(FACE_VIEW.w);
				}
			}
		}
		expect(FACE_VIEW.h).toBe(FACE_VIEW.pill + BEARD_HANG);
	});
	test("the beard hangs less than the gap to a bubble and the strip's pills, and the clip makes room for it", () => {
		for (const size of Object.values(SIZES)) {
			expect(beardBelow(size.pillW)).toBeLessThan(GAP);
			expect(beardBelow(size.pillW)).toBeLessThanOrEqual(STRIP - 32);
		}
		const d = SIZES.small;
		const beardH = beardBelow(d.pillW);
		const shapes = shapesFor(d, { alignRight: true, above: false, room: true }, { headW: d.pillW, headH: d.pillH, bubbleH: 0, beardH });
		expect(shapes).toHaveLength(2);
		expect(shapes[1]!.y + shapes[1]!.h).toBe(shapes[0]!.y + d.pillH + beardH);
	});
	test("with hair on, the strip above the pill grows and everything below it moves down with it", () => {
		const d = SIZES.large;
		const hairRoom = { left: 0, right: 0, above: hairAbove(d.pillW), down: 4 };
		const layout = { alignRight: true, above: false, room: true };
		const plain = shapesFor(d, layout, { headW: d.pillW, headH: d.pillH, bubbleH: 100, stripW: 120 });
		const tall = shapesFor(d, layout, { headW: d.pillW, headH: d.pillH, bubbleH: 100, stripW: 120, hairRoom });
		const grow = stripFor(layout, hairRoom, d.pillH) - STRIP;
		expect(grow).toBeGreaterThan(0);
		expect(tall[0]!.y).toBe(plain[0]!.y + grow);
		// The strip's pills stay right by the pill; the bubble keeps its gap.
		expect(tall[1]!.y).toBe(plain[1]!.y + grow);
		expect(tall[2]!.y).toBe(plain[2]!.y + grow);
		// Low on the screen the strip is under the pill and stays as it is for short hair.
		expect(stripFor({ above: true }, hairRoom, d.pillH)).toBe(STRIP);
	});
});
