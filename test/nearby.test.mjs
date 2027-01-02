// What leaves near you: fixed answers in the shape of NS and Transitous, no network.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createSources } from '../lib/sources.mjs';
import { createServer } from '../lib/server.mjs';
import { CARD, COLUMNS, nearby } from '../lib/nearby.mjs';
import { alignRight, width } from '../lib/fit.mjs';

const now = new Date('2026-12-30T15:20:00Z'); // 16:20 in the Netherlands
const HERE = { lat: 51.44, lon: 5.48 };
const north = (m) => HERE.lat + m / 111195;
const utc = (min) => new Date(now.getTime() + min * 60000).toISOString();
const ns = (min) => utc(min + 60).replace('.000Z', '+0100');
const bus = (stop, m, line, to, min, { late = 0, live = true, track = '', mode = 'BUS' } = {}) => ({
  place: { name: stop, lat: north(m), lon: HERE.lon, departure: utc(min + late), scheduledDeparture: utc(min), track, scheduledTrack: track, modes: ['BUS'] },
  mode, realTime: live, headsign: to, routeShortName: line, tripId: `${line}${to}${min}`,
});
const train = (cat, to, min, { late = 0, track = '1', was = track, cancelled = false } = {}) => ({
  direction: to, plannedDateTime: ns(min), actualDateTime: ns(min + late), plannedTrack: was, actualTrack: track, product: { number: '1', categoryCode: cat }, trainCategory: cat, cancelled,
});
const station = (code, lang, m, synoniemen = []) => ({ code, land: 'NL', lat: north(m), lng: HERE.lon, namen: { lang, middel: lang, kort: code }, synoniemen });

let stops; let trains; let down; let seen;
function setup() {
  seen = []; down = {};
  stops = [
    bus('Eindhoven, Kerk', 90, '4', 'Heesterakker', 5, { late: 3 }), bus('Eindhoven, Kerk', 130, '4', 'Airport', 2, { track: 'B' }),
    bus('Eindhoven, Markt', 150, '8', 'Station', 1), bus('Eindhoven, Markt', 150, '9', 'Nuenen', 55, { live: false }),
    bus('Eindhoven, Ver', 400, '12', 'Best', 3), bus('Eindhoven, Verder', 1100, '13', 'Son', 3),
  ];
  trains = { EHS: [train('SPR', 'Weert', 4)], EHV: [train('IC', 'Utrecht Centraal', 6, { late: 2, track: '6', was: '5' }), train('IC', 'Venlo', 9, { cancelled: true }), train('SPR', 'Deurne', 80)] };
  const fetch = async (url) => {
    const u = new URL(url); seen.push(u);
    const ok = (x) => new Response(JSON.stringify(x));
    if (u.hostname.includes('ns.nl')) {
      if (u.pathname.endsWith('stations')) return ok({ payload: [station('EHV', 'Eindhoven Centraal', 700, ['Eindhoven']), station('EHS', 'Eindhoven Strijp-S', 300), station('BET', 'Best', 9000)] });
      if (down.ns) return new Response('', { status: 503 });
      return ok({ payload: { departures: trains[u.searchParams.get('station')] ?? [] } });
    }
    if (down.ov) return new Response('', { status: 503 });
    const [lat] = u.searchParams.get('center').split(',').map(Number);
    return ok({ stopTimes: stops.filter((s) => Math.abs(s.place.lat - lat) * 111195 <= Number(u.searchParams.get('radius'))) });
  };
  const data = new Map(); let clock = now;
  const handle = createServer({
    sourcesFor: (nsKey) => createSources({ nsKey, contact: 'test', fetch }),
    store: { get: async (k) => data.get(k), set: async (k, v) => { data.set(k, structuredClone(v)); } }, clock: () => clock,
  });
  const call = async (path, body, key = 'ns-key-0123456789abcdef') => {
    const r = await handle(new Request(`https://x${path}`, { method: 'POST', body: JSON.stringify({ key, ...body }) }));
    return { status: r.status, ...await r.json() };
  };
  return { call, data, at: (min) => { clock = new Date(now.getTime() + min * 60000); }, near: (x) => call('/api/nearby', { ...HERE, ...x }), hide: (add, key) => call('/api/ignore', { add }, key) };
}
const line = (l, to, mode = 'bus') => ({ kind: 'line', mode, line: l, ...(to && { to }) });

test('closest stop and station, both sides of the road joined', async () => {
  const s = setup(); const a = await s.near();
  assert.equal(a.clock, '16:20');
  assert.deepEqual(a.bus, { title: 'Kerk, 90 m', times: ['16:22', '16:25'], names: ['4 Airport', '4 Heesterakker'], info: ['op tijd, perron B', '+3'] });
  assert.deepEqual(a.train, { title: 'Eindhoven Strijp-S, 300 m', times: ['16:24'], names: ['SPR Weert'], info: ['op tijd, spoor 1'] });
  assert.equal(seen.filter((u) => u.pathname.endsWith('stoptimes')).length, 1, 'no wider search when something is close');
  assert.equal(seen.filter((u) => u.pathname.endsWith('departures')).length, 1, 'only the closest station is asked');
});
test('ignoring one direction keeps the other, without a direction hides both', async () => {
  const s = setup(); await s.hide(line('4', 'heesterakker'));
  assert.deepEqual((await s.near()).bus.names, ['4 Airport']);
  await s.hide(line('4')); const a = await s.near();
  assert.equal(a.bus.title, 'Markt, 150 m', 'a stop with only ignored lines is skipped');
  assert.deepEqual(a.bus.info, ['op tijd', 'plan']);
});
test('ignored stop, and looking further when everything close is ignored', async () => {
  const s = setup(); await s.hide({ kind: 'stop', name: 'Eindhoven, Kerk' }); assert.equal((await s.near()).bus.title, 'Markt, 150 m');
  await s.hide({ kind: 'stop', name: 'Eindhoven, Markt' }); assert.equal((await s.near()).bus.title, 'Ver, 400 m');
  await s.hide(line('12')); assert.equal((await s.near()).bus.title, 'Verder, 1,1 km');
  await s.hide(line('13')); const a = await s.near(); assert.match(a.bus.names.join(' '), /Geen bus in de buurt/); assert.equal(a.train.names.length, 1);
});
test('ignored station, and a train line does not hide a bus line', async () => {
  const s = setup(); await s.hide({ kind: 'station', code: 'EHS', name: 'x' });
  const a = await s.near();
  assert.equal(a.train.title, 'Eindhoven Centraal, 700 m');
  assert.deepEqual(a.train.info, ['+2, spoor 6!', 'vervalt'], 'changed track and cancelled train; 80 minutes ahead is left out');
  await s.hide(line('4', '', 'train')); assert.equal((await s.near()).bus.title, 'Kerk, 90 m');
});
test('the phone gets every line once, in a form it can send back', async () => {
  const s = setup(); stops.push(bus('Eindhoven, Kerk', 90, '4', 'Airport', 20), ...[1, 2, 3, 4].map((n) => bus('Eindhoven, Kerk', 90, `5${n}`, 'X', 30 + n)));
  const a = await s.near(); assert.equal(a.bus.names.length, 4);
  const [stop, st] = a.near; assert.equal(stop.lines.length, 6, 'also lines that do not fit on the glasses');
  for (const e of [...stop.lines, stop.entry, st.entry, ...st.lines]) assert.equal((await s.hide(e)).status, 200, JSON.stringify(e));
  assert.equal((await s.near()).bus.title, 'Markt, 150 m');
});
test('show again, no doubles, and nonsense is refused', async () => {
  const s = setup(); await s.hide(line('4')); assert.equal((await s.hide(line('4'))).ignore.length, 1);
  assert.deepEqual((await s.call('/api/ignore', { remove: line('4') })).ignore, []);
  for (const e of [null, {}, 'x', { kind: 'line', mode: 'bus' }, { kind: 'line', mode: 'plane', line: '4' }, { kind: 'stop', name: '  ' }, { kind: 'station', code: '../x' }, { kind: 'line', mode: 'bus', line: {} }]) assert.equal((await s.hide(e)).status, 400, JSON.stringify(e));
  assert.deepEqual((await s.hide({ ...line('4'), extra: 'x'.repeat(999) })).ignore, [line('4')]);
  for (let i = 0; i < 99; i += 1) await s.hide(line(`n${i}`));
  assert.equal((await s.hide(line('one more'))).status, 422);
});
test('one source down: the other is shown and the problem is named', async () => {
  let s = setup(); down.ov = true; let a = await s.near();
  assert.match(a.bus.names.join(' '), /transitous/); assert.deepEqual(a.train.names, ['SPR Weert']);
  assert.equal((await s.call('/api/widget')).title, 'Geen busdata'); assert.match((await s.call('/api/cards')).wideBusNames, /transitous/);
  s = setup(); down.ns = true; a = await s.near();
  assert.match(a.train.names.join(' '), /ns\.nl/); assert.equal(a.bus.names.length, 2);
  down.ov = true; s.at(1); a = await s.near({ lat: 51.45 }); assert.equal(a.status, 502); assert.match(a.message, /transitous/);
});
test('no location, and nothing within 1200 m', async () => {
  const s = setup(); assert.equal((await s.near({ lat: null })).status, 400); assert.equal((await s.near({ lat: 95 })).status, 400);
  stops = []; const a = await s.near(); assert.equal(a.status, 200); assert.equal(a.bus.title, 'Bus'); assert.match(a.bus.names[0], /^Geen bus/);
  assert.deepEqual(seen.filter((u) => u.pathname.endsWith('stoptimes')).map((u) => u.searchParams.get('radius')), ['200', '500', '1200']);
});
test('saving settings keeps the ignore list and the fields that were not sent', async () => {
  const s = setup(); await s.hide(line('4')); const user = [...s.data.keys()].find((k) => k.startsWith('user/'));
  s.data.set(user, { home: 'Tilburg', margin: 7 });
  await s.call('/api/settings', {}); assert.deepEqual(s.data.get(user), { home: 'Tilburg', margin: 7 });
  await s.call('/api/settings', { home: '' }); assert.deepEqual(s.data.get(user), { margin: 7 });
  assert.equal((await s.near()).ignore.length, 1);
});
test('users do not see each other, and the location is rounded', async () => {
  const s = setup(); await s.hide(line('4')); const other = 'ns-key-other-0123456789';
  assert.deepEqual((await s.call('/api/nearby', HERE, other)).ignore, []);
  await s.near({ lat: 51.4400049 }); const own = JSON.stringify([...s.data]); assert.ok(!own.includes('51.44000')); assert.ok(!own.includes('ns-key'));
});
test('widget: the same rows for the last known place, with its age', async () => {
  const s = setup(); assert.equal((await s.call('/api/widget')).names, 'Open G2 OV');
  await s.hide(line('4', 'Airport')); await s.near(); s.at(1);
  const w = await s.call('/api/widget');
  assert.equal(w.title, 'Bij je om 16:20'); assert.equal(w.timesLong, '16:24\n\n16:25'); assert.equal(w.hero, 'SPR Weert op tijd');
  assert.equal(w.foot, 'Kerk 90 m, Eindhoven Strijp-S 300 m');
  s.at(24 * 60); assert.equal((await s.call('/api/widget')).title, 'Bij je op 30-12');
});
test('no column wraps, on the glasses and on the widget', async () => {
  const s = setup(); const long = 'Sint-Michielsgestel via Den Dungen en Ziekenhuis WWWWWW';
  stops = [1, 2, 3, 4].map((i) => bus(`Eindhoven, ${long}`, 90, `31${i}`, `Veldhoven, ${long}`, i, { late: 15, track: 'AB12' }));
  trains.EHS = [1, 2, 3, 4].map((i) => train('IC', long, i, { late: 125, track: '10-11a', was: '3' })); trains.EHS.forEach((x) => { x.actualDateTime = ns(50); });
  const a = await s.near();
  for (const half of [a.bus, a.train]) {
    assert.ok(width(half.title) <= COLUMNS.title); assert.match(half.title, / m$/, 'the distance is never cut off');
    for (const c of ['times', 'names', 'info']) { assert.equal(half[c].length, 4); for (const l of half[c]) assert.ok(width(l) <= COLUMNS[c], l); }
  }
  assert.match(a.train.info[0], /10-11a!$/, 'the track is never cut off');
  const w = await s.call('/api/widget'); const layout = JSON.parse(readFileSync(new URL('../work/trip-planner/widget-layout.json', import.meta.url)));
  for (const v of [layout.card, layout.expanded]) for (const c of v.textObject) {
    const lines = w[c.containerName].split('\n'); assert.ok(lines.length * 28 <= c.height, c.containerName);
    for (const l of lines) assert.ok(width(l) <= c.width, `${c.containerName}: ${l}`);
  }
});
test('new widget: two cards like the app, with the clock and the age of the place', async () => {
  const s = setup(); assert.equal((await s.call('/api/cards')).cardBusNames, 'Open G2 OV');
  await s.near(); let w = await s.call('/api/cards');
  assert.equal(w.cardBusTitle, '  Kerk, 90 m'); assert.equal(w.cardBusTimes, '  16:22\n  16:25'); assert.match(w.cardBusInfo, /^ +16:20\nop tijd, B\n\+3$/);
  assert.match(w.wideBusInfo, /perron B/); assert.doesNotMatch(w.cardTrainInfo, /gps/);
  s.at(10); w = await s.call('/api/cards'); assert.match(w.cardBusInfo, /^ +16:30/); assert.match(w.cardTrainInfo, /^ +gps 16:20/);
  s.at(24 * 60); assert.match((await s.call('/api/cards')).wideTrainInfo, /^ +gps 30-12/);
});
test('new widget: no line wraps and no card gets a scroll bar', async () => {
  const s = setup(); const long = 'Sint-Michielsgestel via Den Dungen en Ziekenhuis WWWWWW';
  stops = [1, 2, 3, 4].map((i) => bus(`Eindhoven, ${long}`, 90, `31${i}`, long, i, { late: 15, track: 'AB12' }));
  trains.EHS = [1, 2, 3, 4].map((i) => train('IC', long, i, { track: '11a', was: '3' }));
  await s.near(); const layout = JSON.parse(readFileSync(new URL('../even-app/public/widget/layout.json', import.meta.url)));
  for (const at of [0, 30]) {
    s.at(at); const w = await s.call('/api/cards');
    for (const v of [layout.card, layout.expanded]) for (const c of v.textObject) {
      assert.ok(c.content.length <= 32 && Buffer.byteLength(w[c.containerName]) <= 512);
      const lines = w[c.containerName].split('\n'); const edge = 2 * (c.borderWidth ?? 0);
      assert.ok(lines.length * 27 <= c.height - edge, c.containerName);
      for (const l of lines) if (!/^ {3}/.test(l)) assert.ok(width(l) <= c.width - edge, `${c.containerName}: ${l}`);
    }
  }
  assert.ok(CARD.info < 112); assert.equal(alignRight('19:31', 172).trimStart(), '19:31');
});
test('a destination that is too long loses its route, not half a word', async () => {
  const s = setup(); stops = [bus('Eindhoven, Kerk', 90, '401', 'Eindhoven Airport via Strijp-S', 3), bus('Eindhoven, Kerk', 90, '8', 'Acht via Best', 4)];
  assert.deepEqual((await s.near()).bus.names, ['401 Eindhoven Airport', '8 Acht via Best']);
  assert.equal((await s.call('/api/cards')).cardBusNames, '401 Airport\n8 Acht via Best', 'the small widget also drops the town you are in');
});
test('the choice itself needs no network', () => {
  const row = { kind: 'bus', line: '1', name: 'A', actual: now, planned: now };
  const a = nearby({ stops: [{ name: 'Leeg', distance: 1, rows: [] }, { name: 'Vol', distance: 2, rows: [row] }], stations: [], ignore: [], now });
  assert.equal(a.bus.name, 'Vol'); assert.equal(a.train, null);
});
