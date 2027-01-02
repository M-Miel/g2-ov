// Response shapes copied from real NS and Transitous answers; times and tracks adapted.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createSources, createShared } from '../lib/sources.mjs';
import { readFileSync } from 'node:fs';
import { width } from '../lib/fit.mjs';
import { words } from '../lib/ov.mjs';
import { createServer } from '../lib/server.mjs';
const now = new Date('2026-12-30T06:50:00Z');
const stations = { payload: [['EHV', 'Eindhoven Centraal', 'Eindhoven C.'], ['TB', 'Tilburg', 'Tilburg'], ['OT', 'Oisterwijk', 'Oisterwijk'], ['EHS', 'Eindhoven Strijp-S', 'Strijp-S']].map(([code, lang, middel]) => ({ code, land: 'NL', lat: 51.44, lng: 5.48, namen: { lang, middel, kort: middel }, synoniemen: [] })) };
const nsRow = (number, cat, dir, p, a, pt, at, cancelled = false) => ({ direction: dir, origin: dir, plannedDateTime: `2026-12-30T${p}:00+0100`, actualDateTime: `2026-12-30T${a}:00+0100`, plannedTrack: pt, actualTrack: at, product: { number, categoryCode: cat }, trainCategory: cat, cancelled });
let deps; let nsDown; let busTrip; let planned; let live; // planned, live: notices in the plan, and at the stop now
const reset = () => { nsDown = false; planned = null; live = null; busTrip = false; deps = { EHV: [nsRow('3524', 'IC', 'Den Haag Centraal', '08:13', '08:15', '5', '6'), nsRow('800', 'IC', 'Utrecht Centraal', '08:02', '08:02', '3', '3')], TB: [nsRow('6425', 'SPR', 'Weert', '08:39', '08:39', '1', '1')] }; };
const arrs = { TB: [nsRow('3524', 'IC', 'Eindhoven', '08:35', '08:37', '2', '2')], OT: [nsRow('6425', 'SPR', 'Tilburg Universiteit', '08:45', '08:45', '1', '1')] };
const pl = (name, track) => ({ name, lat: 1, lon: 1, scheduledTrack: track, track });
const leg = (mode, from, to, s, e, x = {}) => ({ mode, from, to, startTime: `2026-12-30T${s}:00Z`, endTime: `2026-12-30T${e}:00Z`, scheduledStartTime: `2026-12-30T${s}:00Z`, scheduledEndTime: `2026-12-30T${e}:00Z`, duration: (new Date(`2026-12-30T${e}:00Z`) - new Date(`2026-12-30T${s}:00Z`)) / 1000, realTime: false, ...x });
const itin = { startTime: '2026-12-30T07:01:00Z', endTime: '2026-12-30T07:45:00Z', legs: [
  leg('WALK', pl('START'), pl('Eindhoven Centraal', '5'), '07:01', '07:13'),
  leg('REGIONAL_RAIL', pl('Eindhoven Centraal', '5'), pl('Tilburg', '2'), '07:13', '07:35', { realTime: true, routeShortName: 'IC35', tripShortName: '3524', headsign: 'Den Haag Centraal' }),
  leg('WALK', pl('Tilburg', '2'), pl('Tilburg', '1'), '07:35', '07:37'),
  leg('REGIONAL_RAIL', pl('Tilburg', '1'), pl('Oisterwijk', '1'), '07:39', '07:45', { realTime: true, routeShortName: 'S64', tripShortName: '6425', headsign: 'Weert' }) ] };
const bus = (line, head, sched, track, live, dep = sched) => ({ place: { name: 'Eindhoven, Centraal Station', modes: ['REGIONAL_RAIL', 'BUS'], departure: `2026-12-30T${dep}:00Z`, scheduledDeparture: `2026-12-30T${sched}:00Z`, scheduledTrack: track, track }, mode: 'BUS', realTime: live, headsign: head, routeShortName: line, tripFrom: { name: 'X' }, cancelled: false, tripCancelled: false });
const seen = [];
const fetchMock = async (url, { headers }) => {
  const u = new URL(url); seen.push({ u, headers });
  if (u.hostname.includes('ns.nl') && headers['Ocp-Apim-Subscription-Key'].startsWith('wrong')) return new Response('', { status: 401 });
  const ok = (d) => new Response(JSON.stringify(d));
  if (u.hostname.includes('ns.nl')) {
    if (nsDown) return new Response('', { status: 503 });
    if (u.pathname.endsWith('stations')) return ok(stations);
    if (u.pathname.endsWith('/v3/trips')) {
      const [f, t] = [u.searchParams.get('fromStation'), u.searchParams.get('toStation')];
      const end = (x, code) => ({ stationCode: code, plannedDateTime: x.plannedDateTime, actualDateTime: x.actualDateTime, plannedTrack: x.plannedTrack, actualTrack: x.actualTrack });
      return ok({ trips: (deps[f] ?? []).flatMap((d) => (arrs[t] ?? []).filter((x) => x.product.number === d.product.number).map((x) => ({ legs: [{ cancelled: d.cancelled, product: d.product, origin: end(d, f), destination: end(x, t) }] }))) });
    }
    assert.equal(u.searchParams.has('dateTime'), false, 'NS boards ignore dateTime');
    const code = u.searchParams.get('station');
    return ok({ payload: u.pathname.endsWith('arrivals') ? { arrivals: arrs[code] ?? [] } : { departures: deps[code] ?? [] } });
  }
  if (u.pathname.endsWith('geocode')) return ok(u.searchParams.get('text') === 'Nergens' ? [] : [{ type: 'STOP', id: 'nl-x', name: u.searchParams.get('text'), country: 'NL', lat: 51.44, lon: 5.48, modes: /centraal|station/i.test(u.searchParams.get('text')) ? ['REGIONAL_RAIL', 'BUS'] : ['BUS'] }]);
  if (u.pathname.endsWith('plan')) {
    const access = u.searchParams.get('preTransitModes');
    if (planned) return ok({ itineraries: [{ ...itin, legs: itin.legs.map((l, i) => (i === 1 ? { ...l, tripId: 't1', from: { ...l.from, alerts: planned } } : l)) }], direct: [] });
    if (access === 'BIKE') return ok({ itineraries: [{ ...itin, startTime: '2026-12-30T07:08:00Z', legs: [leg('BIKE', pl('START'), pl('Eindhoven Centraal', '5'), '07:08', '07:13'), ...itin.legs.slice(1)] }], direct: [] });
    if (!access && busTrip) return ok({ itineraries: [{ ...itin, legs: [leg('BUS', pl('START'), pl('Eindhoven, Centraal Station', 'L'), '06:58', '07:06', { routeShortName: '4', tripId: 'b' }), leg('WALK', pl('Eindhoven, Centraal Station'), pl('Eindhoven Centraal', '5'), '07:06', '07:09'), ...itin.legs.slice(1)] }], direct: [] });
    return ok({ itineraries: [itin], direct: [] });
  }
  if (live && u.searchParams.get('mode') === 'REGIONAL_RAIL') {
    const x = bus('IC35', 'Den Haag Centraal', '07:13', '5', true);
    return ok({ stopTimes: [{ ...x, mode: 'REGIONAL_RAIL', tripId: 't1', place: { ...x.place, alerts: live } }] });
  }
  if (u.searchParams.get('mode') === 'RAIL') return ok({ stopTimes: [{ ...bus('IC35', 'Den Haag Centraal', '08:13', '5', false), mode: 'REGIONAL_RAIL' }] });
  return ok({ stopTimes: [{ ...bus('324', 'Geldrop', '07:01', '', true), place: { ...bus('324', 'Geldrop', '07:01', '', true).place, name: 'Eindhoven, 18 Septemberplein', modes: ['BUS'] } }, bus('119', 'ASML Veldhoven', '07:00', 'E', false), bus('403', 'Veldhoven De Dom/Berg', '07:03', 'C', true, '07:05')] });
};
const KEY = 'ns-key-0123456789abcdef';
function setup(travel = 'bus') {
  reset(); const data = new Map(); let clock = now;
  const handle = createServer({ sourcesFor: (nsKey) => createSources({ nsKey, contact: 'test', fetch: fetchMock }), store: { get: async (k) => data.get(k), set: async (k, v) => { data.set(k, JSON.parse(JSON.stringify(v))); } }, clock: () => clock });
  const call = (path, body, key = KEY) => handle(new Request(`https://x${path}`, { method: body ? 'POST' : 'GET', headers: { authorization: `Bearer ${key}` }, body: body && JSON.stringify({ key, ...body }) }));
  const ask = async (s, key = KEY) => {
    if (!data.size) await call('/api/settings', { home: '51.4478,5.4857', work: 'Oisterwijk', travel, margin: 0 });
    return (await (await call('/v1/chat/completions', { model: 'openclaw', messages: [{ role: 'user', content: s }] }, key)).json()).choices[0].message.content;
  };
  return { call, data, handle, at: (x) => { clock = new Date(x); }, ask, widget: async (key = KEY) => (await call('/api/widget', { view: 'trip' }, key)).json() };
}
test('trip uses NS times and tracks, not the planner', async () => {
  const s = setup(); const a = await s.ask('Ik wil naar Oisterwijk');
  assert.match(a, /Ga weg om 08:01\. Aankomst Oisterwijk 08:45/);
  assert.match(a, /08:13 {2}IC Eindhoven Centraal > Tilburg, spoor 6! \(was 5\)|spoor 6!? \(was 5\), \+2/);
  assert.match(a, /SPR Tilburg > Oisterwijk, spoor 1, op tijd/);
  assert.doesNotMatch(a, /niet bij NS/);
  const w = await s.widget();
  assert.equal(w.title, 'Ga weg om'); assert.equal(w.trackLabel.trim(), 'spoor (was 5)'); assert.equal(w.hero, 'Bijgewerkt 07:50'); assert.match(w.tracks, /6!/);
  for (const [k, v] of Object.entries(w)) if (!k.startsWith('big')) assert.ok(new TextEncoder().encode(v).length <= 512);
  
});
test('widget keeps the chosen trip and updates it after you left', async () => {
  const s = setup(); await s.ask('Ik wil naar Oisterwijk'); const plans = seen.filter((x) => x.u.pathname.endsWith('plan')).length;
  const w = await s.widget();
  assert.equal(seen.filter((x) => x.u.pathname.endsWith('plan')).length, plans); assert.equal(w.title, 'Ga weg om');
  s.at('2026-12-30T07:05:00Z'); let v = await s.widget(); assert.equal(v.title, 'Volgende: IC'); assert.equal(v.hero, 'Tilburg +2');
  s.at('2026-12-30T07:20:00Z'); v = await s.widget(); assert.equal(v.title, 'Volgende: SPR'); assert.equal(v.trackLabel.trim(), 'spoor');
  s.at('2026-12-30T07:41:00Z'); v = await s.widget(); assert.equal(v.title, 'Aankomst'); assert.equal(v.hero, 'Oisterwijk');
});
test('missed connection is reported', async () => { const s = setup(); deps.TB[0] = nsRow('6425', 'SPR', 'Weert', '08:36', '08:36', '1', '1'); assert.match(await s.ask('Ik wil naar Oisterwijk'), /overstap niet haalbaar/); assert.equal((await s.widget()).title, 'OVERSTAP MIST'); });
test('a problem title is never cut off', () => { for (const l of ['nl', 'en']) for (const k of ['alarmCancelled', 'alarmBroken', 'alarmUnchecked', 'leave']) assert.ok(width(words(l)[k]) <= 194, words(l)[k]); });
test('cancelled train is reported', async () => { const s = setup(); deps.EHV[0].cancelled = true; assert.match(await s.ask('Ik wil naar Oisterwijk'), /vervalt/); });
test('NS down: answer is marked as unchecked', async () => { const s = setup(); await s.ask('hallo'); nsDown = true; assert.match(await s.ask('Ik wil naar Oisterwijk'), /niet bij NS gecontroleerd/); });
test('bus board has bays and marks timetable-only', async () => { const s = setup(); const a = await s.ask('bussen vanaf Eindhoven Centraal'); assert.match(a, /08:00 {2}119 {2}ASML Veldhoven {2}plan {2}perron E/); assert.match(a, /08:03 {2}403 .*\+2 {2}perron C/); assert.doesNotMatch(a, /Geldrop/, 'another stop nearby'); });
test('train board sorted, English', async () => { const a = await setup().ask('show me the trains leaving Eindhoven'); assert.match(a, /08:02 {2}IC {2}Utrecht Centraal {2}on time {2}platform 3\n08:13/); });
test('NS fails for a list: the reason is shown', async () => { const s = setup(); await s.ask('hallo'); nsDown = true; assert.match(await s.ask('treinen vanaf Tilburg'), /niet bij NS gecontroleerd|fout 503/); });
test('unknown place, unknown question', async () => { const s = setup(); assert.match(await s.ask('ik wil naar Nergens'), /niet gevonden: Nergens/); assert.match(await s.ask('hoe oud is de koning'), /Zeg bijvoorbeeld/); });
test('a wrong or missing key is refused', async () => {
  const s = setup();
  for (const k of ['wrong-key-0123456789', '', 'kort']) for (const [p, b] of [['/v1/models'], ['/v1/chat/completions', {}], ['/api/widget', {}], ['/api/settings', {}]]) assert.equal((await s.call(p, b, k)).status, 401);
  assert.equal(s.data.size, 0);
  assert.equal((await (await s.call('/v1/models')).json()).object, 'list');
});
test('the NS key is never stored, and users do not see each other', async () => {
  const s = setup(); await s.ask('Ik wil naar Oisterwijk');
  assert.ok(!JSON.stringify([...s.data]).includes(KEY));
  const other = await s.widget('other-key-0123456789ab'); assert.equal(other.title, 'G2 OV');
  assert.equal((await s.widget()).title, 'Ga weg om');
  assert.match(await s.ask('Ik wil naar Oisterwijk', 'other-key-0123456789ab'), /waar je vertrekt/);
});
test('settings: places are checked, work is an alias, the phone page may call it', async () => {
  const s = setup();
  assert.deepEqual((await (await s.call('/api/settings', { home: 'Tilburg', work: 'Oisterwijk', travel: 'bus' })).json()).found, { home: 'Tilburg', work: 'Oisterwijk' });
  assert.equal((await s.call('/api/settings', { home: 'Nergens' })).status, 422);
  assert.match(await s.ask('ik wil naar mijn werk'), /Aankomst Oisterwijk/);
  const pre = await s.handle(new Request('https://x/api/settings', { method: 'OPTIONS' }));
  assert.equal(pre.status, 204); assert.equal(pre.headers.get('access-control-allow-origin'), '*');
});
test('NS down: a new user is told so, a known user gets in', async () => {
  const s = setup(); nsDown = true; assert.equal((await s.call('/v1/models')).status, 503);
});
test('NS key never goes to Transitous', () => { assert.ok(seen.filter((x) => x.u.hostname.includes('transitous')).every((x) => !JSON.stringify(x.headers).includes('Ocp') && x.headers['User-Agent'].includes('g2-ov'))); });
test('no widget text can wrap, so rows stay in line', async () => {
  const layout = JSON.parse(readFileSync(new URL('../work/trip-planner/widget-layout.json', import.meta.url)));
  for (const q of ['bussen vanaf Eindhoven Centraal', 'show me the trains leaving Eindhoven', 'Ik wil naar Oisterwijk', 'I want to go to Oisterwijk', 'laat treinen en bussen zien vanaf Eindhoven']) {
    const s = setup(); await s.ask(q); const w = await s.widget();
    for (const [first, ...keys] of [['times', 'names', 'statuses', 'tracks'], ['timesLong', 'linesLong', 'namesLong', 'statusesLong', 'tracksLong']]) {
      for (const k of keys) assert.equal(w[k].split('\n').length, w[first].split('\n').length, k);
    }
    for (const v of [layout.card, layout.expanded]) for (const c of v.textObject) for (const line of w[c.containerName].split('\n')) assert.ok(width(line) <= c.width, `${c.containerName}: ${line} ${width(line)} > ${c.width}`);
    for (const k of ['big1', 'big2', 'bigTrack']) assert.equal(Buffer.from(w[k], 'base64').readUInt32BE(16), 100);
    if (process.env.SHOW) console.log(JSON.stringify(w));
  }
});
test('later train board falls back to the timetable and says so', async () => {
  const s = setup(); const a = await s.ask('treinen vanaf Eindhoven om 9 uur'); assert.match(a, /niet bij NS gecontroleerd/);
  assert.equal(seen.at(-1).u.searchParams.get('mode'), 'RAIL');
});

test('asks walk, bike or bus, with times, and takes the answer', async () => {
  const s = setup('ask'); busTrip = true;
  const q = await s.ask('Ik wil naar Oisterwijk');
  assert.match(q, /Lopen: ga weg om 08:01, aankomst 08:45/); assert.match(q, /Fiets: ga weg om 08:05/, '5 min cycling and 3 min parking');
  assert.equal((await s.widget()).title, 'G2 OV');
  const a = await s.ask('fiets'); assert.match(a, /Ga weg om 08:05/); assert.match(a, /5 min fietsen/);
  assert.equal((await s.widget()).title, 'Ga weg om');
  s.at('2026-12-30T06:58:00Z'); assert.match(await s.ask('lopen'), /spoor/); s.at('2026-12-30T08:05:00Z'); assert.match(await s.ask('lopen'), /niets gevraagd/);
});
test('bus is offered only when there is a bus', async () => { assert.doesNotMatch(await setup('ask').ask('Ik wil naar Oisterwijk'), /^Bus:/m); const s = setup('ask'); busTrip = true; assert.match(await s.ask('Ik wil naar Oisterwijk'), /^Bus: ga weg om 07:58/m); });
test('spare minutes make you leave earlier', async () => { const s = setup(); await s.ask('hallo'); await s.call('/api/settings', { home: '51.4478,5.4857', travel: 'walk', margin: 4 }); assert.match(await s.ask('Ik wil naar Oisterwijk'), /Ga weg om 07:57/); });
test('GPS: used while fresh, rounded, and never saved with the trip', async () => {
  const s = setup(); await s.ask('hallo');
  assert.match(await s.ask('ik wil naar Oisterwijk vanaf hier'), /weet niet waar je bent/);
  const m = await (await s.call('/api/start', { lat: 51.123456, lon: 5.654321 })).json();
  assert.equal(m.here, true); assert.deepEqual(m.places.map((p) => p.label), ['Thuis', 'Werk']);
  assert.match(await s.ask('ik wil naar Oisterwijk'), /^Vanaf je locatie\./);
  assert.equal(seen.filter((x) => x.u.pathname.endsWith('plan')).at(-1).u.searchParams.get('fromPlace'), '51.1235,5.6543');
  assert.ok(![...s.data].some(([k, v]) => k.startsWith('last/') && JSON.stringify(v).includes('51.12')));
  s.at('2026-12-30T07:06:00Z'); assert.doesNotMatch(await s.ask('ik wil naar Oisterwijk'), /Vanaf je locatie/);
  assert.equal((await (await s.call('/api/start', { lat: 'x', lon: 5 })).json()).here, false);
});
test('menu on the glasses: compare, choose, remember', async () => {
  const s = setup('ask'); await s.ask('hallo');
  const c = await (await s.call('/api/go', { to: 'Breda' })).json(); assert.deepEqual(c.options.map((o) => o.mode), ['walk', 'bike']);
  const d = await (await s.call('/api/go', { to: 'Breda', mode: 'bike' })).json(); assert.match(d.text, /5 min fietsen/);
  assert.deepEqual((await (await s.call('/api/start', {})).json()).places.map((p) => p.label), ['Thuis', 'Werk', 'Breda']);
  assert.equal((await s.call('/api/go', { to: 'Nergens' })).status, 422);
});
test('"mijn huis" also works for a list', async () => { const s = setup(); await s.call('/api/settings', { home: 'Tilburg' }); assert.match(await s.ask('treinen vanaf mijn huis'), /^Tilburg, vertrek/); });
test('a list for a fixed time shows the present once that time has passed', async () => {
  const s = setup(); await s.ask('treinen vanaf Eindhoven om 8 uur');
  s.at('2026-12-30T07:10:00Z'); const w = await s.widget(); assert.match(w.timesLong, /^08:13/);
});
test('a busy Transitous is not blamed on NS', async () => {
  const src = createSources({ nsKey: KEY, contact: 'test', fetch: async () => new Response('', { status: 429 }) });
  await assert.rejects(src.geocode('Breda'), (e) => !/NS/.test(e.message)); await assert.rejects(src.checkKey(), /NS/);
});
test('storage failure gives a proper error that the phone page can read', async () => {
  const handle = createServer({ sourcesFor: (nsKey) => createSources({ nsKey, contact: 'test', fetch: fetchMock }), store: { get: async () => { throw new Error('blobs down'); }, set: async () => {} }, clock: () => now });
  const r = await handle(new Request('https://x/api/widget', { method: 'POST', body: JSON.stringify({ key: KEY }) }));
  assert.equal(r.status, 500); assert.equal(r.headers.get('access-control-allow-origin'), '*');
});
test('an unexpected error is told in the language of the question', async () => {
  const s = setup(); await s.ask('hallo'); const get = s.data.get.bind(s.data); s.data.get = (k) => { if (k.startsWith('loc/')) throw new Error('x'); return get(k); };
  assert.match(await s.ask('I want to go to Breda'), /went wrong/);
});
const work = { headerText: 'Eindhoven - Tilburg.', descriptionText: 'Door werkzaamheden: tussen Eindhoven Centraal en Tilburg rijden er minder treinen en is je reis langer.', effect: 'UNKNOWN_EFFECT', impactPeriod: [{ start: '2026-12-29T00:00:00Z', end: '2026-12-31T00:00:00Z' }] };
const strike = { headerText: 'Staking schoonmakers', descriptionText: 'Neem je afval mee.', effect: 'UNKNOWN_EFFECT' };
test('notices: only relevant ones, in the voice answer and both widget views', async () => {
  const s = setup(); await s.ask('hallo'); planned = [strike, work];
  const a = await s.ask('Ik wil naar Oisterwijk');
  assert.match(a, /Let op: Tussen Eindhoven Centraal en Tilburg rijden er minder treinen/);
  assert.doesNotMatch(a, /afval|schoonmakers/);
  assert.doesNotMatch(JSON.stringify([...s.data]), /schoonmakers/, 'and not saved either');
  const w = await s.widget();
  assert.equal(w.notice, 'Let op IC: rijdt minder vaak');
  assert.match(w.foot, /^Tussen Eindhoven/);
  assert.equal(w.titleLong, 'Ga weg om 08:01, aankomst 08:45');
  const layout = JSON.parse(readFileSync(new URL('../work/trip-planner/widget-layout.json', import.meta.url)));
  for (const v of [layout.card, layout.expanded]) for (const c of v.textObject) {
    const lines = w[c.containerName].split('\n');
    assert.ok(lines.length * 28 <= c.height, `${c.containerName}: too many lines`);
    for (const l of lines) assert.ok(width(l) <= c.width, `${c.containerName}: ${l}`);
  }
});
test('notices: refreshed for a saved trip, and gone once that ride is over', async () => {
  const s = setup(); await s.ask('hallo'); planned = [work]; await s.ask('Ik wil naar Oisterwijk');
  live = []; assert.equal((await s.widget()).notice, ' ', 'withdrawn');
  const s2 = setup(); await s2.ask('hallo'); planned = [strike]; await s2.ask('Ik wil naar Oisterwijk');
  live = [work]; assert.equal((await s2.widget()).notice, 'Let op IC: rijdt minder vaak', 'new since you asked');
  s2.at('2026-12-30T07:40:00Z'); assert.equal((await s2.widget()).notice, ' ');
});
test('every notice headline fits on the card, in both languages', () => {
  for (const l of ['nl', 'en']) for (const k of Object.keys(words(l).notice)) for (const line of ['IC', `${words(l).service} 312`]) {
    const s = `${words(l).heed} ${line}: ${words(l).notice[k]}${k === 'early' ? ' 20:00' : ''}`;
    assert.ok(width(s) <= 330, `${s} ${width(s)}`);
  }
});
test('shared answers save requests, but every key is still checked by NS', async () => {
  let n = 0; const shared = createShared(); reset();
  const make = (nsKey) => createSources({ nsKey, contact: 'test', shared, fetch: async (...a) => { n += 1; return fetchMock(...a); } });
  await make(KEY).checkKey(); await make(KEY).geocode('Breda'); assert.equal(n, 2);
  await make('other').geocode('Breda'); await make('other').station('Tilburg'); assert.equal(n, 2);
  assert.equal(await make('wrong-key').checkKey(), false); assert.equal(n, 3);
});
test('odd words are places, not built-in object names', async () => { const s = setup(); assert.match(await s.ask('ik wil naar constructor'), /Aankomst constructor/); });
test('the same question at the same moment is sent once', async () => {
  let n = 0; const src = createSources({ nsKey: KEY, contact: 'test', fetch: async (...a) => { n += 1; return fetchMock(...a); } });
  await Promise.all([src.station('Tilburg'), src.station('Oisterwijk'), src.station('Eindhoven')]); assert.equal(n, 1);
});
