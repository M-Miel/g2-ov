// Notice texts copied from real Transitous answers of 31 December 2026.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { noticesFor } from '../lib/notices.mjs';
import { wrap, width } from '../lib/fit.mjs';

const lasting = [{ start: '2026-12-01T00:00:00Z', end: '2027-01-31T00:00:00Z' }];
const alert = (headerText, descriptionText = '', x = {}) => ({ headerText, descriptionText, effect: 'UNKNOWN_EFFECT', impactPeriod: lasting, ...x });
const ride = (mode, line, stops, x = {}) => ({ mode, line, label: line, stops, dep: new Date('2026-12-31T12:00:00Z'), arr: new Date('2026-12-31T12:30:00Z'), ...x });
const kinds = (r, ...alerts) => noticesFor([{ ...r, alerts }], 'nl').map((n) => n.kind);
const bus = (line, x) => ride('BUS', line, ['A', 'B'], x);
const train = (...stops) => ride('REGIONAL_RAIL', 'IC35', stops);

test('what does not touch your trip is left out', () => {
  assert.deepEqual(kinds(
    train('Eindhoven Centraal', 'Tilburg'),
    alert('Staking schoonmakers / Strike by cleaning staff', 'Vanwege een staking van een deel van de schoonmakers vragen wij u om uw afval mee te nemen.'),
    alert('Eindhoven - Roermond.', 'Door werkzaamheden: tussen Eindhoven Centraal en Roermond rijden er bussen.'),
  ), []);
  assert.deepEqual(kinds(
    bus('4'),
    alert('Het reisinformatiesysteem wordt vernieuwd. Vertrekinfo mogelijk onjuist.'),
    alert('Let op: nieuwe dienstregeling busvervoer Oost-Brabant; www.bravo.info'),
    alert('U-OV: er rijden geen nachtlijnen tijdens de jaarwisseling.', '', { effect: 'NO_SERVICE' }),
  ), []);
});

test('only your own line', () => {
  const stops = alert('Lijnen 5, 300, 309 en 312 stoppen niet bij deze halte');
  assert.deepEqual(kinds(bus('309'), stops), ['stop']);
  assert.deepEqual(kinds(bus('30'), stops), []);
  const detour = alert('Door een afsluiting Giessenbaan rijdt bus 8 een andere route');
  assert.deepEqual(kinds(bus('8'), detour), ['detour']);
  assert.deepEqual(kinds(ride('TRAM', '8', ['A']), detour), [], 'tram 8 is not bus 8');
  const last = alert('CXX: op oudejaarsavond vertrekken de laatste bussen rond 20.00 uur. Lijn 190 rijdt wel door.');
  assert.deepEqual(kinds(bus('48'), last), ['early']);
  assert.deepEqual(kinds(bus('190'), last), []);
});

test('track work: only when you ride that stretch, while it lasts', () => {
  const work = alert('Groningen - Delfzijl.', 'Door werkzaamheden: tussen Groningen en Delfzijl rijden er bussen.');
  assert.deepEqual(kinds(train('Groningen', 'Appingedam', 'Delfzijl'), work), ['bus']);
  assert.deepEqual(kinds(train('Groningen', 'Assen'), work), []);
  const during = (start, end) => ({ ...work, impactPeriod: [{ start, end }] });
  assert.deepEqual(kinds(train('Groningen', 'Delfzijl'), during('2027-01-25T22:00:00Z', '2027-01-26T04:00:00Z')), []);
  assert.deepEqual(kinds(train('Groningen', 'Delfzijl'), during('2026-12-05T16:04:00Z', '1970-01-01T00:00:00Z')), ['bus'], '1970 means no end yet');
});

test('service on 31 December: with the time, and only on that day', () => {
  const last = alert('Oudejaarsavond na 20:00 uur geen treinen');
  const r = train('Eindhoven Centraal', 'Tilburg');
  const [n] = noticesFor([{ ...r, alerts: [last] }], 'nl');
  assert.deepEqual([n.kind, n.at], ['early', '20:00']);
  assert.deepEqual(kinds({ ...r, dep: new Date('2026-12-20T12:00:00Z'), arr: new Date('2026-12-20T13:00:00Z') }, last), []);
});

test('one language, no doubles, own line first', () => {
  const both = alert('Bus N84 rijdt om vanaf halte Centraal Station. Details: gvb.nl -- Bus N84 runs a diverted route from Centraal Station. Details: gvb.nl');
  const r = { ...bus('N84'), alerts: [alert('Alle bussen rijden een andere route'), both, both] };
  assert.deepEqual(noticesFor([r, r], 'nl').map((n) => n.text), ['Bus N84 rijdt om vanaf halte Centraal Station. Details: gvb.nl', 'Alle bussen rijden een andere route']);
  assert.match(noticesFor([r], 'en')[0].text, /^Bus N84 runs a diverted route/);
});

test('strange notices do not break a trip', () => {
  assert.deepEqual(kinds(bus('4'), {}, { headerText: null }, { headerText: '', effect: 'DETOUR' }), []);
});

test('wrap fills lines without passing the edge', () => {
  const lines = wrap('Vanwege oudejaarsavond rijden vanavond na ongeveer 20:00 uur geen treinen. '.repeat(3), 540, 2);
  assert.equal(lines.length, 2);
  assert.ok(lines.every((l) => width(l) <= 540));
  assert.match(lines[1], /\.\.\.$/);
  assert.deepEqual(wrap('', 540, 2), []);
});

test('widget layout: inside the screen, no overlap, within limits, every box has data', () => {
  const read = (f) => JSON.parse(readFileSync(new URL(`../even-app/public/widget/${f}`, import.meta.url)));
  const layout = read('layout.json');
  const manifest = read('manifest.json');
  for (const [name, screen] of [['card', 352], ['expanded', 576]]) {
    const v = layout[name];
    const all = [...v.textObject, ...(v.imageObject ?? [])];
    assert.equal(v.containerTotalNum, all.length);
    assert.ok(v.textObject.length <= 8);
    assert.equal(new Set(all.map((c) => c.containerID)).size, all.length);
    all.forEach((a, i) => {
      const n = a.containerName;
      assert.ok(a.xPosition + a.width <= screen && a.yPosition + a.height <= 288, n);
      // A card (with a border) lies behind the texts on purpose; texts themselves stay apart.
      for (const b of all.slice(i + 1).filter((x) => !x.borderWidth && !a.borderWidth)) {
        const apart = a.xPosition + a.width <= b.xPosition || b.xPosition + b.width <= a.xPosition
          || a.yPosition + a.height <= b.yPosition || b.yPosition + b.height <= a.yPosition;
        assert.ok(apart, `${name}: ${n} over ${b.containerName}`);
      }
      assert.ok(manifest.bindings[n] && manifest.data.responseMap[n] && manifest.defaultData.response[n], n);
    });
  }
});
