// Applies the theme to the page. Every window calls `applyAppearance` with its settings, at start
// and on every settings change, so a pick shows live everywhere.
import { type ThemeId, THEMES, themeOf, themeVars } from "./appearance.ts";

/** The theme the eyes sit on (they darken on a light face). */
export const faceState = $state<{ theme: ThemeId }>({ theme: "midnight" });

let applied: string[] = [];

export function applyAppearance(eyes: { theme?: string } | undefined | null) {
	const id = themeOf(eyes?.theme);
	faceState.theme = id;
	if (typeof document === "undefined") return;
	const root = document.documentElement;
	for (const k of applied) root.style.removeProperty(k);
	const vars = themeVars(id);
	applied = Object.keys(vars);
	for (const [k, v] of Object.entries(vars)) root.style.setProperty(k, v);
	if (id === "midnight") root.removeAttribute("data-theme");
	else root.setAttribute("data-theme", id);
	root.style.colorScheme = THEMES[id].light ? "light" : "dark";
}
