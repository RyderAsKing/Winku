import { expect, test } from "bun:test";

// A tiny DOM: <html>'s inline style and attributes, and a prefers-color-scheme query we can flip.
const props = new Map<string, string>();
const attrs = new Map<string, string>();
const root = {
	style: {
		colorScheme: "",
		setProperty: (k: string, v: string) => props.set(k, v),
		removeProperty: (k: string) => props.delete(k),
	},
	setAttribute: (k: string, v: string) => attrs.set(k, v),
	removeAttribute: (k: string) => attrs.delete(k),
};
let dark = true;
const listeners = new Set<() => void>();
const g = globalThis as unknown as { document: unknown; window: unknown };
g.document = { documentElement: root };
g.window = {
	matchMedia: () => ({
		get matches() {
			return dark;
		},
		addEventListener: (_: string, fn: () => void) => listeners.add(fn),
		removeEventListener: (_: string, fn: () => void) => listeners.delete(fn),
	}),
};
const { applyFaceTheme, faceState, followSystemScheme } = await import("../src/lib/appearance.svelte.ts");
const { SYSTEM_LIGHT } = await import("../src/lib/appearance.ts");

test("Settings follows the OS scheme live, and the theme only reaches the pill previews", () => {
	const stop = followSystemScheme();
	expect(props.size).toBe(0);
	expect(root.style.colorScheme).toBe("dark");
	dark = false;
	for (const fn of listeners) fn();
	expect(props.get("--panel")).toBe(SYSTEM_LIGHT.panel);
	expect(root.style.colorScheme).toBe("light");
	dark = true;
	for (const fn of listeners) fn();
	expect(props.size).toBe(0);
	// Picking a Winku theme changes the previews' eyes, never the page.
	applyFaceTheme({ eyes: { theme: "rose" } });
	expect(faceState.theme).toBe("rose");
	expect(props.size).toBe(0);
	stop();
	expect(listeners.size).toBe(0);
});
