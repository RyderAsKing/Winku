// JSON-lines protocol between the Tauri shell and winku-engine.
//
// One JSON object per line. The shell writes Commands and Responses to the engine's stdin.
// The engine writes Events, Results and Requests to stdout. Nothing else may go to stdout.
//
//   shell → engine   Command   { type, id?, ... }      id present = shell wants a Result
//   engine → shell   Result    { type: "result", id, ok, data | error }
//   engine → shell   Event     { type, ... }           fire-and-forget
//   engine → shell   Request   { type: "request", id, method, params }
//   shell → engine   Response  { type: "response", id, ok, data | error }
//
// This file is the source of truth and holds types only (the UI type-checks against it).
// docs/ARCHITECTURE.md describes the flows; io.ts has the stdout/stdin helpers.

// ───────────────────────────── shared shapes ─────────────────────────────

export type ThinkingLevel = "off" | "minimal" | "low" | "medium" | "high" | "xhigh" | "max";

/** Which model a call uses. "quick" is the Quick actions model, which follows "main" until changed. */
export type ModelRole = "main" | "quick";

export type ProviderConfig =
	/** A provider from pi's bundled catalog, e.g. "anthropic", "openai", "openrouter". */
	| { kind: "catalog"; id: string }
	/** Any OpenAI-compatible endpoint (Ollama, LM Studio, vLLM, …). */
	| {
			kind: "custom";
			/** e.g. "http://localhost:11434/v1" */
			baseUrl: string;
			/** Models the user picked or typed. Capabilities come from Test connection or user edits. */
			models: CustomModel[];
	  };

export interface CustomModel {
	id: string;
	supportsImages: boolean;
	contextWindow: number;
}

export interface ModelChoice {
	id: string;
	thinking: ThinkingLevel;
}

export interface ModelInfo {
	id: string;
	name: string;
	supportsImages: boolean;
	contextWindow: number;
	/** Thinking levels this model accepts, ["off"] when it has no reasoning. */
	thinkingLevels: ThinkingLevel[];
}

/** Local model servers Winku knows. Shared by the engine (probing) and the Settings UI. */
export const LOCAL_SERVERS = [
	{ name: "Ollama", baseUrl: "http://localhost:11434/v1", downloadUrl: "https://ollama.com/download" },
	{ name: "LM Studio", baseUrl: "http://localhost:1234/v1", downloadUrl: "https://lmstudio.ai" },
] as const;

export interface LocalServer {
	name: string;
	baseUrl: string;
	running: boolean;
	/** Installed models; empty when not running. */
	models: ModelInfo[];
	downloadUrl: string;
}

export interface ProviderInfo {
	id: string;
	name: string;
	/** Where the user gets a key, when known. */
	keyUrl?: string;
	/** The package name of the provider extension that adds this provider; absent for pi's built-in list. */
	extension?: string;
	/** Set when the provider has credentials of its own (an extension provider signed in through its own
	 *  tool, such as Claude Code): what it is signed in as. No key is needed then. */
	signedIn?: string;
}

/** A provider extension: a pi package installed into <dataDir>\extensions\ whose providers Winku offers. */
export interface ExtensionInfo {
	/** The package name, e.g. "@earendil-works/pi-claude-code". */
	name: string;
	version?: string;
	description?: string;
	/** What it was installed from, as recorded in extensions\package.json. */
	source: string;
	/** The providers it adds. */
	providers: { id: string; name: string }[];
	/** Why it didn't load, when it didn't. */
	error?: string;
}

/** What the user was looking at when they sent the message. Appended to the end of the user message. */
export interface NowLine {
	app?: string;
	windowTitle?: string;
	selection?: string;
	/** What kind of thing is on the clipboard and how big, never its contents: "text, 120 words". */
	clipboard?: string;
}

export interface ImageAttachment {
	/** base64, no data: prefix */
	data: string;
	mimeType: "image/png" | "image/jpeg" | "image/webp";
}

export type Mood = "happy" | "hearts" | "neutral" | "sad" | "surprised" | "thinking";

export type ErrorKind = "auth" | "network" | "model" | "config" | "engine";

/** One row in the transcript. The UI renders these; the engine builds them from the session. */
export type TranscriptItem =
	| {
			kind: "user";
			id: string;
			text: string;
			images: number;
			now?: NowLine;
			spoken?: boolean;
			/** A scheduled run (#43): text is the job's prompt, without the [scheduled: …] marker. */
			scheduled?: { name: string; kind: TaskKind };
			at: number;
	  }
	| { kind: "assistant"; id: string; text: string; mood?: Mood; aborted?: boolean; at: number }
	| { kind: "tool"; id: string; name: string; summary: string; ok: boolean | null; detail?: string; at: number }
	/** A visual the model drew with show (SPEC §3): its page is visuals\<visualId>.html in the data folder. */
	| { kind: "visual"; id: string; visualId: string; title: string; at: number }
	| { kind: "compaction"; id: string; summary: string; at: number }
	| { kind: "memory_saved"; id: string; saveId: string; title: string; undone: boolean; at: number }
	| { kind: "error"; id: string; errorKind: ErrorKind; message: string; at: number }
	/** A scheduled-task notice (missed wakeup, watch ended, job stopped): one line, also seen by the model. */
	| { kind: "notice"; id: string; text: string; at: number };

// ───────────────────────────── scheduled tasks (#43) ─────────────────────────────
//
// The shell owns the jobs, their rules and tasks.json; the engine's tools (schedule_task,
// next_wakeup, watch, list_tasks, cancel_task) are thin wrappers over the task_* Requests.
// The engine turns durations and times into milliseconds; the shell validates everything else.

/** timer: one run at a time. loop: every interval, or self-paced. watch: a background command's lines. */
export type TaskKind = "timer" | "loop" | "watch";

/**
 * scheduled: waiting for its time. due: its time came, waiting for Winku to be idle.
 * running: its run is the current reply. waiting: its run waits for the user's approval.
 * watching: a watch whose command is running.
 */
export type TaskStatus = "scheduled" | "due" | "running" | "waiting" | "watching";

export interface TaskInfo {
	/** 8 lower-case hex characters. */
	id: string;
	name: string;
	kind: TaskKind;
	/** A loop whose runs pick the next delay (next_wakeup). */
	selfPaced: boolean;
	/** A loop's interval. */
	everyMs?: number;
	/** A watch's description. */
	description?: string;
	/** Epoch ms of the next run, jitter included. Absent for watches. */
	nextRunAt?: number;
	/** Epoch ms. Loops and watches expire 7 days after creation; timers have none. */
	expiresAt?: number;
	runs: number;
	status: TaskStatus;
}

/** The shell a watch command runs in: the one the powershell/bash tools use. */
export interface WatchShell {
	kind: "powershell" | "bash";
	/** bash: its path. powershell: absent (powershell.exe). */
	path?: string;
}

export interface TaskScheduleParams {
	name: string;
	/** What the run does, as a message that stands on its own. */
	prompt: string;
	kind: TaskKind;
	/** timer: epoch ms of the run. */
	at?: number;
	/** loop with an interval. */
	everyMs?: number;
	/** loop: self-paced; inMs is the first delay. */
	selfPaced?: boolean;
	inMs?: number;
	/** watch */
	command?: string;
	description?: string;
	shell?: WatchShell;
	/** The request that set it up was spoken: runs are spoken too (settings.voice.reply "mirror"). */
	spoken: boolean;
	/** Set when the call comes from a scheduled run: that run's job id. */
	from?: string;
}

/** Sent with a prompt the shell starts for a job. */
export interface ScheduledRun {
	jobId: string;
	name: string;
	kind: TaskKind;
	selfPaced?: boolean;
	/** The run after the 7-day expiry: the job ends after it and can't reschedule. */
	final?: boolean;
	/** Fires that were missed (asleep, busy, closed) and collapsed into this run. */
	missed?: number;
	/** watch: its description, and the lines printed since the last run, oldest first (at most 50). */
	description?: string;
	lines?: string[];
	/** watch: older lines dropped beyond the 50. */
	dropped?: number;
}

export interface HistoryEntry {
	/** Session id, or action-log id for one-off actions. */
	id: string;
	kind: "thread" | "action";
	/** First user message, or the action name and the start of the selection. */
	title: string;
	startedAt: number;
	updatedAt: number;
	messageCount: number;
	current: boolean;
}

export interface ActionSpec {
	name: string;
	prompt: string;
	output: "replace" | "show" | "agent";
	/** Include the current thread as context for replace/show actions. */
	useThreadContext: boolean;
	/** Apply the active voice profile (rewriting actions). */
	useVoice: boolean;
}

export interface VoiceProfileInfo {
	/** File stem: voice\<name>.md. */
	name: string;
	/** First non-empty line, without a leading "#", for a short label. */
	summary: string;
}

export interface ToolPermissionRequest {
	/** The reply or agent action this tool call belongs to. */
	replyId?: string;
	tool: string;
	/** One-line, human-readable: "Run: Remove-Item C:\\tmp\\x -Recurse" */
	summary: string;
	/** Stable key for "Always allow this command", e.g. "powershell:Remove-Item". */
	allowKey: string;
}

// ───────────────────────────── shell → engine ─────────────────────────────

export interface ConfigureCommand {
	type: "configure";
	id?: string;
	/** Root of Winku's data folder: %APPDATA%\winku on Windows. */
	dataDir: string;
	provider: ProviderConfig;
	/** Held in memory only. Never written to disk by the engine. */
	apiKey?: string;
	main: ModelChoice;
	/** Absent = follow main, with thinking "off". */
	quick?: ModelChoice;
	/** Cap on the Main model's context window, in tokens. A smaller window is used as is; absent = no cap. */
	contextLimit?: number;
	/** Compaction starts when context exceeds window - reserveTokens. */
	compactionReserveTokens?: number;
	askBeforeRunning: boolean;
	/** allowKey values the user chose "Always allow" for. */
	alwaysAllow: string[];
	/** Brave Search API key (Credential Manager, account "search-api-key"). Without it there is no web_search tool, only web_fetch. Held in memory only. */
	searchApiKey?: string;
	/** How the assistant talks to the user (settings: "Its voice"). Free text, may be empty. */
	assistantStyle: string;
	/** settings.voiceProfiles.default: the profile (file stem in voice\) used when no app rule matches. */
	defaultVoiceProfile?: string;
	/** settings.memory.recall: add related notes to each message (SPEC §9). Absent = on. */
	memoryRecall?: boolean;
	/** settings.memory.tidy: update the profile, goals and recap in the background with the Quick model. Absent = on. */
	memoryTidy?: boolean;
}

/** Which core memory file (SPEC §9). */
export type MemoryCore = "profile" | "goals" | "recap";

/** Settings > Memory and voice: what memory holds. Profile, goals and recap are without their heading. */
export interface MemoryOverview {
	profile: string;
	goals: string;
	recap: string;
	notes: { id: string; topic: string; title: string; date: number; preview: string; important: boolean }[];
	/** Notes in the search index, and how many have a vector (the rest are found by keyword only). */
	indexed: { notes: number; embedded: number };
	/** When tidy last finished, ms since the epoch. */
	lastTidy: number | null;
	tidying: boolean;
}

/** Two notes in different topics that mean similar things (centred cosine of their vectors, see recall-centre.ts). */
export interface MemoryLink {
	a: string;
	b: string;
	similarity: number;
}

/** How a message's recall search went (RecallIndex.explain). */
export interface RecallTrace {
	/** Whether notes were compared by meaning; without it only keywords count, and `why` says why. */
	byMeaning: boolean;
	why?: string;
	/** How long the search took, in ms. */
	ms: number;
	/** The notes that would be sent, in order. */
	sent: { id: string; topic: string; title: string; date: number; body: string; similarity?: number }[];
	/** The sent notes, then up to 6 near misses (a keyword match, a topic the message names, or similarity of 0.1 or more), each with why it was left out. */
	considered: { id: string; topic: string; title: string; similarity?: number; keyword: boolean; namedTopic?: boolean; reason?: string }[];
}

/** What Winku would add for a message (Settings > Try a message). Nothing goes to the model. */
export interface MemoryPreview {
	/** <winku_memory> as a new conversation gets it, in the system prompt. */
	block: string;
	/** True when the current conversation still has an older copy of the block (it's fixed per thread). */
	stale: boolean;
	/** False when "Bring up related notes" is off: nothing rides on the message. */
	recallOn: boolean;
	/** <recalled_memories> exactly as it would be appended to the message, or "". */
	recalled: string;
	trace: RecallTrace;
}

/** How much of a spoken reply is said (settings.voice.say, SPEC §11). */
export type SpeechLength = "brief" | "enough" | "full";

export type Command =
	| ConfigureCommand
	| {
			type: "prompt";
			/** Prompt id; echoed on every event of this reply. */
			id: string;
			text: string;
			now?: NowLine;
			images?: ImageAttachment[];
			/** The user spoke this (hold-to-talk). Recorded in the thread; says nothing about TTS. */
			spoken?: boolean;
			/**
			 * The reply will be read aloud (the UI decides, from settings.voice.reply). The model
			 * then starts it with a <say> block, written for listening, of about this length; the
			 * engine sends each block as `say` and keeps it out of text_delta.
			 */
			speak?: SpeechLength;
			/** Voice profile name (file stem in voice\) for the active app, picked by the shell. */
			voiceProfile?: string;
			/**
			 * A scheduled run (#43), started by the shell with an id "task-<n>". `text` is the job's
			 * prompt; the engine sends "[scheduled: <name>] <text>" (watches: "[watch: <description>]",
			 * the lines, then the text) to the model, and limits the run's task tools to its own job.
			 */
			scheduled?: ScheduledRun;
	  }
	/**
	 * A one-line notice from the scheduler ("Missed while Winku was closed: …"). Recorded in the
	 * thread as a notice row the model sees with the next message; the engine emits `notice`.
	 */
	| { type: "notice"; id?: string; text: string }
	| { type: "abort"; id?: string }
	| { type: "set_thinking"; id?: string; role: ModelRole; level: ThinkingLevel }
	/** Archive the current thread and start a new one. Result data: { undoToken: string }. */
	| { type: "clear"; id?: string }
	/** Within the Undo window: drop the new empty thread and switch back. */
	| { type: "undo_clear"; id?: string; undoToken: string }
	/** Result data: TranscriptItem[] for the current thread. */
	| { type: "transcript"; id: string }
	/** Result data: HistoryEntry[], newest first. query searches message text. */
	| { type: "history_list"; id: string; query?: string }
	/** Result data: TranscriptItem[]. */
	| { type: "history_read"; id: string; entryId: string }
	/** Archive the current thread, make entryId current. Emits thread_changed. */
	| { type: "history_restore"; id?: string; entryId: string }
	/** Delete a History entry: a thread's session file and its visuals' files, or an action. Not the current thread. */
	| { type: "history_delete"; id: string; entryId: string }
	/**
	 * Run an action on a selection (SPEC §6). The shell sends this from an action hotkey, with
	 * an id of its own ("action-…"). Result data: { steered: boolean }, as soon as it starts.
	 *  - replace/show: a one-off call on the Quick model (Main if no Quick). Not added to the
	 *    thread. Streams action_delta, then action_end; a failure sends error (with this id)
	 *    then action_end with aborted: true. Recorded in engine\actions.jsonl for History.
	 *    useThreadContext adds the current thread's messages as context; useVoice adds the
	 *    contents of voice\<voiceProfile>.md (else the configured default profile) to the
	 *    instructions. The mood tag is stripped and ignored.
	 *  - agent: a normal prompt in the current thread with tools ("<prompt>\n\nSelected text: …"),
	 *    with this id: thinking, text_delta, tool_*, reply_end. Queued like prompt if busy.
	 * `abort` stops a running action too.
	 */
	| {
			type: "run_action";
			id: string;
			action: ActionSpec;
			selection: string;
			now?: NowLine;
			voiceProfile?: string;
	  }
	/** Result data: ProviderInfo[]: pi's bundled catalog, then the providers from provider extensions. */
	| { type: "list_providers"; id: string }
	/** Result data: ExtensionInfo[] for the installed provider extensions. */
	| { type: "extensions_list"; id: string }
	/** Install a provider extension: an npm package name ("npm:" optional), a GitHub URL or "github:owner/repo",
	 *  a git URL or a local folder. Its install scripts don't run. Fails, leaving nothing installed, when the
	 *  package doesn't load or adds no model provider. Result data: ExtensionInfo. */
	| { type: "extension_install"; id: string; source: string }
	/** Remove a provider extension by package name. Fails while the configured provider comes from it. */
	| { type: "extension_remove"; id: string; name: string }
	/** Result data: ModelInfo[]. For custom providers the engine calls GET {baseUrl}/models. */
	| { type: "list_models"; id: string; provider: ProviderConfig; apiKey?: string }
	/** Probes each local model server (Ollama, LM Studio) with a short timeout, all at once.
	 *  Result data: LocalServer[]. A server that doesn't answer is running: false, never an error. */
	| { type: "local_servers"; id: string }
	/** Sends a tiny request (and a tiny image, to detect image support).
	 *  Result data: { ok: boolean; supportsImages: boolean; error?: string; errorKind?: ErrorKind }. */
	| { type: "test_connection"; id: string; provider: ProviderConfig; apiKey?: string; model: string }
	/** Undo one memory save: restores the index and topic file as they were before it. Emits memory_undone. */
	| { type: "memory_undo"; id?: string; saveId: string }
	/** Wipe memory\ entirely (Settings > Forget everything, after the UI's confirmation). Result data: { removed: number } (files). */
	| { type: "memory_forget_all"; id?: string }
	/** Result data: MemoryOverview. */
	| { type: "memory_overview"; id: string }
	/** Result data: MemoryPreview for a message that isn't sent: the memory block and what recall would add. */
	| { type: "memory_preview"; id: string; text: string }
	/** Result data: { links: MemoryLink[] } for the memory map. Notes come from memory_overview. */
	| { type: "memory_map"; id: string }
	/** Replace a core file (Settings), its text without the heading. Empty text clears it. Emits memory_changed. */
	| { type: "memory_core_set"; id?: string; which: MemoryCore; text: string }
	/** Delete one note from its topic file (Settings). Emits memory_changed. */
	| { type: "memory_note_delete"; id?: string; topic: string; noteId: string }
	/** Tidy now (Settings): the current thread since its last tidy. Result data: { changed: boolean }. */
	| { type: "memory_tidy"; id?: string }
	/** Accept writes voice\<profile>.md with the proposed content; Dismiss drops it. Result data: { written: boolean }. */
	| { type: "voice_proposal_decision"; id?: string; proposalId: string; accept: boolean }
	/** Result data: VoiceProfileInfo[] for the files in voice\, sorted by name. */
	| { type: "voice_list"; id: string }
	/** Result data: { rssBytes, heapUsedBytes, uptimeMs }. */
	| { type: "stats"; id: string }
	| { type: "shutdown" };

export interface Response {
	type: "response";
	id: string;
	ok: boolean;
	data?: unknown;
	error?: string;
}

export type InboundMessage = Command | Response;

// ───────────────────────────── engine → shell ─────────────────────────────

export interface Result {
	type: "result";
	id: string;
	ok: boolean;
	data?: unknown;
	error?: string;
	errorKind?: ErrorKind;
}

export type Event =
	| { type: "hello"; engine: string; pi: string }
	| {
			type: "ready";
			provider: string;
			model: string;
			contextWindow: number;
			supportsImages: boolean;
			thinking: ThinkingLevel;
			thinkingLevels: ThinkingLevel[];
	  }
	/** Waiting on the model (eyes: thinking). Also sent between tool calls. */
	| { type: "thinking"; id: string }
	| { type: "text_delta"; id: string; delta: string }
	/**
	 * A <say> block of a reply to a prompt with `speak`, complete, to read aloud. Sent as soon
	 * as the block closes, usually before the written part; a reply can have several (a short
	 * one before tools, the answer after). Never part of text_delta or reply_end.text, except
	 * that a reply with nothing written ends with its last block as the text.
	 */
	| { type: "say"; id: string; text: string }
	/** A `show` call is being written (SPEC §3 Visuals): its title so far, sent each time it grows,
	 * before the tool runs. The UI shows "Drawing <title>" and the Drawing eyes until the visual lands. */
	| { type: "drawing"; id: string; toolCallId: string; title: string }
	| { type: "tool_start"; id: string; toolCallId: string; name: string; summary: string }
	| { type: "tool_end"; id: string; toolCallId: string; ok: boolean; summary: string }
	/** Final text has the mood tag stripped. Sent when the engine is idle again (agent_settled). */
	| { type: "reply_end"; id: string; text: string; aborted: boolean; mood?: Mood }
	| { type: "context"; tokens: number | null; contextWindow: number; percent: number | null }
	| { type: "compaction_start"; reason: "manual" | "threshold" | "overflow" }
	| { type: "compaction_end"; ok: boolean; summary?: string }
	/** Current thread was replaced (clear, undo_clear, restore). The UI reloads the transcript. */
	| { type: "thread_changed"; reason: "clear" | "undo_clear" | "restore"; sessionId: string }
	| { type: "thinking_changed"; role: ModelRole; level: ThinkingLevel }
	| { type: "action_delta"; id: string; delta: string }
	| { type: "action_end"; id: string; text: string; output: "replace" | "show"; aborted: boolean }
	/** The model saved a memory (memory_save tool) during reply `id`. */
	| { type: "memory_saved"; id?: string; saveId: string; title: string }
	| { type: "memory_undone"; saveId: string }
	/** Memory files changed outside a reply (tidy, Settings, undo, forget): Settings refreshes. */
	| { type: "memory_changed"; reason: "tidy" | "edit" | "undo" | "forget" }
	/** Tidy started or finished (Settings shows it). */
	| { type: "memory_tidy"; state: "running" | "done" | "failed"; changed?: boolean; message?: string }
	/** The model proposed a change to a voice profile (voice_propose tool). `current` is the file as it is now ("" if new). */
	| { type: "voice_proposal"; id?: string; proposalId: string; profile: string; content: string; current: string; reason: string }
	| { type: "error"; id?: string; errorKind: ErrorKind; message: string }
	/** A notice row was added to the thread (the `notice` command). */
	| { type: "notice"; text: string; at: number };

export type Request =
	/** look_at_screen: the window that was active before the bar (or the foreground window if the
	 *  bar is hidden). Screenshot downscaled to at most 1568 px on the long edge (only when
	 *  includeImage), and up to ~8000 characters of its UI Automation text. Response data: ScreenCapture. */
	| { type: "request"; id: string; method: "screen_capture"; params: { includeImage: boolean } }
	/** Computer use (desktop_* tools): the same window look_at_screen uses, never one of Winku's own.
	 *  Response data: ScreenTarget; an error Response when there is no such window. */
	| { type: "request"; id: string; method: "screen_target"; params: Record<string, never> }
	/** clipboard_read and clipboard_edit: the current clipboard. Images downscaled like screenshots
	 *  (only when includeImage). Content carrying the formats password managers use to exclude it
	 *  from history comes back as { kind: "private" }. Response data: ClipboardContent; an error
	 *  Response outside Windows.
	 *  With index: that entry of the clipboard history (0 is the newest text copy), as
	 *  { kind: "text" }; an error Response when there is no such entry.
	 *  With list: the clipboard history, Response data: ClipboardHistory. */
	| { type: "request"; id: string; method: "clipboard_read"; params: { includeImage: boolean; index?: number; list?: boolean } }
	/** clipboard_write and clipboard_edit: replace the clipboard with text. Response data: none. */
	| { type: "request"; id: string; method: "clipboard_write"; params: { text: string } }
	/** schedule_task and watch. Response data: TaskInfo; an error Response with a one-line reason
	 *  ("Too many watches: 5 are running."). */
	| { type: "request"; id: string; method: "task_schedule"; params: TaskScheduleParams }
	/** next_wakeup, from a self-paced run: the next delay, or stop. Response data: { task?: TaskInfo }
	 *  (absent after stop). */
	| { type: "request"; id: string; method: "task_wakeup"; params: { from: string; delayMs?: number; stop?: boolean; reason?: string } }
	/** list_tasks. Response data: { tasks: TaskInfo[] }, soonest first. */
	| { type: "request"; id: string; method: "task_list"; params: Record<string, never> }
	/** cancel_task. Response data: TaskInfo of the cancelled job. */
	| { type: "request"; id: string; method: "task_cancel"; params: { id: string; from?: string } }
	/** show: put a visual in the reply. The engine has saved the page as visuals\<visualId>.html in
	 *  the data folder; the shell forwards this to the main window, which places the frame in reply
	 *  `replyId` at the end of its text so far, loads it from the visual's own URL scheme and answers
	 *  once the page has loaded and reported its height. Response data: VisualShown. */
	| { type: "request"; id: string; method: "visual_show"; params: VisualShowParams }
	/** Ask before running. Response data: { decision: "allow_once" | "always" | "deny" }.
	 *  On "always" the UI also adds allowKey to settings.alwaysAllow. */
	| { type: "request"; id: string; method: "permission"; params: ToolPermissionRequest }
	/**
	 * Sentence vectors from the shell's embedder (bge-small-en-v1.5), for recall. `query` adds
	 * bge's search instruction. Response data: { model, dims: 384, vectors: string[] }, each the
	 * base64 of 384 little-endian f32, L2-normalised. Error "embedder_not_ready" while the model
	 * downloads, "recall_off" when recall is switched off.
	 */
	| { type: "request"; id: string; method: "embed"; params: { texts: string[]; query: boolean } };

export interface VisualShowParams {
	/** The reply the visual belongs to. */
	replyId?: string;
	/** 16 lower-case hex characters; the file is visuals\<visualId>.html. */
	visualId: string;
	title: string;
	/** The broken visual this one replaces in place (SPEC §7 Showing); its file is already gone. */
	replaces?: string;
}

/** What the real frame measured once the page loaded. */
export interface VisualShown {
	/** The page's height in CSS px, as the page reported it. */
	height: number;
	/** Uncaught script errors and failed loads, one line each, in order. */
	errors: string[];
}

export interface ScreenCapture {
	app?: string;
	windowTitle?: string;
	/** agent-desktop's id for the window (`w-<HWND>`), for desktop_* tools. Linux and macOS: the shell's own (`w-<X11 or Quartz window>`), see `pid`. */
	windowId?: string;
	/** See ScreenTarget.pid. */
	pid?: number;
	/** A Chromium window: no UI Automation text when there is a screenshot (it slows the app). */
	chromium?: boolean;
	text?: string;
	image?: ImageAttachment;
}

export type ClipboardContent =
	| { kind: "empty" }
	| { kind: "private" }
	| { kind: "text"; text: string }
	/** image is absent when includeImage was false. */
	| { kind: "image"; image?: ImageAttachment; width?: number; height?: number }
	| { kind: "files"; paths: string[] };

/** The shell's clipboard history: the last 20 text copies of this run, newest first. */
export interface ClipboardHistory {
	entries: ClipboardHistoryEntry[];
}

export interface ClipboardHistoryEntry {
	index: number;
	ageSeconds: number;
	/** Characters in the whole entry. */
	chars: number;
	/** The text on one line, cut at 60 characters. */
	preview: string;
}

export interface ScreenTarget {
	/** `w-<HWND>`, the id agent-desktop uses for the window. */
	windowId: string;
	app?: string;
	windowTitle?: string;
	/** Chrome, Edge, Electron or WebView2: reading it through UI Automation switches on its accessibility tree. */
	chromium: boolean;
	/**
	 * Linux and macOS: the window's process. agent-desktop's window ids there aren't the windows the
	 * shell sees (AT-SPI addresses, accessibility elements), so the engine looks the window up by
	 * process and title (`list-windows`).
	 */
	pid?: number;
}

export type OutboundMessage = Event | Result | Request;
