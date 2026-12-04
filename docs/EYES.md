# The eyes

The eyes show what Winku is doing. They turn teal while you talk, amber while the model thinks, lavender while it answers, and lime while it draws a visual. They close into happy arcs when a reply lands, and slowly fall asleep when nothing has happened for a while.

<p align="center">
  <img src="media/eyes.png" alt="The main eye states: idle, listening, thinking, speaking, happy, hearts, sad, surprised, pondering, error, cleared, sleeping and drawing. More moods are described below." width="720">
</p>

- **Context.** The lids droop a little as the conversation fills the model's context, so you can tell when it's time to clear it.
- **Thinking level.** At rest, the colour shows how hard the model thinks: pale mint when off, through cyan, to indigo at the most. `Ctrl+Alt+T` changes it, and the eyes hop when it goes up.
- **The dot field.** Behind the eyes, a grid of dots lights up with what Winku is doing: rings while you talk, specks drifting off while it thinks, a voice meter while it speaks.
- **Following.** While awake and at rest or listening, the eyes look toward your pointer, wherever it is on screen.
- **Tickles.** Rub the pointer quickly back and forth over the eyes and they giggle into happy arcs; the third tickle in a row is hearts. Asleep, a tickle wakes them with a start.
- **Dropping files.** Hold a file over Winku and the eyes go wide; drop it and they look pleased.
- **Quiet.** The eyes never start a conversation. They only speak up for an error or a scheduled task you asked for.

- **More moods.** Besides happy, hearts, sad, surprised and pondering, the model can show curious, confused, proud, excited, annoyed, embarrassed, bored and a wink, by ending a reply with the matching hidden mood tag. The everyday feelings are there too: angry, scared, disgusted, sorry, grateful, calm, laughing, amazed, determined, nervous, sympathetic, disappointed, frustrated, dizzy and sleepy. After a really hard mouse shake the relieved look sweats, and the drop gets wiped away.
- **Alive at rest.** With the bar hidden the eyes still blink or glance now and then, make a small face about once a minute, follow the pointer, and on Windows glance at the text box you type in. There is no switch for it; the OS "reduce motion" setting keeps them still.
- **Appearance.** For a cuter pet, Settings > Appearance dresses the pill up. Its Hair page has head hair (a tuft, bangs, a bun, curls, spikes, a swept quiff, side bangs, a bob, long straight hair, long waves, a ponytail or pigtails), a mustache (classic, handlebar, pencil or walrus) and a beard (stubble, goatee, chinstrap or full); its Eyes page has the eye colour, eyelashes (feminine or masculine) and eyebrows (soft, natural, thick or arched); its Face page keeps room for the face's shape, nose and mouth, which come later. Every part is off by default and has its own colour; the mustache and beard follow the hair colour unless given their own. The lashes close with every blink; the eyebrows follow each eye's slant, tilt and lid level without squashing during blinks; the hair sits on top of the pill and may rise well above it, bangs fall to just above the brows, and the long styles frame the pill, falling down its sides and past its bottom; the mustache sits under the eyes and the beard hugs the pill's lower curve. None adds any animation of its own.

You can make them Small, Medium or Large, or hide them, in Settings > Eyes.

## Trigger map

Every look the eyes can show: what it means, what sets it off, how long it stays, and what comes before and after. *Tag* means the model's hidden `<mood:…>` tag at the end of a reply; *fallback* means the app's own rule when a reply has no tag. The dev gallery (`bun run ui:dev`, then `http://localhost:5173/eyes.html`) has a sequence player that plays each row live with the real controller, and a shake slider. The code is `app/ui/src/lib/eyes/controller.svelte.ts` (when) and `look.ts` (how it looks).

### Who wins

1. **Sleeping** beats everything; any touch wakes the eyes.
2. **A one-off look**: a mood after a reply, or an event's flash (cleared, determined, waking up, a micro-face).
3. **Waiting on you**: nervous for a permission prompt.
4. **Activity**: listening, thinking, speaking, drawing, error.
5. **Held**: embarrassed while you drag the pill.
6. **The shake** and what follows it (Confusion).
7. **Hover**, then **idle**.

A new activity clears any mood, so activity beats moods in practice. A look flashed in the middle of a run (determined) stays through the run's own switches between thinking and speaking. Nothing cuts a mood short except a new activity, a new reply or an error: travelling and arriving, micro-faces and the wake-up blink wait until no mood is showing.

### Activity

| Look | Means | Trigger | Shows | Before → after |
|---|---|---|---|---|
| Listening | hearing you | push-to-talk starts | while you talk | idle → thinking (words sent) or idle |
| Thinking | the model is thinking, or a tool runs | a message sent, a scheduled run, an action, a tool, compaction (with a yawn) | while it lasts | listening/idle → speaking or drawing |
| Speaking | the reply is streaming or being read aloud | text arrives, speech plays | while it lasts | thinking → a mood |
| Drawing | writing a visual | the `show` tool | while it draws | half blink in, half blink out → thinking |
| Error | something failed | an engine error, a failed action, a voice error | about 3 s | any → sorry (2.6 s) → idle |

### Moods after a reply

| Look | Means | Trigger | Shows | Before → after |
|---|---|---|---|---|
| Happy | it went fine | no tag (fallback), or tag `happy` | 2 s | speaking → idle |
| Proud (with a bounce) | a long job done well | a run of 6+ tool steps or 1+ minute that would end happy | 2.2 s | thinking/speaking → idle |
| Hearts | warm thanks | you said thanks, no tag (at most every 15 min) | 2.6 s | speaking → idle |
| Grateful | thanks received | you said thanks while hearts is cooling down, or tag | 2.4 s | speaking → idle |
| Sympathetic | caring | you wrote something sad and the model gave no tag, or tag | 2.8 s | speaking → idle |
| Sorry | apologising | the reply opens with an apology or a tool failed (no tag), or tag; also after an error | 2.6 s | speaking or error → idle |
| Sad, surprised, pondering (`thinking`), curious, confused, excited, annoyed, embarrassed, bored, wink, angry, scared, disgusted, calm, laughing, amazed, determined, nervous, disappointed, frustrated, dizzy, sleepy | as named | tag only | 1.5–2.8 s | speaking → idle |
| (nothing) | no reaction | tag `neutral` | — | speaking → idle |

### Events

| Look | Means | Trigger | Shows | Before → after |
|---|---|---|---|---|
| Nervous | waiting for your OK on something risky | a permission prompt opens (`permissionAsked`) | until every open prompt is answered, or the run ends | thinking → thinking |
| Determined | digging in on a long run | a run passes 20 tool steps or 2 minutes | 1.8 s, once per run | thinking → thinking |
| Cleared | fresh start | clear the context, or a new thread | wipe blink, then 1.6 s | any → idle |
| Noted | saved to memory | `memory_save` | one small blink | — |
| Surprised, then happy | off to the pointer, and there | Bring Winku here | for the trip, then 1.1 s | idle → idle |
| Embarrassed (blush) | being picked up | dragging the pill | while held | idle → idle |
| Sleepy (with a yawn) | tired | late at night (23:00–05:00) or 3 h into a session, now and then (at most every 20 min), in place of a micro-face; stacks on the context lids | 2.8 s | idle → idle |
| Sleeping | asleep: crescents in the resting colour, slow breathing, "z z z" drifting up | idle 10 min | until woken | idle → surprised blink |
| Surprised blink | waking up | any touch while asleep | 0.6 s | sleeping → idle |
| Curious, squint, double blink | idle micro-faces | about once a minute | about 1 s | idle → idle |
| Hover | you rest the pointer on the pill | hover for 0.25 s | while it rests there | idle → idle |
| Lids lower | context is filling up | context past 20% | while it lasts, under every look | — |

### The shake (Confusion)

Both eyes are always the same size and move together, like a head being jostled. Only real shakes count (see `pressure.ts`); the looks follow the pressure level.

| Look | Means | Trigger | Shows | Before → after |
|---|---|---|---|---|
| Rattled | startled by the jostling: a little wider, jiggling side to side | pressure 0.15–0.4 | while it holds | idle → reeling, or drains to idle |
| Reeling | holding on: lids squeezed, inner brows up, gaze circling | pressure 0.4–0.7 | while it holds | rattled → overloaded, or a puff |
| Overloaded | too much: spiral eyes spinning, steam above | pressure over 0.7 | while it holds | reeling → a big puff |
| Dazed | the spirals slow and fade after a shake-off blink | a puff from a big build-up (peak 0.7+) | 1 s | overloaded → relieved with sweat |
| Relieved + sweat | phew: half-closed, the drop wiped away | after dazed | 2 s | dazed → idle |
| Relieved | phew | a puff from a medium build-up (peak 0.35–0.7) | 1 s | reeling → idle |
| (nothing) | a small build-up just drains | peak under 0.35 | — | rattled → idle |

There is no switch for it. Reduced motion never builds pressure.
