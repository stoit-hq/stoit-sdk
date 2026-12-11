/*!
 * STOIT Voice v1: wake words ("Hey twin", "Yo twin", "Hey STOIT") and a hands-free call with your twin.
 * https://github.com/jarridxjackson/stoit-sdk · MIT License
 *
 * One file, no dependencies. Works as a <script> (window.StoitVoice) or a CommonJS module.
 * Every app uses the same file, so every app answers to the same wake words.
 *
 *   const choice = StoitVoice.loadChoice(localStorage, 'hey-twin');   // the person's pick, or the app default
 *   const wake = StoitVoice.createWake({
 *     phrase: choice,
 *     onWake: ({ rest }) => startCall(rest),                          // rest = what they said after the wake word
 *     onState: (s) => showDot(s),                                     // 'listening' | 'paused' | 'blocked' | ...
 *   });
 *   wake.start();                                                     // call from a tap the first time (mic permission)
 *
 *   function startCall(first) {
 *     const call = StoitVoice.createCall({
 *       first,
 *       ask: async (text, history) => (await fetch('/api/twin', { ... })).reply,
 *       onLine: (line) => render(line),                               // { who: 'you' | 'twin', text }
 *       onEnd: () => wake.resume(),
 *     });
 *     call.start();
 *   }
 *
 * Listening uses the browser's speech recognition (Web Speech API). It runs only while the page is open
 * and visible, and stops while a call is on. The browser's speech service processes the audio.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.StoitVoice = api;
})(typeof window !== 'undefined' ? window : globalThis, function () {
  'use strict';

  const VERSION = 1;
  const STORAGE_KEY = 'stoit-wake-v1';

  // ------------------------------------------------------------------ wake words
  // Each preset lists the ways speech-to-text tends to write it. `startOnly` greetings are common words
  // ("a"), so they only count at the start of what was heard.
  const WAKE_WORDS = [
    { id: 'hey-twin', label: 'Hey twin', greet: ['hey', 'hay', 'hi', 'heh'], names: [['twin'], ['twins'], ['tween'], ['twinn']] },
    { id: 'yo-twin', label: 'Yo twin', greet: ['yo', 'yoh', 'yow', 'you'], names: [['twin'], ['twins'], ['tween'], ['twinn']] },
    { id: 'ay-twin', label: 'Ay twin', greet: ['ay', 'aye', 'ayy', 'ayo', 'ey', 'eh', 'a'], startOnly: ['a', 'eh'], names: [['twin'], ['twins'], ['tween'], ['twinn']] },
    {
      id: 'hey-stoit', label: 'Hey STOIT', greet: ['hey', 'hay', 'hi', 'heh', 'okay', 'ok'],
      names: [['stoit'], ['stowit'], ['stow', 'it'], ['stowe', 'it'], ['stoe', 'it'], ['sto', 'it'], ['stow', 'wit'], ['stoic'], ['stoik'], ['stoyt'], ['stoet']],
    },
  ];

  const norm = (s) => String(s == null ? '' : s).toLowerCase().replace(/[’‘`]/g, "'").replace(/[^a-z0-9' ]+/g, ' ').replace(/\s+/g, ' ').trim();
  const toks = (s) => (norm(s).match(/[a-z0-9']+/g) || []).map((t) => t.replace(/^'+|'+$/g, '')).filter(Boolean);

  /* A custom phrase the person typed ("Hey Jar", "Wake up"): first word is the greeting, the rest is the name.
     One word ("Jarvis") has no greeting and matches on its own. */
  function customSpec(text) {
    const t = toks(text).slice(0, 4);
    if (!t.length) return null;
    const label = String(text).trim().replace(/\s+/g, ' ').slice(0, 40);
    if (t.length === 1) return { id: 'custom', label, greet: [], names: [[t[0]]] };
    return { id: 'custom', label, greet: [t[0]], names: [t.slice(1)] };
  }

  /* Turns whatever the app has (a preset id, a choice object, a custom phrase, a spec) into a spec. */
  function toSpec(phrase) {
    if (!phrase) return WAKE_WORDS[0];
    if (typeof phrase === 'object' && Array.isArray(phrase.names)) return phrase;
    if (typeof phrase === 'object') {
      if (phrase.id === 'custom') return customSpec(phrase.custom) || WAKE_WORDS[0];
      return WAKE_WORDS.find((w) => w.id === phrase.id) || WAKE_WORDS[0];
    }
    return WAKE_WORDS.find((w) => w.id === phrase) || customSpec(phrase) || WAKE_WORDS[0];
  }

  /*
   * Looks for the wake word in a transcript. Returns { id, label, heard, rest } or null.
   * `rest` is what came after it ("Yo twin, what's next?" → "what's next"), so the call can start there.
   */
  function matchWake(transcript, phrase) {
    const spec = toSpec(phrase);
    const t = toks(transcript);
    if (!t.length) return null;
    const greet = spec.greet || [];
    const startOnly = spec.startOnly || [];
    const nameAt = (i) => {
      for (const n of spec.names) {
        if (i + n.length <= t.length && n.every((w, k) => t[i + k] === w)) return n.length;
        // "heytwin" / "stowit" written as one word
        if (n.length > 1 && t[i] === n.join('')) return 1;
      }
      return 0;
    };
    // `rest` keeps the person's own words and casing ("Yo twin, what should I post?" → "what should I post").
    const restAfter = (count) => {
      const raw = String(transcript).replace(/[’‘`]/g, "'");
      const re = /[a-z0-9']+/gi;
      let m, seen = 0, end = 0;
      while (seen < count && (m = re.exec(raw))) {
        if (m[0].replace(/^'+|'+$/g, '')) { seen += 1; end = m.index + m[0].length; }
      }
      return raw.slice(end).replace(/^[^\p{L}\p{N}]+/u, '').replace(/[\s.!?…]+$/, '').trim();
    };
    const hit = (i, len) => ({ id: spec.id, label: spec.label, heard: t.slice(i, i + len).join(' '), rest: restAfter(i + len) });
    for (let i = 0; i < t.length; i++) {
      if (!greet.length) {
        const n = nameAt(i);
        if (n) return hit(i, n);
        continue;
      }
      if (greet.includes(t[i]) && (i === 0 || !startOnly.includes(t[i]))) {
        const n = nameAt(i + 1);
        if (n) return hit(i, n + 1);
      }
      // greeting fused to the name: "heytwin", "yotwin"
      for (const g of greet) {
        if (startOnly.includes(g) && i > 0) continue;
        for (const n of spec.names) {
          if (n.length === 1 && t[i] === g + n[0]) return hit(i, 1);
        }
      }
    }
    return null;
  }

  // ------------------------------------------------------------------ the person's choice
  /* Choice = { on, id, custom }. `appDefault` is the preset id this app answers to out of the box. */
  function loadChoice(storage, appDefault) {
    const fallback = { on: false, id: WAKE_WORDS.some((w) => w.id === appDefault) ? appDefault : WAKE_WORDS[0].id, custom: '' };
    try {
      const raw = storage && storage.getItem(STORAGE_KEY);
      if (!raw) return fallback;
      const c = JSON.parse(raw);
      const id = c && (c.id === 'custom' ? 'custom' : WAKE_WORDS.some((w) => w.id === c.id) ? c.id : fallback.id);
      const custom = typeof c.custom === 'string' ? c.custom.slice(0, 40) : '';
      if (id === 'custom' && !customSpec(custom)) return { on: !!c.on, id: fallback.id, custom: '' };
      return { on: !!c.on, id, custom };
    } catch (_) {
      return fallback;
    }
  }
  function saveChoice(storage, choice) {
    const c = { on: !!(choice && choice.on), id: (choice && choice.id) || WAKE_WORDS[0].id, custom: String((choice && choice.custom) || '').slice(0, 40) };
    try { storage && storage.setItem(STORAGE_KEY, JSON.stringify(c)); } catch (_) { /* private mode or full: keep it for this visit */ }
    return c;
  }
  const labelOf = (phrase) => toSpec(phrase).label;

  /* Parses spoken or typed settings: "wake word yo twin", "wake word off", "wake word hey jar". */
  function parseWakeCommand(text) {
    const m = norm(text).match(/^(?:set |change |use )?(?:my )?wake ?word(?: to| is)?(?: (.*))?$/);
    if (!m) return null;
    const v = (m[1] || '').trim();
    if (!v || v === 'on') return { on: true };
    if (v === 'off' || v === 'stop') return { on: false };
    const preset = WAKE_WORDS.find((w) => w.id === v.replace(/ /g, '-') || norm(w.label) === v || matchWake(v, w));
    if (preset) return { on: true, id: preset.id, custom: '' };
    return customSpec(v) ? { on: true, id: 'custom', custom: v } : null;
  }

  // ------------------------------------------------------------------ environment
  const Recognizer = (env) => (env && (env.SpeechRecognition || env.webkitSpeechRecognition)) || null;
  function supported(env) {
    const e = env || (typeof window !== 'undefined' ? window : {});
    return { listen: !!Recognizer(e), speak: !!(e.speechSynthesis && e.SpeechSynthesisUtterance) };
  }

  // ------------------------------------------------------------------ wake listener
  /*
   * createWake({ phrase, onWake, onState, lang, env }) → { start, stop, pause, resume, setPhrase, state }
   * States: off · starting · listening · paused (call on or page hidden) · blocked (mic denied) · unsupported.
   */
  function createWake(opts) {
    const o = opts || {};
    const env = o.env || (typeof window !== 'undefined' ? window : globalThis);
    const Ctor = Recognizer(env);
    const doc = env.document;
    let spec = toSpec(o.phrase);
    let state = 'off';
    let rec = null;
    let want = false; // the person turned it on
    let held = false; // a call is on
    let hidden = !!(doc && doc.visibilityState === 'hidden');
    let quickEnds = 0; // sessions that ended without ever starting
    let retry = null;
    let pending = null; // { hit, index, timer }: heard the wake word, waiting for the rest of the sentence

    const set = (s) => { if (state !== s) { state = s; if (o.onState) o.onState(s); } };
    const clearRetry = () => { if (retry) { clearTimeout(retry); retry = null; } };
    const drop = () => {
      const r = rec;
      rec = null;
      if (r) { r.onstart = r.onresult = r.onerror = r.onend = null; try { r.abort ? r.abort() : r.stop(); } catch (_) { /* already stopped */ } }
    };
    const fire = (hit) => {
      if (pending) { clearTimeout(pending.timer); pending = null; }
      held = true;
      drop();
      set('paused');
      if (o.onWake) o.onWake(hit);
    };

    function begin() {
      clearRetry();
      if (!want || rec || state === 'blocked') return;
      if (held || hidden) return set('paused');
      if (!Ctor) return set('unsupported');
      let r;
      try { r = new Ctor(); } catch (_) { return set('unsupported'); }
      let started = false;
      r.continuous = true;
      r.interimResults = true;
      r.maxAlternatives = 3;
      r.lang = o.lang || 'en-US';
      r.onstart = () => { started = true; quickEnds = 0; set('listening'); };
      r.onresult = (ev) => {
        if (rec !== r) return;
        const results = ev.results || [];
        for (let i = ev.resultIndex || 0; i < results.length; i++) {
          const res = results[i];
          let hit = null;
          for (let a = 0; a < res.length && !hit; a++) hit = matchWake(res[a] && res[a].transcript, spec);
          if (!hit) {
            if (pending && pending.index === i && res.isFinal) fire(pending.hit);
            continue;
          }
          if (res.isFinal || hit.rest.split(' ').length >= 8) return fire(hit);
          // Heard it mid-sentence: wait briefly for the rest ("Yo twin… what's next?").
          if (pending) { pending.hit = hit; continue; }
          pending = { hit, index: i, timer: setTimeout(() => { if (pending) fire(pending.hit); }, o.restWaitMs == null ? 1400 : o.restWaitMs) };
        }
      };
      r.onerror = (e) => {
        const err = e && e.error;
        if (err === 'not-allowed' || err === 'service-not-allowed' || err === 'audio-capture') {
          want = false;
          set('blocked');
        }
      };
      r.onend = () => {
        if (rec !== r) return;
        rec = null;
        if (pending) return fire(pending.hit);
        if (!want || held || hidden || state === 'blocked') return;
        quickEnds = started ? 0 : quickEnds + 1;
        // Browsers end long sessions on their own; reopen right away. Back off if it keeps failing to start.
        const wait = quickEnds === 0 ? 150 : Math.min(30000, 500 * Math.pow(2, quickEnds));
        set('starting');
        retry = setTimeout(begin, wait);
      };
      rec = r;
      set('starting');
      try { r.start(); } catch (_) { rec = null; retry = setTimeout(begin, 1000); }
    }

    const onVisibility = () => {
      hidden = doc.visibilityState === 'hidden';
      if (hidden) { drop(); if (want && !held) set('paused'); } else begin();
    };
    if (doc && doc.addEventListener) doc.addEventListener('visibilitychange', onVisibility);

    return {
      /* Turn it on. Call from a tap the first time so the browser can ask for the mic. */
      start() { if (state === 'blocked') state = 'off'; want = true; held = false; begin(); },
      /* Turn it off. */
      stop() { want = false; held = false; clearRetry(); if (pending) { clearTimeout(pending.timer); pending = null; } drop(); set(Ctor ? 'off' : 'unsupported'); },
      /* Stop listening while a call (or anything else) uses the mic. */
      pause() { held = true; clearRetry(); drop(); if (want) set('paused'); },
      /* Listen again, for example when the call ends. */
      resume() { held = false; if (want) { if (state === 'paused') set('starting'); begin(); } },
      setPhrase(p) { spec = toSpec(p); },
      destroy() { this.stop(); if (doc && doc.removeEventListener) doc.removeEventListener('visibilitychange', onVisibility); },
      get state() { return state; },
      get phrase() { return spec.label; },
    };
  }

  // ------------------------------------------------------------------ the call
  const END_RE = /^(?:ok(?:ay)? |alright )?(?:thanks? ?(?:you)? |thank you )?(?:bye(?: bye)?|goodbye|good bye|hang up|end(?: the)? call|that'?s all|that is all|that'?s it|later|peace(?: out)?|stop|cancel|never ?mind|i'?m good|we'?re good|talk (?:to you )?later)(?: (?:twin|stoit|sto|for now|then))?$/;
  const isEndOfCall = (text) => END_RE.test(norm(text));

  /* Makes chat text sound right out loud: no emoji, arrows read as "then", dots as pauses. */
  function speakable(text) {
    return String(text == null ? '' : text)
      .replace(/\p{Extended_Pictographic}|\uFE0F|\u200D/gu, '')
      .replace(/[★✓✔✕✗]/g, '')
      .replace(/\s*(?:→|->|⇒)\s*/g, ', then ')
      .replace(/\s*[·•|]\s*/g, ', ')
      .replace(/\s*&\s*/g, ' and ')
      .replace(/\s+/g, ' ')
      .replace(/^[\s,]+|[\s,]+$/g, '')
      .trim();
  }

  /* Splits a reply into short pieces, because some browsers cut off long utterances. */
  function sentences(text) {
    const out = [];
    const flat = String(text || '').replace(/\s+/g, ' ').trim();
    for (const part of flat.match(/[^.!?]+[.!?]*|[.!?]+/g) || []) {
      let p = part.trim();
      while (p.length > 220) {
        const cut = p.lastIndexOf(' ', 220);
        out.push(p.slice(0, cut > 40 ? cut : 220));
        p = p.slice(cut > 40 ? cut + 1 : 220);
      }
      if (p) out.push(p);
    }
    return out;
  }

  /*
   * createCall({ ask, first, greeting, farewell, onState, onLine, onEnd, lang, voice, rate, silenceLimit, env })
   *   ask(text, history) → reply text (or a Promise of it). history = [{ role: 'user'|'assistant', content }].
   * States: idle · speaking · listening · thinking · ended. Say "bye" / "hang up", or call end(), to finish.
   */
  function createCall(opts) {
    const o = opts || {};
    const env = o.env || (typeof window !== 'undefined' ? window : globalThis);
    const Ctor = Recognizer(env);
    const synth = env.speechSynthesis && env.SpeechSynthesisUtterance ? env.speechSynthesis : null;
    const history = [];
    let state = 'idle';
    let ended = false;
    let rec = null;
    let silent = 0;
    const silenceLimit = o.silenceLimit == null ? 2 : o.silenceLimit;

    const set = (s) => { if (state !== s) { state = s; if (o.onState) o.onState(s); } };
    const line = (who, text) => { if (o.onLine) o.onLine({ who, text }); };

    function pickVoice() {
      if (!synth || !synth.getVoices) return null;
      const all = synth.getVoices() || [];
      if (o.voice) { const v = all.find((x) => x.name === o.voice); if (v) return v; }
      const lang = (o.lang || 'en-US').toLowerCase();
      return all.find((x) => (x.lang || '').toLowerCase() === lang && x.localService) || all.find((x) => (x.lang || '').toLowerCase() === lang) || null;
    }

    function speak(text) {
      return new Promise((resolve) => {
        if (ended || !text) return resolve();
        if (!synth) return resolve();
        set('speaking');
        const parts = sentences(speakable(text));
        const voice = pickVoice();
        let left = parts.length;
        let done = false;
        const finish = () => { if (!done) { done = true; clearTimeout(guard); resolve(); } };
        // Some browsers never fire `end`; don't let the call hang.
        const guard = setTimeout(finish, 1500 + 85 * String(text).length);
        try { synth.cancel(); } catch (_) { /* nothing queued */ }
        for (const p of parts) {
          const u = new env.SpeechSynthesisUtterance(p);
          u.lang = o.lang || 'en-US';
          if (voice) u.voice = voice;
          if (o.rate) u.rate = o.rate;
          u.onend = u.onerror = () => { left -= 1; if (left <= 0) finish(); };
          synth.speak(u);
        }
        if (!parts.length) finish();
      });
    }

    function listen() {
      if (ended) return;
      if (!Ctor) { set('listening'); return; } // no recognizer: the app can still feed text with say()
      let heard = '';
      let r;
      try { r = new Ctor(); } catch (_) { return end('unsupported'); }
      r.continuous = false;
      r.interimResults = false;
      r.maxAlternatives = 1;
      r.lang = o.lang || 'en-US';
      r.onresult = (ev) => {
        const results = ev.results || [];
        for (let i = ev.resultIndex || 0; i < results.length; i++) if (results[i].isFinal !== false) heard += ' ' + ((results[i][0] && results[i][0].transcript) || '');
      };
      r.onerror = (e) => {
        const err = e && e.error;
        if (err === 'not-allowed' || err === 'service-not-allowed' || err === 'audio-capture') { rec = null; end('blocked'); }
      };
      r.onend = () => {
        if (rec !== r || ended) return;
        rec = null;
        const text = heard.trim();
        if (text) { silent = 0; turn(text); return; }
        silent += 1;
        if (silent >= silenceLimit) { speak(o.farewell || 'Later.').then(() => end('silence')); return; }
        setTimeout(listen, 120);
      };
      rec = r;
      set('listening');
      try { r.start(); } catch (_) { rec = null; setTimeout(listen, 400); }
    }

    async function turn(text) {
      if (ended) return;
      line('you', text);
      if (isEndOfCall(text)) { await speak(o.farewell || 'Later.'); return end('bye'); }
      history.push({ role: 'user', content: text });
      set('thinking');
      let reply;
      try { reply = await o.ask(text, history.slice()); } catch (_) { reply = ''; }
      if (ended) return;
      reply = String(reply || '').trim() || "I couldn't get that. Say it again?";
      history.push({ role: 'assistant', content: reply });
      line('twin', reply);
      await speak(reply);
      listen();
    }

    function end(reason) {
      if (ended) return;
      ended = true;
      const r = rec;
      rec = null;
      if (r) { r.onresult = r.onerror = r.onend = null; try { r.abort ? r.abort() : r.stop(); } catch (_) { /* stopped */ } }
      try { if (synth) synth.cancel(); } catch (_) { /* nothing queued */ }
      set('ended');
      if (o.onEnd) o.onEnd(reason || 'hangup', history.slice());
    }

    return {
      async start() {
        if (state !== 'idle') return;
        const first = String(o.first || '').trim();
        if (first) return turn(first);
        const hi = o.greeting == null ? 'Yeah?' : o.greeting;
        if (hi) { line('twin', hi); await speak(hi); }
        listen();
      },
      /* Hang up. */
      end() { end('hangup'); },
      /* Feed text in (typed, or from your own recognizer). */
      say(text) {
        const t = String(text || '').trim();
        if (!t || ended) return;
        if (rec) { const r = rec; rec = null; r.onresult = r.onerror = r.onend = null; try { r.abort ? r.abort() : r.stop(); } catch (_) { /* stopped */ } }
        turn(t);
      },
      get state() { return state; },
      get history() { return history.slice(); },
    };
  }

  return {
    VERSION, STORAGE_KEY, WAKE_WORDS,
    matchWake, toSpec, labelOf, isEndOfCall, parseWakeCommand, speakable,
    loadChoice, saveChoice, supported,
    createWake, createCall,
  };
});
