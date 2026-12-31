// Turns a spoken Dutch or English sentence into a request. No AI model needed.
//   board: "laat de bussen zien die vertrekken vanaf Eindhoven Centraal"
//   trip:  "ik wil naar Oisterwijk om negen uur"
import { fromLocal, localParts } from './time.mjs';

const NUM = {
  een: 1, 'één': 1, twee: 2, drie: 3, vier: 4, vijf: 5, zes: 6, zeven: 7, acht: 8, negen: 9, tien: 10,
  elf: 11, twaalf: 12, dertien: 13, veertien: 14, vijftien: 15, zestien: 16, zeventien: 17, achttien: 18,
  negentien: 19, twintig: 20, eenentwintig: 21, 'tweeëntwintig': 22, tweeentwintig: 22, 'drieëntwintig': 23,
  drieentwintig: 23, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
  eleven: 11, twelve: 12, vijfentwintig: 25, dertig: 30, vijfendertig: 35, veertig: 40, vijfenveertig: 45, vijftig: 50,
  fifteen: 15, twenty: 20, thirty: 30, forty: 40, fifty: 50,
};
const words = Object.keys(NUM).sort((a, b) => b.length - a.length).join('|');
const N = `(\\d{1,2}|${words})`;
const num = (s) => (/^\d+$/.test(s) ? Number(s) : NUM[s.toLowerCase()]);
const B = '(?<![\\p{L}\\d])';
const E = '(?![\\p{L}\\d])';
// The group matters: without it "a|b" only checks the start of a and the end of b, and "nu" eats into "Nuenen".
const re = (s) => new RegExp(`${B}(?:${s})${E}`, 'iu');

const LEAD = '(?:(?:om|at|voor|before|by|tegen|rond|around|uiterlijk|vanaf|from|after|na)\\s+)?';
const TIMES = [
  [re(`${LEAD}(\\d{1,2})[:.](\\d{2})(?:\\s*uur)?(?:\\s*(am|pm))?`), (m) => [Number(m[1]), Number(m[2]), m[3]]],
  [re(`${LEAD}kwart over ${N}(?:\\s*uur)?`), (m) => [num(m[1]), 15]],
  [re(`${LEAD}kwart voor ${N}(?:\\s*uur)?`), (m) => [num(m[1]) - 1, 45]],
  [re(`${LEAD}quarter past ${N}(?:\\s*(am|pm))?`), (m) => [num(m[1]), 15, m[2]]],
  [re(`${LEAD}quarter to ${N}(?:\\s*(am|pm))?`), (m) => [num(m[1]) - 1, 45, m[2]]],
  [re(`${LEAD}half past ${N}(?:\\s*(am|pm))?`), (m) => [num(m[1]), 30, m[2]]],
  [re(`${LEAD}${N} (?:minuten )?over half ${N}`), (m) => [num(m[2]) - 1, 30 + num(m[1])]],
  [re(`${LEAD}${N} (?:minuten )?voor half ${N}`), (m) => [num(m[2]) - 1, 30 - num(m[1])]],
  [re(`${LEAD}half ${N}(?:\\s*uur)?`), (m) => [num(m[1]) - 1, 30]], // Dutch: half negen = 8:30
  [re(`${LEAD}${N} (?:minuten )?over ${N}(?:\\s*uur)?`), (m) => [num(m[2]), num(m[1])]],
  [re(`${LEAD}${N} (?:minuten )?voor ${N}(?:\\s*uur)?`), (m) => [num(m[2]) - 1, 60 - num(m[1])]],
  [re(`${LEAD}${N}\\s*uur(?:\\s+(\\d{1,2}|dertig|vijftien))?`), (m) => [num(m[1]), m[2] ? ({ dertig: 30, vijftien: 15 }[m[2]] ?? Number(m[2])) : 0]],
  [re(`${LEAD}${N}\\s*(am|pm|o'?clock)`), (m) => [num(m[1]), 0, /^[ap]m$/i.test(m[2]) ? m[2] : undefined]],
  [re(`(?:om|at|before|by|tegen|voor|uiterlijk) ${N}`), (m) => [num(m[1]), 0]],
];

// "over tien minuten" is a wait, but "tien over negen" and "kwart over tien" are times.
const WAIT = `(?<!(?:${N}|kwart|half|minuten)\\s+)(?:over|in)\\s+`;
const WAITS = [
  [re(`${WAIT}(?:een |half )?(?:half uur(?:tje)?|an hour)`), (m) => (/half/i.test(m[0]) ? 30 : 60)],
  [re(`${WAIT}anderhalf uur`), () => 90],
  [re(`${WAIT}(?:een )?kwartier(?:tje)?`), () => 15],
  [re(`${WAIT}(?:drie kwartier|three quarters of an hour)`), () => 45],
  [re(`${WAIT}${N}\\s*(?:minuten|minuut|minuutjes|min|minutes?)`), (m) => num(m.at(-1))],
  [re(`${WAIT}${N}\\s*(?:uur(?:tje)?|hours?)`), (m) => num(m.at(-1)) * 60],
];
const DAYS = [['maandag', 'monday'], ['dinsdag', 'tuesday'], ['woensdag', 'wednesday'], ['donderdag', 'thursday'], ['vrijdag', 'friday'], ['zaterdag', 'saturday'], ['zondag', 'sunday']];
const PARTS = { ochtend: 'ochtend', middag: 'middag', avond: 'avond', morning: 'ochtend', afternoon: 'middag', evening: 'avond' };
const WEEKDAY = re(`(volgende week |next week )?(?:(?:op|on|aanstaande|komende|volgende|deze|next|this)\\s+)*(${DAYS.flat().join('|')})\\s?(${Object.keys(PARTS).join('|')})?`);

function takeTime(text, now) {
  let rest = text;
  let day = 0;
  let part = null;
  for (const [r, minutes] of WAITS) {
    const m = rest.match(r);
    if (m) return { rest: rest.replace(r, ' '), when: new Date(now.getTime() + minutes(m) * 60000), raw: '' };
  }
  let step = 1; // days until the same moment comes round again
  const cut = (r, fn) => { const m = rest.match(r); if (m) { fn(m); rest = rest.replace(r, ' '); } };
  cut(re('overmorgen|day after tomorrow'), () => { day = 2; });
  cut(re('morgen(ochtend|middag|avond)'), (m) => { day = 1; part = m[1]; });
  cut(re('tomorrow (morning|afternoon|evening)'), (m) => { day = 1; part = { morning: 'ochtend', afternoon: 'middag', evening: 'avond' }[m[1].toLowerCase()]; });
  cut(re('morgen|tomorrow'), () => { day = 1; });
  cut(WEEKDAY, (m) => {
    const p = localParts(now);
    const today = (new Date(Date.UTC(p.y, p.mo - 1, p.d)).getUTCDay() + 6) % 7;
    const ahead = DAYS.findIndex((d) => d.includes(m[2].toLowerCase())) - today;
    day = m[1] ? ahead + 7 : (ahead + 7) % 7;
    step = 7;
    part = PARTS[m[3]?.toLowerCase()] ?? part;
  });
  cut(re("vanavond|tonight|'s avonds|this evening"), () => { part = 'avond'; });
  cut(re("vanmiddag|this afternoon|'s middags"), () => { part = 'middag'; });
  cut(re("vanochtend|this morning|'s ochtends|'s morgens"), () => { part = 'ochtend'; });
  cut(re('vandaag|today|right now|nu|now'), () => {});

  let clock = null;
  for (const [r, get] of TIMES) {
    const m = rest.match(r);
    if (!m) continue;
    let [h, mi, ap] = get(m);
    if (h < 0) h += 12;
    if (h > 23 || mi > 59 || mi < 0) continue;
    clock = { h, mi, ap: ap?.toLowerCase(), raw: m[0] };
    rest = rest.replace(r, ' ');
    break;
  }
  if (!clock) {
    if (!day && !part) return { rest, when: null, raw: '' };
    const h = { ochtend: 8, middag: 13, avond: 19 }[part] ?? 8;
    const p = localParts(now);
    return { rest, when: fromLocal({ ...p, d: p.d + day, h, mi: 0 }), raw: '' };
  }
  const p = localParts(now);
  let { h } = clock;
  const at = (hour, plus = 0) => fromLocal({ ...p, d: p.d + day + plus, h: hour, mi: clock.mi });
  if (clock.ap === 'pm' && h < 12) h += 12;
  else if (clock.ap === 'am' && h === 12) h = 0;
  else if (!clock.ap && h <= 12) {
    if (part === 'avond' && (h === 12 || h < 5)) { h %= 12; day += 1; } // "vanavond om twaalf uur" is midnight
    else if (part === 'avond' || part === 'middag') { if (h < 12) h += 12; }
    else if (part === 'ochtend') { /* as spoken */ }
    else if (day) { if (h < 6) h += 12; } // "morgen om twee uur" is 14:00
    else {
      // Nothing said: take the first moment that is still ahead of us.
      const slack = new Date(now.getTime() - 5 * 60000);
      const options = [at(h % 24), ...(h < 12 ? [at(h + 12)] : []), at(h % 24, step)];
      return { rest, when: options.find((o) => o >= slack), raw: clock.raw };
    }
  }
  let when = at(h);
  if (!day && when < new Date(now.getTime() - 5 * 60000)) when = at(h, step);
  return { rest, when, raw: clock.raw };
}

const FILLER = new Set('de het ik ga met doe maar neem the i take will graag please bus ov'.split(' '));
const MODES = [
  ['bike', re('(?:met de |op de |per |by )?(?:fiets|fietsen|fietsend|bike|biking|bicycle|cycling|cycle)')],
  ['walk', re('(?:te voet|on foot|(?:ga |wil )?(?:lopen|lopend|wandelend|walking|walk))')],
  ['bus', re('(?:met de bus|met het openbaar vervoer|met het ov|by bus|with the bus|take the bus)')],
];

const ARRIVE = re('aankomst|aankomen|aan te komen|er zijn|be there|to arrive|arrive|arriving|arrival|uiterlijk');
const ENGLISH = re('the|show|want|to|from|leaving|departing|arriving|trains?|buses|at|me');

const clean = (s) => s
  .replace(re('(?:laat|toon|geef|show|give|please|alsjeblieft|graag|zien|gaan|toe|en|and|wil|moet|er|zijn|be|there|arrive|arriving|aankomen|aankomst|to arrive|met|by|before|voor|at|om)$'), ' ')
  .replace(/^\s*(?:de|het|the|station van|bushalte|halte|bus stop)\s+/iu, '')
  .replace(/[?!.,]+/g, ' ').replace(/\s+/g, ' ').trim();
const tidy = (s) => { let a = s.replace(/_/g, ' '); let b = clean(a); while (a !== b) { a = b; b = clean(a); } return b; };

// Names with a word in them that otherwise separates origin and destination.
const NAMES = re("hoek van holland|kop van zuid|bergen op zoom|wijk bij duurstede");
const NAMES_ALL = new RegExp(NAMES.source, 'giu');
const hide = (s) => s.replace(NAMES_ALL, (m) => m.replace(/ /g, '_'));

export function parse(input, now = new Date()) {
  const text = ` ${String(input).normalize('NFC').replace(/[?!,;]/g, ' ').replace(/\.(?!\d)/g, ' ').replace(/\s+/g, ' ')} `;
  const lang = ENGLISH.test(text) && !re('de|het|een|ik|naar|vanaf|bussen|treinen|uur').test(text) ? 'en' : 'nl';
  const timed = takeTime(text, now);
  const { when, raw } = timed;
  let rest = hide(timed.rest.replace(/\s+/g, ' '));
  let mode = null;
  for (const [name, r] of MODES) if (!mode && r.test(rest)) { mode = name; rest = rest.replace(r, ' ').replace(/\s+/g, ' '); }
  // A bare "fiets" or "de bus" answers the question that was just asked.
  if (!when && rest.split(/\s+/).every((w) => !w || FILLER.has(w.toLowerCase())) && (mode || re('bus|ov').test(rest))) {
    return { type: 'mode', mode: mode ?? 'bus', lang };
  }

  const wantsTrain = re('trein(?:en)?|trains?|sprinters?|intercity\'?s?').test(rest);
  const wantsBus = re('bus|bussen|buses').test(rest);
  const wantsTram = re('trams?|metro\'?s?|subway').test(rest);
  const vehicle = wantsTrain || wantsBus || wantsTram;
  const travel = re('ik wil|ik moet|ik ga|wil ik|breng me|route|reis|hoe kom ik|plan|i want|i need|i have to|take me|get me|how do i get|directions|go to').test(rest);

  if (travel || (!vehicle && re('naar|to').test(rest))) {
    // Origin first, so "van TU/e naar Oisterwijk" and "naar X vanaf Y" both work.
    const both = rest.match(re('(?:van|vanaf|vanuit|from)\\s+(.+?)\\s+(?:naar|to)\\s+(.+)'));
    const reverse = rest.match(re('(?:naar|to)\\s+(?!go|get|be|arrive|travel)(.+?)\\s+(?:vanaf|vanuit|van|from)\\s+(.+)'));
    const only = rest.match(new RegExp(`.*${B}(?:naar|to)\\s+(?!(?:go|get|be|arrive|travel)\\s)(.+)`, 'iu'));
    const pair = both ? [both[1], both[2]] : reverse ? [reverse[2], reverse[1]] : only ? [null, only[1]] : null;
    const to = pair && tidy(pair[1]);
    if (to) {
      const arriveBy = Boolean(when) && (ARRIVE.test(rest) || /^(?:voor|before|by|tegen|uiterlijk)\s/iu.test(raw.trim()));
      return { type: 'trip', from: pair[0] ? tidy(pair[0]) : null, to, when, arriveBy, mode, lang };
    }
  }
  if (vehicle || re('vertrek\\p{L}*|vertrektijden|departures?|arrivals?|aankomsten').test(rest)) {
    const arrivals = re('aankom\\p{L}*|aankomst\\p{L}*|arriving|arrive|arrivals?|binnenkomen').test(rest);
    const m = rest.match(new RegExp(`.*${B}(?:vanaf|vanuit|van|uit|from|bij|op|at|in|naar|to|on)\\s+(.+)`, 'iu'))
      ?? rest.match(new RegExp(`.*${B}(?:leaving|departing|arriving|vertrekken|vertrekkend|aankomen|aankomend|departures?|arrivals?|vertrektijden)\\s+(.+)`, 'iu'));
    const pair = rest.match(re('(?:van|vanaf|vanuit|from)\\s+(.+?)\\s+(?:naar|to)\\s+.+'));
    const place = pair ? tidy(pair[1]) : m ? tidy(m[1].replace(re('vertrek\\p{L}*|aankom\\p{L}*|leaving|departing|arriving|arrive'), ' ')) : null;
    const modes = [wantsTrain && 'train', wantsBus && 'bus', wantsTram && 'tram'].filter(Boolean);
    return { type: 'board', place, arrivals, modes: modes.length ? modes : ['train', 'bus', 'tram'], when, lang };
  }
  return { type: 'unknown', lang };
}
