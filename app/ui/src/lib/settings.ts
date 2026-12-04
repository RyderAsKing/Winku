// Mirror of app/src-tauri/src/settings.rs. Keep the two in sync; docs/ARCHITECTURE.md has the schema.
import type { Appearance, EyeColourId, ThemeId } from "./appearance.ts";
import type { ActionSpec, ModelChoice, ProviderConfig, SpeechLength } from "../../../../engine/src/protocol.ts";

export type ReplyMode = "mirror" | "always_voice" | "always_text";
export type UpdateMode = "auto" | "notify" | "off";

export interface Hotkeys {
	summon: string;
	/** Slots 1–5. */
	actions: string[];
	askSelection: string;
	screenshot: string;
	clear: string;
	cycleThinking: string;
	bring: string;
}

export type EyeSize = "small" | "medium" | "large";

export type SearchProvider = "searxng" | "brave" | "tavily" | "exa" | "serper" | "off";

export interface Settings {
	version: 1;
	provider: ProviderConfig | null;
	main: ModelChoice | null;
	/** null = follow main with thinking "off". */
	quick: ModelChoice | null;
	/** Cap on the Main model's context window, in tokens; a smaller window is used as is. */
	contextLimit: number;
	compactionReserveTokens: number | null;
	askBeforeRunning: boolean;
	alwaysAllow: string[];
	assistantStyle: string;
	voiceProfiles: { default: string; byApp: Record<string, string> };
	/** Slots 1–5, in order. */
	actions: ActionSpec[];
	hotkeys: Hotkeys;
	leaderKey: string | null;
	eyes: {
		hidden: boolean;
		size: EyeSize;
		positions: Record<string, { x: number; y: number }>;
		/** Face theme (SPEC §4): midnight is today's dark look. */
		theme: ThemeId;
		/** Resting eye colour: by thinking level, a fixed colour or `custom`. */
		eyeColour: EyeColourId;
		/** `#RRGGBB`, used when `eyeColour` is custom. */
		customColour: string;
		/** Fold the open bar to the pill after `collapseSeconds` with nothing happening (SPEC §3). */
		autoCollapse: boolean;
		/** 5–1800. */
		collapseSeconds: number;
	};
	/** Settings > Appearance (SPEC §4): hair, mustache, beard, lashes and brows with their colours. */
	appearance: Appearance;
	voice: {
		stt: "moonshine-base" | "whisper-base-en" | "parakeet";
		tts: "os" | "supertonic";
		/** Natural voice, 0–4 female and 5–9 male; null in files from before it existed. */
		ttsVoice: number | null;
		/** Natural voice denoising steps, 2–16: more is cleaner and slower. */
		ttsSteps: number;
		/** Natural voice pace, 0.8–1.5; 1 is the model's own. */
		ttsSpeed: number;
		osVoice: string | null;
		/** Microphone and speakers by name as the system reports it; null is the system default. */
		inputDevice: string | null;
		outputDevice: string | null;
		reply: ReplyMode;
		/** How much of a spoken reply is said; the rest is only on screen (SPEC §11). */
		say: SpeechLength;
		listeningPaused: boolean;
	};
	/** Web search (SPEC §7): the provider and where a SearXNG instance lives. Keys never come here. */
	search: { provider: SearchProvider; searxngUrl: string };
	memory: {
		/** Bring related notes along with each message (SPEC §9 Recall). */
		recall: boolean;
		/** Update the profile, goals and recap in the background (SPEC §9 Tidy). */
		tidy: boolean;
	};
	updates: UpdateMode;
	launchAtLogin: boolean;
}
