// What leaves near you: the closest stop and the closest station that still have something you want to see.
import { hhmm, localParts } from './time.mjs';
import { OvError, norm } from './sources.mjs';
import { fit, width, wrap } from './fit.mjs';
import { boardRow, short, words } from './ov.mjs';

const ROWS = 4; // per half of the screen
const AHEAD = 60 * 60000;
const STATIONS = 3; // how many stations to try before giving up
const t = words('nl');

// Column widths on the glasses. even-app/src/glasses.js draws the columns slightly wider.
export const COLUMNS = { title: 380, times: 58, names: 316, info: 164 };

const clip = (v) => (typeof v === 'string' ? v.trim().slice(0, 120) : '');

/** An entry for the ignore list with only known fields, or null if it makes no sense. */
export function cleanEntry(raw) {
  const [kind, mode, line, to, name, code] = ['kind', 'mode', 'line', 'to', 'name', 'code'].map((k) => clip(raw?.[k]));
  if (kind === 'line') return ['bus', 'train'].includes(mode) && line ? { kind, mode, line, ...(to && { to }) } : null;
  if (kind === 'stop') return norm(name) ? { kind, name } : null;
  if (kind === 'station') return /^[a-z0-9]{1,8}$/i.test(code) ? { kind, code: code.toUpperCase(), name: name || code.toUpperCase() } : null;
  return null;
}

export const entryId = (e) => (e.kind === 'line' ? `line|${e.mode}|${e.line.toLowerCase()}|${e.to ? norm(e.to) : '*'}`
  : e.kind === 'stop' ? `stop|${norm(e.name)}` : `station|${e.code}`);

const lineEntry = (row) => ({ kind: 'line', mode: row.kind, line: row.line, to: row.name });

/** Says for a departure at a stop or station whether it should be shown. */
function filterFor(ignore, now) {
  const ids = new Set(ignore.map(entryId));
  const place = (p) => !ids.has(entryId(p.code ? { kind: 'station', code: p.code } : { kind: 'stop', name: p.name }));
  const row = (r) => r.actual >= now - 60000 && r.actual <= now.getTime() + AHEAD
    && !ids.has(entryId(lineEntry(r))) && !ids.has(entryId({ ...lineEntry(r), to: '' }));
  return { place, wanted: (r, p) => place(p) && row(r) };
}

/** Picks the closest stop and station with something left to show. Both lists are sorted by distance. */
export function nearby({ stops, stations, ignore, now }) {
  const { wanted } = filterFor(ignore, now);
  const pick = (places) => {
    for (const p of places) {
      const rows = p.rows.filter((r) => wanted(r, p)).sort((a, b) => a.actual - b.actual);
      if (rows.length) return { ...p, rows: rows.slice(0, ROWS), lines: [...new Map(rows.map((r) => [entryId(lineEntry(r)), r])).values()] };
    }
    return null;
  };
  return { bus: pick(stops), train: pick(stations) };
}

/** Asks both sources at once. If one fails, the other is still shown and the failure is named. */
export async function findNearby(src, { lat, lon, ignore, now }) {
  const { place, wanted } = filterFor(ignore, now);
  const [stops, stations] = await Promise.allSettled([
    src.nearbyStops(lat, lon, wanted),
    (async () => {
      const near = (await src.nearestStations(lat, lon, STATIONS + ignore.length)).filter(place).slice(0, STATIONS);
      const found = [];
      for (const s of near) { // one by one: the closest is almost always enough
        const rows = await src.nsBoard(s, false);
        found.push({ ...s, rows });
        if (rows.some((r) => wanted(r, s))) break;
      }
      return found;
    })(),
  ]);
  const problem = ({ status, reason }) => {
    if (status === 'fulfilled') return '';
    if (!(reason instanceof OvError)) console.error(reason);
    return reason instanceof OvError ? reason.message : 'Er ging iets mis.';
  };
  const errors = { bus: problem(stops), train: problem(stations) };
  return {
    ...nearby({ stops: stops.value ?? [], stations: stations.value ?? [], ignore, now }), errors,
    down: errors.bus && errors.train ? [...new Set([errors.bus, errors.train])].join('\n') : '',
  };
}

const distance = (m) => (m < 1000 ? `${Math.round(m / 10) * 10} m` : `${(m / 1000).toFixed(1).replace('.', ',')} km`);
/** The name gives way before the distance does. */
function heading(p) {
  const tail = `, ${distance(p.distance)}`;
  return fit(short(p.name), COLUMNS.title - width(tail)) + tail;
}

/** Too long? Then the route goes first: "Airport via Strijp-S" becomes "Airport". */
function destination({ line, name }) {
  const full = `${line} ${name}`;
  return fit(width(full) <= COLUMNS.names ? full : full.replace(/ via .*$/i, ''), COLUMNS.names);
}

/** One half of the glasses screen. Every line fits its column, so rows cannot shift. */
function half(p, { title, none, error }, now) {
  if (!p) return { title, times: [], names: wrap(error || none, COLUMNS.names, ROWS), info: [] };
  const rows = p.rows.map((r) => boardRow(r, t, now));
  const info = (r) => {
    const options = r.track ? [`${r.status}, ${r.kind === 'train' ? t.track : t.bay} ${r.track}`, `${r.status}, ${r.track}`] : [r.status];
    return fit(options.find((o) => width(o) <= COLUMNS.info) ?? options.at(-1), COLUMNS.info);
  };
  return {
    title: heading(p), times: rows.map((r) => fit(r.time, COLUMNS.times)),
    names: rows.map(destination), info: rows.map(info),
  };
}

const forPhone = (p, kind) => p && {
  kind, name: p.name, distance: distance(p.distance),
  entry: kind === 'train' ? { kind: 'station', code: p.code, name: p.name } : { kind: 'stop', name: p.name },
  lines: p.lines.map(lineEntry),
};

/** The glasses screen, plus everything the phone page can hide. */
export function toScreen(a, now) {
  return {
    clock: hhmm(now),
    bus: half(a.bus, { title: 'Bus', none: 'Geen bus in de buurt in het komende uur', error: a.errors.bus }, now),
    train: half(a.train, { title: 'Trein', none: 'Geen trein in de buurt in het komende uur', error: a.errors.train }, now),
    near: [forPhone(a.bus, 'bus'), forPhone(a.train, 'train')].filter(Boolean),
  };
}

/** The same departures as one list by time, for the widget. */
export function toBoard(a, seenAt, now) {
  const [then, today] = [localParts(seenAt), localParts(now)];
  const sameDay = then.y === today.y && then.mo === today.mo && then.d === today.d;
  const rows = [a.bus, a.train].flatMap((p) => p?.rows ?? []).sort((x, y) => x.actual - y.actual).slice(0, 7);
  return {
    type: 'board', title: sameDay ? `Bij je om ${hhmm(seenAt)}` : `Bij je op ${then.d}-${then.mo}`,
    alarm: a.errors.bus ? 'Geen busdata' : a.errors.train ? 'Geen treindata' : '', warning: '',
    sub: a.errors.bus || a.errors.train || [a.bus, a.train].filter(Boolean).map((p) => `${short(p.name)} ${distance(p.distance)}`).join(', ') || 'Niets in de buurt',
    rows: rows.map((r) => boardRow(r, t, now)),
  };
}
