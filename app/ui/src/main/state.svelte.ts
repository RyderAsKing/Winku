// The main window's interaction state: pill ↔ bar ↔ transcript, the current reply and its
// bubble, chips, toasts and the eyes. Engine events and shell `ui` events come in here; components render it.
import type {
	ErrorKind,
	ImageAttachment,
	TaskInfo,
	ThinkingLevel,
	TranscriptItem,
} from "../../../../engine/src/protocol.ts";
import { pathsText, toAttachment } from "../lib/dropimage.ts";
import { EyeController } from "../lib/eyes/controller.svelte.ts";
import { defaultMotion } from "../lib/eyes/motion.ts";
import { applyAppearance } from "../lib/appearance.svelte.ts";
import { restingTint } from "../lib/appearance.ts";
import { fallbackLook, lidFor, saysThanks } from "../lib/eyes/look.ts";
import type { Settings } from "../lib/settings.ts";
import {
	type DownloadProgress,
	type DroppedImage,
	type EngineMessage,
	newId,
	onDownloadProgress,
	onEngine,
	onCaret,
	onPointerNear,
	onSettingsChanged,
	onTasksChanged,
	onUi,
	shell,
	type UiEvent,
	type WindowMode,
} from "../lib/shell.ts";
import { shouldSpeak, speakable } from "../lib/speech.ts";
import type { Layout } from "../lib/shell.ts";
import { isWebLink, type KeyPress, placeVisual, replaceInTranscript, type ReplyVisual, type VisualHandlers, winkuKey } from "./visuals.ts";
import { AUTO_FOLD_MS, bubbleLinger, collapseAfter, DEFAULT_LAYOUT, mayCollapse, type Dims, type Drawn, dimsFor, STRIP, shapesFor, sideFor, stageSize, stripFor } from "./stage.ts";

export interface LiveTool {
	toolCallId: string;
	name: string;
	summary: string;
	ok: boolean | null;
}

export interface Reply {
	id: string;
	kind: "prompt" | "action";
	/** The action's name, for action replies; the task's name, for scheduled runs. */
	title?: string;
	/** A scheduled task's run (#43), started by the shell. */
	scheduled?: boolean;
	text: string;
	done: boolean;
	aborted: boolean;
	tools: LiveTool[];
	/** When it was asked. Thread rows older than this are the conversation before it. */
	startedAt?: number;
	/** What the user asked, shown above the reply when scrolling back. */
	ask?: { text: string; images: number; spoken: boolean };
	error?: { kind: ErrorKind | "action" | "voice"; message: string };
	saved?: { saveId: string; title: string; undone: boolean }[];
	proposals?: VoiceProposal[];
	permissions?: PermissionAsk[];
	/** Visuals the model drew into the reply with `show`, in the order it drew them. */
	visuals?: ReplyVisual[];
	/** A visual being written right now (SPEC §3): its title so far. Gone once it lands. */
	drawing?: { toolCallId: string; title: string };
}

/** A prompt reply with no text or tools yet. */
function emptyReply(id: string, extra: Partial<Reply>): Reply {
	return { id, kind: "prompt", text: "", done: false, aborted: false, tools: [], ...extra };
}

/** "Ask before running": a tool call waiting for the user (SPEC §7). */
export interface PermissionAsk {
	requestId: string;
	tool: string;
	summary: string;
	allowKey: string;
	decided?: Decision;
}

export type Decision = "allow_once" | "always" | "deny";

export interface VoiceProposal {
	proposalId: string;
	profile: string;
	content: string;
	current: string;
	reason: string;
	decided?: "accepted" | "dismissed";
}

export interface Toast {
	text: string;
	action?: { label: string; run: () => void };
	until: number;
}

interface ReadyInfo {
	provider: string;
	model: string;
	contextWindow: number;
	supportsImages: boolean;
	thinking: ThinkingLevel;
	thinkingLevels: ThinkingLevel[];
}

const UNDO_MS = 5000;
/** How long the words stay in the message box after a spoken message is sent. */
const DICTATION_LINGER_MS = 700;

/** The eyes' motion tuning: fixed, not a setting. */
const MOTION = defaultMotion();

export class MainState {
	readonly eyes = new EyeController();

	settings: Settings | null = $state(null);
	hasKey = $state(false);
	mode: WindowMode = $state("pill");
	/** An auto-collapse fold is playing: slower close, and the eyes settle. */
	folding = $state(false);
	ready: ReadyInfo | null = $state(null);
	contextPercent: number | null = $state(null);
	reply: Reply | null = $state(null);
	/** A visual opened larger: alone in the transcript-height bubble, Wide (SPEC §3). */
	largeVisual: ReplyVisual | null = $state(null);
	/** Fixes shown in place of a visual from an earlier reply, by visual id, until their frame answers. */
	pendingVisuals: Record<string, ReplyVisual> = $state({});
	busy = $state(false);
	transcript: TranscriptItem[] = $state([]);
	transcriptLoading = $state(false);
	selectionChip: string | null = $state(null);
	imageChip: ImageAttachment | null = $state(null);
	/** Text for the message box to take in (paths of dropped files); Head.svelte adds it and clears this. */
	insert: string | null = $state(null);
	/** Where the pointer is, logical px from the window's top-left, while the eyes follow it. */
	pointer: { x: number; y: number } | null = $state(null);
	toast: Toast | null = $state(null);
	/** The hotkey prefix is held alone: show what each key does. */
	hotkeyHints = $state(false);
	/** Bumped to ask the input to take focus. */
	focusTick = $state(0);
	/** The talk key is held and the microphone is open. */
	listening = $state(false);
	/** Microphone level while listening, 0…1. */
	talkLevel = $state(0);
	/** What has been heard so far while talking, shown in the message box. null = not talking. */
	dictation: string | null = $state(null);
	/** The bar is drawn open over the resting pill, to show the words being spoken. The window
	 * stays in pill mode, so it takes no focus from the app being talked over. */
	peek = $state(false);
	/** Height of the message box's content (attachments and text), which the bar grows to fit. */
	inputH = $state(0);
	/** The message, typed or being heard, has reached the meter and thinking level: they float off
	 * the bar to give it the room. */
	crowded = $state(false);
	/** Winku is gliding to the pointer ("Bring Winku here"), and which way it is going. */
	travelling: { dx: number; dy: number } | null = $state(null);
	/** It has just arrived: the eyes settle with a wobble. */
	arrived = $state(false);
	/** Text-to-speech is playing. */
	speaking = $state(false);
	/** A voice model downloading (SPEC §3: progress shows on the eyes). */
	download: DownloadProgress | null = $state(null);
	/** Version of an update that is downloaded or available; the eyes show a dot. */
	updateReady: string | null = $state(null);
	/** Which way the bar and bubble grow from the pill. */
	layout: Layout = $state(DEFAULT_LAYOUT);
	/** The reply bubble under the resting pill (spoken prompts, actions, errors). The open bar
	 * always shows its reply. */
	bubbleOpen = $state(false);
	/** Scheduled tasks (#43): the pill shows a dot and the bar a count while there are any. */
	tasks: TaskInfo[] = $state([]);

	readonly needsConnect: boolean = $derived(
		this.settings !== null &&
			(!this.settings.provider ||
				!this.settings.main ||
				(this.settings.provider.kind === "catalog" && !this.hasKey)),
	);
	/** The current reply holds a visual: its bubble is Wide and stays until dismissed (SPEC §3). */
	readonly holdsVisual: boolean = $derived((this.reply?.visuals?.length ?? 0) > 0);
	readonly thinking: ThinkingLevel = $derived(this.ready?.thinking ?? this.settings?.main?.thinking ?? "medium");
	readonly tint: string = $derived(restingTint(this.thinking, this.settings?.eyes.eyeColour, this.settings?.eyes.customColour));
	readonly lid: number = $derived(lidFor(this.contextPercent));
	readonly dims: Dims = $derived(dimsFor(this.settings?.eyes.size, typeof screen === "undefined" ? Infinity : screen.availWidth));
	/** The conversation before the current reply: what scrolling back in the bubble shows. */
	readonly older: TranscriptItem[] = $derived.by(() => {
		const reply = this.reply;
		if (!reply) return [];
		const cut = reply.startedAt;
		const rows = this.transcript.filter((item) => !item.id.startsWith("local-") && (cut === undefined || item.at < cut));
		if (!reply.ask) return rows;
		return [...rows, { kind: "user", id: `ask-${reply.id}`, ...reply.ask, at: cut ?? Date.now() }];
	});

	#lastUserText = "";
	/** Replace actions in flight: their text is pasted by the shell, not shown. */
	readonly #replaceActions = new Set<string>();
	readonly #replaceResults = new Map<string, string>();
	#toastTimer: ReturnType<typeof setTimeout> | undefined;
	/** Prompts whose reply is read aloud, and whether a <say> block of it has played yet. */
	readonly #spokenReplies = new Map<string, { said: boolean }>();
	#bubbleTimer: ReturnType<typeof setTimeout> | undefined;
	#bubbleHeld = false;
	#idleTimer: ReturnType<typeof setTimeout> | undefined;
	#foldTimer: ReturnType<typeof setTimeout> | undefined;
	#dictationTimer: ReturnType<typeof setTimeout> | undefined;
	/** Last draft state told to the shell: due tasks wait while the message box has text. */
	#draft = false;

	async init() {
		await Promise.all([
			onEngine((m) => this.#onEngine(m)),
			onUi((e) => this.#onUi(e)),
			onSettingsChanged((s) => this.#onSettings(s)),
			onCaret((at) => this.eyes.caretAt(at)),
			onPointerNear(() => this.eyes.touch()),
			onDownloadProgress((p) => this.#onDownload(p)),
			onTasksChanged((tasks) => {
				this.tasks = tasks;
			}),
		]);
		void shell
			.tasksList()
			.then((tasks) => {
				this.tasks = tasks;
			})
			.catch(() => {});
		const [settings, hasKey] = await Promise.all([shell.settingsGet(), shell.secretPresent()]);
		void shell
			.updateStatus()
			.then((s) => {
				if ((s.state === "ready" || s.state === "available") && s.version) this.updateReady = s.version;
			})
			.catch(() => {});
		this.hasKey = hasKey;
		this.settings = settings;
		this.#applyEyeEffects(settings);
		applyAppearance(settings);
		const layout = await shell.windowLayout().catch(() => null);
		if (layout) this.layout = layout;
	}

	// ── window ──

	async summon() {
		this.eyes.touch();
		clearTimeout(this.#foldTimer);
		this.folding = false;
		if (this.mode === "pill") await this.#setMode("bar");
		this.focusTick += 1;
	}

	/** Files landed on Winku: the first picture is attached, every other path goes in the message. */
	async #onDrop(image: DroppedImage | null, paths: string[]) {
		const rest = [...paths];
		if (image) {
			try {
				this.imageChip = await toAttachment(image);
			} catch {
				rest.unshift(image.path);
			}
		}
		if (rest.length) this.insert = pathsText(rest);
		this.eyes.dropped();
		await this.summon();
	}

	async hide() {
		await this.#fold();
		this.selectionChip = null;
		this.imageChip = null;
	}

	/** Back to the resting pill. Unlike `hide`, attachments stay for the next summon. */
	async #fold() {
		this.#endDictation();
		this.largeVisual = null;
		this.bubbleOpen = false;
		clearTimeout(this.#bubbleTimer);
		await this.#setMode("pill");
	}

	/** Something happened over the open bar: start the idle countdown again. */
	nudge() {
		this.#armIdle();
	}

	/** Auto-collapse (SPEC §3): the open bar folds to the pill after the set minutes with nothing
	 * happening. A reply, speech, talking, the Connect form, the pointer on the bubble or unsent
	 * text holds it open, and the countdown starts over. */
	#armIdle() {
		clearTimeout(this.#idleTimer);
		const after = collapseAfter(this.settings?.eyes);
		if (this.mode === "pill" || after === null) return;
		this.#idleTimer = setTimeout(() => {
			if (this.mode === "pill") return;
			if (!this.#mayCollapse()) return this.#armIdle();
			void this.#autoFold();
		}, after);
	}

	#mayCollapse(): boolean {
		return mayCollapse({ busy: this.busy, speaking: this.speaking, listening: this.listening, needsConnect: this.needsConnect, bubbleHeld: this.#bubbleHeld, draft: this.#draft });
	}

	/** The gentle fold: `folding` slows the bar's close and has the eyes settle (Head.svelte). */
	async #autoFold() {
		clearTimeout(this.#foldTimer);
		this.folding = true;
		this.#foldTimer = setTimeout(() => {
			this.folding = false;
		}, AUTO_FOLD_MS + 200);
		await this.#fold();
	}

	/** The window is the stage around the pill; tell the shell what is drawn on it. */
	async reportShape(dims: Dims, drawn: Drawn) {
		const strip = stripFor(this.layout, drawn.hairRoom, dims.pillH);
		const side = sideFor(drawn.hairRoom);
		const stage = stageSize(dims, strip, side);
		const layout = await shell.windowShape(stage.w, stage.h, strip, side, shapesFor(dims, this.layout, drawn)).catch(() => null);
		if (layout && (layout.alignRight !== this.layout.alignRight || layout.above !== this.layout.above || (layout.room ?? true) !== (this.layout.room ?? true))) this.layout = layout;
	}

	/** Show something without opening the bar: under the resting pill it goes in the bubble. */
	#surface() {
		if (this.mode !== "pill") return;
		clearTimeout(this.#bubbleTimer);
		this.bubbleOpen = true;
	}

	/** The pointer is over the bubble: keep it until it leaves. */
	holdBubble(held: boolean) {
		this.#bubbleHeld = held;
		if (held) clearTimeout(this.#bubbleTimer);
		else this.#armBubble();
	}

	/** Once a reply under the pill is finished and read out, let the bubble go after a while.
	 * With the bar open, the idle countdown starts over instead. */
	#armBubble() {
		this.#armIdle();
		clearTimeout(this.#bubbleTimer);
		if (this.mode !== "pill" || !this.bubbleOpen || this.busy || this.speaking || this.#bubbleHeld) return;
		const linger = bubbleLinger(this.reply?.text ?? "", { visual: this.holdsVisual }) ?? collapseAfter(this.settings?.eyes);
		if (linger === null) return;
		this.#bubbleTimer = setTimeout(() => {
			this.bubbleOpen = false;
		}, linger);
	}

	async toggleTranscript() {
		this.largeVisual = null;
		if (this.mode === "transcript") {
			await this.#setMode("bar");
		} else {
			await this.#setMode("transcript");
			await this.loadTranscript();
		}
		this.focusTick += 1;
	}

	async #setMode(mode: WindowMode) {
		this.mode = mode;
		this.#armIdle();
		await shell.windowMode(mode);
	}

	/** Esc: first press stops the reply or the speech, a second press hides the bar (SPEC §5). */
	async escape() {
		// Esc over a visual opened larger steps back to the reply.
		if (this.largeVisual) {
			this.largeVisual = null;
			return;
		}
		if (this.busy || this.speaking) {
			if (this.busy) await shell.send({ type: "abort" });
			await this.stopSpeaking();
			return;
		}
		await this.hide();
	}

	async stopSpeaking() {
		this.speaking = false;
		if (this.eyes.activity === "speaking" && !this.busy) this.eyes.setActivity("idle");
		await shell.stopSpeaking().catch(() => {});
	}

	// ── conversation ──

	async submit(text: string, spoken = false) {
		const trimmed = text.trim();
		if (!trimmed && !this.imageChip) return;
		const id = newId("p");
		const startedAt = Date.now();
		const speak = shouldSpeak(this.settings?.voice.reply ?? "mirror", spoken) ? (this.settings?.voice.say ?? "enough") : undefined;
		if (speak) this.#spokenReplies.set(id, { said: false });
		this.#lastUserText = trimmed;
		this.eyes.touch();
		const now = await shell.nowLine().catch(() => undefined);
		const selection = this.selectionChip;
		const prompt = selection ? `${trimmed}\n\nSelected text:\n"""\n${selection}\n"""` : trimmed;
		const images = this.imageChip ? [this.imageChip] : undefined;
		this.selectionChip = null;
		this.imageChip = null;
		this.setDraft(false);
		this.reply = emptyReply(id, { startedAt, ask: { text: prompt, images: images?.length ?? 0, spoken } });
		this.busy = true;
		this.eyes.setActivity("thinking");
		if (this.mode === "transcript") {
			this.transcript = [...this.transcript, { kind: "user", id: `local-${id}`, text: prompt, images: images?.length ?? 0, ...(spoken ? { spoken } : {}), at: Date.now() }];
		}
		else void this.loadTranscript();
		await shell.send({ type: "prompt", id, text: prompt, now, images, spoken, ...(speak ? { speak } : {}) });
	}

	async loadTranscript() {
		this.transcriptLoading = true;
		try {
			this.transcript = await shell.call<TranscriptItem[]>({ type: "transcript" });
		} catch {
			this.transcript = [];
		} finally {
			this.transcriptLoading = false;
		}
	}

	async clear() {
		if (this.busy) await shell.send({ type: "abort" });
		const { undoToken } = await shell.call<{ undoToken: string }>({ type: "clear" });
		this.reply = null;
		this.transcript = [];
		this.eyes.cleared();
		this.showToast("Context cleared", {
			label: "Undo",
			run: async () => {
				await shell.call({ type: "undo_clear", undoToken });
				this.toast = null;
			},
		});
	}

	async cycleThinking() {
		const levels = this.ready?.thinkingLevels ?? ["off", "low", "medium", "high", "max"];
		const next = levels[(levels.indexOf(this.thinking) + 1) % levels.length] ?? "medium";
		await shell.send({ type: "set_thinking", role: "main", level: next });
		if (this.settings?.main) {
			this.settings = await shell.settingsSet({ ...this.settings, main: { ...this.settings.main, thinking: next } });
		}
	}

	async undoMemory(saveId: string) {
		await shell.send({ type: "memory_undo", saveId });
	}

	/** Answer a permission request. "Always" also remembers the command in settings. */
	async decidePermission(ask: PermissionAsk, decision: Decision) {
		if (!ask.decided) this.eyes.permissionAnswered();
		ask.decided = decision;
		await shell.respond({ type: "response", id: ask.requestId, ok: true, data: { decision } });
		if (decision === "always" && this.settings && !this.settings.alwaysAllow.includes(ask.allowKey)) {
			this.settings = await shell.settingsSet({ ...this.settings, alwaysAllow: [...this.settings.alwaysAllow, ask.allowKey] });
		}
	}

	/** What a visual's frame in the main window can ask for. */
	readonly visualHandlers: VisualHandlers = {
		answer: (visual, height, errors) => void this.visualShown(visual, height, errors),
		link: (href) => void this.visualLink(href),
		openLarger: (visual) => void this.openLarger(visual),
		key: (press) => void this.key(press),
		openInBrowser: (visual) => void this.openVisualInBrowser(visual),
	};

	/** A visual's frame loaded (or gave up): answer its visual_show Request, once. */
	async visualShown(visual: ReplyVisual, height: number, errors: string[]) {
		if (visual.answered) return;
		visual.answered = true;
		if (this.pendingVisuals[visual.id]) {
			const { [visual.id]: _, ...rest } = this.pendingVisuals;
			this.pendingVisuals = rest;
		}
		await shell.respond({ type: "response", id: visual.requestId, ok: true, data: { height, errors } }).catch(() => {});
	}

	/** Winku's keys, pressed in the bar or in a visual's frame: true if the key was Winku's. */
	key(press: KeyPress): boolean {
		this.nudge();
		const action = winkuKey(press);
		if (action === "escape") void this.escape();
		else if (action === "transcript") void this.toggleTranscript();
		return action !== null;
	}

	/** A link clicked in a visual: http(s) opens in the default browser, anything else is ignored. */
	async visualLink(href: string) {
		if (isWebLink(href)) await shell.openExternal(href).catch(() => {});
	}

	/** Clicking a visual opens it larger, opening the bar first if it was resting. */
	async openLarger(visual: ReplyVisual) {
		if (this.mode === "pill") await this.summon();
		if (this.mode === "transcript") await this.#setMode("bar");
		this.largeVisual = visual;
	}

	/** "Open in browser": the visual's saved file, in the default browser. */
	async openVisualInBrowser(visual: ReplyVisual) {
		await shell.openVisual(visual.id).catch(() => this.showToast("Couldn't open the visual"));
	}

	/** The bar is open and Winku lost focus to a click elsewhere: a bubble holding a visual goes. */
	async focusLost() {
		if (this.mode === "pill" || !this.holdsVisual) return;
		await this.hide();
	}

	/** Accept or dismiss a proposed change to a voice profile (SPEC §9). */
	async decideProposal(proposal: VoiceProposal, accept: boolean) {
		await shell.call({ type: "voice_proposal_decision", proposalId: proposal.proposalId, accept });
		proposal.decided = accept ? "accepted" : "dismissed";
	}

	showToast(text: string, action?: Toast["action"]) {
		clearTimeout(this.#toastTimer);
		this.toast = { text, action, until: Date.now() + UNDO_MS };
		this.#toastTimer = setTimeout(() => {
			this.toast = null;
		}, UNDO_MS);
	}

	async openSettings() {
		await shell.openWindow("settings");
	}

	async openSchedules() {
		await shell.openWindow("settings", "schedules");
	}

	/** The message box has text (true) or is empty (false). Only changes are sent. */
	setDraft(draft: boolean) {
		if (draft === this.#draft) return;
		this.#draft = draft;
		void shell.draftState(draft).catch(() => {});
	}

	// ── connect ──

	async connected(settings: Settings) {
		this.settings = settings;
		applyAppearance(settings);
		this.hasKey = await shell.secretPresent();
		this.focusTick += 1;
	}

	// ── incoming ──

	#applyEyeEffects(settings: Settings) {
		// Always lively (SPEC §4): no switches; the OS "reduce motion" setting and hiding still apply.
		this.eyes.configure({ effects: "lively", motion: MOTION, hidden: settings.eyes.hidden });
	}

	#onSettings(settings: Settings) {
		this.settings = settings;
		this.#applyEyeEffects(settings);
		applyAppearance(settings);
		this.#armIdle();
		void shell.secretPresent().then((has) => {
			this.hasKey = has;
		});
	}

	#onUi(event: UiEvent) {
		switch (event.kind) {
			case "summon":
				if (event.selection) this.selectionChip = event.selection;
				void this.summon();
				break;
			case "hide":
				void this.hide();
				break;
			case "toggle_transcript":
				void this.toggleTranscript();
				break;
			case "ask_selection":
				this.selectionChip = event.text || null;
				void this.summon();
				break;
			case "attach_screenshot":
				this.imageChip = event.image;
				void this.summon();
				break;
			case "drag":
				this.eyes.setDragging(event.over);
				break;
			case "drop":
				void this.#onDrop(event.image, event.paths);
				break;
			case "gaze":
				this.pointer = { x: event.x, y: event.y };
				this.eyes.pointerAt(this.pointer);
				break;
			case "clear":
				void this.clear();
				break;
			case "cycle_thinking":
				void this.cycleThinking();
				break;
			case "action_started":
				this.eyes.touch();
				this.eyes.setActivity("thinking");
				if (event.output === "replace") {
					// Pasted straight back into the app; the bar stays closed (SPEC §6).
					this.#replaceActions.add(event.id);
				} else {
					this.reply = {
						id: event.id,
						kind: event.output === "show" ? "action" : "prompt",
						title: event.name,
						text: "",
						done: false,
						aborted: false,
						tools: [],
						startedAt: Date.now(),
					};
					this.busy = true;
					this.#surface();
					void this.loadTranscript();
				}
				break;
			case "scheduled_started":
				// A scheduled task's run: like an agent action, it opens the bubble under the pill
				// without taking focus, and its reply is spoken when the shell asked for that.
				this.eyes.touch();
				this.eyes.setActivity("thinking");
				if (event.speak) this.#spokenReplies.set(event.id, { said: false });
				this.reply = {
					id: event.id,
					kind: "prompt",
					title: event.name,
					scheduled: true,
					text: "",
					done: false,
					aborted: false,
					tools: [],
					startedAt: Date.now(),
				};
				this.busy = true;
				this.#surface();
				void this.loadTranscript();
				break;
			case "settings_section":
				break;
			case "action_error": {
				// Nothing selected, or the paste failed: then show the result here instead.
				const text = (event.id && this.#replaceResults.get(event.id)) || "";
				if (event.id) {
					this.#replaceActions.delete(event.id);
					this.#replaceResults.delete(event.id);
				}
				this.eyes.error();
				this.reply = {
					id: event.id ?? newId("action-error"),
					kind: "action",
					title: event.name,
					text,
					done: true,
					aborted: false,
					tools: [],
					error: { kind: "action", message: event.message },
				};
				this.busy = false;
				this.#surface();
				this.#armBubble();
				break;
			}
			case "talk_start":
				// The shell has already stopped any speech.
				this.speaking = false;
				this.listening = true;
				this.talkLevel = 0;
				clearTimeout(this.#dictationTimer);
				this.dictation = "";
				// Over the resting pill the bar only looks open, so the words have somewhere to go.
				this.peek = this.mode === "pill" && !this.needsConnect;
				this.eyes.setActivity("listening");
				break;
			case "talk_level":
				this.talkLevel = event.level;
				break;
			case "talk_partial":
				if (this.listening) this.dictation = event.text;
				break;
			case "talk_end":
				this.listening = false;
				clearTimeout(this.#dictationTimer);
				if (event.text.trim()) {
					// Talking keeps the eyes where they are: the reply comes in the bubble. The
					// words stay in the box for a moment so what was sent can be read.
					this.dictation = event.text.trim();
					this.#dictationTimer = setTimeout(() => this.#endDictation(), DICTATION_LINGER_MS);
					this.#surface();
					void this.submit(event.text, true);
				} else {
					this.#endDictation();
					if (this.eyes.activity === "listening") this.eyes.setActivity("idle");
				}
				break;
			case "speech":
				this.speaking = event.playing;
				if (event.playing) this.eyes.setActivity("speaking");
				else {
					if (this.eyes.activity === "speaking" && !this.busy) this.eyes.setActivity("idle");
					this.#armBubble();
				}
				break;
			case "voice_error":
				this.listening = false;
				this.speaking = false;
				this.#endDictation();
				if (!this.busy) {
					this.reply = emptyReply(newId("voice"), { done: true, error: { kind: "voice", message: event.message } });
					this.#surface();
					this.#armBubble();
				}
				this.eyes.error();
				break;
			case "menu":
				break;
			case "update_ready":
				this.updateReady = event.version;
				break;
			case "layout":
				this.layout = { alignRight: event.alignRight, above: event.above, room: event.room ?? true };
				break;
			case "bring":
				if (event.phase === "start") {
					this.travelling = { dx: event.dx, dy: event.dy };
					this.eyes.travelling();
				} else if (this.travelling) {
					this.travelling = null;
					this.eyes.arrived();
					this.arrived = true;
					setTimeout(() => {
						this.arrived = false;
					}, 700);
				}
				break;
			case "fullscreen":
				this.eyes.setFullscreen(event.active);
				break;
			case "held":
				this.eyes.setHeld(event.active);
				break;
			case "hotkey_hint":
				this.hotkeyHints = event.show;
				break;
		}
	}

	#endDictation() {
		clearTimeout(this.#dictationTimer);
		this.dictation = null;
		this.peek = false;
	}

	/** A <say> block of a spoken reply: the first replaces anything playing, the rest queue. */
	#say(id: string, text: string) {
		const reply = this.#spokenReplies.get(id);
		if (!reply) return;
		void shell.speak(text, reply.said).catch(() => {});
		reply.said = true;
	}

	/** A spoken reply ended without a <say> block (SPEC §11): read its markdown, stripped. */
	#speakReply(id: string, text: string, failed: boolean) {
		const reply = this.#spokenReplies.get(id);
		this.#spokenReplies.delete(id);
		if (failed || !reply || reply.said) return;
		const words = speakable(text);
		if (words) void shell.speak(words).catch(() => {});
	}

	#onDownload(progress: DownloadProgress) {
		// The memory search model downloads quietly; Settings shows its progress.
		if (progress.what === "embed") return;
		if (progress.fraction >= 1 || progress.fraction < 0) {
			if (this.download?.model === progress.model) this.download = null;
			return;
		}
		this.download = progress;
	}

	#onEngine(message: EngineMessage) {
		const reply = this.reply;
		switch (message.type) {
			case "ready":
				this.ready = {
					provider: message.provider,
					model: message.model,
					contextWindow: message.contextWindow,
					supportsImages: message.supportsImages,
					thinking: message.thinking,
					thinkingLevels: message.thinkingLevels,
				};
				break;
			case "thinking":
				this.busy = true;
				this.eyes.setActivity("thinking");
				break;
			case "text_delta":
				if (reply?.id === message.id) reply.text += message.delta;
				this.eyes.setActivity("speaking");
				break;
			case "say":
				this.#say(message.id, message.text);
				break;
			case "drawing":
				if (reply?.id !== message.id) break;
				reply.drawing = { toolCallId: message.toolCallId, title: message.title };
				this.eyes.setActivity("drawing");
				break;
			case "tool_start":
				// A memory save shows as its own "Saved to memory" row instead; a visual shows as
				// "Drawing", then as itself.
				if (message.name === "memory_save") break;
				if (message.name === "show") {
					if (reply?.id === message.id && !reply.drawing) reply.drawing = { toolCallId: message.toolCallId, title: message.summary };
					this.eyes.setActivity("drawing");
					break;
				}
				if (reply && reply.id !== message.id) break;
				reply?.tools.push({ toolCallId: message.toolCallId, name: message.name, summary: message.summary, ok: null });
				this.eyes.step();
				this.eyes.setActivity("thinking");
				break;
			case "tool_end": {
				if (reply?.drawing?.toolCallId === message.toolCallId) {
					reply.drawing = undefined;
					if (this.eyes.activity === "drawing") this.eyes.setActivity("thinking");
					// A visual that couldn't be shown leaves a row saying so.
					if (!message.ok) reply.tools.push({ toolCallId: message.toolCallId, name: "show", summary: message.summary, ok: false });
					break;
				}
				const tool = reply?.tools.find((t) => t.toolCallId === message.toolCallId);
				if (tool) {
					tool.ok = message.ok;
					tool.summary = message.summary || tool.summary;
				}
				break;
			}
			case "reply_end":
				// A reply the user steered past (#44) ends while the new one carries on.
				if (reply && reply.id !== message.id && !reply.done && !message.aborted) {
					this.#spokenReplies.delete(message.id);
					break;
				}
				if (reply?.id === message.id) {
					reply.text = message.text;
					reply.done = true;
					reply.aborted = message.aborted;
				}
				this.busy = false;
				if (message.aborted) this.eyes.setActivity("idle");
				else if (!reply?.error) {
					// Fallback rules when the model sent no tag: a failed tool, an apology or a sad user.
					const failed = reply?.tools.some((t) => t.ok === false);
					const fallback = failed ? "sorry" : fallbackLook(this.#lastUserText, message.text);
					this.eyes.replyFinished(message.mood, saysThanks(this.#lastUserText), Date.now(), fallback);
				}
				this.#speakReply(message.id, message.text, message.aborted || Boolean(reply?.error));
				void this.loadTranscript();
				this.#armBubble();
				break;
			case "action_delta":
				if (reply?.id === message.id) reply.text += message.delta;
				if (!this.#replaceActions.has(message.id)) this.eyes.setActivity("speaking");
				break;
			case "action_end":
				if (this.#replaceActions.delete(message.id)) {
					// The shell pastes the text; only the eyes react. A failed paste comes as
					// action_error, so keep the text briefly to show it then.
					if (message.aborted) this.eyes.setActivity("idle");
					else {
						this.eyes.replyFinished(undefined, false);
						this.#replaceResults.set(message.id, message.text);
						setTimeout(() => this.#replaceResults.delete(message.id), 10_000);
					}
					break;
				}
				if (reply?.id === message.id) {
					reply.text = message.text;
					reply.done = true;
					reply.aborted = message.aborted;
				}
				this.busy = false;
				if (message.aborted) {
					if (!reply?.error) this.eyes.setActivity("idle");
				} else this.eyes.replyFinished(undefined, false);
				this.#armBubble();
				break;
			case "context":
				this.contextPercent = message.percent;
				break;
			case "compaction_start":
				this.eyes.setActivity("thinking");
				this.eyes.yawn();
				break;
			case "compaction_end":
				if (!this.busy) this.eyes.setActivity("idle");
				void this.loadTranscript();
				break;
			case "notice":
				void this.loadTranscript();
				break;
			case "thread_changed":
				if (message.reason !== "clear") {
					this.reply = null;
					this.eyes.cleared();
				}
				void this.loadTranscript();
				break;
			case "thinking_changed":
				if (message.role === "main" && this.ready) this.ready.thinking = message.level;
				break;
			case "memory_saved":
				this.eyes.noted();
				if (reply) reply.saved = [...(reply.saved ?? []), { saveId: message.saveId, title: message.title, undone: false }];
				break;
			case "request":
				if (message.method === "permission") {
					const ask: PermissionAsk = {
						requestId: message.id,
						tool: message.params.tool,
						summary: message.params.summary,
						allowKey: message.params.allowKey,
					};
					const target = reply && (!message.params.replyId || message.params.replyId === reply.id) ? reply : null;
					// Nervous until it is answered (docs/EYES.md).
					this.eyes.permissionAsked();
					if (target) target.permissions = [...(target.permissions ?? []), ask];
					else {
						this.reply = emptyReply(message.params.replyId ?? newId("ask"), { permissions: [ask] });
					}
					this.#surface();
				} else if (message.method === "visual_show") {
					// The model drew a visual: it goes in the reply where the text has got to, or, as a fix,
					// in place of the broken one it replaces, in this reply or an earlier one.
					const params = message.params;
					const target = reply && (!params.replyId || params.replyId === reply.id) ? reply : null;
					const visual: ReplyVisual = { requestId: message.id, id: params.visualId, title: params.title, at: target?.text.length ?? 0 };
					const earlier =
						params.replaces && !target?.visuals?.some((v) => v.id === params.replaces)
							? replaceInTranscript(this.transcript, params.replaces, visual)
							: undefined;
					if (earlier) {
						// Its frame in the transcript answers the request, if it is open.
						this.transcript = earlier;
						this.pendingVisuals = { ...this.pendingVisuals, [visual.id]: visual };
						if (target) target.drawing = undefined;
					} else if (target) {
						target.visuals = placeVisual(target.visuals ?? [], visual, params.replaces);
						target.drawing = undefined;
					}
					else this.reply = emptyReply(params.replyId ?? newId("visual"), { visuals: [visual] });
					this.#surface();
				}
				break;
			case "voice_proposal": {
				const proposal: VoiceProposal = {
					proposalId: message.proposalId,
					profile: message.profile,
					content: message.content,
					current: message.current,
					reason: message.reason,
				};
				if (reply) reply.proposals = [...(reply.proposals ?? []), proposal];
				break;
			}
			case "memory_undone":
				for (const saved of reply?.saved ?? []) if (saved.saveId === message.saveId) saved.undone = true;
				break;
			case "error":
				this.eyes.error();
				// A replace action failed: open the bar so the error is seen.
				if (message.id && this.#replaceActions.delete(message.id)) {
					this.reply = {
						id: message.id,
						kind: "action",
						text: "",
						done: true,
						aborted: false,
						tools: [],
						error: { kind: message.errorKind, message: message.message },
					};
					this.#surface();
					this.#armBubble();
					break;
				}
				if (reply && (!message.id || message.id === reply.id)) {
					reply.error = { kind: message.errorKind, message: message.message };
				} else {
					this.reply = emptyReply(message.id ?? newId("err"), { done: true, error: { kind: message.errorKind, message: message.message } });
				}
				this.busy = false;
				this.#surface();
				this.#armBubble();
				break;
			default:
				break;
		}
	}
}
