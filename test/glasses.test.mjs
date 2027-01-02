// Runs the screen on the glasses against a pretend pair of glasses and a pretend server.
import test from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { COLUMNS } from '../lib/nearby.mjs';
import { width } from '../lib/fit.mjs';

const { outputFiles } = await build({ entryPoints: ['even-app/src/glasses.js'], bundle: true, format: 'esm', write: false, platform: 'neutral', mainFields: ['module', 'main'] });
const code = Buffer.from(outputFiles[0].text).toString('base64');
let n = 0;
const flush = async () => { for (let i = 0; i < 40; i += 1) await new Promise((r) => { setImmediate(r); }); };
const half = (x) => ({ title: `${x}, 90 m`, times: ['16:22', '16:25'], names: ['4 A', '4 B'], info: ['op tijd', '+3'] });

/** A fresh app on fresh glasses. Timers are under our control. */
async function setup(t, { key = 'key', slow = 0, pos } = {}) {
  t.mock.timers.enable({ apis: ['setInterval'] });
  const app = await import(`data:text/javascript;base64,${code}#${n += 1}`);
  const g = { blocks: [], frames: [], slow: 0, rebuilds: 0, closed: 0, calls: [], heard: [], pos: { latitude: 51.44, longitude: 5.48 }, located: 0, answer: () => ({ clock: '16:20', bus: half('Kerk'), train: half('Strijp-S') }) };
  g.slow = slow; if (pos !== undefined) g.pos = pos;
  const show = async (p) => { g.rebuilds += 1; g.blocks = p.textObject.map((x) => ({ ...x })); return 0; };
  const bridge = {
    createStartUpPageContainer: show, rebuildPageContainer: async (p) => { await show(p); return true; },
    textContainerUpgrade: async (x) => { if (g.slow) await new Promise((r) => { setTimeout(r, g.slow); }); g.frames.push([x.containerName, x.content, Date.now()]); g.blocks.find((b) => b.containerID === x.containerID).content = x.content; return true; },
    shutDownPageContainer: async () => { g.closed += 1; }, onEvenHubEvent: (f) => { g.event = f; },
    getAppLocation: async () => { g.located += 1; return g.pos; },
  };
  globalThis.fetch = async (url, { body }) => {
    g.calls.push([new URL(url).pathname, JSON.parse(body)]);
    const a = await g.answer(); return a instanceof Response ? a : new Response(JSON.stringify(a));
  };
  g.text = (name) => g.blocks.find((b) => b.containerName === name)?.content;
  g.tick = async (s) => { for (let i = 0; i < s / 30; i += 1) { t.mock.timers.tick(30000); await flush(); } };
  g.app = app;
  g.start = async () => { g.screen = await app.startNearby(bridge, key, (x) => g.heard.push(x)); };
  await g.start();
  return g;
}

test('one screen: buses on top, trains below, within the limits of the glasses', async (t) => {
  const g = await setup(t);
  assert.deepEqual(g.calls, [['/api/nearby', { key: 'key', lat: 51.44, lon: 5.48 }]]);
  assert.equal(g.text('busTitle'), '  Kerk, 90 m'); assert.match(g.text('busInfo'), /^ +16:20\nop tijd\n\+3$/); assert.equal(g.text('busTimes'), '  16:22\n  16:25'); assert.equal(g.text('trainNames'), '4 A\n4 B');
  assert.equal(g.blocks.length, 8); assert.equal(g.blocks.filter((b) => b.isEventCapture).length, 1);
  for (const b of g.blocks) { assert.ok(b.xPosition + b.width <= 576); assert.ok(b.yPosition + b.height <= 288); }
const room = (name, left = 0) => { const c = g.blocks.find((x) => x.containerName === name); return c.width - 2 * (c.borderWidth ?? 0) - left; };
  for (const [name, px, left] of [['busTitle', COLUMNS.title, width('  ')], ['busNames', COLUMNS.names, 0], ['busInfo', COLUMNS.info, 0]]) assert.ok(room(name, left) >= px, name);
  for (const b of g.blocks) { const lines = b.containerName.endsWith('Title') ? 1 : b.containerName.endsWith('Info') ? 5 : 4; assert.ok(b.height - 2 * (b.borderWidth ?? 0) >= lines * 27, `${b.containerName} would get a scroll bar`); }
  assert.equal(g.heard.at(-1).data.clock, '16:20');
});
test('new times every 30 seconds, new location every 2 minutes, without rebuilding the screen', async (t) => {
  const g = await setup(t); const { rebuilds } = g;
  await g.tick(90); assert.equal(g.calls.length, 4); assert.equal(g.located, 1);
  await g.tick(30); assert.equal(g.calls.length, 5); assert.equal(g.located, 2);
  assert.equal(g.rebuilds, rebuilds);
});
test('tap refreshes, double tap closes, and refreshing stops at the real exit', async (t) => {
  const g = await setup(t);
  g.event({ textEvent: {} }); await flush(); assert.equal(g.calls.length, 2); assert.equal(g.located, 2);
  g.event({ audioEvent: {} }); g.event({ textEvent: { eventType: 1 } }); await flush(); assert.equal(g.calls.length, 2);
  g.event({ sysEvent: { eventType: 3 } }); assert.equal(g.closed, 1); await g.tick(30); assert.equal(g.calls.length, 3, 'the user can still choose to stay');
  g.event({ sysEvent: { eventType: 7 } }); await g.tick(300); g.event({ textEvent: {} }); await flush(); assert.equal(g.calls.length, 3);
});
test('a failed refresh keeps the old rows and says they are old', async (t) => {
  const g = await setup(t); const good = g.answer;
  g.answer = () => new Response(JSON.stringify({ message: 'NS is stuk' }), { status: 502 }); await g.tick(30);
  assert.match(g.text('busInfo'), /^ +OUD 16:20\nop tijd\n\+3$/); assert.equal(g.text('busNames'), '4 A\n4 B'); assert.equal(g.heard.at(-1).error, 'NS is stuk');
  g.answer = good; await g.tick(30); assert.match(g.text('busInfo'), /^ +16:20/);
});
test('location lost: new times for the old place, and the screen says so', async (t) => {
  const g = await setup(t); g.pos = null; await g.tick(120);
  assert.match(g.text('busInfo'), /^ +16:20\n/); assert.match(g.text('trainInfo'), /^ +gps 16:20\n/); g.pos = { latitude: 52, longitude: 5 }; await g.tick(120); assert.doesNotMatch(g.text('trainInfo'), /gps/);
  assert.equal(g.calls.at(-1)[1].lat, 52);
});
test('no key and errors on the first try say what to do', async (t) => {
  const g = await setup(t, { key: '' }); assert.match(g.text('message'), /NS-sleutel/); g.event({ textEvent: {} }); await flush(); assert.equal(g.calls.length, 0);
  t.mock.timers.reset();
  const h = await setup(t); h.answer = () => new Response('{}', { status: 401 }); await h.start(); assert.match(h.text('message'), /weigert je sleutel/);
});
test('no location on the first try: nothing is sent, and a tap tries again', async (t) => {
  const g = await setup(t); g.pos = null; await g.start(); const { length } = g.calls;
  assert.match(g.text('message'), /locatie is niet gevonden/); g.pos = { latitude: 1, longitude: 1 }; g.event({ textEvent: {} }); await flush();
  assert.equal(g.calls.length, length + 1); assert.equal(g.text('busTitle'), '  Kerk, 90 m');
});
test('a late answer for an old key does not replace the newer screen', async (t) => {
  const g = await setup(t); const good = g.answer; let late;
  g.answer = () => new Promise((r) => { late = r; }); g.event({ textEvent: {} }); await flush();
  g.answer = () => ({ ...good(), clock: '16:31' }); await g.start(); late({ ...good(), clock: '09:00' }); await flush();
  assert.match(g.text('busInfo'), /^ +16:31/); await g.tick(30); assert.equal(g.calls.length, 4, 'one timer, not two');
});
test('hiding something while a refresh runs still gives a fresh screen', async (t) => {
  const g = await setup(t); const good = g.answer; let first;
  g.answer = () => new Promise((r) => { first = r; }); g.screen.refresh(); await flush();
  g.answer = () => ({ ...good(), clock: '16:33' }); const done = g.screen.refresh(); first(good()); await done;
  assert.match(g.text('busInfo'), /^ +16:33/);
});

test('opening: a bus and a train drive by within half a second, without a new page', async (t) => {
  const g = await setup(t); const frames = g.frames.filter(([name, text]) => name === 'busNames' && text.includes('▶'));
  assert.ok(frames.length >= 3, `${frames.length} steps`); assert.equal(g.rebuilds, 1, 'one page, so nothing flashes');
  const done = g.frames.find(([name, text]) => name === 'busNames' && !text.includes('▶')); assert.ok(done[2] - frames[0][2] <= 500);
  for (const [, text] of frames) assert.ok([...text.trim()].length * 20 <= 320, 'fits on one line');
  const { length } = g.frames; await g.start(); assert.ok(!g.frames.slice(length).some(([, text]) => text.includes('▶')), 'only the first time');
});
test('opening on slow glasses skips steps instead of taking longer', async (t) => {
  const g = await setup(t, { slow: 110 }); const last = g.frames.findLastIndex(([, text]) => text.includes('▶'));
  const first = g.frames.findIndex(([, text]) => text.includes('▶')); assert.ok(last - first <= 5);
  assert.ok(g.frames[last][2] - g.frames[first][2] < 500); assert.equal(g.text('busTitle'), '  Kerk, 90 m');
});
