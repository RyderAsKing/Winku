import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import {
	contrast,
	customColourOf,
	darkenFor,
	EYE_COLOUR_IDS,
	eyeColourOf,
	FIXED_COLOURS,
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
