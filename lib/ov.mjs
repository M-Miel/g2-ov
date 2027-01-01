// Answers a parsed request with one table that both the voice reply and the widget use.
import { hhmm, minutesBetween } from './time.mjs';
import { OvError, isRail } from './sources.mjs';
import { fit, width, wrap } from './fit.mjs';
import { keepRelevant, noticesFor } from './notices.mjs';
import { tiles } from './digits.mjs';

const T = {
  nl: { onTime: 'op tijd', cancelled: 'vervalt', plan: 'plan', walk: 'lopen', bike: 'fietsen', leave: 'Ga weg om', arrive: 'Aankomst', track: 'spoor', bay: 'perron', from: 'Vertrek', to: 'Aankomst', none: 'Geen ritten gevonden', later: 'Of later: ga weg om', nsMissing: 'Let op: trein niet bij NS gecontroleerd', broken: 'Let op: overstap niet haalbaar', was: 'was', help: 'Zeg bijvoorbeeld: "bussen vanaf Eindhoven Centraal" of "ik wil naar Oisterwijk om 9 uur".', oops: 'Er ging iets mis. Probeer het opnieuw.', where: 'Vanaf welke halte of welk station?', home: 'Zeg ook waar je vertrekt, of vul Thuis in bij G2 OV.', at: 'rond', next: 'Volgende:', here: 'Vanaf je locatie', opt: { walk: 'Lopen', bike: 'Fiets', bus: 'Bus' }, pick: 'Zeg: "Hey Even, fiets", "lopen" of "bus".', nothing: 'Ik had je niets gevraagd. Zeg eerst waar je heen wilt.', noGps: 'Ik weet niet waar je bent. Open G2 OV op je bril of telefoon.', alarmCancelled: 'RIT VERVALT', alarmBroken: 'OVERSTAP MIST', alarmUnchecked: 'Niet via NS', updated: 'Bijgewerkt', lang: 'nl', heed: 'Let op', service: 'lijn', notice: { early: 'laatste rit ca.', bus: 'vervangende bus', detour: 'andere route', stop: 'halte vervalt', less: 'rijdt minder vaak', none: 'rijdt deels niet', delay: 'extra reistijd', changed: 'rijdt anders' } },
  en: { onTime: 'on time', cancelled: 'cancel', plan: 'plan', walk: 'walk', bike: 'cycling', leave: 'Leave at', arrive: 'Arrive', track: 'platform', bay: 'bay', from: 'Departures', to: 'Arrivals', none: 'No services found', later: 'Or later: leave at', nsMissing: 'Note: train not checked with NS', broken: 'Note: connection will be missed', was: 'was', help: 'Try: "buses leaving Eindhoven Centraal" or "I want to go to Oisterwijk at 9".', oops: 'Something went wrong. Please try again.', where: 'From which stop or station?', home: 'Also say where you start, or set your home in G2 OV.', at: 'around', next: 'Next:', here: 'From your location', opt: { walk: 'Walk', bike: 'Bike', bus: 'Bus' }, pick: 'Say: "Hey Even, bike", "walk" or "bus".', nothing: 'Nothing to choose yet. First say where you want to go.', noGps: 'Location unknown. Open G2 OV on your glasses or phone.', alarmCancelled: 'CANCELLED', alarmBroken: 'MISSED CHANGE', alarmUnchecked: 'Not via NS', updated: 'Updated', lang: 'en', heed: 'Note', service: 'line', notice: { early: 'last ride ca.', bus: 'replacement bus', detour: 'other route', stop: 'stop closed', less: 'runs less often', none: 'partly not running', delay: 'extra travel time', changed: 'changed service' } },
};
export const words = (lang) => T[lang] ?? T.nl;

const access = (l) => l.mode === 'WALK' || l.mode === 'BIKE';
const PARK = 3; // minutes to park a bike

export function status(r, t, now) {
  if (r.cancelled) return t.cancelled;
  if (!r.live) return t.plan;
  const late = minutesBetween(r.planned, r.actual);
  // Nobody knows yet whether a train of hours ahead runs on time.
  if (!late && now && r.planned - now > 2 * 3600000) return t.plan;
  return late > 0 ? `+${late}` : late < 0 ? String(late) : t.onTime;
}
export const track = (r) => (r.cancelled ? '' : r.plannedTrack && r.track !== r.plannedTrack ? `${r.track}!` : r.track);

/** "Eindhoven, Centraal Station" to "Centraal Station" when the town is obvious. */
const brief = (s) => s.replace(/ Centraal$/, '');
export const short = (s) => s.replace(/^[^,]+,\s*/, '');

/** One departure as both views show it. */
export const boardRow = (r, t, now) => ({ time: hhmm(r.planned), line: r.line, name: short(r.name), status: status(r, t, now), track: track(r), kind: r.kind, was: track(r).endsWith('!') ? r.plannedTrack : '' });

export async function board(req, src, now) {
  const t = words(req.lang);
  if (!req.place) throw new OvError(t.where);
  const when = req.when ? new Date(req.when) : null;
  const jobs = [];
  let title = null;
  let warning = '';
  const st = req.modes.includes('train') ? await src.station(req.place) : null;
  if (st) {
    title = st.namen.lang;
    jobs.push((async () => {
      const list = await src.nsBoard(st, req.arrivals);
      // Asked for a later moment than NS shows: use the timetable instead, and say so.
      if (!when || list.filter((x) => x.actual >= when).length >= 7) return list;
      return src.motisBoard({ lat: st.lat, lon: st.lng, modes: ['RAIL'] }, ['RAIL'], req.arrivals, when);
    })());
  }
  const other = [];
  if (req.modes.includes('bus')) other.push('BUS');
  if (req.modes.includes('tram')) other.push('TRAM', 'SUBWAY');
  if (req.modes.includes('train') && !st) other.push('RAIL');
  if (other.length) {
    jobs.push((async () => {
      const place = await src.geocode(st && st.lat ? `${st.lat},${st.lng}` : req.place, { stopsOnly: true });
      if (st) place.modes = ['RAIL'];
      title ??= place.name;
      return src.motisBoard(place, other, req.arrivals, when);
    })());
  }
  const settled = await Promise.allSettled(jobs);
  const lists = settled.filter((s) => s.status === 'fulfilled').map((s) => s.value);
  if (!lists.length) throw settled[0].reason;
  // Never let one source fail silently: half a board looks like a complete one.
  const failed = settled.find((s) => s.status === 'rejected');
  if (failed) warning = failed.reason.message;
  const from = when ?? now;
  const rows = lists.flat().filter((r) => r.actual >= new Date(from.getTime() - 60000))
    .sort((a, b) => a.actual - b.actual).slice(0, 7);
  if (rows.some((r) => r.kind === 'train' && r.source !== 'NS')) warning ||= t.nsMissing;
  return {
    type: 'board', title: `${title}`, sub: `${req.arrivals ? t.to : t.from}`, warning,
    rows: rows.map((r) => boardRow(r, t, now)),
  };
}

const nameOf = (place, fallback) => (['START', 'END'].includes(place.name) ? fallback : place.name);

/** What a notice must match: this line, these stops, this moment. */
const rideOf = (leg) => ({
  mode: leg.mode, line: leg.routeShortName ?? '', dep: new Date(leg.startTime), arr: new Date(leg.endTime),
  stops: [leg.from.name, ...(leg.intermediateStops ?? []).map((s) => s.name), leg.to.name],
});

/** Replace a planned train leg by what NS says about that exact train number. */
async function refreshLeg(leg, src, fresh) {
  const out = {
    walk: access(leg), rail: isRail(leg.mode), mode: leg.mode, from: leg.from.name, to: leg.to.name,
    line: leg.routeShortName ?? '', head: leg.headsign ?? '',
    plannedDep: new Date(leg.scheduledStartTime ?? leg.startTime), dep: new Date(leg.startTime),
    plannedArr: new Date(leg.scheduledEndTime ?? leg.endTime), arr: new Date(leg.endTime),
    plannedTrack: leg.from.scheduledTrack ?? '', track: leg.from.track ?? '',
    cancelled: Boolean(leg.cancelled || leg.from.cancelled || leg.to.cancelled), live: Boolean(leg.realTime), ns: false,
    minutes: Math.round(leg.duration / 60),
    ride: rideOf(leg), alerts: [leg.from, leg, leg.to].flatMap((x) => x.alerts ?? []),
  };
  const elsewhere = [leg, leg.to].flatMap((x) => x.alerts ?? []); // only the boarding stop is asked again
  const atStop = async (early, ttl) => (await src.motisBoard({ lat: leg.from.lat, lon: leg.from.lon, modes: [] }, [leg.mode], false,
    new Date(out.plannedDep.getTime() - early * 60000), { alerts: true, ttl })).find((y) => y.tripId === leg.tripId);
  if (out.walk) return out;
  if (!out.rail) {
    // Buses: look this exact trip up again at the stop where you board.
    if (!fresh || !leg.tripId) return out;
    try {
      const x = await atStop(5);
      if (x) Object.assign(out, { alerts: [...x.alerts, ...elsewhere], dep: x.actual, arr: new Date(out.plannedArr.getTime() + (x.actual - x.planned)), track: x.track, cancelled: x.cancelled, live: x.live });
      else out.live = false;
    } catch { out.live = false; }
    return out;
  }
  out.line = /^S\d|^SPR/i.test(out.line) ? 'SPR' : /^IC/i.test(out.line) ? 'IC' : out.line || 'TR';
  // Notices change slowly: five minutes old is fine. Without an answer, keep the ones we had.
  const notices = fresh && leg.tripId ? atStop(1, 300000).then((x) => { if (x) out.alerts = [...x.alerts, ...elsewhere]; }, () => {}) : null;
  if (!src.hasNs || !leg.tripShortName) { await notices; return out; }
  try {
    const [a, b] = await Promise.all([src.station(leg.from.name), src.station(leg.to.name)]);
    const train = a && b && await src.nsTrain(a, b, String(leg.tripShortName), out.plannedDep);
    if (train) Object.assign(out, train, { ns: true, live: true });
  } catch { /* stays marked as not checked */ }
  await notices;
  return out;
}

async function buildOption(it, src, { fresh = false, spare = 0, shift = 0 } = {}) {
  const legs = await Promise.all(it.legs.map((l) => refreshLeg(l, src, fresh)));
  const rides = legs.filter((l) => !l.walk);
  // Walks have no timetable: hang them on the ride before or after them.
  const first = legs.findIndex((l) => !l.walk);
  // Without a ride there is no departure to be early for, so undo the shift in the planning time.
  let leave = new Date(new Date(it.startTime) - shift);
  let arrive = new Date(new Date(it.endTime) - shift);
  if (first >= 0) {
    // Leave on the planned time: a delay that shrinks again would make you miss the ride.
    leave = new Date(rides[0].plannedDep.getTime() - (legs.slice(0, first).reduce((s, l) => s + l.minutes, 0) + spare) * 60000);
    let last = legs.length - 1;
    let tail = 0;
    while (legs[last].walk) { tail += legs[last].minutes; last -= 1; }
    arrive = new Date(legs[last].arr.getTime() + tail * 60000);
  }
  let broken = false;
  for (let i = 0, prev = null, walk = 0; i < legs.length; i += 1) {
    if (legs[i].walk) { walk += legs[i].minutes; continue; }
    if (prev && legs[i].dep < new Date(prev.arr.getTime() + walk * 60000)) broken = true;
    prev = legs[i]; walk = 0;
  }
  return { raw: it, legs, rides, leave, arrive, broken, cancelled: rides.some((r) => r.cancelled) };
}

/** The best trip for one way of getting to the station, or null if there is none. */
async function bestTrip({ from, to, when, arriveBy, mode, margin, title }, src, now, t) {
  const spare = margin + (mode === 'bike' ? PARK : 0);
  const shift = arriveBy ? 0 : spare * 60000;
  const at = new Date((when ?? now).getTime() + shift);
  const data = await src.plan(from, to, at, arriveBy, mode);
  const direct = (data.direct ?? []).filter((d) => d.legs.every((l) => access(l) && l.mode === (mode === 'bike' ? 'BIKE' : 'WALK')));
  const options = await Promise.all([
    ...data.itineraries.map((i) => buildOption(i, src, { spare })),
    ...(mode === 'bus' && data.itineraries.length ? [] : direct).map((d) => buildOption(d, src, { shift })),
  ]);
  if (!options.length) return null;
  options.sort((a, b) => (arriveBy ? b.leave - a.leave : a.arrive - b.arrive));
  const from0 = when && !arriveBy ? when : now;
  const inTime = (o) => (arriveBy ? o.arrive <= when : true) && o.leave >= new Date(Math.max(from0, now) - 60000);
  const good = options.filter((o) => !o.cancelled && !o.broken);
  const best = good.find(inTime) ?? good[0] ?? options[0];
  const next = good.filter((o) => o.leave > best.leave).sort((a, b) => a.leave - b.leave)[0];
  return show(best, { it: slim(best.raw), spare: best.rides.length ? spare : 0, title, origin: from.label ?? '', start: from.name, end: to.name, later: next ? hhmm(next.leave) : '' }, t, now);
}

/** "thuis" or "mijn werk" to the place in the settings. */
export function alias(s, places) {
  const k = s.toLowerCase().replace(/^(?:mijn|my|m'n)\s+/, '');
  return Object.hasOwn(places, k) ? places[k] : s;
}

async function endpoints(req, src, places, here, t) {
  const wantsHere = req.from && /^(?:hier|here|(?:mijn |my |de |huidige |current )*(?:locatie|location))$/i.test(req.from);
  if (wantsHere && !here) throw new OvError(t.noGps);
  const fromText = req.from && !wantsHere ? alias(req.from, places) : null;
  // Order: what you said, then where you are, then home.
  const origin = fromText ? src.geocode(fromText) : here ? { ...here, name: t.here, label: t.here } : places.thuis ? src.geocode(places.thuis) : null;
  if (!origin) throw new OvError(t.home);
  const [from, to] = await Promise.all([origin, src.geocode(alias(req.to, places))]);
  return { from, to, title: short(to.name) };
}

export async function trip(req, src, now, { places = {}, here = null, margin = 3 } = {}) {
  const t = words(req.lang);
  // Once chosen, a trip stays the same trip: later refreshes only update its delays and tracks.
  if (req.pinned) return show(await buildOption(req.pinned.it, src, { fresh: true, spare: req.pinned.spare ?? 0 }), req.pinned, t, now);
  const ends = await endpoints(req, src, places, here, t);
  const base = { ...ends, when: req.when ? new Date(req.when) : null, arriveBy: Boolean(req.arriveBy), margin };
  const mode = req.mode ?? 'bus';
  const a = await bestTrip({ ...base, mode }, src, now, t) ?? (mode !== 'bus' ? await bestTrip({ ...base, mode: 'bus' }, src, now, t) : null);
  if (!a) throw new OvError(t.none);
  return a;
}

/** Compares walking, cycling and bus. A bus option without a bus is the same as walking, so it is left out. */
export async function compare(req, src, now, { places = {}, here = null, margin = 3 } = {}) {
  const t = words(req.lang);
  const ends = await endpoints(req, src, places, here, t);
  const base = { ...ends, when: req.when ? new Date(req.when) : null, arriveBy: Boolean(req.arriveBy), margin };
  const found = await Promise.allSettled(['walk', 'bike', 'bus'].map((mode) => bestTrip({ ...base, mode }, src, now, t)));
  if (found.every((f) => f.status === 'rejected')) throw found[0].reason;
  const list = found.map((f, i) => ({ mode: ['walk', 'bike', 'bus'][i], a: f.value }))
    .filter(({ mode, a }) => a && !a.cancelled && (mode !== 'bus' || a.rides.some((x) => x.row.kind === 'bus')))
    .map(({ mode, a }) => ({ mode, label: t.opt[mode], leave: a.leave, arrive: a.arrive, warning: a.warning }));
  if (!list.length) throw new OvError(t.none);
  return { title: ends.title, origin: ends.from.label ?? '', options: list };
}

// Your own position is never kept with a trip.
const slimPlace = ({ name, lat, lon, scheduledTrack, track, cancelled, alerts }, ride) => ({ name, ...(['START', 'END'].includes(name) ? {} : { lat, lon }), scheduledTrack, track, cancelled, alerts: keepRelevant(alerts, ride) });
const slim = (it) => ({ startTime: it.startTime, endTime: it.endTime, legs: it.legs.map((l) => ({
  mode: l.mode, from: slimPlace(l.from, rideOf(l)), to: slimPlace(l.to, rideOf(l)), alerts: keepRelevant(l.alerts, rideOf(l)),
  intermediateStops: l.intermediateStops?.map(({ name }) => ({ name })), startTime: l.startTime, endTime: l.endTime,
  scheduledStartTime: l.scheduledStartTime, scheduledEndTime: l.scheduledEndTime, duration: l.duration, realTime: l.realTime,
  cancelled: l.cancelled, headsign: l.headsign, tripId: l.tripId, routeShortName: l.routeShortName, tripShortName: l.tripShortName })) });

function rideRow(l, pinned, t, now) {
  const r = { planned: l.plannedDep, actual: l.dep, ...l };
  return { time: hhmm(l.plannedDep), line: l.line, name: short(nameOf({ name: l.from }, pinned.start)), to: short(nameOf({ name: l.to }, pinned.end)), head: short(l.head), status: status(r, t, now), track: track(r), kind: l.rail ? 'train' : 'bus', was: track(r).endsWith('!') ? l.plannedTrack : '' };
}

function show(best, pinned, t, now) {
  const rows = [];
  best.legs.forEach((l, i) => {
    if (l.walk) {
      if (l.minutes < 1 || (i > 0 && i < best.legs.length - 1 && l.from === l.to)) return; // platform change
      const start = i === 0 ? best.leave : best.legs[i - 1].arr;
      rows.push({ time: hhmm(start), line: '', name: `${l.minutes} min ${l.mode === 'BIKE' ? t.bike : t.walk}`, status: '', track: '', kind: 'walk', was: '' });
      return;
    }
    rows.push(rideRow(l, pinned, t, now));
  });
  const unchecked = best.rides.some((r) => r.rail && !r.ns);
  // Rides you have finished no longer matter.
  const notices = noticesFor(best.rides.filter((l) => l.arr > now)
    .map((l) => ({ ...l.ride, alerts: l.alerts, label: l.rail ? l.line : `${t.service} ${l.line}` })), t.lang);
  const warning = best.cancelled ? t.cancelled : best.broken ? t.broken : unchecked ? t.nsMissing : '';
  return {
    type: 'trip', title: pinned.title, pinned, leave: hhmm(best.leave), arrive: hhmm(best.arrive), arriveAt: best.arrive.toISOString(),
    later: pinned.later, rows, warning, notices, leaveAt: best.leave, broken: best.broken, cancelled: best.cancelled,
    walk: best.legs[0].walk ? best.legs[0].minutes : 0,
    rides: best.rides.map((l) => ({ at: l.dep, row: rideRow(l, pinned, t, now) })),
  };
}

const platform = (r, t) => (r.track ? `${r.kind === 'train' ? t.track : t.bay} ${r.track}${r.was ? ` (${t.was} ${r.was})` : ''}` : '');

export function toSpeech(a, lang) {
  const t = words(lang);
  const lines = [];
  if (a.type === 'board') {
    lines.push(`${a.title}, ${a.sub.toLowerCase()}`);
    if (!a.rows.length) lines.push(t.none);
    for (const r of a.rows) lines.push([r.time, r.line, r.name, r.status, platform(r, t)].filter(Boolean).join('  '));
  } else {
    if (a.pinned.origin) lines.push(`${a.pinned.origin}.`);
    lines.push(`${t.leave} ${a.leave}. ${t.arrive} ${a.title} ${a.arrive}.`);
    for (const r of a.rows) {
      lines.push(r.kind === 'walk' ? `${r.time}  ${r.name}`
        : [`${r.time}  ${r.line} ${r.name} > ${r.to}`, platform(r, t), r.status].filter(Boolean).join(', '));
    }
    for (const { text } of a.notices.slice(0, 2)) lines.push(`${t.heed}: ${text.length > 160 ? text.slice(0, 160).replace(/\s\S*$/, '...') : text}`);
    if (a.later) lines.push(`${t.later} ${a.later}.`);
  }
  if (a.warning) lines.push(a.warning);
  return lines.join('\n');
}

// Text blocks are always left-aligned, so spaces centre the label over the large track (x = 294).
const LABEL = { x: 212, w: 138, middle: 294 };
function centre(text) {
  const s = fit(text, LABEL.w);
  const room = Math.min(LABEL.middle - LABEL.x - width(s) / 2, LABEL.w - width(s));
  return s === ' ' ? s : ' '.repeat(Math.max(0, Math.floor(room / width(' ')))) + s;
}

/**
 * Card: one large time and track, then at most three spaced rows.
 * Expanded: everything. Rows get a blank line between them when they fit.
 */
export function toWidget(a, lang, now) {
  const t = words(lang);
  const isTrip = a.type === 'trip';
  let hero; let small;
  if (isTrip) {
    // Follow the traveller: first when to leave, then the next ride, then the arrival.
    const ahead = a.rides.filter((r) => r.at > now);
    const ride = ahead[0]?.row;
    const end = { time: a.arrive, line: '', name: a.title, status: '', track: '' };
    const as = (r) => ({ ...r, name: r.to });
    if (!ride) hero = { title: t.arrive, time: a.arrive, text: a.title, small: [] };
    else if (a.leaveAt > now) hero = { title: t.leave, time: a.leave, text: `${t.updated} ${hhmm(now)}`, row: ride };
    else hero = { title: `${t.next} ${ride.line}`, time: ride.time, text: `${brief(ride.to)} ${ride.status}`, row: ride };
    small = ride ? [...ahead.slice(a.leaveAt > now ? 0 : 1).map((r) => as(r.row)).slice(0, 2), end] : [];
  } else {
    const [first, ...rest] = a.rows;
    hero = first ? { title: a.title, time: first.time, text: `${first.line} ${fit(brief(first.name), 300 - width(`${first.line} ${first.status} `))} ${first.status}`, row: first } : { title: a.title, time: '', text: t.none };
    small = rest.slice(0, 3);
  }
  // A problem replaces the title: it must be the first thing you read.
  const alarm = a.alarm ? a.alarm : a.cancelled ? t.alarmCancelled : a.broken ? t.alarmBroken : a.warning ? t.alarmUnchecked : '';
  const [big1 = blank, big2 = blank] = (hero.time && tiles(hero.time, 2)) || [];
  const tr = hero.row?.track?.replace('!', '') ?? '';
  const [bigTrack = null] = (tr && tiles(tr, 1)) || [];
  const kind = hero.row?.kind === 'train' ? t.track : t.bay;
  // The label sits above the large track. It falls back to shorter text if the full one does not fit.
  const options = !tr ? [' '] : !bigTrack ? [`${kind} ${tr}`, tr] : hero.row.was ? [`${kind} (${t.was} ${hero.row.was})`, `${t.was} ${hero.row.was}`] : [kind];
  const label = centre(options.find((o) => width(o) <= LABEL.w) ?? options.at(-1));

  const spread = (rows, gap) => (text, px) => rows.map((x) => fit(text(x), px)).join(gap ? '\n\n' : '\n') || ' ';
  const notices = a.notices ?? [];
  const headlines = [...new Set(notices.map((n) => fit([`${t.heed} ${n.line}:`, t.notice[n.kind], n.at].join(' '), 330)))].slice(0, 2);
  // One notice gets both lines at the bottom. The arrival then moves up to the title.
  const full = notices.length === 1 ? wrap(notices[0].text, 540, 2) : notices.slice(0, 2).flatMap((n) => wrap(n.text, 540, 1));
  const arrival = full.length ? `, ${t.arrive.toLowerCase()} ${a.arrive}` : '';
  const c = spread(small, small.length <= 2);
  const x = spread(a.rows, a.rows.length <= 4);
  return {
    title: fit(alarm || hero.title, 194), clock: hhmm(now),
    big1, big2, bigTrack: bigTrack ?? blank, hero: fit(hero.text, 318), trackLabel: label,
    times: c((r) => r.time, 58), names: c((r) => `${r.line} ${brief(r.name)}`, 146), statuses: c((r) => r.status, 76), tracks: c((r) => r.track, 36),
    notice: headlines.join('\n') || ' ',
    titleLong: fit((alarm || (isTrip ? `${t.leave} ${a.leave}` : a.title)) + arrival, 400),
    timesLong: x((r) => r.time, 58), linesLong: x((r) => r.line, 46),
    namesLong: a.rows.length ? x((r) => (r.to ? `${brief(r.name)} > ${brief(r.to)}` : r.name), 272) : t.none,
    statusesLong: x((r) => r.status, 76), tracksLong: x((r) => r.track, 42),
    foot: full.length ? full.join('\n') : fit(isTrip ? `${t.arrive} ${a.title} ${a.arrive}` : a.sub, 540),
  };
}
const [blank] = tiles('', 1);
export const emptyWidget = (title, text) => ({ title, titleLong: title, hero: ' ', big1: blank, big2: blank, bigTrack: blank, trackLabel: ' ', notice: ' ', clock: ' ', times: ' ', statuses: ' ', tracks: ' ', timesLong: ' ', linesLong: ' ', statusesLong: ' ', tracksLong: ' ', names: text, namesLong: text, foot: ' ' });

export function compareToSpeech(c, lang) {
  const t = words(lang);
  return [`${c.origin ? `${c.origin} > ` : ''}${c.title}`, ...c.options.map((o) => `${o.label}: ${t.leave.toLowerCase()} ${o.leave}, ${t.arrive.toLowerCase()} ${o.arrive}`), t.pick].join('\n');
}
