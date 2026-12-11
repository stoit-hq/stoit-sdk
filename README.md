# STOIT SDK

Build a tool that works on its own **and** plugs into [STOIT](https://github.com/jarridxjackson).

Every STOIT tool solves one painful problem. People can use it by itself. When it's opened from STOIT, it gets the task at hand ("Get dressed, 7:30–7:45, before *Client pitch at 9:00*"), does its job, and sends the result back. STOIT then marks the task done, ideally beating the clock.

This SDK is the whole contract: one file, no dependencies, MIT licensed.

```html
<script src="stoit-sdk.js"></script>
<script>
  const ctx = Stoit.context();        // the task from STOIT, or null when used on its own
  if (ctx) showBanner(`For: ${ctx.task.title}`);
  // …your tool does its thing…
  Stoit.complete({ summary: 'Navy blazer + white sneakers', data: { outfitId: 12 } });
</script>
```

## How it fits together

```
 STOIT (a task)                         Your tool (e.g. AI Stylist)
 ─────────────                          ───────────────────────────
 "Get dressed" timeblock
   │  Stoit.matches(manifest, task) ≥ 0.5 → "Tools for this: 👗 AI Stylist"
   │  Stoit.launchUrl(manifest, task, { event, returnTo })
   └────────── https://you.github.io/ai-stylist/#stoit=… ──────────▶  Stoit.context()
                                                                        …pick an outfit…
   ◀──────── postMessage (popup/iframe) or #stoit-result=… (same tab) ── Stoit.complete(result)
 Stoit.listen() / Stoit.readResult()
   → task done, result saved on the task
```

## 1. Describe your tool: `stoit.json`

Put this at the root of your published app. `Stoit.validateManifest()` checks it; [`schema/stoit.schema.json`](schema/stoit.schema.json) gives editors autocomplete.

```json
{
  "stoit": "1",
  "id": "ai-stylist",
  "name": "AI Stylist",
  "icon": "👗",
  "tagline": "Know what to wear in ten seconds, for whatever is on your calendar.",
  "url": "https://you.github.io/ai-stylist/",
  "pitch": {
    "villain": { "name": "The Closet Standoff", "emoji": "🧥", "scene": "Twenty minutes staring at a full closet with nothing to wear." },
    "whys": ["…", "…", "…", "…", "…"],
    "save": { "hours": 5, "money": 40, "basis": "10 minutes a day of deciding, and fewer impulse buys" },
    "howTo": ["Snap each outfit once", "Open it when it's time to get dressed"]
  },
  "helpsWith": { "types": ["timeblock", "habit"], "keywords": ["dress", "outfit", "wear"] },
  "inputs": ["task", "event"],
  "outputs": [{ "type": "choice", "label": "Outfit" }],
  "privacy": "Photos stay on your device."
}
```

The `pitch` is the same story STOIT's Sto showcase tells: **the villain** (the painful problem), **five whys**, **what it saves** each month and **how to use it best**. Write it once and it becomes your README, your store listing and your promo.

| Field | Required | What it's for |
|---|---|---|
| `stoit` | ✔ | Spec version, `"1"`. |
| `id` | ✔ | Stable id: lowercase letters, digits and dashes. |
| `name`, `tagline` | ✔ | What it is, and the painful problem in one line. |
| `url` | to be opened | Where it's published (https). |
| `pitch.villain` | ✔ | `name` and `scene`: the painful problem. |
| `pitch.whys` | ✔ | Exactly five reasons, each a level deeper. Strings or `{ "q", "a" }`. |
| `pitch.save` | ✔ | `hours` and/or `money` saved per month, plus `basis` (how you worked it out). |
| `pitch.howTo`, `pitch.bestFor` | advised | How to use it best, and who it's for. |
| `helpsWith` | advised | Task `types` and `keywords` STOIT uses to suggest the tool. |
| `inputs`, `outputs` | optional | What the tool uses (`task`, `event`, `steps`, `notes`, `location`, `weather`) and returns. |
| `privacy` | advised | Where people's data is kept. |

## 2. In your tool

| Call | Does |
|---|---|
| `Stoit.context()` | The launch context `{ task, event, notes, session, returnTo, from }`, or `null` when opened on its own. |
| `Stoit.connected()` | `true` when opened from STOIT. |
| `Stoit.complete(result)` | Sends `{ summary, data?, link?, minutes?, done? }` back. Returns `'message'`, `'redirect'` or `'none'` (standalone). |
| `Stoit.progress(update)` | Optional progress while the tool is open in a popup or iframe. |

`task` is `{ id, title, type, start, end, minutes, steps[], tags[] }`. `event` (optional) is the calendar event the task leads up to: `{ title, start, end, location, notes }`.

## 3. In STOIT (or any platform that opens tools)

| Call | Does |
|---|---|
| `Stoit.validateManifest(json)` | `{ ok, errors, warnings, manifest }`, with a cleaned manifest. |
| `Stoit.matches(manifest, task)` | 0–1 fit score from keywords and task type. Suggest at ≥ 0.5. |
| `Stoit.launchUrl(manifest, task, { event, notes, returnTo, session })` | The URL to open (new tab, popup or iframe). |
| `Stoit.listen(fn, { origins, sessions })` | Receives results from popups or iframes. Returns an unsubscribe function. |
| `Stoit.readResult(location)` | Reads a result that came back by redirect. |

## 4. Voice: wake words and a call with your twin

`stoit-voice.js` gives every app the same hands-free start: say the wake word while the app is open and a call with your twin begins. Each person has their own twin; the app supplies the `ask` function that answers.

| Wake word | Default in |
|---|---|
| Hey twin | Every app, unless it sets its own |
| Hey STOIT | STOIT |
| Yo twin, Ay twin | Pick in settings |
| Custom ("Hey Jar") | Pick in settings |

```html
<script src="stoit-voice.js"></script>
<script>
  const choice = StoitVoice.loadChoice(localStorage, 'hey-twin');  // their pick, or this app's default
  const wake = StoitVoice.createWake({ phrase: choice, onWake: ({ rest }) => call(rest) });
  // Turn it on from a tap the first time, so the browser can ask for the mic:
  onToggle(() => { StoitVoice.saveChoice(localStorage, { ...choice, on: true }); wake.start(); });
  if (choice.on) wake.start();                                     // later visits start on their own

  function call(first) {
    StoitVoice.createCall({
      first,                                                       // "Yo twin, what's next?" → answers "what's next"
      ask: async (text, history) => myTwin(text, history),         // your twin's reply, as text
      onLine: ({ who, text }) => show(who, text),
      onEnd: () => wake.resume(),
    }).start();
  }
</script>
```

In a bundled app: `import StoitVoice from 'stoit-sdk/voice'` (types included).

| Call | Does |
|---|---|
| `StoitVoice.WAKE_WORDS` | The presets: `hey-twin`, `yo-twin`, `ay-twin`, `hey-stoit`. |
| `loadChoice(storage, appDefault)` / `saveChoice(storage, choice)` | The person's pick `{ on, id, custom }`. Off until they turn it on. |
| `parseWakeCommand(text)` | "wake word yo twin", "wake word off", "wake word hey jar". |
| `createWake({ phrase, onWake, onState })` | Listens for the phrase. `start`, `stop`, `pause`, `resume`, `setPhrase`. |
| `createCall({ ask, first, onLine, onState, onEnd })` | Greets or answers `first`, then listen → ask → speak, until "bye", silence or `end()`. |
| `matchWake(text, phrase)` | `{ heard, rest }` or `null`. Knows how speech-to-text writes each preset ("stow it" = STOIT). |

**How it listens.** The browser's speech recognition (Web Speech API), only while the page is open and visible. It pauses during a call and while the page is hidden, and stops for good if the mic is denied until the person taps to try again. The browser's speech service processes the audio (Google in Chrome, Apple in Safari), so tell people that where you turn it on. Firefox has no speech recognition: `onState('unsupported')`.

**Limits.** Works best in Chrome and Edge. Safari may need a tap after opening the page. Android Chrome may play a sound each time listening restarts. Nothing listens when the app is closed: that needs a native app.

## Privacy and security

- **The task travels in the URL `#fragment`.** Browsers never send the fragment to servers, so a tool's host never sees what you're working on.
- **Results go only to STOIT's origin.** `complete()` posts to the origin of `returnTo`, never `*`. `listen()` ignores messages from origins you didn't list, and from sessions you didn't open.
- **Everything is trimmed and size-capped** (16 KB payloads, short strings). A `returnTo` or `link` that isn't an http(s) address is dropped.
- **Tools should keep people's data on their device** unless they say otherwise in `privacy`.

## Develop

```sh
npm test   # Node 18+
```

## License

MIT
