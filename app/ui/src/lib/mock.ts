// Browser-only stand-in for the Tauri shell and engine, for UI work and screenshots.
// Loaded by shell.ts when the page is not running inside Tauri. URL parameters pick a scenario:
//   ?connect=1     no provider yet (Connect form)
//   ?ctx=0.62      context fullness
//   ?thinking=high Main thinking level
//   ?theme=snow    a face theme; ?eye=pink or ?eye=custom&hex=ff8800 an eye colour
//   ?noroom=1      the pill is against the screen edge: no strip for the meter while typing
//   ?altgr=1       the keyboard layout has AltGr (Settings offers Ctrl+Shift)
//   ?taken=action2 a hotkey another app already registered
//   ?long=1        transcript with long paths, unbroken text, code and a table
//   ?many=1        forty extra archived conversations
//   ?empty=1       no History entries
//   ?tasks=1       three scheduled tasks, and a scheduled run and a notice in the transcript
import type { Command, ExtensionInfo, HistoryEntry, MemoryOverview, MemoryPreview, ModelInfo, ProviderInfo, TaskInfo, ThinkingLevel, TranscriptItem } from "../../../../engine/src/protocol.ts";
import { appearanceOf, customColourOf, eyeColourOf, themeOf } from "./appearance.ts";
import { defaultSettings } from "./defaults.ts";
import type { Settings } from "./settings.ts";
import type { Shape, ShellImpl } from "./shell.ts";

type Handler = (payload: unknown) => void;

const params = new URLSearchParams(location.search);
const now = Date.UTC(2026, 10, 11, 12);

const SAMPLE_TRANSCRIPT: TranscriptItem[] = [
	{ kind: "compaction", id: "c1", summary: "You planned a trip to Lisbon and asked for packing lists. We settled on carry-on only.", at: now - 3_600_000 },
	{ kind: "user", id: "u1", text: "What's the quickest way to convert a PNG folder to WebP on Windows?", images: 0, at: now - 600_000 },
	{
		kind: "tool",
		id: "t1",
		name: "powershell",
		summary: "Get-Command cwebp",
		ok: true,
		detail: "CommandType Name  Version\n----------- ----  -------\nApplication cwebp.exe 1.4.0",
		at: now - 590_000,
	},
	{
		kind: "assistant",
		id: "a1",
		text: "You already have `cwebp`. From the folder, run:\n\n```powershell\nGet-ChildItem *.png | ForEach-Object { cwebp -q 82 $_ -o ($_.BaseName + '.webp') }\n```\n\nQuality 82 keeps text sharp at about a third of the size.",
		mood: "happy",
		at: now - 580_000,
	},
	{ kind: "memory_saved", id: "m1", saveId: "s1", title: "Prefers WebP at quality 82 for screenshots", undone: false, at: now - 570_000 },
	{ kind: "user", id: "u2", text: "thanks!", images: 0, at: now - 60_000 },
	{ kind: "assistant", id: "a2", text: "Any time.", mood: "hearts", at: now - 58_000 },
];

const SAMPLE_TASKS: TaskInfo[] = [
	{ id: "3f9a2c1d", name: "Check the oven", kind: "timer", selfPaced: false, nextRunAt: now + 14 * 60_000, runs: 0, status: "scheduled" },
	{ id: "8b10e4f2", name: "Reply to Eg0", kind: "loop", selfPaced: false, everyMs: 120_000, nextRunAt: now + 90_000, expiresAt: now + 7 * 86_400_000, runs: 3, status: "scheduled" },
	{ id: "c71d5a09", name: "Build fails", kind: "watch", selfPaced: false, description: "the nightly build fails", expiresAt: now + 7 * 86_400_000, runs: 0, status: "watching" },
];

const TASK_TRANSCRIPT: TranscriptItem[] = [
	{ kind: "user", id: "su1", text: "Check Eg0's DM in Discord and answer anything new.", images: 0, scheduled: { name: "Reply to Eg0", kind: "loop" }, at: now - 40_000 },
	{ kind: "assistant", id: "sa1", text: "Nothing new from Eg0 since the last check.", at: now - 38_000 },
	{ kind: "notice", id: "n1", text: 'Missed while Winku was closed: "Stand-up notes" was due at 09:00.', at: now - 30_000 },
];

const SAMPLE_HISTORY: HistoryEntry[] = [
	{ id: "cur", kind: "thread", title: "What's the quickest way to convert a PNG folder to WebP on Windows?", startedAt: now - 3_700_000, updatedAt: now - 58_000, messageCount: 6, current: true },
	{ id: "act1", kind: "action", title: "Fix grammar: Thanks for the quick turnaround, I'll loop in…", startedAt: now - 7_200_000, updatedAt: now - 7_200_000, messageCount: 2, current: false },
	{ id: "old1", kind: "thread", title: "Draft a polite reply declining the Thursday meeting", startedAt: now - 86_400_000, updatedAt: now - 85_000_000, messageCount: 8, current: false },
	{ id: "old2", kind: "thread", title: "Why does my laptop fan spin up when the lid is closed?", startedAt: now - 3 * 86_400_000, updatedAt: now - 3 * 86_400_000, messageCount: 12, current: false },
];

const PROVIDERS: ProviderInfo[] = [
	{ id: "anthropic", name: "Anthropic", keyUrl: "https://console.anthropic.com/settings/keys" },
	{ id: "openai", name: "OpenAI", keyUrl: "https://platform.openai.com/api-keys" },
	{ id: "google", name: "Google Gemini", keyUrl: "https://aistudio.google.com/apikey" },
	{ id: "openrouter", name: "OpenRouter", keyUrl: "https://openrouter.ai/keys" },
	{ id: "groq", name: "Groq" },
	{ id: "mistral", name: "Mistral" },
];

/** ?extension: pi-claude-code installed, its provider signed in and picked. */
const CLAUDE_CODE: ExtensionInfo = {
	name: "@earendil-works/pi-claude-code",
	version: "0.1.0",
	description: "Experimental pi provider for Claude Pro/Max subscriptions through Claude Code",
	source: "github:earendil-works/pi-claude-code",
	providers: [{ id: "claude-code", name: "Claude Code Subscription (Experimental)" }],
};

const MODELS: ModelInfo[] = [
	{ id: "claude-sonnet-4-5", name: "Claude Sonnet 4.5", supportsImages: true, contextWindow: 200_000, thinkingLevels: ["off", "low", "medium", "high", "max"] },
	{ id: "claude-haiku-4-5", name: "Claude Haiku 4.5", supportsImages: true, contextWindow: 200_000, thinkingLevels: ["off", "low", "medium", "high"] },
	{ id: "claude-opus-4-1", name: "Claude Opus 4.1", supportsImages: true, contextWindow: 200_000, thinkingLevels: ["off", "low", "medium", "high", "max"] },
];

const LONG_REPLY = `## Files ready for review

Here is a long path: C:\\Users\\Sam\\Documents\\${"project-with-a-long-name".repeat(12)}.md

[Read the reference](https://example.com/${"reference".repeat(30)})

${"Unbroken".repeat(45)}

\`\`\`typescript
const path = "${"long-path/".repeat(35)}";
\`\`\`

| File | Result |
| --- | --- |
| ${"filename".repeat(30)} | Ready |

All files are ready. Review the changes before continuing.`;

const EXPLAIN =
	"**Idempotent** means doing it twice has the same effect as doing it once.\n\n- Setting a light switch to *on* is idempotent.\n- Flipping it is not: the second flip undoes the first.";

/** What the mock says aloud for REPLY when the prompt asks for speech. */
const SAID = "Press Windows, Shift and S, then drag over the part you want. It lands on your clipboard.";

const REPLY =
	"Sure. Press **Win+Shift+S**, drag over the area, and the capture lands on your clipboard. Paste it into Paint or any chat window to save or share it.";

/** The window region as a CSS clip on the stage (shapes are in window px; the stage sits `side`
 * px in from the window's left edge when the pill is on the left). */
function clipToShapes({ side = 0, shapes }: { side?: number; shapes: Shape[] }, alignRight: boolean) {
	const stage = document.querySelector<HTMLElement>(".stage");
	if (!stage) return;
	const dx = alignRight ? 0 : side;
	const rect = ({ x, y, w, h, r = 0 }: Shape) => {
		const q = Math.min(r, w / 2, h / 2);
		const [l, t] = [x - dx, y];
		return `M ${l + q} ${t} H ${l + w - q} A ${q} ${q} 0 0 1 ${l + w} ${t + q} V ${t + h - q} A ${q} ${q} 0 0 1 ${l + w - q} ${t + h} H ${l + q} A ${q} ${q} 0 0 1 ${l} ${t + h - q} V ${t + q} A ${q} ${q} 0 0 1 ${l + q} ${t} Z`;
	};
	stage.style.clipPath = `path(nonzero, "${shapes.map(rect).join(" ")}")`;
}

export function createMockShell(): ShellImpl {
	const handlers = new Map<string, Set<Handler>>();
	const emit = (event: string, payload: unknown) => {
		for (const h of handlers.get(event) ?? []) h(payload);
	};

	// For the motion check: feed shell events (the `ui` gaze report, caret) from the page.
	(window as unknown as { __mockEmit?: typeof emit }).__mockEmit = emit;
	let settings: Settings = defaultSettings();
	const size = params.get("size");
	if (size === "medium" || size === "large") settings = { ...settings, eyes: { ...settings.eyes, size } };
	// ?theme=snow and ?eye=pink (or ?eye=custom&hex=ff8800) preview a theme and an eye colour.
	const theme = themeOf(params.get("theme"));
	const eye = eyeColourOf(params.get("eye"));
	settings = { ...settings, eyes: { ...settings.eyes, theme, eyeColour: eye, customColour: customColourOf(`#${params.get("hex") ?? ""}`) } };
	// ?hair=bun&hairhex=d8b46a&mustache=handlebar&beard=full&lashes=feminine&brows=arched previews Appearance.
	const hex = (k: string) => (params.has(k) ? `#${params.get(k)}` : null);
	settings = {
		...settings,
		appearance: appearanceOf({ hair: params.get("hair"), hairColour: hex("hairhex"), mustache: params.get("mustache"), mustacheColour: hex("mustachehex"), beard: params.get("beard"), beardColour: hex("beardhex"), lashes: params.get("lashes"), lashColour: hex("lashhex"), brows: params.get("brows"), browColour: hex("browhex") }),
	};
	// ?left puts the pill on the left half of the screen, ?low in the lower part.
	const layout = { alignRight: !params.has("left"), above: params.has("low"), room: !params.has("noroom") };
	let hasKey = !params.has("connect");
	const searchKeys = new Set<string>();
	let extensions: ExtensionInfo[] = params.has("extension") ? [CLAUDE_CODE] : [];
	let micTest: ReturnType<typeof setInterval> | null = null;
	let micTestStop: ReturnType<typeof setTimeout> | null = null;
	const commandsStopMicTest = () => {
		if (micTest) clearInterval(micTest);
		if (micTestStop) clearTimeout(micTestStop);
		const wasRunning = micTest !== null;
		micTest = null;
		micTestStop = null;
		if (wasRunning) emit("mic_test_end", null);
	};
	let pendingAsk: ((decision: string) => void) | null = null;
	if (hasKey) {
		settings = {
			...settings,
			voiceProfiles: { default: "casual", byApp: { "outlook.exe": "work" } },
			askBeforeRunning: params.has("ask"),
			alwaysAllow: params.has("ask") ? ["powershell:Get-ChildItem", "open:https://github.com"] : [],
			provider: { kind: "catalog", id: params.has("extension") ? "claude-code" : "anthropic" },
			main: { id: "claude-sonnet-4-5", thinking: (params.get("thinking") as ThinkingLevel | null) ?? "medium" },
		};
	}
	const ctx = Number(params.get("ctx") ?? "0.23");
	let timers: ReturnType<typeof setTimeout>[] = [];
	let streaming: string | null = null;

	const ready = () => {
		if (!settings.provider || !settings.main) return;
		emit("engine", {
			type: "ready",
			provider: "anthropic",
			model: settings.main.id,
			contextWindow: 200_000,
			supportsImages: true,
			thinking: settings.main.thinking,
			thinkingLevels: ["off", "low", "medium", "high", "max"],
		});
		emit("engine", { type: "context", tokens: Math.round(ctx * 200_000), contextWindow: 200_000, percent: ctx * 100 });
	};

	const stream = (id: string, speak: boolean) => {
		timers.forEach(clearTimeout);
		timers = [];
		streaming = id;
		emit("engine", { type: "thinking", id });
		const words = REPLY.split(/(?<= )/);
		let t = 900;
		// Like the engine for a spoken reply: the <say> block comes first, then the written part.
		if (speak) {
			timers.push(setTimeout(() => emit("engine", { type: "say", id, text: SAID }), t));
			t += 500;
		}
		for (const word of words) {
			timers.push(setTimeout(() => emit("engine", { type: "text_delta", id, delta: word }), t));
			t += 45;
		}
		timers.push(
			setTimeout(() => {
				streaming = null;
				emit("engine", { type: "reply_end", id, text: REPLY, aborted: false, mood: "happy" });
				emit("engine", { type: "context", tokens: Math.round((ctx + 0.01) * 200_000), contextWindow: 200_000, percent: (ctx + 0.01) * 100 });
			}, t + 100),
		);
	};

	const handleSend = (message: Command) => {
		if (message.type === "prompt") {
			if (/\bremember\b/i.test(message.text)) memoryReply(message.id);
			else if (/\bclean up\b/i.test(message.text)) askReply(message.id);
			else if (/\bchart\b/i.test(message.text)) drawReply(message.id);
			else stream(message.id, Boolean(message.speak));
		}
		if (message.type === "abort" && streaming) {
			timers.forEach(clearTimeout);
			timers = [];
			// Like the engine: an aborted reply still ends with reply_end.
			emit("engine", { type: "reply_end", id: streaming, text: "", aborted: true });
			streaming = null;
		}
		if (message.type === "set_thinking") {
			emit("engine", { type: "thinking_changed", role: message.role, level: message.level });
		}
	};

	const handleCall = (message: Command): unknown => {
		switch (message.type) {
			case "transcript":
				if (params.has("tasks")) return [...SAMPLE_TRANSCRIPT, ...TASK_TRANSCRIPT];
				return params.has("long") ? [...SAMPLE_TRANSCRIPT, { kind: "assistant", id: "long", text: LONG_REPLY, at: now }] : SAMPLE_TRANSCRIPT;
			case "history_list":
				return (params.has("empty") ? [] : params.has("many") ? [...SAMPLE_HISTORY, ...Array.from({ length: 40 }, (_, i) => ({ ...SAMPLE_HISTORY[2], id: `archive-${i}`, title: `Archive ${i + 1}: ${"LongProjectPath".repeat(12)}`, updatedAt: now - (i + 4) * 86400000 }))] : SAMPLE_HISTORY).filter((h) => !message.query || h.title.toLowerCase().includes(message.query.toLowerCase()));
			case "history_read":
				return params.has("long") ? [...SAMPLE_TRANSCRIPT, { kind: "assistant", id: "long", text: LONG_REPLY, at: now }] : SAMPLE_TRANSCRIPT;
			case "history_delete":
				return undefined;
			case "clear":
				setTimeout(() => emit("engine", { type: "thread_changed", reason: "clear", sessionId: "new" }), 10);
				return { undoToken: "undo-1" };
			case "list_providers":
				return extensions.length
					? [...PROVIDERS, { id: "claude-code", name: "Claude Code Subscription (Experimental)", extension: CLAUDE_CODE.name, signedIn: "Claude Code max" }]
					: PROVIDERS;
			case "extensions_list":
				return extensions;
			case "extension_install":
				extensions = [CLAUDE_CODE];
				return CLAUDE_CODE;
			case "extension_remove":
				extensions = [];
				return undefined;
			case "list_models":
				return MODELS;
			case "test_connection":
				return { ok: true, supportsImages: true };
			case "voice_list":
				return [
					{ name: "casual", summary: "Casual: short, warm, lowercase is fine" },
					{ name: "work", summary: "Work: clear, polite, no slang" },
				];
			case "memory_forget_all":
				Object.assign(memory, { profile: "", goals: "", recap: "", notes: [], indexed: { notes: 0, embedded: 0 }, lastTidy: null });
				return { removed: 4 };
			case "memory_overview":
				return structuredClone(memory);
			case "memory_preview":
				return previewMemory(memory, message.text, !params.has("nomodel"));
			case "memory_map":
				return { links: MAP_LINKS.filter((l) => memory.notes.some((n) => n.id === l.a) && memory.notes.some((n) => n.id === l.b)) };
			case "memory_core_set":
				memory[message.which] = message.text.trim();
				return undefined;
			case "memory_note_delete":
				memory.notes = memory.notes.filter((n) => n.id !== message.noteId);
				return undefined;
			case "memory_tidy":
				return new Promise((resolve) =>
					setTimeout(() => {
						memory.lastTidy = Date.now();
						resolve({ changed: false });
					}, 1500),
				);
			case "voice_proposal_decision":
				return { written: message.accept };
			default:
				return undefined;
		}
	};

	/** A reply that saves a memory and proposes a voice change ("remember …" prompts). */
	const memoryReply = (id: string) => {
		emit("engine", { type: "thinking", id });
		timers.push(
			setTimeout(() => {
				emit("engine", { type: "memory_saved", id, saveId: "s-1", title: "Signs off work emails with “Cheers, Sam”" });
				emit("engine", {
					type: "voice_proposal",
					id,
					proposalId: "v-1",
					profile: "work",
					current: "# Work\n- Clear and polite.\n- No slang.",
					content: "# Work\n- Clear and polite.\n- No slang.\n- Sign off with “Cheers, Sam”.",
					reason: "add your sign-off.",
				});
				const text = "Noted. Want me to add it to your work voice too?";
				emit("engine", { type: "text_delta", id, delta: text });
				emit("engine", { type: "reply_end", id, text, aborted: false, mood: "happy" });
			}, 600),
		);
	};

	/** A reply that draws a visual ("chart" prompts): the title streams in, then the call ends. The
	 * browser has no visual scheme, so it ends with text instead of a visual. */
	const drawReply = (id: string) => {
		emit("engine", { type: "thinking", id });
		const toolCallId = "t-draw";
		const title = "Sales by region, last quarter";
		let t = 500;
		for (let i = 6; i <= title.length; i += 6) {
			const partial = title.slice(0, i);
			timers.push(setTimeout(() => emit("engine", { type: "drawing", id, toolCallId, title: partial }), t));
			t += 120;
		}
		timers.push(setTimeout(() => emit("engine", { type: "drawing", id, toolCallId, title }), t));
		timers.push(setTimeout(() => emit("engine", { type: "tool_start", id, toolCallId, name: "show", summary: title }), t + 3500));
		timers.push(
			setTimeout(() => {
				emit("engine", { type: "tool_end", id, toolCallId, ok: true, summary: title });
				const text = "The north region grew fastest, up 18%.";
				emit("engine", { type: "text_delta", id, delta: text });
				emit("engine", { type: "reply_end", id, text, aborted: false, mood: "happy" });
			}, t + 3700),
		);
	};

	/** "Ask before running": a tool call that waits for Allow / Deny ("clean up" prompts). */
	const askReply = (id: string) => {
		emit("engine", { type: "thinking", id });
		const toolCallId = "t-ask";
		const summary = "Remove-Item $HOME\\Downloads\\*.tmp";
		timers.push(
			setTimeout(() => {
				emit("engine", { type: "tool_start", id, toolCallId, name: "powershell", summary });
				emit("engine", {
					type: "request",
					id: "r-ask",
					method: "permission",
					params: { replyId: id, tool: "powershell", summary: `Run: ${summary}`, allowKey: "powershell:Remove-Item" },
				});
				pendingAsk = (decision) => {
					pendingAsk = null;
					const ok = decision !== "deny";
					emit("engine", { type: "tool_end", id, toolCallId, ok, summary });
					const text = ok ? "Done. I removed 14 temporary files from Downloads." : "Okay, I left them alone.";
					emit("engine", { type: "text_delta", id, delta: text });
					emit("engine", { type: "reply_end", id, text, aborted: false, mood: ok ? "happy" : "neutral" });
				};
			}, 500),
		);
	};

	/** What the shell does for an action hotkey (SPEC §6), with a canned result. */
	let actionCount = 0;
	const action = (slot: number, selection = "idempotent") => {
		const spec = settings.actions[slot - 1];
		if (!spec) return;
		if (!selection) {
			emit("ui", { kind: "action_error", slot, name: spec.name, message: "Select some text first" });
			return;
		}
		actionCount += 1;
		const id = `action-${actionCount}`;
		emit("ui", { kind: "action_started", id, slot, name: spec.name, output: spec.output });
		if (spec.output === "agent") return stream(id, false);
		const words = EXPLAIN.split(/(?<= )/);
		let t = 700;
		for (const word of words) {
			timers.push(setTimeout(() => emit("engine", { type: "action_delta", id, delta: word }), t));
			t += 35;
		}
		timers.push(
			setTimeout(() => emit("engine", { type: "action_end", id, text: EXPLAIN, output: spec.output, aborted: false }), t + 50),
		);
	};

	// Voice: models, a fake download, and speech that "plays" for a moment.
	const models = [
		{ id: "moonshine-base", kind: "stt", name: "Moonshine base (English)", sizeMb: 111, installed: params.has("voice") },
		{ id: "whisper-base-en", kind: "stt", name: "Whisper base.en", sizeMb: 209, installed: false },
		{ id: "parakeet", kind: "stt", name: "Parakeet TDT 0.6B v2 (English)", sizeMb: 482, installed: false },
		{ id: "supertonic", kind: "tts", name: "Supertonic (English)", sizeMb: 85, installed: false },
	];
	// Memory: what Settings shows, its search model, and a tidy that takes a moment.
	const memoryModel = { id: "bge-small-en-v1.5", kind: "embed", name: "bge-small-en-v1.5", sizeMb: 34, installed: !params.has("nomodel") };
	const day = 86_400_000;
	const memory: MemoryOverview = params.has("nomemory")
		? { profile: "", goals: "", recap: "", notes: [], indexed: { notes: 0, embedded: 0 }, lastTidy: null, tidying: false }
		: {
				profile: "- Lives in Lisbon, works from home\n- Has a dog called Biscuit who needs a walk at six\n- Writes TypeScript and Rust; prefers Bun\n- Likes short answers with the command first",
				goals: "- Ship Winku 0.2 with memory by Friday\n- Run a half marathon in March",
				recap: "Planned the 0.2 release: memory is the main item, the settings page needs a notes list, screenshots still to do.",
				notes: [
					{ id: "n1", topic: "work", title: "Release checklist", date: now - 2 * day, preview: "Bump versions in three places, tag, then let the release workflow sign and upload the installers.", important: true },
					{ id: "n2", topic: "screenshots", title: "Prefers WebP at quality 82", date: now - 5 * day, preview: "Screenshots for the blog go out as WebP at quality 82, 1600 px wide.", important: false },
					{ id: "n3", topic: "food", title: "Coffee", date: now - 9 * day, preview: "Oat milk, no sugar. Decaf after four.", important: false },
					{ id: "n4", topic: "threads", title: "Fixing the AltGr hotkeys", date: now - 12 * day, preview: "Worked out why Ctrl+Alt keys type characters on Polish layouts and moved the defaults.", important: false },
					{ id: "n5", topic: "travel", title: "Porto in December", date: now - 20 * day, preview: "Train from Lisbon on the 12th, back on the 15th. Wants a quiet place near the river.", important: false },
					...mapNotes(now, day),
				],
				indexed: { notes: 5 + MAP_NOTES.length, embedded: 5 + MAP_NOTES.length },
				lastTidy: now - 12 * 60_000,
				tidying: false,
			};
	const downloading = new Set<string>();
	const download = (id: string) => {
		const model = models.find((m) => m.id === id) ?? (id === memoryModel.id ? memoryModel : undefined);
		if (!model || model.installed || downloading.has(id)) return;
		downloading.add(id);
		const what = model.kind;
		for (let step = 0; step <= 20; step++) {
			timers.push(
				setTimeout(() => {
					if (step === 20) {
						downloading.delete(id);
						model.installed = true;
					}
					emit("download_progress", { what, model: id, fraction: step / 20 });
				}, step * 150),
			);
		}
	};
	let speechTimer: ReturnType<typeof setTimeout> | undefined;
	let speechEnds = 0;
	const speechLeft = () => Math.max(0, speechEnds - Date.now());
	/** Stops the pretend speech; `quietly` (an append taking over) sends no playing: false. */
	const stopSpeech = (quietly = false) => {
		if (speechTimer === undefined) return;
		clearTimeout(speechTimer);
		speechTimer = undefined;
		if (!quietly) emit("ui", { kind: "speech", playing: false });
	};
	/** Hold-to-talk by hand: talk_start, a few levels, then talk_end with `text` after `ms` (or never, if ms < 0). */
	const talk = (text: string, ms = 1200) => {
		stopSpeech();
		emit("ui", { kind: "talk_start" });
		if (params.has("download")) emit("download_progress", { what: "stt", model: "moonshine-base", fraction: 0.42 });
		if (ms < 0) return;
		for (let t = 100; t < ms; t += 100) timers.push(setTimeout(() => emit("ui", { kind: "talk_level", level: 0.3 + 0.4 * Math.abs(Math.sin(t)) }), t));
		// The words so far, a few more each time, as the shell sends them while recording.
		const words = text.split(" ");
		for (let n = 2; n < words.length; n += 2) {
			timers.push(setTimeout(() => emit("ui", { kind: "talk_partial", text: words.slice(0, n).join(" ") }), (ms * n) / words.length));
		}
		timers.push(setTimeout(() => emit("ui", { kind: "talk_end", text }), ms));
	};

	// The shell's hotkey hints, in the browser: Ctrl+Alt held on its own for 450 ms.
	let hintTimer: ReturnType<typeof setTimeout> | undefined;
	let hintShown = false;
	const endHint = () => {
		clearTimeout(hintTimer);
		hintTimer = undefined;
		if (hintShown) emit("ui", { kind: "hotkey_hint", show: false });
		hintShown = false;
	};
	window.addEventListener("keydown", (e) => {
		const prefixOnly = e.ctrlKey && e.altKey && !e.shiftKey && !e.metaKey && (e.key === "Control" || e.key === "Alt");
		if (!prefixOnly) return endHint();
		if (hintTimer === undefined && !hintShown) {
			hintTimer = setTimeout(() => {
				hintShown = true;
				emit("ui", { kind: "hotkey_hint", show: true });
			}, 450);
		}
	});
	window.addEventListener("keyup", endHint);
	window.addEventListener("blur", endHint);

	let tasks: TaskInfo[] = params.has("tasks") ? structuredClone(SAMPLE_TASKS) : [];
	/** A scheduled run starting, as the shell would send it (#43). */
	const scheduled = (name = "Reply to Eg0") => {
		const id = `task-${Date.now().toString(36)}`;
		emit("ui", { kind: "scheduled_started", id, name, taskKind: "loop" });
		stream(id, false);
	};

	// Hooks for the screenshot script: fire shell `ui` events or engine events by hand.
	(window as unknown as { __winkuMock: unknown }).__winkuMock = {
		ui: (event: unknown) => emit("ui", event),
		engine: (event: unknown) => emit("engine", event),
		action,
		talk,
		scheduled,
	};

	return {
		async invoke<T>(command: string, args?: Record<string, unknown>): Promise<T> {
			const message = args?.message as Command | undefined;
			switch (command) {
				case "engine_send":
					if (message) handleSend(message);
					return undefined as T;
				case "engine_call":
					await new Promise((r) => setTimeout(r, 120));
					return (message ? handleCall(message) : undefined) as T;
				case "settings_get":
					return structuredClone(settings) as T;
				case "settings_set":
					// Like the real shell, which gets them as JSON (a Svelte state proxy can't be cloned).
					settings = JSON.parse(JSON.stringify(args?.settings)) as Settings;
					emit("settings_changed", settings);
					setTimeout(ready, 50);
					return structuredClone(settings) as T;
				case "settings_reset": {
					const d = defaultSettings();
					const s = settings;
					const scope = String(args?.scope);
					const fields: Record<string, (keyof Settings)[]> = {
						conversation: ["contextLimit", "compactionReserveTokens", "assistantStyle"],
						tools: ["askBeforeRunning", "alwaysAllow", "search"],
						speech: ["voice"],
						memory: ["memory"],
						actions: ["actions"],
						keys: ["hotkeys", "leaderKey"],
						app: ["launchAtLogin", "updates"],
					};
					const thinking = <T extends { thinking: ThinkingLevel } | null | undefined>(m: T) => (m ? { ...m, thinking: "medium" as ThinkingLevel } : m);
					if (scope === "all") settings = { ...d, provider: s.provider, main: thinking(s.main), quick: thinking(s.quick) };
					else if (scope === "model") settings = { ...s, main: thinking(s.main), quick: thinking(s.quick) };
					else if (scope === "eyes") settings = { ...s, eyes: { ...d.eyes, positions: s.eyes.positions, eyeColour: s.eyes.eyeColour, customColour: s.eyes.customColour } };
					else if (scope === "appearance") settings = { ...s, appearance: d.appearance, eyes: { ...s.eyes, eyeColour: d.eyes.eyeColour, customColour: d.eyes.customColour } };
					else if (fields[scope]) settings = { ...s, ...Object.fromEntries(fields[scope].map((k) => [k, d[k]])) };
					else throw `unknown settings scope: ${scope}`;
					emit("settings_changed", settings);
					return structuredClone(settings) as T;
				}
				case "pill_reset_position":
					settings = { ...settings, eyes: { ...settings.eyes, positions: {} } };
					emit("settings_changed", settings);
					return structuredClone(settings) as T;
				case "secret_present":
					return (typeof args?.account === "string" && args.account !== "api-key" ? searchKeys.has(args.account) : hasKey) as T;
				case "secret_set":
					if (typeof args?.account === "string" && args.account !== "api-key") searchKeys.add(args.account);
					else hasKey = true;
					return undefined as T;
				case "secret_clear":
					if (typeof args?.account === "string" && args.account !== "api-key") searchKeys.delete(args.account);
					else hasKey = false;
					return undefined as T;
				case "search_test": {
					await new Promise((r) => setTimeout(r, 400));
					const { provider, searxngUrl } = settings.search;
					if (provider === "off") throw new Error("Web search is turned off (Settings > Tools > Web search)");
					if (provider !== "searxng" && !searchKeys.has(provider === "brave" ? "search-api-key" : `search-key-${provider}`)) throw new Error("Web search is not set up (no search key)");
					if (provider === "searxng" && searxngUrl.includes("9999")) throw new Error(`SearXNG at ${searxngUrl} could not be reached. Is it running?`);
					const hits = [
						{ title: "Winku, a desktop assistant", url: "https://example.com/winku", snippet: "An open source desktop assistant." },
						{ title: "Open source assistants compared", url: "https://example.org/assistants", snippet: "A look at the field." },
						{ title: "Getting started with SearXNG", url: "https://docs.searxng.org/", snippet: "Install guide." },
					];
					return { results: hits } as T;
				}
				case "engine_respond": {
					const response = args?.response as { id: string; data?: { decision?: string } } | undefined;
					if (response) pendingAsk?.(response.data?.decision ?? "deny");
					return undefined as T;
				}
				case "hotkeys_status": {
					const taken = params.get("taken");
					const binding = taken?.startsWith("action") ? settings.hotkeys.actions[Number(taken.slice(6)) - 1] : undefined;
					return { failed: taken ? [{ name: taken, binding: binding ?? "", error: "already registered" }] : [] } as T;
				}
				case "hotkeys_altgr": {
					const altGr = params.has("altgr");
					const conflicts = altGr
						? ["summon", "askSelection", "screenshot", "clear", "cycleThinking"].filter((k) =>
								/^ctrl\+alt\+/i.test(settings.hotkeys[k as "summon"]),
							)
						: [];
					return { altGr, keys: altGr ? ["Q", "E", "2", "3"] : [], conflicts, suggestion: "Ctrl+Shift" } as T;
				}
				case "update_status":
					return (params.has("update") ? { state: "ready", version: "0.2.0" } : { state: "idle" }) as T;
				case "update_check":
					await new Promise((r) => setTimeout(r, 600));
					return { state: "idle" } as T;
				case "update_restart":
					return undefined as T;
				case "voice_models":
					return models.map((m) => ({ ...m, downloading: downloading.has(m.id) })) as T;
				case "voice_os_voices":
					return [
						{ id: "MSTTS_V110_enUS_DavidM", name: "Microsoft David", language: "en-US" },
						{ id: "MSTTS_V110_enUS_ZiraM", name: "Microsoft Zira", language: "en-US" },
						{ id: "MSTTS_V110_enGB_HazelM", name: "Microsoft Hazel", language: "en-GB" },
					] as T;
				case "audio_devices":
					return {
						inputs: [
							{ name: "Microphone Array (Realtek Audio)", isDefault: true },
							{ name: "Headset Microphone (USB Audio)", isDefault: false },
						],
						outputs: [
							{ name: "Speakers (Realtek Audio)", isDefault: true },
							{ name: "Headphones (USB Audio)", isDefault: false },
						],
					} as T;
				case "mic_test_start": {
					if (micTest) clearInterval(micTest);
					let t = 0;
					const stop = setTimeout(() => commandsStopMicTest(), 30_000);
					micTest = setInterval(() => {
						t += 1;
						const level = Math.max(0, Math.min(1, 0.45 + 0.3 * Math.sin(t / 3) + 0.15 * Math.sin(t * 1.7)));
						emit("mic_test_level", level);
					}, 67);
					micTestStop = stop;
					return undefined as T;
				}
				case "mic_test_stop":
					commandsStopMicTest();
					return undefined as T;
				case "voice_model_download":
					download(String(args?.id));
					return undefined as T;
				case "memory_model_status":
					return { ...memoryModel, downloading: downloading.has(memoryModel.id) } as T;
				case "memory_model_download":
					download(memoryModel.id);
					return undefined as T;
				case "memory_model_remove":
					memoryModel.installed = false;
					return undefined as T;
				case "voice_model_remove": {
					const model = models.find((m) => m.id === args?.id);
					if (model) model.installed = false;
					return undefined as T;
				}
				case "speak": {
					const words = String(args?.text ?? "").split(/\s+/).length;
					const append = Boolean(args?.append) && speechTimer !== undefined;
					const extra = append ? speechLeft() : 0;
					stopSpeech(append);
					if (!append) emit("ui", { kind: "speech", playing: true });
					speechEnds = Date.now() + extra + Math.min(8000, 400 + words * 280);
					speechTimer = setTimeout(() => {
						speechTimer = undefined;
						emit("ui", { kind: "speech", playing: false });
					}, speechEnds - Date.now());
					return undefined as T;
				}
				case "stop_speaking":
					stopSpeech();
					return undefined as T;
				case "tasks_list":
					return structuredClone(tasks) as T;
				case "task_cancel":
					tasks = tasks.filter((t) => t.id !== args?.id);
					emit("tasks_changed", structuredClone(tasks));
					return undefined as T;
				case "draft_state":
					return undefined as T;
				case "gaze_follow":
					// The browser only sees the pointer over the page: follow that.
					window.onpointermove = args?.on ? (e: PointerEvent) => emit("ui", { kind: "gaze", x: e.clientX, y: e.clientY }) : null;
					return undefined as T;
				case "now_line":
					return { app: "Code.exe", windowTitle: "main.rs - winku" } as T;
				case "window_shape":
					// ?clip cuts the page to the shapes, as Windows' window region does (window.rs
					// `set_shape`), so anything the real window would cut off is cut off here too.
					if (params.has("clip")) clipToShapes(args as { side?: number; shapes: Shape[] }, layout.alignRight);
					return layout as T;
				case "window_layout":
					return layout as T;
				default:
					return undefined as T;
			}
		},
		async listen<T>(event: string, handler: (payload: T) => void) {
			const set = handlers.get(event) ?? new Set();
			set.add(handler as Handler);
			handlers.set(event, set);
			if (event === "engine") setTimeout(ready, 30);
			return () => set.delete(handler as Handler);
		},
	};
}

/** More notes for the memory map: a few topics with a handful each, and links across them. */
const MAP_NOTES: [topic: string, title: string, preview: string][] = [
	["work", "Winku 0.2 scope", "Memory first: profile, goals and recap in every prompt, notes recalled by meaning."],
	["work", "Code review on Thursdays", "Reviews the week's PRs on Thursday mornings, before standup."],
	["work", "Prefers small PRs", "One change per PR, with screenshots for anything visible."],
	["rust", "Tauri window flags", "Transparent windows on Windows need the shadow turned off or a border shows."],
	["rust", "ONNX Runtime linking", "Links ORT statically from the sherpa build so there is one copy of the library."],
	["rust", "Clippy before pushing", "Runs cargo clippy with warnings as errors before every push."],
	["running", "Half marathon in March", "Lisbon half on March 15. Long run on Sundays, up to 18 km by February."],
	["running", "Knee after long runs", "Left knee aches after anything over 15 km; ices it and skips hills the next day."],
	["running", "Morning runs before work", "Runs at 7, before the first call, along the river."],
	["food", "Pastel de nata", "Buys them from the bakery on the corner on Saturday mornings."],
	["food", "No coffee after four", "Caffeine late keeps them up; switches to decaf after 4pm."],
	["pets", "Biscuit's walk at six", "The dog needs a walk at 6pm; the river path is the usual route."],
	["pets", "Biscuit's vet in January", "Annual checkup and vaccines due in the second week of January."],
	["travel", "Window seat on trains", "Books a window seat facing forward on the Lisbon to Porto train."],
	["screenshots", "Before and after in PRs", "PRs that change UI get before and after screenshots at desktop and mobile sizes."],
];

function mapNotes(now: number, day: number): MemoryOverview["notes"] {
	return MAP_NOTES.map(([topic, title, preview], i) => ({ id: `m${i + 1}`, topic, title, date: now - (25 + i * 3) * day, preview, important: i === 6 }));
}

/** Links between notes in different topics, as memory_map returns them. */
const MAP_LINKS = [
	{ a: "m1", b: "m4", similarity: 0.34 },
	{ a: "m3", b: "m15", similarity: 0.54 },
	{ a: "m2", b: "m15", similarity: 0.36 },
	{ a: "n2", b: "m3", similarity: 0.39 },
	{ a: "m5", b: "m1", similarity: 0.35 },
	{ a: "m6", b: "m3", similarity: 0.37 },
	{ a: "m9", b: "m12", similarity: 0.42 },
	{ a: "m7", b: "n5", similarity: 0.34 },
	{ a: "m11", b: "n3", similarity: 0.56 },
	{ a: "m10", b: "n3", similarity: 0.36 },
	{ a: "m14", b: "n5", similarity: 0.47 },
	{ a: "m8", b: "m13", similarity: 0.35 },
	{ a: "m4", b: "n4", similarity: 0.33 },
];

/**
 * A stand-in for the engine's memory_preview: word overlap plays the part of similarity, with
 * the engine's gates and limits, so the tester shows notes sent and notes left out.
 */
function previewMemory(memory: MemoryOverview, text: string, byMeaning: boolean): MemoryPreview {
	const filler = new Set("the and for this that with what how should can you your are was were have has had from into about this week day today then than when where which who will would could just like".split(" "));
	const tokens = (t: string) => (t.toLowerCase().match(/[a-z0-9]{3,}/g) ?? []).filter((w) => !filler.has(w));
	const words = new Set(tokens(text));
	const scored = memory.notes
		.map((n) => {
			const hay = new Set(tokens(`${n.title} ${n.preview} ${n.topic}`));
			const hits = [...words].filter((w) => hay.has(w) || hay.has(`${w}s`) || (w.endsWith("s") && hay.has(w.slice(0, -1)))).length;
			return { n, hits, similarity: Math.round(Math.max(0, Math.min(0.6, hits * 0.16 - 0.08 + (n.title.length % 4) / 100)) * 1000) / 1000 };
		})
		.sort((a, b) => b.similarity - a.similarity);
	const best = scored[0]?.similarity ?? 0;
	const considered = (words.size ? scored : []).filter((x) => x.hits > 0 || x.similarity >= 0.1).slice(0, 10).map(({ n, hits, similarity }, i) => {
		const reason = !byMeaning
			? hits === 0
				? "no keyword match"
				: hits < 2
					? "only one word matched"
					: undefined
			: similarity < (hits ? 0.12 : 0.2)
				? `similarity under ${hits ? 0.12 : 0.2}`
				: similarity < best - 0.3
					? "much weaker than the best match"
					: i >= 4
						? "past the limit of 4 notes"
						: undefined;
		return { id: n.id, topic: n.topic, title: n.title, ...(byMeaning ? { similarity } : {}), keyword: hits > 0, ...(reason ? { reason } : {}) };
	});
	const sent = considered.filter((c) => !c.reason).map((c) => {
		const n = memory.notes.find((x) => x.id === c.id) as MemoryOverview["notes"][number];
		return { id: n.id, topic: n.topic, title: n.title, date: n.date, body: n.preview, ...(c.similarity !== undefined ? { similarity: c.similarity } : {}) };
	});
	const section = (name: string, body: string) => (body.trim() ? `<${name}>\n${body.trim()}\n</${name}>` : "");
	const topics = [...new Set(memory.notes.map((n) => n.topic))].sort();
	const parts = [section("profile", memory.profile), section("goals", memory.goals), section("recap", memory.recap), section("note_topics", topics.join(", "))].filter(Boolean);
	const recalled = sent.length
		? `\n\n<recalled_memories>\n${sent.map((n) => `<note id="${n.id}" topic="${n.topic}" date="${new Date(n.date).toISOString().slice(0, 10)}">\n${n.title}\n${n.body}\n</note>`).join("\n")}\n</recalled_memories>`
		: "";
	return {
		block: parts.length ? `<winku_memory>\n${parts.join("\n")}\n</winku_memory>` : "<winku_memory>\n(nothing yet)\n</winku_memory>",
		stale: false,
		recallOn: true,
		recalled,
		trace: { byMeaning: byMeaning && words.size > 0, ...(!words.size ? { why: "the message has no words worth searching for" } : byMeaning ? {} : { why: "no search model" }), ms: byMeaning ? 6 : 1, sent, considered: [...considered.filter((c) => !c.reason), ...considered.filter((c) => c.reason)] },
	};
}
