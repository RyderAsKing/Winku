// Themes and eye colour (SPEC §4). Pure logic: no DOM, so it is tested directly. The DOM side
// (setting the variables on <html>) is in appearance.svelte.ts.
import type { ThinkingLevel } from "../../../../engine/src/protocol.ts";
import { TINTS } from "./eyes/look.ts";

export const THEME_IDS = ["midnight", "graphite", "snow", "ocean", "rose", "forest"] as const;
export type ThemeId = (typeof THEME_IDS)[number];

export const EYE_COLOUR_IDS = ["level", "cyan", "lime", "amber", "pink", "violet", "white", "red", "custom"] as const;
export type EyeColourId = (typeof EYE_COLOUR_IDS)[number];

export const DEFAULT_THEME: ThemeId = "midnight";
export const DEFAULT_CUSTOM_COLOUR = "#5EF6F0";

/** The few colours a theme is made of; the rest of its variables are derived from these. */
export interface ThemeSpec {
	label: string;
	/** A light face: the eyes are darkened to stay visible on it. */
	light: boolean;
	hi: string;
	lo: string;
	panel: string;
	raised: string;
	text: string;
	muted: string;
	faint: string;
	accent: string;
	onAccent: string;
	error: string;
	/** Rim and inner glow of the pill; "transparent" for none. */
	rim: string;
	rimGlow: string;
}

export const THEMES: Record<ThemeId, ThemeSpec> = {
	// Today's look. Its variables are the defaults in theme.css, so none are set for it.
	midnight: { label: "Midnight", light: false, hi: "#181b22", lo: "#07080c", panel: "#0c0e13", raised: "#151820", text: "#f4f1ea", muted: "#aaaeb9", faint: "#979daa", accent: "#5ef6f0", onAccent: "#041314", error: "#ff8b82", rim: "transparent", rimGlow: "transparent" },
	graphite: { label: "Graphite", light: false, hi: "#2c2f36", lo: "#16181c", panel: "#1c1e23", raised: "#272a31", text: "#f3f2ef", muted: "#b9bdc6", faint: "#a6abb7", accent: "#8fe9f0", onAccent: "#041314", error: "#ff9a92", rim: "rgb(255 255 255 / 0.12)", rimGlow: "rgb(255 255 255 / 0.04)" },
	snow: { label: "Snow", light: true, hi: "#fbfcfe", lo: "#e4e9f1", panel: "#f3f5f9", raised: "#ffffff", text: "#1a1d24", muted: "#475062", faint: "#566074", accent: "#0b6e78", onAccent: "#ffffff", error: "#b3261e", rim: "rgb(20 30 50 / 0.18)", rimGlow: "rgb(255 255 255 / 0.6)" },
	ocean: { label: "Ocean", light: false, hi: "#17304a", lo: "#07131f", panel: "#0a1826", raised: "#12293c", text: "#eaf4fb", muted: "#a9c0d1", faint: "#95aec2", accent: "#6fd3ff", onAccent: "#04131c", error: "#ff9188", rim: "rgb(111 211 255 / 0.28)", rimGlow: "rgb(111 211 255 / 0.1)" },
	rose: { label: "Rose", light: false, hi: "#32192a", lo: "#14090f", panel: "#1a0e15", raised: "#2a1822", text: "#fbeff3", muted: "#d0b1bd", faint: "#bd9caa", accent: "#ff9ec0", onAccent: "#1a0610", error: "#ff9a8f", rim: "rgb(255 158 192 / 0.28)", rimGlow: "rgb(255 158 192 / 0.1)" },
	forest: { label: "Forest", light: false, hi: "#183024", lo: "#08130c", panel: "#0c1810", raised: "#162b1e", text: "#eef6ee", muted: "#b1c6b4", faint: "#9cb2a0", accent: "#8fe6a0", onAccent: "#04140a", error: "#ff9a8f", rim: "rgb(143 230 160 / 0.28)", rimGlow: "rgb(143 230 160 / 0.1)" },
};

export function themeOf(id: string | undefined | null): ThemeId {
	return (THEME_IDS as readonly string[]).includes(id ?? "") ? (id as ThemeId) : DEFAULT_THEME;
}

/** The CSS variables a theme sets on <html>. Midnight sets none: theme.css holds its values. */
export function themeVars(id: ThemeId): Record<string, string> {
	return id === "midnight" ? {} : specVars(THEMES[id]);
}

/** Every variable of a theme spec, Midnight's too. */
function specVars(t: ThemeSpec): Record<string, string> {
	const ink = t.light ? "0 0 0" : "255 255 255";
	return {
		"--face-hi": t.hi,
		"--face-lo": t.lo,
		"--panel": t.panel,
		"--panel-raised": t.raised,
		"--text": t.text,
		"--muted": t.muted,
		"--faint": t.faint,
		"--accent": t.accent,
		"--focus": t.accent,
		"--on-accent": t.onAccent,
		"--error": t.error,
		"--on-error": t.light ? "#ffffff" : "#1a0605",
		"--ink": ink,
		"--surface-rgb": hexTriplet(t.panel),
		"--code-bg": t.light ? "rgb(0 0 0 / 0.06)" : "rgb(0 0 0 / 0.32)",
		"--menu": t.raised,
		"--rim": t.rim,
		"--rim-glow": t.rimGlow,
		"--field": t.light ? "#ffffff" : t.raised,
		"--nav": t.lo,
		"--line": `rgb(${ink} / ${t.light ? 0.12 : 0.1})`,
		"--line-strong": `rgb(${ink} / ${t.light ? 0.24 : 0.22})`,
		"--side": t.lo,
	};
}

/**
 * Inline style text for one theme, to preview it beside others (the gallery) or inside a page
 * that has a different palette (Settings' pill previews). `explicit` also spells out Midnight's
 * values, which otherwise come from theme.css and would be lost on a light page.
 */
export function themeStyle(id: ThemeId, explicit = false): string {
	return Object.entries(explicit ? specVars(THEMES[id]) : themeVars(id))
		.map(([k, v]) => `${k}:${v}`)
		.join(";");
}

// ── Settings and History: the OS colour scheme, not Winku's theme (SPEC §4) ──

/** The light palette of Settings and History, with the same structure as a theme. */
export const SYSTEM_LIGHT: ThemeSpec = {
	label: "Light",
	light: true,
	hi: "#fbfcfd",
	lo: "#e6e9ee",
	panel: "#f5f6f8",
	raised: "#ffffff",
	text: "#16181d",
	muted: "#4a505c",
	faint: "#5b6270",
	accent: "#0a6b74",
	onAccent: "#ffffff",
	error: "#b3261e",
	rim: "rgb(20 30 50 / 0.16)",
	rimGlow: "rgb(255 255 255 / 0.6)",
};

/**
 * The variables Settings and History set on <html> for the OS scheme. Dark sets none (theme.css and
 * each page's own tuning are the dark palette); light sets the light palette, which overrides that
 * tuning (inline styles win).
 */
export function systemVars(dark: boolean): Record<string, string> {
	if (dark) return {};
	return { ...specVars(SYSTEM_LIGHT), "--line": "rgb(0 0 0 / 0.1)", "--line-strong": "rgb(0 0 0 / 0.2)", "--knob": "#ffffff" };
}

// ── colour maths ──

const HEX = /^#[0-9a-f]{6}$/i;
export const isHexColour = (v: unknown): v is string => typeof v === "string" && HEX.test(v);

/** A good `#RRGGBB` (upper-cased) or the default. */
export function customColourOf(v: unknown): string {
	return isHexColour(v) ? v.toUpperCase() : DEFAULT_CUSTOM_COLOUR;
}

function rgb(hex: string): [number, number, number] {
	const n = Number.parseInt(hex.slice(1), 16);
	return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
function hexTriplet(hex: string): string {
	return rgb(hex).join(" ");
}
function toHex(c: [number, number, number]): string {
	return `#${c.map((v) => Math.round(v).toString(16).padStart(2, "0")).join("").toUpperCase()}`;
}

/** WCAG relative luminance of `#RRGGBB`. */
export function luminance(hex: string): number {
	const [r, g, b] = rgb(hex).map((v) => {
		const s = v / 255;
		return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
	}) as [number, number, number];
	return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** WCAG contrast ratio of two `#RRGGBB` colours, 1–21. */
export function contrast(a: string, b: string): number {
	const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
	return (hi + 0.05) / (lo + 0.05);
}

/** Darkens `colour` toward black, keeping its hue, until it has `min` contrast with `face`. */
export function darkenFor(colour: string, face: string, min = 3): string {
	if (!isHexColour(colour) || !isHexColour(face)) return colour;
	const c = rgb(colour);
	for (let k = 1; k >= 0; k -= 0.04) {
		const out = toHex([c[0] * k, c[1] * k, c[2] * k]);
		if (contrast(out, face) >= min) return out;
	}
	return "#000000";
}

/** How a colour is drawn on a theme's face: unchanged on dark faces, darkened on light ones. */
export function onFace(colour: string, theme: ThemeId): string {
	const t = THEMES[theme];
	return t.light ? darkenFor(colour, t.lo) : colour;
}

// Settings > Appearance (SPEC §4): every part off by default; an unknown style reads as "none".
export const LASH_IDS = ["none", "feminine", "masculine"] as const;
export type LashId = (typeof LASH_IDS)[number];
export const BROW_IDS = ["none", "soft", "natural", "thick", "arched"] as const;
export type BrowId = (typeof BROW_IDS)[number];
export const HAIR_IDS = ["none", "tuft", "bangs", "bun", "curly", "spiky", "swept", "sidebangs", "bob", "long", "waves", "ponytail", "pigtails"] as const;
export type HairId = (typeof HAIR_IDS)[number];
export const MUSTACHE_IDS = ["none", "classic", "handlebar", "pencil", "walrus"] as const;
export type MustacheId = (typeof MUSTACHE_IDS)[number];
export const BEARD_IDS = ["none", "stubble", "goatee", "chinstrap", "full"] as const;
export type BeardId = (typeof BEARD_IDS)[number];
export const LASH_LABELS: Record<LashId, string> = { none: "None", feminine: "Feminine", masculine: "Masculine" };
export const BROW_LABELS: Record<BrowId, string> = { none: "None", soft: "Soft", natural: "Natural", thick: "Thick", arched: "Arched" };
export const HAIR_LABELS: Record<HairId, string> = { none: "None", tuft: "Tuft", bangs: "Bangs", bun: "Bun", curly: "Curly", spiky: "Spiky", swept: "Swept", sidebangs: "Side bangs", bob: "Bob", long: "Long", waves: "Waves", ponytail: "Ponytail", pigtails: "Pigtails" };
export const MUSTACHE_LABELS: Record<MustacheId, string> = { none: "None", classic: "Classic", handlebar: "Handlebar", pencil: "Pencil", walrus: "Walrus" };
export const BEARD_LABELS: Record<BeardId, string> = { none: "None", stubble: "Stubble", goatee: "Goatee", chinstrap: "Chinstrap", full: "Full" };

const oneOf =
	<T extends string>(ids: readonly T[]) =>
	(id: string | undefined | null): T =>
		(ids as readonly string[]).includes(id ?? "") ? (id as T) : ids[0]!;
export const lashesOf = oneOf(LASH_IDS);
export const browsOf = oneOf(BROW_IDS);
export const hairOf = oneOf(HAIR_IDS);
export const mustacheOf = oneOf(MUSTACHE_IDS);
export const beardOf = oneOf(BEARD_IDS);

export const DEFAULT_HAIR_COLOUR = "#5B3B2C";

/** Hair colour swatches; any `#RRGGBB` is allowed through the picker. */
export const HAIR_COLOURS = [
	{ label: "Black", hex: "#1E1A1F" },
	{ label: "Dark brown", hex: "#3A2720" },
	{ label: "Brown", hex: "#5B3B2C" },
	{ label: "Auburn", hex: "#7E3224" },
	{ label: "Ginger", hex: "#C0622D" },
	{ label: "Blonde", hex: "#D8B46A" },
	{ label: "Grey", hex: "#9C9AA0" },
	{ label: "Plum", hex: "#524668" },
] as const;

/** Settings > Appearance: every part's style and colour. `null` colours: the mustache and beard
 * follow the hair, the lashes and brows take the automatic colour for the theme. */
export interface Appearance {
	hair: HairId;
	hairColour: string;
	mustache: MustacheId;
	mustacheColour: string | null;
	beard: BeardId;
	beardColour: string | null;
	lashes: LashId;
	lashColour: string | null;
	brows: BrowId;
	browColour: string | null;
}

export function defaultAppearance(): Appearance {
	return { hair: "none", hairColour: DEFAULT_HAIR_COLOUR, mustache: "none", mustacheColour: null, beard: "none", beardColour: null, lashes: "none", lashColour: null, brows: "none", browColour: null };
}

const partColour = (v: unknown): string | null => (isHexColour(v) ? v.toUpperCase() : null);

/**
 * The appearance as the UI uses it, from whatever the settings hold: unknown styles read as
 * "none", bad colours as the default.
 */
export function appearanceOf(raw: Partial<Record<keyof Appearance, unknown>> | undefined | null): Appearance {
	const a = raw ?? {};
	const str = (v: unknown) => (typeof v === "string" ? v : null);
	return {
		hair: hairOf(str(a.hair)),
		hairColour: isHexColour(a.hairColour) ? a.hairColour.toUpperCase() : DEFAULT_HAIR_COLOUR,
		mustache: mustacheOf(str(a.mustache)),
		mustacheColour: partColour(a.mustacheColour),
		beard: beardOf(str(a.beard)),
		beardColour: partColour(a.beardColour),
		lashes: lashesOf(str(a.lashes)),
		lashColour: partColour(a.lashColour),
		brows: browsOf(str(a.brows)),
		browColour: partColour(a.browColour),
	};
}

/** The colours each part is drawn in on `theme`: the hair's own, the mustache and beard's own or
 * the hair's, and the lashes and brows' own or the automatic one (dark on a light face, a soft
 * light colour on a dark one). */
export function partColours(a: Appearance, theme: ThemeId): { hair: string; mustache: string; beard: string; lashes: string; brows: string } {
	const auto = THEMES[theme].light ? "#2B2433" : "#F3EEFC";
	return {
		hair: a.hairColour,
		mustache: a.mustacheColour ?? a.hairColour,
		beard: a.beardColour ?? a.hairColour,
		lashes: a.lashColour ?? auto,
		brows: a.browColour ?? auto,
	};
}

/** A gradient and accents made from one hair colour: lighter on top, darker below, a deeper
 * shade for the locks behind, and a sheen that reads on light and dark colours alike. */
export function hairInk(colour: string): { hi: string; lo: string; shade: string; edge: string; strand: string; shine: number } {
	const c = isHexColour(colour) ? colour : DEFAULT_HAIR_COLOUR;
	const light = luminance(c) > 0.35;
	return {
		hi: mix(c, "#FFFFFF", light ? 0.18 : 0.2),
		lo: mix(c, "#000000", light ? 0.22 : 0.35),
		shade: mix(c, "#000000", 0.5),
		edge: light ? "rgb(40 26 16 / 0.35)" : "rgb(255 255 255 / 0.18)",
		strand: `${mix(c, "#000000", light ? 0.42 : 0.55)}`,
		shine: light ? 0.4 : 0.28,
	};
}

/** `a` moved toward `b` by `t` (0–1), as `#RRGGBB`. */
export function mix(a: string, b: string, t: number): string {
	const x = rgb(a);
	const y = rgb(b);
	return toHex([0, 1, 2].map((i) => x[i]! + (y[i]! - x[i]!) * t) as [number, number, number]);
}

// ── eye colour ──

export const FIXED_COLOURS = {
	cyan: "#5EF6F0",
	lime: "#A8F54A",
	amber: "#FFC24A",
	pink: "#FF8AD0",
	violet: "#B79CFF",
	white: "#F4F7FA",
	red: "#FF4D5E",
} as const;

export const EYE_COLOUR_LABELS: Record<EyeColourId, string> = {
	level: "By thinking level",
	cyan: "Cyan",
	lime: "Lime",
	amber: "Amber",
	pink: "Pink",
	violet: "Violet",
	white: "White",
	red: "Red",
	custom: "Custom",
};

export function eyeColourOf(id: string | undefined | null): EyeColourId {
	return (EYE_COLOUR_IDS as readonly string[]).includes(id ?? "") ? (id as EyeColourId) : "level";
}

/** The resting tint: by thinking level (today's behaviour), a fixed colour, or the custom one. State colours are not touched. */
export function restingTint(level: ThinkingLevel, choice?: string | null, custom?: string | null): string {
	const id = eyeColourOf(choice);
	if (id === "level") return TINTS[level];
	if (id === "custom") return customColourOf(custom);
	return FIXED_COLOURS[id];
}
