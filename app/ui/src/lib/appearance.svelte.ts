// Applies the look to the page. The main window calls `applyAppearance` with its settings, at
// start and on every settings change, so a pick shows live. Settings and History follow the OS
// colour scheme instead (`followSystemScheme`), and only note the theme for their pill previews
// (`applyFaceTheme`).
import { systemVars, type ThemeId, THEMES, themeOf, themeVars } from "./appearance.ts";

/** The theme the eyes sit on (they darken on a light face). */
export const faceState = $state<{ theme: ThemeId }>({ theme: "midnight" });

let applied: string[] = [];

function setVars(vars: Record<string, string>, light: boolean, name: string | null) {
	if (typeof document === "undefined") return;
	const root = document.documentElement;
	for (const k of applied) root.style.removeProperty(k);
	applied = Object.keys(vars);
	for (const [k, v] of Object.entries(vars)) root.style.setProperty(k, v);
	if (name) root.setAttribute("data-theme", name);
	else root.removeAttribute("data-theme");
	root.style.colorScheme = light ? "light" : "dark";
}

/** The main window: Winku's theme on the whole page. */
export function applyAppearance(eyes: { theme?: string } | undefined | null) {
	const id = themeOf(eyes?.theme);
	faceState.theme = id;
	setVars(themeVars(id), THEMES[id].light, id === "midnight" ? null : id);
}

/** Settings and History: the chosen theme, for the eyes in the pill previews only. */
export function applyFaceTheme(eyes: { theme?: string } | undefined | null) {
	faceState.theme = themeOf(eyes?.theme);
}

/** Settings and History: the page follows the OS light or dark scheme, live. Returns the cleanup. */
export function followSystemScheme(): () => void {
	if (typeof window === "undefined" || !window.matchMedia) return () => {};
	const query = window.matchMedia("(prefers-color-scheme: dark)");
	const apply = () => setVars(systemVars(query.matches), !query.matches, query.matches ? null : "system-light");
	apply();
	query.addEventListener("change", apply);
	return () => query.removeEventListener("change", apply);
}
