const test = require('node:test');
const assert = require('node:assert/strict');
const S = require('../stoit-sdk.js');

const ctx = { session: 's1', tool: 'ai-stylist', returnTo: 'https://stoit.app/track?x=1' };
const manifest = {
  stoit: '1', id: 'ai-stylist', name: 'AI Stylist', icon: '👗', tagline: 'Know what to wear in ten seconds.',
  url: 'https://example.github.io/ai-stylist/',
  pitch: {
    villain: { name: 'The Closet Standoff', emoji: '🧥', scene: 'Twenty minutes staring at a full closet with nothing to wear.' },
    whys: ['a', 'b', 'c', 'd', 'e'], save: { hours: 5, money: 40, basis: '10 min a day of deciding' }, howTo: ['Snap outfits', 'Pick one'],
  },
  helpsWith: { types: ['timeblock', 'habit'], keywords: ['dress', 'outfit', 'wear'] },
  inputs: ['task', 'event'], outputs: [{ type: 'choice', label: 'Outfit' }], privacy: 'Photos stay on your device.',
};

test('a complete manifest validates and is normalised', () => {
  const r = S.validateManifest(manifest);
  assert.equal(r.ok, true, r.errors.join('; '));
  assert.deepEqual(r.warnings, []);
  assert.equal(r.manifest.pitch.whys.length, 5);
  assert.equal(r.manifest.pitch.whys[0].a, 'a');
});

test('missing pieces are errors or warnings, with advice', () => {
  const r = S.validateManifest({ stoit: '1', id: 'X', name: '', pitch: { whys: ['only one'] } });
  assert.equal(r.ok, false);
  assert.ok(r.errors.some((e) => e.includes('"id"')));
  assert.ok(r.errors.some((e) => e.includes('five reasons')));
  assert.ok(r.errors.some((e) => e.includes('villain')));
  assert.ok(r.warnings.some((w) => w.includes('"url"')));
  assert.equal(S.validateManifest({ ...manifest, url: 'http://evil.example' }).ok, false, 'plain http is refused outside localhost');
  assert.equal(S.validateManifest({ ...manifest, url: 'javascript:alert(1)' }).ok, false);
  assert.equal(S.validateManifest([]).ok, false);
});

test('matches suggests tools by keyword and task type', () => {
  const m = S.validateManifest(manifest).manifest;
  assert.ok(S.matches(m, { title: 'Get dressed for the client pitch', type: 'timeblock' }) >= 0.8);
  assert.ok(S.matches(m, { title: 'Pick an outfit', type: 'action' }) >= 0.5);
  assert.equal(S.matches(m, { title: 'Reply to Acme contract', type: 'action' }), 0);
  assert.ok(S.matches(m, { title: 'Morning routine', type: 'habit', steps: [{ text: 'Choose what to wear' }] }) >= 0.5);
  assert.ok(S.matches(m, { title: 'Weekly review', type: 'timeblock' }) < 0.5, 'a matching type alone is not enough');
});

test('launchUrl puts the task in the #fragment and the tool reads it back, emoji and all', () => {
  const m = S.validateManifest(manifest).manifest;
  const url = S.launchUrl(m, { id: 't1', title: 'Get dressed 👔 für Präsentation', type: 'timeblock', minutes: 15, steps: [{ text: 'Check weather' }] },
    { event: { title: 'Client pitch', start: '2026-09-25T09:00' }, returnTo: 'https://stoit.app/track', session: 'abc123' });
  const u = new URL(url);
  assert.equal(u.origin + u.pathname, 'https://example.github.io/ai-stylist/');
  assert.equal(u.search, '', 'nothing in the query string, so servers never see the task');
  const ctx = S.context({ hash: u.hash });
  assert.equal(ctx.task.title, 'Get dressed 👔 für Präsentation');
  assert.deepEqual(ctx.task.steps, ['Check weather']);
  assert.equal(ctx.event.title, 'Client pitch');
  assert.equal(ctx.session, 'abc123');
  assert.equal(ctx.returnTo, 'https://stoit.app/track');
  assert.equal(S.context({ hash: '' }), null, 'standalone use');
  assert.equal(S.context({ hash: '#stoit=not-json' }), null, 'garbage is ignored');
  assert.throws(() => S.launchUrl({ ...m, url: null }, {}), /no published/);
});

test('launchUrl drops a returnTo that is not a web address', () => {
  const m = S.validateManifest(manifest).manifest;
  const ctx = S.context({ hash: new URL(S.launchUrl(m, { title: 'x' }, { returnTo: 'javascript:alert(1)' })).hash });
  assert.equal(ctx.returnTo, null);
});

// A stand-in for the tool's window: `ctx` is the launch context, `parent` is itself unless framed.
function fakeWindow({ opener = null, parent = null, withCtx = ctx } = {}) {
  const w = { assigned: null, opener, ctx: withCtx };
  w.location = { assign: (h) => { w.assigned = h; } };
  w.parent = parent || w;
  return w;
}

test('complete posts to the opener, only to STOIT’s origin', () => {
  const opener = { closed: false, postMessage: (msg, origin) => opener.calls.push([msg, origin]), calls: [] };
  const w = fakeWindow({ opener });
  const how = S.complete({ summary: 'Navy blazer', data: { outfit: 3 }, minutes: 4 }, w);
  assert.equal(how, 'message');
  const [msg, origin] = opener.calls[0];
  assert.equal(origin, 'https://stoit.app');
  assert.equal(msg.type, 'stoit:result');
  assert.deepEqual(msg.result, { summary: 'Navy blazer', done: true, data: { outfit: 3 }, minutes: 4 });
});

test('complete redirects back with the result when opened in the same tab', () => {
  const w = fakeWindow();
  assert.equal(S.complete({ summary: 'Done' }, w), 'redirect');
  const back = new URL(w.assigned);
  assert.equal(back.origin + back.pathname + back.search, 'https://stoit.app/track?x=1');
  const r = S.readResult({ hash: back.hash });
  assert.equal(r.result.summary, 'Done');
  assert.equal(r.session, 's1');
  assert.equal(S.complete({ summary: 'x' }, fakeWindow({ withCtx: null })), 'none', 'standalone: nothing to tell');
  const framed = fakeWindow({ parent: { postMessage: (m, o) => { framed.to = o; } } });
  assert.equal(S.complete({ summary: 'x' }, framed), 'message', 'inside an iframe it messages the parent');
  assert.equal(framed.to, 'https://stoit.app');
});

test('listen accepts results only from allowed origins and known sessions', () => {
  const handlers = [];
  const target = { addEventListener: (t, fn) => handlers.push(fn), removeEventListener: () => {} };
  const got = [];
  S.listen((res, meta) => got.push([res.summary, meta.kind]), { origins: ['https://example.github.io'], sessions: new Set(['s1']), target });
  const msg = (over) => ({ origin: 'https://example.github.io', data: { type: 'stoit:result', v: 1, session: 's1', tool: 'ai-stylist', result: { summary: 'ok' }, ...over } });
  handlers[0](msg());
  handlers[0]({ ...msg(), origin: 'https://evil.example' });
  handlers[0](msg({ session: 'other' }));
  handlers[0](msg({ type: 'stoit:hack' }));
  handlers[0](msg({ type: 'stoit:progress', result: { summary: 'half', done: false } }));
  assert.deepEqual(got, [['ok', 'result'], ['half', 'progress']]);
});

test('results are trimmed and oversized data is dropped', () => {
  const opener = { closed: false, postMessage: (m) => { opener.m = m; } };
  S.complete({ summary: 'x'.repeat(1000), data: { big: 'y'.repeat(20000) }, link: 'javascript:1' }, fakeWindow({ opener }));
  assert.equal(opener.m.result.summary.length, 280);
  assert.equal(opener.m.result.data, undefined);
  assert.equal(opener.m.result.link, undefined);
});
