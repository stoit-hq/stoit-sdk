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
