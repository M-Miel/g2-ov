// Runs the menu on the glasses against a pretend pair of glasses and a pretend server.
import test from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
const { outputFiles } = await build({ entryPoints: ['even-app/src/glasses.js'], bundle: true, format: 'esm', write: false, platform: 'neutral', mainFields: ['module', 'main'] });
const { startMenu } = await import(`data:text/javascript;base64,${Buffer.from(outputFiles[0].text).toString('base64')}`);

let page; let event; let closed = 0; const calls = [];
const bridge = {
  createStartUpPageContainer: async (p) => { page = p; return 0; },
  rebuildPageContainer: async (p) => { page = p; return true; },
  shutDownPageContainer: async () => { closed += 1; },
  onEvenHubEvent: (f) => { event = f; },
  getAppLocation: async () => ({ latitude: 51.44, longitude: 5.48 }),
};
const answers = {
  '/api/start': () => ({ here: true, travel: 'ask', places: [{ label: 'Thuis', to: 'thuis' }, { label: 'Werk', to: 'werk' }] }),
  '/api/go': (b) => (b.mode ? { text: `Reis ${b.to} ${b.mode}` } : { title: 'Oisterwijk', options: [{ mode: 'walk', label: 'Lopen', leave: '08:01', arrive: '08:45' }, { mode: 'bike', label: 'Fiets', leave: '08:05', arrive: '08:45' }] }),
};
globalThis.fetch = async (url, { body }) => { const p = new URL(url).pathname; const b = JSON.parse(body); calls.push([p, b]); return new Response(JSON.stringify(answers[p](b))); };
const wait = () => new Promise((r) => { setTimeout(r, 20); });
const title = () => page.textObject[0].content;
const items = () => page.listObject?.[0].itemContainer.itemName;

test('menu: location, place, way to travel, trip, and back', async () => {
  let gps; await startMenu(bridge, 'key', (x) => { gps = x; });
  assert.equal(gps, true); assert.deepEqual(calls[0], ['/api/start', { key: 'key', lat: 51.44, lon: 5.48 }]);
  assert.equal(title(), 'Vanaf je locatie naar'); assert.deepEqual(items(), ['Thuis', 'Werk']);
  event({ listEvent: { currentSelectItemIndex: 1 } }); await wait();
  assert.equal(title(), 'Naar Oisterwijk'); assert.deepEqual(items(), ['Lopen: weg 08:01, aan 08:45', 'Fiets: weg 08:05, aan 08:45']);
  event({ listEvent: {} }); await wait(); // first item: the glasses leave out index 0
  assert.equal(title(), 'Reis werk walk'); assert.equal(items(), undefined);
  event({ textEvent: { eventType: 3 } }); await wait(); assert.equal(title(), 'Naar Oisterwijk');
  event({ listEvent: { eventType: 3 } }); await wait(); assert.equal(title(), 'Vanaf je locatie naar');
  event({ listEvent: { eventType: 3 } }); assert.equal(closed, 1);
});
test('menu: a late answer does not replace the screen you went back to', async () => {
  event({ listEvent: { currentSelectItemIndex: 1 } }); event({ textEvent: { eventType: 3 } }); await wait();
  assert.equal(title(), 'Vanaf je locatie naar');
});
test('menu: no location still works, errors are shown, no key says what to do', async () => {
  bridge.getAppLocation = async () => null; const start = answers['/api/start'];
  answers['/api/start'] = () => ({ here: false, travel: 'bike', places: [{ label: 'Werk', to: 'werk' }] });
  await startMenu(bridge, 'key'); assert.equal(title(), 'Vanaf thuis naar'); assert.equal('lat' in calls.at(-1)[1], false);
  event({ listEvent: { currentSelectItemIndex: 0 } }); await wait(); assert.equal(title(), 'Reis werk bike');
  globalThis.fetch = async () => new Response(JSON.stringify({ message: 'Geen ritten gevonden' }), { status: 422 });
  await startMenu(bridge, 'key'); assert.equal(title(), 'Geen ritten gevonden'); assert.deepEqual(items(), ['Opnieuw']);
  await startMenu(bridge, ''); assert.match(title(), /NS-sleutel/); answers['/api/start'] = start;
});
