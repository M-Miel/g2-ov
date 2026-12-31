import test from 'node:test';
import assert from 'node:assert/strict';
import { parse } from '../lib/parse.mjs';
import { hhmm, localParts } from '../lib/time.mjs';
const now = new Date('2026-12-30T13:00:00+01:00');
const at = (w) => (w ? `${localParts(new Date(w)).d} ${hhmm(w)}` : null);
const trips = [
  ['Ik wil naar Oisterwijk om negen uur', null, 'Oisterwijk', '30 21:00', false],
  ['ik wil morgen om negen uur naar Oisterwijk', null, 'Oisterwijk', '31 09:00', false],
  ['Ik wil morgen voor half negen in Tilburg zijn, route naar Tilburg', null, 'Tilburg', '31 08:30', true],
  ['I want to go to Oisterwijk at 9 am', null, 'Oisterwijk', '31 09:00', false],
  ['I want to go to Utrecht Centraal', null, 'Utrecht Centraal', null, false],
  ['I want to go to Den Bosch by 17:30', null, 'Den Bosch', '30 17:30', true],
  ['route van TU/e naar Eindhoven Airport, aankomst kwart over drie', 'TU/e', 'Eindhoven Airport', '30 15:15', true],
  ['ik wil naar huis', null, 'huis', null, false],
  ['Hoe kom ik in Den Haag? ik wil naar Den Haag vanaf Eindhoven Centraal', 'Eindhoven Centraal', 'Den Haag', null, false],
  ['take me from Eindhoven to Breda tomorrow morning', 'Eindhoven', 'Breda', '31 08:00', false],
  ['I want to be there by 9, take me to Breda tomorrow', null, 'Breda', '31 09:00', true],
];
for (const [s, from, to, when, arriveBy] of trips) test(s, () => {
  const r = parse(s, now);
  assert.deepEqual([r.type, r.from, r.to, at(r.when), r.arriveBy], ['trip', from, to, when, arriveBy]);
});
const boards = [
  ['show me the buses leaving Eindhoven Centraal', 'Eindhoven Centraal', ['bus'], false, null],
  ['show me the trains arriving Eindhoven Centraal', 'Eindhoven Centraal', ['train'], true, null],
  ['show me the buses and trains leaving from Tilburg at 5 pm', 'Tilburg', ['train', 'bus'], false, '30 17:00'],
  ['Laat de bussen zien die vertrekken vanaf Eindhoven Centraal', 'Eindhoven Centraal', ['bus'], false, null],
  ['laat de treinen zien die aankomen op Oisterwijk', 'Oisterwijk', ['train'], true, null],
  ['treinen vanaf Eindhoven Centraal om half zes', 'Eindhoven Centraal', ['train'], false, '30 17:30'],
  ['vertrektijden Tilburg', 'Tilburg', ['train', 'bus', 'tram'], false, null],
  ['trains to Eindhoven', 'Eindhoven', ['train'], false, null],
];
for (const [s, place, modes, arrivals, when] of boards) test(s, () => {
  const r = parse(s, now);
  assert.deepEqual([r.type, r.place, r.modes, r.arrivals, at(r.when)], ['board', place, modes, arrivals, when]);
});
for (const [s, mode] of [['fiets', 'bike'], ['met de fiets', 'bike'], ['ik ga lopen', 'walk'], ['de bus', 'bus'], ['take the bus', 'bus'], ['bike', 'bike'], ['Walking please', 'walk']]) test(`answer: ${s}`, () => assert.deepEqual([parse(s, now).type, parse(s, now).mode], ['mode', mode]));
for (const [s, to, mode] of [['ik wil met de fiets naar Oisterwijk om 9 uur', 'Oisterwijk', 'bike'], ['I want to go to Breda by bike', 'Breda', 'bike'], ['ik wil naar Tilburg met de bus', 'Tilburg', 'bus'], ['ik wil lopend naar Tilburg', 'Tilburg', 'walk']]) test(s, () => { const r = parse(s, now); assert.deepEqual([r.type, r.to, r.mode], ['trip', to, mode]); });
test('buses are still a list, not an answer', () => assert.equal(parse('bussen vanaf Eindhoven Centraal', now).type, 'board'));
test('unknown', () => assert.equal(parse('hoe oud is de koning', now).type, 'unknown'));
