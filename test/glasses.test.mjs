// Runs the screen on the glasses against a pretend pair of glasses and a pretend server.
import test from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { COLUMNS } from '../lib/nearby.mjs';

const { outputFiles } = await build({ entryPoints: ['even-app/src/glasses.js'], bundle: true, format: 'esm', write: false, platform: 'neutral', mainFields: ['module', 'main'] });
const code = Buffer.from(outputFiles[0].text).toString('base64');
let n = 0;
const flush = async () => { for (let i = 0; i < 40; i += 1) await new Promise((r) => { setImmediate(r); }); };
const half = (x) => ({ title: `${x}, 90 m`, times: ['16:22', '16:25'], names: ['4 A', '4 B'], info: ['op tijd', '+3'] });

/** A fresh app on fresh glasses. Timers are under our control. */
async function setup(t, { key = 'key' } = {}) {
  t.mock.timers.enable({ apis: ['setInterval'] });
  const app = await import(`data:text/javascript;base64,${code}#${n += 1}`);
  const g = { blocks: [], rebuilds: 0, closed: 0, calls: [], heard: [], pos: { latitude: 51.44, longitude: 5.48 }, located: 0, answer: () => ({ clock: '16:20', bus: half('Kerk'), train: half('Strijp-S') }) };
  const show = async (p) => { g.rebuilds += 1; g.blocks = p.textObject.map((x) => ({ ...x })); return 0; };
  const bridge = {
    createStartUpPageContainer: show, rebuildPageContainer: async (p) => { await show(p); return true; },
    textContainerUpgrade: async (x) => { g.blocks.find((b) => b.containerID === x.containerID).content = x.content; return true; },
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
  assert.equal(g.text('busTitle'), 'Kerk, 90 m'); assert.equal(g.text('busInfo'), 'nu 16:20\nop tijd\n+3'); assert.equal(g.text('trainNames'), '4 A\n4 B');
  assert.equal(g.blocks.length, 8); assert.equal(g.blocks.filter((b) => b.isEventCapture).length, 1);
  for (const b of g.blocks) { assert.ok(b.xPosition + b.width <= 576); assert.ok(b.yPosition + b.height <= 288); }
  for (const [name, px] of Object.entries({ busTitle: COLUMNS.title, busTimes: COLUMNS.times, busNames: COLUMNS.names, busInfo: COLUMNS.info })) assert.ok(g.blocks.find((b) => b.containerName === name).width > px, name);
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
  assert.equal(g.text('busInfo'), 'OUD 16:20\nop tijd\n+3'); assert.equal(g.text('busNames'), '4 A\n4 B'); assert.equal(g.heard.at(-1).error, 'NS is stuk');
  g.answer = good; await g.tick(30); assert.match(g.text('busInfo'), /^nu 16:20/);
});
test('location lost: new times for the old place, and the screen says so', async (t) => {
  const g = await setup(t); g.pos = null; await g.tick(120);
  assert.match(g.text('busInfo'), /^nu 16:20, gps 16:20\n/); g.pos = { latitude: 52, longitude: 5 }; await g.tick(120); assert.match(g.text('busInfo'), /^nu 16:20\n/);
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
  assert.equal(g.calls.length, length + 1); assert.equal(g.text('busTitle'), 'Kerk, 90 m');
});
test('a late answer for an old key does not replace the newer screen', async (t) => {
  const g = await setup(t); const good = g.answer; let late;
  g.answer = () => new Promise((r) => { late = r; }); g.event({ textEvent: {} }); await flush();
  g.answer = () => ({ ...good(), clock: '16:31' }); await g.start(); late({ ...good(), clock: '09:00' }); await flush();
  assert.match(g.text('busInfo'), /^nu 16:31/); await g.tick(30); assert.equal(g.calls.length, 4, 'one timer, not two');
});
test('hiding something while a refresh runs still gives a fresh screen', async (t) => {
  const g = await setup(t); const good = g.answer; let first;
  g.answer = () => new Promise((r) => { first = r; }); g.screen.refresh(); await flush();
  g.answer = () => ({ ...good(), clock: '16:33' }); const done = g.screen.refresh(); first(good()); await done;
  assert.match(g.text('busInfo'), /^nu 16:33/);
});
