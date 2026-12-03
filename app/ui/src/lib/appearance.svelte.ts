// Applies the look to the page. The main window calls `applyAppearance` with its settings, at
// start and on every settings change, so a pick shows live. Settings and History follow the OS
// colour scheme instead (`followSystemScheme`), and only note the theme and the Appearance parts
// for their pill previews (`applyFaceTheme`).
import { type Appearance, appearanceOf, defaultAppearance, systemVars, type ThemeId, THEMES, themeOf, themeVars } from "./appearance.ts";

type Looks = { eyes?: { theme?: string } | null; appearance?: Partial<Record<keyof Appearance, unknown>> | null };

/** The theme the eyes sit on (they darken on a light face), and every Appearance part. */
export const faceState = $state<{ theme: ThemeId } & Appearance>({ theme: "midnight", ...defaultAppearance() });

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

function noteLooks(settings: Looks | undefined | null): ThemeId {
	const id = themeOf(settings?.eyes?.theme);
	faceState.theme = id;
	Object.assign(faceState, appearanceOf(settings?.appearance));
	return id;
}

/** The main window: Winku's theme on the whole page. */
export function applyAppearance(settings: Looks | undefined | null) {
	const id = noteLooks(settings);
	setVars(themeVars(id), THEMES[id].light, id === "midnight" ? null : id);
}

/** Settings and History: the chosen theme and parts, for the pill previews only. */
export function applyFaceTheme(settings: Looks | undefined | null) {
	noteLooks(settings);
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
