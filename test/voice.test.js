const test = require('node:test');
const assert = require('node:assert/strict');
const V = require('../stoit-voice.js');

// ------------------------------------------------------------------ fakes
function fakeEnv({ hidden = false } = {}) {
  const made = [];
  const listeners = {};
  class Rec {
    constructor() { this.started = false; this.aborted = false; made.push(this); }
    start() { this.started = true; queueMicrotask(() => this.onstart && this.onstart()); }
    stop() { this.aborted = true; }
    abort() { this.aborted = true; }
    // test helpers
    hear(transcript, isFinal = true, index = 0) {
      const res = Object.assign([{ transcript }], { isFinal });
      const results = [];
      results[index] = res;
      this.onresult && this.onresult({ resultIndex: index, results });
    }
    fail(error) { this.onerror && this.onerror({ error }); this.onend && this.onend(); }
    finish() { this.onend && this.onend(); }
  }
  const spoken = [];
  const speechSynthesis = {
    getVoices: () => [{ name: 'Test', lang: 'en-US', localService: true }],
    cancel() {},
    speak(u) { spoken.push(u.text); queueMicrotask(() => u.onend && u.onend()); },
  };
  function SpeechSynthesisUtterance(text) { this.text = text; }
  const document = {
    visibilityState: hidden ? 'hidden' : 'visible',
    addEventListener: (n, f) => { listeners[n] = f; },
    removeEventListener: (n) => { delete listeners[n]; },
  };
  const env = { webkitSpeechRecognition: Rec, speechSynthesis, SpeechSynthesisUtterance, document };
  return {
    env, made, spoken,
    last: () => made[made.length - 1],
    setHidden(h) { document.visibilityState = h ? 'hidden' : 'visible'; listeners.visibilitychange && listeners.visibilitychange(); },
  };
}
const tick = (ms = 0) => new Promise((r) => setTimeout(r, ms));
function memStorage() { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)) }; }

// ------------------------------------------------------------------ matching
test('presets match the way speech-to-text writes them', () => {
  assert.equal(V.matchWake('Hey twin', 'hey-twin').id, 'hey-twin');
  assert.equal(V.matchWake('hey twins', 'hey-twin').id, 'hey-twin');
  assert.equal(V.matchWake('Yo, twin!', 'yo-twin').id, 'yo-twin');
  assert.equal(V.matchWake('yo tween', 'yo-twin').id, 'yo-twin');
  assert.equal(V.matchWake('Ay twin', 'ay-twin').id, 'ay-twin');
  assert.equal(V.matchWake('a twin', 'ay-twin').id, 'ay-twin');
  assert.equal(V.matchWake('Hey STOIT', 'hey-stoit').id, 'hey-stoit');
  assert.equal(V.matchWake('hey stow it', 'hey-stoit').id, 'hey-stoit');
  assert.equal(V.matchWake('Hey, stoic.', 'hey-stoit').id, 'hey-stoit');
  assert.equal(V.matchWake('heytwin', 'hey-twin').id, 'hey-twin');
});

test('what comes after the wake word is kept, so the call can start there', () => {
  const m = V.matchWake("Yo twin, what's next today?", 'yo-twin');
  assert.equal(m.rest, "what's next today");
  assert.equal(V.matchWake('so um hey twin start my workout', 'hey-twin').rest, 'start my workout');
  assert.equal(V.matchWake('hey stow it what time is it', 'hey-stoit').rest, 'what time is it');
  assert.equal(V.matchWake('Yo twin, what should I post on Instagram?', 'yo-twin').rest, 'what should I post on Instagram');
  assert.equal(V.matchWake("Hey twin… I'm stuck, help.", 'hey-twin').rest, "I'm stuck, help");
});

test('near misses and other phrases do not wake it', () => {
  assert.equal(V.matchWake('hey there', 'hey-twin'), null);
  assert.equal(V.matchWake('twin bed', 'hey-twin'), null);
  assert.equal(V.matchWake('yo twin', 'hey-twin'), null, 'only the chosen phrase counts');
  assert.equal(V.matchWake('I want a twin bed', 'ay-twin'), null, '"a" only counts at the start');
  assert.equal(V.matchWake('', 'hey-twin'), null);
  assert.equal(V.matchWake('hey stove', 'hey-stoit'), null);
});

test('custom phrases: typed by the person', () => {
  assert.equal(V.matchWake('hey jar what is up', { id: 'custom', custom: 'Hey Jar' }).rest, 'what is up');
  assert.equal(V.matchWake('ok jarvis', 'Jarvis').label, 'Jarvis');
  assert.equal(V.matchWake('hey jar', { id: 'custom', custom: '' }), null, 'empty custom falls back to Hey twin');
  assert.equal(V.labelOf({ id: 'custom', custom: '  Wake   up ' }), 'Wake up');
});

test('the choice is stored per app, with the app default until they pick', () => {
  const s = memStorage();
  assert.deepEqual(V.loadChoice(s, 'hey-stoit'), { on: false, id: 'hey-stoit', custom: '' });
  assert.deepEqual(V.loadChoice(s, 'nope'), { on: false, id: 'hey-twin', custom: '' });
  V.saveChoice(s, { on: true, id: 'yo-twin' });
  assert.deepEqual(V.loadChoice(s, 'hey-stoit'), { on: true, id: 'yo-twin', custom: '' });
  V.saveChoice(s, { on: true, id: 'custom', custom: 'Hey Jar' });
  assert.equal(V.labelOf(V.loadChoice(s, 'hey-twin')), 'Hey Jar');
  s.setItem(V.STORAGE_KEY, '{broken');
  assert.deepEqual(V.loadChoice(s, 'hey-twin'), { on: false, id: 'hey-twin', custom: '' });
  assert.doesNotThrow(() => V.saveChoice({ setItem() { throw new Error('full'); } }, { on: true }));
});

test('wake word commands: spoken or typed', () => {
  assert.deepEqual(V.parseWakeCommand('wake word yo twin'), { on: true, id: 'yo-twin', custom: '' });
  assert.deepEqual(V.parseWakeCommand('Set my wake word to Hey STOIT'), { on: true, id: 'hey-stoit', custom: '' });
  assert.deepEqual(V.parseWakeCommand('wake word a twin'), { on: true, id: 'ay-twin', custom: '' });
  assert.deepEqual(V.parseWakeCommand('wake word off'), { on: false });
  assert.deepEqual(V.parseWakeCommand('wake word'), { on: true });
  assert.deepEqual(V.parseWakeCommand('wake word hey jar'), { on: true, id: 'custom', custom: 'hey jar' });
  assert.equal(V.parseWakeCommand('what is a wake word'), null);
});

test('ending a call: short goodbyes only', () => {
  for (const t of ['bye', 'Bye twin', 'hang up', 'end the call', "that's all", 'Okay thanks, bye', 'later', 'stop', "I'm good"]) assert.ok(V.isEndOfCall(t), t);
  for (const t of ['stop the timer', 'bye week schedule', 'what is later today', 'goodbye email draft']) assert.ok(!V.isEndOfCall(t), t);
});

// ------------------------------------------------------------------ wake listener
test('listens, wakes on the phrase, and hands over the rest of the sentence', async () => {
  const f = fakeEnv();
  const states = [];
  let woke = null;
  const w = V.createWake({ phrase: 'yo-twin', env: f.env, onState: (s) => states.push(s), onWake: (h) => { woke = h; }, restWaitMs: 30 });
  w.start();
  await tick();
  assert.equal(w.state, 'listening');
  const r = f.last();
  assert.equal(r.continuous, true);
  r.hear('so anyway', true);
  assert.equal(woke, null);
  r.hear('yo twin', false, 1); // interim: wait for the rest
  assert.equal(woke, null);
  r.hear("yo twin what's next", true, 1);
  assert.equal(woke.rest, "what's next");
  assert.equal(w.state, 'paused');
  assert.ok(r.aborted, 'the mic is released for the call');
  w.resume();
  await tick();
  assert.equal(w.state, 'listening');
  assert.equal(f.made.length, 2);
  assert.deepEqual(states.slice(0, 2), ['starting', 'listening']);
});

test('an interim wake word with no final result still fires after a short wait', async () => {
  const f = fakeEnv();
  let woke = null;
  const w = V.createWake({ phrase: 'hey-twin', env: f.env, onWake: (h) => { woke = h; }, restWaitMs: 20 });
  w.start();
  await tick();
  f.last().hear('hey twin', false);
  await tick(40);
  assert.equal(woke.id, 'hey-twin');
  assert.equal(woke.rest, '');
});

test('reopens when the browser ends the session; stops for good when the mic is denied', async () => {
  const f = fakeEnv();
  const w = V.createWake({ env: f.env });
  w.start();
  await tick();
  f.last().finish();
  assert.equal(w.state, 'starting');
  await tick(200);
  assert.equal(f.made.length, 2);
  assert.equal(w.state, 'listening');
  f.last().fail('not-allowed');
  assert.equal(w.state, 'blocked');
  await tick(200);
  assert.equal(f.made.length, 2, 'no retry loop after a denial');
  w.start(); // a tap tries again
  await tick();
  assert.equal(w.state, 'listening');
});

test('pauses while the page is hidden and while a call is on', async () => {
  const f = fakeEnv();
  const w = V.createWake({ env: f.env });
  w.start();
  await tick();
  f.setHidden(true);
  assert.equal(w.state, 'paused');
  assert.ok(f.last().aborted);
  f.setHidden(false);
  await tick();
  assert.equal(w.state, 'listening');
  w.pause();
  assert.equal(w.state, 'paused');
  f.setHidden(true);
  f.setHidden(false);
  await tick();
  assert.equal(w.state, 'paused', 'coming back to the page does not reopen the mic mid-call');
  w.stop();
  assert.equal(w.state, 'off');
});

test('no speech recognition in this browser: says so, never throws', () => {
  const w = V.createWake({ env: { document: { visibilityState: 'visible', addEventListener() {} } } });
  w.start();
  assert.equal(w.state, 'unsupported');
  assert.deepEqual(V.supported({}), { listen: false, speak: false });
});

// ------------------------------------------------------------------ the call
test('a call: greets, listens, asks the twin, speaks the reply, listens again', async () => {
  const f = fakeEnv();
  const lines = [];
  const asked = [];
  const call = V.createCall({
    env: f.env,
    ask: async (text, history) => { asked.push([text, history.length]); return 'Workout at 6. Then lunch.'; },
    onLine: (l) => lines.push(l),
  });
  await call.start();
  await tick();
  assert.deepEqual(f.spoken, ['Yeah?']);
  assert.equal(call.state, 'listening');
  const r = f.last();
  assert.equal(r.continuous, false);
  r.hear("what's next");
  r.finish();
  await tick(5);
  assert.deepEqual(asked, [["what's next", 1]]);
  assert.deepEqual(f.spoken, ['Yeah?', 'Workout at 6.', 'Then lunch.']);
  assert.equal(call.state, 'listening');
  assert.deepEqual(lines.map((l) => l.who), ['twin', 'you', 'twin']);
});

test('a call that starts from the wake sentence answers it right away', async () => {
  const f = fakeEnv();
  const call = V.createCall({ env: f.env, first: 'start my workout', ask: () => 'Started.' });
  await call.start();
  await tick();
  assert.deepEqual(f.spoken, ['Started.']);
});

test('"bye" ends the call; silence ends it; hang up ends it once', async () => {
  const f = fakeEnv();
  let endedWith = null;
  const call = V.createCall({ env: f.env, greeting: '', ask: () => 'ok', onEnd: (why) => { endedWith = why; } });
  await call.start();
  f.last().hear('bye twin');
  f.last().finish();
  await tick(5);
  assert.equal(endedWith, 'bye');
  assert.equal(call.state, 'ended');
  assert.deepEqual(f.spoken, ['Later.']);

  const g = fakeEnv();
  let why2 = null;
  const quiet = V.createCall({ env: g.env, greeting: '', ask: () => 'ok', onEnd: (why) => { why2 = why; }, silenceLimit: 2 });
  await quiet.start();
  g.last().finish(); // nothing heard
  await tick(150);
  g.last().finish(); // nothing again
  await tick(5);
  assert.equal(why2, 'silence');

  const h = fakeEnv();
  let count = 0;
  const hang = V.createCall({ env: h.env, greeting: '', ask: () => 'ok', onEnd: () => { count += 1; } });
  await hang.start();
  hang.end();
  hang.end();
  assert.equal(count, 1);
  assert.ok(h.last().aborted);
});

test('when the twin cannot be reached, the call says so instead of hanging', async () => {
  const f = fakeEnv();
  const call = V.createCall({ env: f.env, greeting: '', ask: async () => { throw new Error('offline'); } });
  await call.start();
  call.say('hello?');
  await tick(5);
  assert.equal(f.spoken.join(' '), "I couldn't get that. Say it again?");
});

test('chat text is cleaned up before it is spoken', () => {
  assert.equal(V.speakable('▶ Start Workout → Lunch · 12:30 ✓ 🔥'), 'Start Workout, then Lunch, 12:30');
  assert.equal(V.speakable('Steps: Set alarm → White noise.'), 'Steps: Set alarm, then White noise.');
  assert.equal(V.speakable('Kit & Fit'), 'Kit and Fit');
});

test('long replies are split so browsers do not cut them off', async () => {
  const f = fakeEnv();
  const long = 'word '.repeat(120).trim() + '.';
  const call = V.createCall({ env: f.env, first: 'go', ask: () => long });
  await call.start();
  await tick();
  assert.ok(f.spoken.length >= 3);
  assert.ok(f.spoken.every((s) => s.length <= 220));
  assert.equal(f.spoken.join(' ').split(' ').length, 120);
});
