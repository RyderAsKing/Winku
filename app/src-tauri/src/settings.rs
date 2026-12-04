//! `settings.json`: schema, defaults, load and atomic save. The TypeScript mirror is
//! `app/ui/src/lib/settings.ts`; docs/ARCHITECTURE.md has the schema.
//!
//! Missing fields take defaults and unknown fields are kept (each struct carries an `extra`
//! map), so an older build never drops what a newer one wrote.

use std::collections::BTreeMap;
use std::fs;
use std::io::Write;
use std::path::{Path, PathBuf};

use serde::{Deserialize, Serialize};
use serde_json::{json, Map, Value};

pub const FILE_NAME: &str = "settings.json";

/// Default cap on the Main model's context window, in tokens.
pub const DEFAULT_CONTEXT_LIMIT: u64 = 250_000;

type Extra = Map<String, Value>;

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Settings {
    pub version: u32,
    /// `ProviderConfig` from protocol.ts, passed to the engine as is.
    pub provider: Option<Value>,
    pub main: Option<ModelChoice>,
    /// None = follow main with thinking "off".
    pub quick: Option<ModelChoice>,
    /// The Main model's context window is capped here; a smaller window is used as is.
    pub context_limit: u64,
    pub compaction_reserve_tokens: Option<u64>,
    pub ask_before_running: bool,
    pub always_allow: Vec<String>,
    pub assistant_style: String,
    pub voice_profiles: VoiceProfiles,
    pub actions: Vec<ActionSpec>,
    pub hotkeys: Hotkeys,
    pub leader_key: Option<String>,
    pub eyes: Eyes,
    pub appearance: Appearance,
    pub voice: Voice,
    pub memory: Memory,
    pub search: Search,
    pub updates: String,
    pub launch_at_login: bool,
    #[serde(flatten)]
    pub extra: Extra,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ModelChoice {
    pub id: String,
    #[serde(default = "default_thinking")]
    pub thinking: String,
    #[serde(flatten)]
    pub extra: Extra,
}

fn default_thinking() -> String {
    "medium".into()
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct VoiceProfiles {
    pub default: String,
    pub by_app: BTreeMap<String, String>,
    #[serde(flatten)]
    pub extra: Extra,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ActionSpec {
    pub name: String,
    pub prompt: String,
    /// "replace" | "show" | "agent"
    pub output: String,
    #[serde(default)]
    pub use_thread_context: bool,
    #[serde(default)]
    pub use_voice: bool,
    #[serde(flatten)]
    pub extra: Extra,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Hotkeys {
    pub summon: String,
    /// Slots 1–5.
    pub actions: Vec<String>,
    pub ask_selection: String,
    pub screenshot: String,
    pub clear: String,
    pub cycle_thinking: String,
    /// "Bring Winku here". Missing from files saved before 0.1.6; the struct default fills it in.
    pub bring: String,
    #[serde(flatten)]
    pub extra: Extra,
}

#[derive(Clone, Copy, Debug, PartialEq, Serialize, Deserialize)]
pub struct Point {
    pub x: f64,
    pub y: f64,
}

/// Face themes (SPEC §4); anything else reads as the first, "midnight".
pub const THEMES: [&str; 6] = ["midnight", "graphite", "snow", "ocean", "rose", "forest"];
/// Eye colour choices: the thinking level, a fixed colour, or `custom`; anything else reads as "level".
pub const EYE_COLOURS: [&str; 8] = [
    "level", "cyan", "lime", "amber", "pink", "violet", "white", "custom",
];
pub const DEFAULT_CUSTOM_COLOUR: &str = "#5EF6F0";
/// Appearance (SPEC §4): the styles of each part; anything else reads as the first, "none".
pub const LASHES: [&str; 3] = ["none", "feminine", "masculine"];
pub const BROWS: [&str; 5] = ["none", "soft", "natural", "thick", "arched"];
pub const HAIRS: [&str; 13] = [
    "none",
    "tuft",
    "bangs",
    "bun",
    "curly",
    "spiky",
    "swept",
    "sidebangs",
    "bob",
    "long",
    "waves",
    "ponytail",
    "pigtails",
];
pub const MUSTACHES: [&str; 5] = ["none", "classic", "handlebar", "pencil", "walrus"];
pub const BEARDS: [&str; 5] = ["none", "stubble", "goatee", "chinstrap", "full"];
pub const DEFAULT_HAIR_COLOUR: &str = "#5B3B2C";
/// Seconds of nothing happening before the open bar folds (SPEC §3, auto-collapse), and the range.
pub const DEFAULT_COLLAPSE_SECONDS: u16 = 30;
pub const COLLAPSE_SECONDS: std::ops::RangeInclusive<u16> = 5..=1800;

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Eyes {
    pub hidden: bool,
    /// "small" | "medium" | "large"; anything else reads as small.
    pub size: String,
    /// Pill positions (physical px, top-left) keyed by monitor-layout signature.
    pub positions: BTreeMap<String, Point>,
    /// One of `THEMES`; anything else reads as "midnight".
    pub theme: String,
    /// One of `EYE_COLOURS`; anything else reads as "level".
    pub eye_colour: String,
    /// `#RRGGBB`, used when `eye_colour` is "custom"; anything else reads as `#5EF6F0`.
    pub custom_colour: String,
    /// Fold the open bar back to the pill after `collapse_seconds` with nothing happening.
    pub auto_collapse: bool,
    /// 5-1800; anything else reads as the default, 30.
    #[serde(deserialize_with = "lenient_collapse_seconds")]
    pub collapse_seconds: u16,
    #[serde(flatten)]
    pub extra: Extra,
}

/// Settings > Appearance (SPEC §4): every part's style and colour. Colours are `#RRGGBB`;
/// `None` means the mustache and beard follow the hair colour, and the lashes and brows are
/// drawn in the automatic colour for the theme.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Appearance {
    /// One of `HAIRS`.
    pub hair: String,
    pub hair_colour: String,
    /// One of `MUSTACHES`.
    pub mustache: String,
    pub mustache_colour: Option<String>,
    /// One of `BEARDS`.
    pub beard: String,
    pub beard_colour: Option<String>,
    /// One of `LASHES`.
    pub lashes: String,
    pub lash_colour: Option<String>,
    /// One of `BROWS`.
    pub brows: String,
    pub brow_colour: Option<String>,
    #[serde(flatten)]
    pub extra: Extra,
}

impl Default for Appearance {
    fn default() -> Self {
        Self {
            hair: HAIRS[0].into(),
            hair_colour: DEFAULT_HAIR_COLOUR.into(),
            mustache: MUSTACHES[0].into(),
            mustache_colour: None,
            beard: BEARDS[0].into(),
            beard_colour: None,
            lashes: LASHES[0].into(),
            lash_colour: None,
            brows: BROWS[0].into(),
            brow_colour: None,
            extra: Extra::new(),
        }
    }
}

impl Appearance {
    /// Unknown styles read as "none", a bad hair colour as the default and a bad part colour as
    /// `None`; colours are upper-cased.
    pub fn normalize(&mut self) {
        fn style(v: &mut String, known: &[&str]) {
            if !known.contains(&v.as_str()) {
                *v = known[0].into();
            }
        }
        fn colour(v: &mut Option<String>) {
            *v = v
                .take()
                .filter(|c| is_hex_colour(c))
                .map(|c| c.to_uppercase());
        }
        style(&mut self.hair, &HAIRS);
        style(&mut self.mustache, &MUSTACHES);
        style(&mut self.beard, &BEARDS);
        style(&mut self.lashes, &LASHES);
        style(&mut self.brows, &BROWS);
        self.hair_colour = if is_hex_colour(&self.hair_colour) {
            self.hair_colour.to_uppercase()
        } else {
            DEFAULT_HAIR_COLOUR.into()
        };
        colour(&mut self.mustache_colour);
        colour(&mut self.beard_colour);
        colour(&mut self.lash_colour);
        colour(&mut self.brow_colour);
    }
}

/// True for `#` and six hex digits.
fn is_hex_colour(v: &str) -> bool {
    v.len() == 7 && v.starts_with('#') && v[1..].bytes().all(|b| b.is_ascii_hexdigit())
}

/// `collapseSeconds` as written by hand: a value that is negative, fractional, too big for a
/// `u16` or not a number reads as the default, instead of failing the whole file (which `load`
/// would then set aside as `.bad`).
fn lenient_collapse_seconds<'de, D: serde::Deserializer<'de>>(d: D) -> Result<u16, D::Error> {
    Ok(Value::deserialize(d)?
        .as_u64()
        .and_then(|s| u16::try_from(s).ok())
        .filter(|s| COLLAPSE_SECONDS.contains(s))
        .unwrap_or(DEFAULT_COLLAPSE_SECONDS))
}

impl Eyes {
    /// Values the app knows; anything else reads as the default.
    pub fn normalize(&mut self) {
        if !COLLAPSE_SECONDS.contains(&self.collapse_seconds) {
            self.collapse_seconds = DEFAULT_COLLAPSE_SECONDS;
        }
        if !THEMES.contains(&self.theme.as_str()) {
            self.theme = THEMES[0].into();
        }
        if !EYE_COLOURS.contains(&self.eye_colour.as_str()) {
            self.eye_colour = EYE_COLOURS[0].into();
        }
        if is_hex_colour(&self.custom_colour) {
            self.custom_colour = self.custom_colour.to_uppercase();
        } else {
            self.custom_colour = DEFAULT_CUSTOM_COLOUR.into();
        }
    }
}

impl Default for Eyes {
    fn default() -> Self {
        Self {
            hidden: false,
            size: "small".into(),
            positions: BTreeMap::new(),
            theme: THEMES[0].into(),
            eye_colour: EYE_COLOURS[0].into(),
            custom_colour: DEFAULT_CUSTOM_COLOUR.into(),
            auto_collapse: true,
            collapse_seconds: DEFAULT_COLLAPSE_SECONDS,
            extra: Extra::new(),
        }
    }
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Voice {
    pub stt: String,
    /// `"supertonic"` (downloaded neural voice, the default) or `"os"` (the system voice).
    pub tts: String,
    /// Supertonic voice, 0-4 female and 5-9 male. Absent in files written before the neural
    /// voice became the default; `normalize` uses that to move them off the OS voice once.
    #[serde(default)]
    pub tts_voice: Option<u8>,
    /// Supertonic denoising steps, 2-16: more is cleaner and slower.
    pub tts_steps: u8,
    /// Supertonic pace, 0.8-1.5 (1.0 is the model's own).
    pub tts_speed: f32,
    pub os_voice: Option<String>,
    /// Microphone and speakers by the name cpal reports; `None` is the system default. A device
    /// that isn't plugged in falls back to the default when used.
    pub input_device: Option<String>,
    pub output_device: Option<String>,
    /// `"mirror"`, `"always_voice"` or `"always_text"` (SPEC §11).
    pub reply: String,
    /// How much of a spoken reply is said: `"brief"`, `"enough"` or `"full"`.
    pub say: String,
    pub listening_paused: bool,
    #[serde(flatten)]
    pub extra: Extra,
}

/// The user's memory notes (the engine keeps them; the shell runs the search model).
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Memory {
    /// Notes relevant to a message are looked up (semantic search) and given to the model.
    pub recall: bool,
    /// The engine tidies the notes now and then (merges duplicates, drops stale ones).
    pub tidy: bool,
    #[serde(flatten)]
    pub extra: Extra,
}

impl Default for Memory {
    fn default() -> Self {
        Self {
            recall: true,
            tidy: true,
            extra: Extra::new(),
        }
    }
}

/// Providers `web_search` can use (SPEC section 7, Web search).
pub const SEARCH_PROVIDERS: [&str; 6] = ["searxng", "brave", "tavily", "exa", "serper", "off"];
pub const DEFAULT_SEARXNG_URL: &str = "http://localhost:8080";

/// Web search: which provider, and where a SearXNG instance lives. Keys stay in the credential
/// store (secrets.rs), never here.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Search {
    /// One of `SEARCH_PROVIDERS`; anything else reads as `off` (the default: none chosen).
    pub provider: String,
    /// Address of the SearXNG instance; anything but an http(s) URL reads as the default.
    pub searxng_url: String,
    #[serde(flatten)]
    pub extra: Extra,
}

impl Default for Search {
    fn default() -> Self {
        Self {
            provider: "off".into(),
            searxng_url: DEFAULT_SEARXNG_URL.into(),
            extra: Extra::new(),
        }
    }
}

/// An http(s) URL with a host (no whitespace).
fn is_http_url(url: &str) -> bool {
    let Some(rest) = url
        .strip_prefix("http://")
        .or_else(|| url.strip_prefix("https://"))
    else {
        return false;
    };
    let authority = rest.split(['/', '?', '#']).next().unwrap_or("");
    let host = authority.rsplit('@').next().unwrap_or("");
    !url.chars().any(char::is_whitespace) && !host.is_empty() && !host.starts_with(':')
}

impl Search {
    pub fn normalize(&mut self) {
        self.provider = self.provider.trim().to_lowercase();
        if !SEARCH_PROVIDERS.contains(&self.provider.as_str()) {
            self.provider = "off".into();
        }
        let url = self.searxng_url.trim();
        self.searxng_url = if is_http_url(url) {
            url.into()
        } else {
            DEFAULT_SEARXNG_URL.into()
        };
    }
}

/// Install updates automatically, except on macOS: there the app is signed ad hoc, so each
/// update loses the permissions granted to the last build (docs/adr/0005-macos-unsigned-build.md),
/// and the user should choose when that happens.
pub const DEFAULT_UPDATES: &str = if cfg!(target_os = "macos") {
    "notify"
} else {
    "auto"
};

impl Default for Settings {
    fn default() -> Self {
        Self {
            version: 1,
            provider: None,
            main: None,
            quick: None,
            context_limit: DEFAULT_CONTEXT_LIMIT,
            compaction_reserve_tokens: None,
            ask_before_running: false,
            always_allow: Vec::new(),
            assistant_style: String::new(),
            voice_profiles: VoiceProfiles::default(),
            actions: default_actions(),
            hotkeys: Hotkeys::default(),
            leader_key: None,
            eyes: Eyes::default(),
            appearance: Appearance::default(),
            voice: Voice::default(),
            memory: Memory::default(),
            search: Search::default(),
            updates: DEFAULT_UPDATES.into(),
            launch_at_login: true,
            extra: Extra::new(),
        }
    }
}

impl Default for VoiceProfiles {
    fn default() -> Self {
        Self {
            default: "casual".into(),
            by_app: BTreeMap::new(),
            extra: Extra::new(),
        }
    }
}

impl Default for Hotkeys {
    fn default() -> Self {
        Self {
            summon: "Ctrl+Alt+Space".into(),
            actions: (1..=5).map(|n| format!("Ctrl+Alt+{n}")).collect(),
            ask_selection: "Ctrl+Alt+Q".into(),
            screenshot: "Ctrl+Alt+S".into(),
            clear: "Ctrl+Alt+X".into(),
            cycle_thinking: "Ctrl+Alt+T".into(),
            bring: "Ctrl+Alt+B".into(),
            extra: Extra::new(),
        }
    }
}

impl Default for Voice {
    fn default() -> Self {
        Self {
            stt: "moonshine-base".into(),
            tts: "supertonic".into(),
            tts_voice: Some(crate::voice::tts::DEFAULT_VOICE),
            tts_steps: crate::voice::tts::DEFAULT_STEPS,
            tts_speed: crate::voice::tts::DEFAULT_SPEED,
            os_voice: None,
            input_device: None,
            output_device: None,
            reply: "mirror".into(),
            say: "enough".into(),
            listening_paused: false,
            extra: Extra::new(),
        }
    }
}

impl Voice {
    pub fn tts_voice(&self) -> u8 {
        self.tts_voice.unwrap_or(crate::voice::tts::DEFAULT_VOICE)
    }

    /// How Supertonic reads.
    pub fn reading(&self) -> crate::voice::tts::Reading {
        crate::voice::tts::Reading {
            voice: self.tts_voice(),
            steps: self.tts_steps,
            speed: self.tts_speed,
        }
    }

    /// Unknown voice choices fall back to the defaults.
    pub fn normalize(&mut self) {
        let defaults = Voice::default();
        if !crate::voice::models::is_stt(&self.stt) {
            self.stt = defaults.stt;
        }
        if self.tts_voice.is_none() && self.tts == "os" {
            // v0.1.0 saved "os" without the user choosing it; the neural voice is the default now.
            self.tts = defaults.tts.clone();
        }
        if !matches!(self.tts.as_str(), "os" | "supertonic") {
            self.tts = defaults.tts; // includes the old "kokoro" option
        }
        if self
            .tts_voice
            .is_none_or(|v| v >= crate::voice::tts::VOICES)
        {
            self.tts_voice = defaults.tts_voice;
        }
        // Before v0.1.3 the shell only knew "always" and "never", and reset the UI's own
        // values to "mirror".
        match self.reply.as_str() {
            "always" => self.reply = "always_voice".into(),
            "never" => self.reply = "always_text".into(),
            "mirror" | "always_voice" | "always_text" => {}
            _ => self.reply = defaults.reply,
        }
        if !matches!(self.say.as_str(), "brief" | "enough" | "full") {
            self.say = defaults.say;
        }
        if !(2..=16).contains(&self.tts_steps) {
            self.tts_steps = defaults.tts_steps;
        }
        if !(0.8..=1.5).contains(&self.tts_speed) {
            self.tts_speed = defaults.tts_speed;
        }
        if self
            .os_voice
            .as_deref()
            .is_some_and(|v| v.trim().is_empty())
        {
            self.os_voice = None;
        }
    }
}

pub fn default_actions() -> Vec<ActionSpec> {
    let action = |name: &str, prompt: &str, output: &str, thread: bool, voice: bool| ActionSpec {
        name: name.into(),
        prompt: prompt.into(),
        output: output.into(),
        use_thread_context: thread,
        use_voice: voice,
        extra: Extra::new(),
    };
    vec![
        action(
            "Rewrite",
            "Rewrite the selected text so it reads clearly and naturally. Keep the meaning, language and \
             roughly the same length. Reply with the rewritten text only.",
            "replace",
            false,
            true,
        ),
        action(
            "Fix grammar",
            "Fix spelling, grammar and punctuation in the selected text. Change nothing else. Reply with \
             the corrected text only.",
            "replace",
            false,
            false,
        ),
        action(
            "Shorter",
            "Make the selected text noticeably shorter without losing anything important. Keep the tone. \
             Reply with the shortened text only.",
            "replace",
            false,
            true,
        ),
        action(
            "Explain",
            "Explain the selected text in plain words. Be brief; use a short list only if it helps.",
            "show",
            false,
            false,
        ),
        action(
            "Do it",
            "The selected text is a task or instruction. Carry it out with your tools, then say briefly \
             what you did.",
            "agent",
            true,
            false,
        ),
    ]
}

impl Settings {
    /// Fills in what a hand-edited or older file may lack: exactly five action slots and five
    /// action hotkeys, and voice choices the app knows.
    pub fn normalize(&mut self) {
        self.voice.normalize();
        self.search.normalize();
        self.eyes.normalize();
        self.appearance.normalize();
        let defaults = default_actions();
        self.actions.truncate(5);
        let have = self.actions.len();
        self.actions.extend(defaults.into_iter().skip(have));
        self.hotkeys.actions.truncate(5);
        let have = self.hotkeys.actions.len();
        self.hotkeys
            .actions
            .extend(Hotkeys::default().actions.into_iter().skip(have));
        // The "guide follows the selection" setting of v0.1.5 is gone.
        self.extra.remove("guideFollowsSelection");
        self.version = 1;
    }

    /// The `configure` command for the engine, or None while there is no provider or main model
    /// (the UI shows its Connect form).
    pub fn configure_command(
        &self,
        data_dir: &Path,
        api_key: Option<&str>,
        search_api_key: Option<&str>,
    ) -> Option<Value> {
        let provider = self.provider.as_ref().filter(|p| !p.is_null())?;
        let main = self.main.as_ref()?;
        let mut message = json!({
            "type": "configure",
            "dataDir": data_dir,
            "provider": provider,
            "main": { "id": main.id, "thinking": main.thinking },
            "contextLimit": self.context_limit,
            "askBeforeRunning": self.ask_before_running,
            "alwaysAllow": self.always_allow,
            "assistantStyle": self.assistant_style,
            "defaultVoiceProfile": self.voice_profiles.default,
            "memoryRecall": self.memory.recall,
            "memoryTidy": self.memory.tidy,
            "search": { "provider": self.search.provider, "searxngUrl": self.search.searxng_url },
        });
        if let Some(key) = api_key {
            message["apiKey"] = json!(key);
        }
        if let Some(key) = search_api_key {
            message["searchApiKey"] = json!(key);
        }
        if let Some(quick) = &self.quick {
            message["quick"] = json!({ "id": quick.id, "thinking": quick.thinking });
        }
        if let Some(reserve) = self.compaction_reserve_tokens {
            message["compactionReserveTokens"] = json!(reserve);
        }
        Some(message)
    }
}

impl VoiceProfiles {
    /// The profile for an app (process name like "outlook.exe", any case), else the default.
    pub fn for_app(&self, app: Option<&str>) -> String {
        app.and_then(|app| {
            self.by_app
                .iter()
                .find(|(name, _)| name.eq_ignore_ascii_case(app))
                .map(|(_, profile)| profile.clone())
        })
        .filter(|profile| !profile.trim().is_empty())
        .unwrap_or_else(|| self.default.clone())
    }
}

pub fn path(data_dir: &Path) -> PathBuf {
    data_dir.join(FILE_NAME)
}

/// Loads settings. A missing file gives defaults. A file that isn't valid JSON is moved aside
/// to `settings.json.bad` so the user's edits aren't silently overwritten, then defaults are used.
pub fn load(data_dir: &Path) -> Settings {
    let file = path(data_dir);
    let text = match fs::read_to_string(&file) {
        Ok(text) => text,
        Err(_) => return Settings::default(),
    };
    match serde_json::from_str::<Settings>(&text) {
        Ok(mut settings) => {
            settings.normalize();
            // Before the picker existed a saved Brave key meant Brave; otherwise none is chosen.
            let has_search = serde_json::from_str::<Value>(&text)
                .map(|v| v.get("search").is_some())
                .unwrap_or(true);
            upgrade_search(&mut settings, has_search, || {
                crate::secrets::present(crate::secrets::Account::SearchApiKey)
            });
            settings
        }
        Err(e) => {
            eprintln!("winku: {} is invalid ({e}); using defaults", file.display());
            let _ = fs::rename(&file, data_dir.join(format!("{FILE_NAME}.bad")));
            Settings::default()
        }
    }
}

/// A settings file written before `search` existed: Brave when its key is saved, else none.
fn upgrade_search(
    settings: &mut Settings,
    has_search: bool,
    brave_key_saved: impl FnOnce() -> bool,
) {
    if !has_search {
        settings.search.provider = if brave_key_saved() { "brave" } else { "off" }.into();
    }
}

/// Writes to a temporary file in the same folder and renames it over the old one, so a crash
/// mid-write never leaves a truncated settings file.
pub fn save(data_dir: &Path, settings: &Settings) -> std::io::Result<()> {
    fs::create_dir_all(data_dir)?;
    let tmp = data_dir.join(format!("{FILE_NAME}.tmp"));
    {
        let mut file = fs::File::create(&tmp)?;
        let text = serde_json::to_string_pretty(settings).map_err(std::io::Error::other)?;
        file.write_all(text.as_bytes())?;
        file.write_all(b"\n")?;
        file.sync_all()?;
    }
    fs::rename(&tmp, path(data_dir))
}

/// True when a change between `old` and `new` affects what the engine was configured with.
pub fn engine_relevant_changed(old: &Settings, new: &Settings) -> bool {
    let key = |s: &Settings| s.configure_command(Path::new(""), None, None);
    key(old) != key(new)
}

/// True when a change affects hotkey registration.
pub fn hotkeys_changed(old: &Settings, new: &Settings) -> bool {
    old.hotkeys != new.hotkeys || old.leader_key != new.leader_key
}

/// Quick actions think "off" by default (SPEC §10), Main "medium".
const QUICK_THINKING: &str = "off";

/// Scopes `reset` accepts: the Settings pages, and `all`.
#[cfg(test)]
pub const RESET_SCOPES: [&str; 11] = [
    "model",
    "conversation",
    "tools",
    "speech",
    "memory",
    "actions",
    "keys",
    "eyes",
    "appearance",
    "app",
    "all",
];

/// `current` with one Settings page (or everything) back at its defaults. The provider and the
/// chosen model ids are never reset; `eyes` keeps the pill positions; unknown (`extra`) fields
/// are kept everywhere. `all` also resets positions, voice profiles and the rest.
pub fn reset(current: &Settings, scope: &str) -> Result<Settings, String> {
    let d = Settings::default();
    let mut s = current.clone();
    // Defaults for a nested struct, keeping the unknown fields the current one carries.
    macro_rules! fresh {
        ($field:ident . $sub:ident) => {{
            let extra = std::mem::take(&mut s.$field.$sub);
            s.$field = d.$field.clone();
            s.$field.$sub = extra;
        }};
    }
    match scope {
        "model" => {
            if let Some(c) = s.main.as_mut() {
                c.thinking = default_thinking();
            }
            if let Some(c) = s.quick.as_mut() {
                c.thinking = QUICK_THINKING.into();
            }
        }
        "conversation" => {
            s.context_limit = d.context_limit;
            s.compaction_reserve_tokens = d.compaction_reserve_tokens;
            s.assistant_style = d.assistant_style;
        }
        "tools" => {
            s.ask_before_running = d.ask_before_running;
            s.always_allow = d.always_allow;
            fresh!(search.extra);
        }
        "speech" => fresh!(voice.extra),
        "memory" => fresh!(memory.extra),
        "actions" => s.actions = d.actions,
        "keys" => {
            fresh!(hotkeys.extra);
            s.leader_key = d.leader_key;
        }
        "eyes" => {
            // The pill's position has its own reset, and the eye colour lives on Appearance.
            let positions = std::mem::take(&mut s.eyes.positions);
            let colour = (
                std::mem::take(&mut s.eyes.eye_colour),
                std::mem::take(&mut s.eyes.custom_colour),
            );
            fresh!(eyes.extra);
            s.eyes.positions = positions;
            (s.eyes.eye_colour, s.eyes.custom_colour) = colour;
        }
        "appearance" => {
            fresh!(appearance.extra);
            s.eyes.eye_colour = d.eyes.eye_colour;
            s.eyes.custom_colour = d.eyes.custom_colour;
        }
        "app" => {
            s.launch_at_login = d.launch_at_login;
            s.updates = d.updates;
        }
        "all" => {
            let mut next = d;
            next.provider = s.provider.take();
            next.main = s.main.take().map(|c| ModelChoice {
                thinking: default_thinking(),
                ..c
            });
            next.quick = s.quick.take().map(|c| ModelChoice {
                thinking: QUICK_THINKING.into(),
                ..c
            });
            next.extra = std::mem::take(&mut s.extra);
            next.version = s.version;
            fresh_extras(&mut next, &s);
            return Ok(next);
        }
        other => return Err(format!("unknown settings scope: {other}")),
    }
    Ok(s)
}

/// Carries the unknown fields of each nested struct from `from` into `to`.
fn fresh_extras(to: &mut Settings, from: &Settings) {
    to.voice_profiles.extra = from.voice_profiles.extra.clone();
    to.hotkeys.extra = from.hotkeys.extra.clone();
    to.eyes.extra = from.eyes.extra.clone();
    to.voice.extra = from.voice.extra.clone();
    to.memory.extra = from.memory.extra.clone();
    to.search.extra = from.search.extra.clone();
    to.appearance.extra = from.appearance.extra.clone();
}

/// The loaded settings and where they live. Managed Tauri state.
pub struct Store {
    pub data_dir: PathBuf,
    current: std::sync::Mutex<Settings>,
}

impl Store {
    pub fn open(data_dir: PathBuf) -> Self {
        let current = load(&data_dir);
        Self {
            data_dir,
            current: std::sync::Mutex::new(current),
        }
    }

    pub fn get(&self) -> Settings {
        self.current
            .lock()
            .unwrap_or_else(|e| e.into_inner())
            .clone()
    }

    /// Normalizes, saves and swaps in `new`. Returns (old, new).
    pub fn replace(&self, mut new: Settings) -> Result<(Settings, Settings), String> {
        new.normalize();
        let mut current = self.current.lock().unwrap_or_else(|e| e.into_inner());
        save(&self.data_dir, &new).map_err(|e| format!("could not save settings: {e}"))?;
        let old = std::mem::replace(&mut *current, new.clone());
        Ok((old, new))
    }

    /// Applies `change` to a copy of the current settings and saves it.
    pub fn update(
        &self,
        change: impl FnOnce(&mut Settings),
    ) -> Result<(Settings, Settings), String> {
        let mut next = self.get();
        change(&mut next);
        self.replace(next)
    }
}

#[cfg(test)]
#[allow(clippy::field_reassign_with_default)]
mod tests {

    /// Settings > Actions offers "Reset to default" using the UI's copy of the defaults
    /// (`app/ui/src/lib/defaults.ts`). Keep the two in step.
    #[test]
    fn unknown_voice_choices_fall_back_to_defaults() {
        let mut settings = Settings::default();
        settings.voice.stt = "whisper-base-en".into();
        settings.voice.tts = "os".into();
        settings.voice.tts_voice = Some(7);
        settings.voice.reply = "always_voice".into();
        settings.voice.say = "brief".into();
        settings.normalize();
        assert_eq!(settings.voice.stt, "whisper-base-en");
        assert_eq!(settings.voice.tts, "os");
        assert_eq!(settings.voice.tts_voice, Some(7));
        assert_eq!(settings.voice.reply, "always_voice");
        assert_eq!(settings.voice.say, "brief");
        settings.voice.reply = "always_text".into();
        settings.normalize();
        assert_eq!(settings.voice.reply, "always_text");
        settings.voice.stt = "supertonic".into(); // a TTS model
        settings.voice.tts = "piper".into();
        settings.voice.tts_voice = Some(40);
        settings.voice.reply = "sometimes".into();
        settings.voice.say = "everything".into();
        settings.voice.os_voice = Some(" ".into());
        settings.normalize();
        assert_eq!(settings.voice, Voice::default());
    }

    #[test]
    fn old_settings_move_off_the_os_voice_once() {
        // A v0.1.0 file: "os" was the default, and there was no voice number.
        let mut old: Settings =
            serde_json::from_str(r#"{"voice":{"tts":"os","reply":"always"}}"#).unwrap();
        old.normalize();
        assert_eq!(old.voice.tts, "supertonic");
        assert_eq!(old.voice.tts_voice, Some(crate::voice::tts::DEFAULT_VOICE));
        assert_eq!(old.voice.reply, "always_voice");
        // After that, choosing the OS voice sticks.
        old.voice.tts = "os".into();
        old.normalize();
        assert_eq!(old.voice.tts, "os");
        // The removed Kokoro option becomes the new default.
        let mut kokoro: Settings = serde_json::from_str(r#"{"voice":{"tts":"kokoro"}}"#).unwrap();
        kokoro.normalize();
        assert_eq!(kokoro.voice.tts, "supertonic");
    }

    #[test]
    fn voice_profile_follows_the_app() {
        let mut profiles = VoiceProfiles::default();
        profiles.default = "casual".into();
        profiles.by_app.insert("OUTLOOK.EXE".into(), "work".into());
        profiles.by_app.insert("slack.exe".into(), "".into());
        assert_eq!(profiles.for_app(Some("outlook.exe")), "work");
        assert_eq!(profiles.for_app(Some("slack.exe")), "casual");
        assert_eq!(profiles.for_app(Some("notepad.exe")), "casual");
        assert_eq!(profiles.for_app(None), "casual");
    }

    #[test]
    fn ui_default_actions_match() {
        let ui = include_str!("../../ui/src/lib/defaults.ts");
        for action in default_actions() {
            for text in [&action.name, &action.prompt, &action.output] {
                assert!(
                    ui.contains(&format!("\"{text}\"")),
                    "defaults.ts is missing {text:?}"
                );
            }
        }
    }

    use super::*;

    #[test]
    fn defaults_match_the_schema() {
        let value = serde_json::to_value(Settings::default()).unwrap();
        assert_eq!(value["version"], 1);
        assert_eq!(value["provider"], Value::Null);
        assert_eq!(value["contextLimit"], 250_000);
        assert_eq!(value["compactionReserveTokens"], Value::Null);
        assert_eq!(value["askBeforeRunning"], false);
        assert_eq!(value["voiceProfiles"]["default"], "casual");
        assert_eq!(value["hotkeys"]["summon"], "Ctrl+Alt+Space");
        assert_eq!(value["hotkeys"]["cycleThinking"], "Ctrl+Alt+T");
        assert_eq!(value["hotkeys"]["actions"][4], "Ctrl+Alt+5");
        assert_eq!(
            value["eyes"],
            json!({
                "hidden": false, "size": "small", "positions": {},
                "theme": "midnight", "eyeColour": "level", "customColour": "#5EF6F0",
                "autoCollapse": true, "collapseSeconds": 30
            })
        );
        assert_eq!(
            value["appearance"],
            json!({
                "hair": "none", "hairColour": "#5B3B2C",
                "mustache": "none", "mustacheColour": null,
                "beard": "none", "beardColour": null,
                "lashes": "none", "lashColour": null,
                "brows": "none", "browColour": null
            })
        );
        assert_eq!(value["voice"]["osVoice"], Value::Null);
        assert_eq!(value["voice"]["listeningPaused"], false);
        assert_eq!(value["updates"], DEFAULT_UPDATES);
        assert_eq!(value["launchAtLogin"], true);
        assert_eq!(value["memory"], json!({ "recall": true, "tidy": true }));
        let names: Vec<_> = value["actions"]
            .as_array()
            .unwrap()
            .iter()
            .map(|a| a["name"].clone())
            .collect();
        assert_eq!(
            names,
            ["Rewrite", "Fix grammar", "Shorter", "Explain", "Do it"]
        );
        assert_eq!(value["actions"][4]["output"], "agent");
        assert_eq!(value["actions"][4]["useThreadContext"], true);
        assert_eq!(value["actions"][0]["useVoice"], true);
    }

    #[test]
    fn missing_fields_take_defaults() {
        let mut settings: Settings = serde_json::from_str(r#"{"askBeforeRunning": true}"#).unwrap();
        settings.normalize();
        assert!(settings.ask_before_running);
        assert_eq!(settings.actions.len(), 5);
        assert_eq!(settings.hotkeys, Hotkeys::default());
        assert_eq!(
            settings.memory,
            Memory::default(),
            "files from before memory"
        );
        let partial: Settings = serde_json::from_str(r#"{"memory": {"tidy": false}}"#).unwrap();
        assert!(partial.memory.recall);
        assert!(!partial.memory.tidy);
    }

    #[test]
    fn hotkeys_from_before_bring_get_its_default() {
        let old = json!({
            "hotkeys": {
                "summon": "F13",
                "actions": ["Ctrl+Alt+1", "Ctrl+Alt+2", "Ctrl+Alt+3", "Ctrl+Alt+4", "Ctrl+Alt+5"],
                "askSelection": "Ctrl+Alt+Q",
                "screenshot": "Ctrl+Alt+S",
                "clear": "Ctrl+Alt+X",
                "cycleThinking": "Ctrl+Alt+T"
            }
        });
        let settings: Settings = serde_json::from_value(old).unwrap();
        assert_eq!(settings.hotkeys.summon, "F13");
        assert_eq!(settings.hotkeys.bring, "Ctrl+Alt+B");
    }

    #[test]
    fn the_removed_guide_setting_loads_and_is_dropped() {
        let mut settings: Settings = serde_json::from_str(
            r#"{"guideFollowsSelection": true, "askBeforeRunning": true, "leaderKey": "F13"}"#,
        )
        .unwrap();
        settings.normalize();
        assert!(settings.ask_before_running);
        assert_eq!(settings.leader_key.as_deref(), Some("F13"));
        let back = serde_json::to_value(&settings).unwrap();
        assert!(back.get("guideFollowsSelection").is_none());
    }

    #[test]
    fn theme_and_eye_colour_bad_values_read_as_the_default() {
        for t in THEMES {
            let mut s: Settings =
                serde_json::from_value(json!({ "eyes": { "theme": t } })).unwrap();
            s.normalize();
            assert_eq!(s.eyes.theme, t);
        }
        for c in EYE_COLOURS {
            let mut s: Settings =
                serde_json::from_value(json!({ "eyes": { "eyeColour": c } })).unwrap();
            s.normalize();
            assert_eq!(s.eyes.eye_colour, c);
        }
        let mut s: Settings = serde_json::from_value(
            json!({ "eyes": { "theme": "neon", "eyeColour": "teal", "customColour": "red" } }),
        )
        .unwrap();
        s.normalize();
        assert_eq!(s.eyes.theme, "midnight");
        assert_eq!(s.eyes.eye_colour, "level");
        assert_eq!(s.eyes.custom_colour, "#5EF6F0");
        // Old files have none of the three: today's look.
        let old: Settings = serde_json::from_value(json!({ "eyes": { "size": "small" } })).unwrap();
        assert_eq!(old.eyes.theme, "midnight");
        assert_eq!(old.eyes.eye_colour, "level");
    }

    #[test]
    fn appearance_is_off_by_default_and_bad_values_read_as_defaults() {
        let d = Settings::default().appearance;
        assert_eq!(d, Appearance::default());
        assert_eq!(
            (d.hair.as_str(), d.mustache.as_str(), d.beard.as_str()),
            ("none", "none", "none")
        );
        assert_eq!((d.lashes.as_str(), d.brows.as_str()), ("none", "none"));
        assert_eq!(d.hair_colour, DEFAULT_HAIR_COLOUR);
        assert_eq!(d.mustache_colour, None);
        for (key, known) in [
            ("hair", &HAIRS[..]),
            ("mustache", &MUSTACHES[..]),
            ("beard", &BEARDS[..]),
            ("lashes", &LASHES[..]),
            ("brows", &BROWS[..]),
        ] {
            for v in known {
                let mut s: Settings =
                    serde_json::from_value(json!({ "appearance": { key: v } })).unwrap();
                s.normalize();
                let back = serde_json::to_value(&s).unwrap();
                assert_eq!(back["appearance"][key], json!(v), "{key}");
            }
        }
        let mut s: Settings = serde_json::from_value(json!({ "appearance": {
            "hair": "mullet", "mustache": "fu", "beard": "pirate", "lashes": "glam", "brows": "bushy",
            "hairColour": "brown", "mustacheColour": "#abcdef", "beardColour": "#12",
            "browColour": "#00ff00"
        } }))
        .unwrap();
        s.normalize();
        let a = &s.appearance;
        assert_eq!(
            [&a.hair, &a.mustache, &a.beard, &a.lashes, &a.brows],
            ["none"; 5]
        );
        assert_eq!(a.hair_colour, DEFAULT_HAIR_COLOUR);
        assert_eq!(a.mustache_colour.as_deref(), Some("#ABCDEF"));
        assert_eq!(a.beard_colour, None);
        assert_eq!(a.lash_colour, None);
        assert_eq!(a.brow_colour.as_deref(), Some("#00FF00"));
    }

    #[test]
    fn custom_colour_is_checked_and_upper_cased() {
        for (given, want) in [
            ("#ff8800", "#FF8800"),
            ("#FF8800", "#FF8800"),
            ("#f80", "#5EF6F0"),
            ("ff8800", "#5EF6F0"),
            ("#gg8800", "#5EF6F0"),
            ("#ff88001", "#5EF6F0"),
            ("", "#5EF6F0"),
            ("#é12345", "#5EF6F0"),
        ] {
            let mut s: Settings =
                serde_json::from_value(json!({ "eyes": { "customColour": given } })).unwrap();
            s.normalize();
            assert_eq!(s.eyes.custom_colour, want, "{given}");
        }
    }

    #[test]
    fn collapse_seconds_out_of_range_read_as_the_default() {
        for (seconds, want) in [
            (0, 30),
            (4, 30),
            (5, 5),
            (180, 180),
            (1800, 1800),
            (1801, 30),
        ] {
            let mut settings: Settings =
                serde_json::from_value(json!({ "eyes": { "collapseSeconds": seconds } })).unwrap();
            settings.normalize();
            assert_eq!(settings.eyes.collapse_seconds, want, "{seconds}");
        }
        // Hand edits the type can't hold read as the default too, and keep the rest of the file.
        for seconds in [
            json!(70000),
            json!(-1),
            json!(30.5),
            json!("60"),
            Value::Null,
        ] {
            let settings: Settings = serde_json::from_value(
                json!({ "eyes": { "size": "large", "collapseSeconds": seconds } }),
            )
            .unwrap();
            assert_eq!(settings.eyes.collapse_seconds, 30, "{seconds}");
            assert_eq!(settings.eyes.size, "large");
        }
        let old: Settings = serde_json::from_value(json!({ "eyes": { "size": "small" } })).unwrap();
        assert!(old.eyes.auto_collapse);
        assert_eq!(old.eyes.collapse_seconds, 30);
    }

    #[test]
    fn unknown_fields_are_preserved() {
        let input = json!({
            "futureFlag": { "a": 1 },
            "hotkeys": { "summon": "F13", "futureKey": "Ctrl+Alt+P" },
            "eyes": { "hidden": true, "positions": { "sig": { "x": 1.0, "y": 2.0 } }, "size": "big" },
        });
        let settings: Settings = serde_json::from_value(input).unwrap();
        assert_eq!(settings.hotkeys.summon, "F13");
        let back = serde_json::to_value(&settings).unwrap();
        assert_eq!(back["futureFlag"], json!({ "a": 1 }));
        assert_eq!(back["hotkeys"]["futureKey"], "Ctrl+Alt+P");
        assert_eq!(back["eyes"]["size"], "big");
        assert_eq!(
            back["eyes"]["positions"]["sig"],
            json!({ "x": 1.0, "y": 2.0 })
        );
    }

    #[test]
    fn normalize_pads_actions() {
        let mut settings = Settings::default();
        settings.actions.truncate(2);
        settings.hotkeys.actions = vec!["F1".into()];
        settings.normalize();
        assert_eq!(settings.actions.len(), 5);
        assert_eq!(settings.actions[4].name, "Do it");
        assert_eq!(
            settings.hotkeys.actions,
            ["F1", "Ctrl+Alt+2", "Ctrl+Alt+3", "Ctrl+Alt+4", "Ctrl+Alt+5"]
        );
    }

    #[test]
    fn save_then_load_round_trips() {
        let dir = tempfile::tempdir().unwrap();
        let mut settings = Settings::default();
        settings.provider = Some(json!({ "kind": "catalog", "id": "anthropic" }));
        settings.main = Some(ModelChoice {
            id: "m".into(),
            thinking: "high".into(),
            extra: Extra::new(),
        });
        settings.extra.insert("other".into(), json!(true));
        save(dir.path(), &settings).unwrap();
        assert!(!dir.path().join("settings.json.tmp").exists());
        assert_eq!(load(dir.path()), settings);
    }

    #[test]
    fn missing_file_gives_defaults_and_bad_file_is_moved_aside() {
        let dir = tempfile::tempdir().unwrap();
        assert_eq!(load(dir.path()), Settings::default());
        fs::write(path(dir.path()), "{ not json").unwrap();
        assert_eq!(load(dir.path()), Settings::default());
        assert!(dir.path().join("settings.json.bad").exists());
    }

    #[test]
    fn search_normalizes() {
        let mut s = Settings::default();
        assert_eq!(s.search.provider, "off");
        assert_eq!(s.search.searxng_url, "http://localhost:8080");
        s.search.provider = "Tavily".into();
        s.search.searxng_url = " https://searx.example/ ".into();
        s.normalize();
        assert_eq!(s.search.provider, "tavily");
        assert_eq!(s.search.searxng_url, "https://searx.example/");
        s.search.provider = "bing".into();
        s.normalize();
        assert_eq!(s.search.provider, "off");
        for bad in [
            "",
            "ftp://host",
            "localhost:8080",
            "http://",
            "javascript:alert(1)",
            "http://a b",
        ] {
            s.search.searxng_url = bad.into();
            s.normalize();
            assert_eq!(s.search.searxng_url, "http://localhost:8080", "{bad}");
        }
        s.search.searxng_url = "http://192.168.1.5:8888".into();
        s.normalize();
        assert_eq!(s.search.searxng_url, "http://192.168.1.5:8888");
    }

    #[test]
    fn search_reads_camel_case_and_keeps_unknown_fields() {
        let s: Settings = serde_json::from_str(
            r#"{ "search": { "provider": "exa", "searxngUrl": "http://x:1", "future": 1 } }"#,
        )
        .unwrap();
        assert_eq!(s.search.provider, "exa");
        assert_eq!(s.search.searxng_url, "http://x:1");
        let back = serde_json::to_value(&s).unwrap();
        assert_eq!(back["search"]["searxngUrl"], "http://x:1");
        assert_eq!(back["search"]["future"], 1);
    }

    #[test]
    fn upgrade_picks_brave_only_without_search_and_with_a_key() {
        let mut s = Settings::default();
        upgrade_search(&mut s, false, || true);
        assert_eq!(s.search.provider, "brave");
        let mut s = Settings::default();
        upgrade_search(&mut s, false, || false);
        assert_eq!(s.search.provider, "off");
        // A file that has `search` is left alone, and the key isn't even looked up.
        let mut s = Settings::default();
        s.search.provider = "searxng".into();
        upgrade_search(&mut s, true, || panic!("must not read the key"));
        assert_eq!(s.search.provider, "searxng");
    }

    #[test]
    fn configure_carries_search_and_the_given_key() {
        let mut settings = Settings::default();
        settings.provider = Some(json!({ "kind": "catalog", "id": "openai" }));
        settings.main = Some(ModelChoice {
            id: "gpt".into(),
            thinking: "medium".into(),
            extra: Extra::new(),
        });
        settings.search.provider = "tavily".into();
        let message = settings
            .configure_command(Path::new("/d"), None, Some("tvly"))
            .unwrap();
        assert_eq!(
            message["search"],
            json!({ "provider": "tavily", "searxngUrl": "http://localhost:8080" })
        );
        assert_eq!(message["searchApiKey"], "tvly");
        let before = settings.clone();
        settings.search.searxng_url = "http://192.168.1.5:8888".into();
        assert!(engine_relevant_changed(&before, &settings));
    }

    #[test]
    fn configure_needs_provider_and_main() {
        let mut settings = Settings::default();
        assert!(settings
            .configure_command(Path::new("/d"), Some("k"), None)
            .is_none());
        settings.provider = Some(json!({ "kind": "catalog", "id": "openai" }));
        assert!(settings
            .configure_command(Path::new("/d"), Some("k"), None)
            .is_none());
        settings.main = Some(ModelChoice {
            id: "gpt".into(),
            thinking: "medium".into(),
            extra: Extra::new(),
        });
        settings.compaction_reserve_tokens = Some(20000);
        let message = settings
            .configure_command(Path::new("/d"), Some("k"), Some("s"))
            .unwrap();
        assert_eq!(message["searchApiKey"], "s");
        assert!(settings
            .configure_command(Path::new("/d"), Some("k"), None)
            .unwrap()
            .get("searchApiKey")
            .is_none());
        assert_eq!(message["type"], "configure");
        assert_eq!(message["provider"]["id"], "openai");
        assert_eq!(
            message["main"],
            json!({ "id": "gpt", "thinking": "medium" })
        );
        assert_eq!(message["apiKey"], "k");
        assert_eq!(message["compactionReserveTokens"], 20000);
        assert_eq!(message["contextLimit"], 250_000);
        assert!(message.get("quick").is_none());
        assert_eq!(message["defaultVoiceProfile"], "casual");
        assert_eq!(message["memoryRecall"], true);
        assert_eq!(message["memoryTidy"], true);
        settings.memory.recall = false;
        let off = settings
            .configure_command(Path::new("/d"), None, None)
            .unwrap();
        assert_eq!(off["memoryRecall"], false);
    }

    #[test]
    fn relevance_checks() {
        let old = Settings::default();
        let mut new = old.clone();
        new.eyes.hidden = true;
        new.provider = Some(json!({ "kind": "catalog", "id": "x" }));
        assert!(
            !engine_relevant_changed(&old, &new),
            "no main model yet: nothing to configure either way"
        );
        new.main = Some(ModelChoice {
            id: "m".into(),
            thinking: "low".into(),
            extra: Extra::new(),
        });
        assert!(engine_relevant_changed(&old, &new));
        assert!(!hotkeys_changed(&old, &new));
        new.leader_key = Some("F13".into());
        assert!(hotkeys_changed(&old, &new));
    }

    fn touched() -> Settings {
        let mut s = Settings::default();
        s.provider = Some(json!({ "id": "x" }));
        s.main = Some(ModelChoice {
            id: "m".into(),
            thinking: "high".into(),
            extra: Extra::new(),
        });
        s.quick = Some(ModelChoice {
            id: "q".into(),
            thinking: "low".into(),
            extra: Extra::new(),
        });
        s.context_limit = 20_000;
        s.compaction_reserve_tokens = Some(5000);
        s.assistant_style = "dry".into();
        s.ask_before_running = true;
        s.always_allow = vec!["a".into()];
        s.search.provider = "brave".into();
        s.voice.say = "full".into();
        s.voice.input_device = Some("mic".into());
        s.voice.extra.insert("future".into(), json!(1));
        s.memory.recall = false;
        s.voice_profiles.default = "formal".into();
        s.actions.clear();
        s.hotkeys.summon = "Ctrl+K".into();
        s.leader_key = Some("F13".into());
        s.eyes.size = "large".into();
        s.eyes.eye_colour = "pink".into();
        s.appearance.hair = "bob".into();
        s.appearance.beard_colour = Some("#112233".into());
        s.eyes
            .positions
            .insert("sig".into(), Point { x: 1.0, y: 2.0 });
        s.launch_at_login = false;
        s.updates = "notify".into();
        s.extra.insert("future".into(), json!("kept"));
        s
    }

    #[test]
    fn reset_page_changes_only_that_page() {
        let t = touched();
        let d = Settings::default();
        let r = |scope| reset(&t, scope).unwrap();

        let s = r("model");
        assert_eq!(
            (
                s.main.as_ref().unwrap().id.as_str(),
                s.main.as_ref().unwrap().thinking.as_str()
            ),
            ("m", "medium")
        );
        assert_eq!(s.quick.as_ref().unwrap().id, "q");
        assert_eq!(s.quick.as_ref().unwrap().thinking, "off");
        assert_eq!(s.provider, t.provider);
        assert_eq!(s.context_limit, 20_000);

        let s = r("conversation");
        assert_eq!(
            (s.context_limit, s.compaction_reserve_tokens),
            (d.context_limit, None)
        );
        assert_eq!(s.assistant_style, "");
        assert!(s.ask_before_running);

        let s = r("tools");
        assert!(!s.ask_before_running && s.always_allow.is_empty());
        assert_eq!(s.search, d.search);
        assert_eq!(s.assistant_style, "dry");

        let s = r("speech");
        assert_eq!(s.voice.say, d.voice.say);
        assert_eq!(s.voice.input_device, None);
        assert_eq!(s.voice.extra.get("future"), Some(&json!(1)));
        assert!(!s.memory.recall);

        let s = r("memory");
        assert!(s.memory.recall);
        assert_eq!(s.voice_profiles.default, "formal");
        assert_eq!(s.voice.say, "full");

        let s = r("actions");
        assert_eq!(s.actions, d.actions);
        assert_eq!(s.hotkeys.summon, "Ctrl+K");

        let s = r("keys");
        assert_eq!(s.hotkeys, d.hotkeys);
        assert_eq!(s.leader_key, None);
        assert!(s.actions.is_empty());

        let s = r("eyes");
        assert_eq!(s.eyes.size, d.eyes.size);
        assert_eq!(s.eyes.positions.len(), 1);
        assert_eq!(s.eyes.eye_colour, "pink");
        assert_eq!(s.appearance.hair, "bob");
        assert_eq!(s.leader_key.as_deref(), Some("F13"));

        let s = r("appearance");
        assert_eq!(s.appearance, d.appearance);
        assert_eq!(s.eyes.eye_colour, d.eyes.eye_colour);
        assert_eq!(s.eyes.size, "large");
        assert_eq!(s.eyes.positions.len(), 1);

        let s = r("app");
        assert!(s.launch_at_login);
        assert_eq!(s.updates, d.updates);
        assert_eq!(s.eyes.size, "large");

        for scope in RESET_SCOPES {
            assert_eq!(
                r(scope).extra.get("future"),
                Some(&json!("kept")),
                "{scope}"
            );
            assert_eq!(r(scope).provider, t.provider, "{scope}");
            assert_eq!(r(scope).main.unwrap().id, "m", "{scope}");
            assert_eq!(r(scope).quick.unwrap().id, "q", "{scope}");
        }
    }

    #[test]
    fn reset_all_keeps_only_provider_and_models() {
        let s = reset(&touched(), "all").unwrap();
        let mut expect = Settings::default();
        expect.provider = s.provider.clone();
        expect.main = Some(ModelChoice {
            id: "m".into(),
            thinking: "medium".into(),
            extra: Extra::new(),
        });
        expect.quick = Some(ModelChoice {
            id: "q".into(),
            thinking: "off".into(),
            extra: Extra::new(),
        });
        expect.extra.insert("future".into(), json!("kept"));
        expect.voice.extra.insert("future".into(), json!(1));
        assert_eq!(s, expect);
        assert!(s.eyes.positions.is_empty());
    }

    #[test]
    fn reset_unknown_scope_errors() {
        assert!(reset(&Settings::default(), "nope").is_err());
    }
}
