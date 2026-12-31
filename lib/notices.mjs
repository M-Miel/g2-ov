// Picks the notices that matter for one ride. Transitous passes on what operators write, and they rarely fill in
// the effect ("UNKNOWN_EFFECT"), so the text decides: what happens, to which line, between which stations, and when.
import { localParts } from './time.mjs';

const EFFECT = { NO_SERVICE: 'none', REDUCED_SERVICE: 'less', DETOUR: 'detour', STOP_MOVED: 'stop', SIGNIFICANT_DELAYS: 'delay', MODIFIED_SERVICE: 'changed' };
const VEHICLE = '(?:trein(?:en)?|bus(?:sen)?|trams?|metro\'?s?|nachtlijnen|intercity\'?s?|sprinters?|trains?|buses)';
const KINDS = [ // first match wins
  ['early', /(?:laatste|eindigt|tot (?:ongeveer|circa|ca\.?)|\bna|last|after)\b.{0,60}?\b(\d{1,2})(?:[:.](\d\d))?\s*(?:u\b|uur)/i],
  ['bus', /rijden er (?:\S+ )?(?:stop|snel)?bussen|vervangend|replacement bus/i],
  ['detour', /rijd(?:t|en) om\b(?!\s*\d)|andere route|omleiding|omgeleid|ingekorte route|divert/i],
  ['stop', /stop(?:t|pen) (?:hier )?niet|haltes?\b.{0,40}\bverval|vervallen haltes?|not served/i],
  ['less', new RegExp(String.raw`(?:minder|fewer) (?:\S+ )?(?:vaak|${VEHICLE})|dienstregeling aangepast`, 'i')],
  ['none', new RegExp(String.raw`(?:geen|no) (?:\S+ ){0,2}?${VEHICLE}|rijd(?:t|en) (?:\S+ )?niet\b|not running|vervalt`, 'i')],
  ['delay', /extra reistijd|vertraging|delays?\b/i],
];
const LINE = String.raw`[A-Z]?\d{1,3}[A-Z]?`;
const LINES = new RegExp(String.raw`\b(bus(?:sen)?|trams?|lijn(?:en)?|metro)\s+(${LINE}(?:(?:\s*[,/&]\s*|\s+en\s+|\s+and\s+)+${LINE})*)(?![\d.:])(\s+rijdt wel|\s+rijden wel)?`, 'gi');
const MODE = { b: ['BUS', 'COACH'], t: ['TRAM'], m: ['SUBWAY'] };
const RAIL_LIKE = /RAIL|LONG_DISTANCE|SUBURBAN/;
const plain = (s) => String(s ?? '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();

/** "Utrecht - Den Haag; Utrecht - Leiden." is how NS titles track work. Returns the stretches, or null for other titles. */
function stretches(title) {
  if (!/^[\p{Lu}'].*\.$/u.test(title) || !(title.includes(' - ') || /centraal\.$/i.test(title))) return null;
  return title.slice(0, -1).split(/;\s*/).map((x) => x.split(' - ').map(plain));
}

function active(alert, from, to) {
  const list = alert.impactPeriod ?? [];
  return !list.length || list.some((p) => {
    const start = p.start ? new Date(p.start) : 0;
    const end = p.end ? new Date(p.end) : 0;
    return start <= to && (end <= start || end >= from); // some operators send 1970 for "no end yet"
  });
}

/** Dutch and English are often in one text, split by " -- " or " / ". */
function inLanguage(text, lang) {
  let parts = text.split(/\s+--\s+/);
  if (parts.length === 1) { const p = text.split(' / '); if (p.length === 2 && /\b(?:the|by|due|no|not)\b/i.test(p[1])) parts = p; }
  return parts[lang === 'en' ? parts.length - 1 : 0].replace(/\s+/g, ' ').trim();
}

/** ride: { mode, line, dep, arr, stops: [names] }. Returns { kind, at, own, text } or null. */
function judge(alert, ride, lang) {
  if (!active(alert, ride.dep, ride.arr)) return null;
  const title = String(alert.headerText ?? '').replace(/\s+/g, ' ').trim();
  const body = String(alert.descriptionText ?? '').replace(/\s+/g, ' ').trim();
  const cut = /…$|\.\.\.$/.test(title);
  const all = cut && body ? body : `${title} ${body}`;
  // The new timetable is already in the planner.
  if (/nieuwe dienstregeling|new timetable/i.test(title)) return null;
  if (/oude?jaar|jaarwisseling|nieuwjaar|new year/i.test(all)) {
    const { mo, d } = localParts(ride.dep);
    if (!((mo === 12 && d === 31) || (mo === 1 && d === 1))) return null;
  }
  const line = String(ride.line ?? '').toUpperCase();
  if (/nachtlijn/i.test(title) && !/^N/.test(line)) return null;
  let own = false;
  const named = [...all.matchAll(LINES)].map(([, word, list, still]) => ({
    modes: MODE[word[0].toLowerCase()], still: Boolean(still), hit: list.toUpperCase().split(/[^A-Z0-9]+/).includes(line),
  })).map((x) => ({ ...x, hit: x.hit && (!x.modes || x.modes.includes(ride.mode)) }));
  if (named.some((x) => x.still && x.hit)) return null; // "Lijn 190 rijdt wel door"
  const about = named.filter((x) => !x.still);
  if (about.length) { if (!about.some((x) => x.hit)) return null; own = true; }

  const work = stretches(title);
  if (work) {
    // Track work counts if your ride covers two ends of one stretch, or uses the one station it is about.
    if (!RAIL_LIKE.test(ride.mode)) return null;
    const stops = ride.stops.map(plain);
    const covered = (ends) => new Set(ends.map((e) => stops.findIndex((s) => s === e || s.startsWith(`${e} `))).filter((i) => i >= 0)).size;
    if (!work.some((ends) => covered(ends) >= Math.min(2, ends.length))) return null;
    own = true;
  }
  let kind = null; let at = '';
  for (const text of [title, body]) {
    for (const [name, r] of KINDS) {
      const m = !kind && text.match(r);
      if (m) { kind = name; if (name === 'early') at = `${m[1].padStart(2, '0')}:${m[2] ?? '00'}`; }
    }
  }
  kind ??= EFFECT[alert.effect] ?? null;
  if (!kind) return null;
  const text = inLanguage((work || cut) && body ? body : title, lang).replace(/^Door (?:herstel)?werkzaamheden: /i, '');
  if (!text) return null;
  return { kind, at, own, text: text[0].toUpperCase() + text.slice(1) };
}

/** Only what may be needed later, so that a saved trip stays small. */
export const keepRelevant = (alerts, ride) => (alerts ?? []).filter((a) => judge(a, ride, 'nl')).slice(0, 4)
  .map(({ headerText, descriptionText, effect, impactPeriod }) => ({ headerText, descriptionText: descriptionText?.slice(0, 400), effect, impactPeriod }));

/** Notices for a whole trip, without doubles. Those about your own line or stretch come first. */
export function noticesFor(rides, lang) {
  const found = new Map();
  for (const ride of rides) {
    for (const a of ride.alerts ?? []) {
      const n = judge(a, ride, lang);
      if (n && !found.has(n.text)) found.set(n.text, { ...n, line: ride.label });
    }
  }
  return [...found.values()].sort((a, b) => b.own - a.own);
}
