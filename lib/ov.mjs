// Answers a parsed request with one table that both the voice reply and the widget use.
import { hhmm, minutesBetween } from './time.mjs';
import { OvError, isRail } from './sources.mjs';
import { fit, width } from './fit.mjs';
import { tiles } from './digits.mjs';

const T = {
  nl: { onTime: 'op tijd', cancelled: 'vervalt', plan: 'plan', walk: 'lopen', leave: 'Ga weg om', arrive: 'Aankomst', track: 'spoor', bay: 'perron', from: 'Vertrek', to: 'Aankomst', none: 'Geen ritten gevonden', later: 'Of later: ga weg om', nsMissing: 'Let op: trein niet bij NS gecontroleerd', broken: 'Let op: overstap niet haalbaar', was: 'was', help: 'Zeg bijvoorbeeld: "bussen vanaf Eindhoven Centraal" of "ik wil naar Oisterwijk om 9 uur".', where: 'Vanaf welke halte of welk station?', home: 'Zeg ook waar je vertrekt, of stel HOME_PLACE in.', saved: 'Staat in je widget.', at: 'rond', next: 'Volgende:', alarmCancelled: 'RIT VERVALT', alarmBroken: 'OVERSTAP MIST', alarmUnchecked: 'Niet via NS', updated: 'Bijgewerkt' },
  en: { onTime: 'on time', cancelled: 'cancel', plan: 'plan', walk: 'walk', leave: 'Leave at', arrive: 'Arrive', track: 'platform', bay: 'bay', from: 'Departures', to: 'Arrivals', none: 'No services found', later: 'Or later: leave at', nsMissing: 'Note: train not checked with NS', broken: 'Note: connection will be missed', was: 'was', help: 'Try: "buses leaving Eindhoven Centraal" or "I want to go to Oisterwijk at 9".', where: 'From which stop or station?', home: 'Also say where you start, or set HOME_PLACE.', saved: 'Saved to your widget.', at: 'around', next: 'Next:', alarmCancelled: 'CANCELLED', alarmBroken: 'MISSED CHANGE', alarmUnchecked: 'Not via NS', updated: 'Updated' },
};
export const words = (lang) => T[lang] ?? T.nl;

function status(r, t) {
  if (r.cancelled) return t.cancelled;
  if (!r.live) return t.plan;
  const late = minutesBetween(r.planned, r.actual);
  return late > 0 ? `+${late}` : late < 0 ? String(late) : t.onTime;
}
const track = (r) => (r.cancelled ? '' : r.plannedTrack && r.track !== r.plannedTrack ? `${r.track}!` : r.track);

/** "Eindhoven, Centraal Station" to "Centraal Station" when the town is obvious. */
const brief = (s) => s.replace(/ Centraal$/, '');
const short = (s) => s.replace(/^[^,]+,\s*/, '');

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
    jobs.push(src.nsBoard(st, req.arrivals, when));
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
    rows: rows.map((r) => ({ time: hhmm(r.planned), line: r.line, name: short(r.name), status: status(r, t), track: track(r), kind: r.kind, was: track(r).endsWith('!') ? r.plannedTrack : '' })),
  };
}

const nameOf = (place, fallback) => (['START', 'END'].includes(place.name) ? fallback : place.name);

/** Replace a planned train leg by what NS says about that exact train number. */
async function refreshLeg(leg, src, fresh) {
  const out = {
    walk: leg.mode === 'WALK', rail: isRail(leg.mode), mode: leg.mode, from: leg.from.name, to: leg.to.name,
    line: leg.routeShortName ?? '', head: leg.headsign ?? '',
    plannedDep: new Date(leg.scheduledStartTime ?? leg.startTime), dep: new Date(leg.startTime),
    plannedArr: new Date(leg.scheduledEndTime ?? leg.endTime), arr: new Date(leg.endTime),
    plannedTrack: leg.from.scheduledTrack ?? '', track: leg.from.track ?? '',
    cancelled: Boolean(leg.cancelled || leg.from.cancelled || leg.to.cancelled), live: Boolean(leg.realTime), ns: false,
    minutes: Math.round(leg.duration / 60),
  };
  if (out.walk) return out;
  if (!out.rail) {
    // Buses: look this exact trip up again at the stop where you board.
    if (!fresh || !leg.tripId) return out;
    try {
      const list = await src.motisBoard({ lat: leg.from.lat, lon: leg.from.lon, modes: [] }, [leg.mode], false, new Date(out.plannedDep.getTime() - 5 * 60000));
      const x = list.find((y) => y.tripId === leg.tripId);
      if (x) Object.assign(out, { dep: x.actual, arr: new Date(out.plannedArr.getTime() + (x.actual - x.planned)), track: x.track, cancelled: x.cancelled, live: x.live });
      else out.live = false;
    } catch { out.live = false; }
    return out;
  }
  out.line = /^S\d|^SPR/i.test(out.line) ? 'SPR' : /^IC/i.test(out.line) ? 'IC' : out.line || 'TR';
  if (!src.hasNs || !leg.tripShortName) return out;
  try {
    const [a, b] = await Promise.all([src.station(leg.from.name), src.station(leg.to.name)]);
    const from = (d) => new Date(d.getTime() - 5 * 60000);
    const [deps, arrs] = await Promise.all([
      a ? src.nsBoard(a, false, from(out.plannedDep)) : [], b ? src.nsBoard(b, true, from(out.plannedArr)) : [],
    ]);
    const same = (x, t) => x.number === String(leg.tripShortName) && Math.abs(minutesBetween(x.planned, t)) < 120;
    const d = deps.find((x) => same(x, out.plannedDep));
    const e = arrs.find((x) => same(x, out.plannedArr));
    if (d) {
      Object.assign(out, { ns: true, live: true, line: d.line, plannedDep: d.planned, dep: d.actual, plannedTrack: d.plannedTrack, track: d.track, cancelled: d.cancelled });
      if (e) Object.assign(out, { plannedArr: e.planned, arr: e.actual, cancelled: d.cancelled || e.cancelled });
      else out.arr = new Date(out.plannedArr.getTime() + (d.actual - d.planned));
    }
  } catch { /* stays marked as not checked */ }
  return out;
}

async function buildOption(it, src, fresh = false) {
  const legs = await Promise.all(it.legs.map((l) => refreshLeg(l, src, fresh)));
  const rides = legs.filter((l) => !l.walk);
  // Walks have no timetable: hang them on the ride before or after them.
  const first = legs.findIndex((l) => !l.walk);
  let leave = new Date(it.startTime);
  let arrive = new Date(it.endTime);
  if (first >= 0) {
    // Leave on the planned time: a delay that shrinks again would make you miss the ride.
    leave = new Date(rides[0].plannedDep.getTime() - legs.slice(0, first).reduce((s, l) => s + l.minutes, 0) * 60000);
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

export async function trip(req, src, now, places = {}) {
  const t = words(req.lang);
  // Once chosen, a trip stays the same trip: later refreshes only update its delays and tracks.
  if (req.pinned) return show(await buildOption(req.pinned.it, src, true), req.pinned, t);
  const alias = (s) => places[s.toLowerCase()] ?? s;
  const fromText = req.from ? alias(req.from) : places.thuis;
  if (!fromText) throw new OvError(t.home);
  const [from, to] = await Promise.all([src.geocode(fromText), src.geocode(alias(req.to))]);
  const when = req.when ? new Date(req.when) : now;
  const data = await src.plan(from, to, when, Boolean(req.arriveBy));
  const options = (await Promise.all(data.itineraries.map((i) => buildOption(i, src))))
    .sort((a, b) => (req.arriveBy ? b.leave - a.leave : a.arrive - b.arrive));
  const direct = data.direct?.find((d) => d.legs.every((l) => l.mode === 'WALK'));
  if (!options.length && direct) options.push(await buildOption(direct, src));
  if (!options.length) throw new OvError(t.none);
  const inTime = (o) => (req.arriveBy ? o.arrive <= when : true) && o.leave >= new Date(now.getTime() - 2 * 60000);
  const good = options.filter((o) => !o.cancelled && !o.broken);
  const best = good.find(inTime) ?? good[0] ?? options[0];
  const next = good.filter((o) => o.leave > best.leave).sort((a, b) => a.leave - b.leave)[0];

  return show(best, { it: slim(best.raw), title: short(to.name), start: from.name, end: to.name, later: next ? hhmm(next.leave) : '' }, t);
}

const slimPlace = ({ name, lat, lon, scheduledTrack, track, cancelled }) => ({ name, lat, lon, scheduledTrack, track, cancelled });
const slim = (it) => ({ startTime: it.startTime, endTime: it.endTime, legs: it.legs.map((l) => ({
  mode: l.mode, from: slimPlace(l.from), to: slimPlace(l.to), startTime: l.startTime, endTime: l.endTime,
  scheduledStartTime: l.scheduledStartTime, scheduledEndTime: l.scheduledEndTime, duration: l.duration, realTime: l.realTime,
  cancelled: l.cancelled, headsign: l.headsign, tripId: l.tripId, routeShortName: l.routeShortName, tripShortName: l.tripShortName })) });

function rideRow(l, pinned, t) {
  const r = { planned: l.plannedDep, actual: l.dep, ...l };
  return { time: hhmm(l.plannedDep), line: l.line, name: short(nameOf({ name: l.from }, pinned.start)), to: short(nameOf({ name: l.to }, pinned.end)), head: short(l.head), status: status(r, t), track: track(r), kind: l.rail ? 'train' : 'bus', was: track(r).endsWith('!') ? l.plannedTrack : '' };
}

function show(best, pinned, t) {
  const rows = [];
  best.legs.forEach((l, i) => {
    if (l.walk) {
      if (l.minutes < 1 || (i > 0 && i < best.legs.length - 1 && l.from === l.to)) return; // platform change
      const start = i === 0 ? best.leave : best.legs[i - 1].arr;
      rows.push({ time: hhmm(start), line: '', name: `${l.minutes} min ${t.walk}`, status: '', track: '', kind: 'walk', was: '' });
      return;
    }
    rows.push(rideRow(l, pinned, t));
  });
  const unchecked = best.rides.some((r) => r.rail && !r.ns);
  const warning = best.cancelled ? t.cancelled : best.broken ? t.broken : unchecked ? t.nsMissing : '';
  return {
    type: 'trip', title: pinned.title, pinned, leave: hhmm(best.leave), arrive: hhmm(best.arrive), arriveAt: best.arrive.toISOString(),
    later: pinned.later, rows, warning, leaveAt: best.leave, broken: best.broken, cancelled: best.cancelled,
    walk: best.legs[0].walk ? best.legs[0].minutes : 0,
    rides: best.rides.map((l) => ({ at: l.dep, row: rideRow(l, pinned, t) })),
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
    lines.push(`${t.leave} ${a.leave}. ${t.arrive} ${a.title} ${a.arrive}.`);
    for (const r of a.rows) {
      lines.push(r.kind === 'walk' ? `${r.time}  ${r.name}`
        : [`${r.time}  ${r.line} ${r.name} > ${r.to}`, platform(r, t), r.status].filter(Boolean).join(', '));
    }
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
  const alarm = a.cancelled ? t.alarmCancelled : a.broken ? t.alarmBroken : a.warning ? t.alarmUnchecked : '';
  const [big1 = blank, big2 = blank] = (hero.time && tiles(hero.time, 2)) || [];
  const tr = hero.row?.track?.replace('!', '') ?? '';
  const [bigTrack = null] = (tr && tiles(tr, 1)) || [];
  const kind = hero.row?.kind === 'train' ? t.track : t.bay;
  // The label sits above the large track. It falls back to shorter text if the full one does not fit.
  const options = !tr ? [' '] : !bigTrack ? [`${kind} ${tr}`, tr] : hero.row.was ? [`${kind} (${t.was} ${hero.row.was})`, `${t.was} ${hero.row.was}`] : [kind];
  const label = centre(options.find((o) => width(o) <= LABEL.w) ?? options.at(-1));

  const spread = (rows, gap) => (text, px) => rows.map((x) => fit(text(x), px)).join(gap ? '\n\n' : '\n') || ' ';
  const c = spread(small, true);
  const x = spread(a.rows, a.rows.length <= 4);
  return {
    title: fit(alarm || hero.title, 194), clock: hhmm(now),
    big1, big2, bigTrack: bigTrack ?? blank, hero: fit(hero.text, 318), trackLabel: label,
    times: c((r) => r.time, 58), names: c((r) => `${r.line} ${brief(r.name)}`, 146), statuses: c((r) => r.status, 76), tracks: c((r) => r.track, 36),
    titleLong: fit(alarm || (isTrip ? `${t.leave} ${a.leave}` : a.title), 400),
    timesLong: x((r) => r.time, 58), linesLong: x((r) => r.line, 46),
    namesLong: a.rows.length ? x((r) => (r.to ? `${brief(r.name)} > ${brief(r.to)}` : r.name), 272) : t.none,
    statusesLong: x((r) => r.status, 76), tracksLong: x((r) => r.track, 42),
    foot: fit(isTrip ? `${t.arrive} ${a.title} ${a.arrive}` : a.sub, 540),
  };
}
const [blank] = tiles('', 1);
export const emptyWidget = (title, text) => ({ title, titleLong: title, hero: ' ', big1: blank, big2: blank, bigTrack: blank, trackLabel: ' ', clock: ' ', times: ' ', statuses: ' ', tracks: ' ', timesLong: ' ', linesLong: ' ', statusesLong: ' ', tracksLong: ' ', names: text, namesLong: text, foot: ' ' });
