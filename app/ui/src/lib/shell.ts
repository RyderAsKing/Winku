// Typed wrappers for the shell's commands and events. See docs/ARCHITECTURE.md, "Shell ↔ UI contract".
// Outside Tauri (plain `vite` in a browser, used for UI work and screenshots) a mock shell is used.
import type {
	Command,
	Event as EngineEvent,
	ImageAttachment,
	NowLine,
	Request as EngineRequest,
	Response as EngineResponse,
	TaskInfo,
	TaskKind,
} from "../../../../engine/src/protocol.ts";
import type { Settings } from "./settings.ts";

/** Credential Manager accounts: the provider key (default) and one key per hosted search provider. */
export type SecretAccount = "api-key" | "search-api-key" | "search-key-tavily" | "search-key-exa" | "search-key-serper";

/** One result of Test search. */
export interface SearchHit {
	title: string;
	url: string;
	snippet: string;
}

export type WindowMode = "pill" | "bar" | "transcript";

export type MenuItem = "settings" | "history" | "ask_before_running" | "hide_eyes" | "pause_listening" | "quit";

export type UiEvent =
	/** From the summon key: what was selected in the app, read before the bar took focus. */
	| { kind: "summon"; selection?: string | null }
	| { kind: "hide" }
	| { kind: "toggle_transcript" }
	| { kind: "ask_selection"; text: string }
	| { kind: "attach_screenshot"; image: ImageAttachment }
	| { kind: "clear" }
	| { kind: "cycle_thinking" }
	/** An action hotkey captured a selection and sent run_action with this id. */
	| { kind: "action_started"; id: string; slot: number; name: string; output: "replace" | "show" | "agent" }
	/** An action hotkey couldn't run: nothing selected, or the paste-back failed. */
	| { kind: "action_error"; id?: string; slot: number; name: string; message: string }
	| { kind: "talk_start" }
	| { kind: "talk_level"; level: number }
	/** Everything heard so far in this recording, sent as it changes. */
	| { kind: "talk_partial"; text: string }
	/** "" when nothing was heard. */
	| { kind: "talk_end"; text: string }
	/** Text-to-speech started (true) or finished or was stopped (false). */
	| { kind: "speech"; playing: boolean }
	/** The microphone, a model download or speech failed. */
	| { kind: "voice_error"; message: string }
	| { kind: "menu"; item: MenuItem }
	/** An update is downloaded (auto) or available (notify): the eyes show a small dot. */
	| { kind: "update_ready"; version: string }
	/** "Bring Winku here": the pill starts gliding to the pointer (how far, logical px), or has arrived. */
	| { kind: "bring"; phase: "start"; dx: number; dy: number }
	| { kind: "bring"; phase: "end" }
	/** The pill moved across the screen: things now grow the other way. */
	| ({ kind: "layout" } & Layout)
	/** The hotkey prefix has been held alone (true), or that hold ended (false). */
	| { kind: "hotkey_hint"; show: boolean }
	/** A fullscreen app took focus (true) or gave it back (false); the pill is hidden meanwhile. */
	| { kind: "fullscreen"; active: boolean }
	/** The pill is being dragged with the mouse (true), or was dropped (false). */
	| { kind: "held"; active: boolean }
	/** The shell sent a scheduled task's run as a prompt with this id (#43). */
	| { kind: "scheduled_started"; id: string; name: string; taskKind: TaskKind; speak?: "brief" | "enough" | "full" }
	/** Settings window: show this section (open_window with a section, while already open). */
	| { kind: "settings_section"; section: SettingsSection }
	/** Files are being dragged over the main window (true), or left or landed (false). */
	| { kind: "drag"; over: boolean }
	/** Files landed on the main window: the first picture, read as it is on disk, and every other path. */
	| { kind: "drop"; image: DroppedImage | null; paths: string[] }
	/** While `gazeFollow(true)`: the pointer moved, logical px from the main window's top-left. */
	| { kind: "gaze"; x: number; y: number };

/** A picture dropped on Winku, before it is scaled for the model (dropimage.ts). */
export interface DroppedImage {
	path: string;
	name: string;
	mimeType: string;
	/** base64 of the file, no data: prefix */
	data: string;
}

/** Settings sections that can be opened directly. */
export type SettingsSection = "schedules" | "model";

/** Which way the bar and bubble grow from the pill: toward the middle of its monitor. */
export interface Layout {
	alignRight: boolean;
	above: boolean;
	/** The strip on the pill's far side (STRIP in stage.ts) is on screen. Older shells leave it
	 * out: treat that as room. */
	room?: boolean;
}

/** A shape the main window draws, logical px from the stage's top-left. */
export interface Shape {
	x: number;
	y: number;
	w: number;
	h: number;
	/** Corner radius, logical px. The window region is rounded to match on Windows. */
	r: number;
}

export type EngineMessage = EngineEvent | EngineRequest;
type Unlisten = () => void;

/** Commands that get a Result. The shell assigns the id. */
export type CallMessage = Command extends infer C ? (C extends { id: string } | { id?: string } ? Omit<C, "id"> : never) : never;

export interface ShellImpl {
	invoke<T>(command: string, args?: Record<string, unknown>): Promise<T>;
	listen<T>(event: string, handler: (payload: T) => void): Promise<Unlisten>;
}

/** Running inside the app, not the browser preview with its mock engine (ui/src/lib/mock.ts). */
export const isTauri = typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;

const impl: Promise<ShellImpl> = isTauri
	? Promise.all([import("@tauri-apps/api/core"), import("@tauri-apps/api/event")]).then(([core, event]) => ({
			invoke: <T>(command: string, args?: Record<string, unknown>) => core.invoke<T>(command, args),
			listen: <T>(name: string, handler: (payload: T) => void) => event.listen<T>(name, ({ payload }) => handler(payload)),
		}))
	: import("./mock.ts").then((m) => m.createMockShell());

async function invoke<T>(command: string, args?: Record<string, unknown>): Promise<T> {
	return (await impl).invoke<T>(command, args);
}

async function listen<T>(event: string, handler: (payload: T) => void): Promise<Unlisten> {
	return (await impl).listen<T>(event, handler);
}

export interface HotkeyFailure {
	/** Settings field: "summon", "action1"…"action5", "askSelection", "screenshot", "clear", "cycleThinking", "bring" or "leaderKey". */
	name: string;
	binding: string;
	error: string;
}

export interface HotkeysStatus {
	failed: HotkeyFailure[];
}

export interface AltGrReport {
	/** null when the platform can't tell (not Windows), false on X11, where AltGr is a key of its own. */
	altGr: boolean | null;
	/** Keys that type a character with Ctrl+Alt in the current layout. */
	keys: string[];
	/** Settings fields of bindings that use Ctrl+Alt with one of those keys. */
	conflicts: string[];
	/** What to offer instead, "Ctrl+Shift". */
	suggestion: string;
}

export type VoiceModelId = "moonshine-base" | "whisper-base-en" | "parakeet" | "supertonic" | "supertonic-3";

export interface VoiceModel {
	id: VoiceModelId;
	kind: "stt" | "tts";
	name: string;
	sizeMb: number;
	installed: boolean;
	downloading: boolean;
}

export interface OsVoice {
	id: string;
	name: string;
	language: string;
}

/** The memory search model (recall), downloaded like the voice models. */
export interface MemoryModel {
	id: string;
	name: string;
	sizeMb: number;
	installed: boolean;
	downloading: boolean;
}

/** fraction 0…1 while downloading, 1 when installed, -1 when it failed. */
export type DownloadProgress =
	| { what: "stt" | "tts"; model: VoiceModelId; fraction: number }
	| { what: "embed"; model: string; fraction: number };

export interface AudioDevice {
	/** As the system reports it; this is what Settings stores. */
	name: string;
	isDefault: boolean;
}

export interface AudioDevices {
	inputs: AudioDevice[];
	outputs: AudioDevice[];
}

export interface UpdateStatus {
	state: "idle" | "checking" | "available" | "downloading" | "ready" | "error";
	version?: string;
	notes?: string;
	error?: string;
}

export const shell = {
	send: (message: Command) => invoke<void>("engine_send", { message }),
	call: <T>(message: CallMessage) => invoke<T>("engine_call", { message }),
	respond: (response: EngineResponse) => invoke<void>("engine_respond", { response }),
	settingsGet: () => invoke<Settings>("settings_get"),
	/** Tell the shell whether the eyes are awake; it reads the caret only then. */
	eyesAwake: (awake: boolean) => (isTauri ? invoke<void>("eyes_awake", { awake }) : Promise.resolve()),
	settingsSet: (settings: Settings) => invoke<Settings>("settings_set", { settings }),
	/** One Settings page ("model" … "app") or "all" back at its defaults; resolves to the new settings. */
	settingsReset: (scope: string) => invoke<Settings>("settings_reset", { scope }),
	/** Forgets the saved pill positions and moves the pill to its fresh-install spot. */
	pillResetPosition: () => invoke<Settings>("pill_reset_position"),
	secretSet: (apiKey: string, account?: SecretAccount) => invoke<void>("secret_set", { apiKey, account }),
	secretClear: (account?: SecretAccount) => invoke<void>("secret_clear", { account }),
	secretPresent: (account?: SecretAccount) => invoke<boolean>("secret_present", { account }),
	/** Runs the saved web search choice once: the first three results, or rejects with the reason. */
	searchTest: (query: string) => invoke<{ results: SearchHit[] }>("search_test", { query }),
	windowMode: (mode: WindowMode) => invoke<void>("window_mode", { mode }),
	/** The stage size and the shapes drawn on it (logical px). The window becomes the stage around
	 * the pill, clipped to the shapes on Windows. Returns which way things grow. */
	/** `inset`: the strip on the pill's far side; `side`: room past the pill's outer side (long hair). */
	windowShape: (width: number, height: number, inset: number, side: number, shapes: Shape[]) => invoke<Layout>("window_shape", { width, height, inset, side, shapes }),
	windowLayout: () => invoke<Layout | null>("window_layout"),
	openWindow: (name: "settings" | "history", section?: SettingsSection) =>
		invoke<void>("open_window", section ? { name, section } : { name }),
	/** Scheduled tasks, soonest first (#43). */
	tasksList: () => invoke<TaskInfo[]>("tasks_list"),
	taskCancel: (id: string) => invoke<void>("task_cancel", { id }),
	/** The message box has text: due tasks wait until it is sent or cleared. */
	draftState: (draft: boolean) => invoke<void>("draft_state", { draft }),
	/** Report the pointer (`ui` `gaze`) while true, so the eyes can follow it across the screen. */
	gazeFollow: (on: boolean) => invoke<void>("gaze_follow", { on }),
	contextMenu: () => invoke<void>("context_menu"),
	hotkeysStatus: () => invoke<HotkeysStatus>("hotkeys_status"),
	hotkeysAltGr: () => invoke<AltGrReport>("hotkeys_altgr"),
	/** Open About me in the default editor, or the memory or voice folder. */
	openDataPath: (what: "about_me" | "memory" | "voice") => invoke<void>("open_data_path", { what }),
	nowLine: () => invoke<NowLine>("now_line"),
	screenshot: () => invoke<ImageAttachment>("screenshot"),
	/** Open an http(s) URL in the default browser. */
	openExternal: (url: string) => invoke<void>("open_external", { url }),
	openVisual: (id: string) => invoke<void>("open_visual", { id }),
	/** Read `text` aloud, replacing what is playing, or after it with `append`. */
	speak: (text: string, append = false) => invoke<void>("speak", { text, append }),
	stopSpeaking: () => invoke<void>("stop_speaking"),
	updateStatus: () => invoke<UpdateStatus>("update_status"),
	updateCheck: () => invoke<UpdateStatus>("update_check"),
	/** Download if needed, install and relaunch. */
	updateRestart: () => invoke<void>("update_restart"),
	appVersion: async () => {
		if (!isTauri) return "0.0.1";
		const { getVersion } = await import("@tauri-apps/api/app");
		return getVersion();
	},
	audioDevices: () => invoke<AudioDevices>("audio_devices"),
	/** Settings only: show the chosen microphone's level (onMicTestLevel), without transcribing. */
	micTestStart: () => invoke<void>("mic_test_start"),
	micTestStop: () => invoke<void>("mic_test_stop"),
	voiceOsVoices: () => invoke<OsVoice[]>("voice_os_voices"),
	voiceModels: () => invoke<VoiceModel[]>("voice_models"),
	voiceModelDownload: (id: VoiceModelId) => invoke<void>("voice_model_download", { id }),
	voiceModelRemove: (id: VoiceModelId) => invoke<void>("voice_model_remove", { id }),
	memoryModelStatus: () => invoke<MemoryModel>("memory_model_status"),
	/** Starts the download and returns; progress comes as download_progress with what "embed". */
	memoryModelDownload: () => invoke<void>("memory_model_download"),
	memoryModelRemove: () => invoke<void>("memory_model_remove"),
	/** Drag the main window by the eyes until the button comes up. The shell follows the mouse
	 * itself; touch and pen use the OS move (core:window:allow-start-dragging). */
	startDrag: async (pointerType: string) => {
		if (!isTauri) return;
		if (pointerType === "mouse") return invoke<void>("window_drag");
		const { getCurrentWindow } = await import("@tauri-apps/api/window");
		await getCurrentWindow().startDragging();
	},
	/** Close the current window (Settings, History). */
	closeWindow: async () => {
		if (!isTauri) return window.close();
		const { getCurrentWindow } = await import("@tauri-apps/api/window");
		await getCurrentWindow().close();
	},
};

export const onEngine = (handler: (message: EngineMessage) => void) => listen<EngineMessage>("engine", handler);
export const onUi = (handler: (event: UiEvent) => void) => listen<UiEvent>("ui", handler);
/** The text caret of the app being typed in, in logical px from the main window's top-left (Lively eyes). */
/** Lively: the pointer came near the pill (the shell polls while the eyes sleep): wake the eyes. */
export const onPointerNear = (handler: () => void) => listen<null>("pointer-near", () => handler());
export const onCaret = (handler: (at: { x: number; y: number }) => void) => listen<{ x: number; y: number }>("caret", handler);

export const onSettingsChanged = (handler: (settings: Settings) => void) => listen<Settings>("settings_changed", handler);

export const onDownloadProgress = (handler: (progress: DownloadProgress) => void) =>
	listen<DownloadProgress>("download_progress", handler);

/** 0…1, the same scale as talk_level, about 15 a second while the microphone test runs. */
export const onMicTestLevel = (handler: (level: number) => void) => listen<number>("mic_test_level", handler);

/** The microphone test ended (stopped, 30 seconds passed, the talk key was held): null, or why it failed. */
export const onMicTestEnd = (handler: (error: string | null) => void) => listen<string | null>("mic_test_end", handler);

export const onUpdateStatus = (handler: (status: UpdateStatus) => void) => listen<UpdateStatus>("update_status", handler);

export const onTasksChanged = (handler: (tasks: TaskInfo[]) => void) => listen<TaskInfo[]>("tasks_changed", handler);

export const onHotkeysStatus = (handler: (status: HotkeysStatus) => void) => listen<HotkeysStatus>("hotkeys_status", handler);

let nextId = 0;
/** Unique id for prompts and actions sent from this window. */
export function newId(prefix: string): string {
	nextId += 1;
	return `${prefix}-${Date.now().toString(36)}-${nextId}`;
}
