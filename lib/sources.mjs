// NS is the authority for trains. Transitous plans routes and supplies buses, trams and metros.
import { parseNs } from './time.mjs';

const MOTIS = 'https://api.transitous.org';
const NS = 'https://gateway.apiportal.ns.nl/reisinformatie-api';
const RAIL = new Set(['RAIL', 'REGIONAL_RAIL', 'REGIONAL_FAST_RAIL', 'LONG_DISTANCE', 'HIGHSPEED_RAIL', 'NIGHT_RAIL', 'SUBURBAN']);
export const isRail = (mode) => RAIL.has(mode);

export class OvError extends Error {}

export const norm = (s) => String(s ?? '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
  .replace(/\b(centraal station|central station|centraal|central|cs|c\.)(?=\s|$)/g, 'centraal')
  .replace(/[^a-z0-9]+/g, ' ').replace(/\b(station|ns)\b/g, ' ').replace(/\s+/g, ' ').trim();

const RAD = Math.PI / 180;
/** Straight-line distance in metres. Exact enough for a country the size of the Netherlands. */
export function metres(a, b) {
  const x = (b.lon - a.lon) * RAD * Math.cos(((a.lat + b.lat) / 2) * RAD);
  return Math.round(Math.hypot(x, (b.lat - a.lat) * RAD) * 6371000);
}

/** Public answers that are the same for everyone: Transitous, and the list of NS stations. */
export const createShared = () => ({ memo: new Map(), stations: null });

export function createSources({ nsKey, contact, fetch: f = fetch, shared = createShared() }) {
  const own = new Map(); // NS answers stay with the key that asked
  /** Keeps the promise, not the answer, so questions asked at the same moment share one request. */
  function get(url, headers, ttlMs, memo) {
    const hit = memo.get(url);
    if (hit && hit.until > Date.now()) return hit.data;
    for (const [k, v] of memo) if (v.until <= Date.now()) memo.delete(k);
    if (memo.size > 200) memo.clear();
    const entry = { data: load(url, headers), until: Date.now() + ttlMs };
    memo.set(url, entry);
    entry.data.catch(() => { if (memo.get(url) === entry) memo.delete(url); });
    return entry.data;
  }
  async function load(url, headers) {
    const host = new URL(url).hostname;
    let res;
    try {
      res = await f(url, { headers, signal: AbortSignal.timeout(7000) });
    } catch {
      throw new OvError(`Geen antwoord van ${host}`);
    }
    if (res.status === 429) throw new OvError(`Te veel vragen aan ${host.endsWith('ns.nl') ? 'NS' : 'Transitous'}. Wacht een paar minuten.`);
    if (!res.ok) throw Object.assign(new OvError(res.status === 401 ? 'NS weigert deze sleutel.' : `${host} gaf fout ${res.status}`), { status: res.status });
    try { return await res.json(); } catch { throw new OvError(`${host} gaf geen leesbaar antwoord`); }
  }
  // Transitous asks every client to identify itself with a contact address.
  const motis = (path, params, ttl) => get(`${MOTIS}${path}?${new URLSearchParams(params)}`,
    { 'User-Agent': `g2-ov/1.0 (+${contact})`, Accept: 'application/json' }, ttl, shared.memo);
  const ns = (path, params, ttl) => get(`${NS}${path}?${new URLSearchParams(params)}`,
    { 'Ocp-Apim-Subscription-Key': nsKey, Accept: 'application/json' }, ttl, own);

  async function geocode(text, { stopsOnly = false } = {}) {
    const coords = text.match(/^(-?\d+\.\d+),\s*(-?\d+\.\d+)$/);
    if (coords) return { name: text, lat: Number(coords[1]), lon: Number(coords[2]), modes: [] };
    const list = await motis('/api/v1/geocode', { text, language: 'nl', ...(stopsOnly ? { type: 'STOP' } : {}) }, 864e5);
    const dutch = list.filter((r) => r.country === 'NL');
    const hit = dutch[0];
    if (!hit) throw new OvError(`Plaats niet gevonden: ${text}`);
    return { name: hit.name, lat: hit.lat, lon: hit.lon, id: hit.type === 'STOP' ? hit.id : undefined, modes: hit.modes ?? [] };
  }

  /** Every known name of every Dutch station. Made once a day instead of for every train in every trip. */
  async function loadStations() {
    const { payload } = await ns('/api/v2/stations', {}, 0);
    const index = new Map();
    for (const s of payload) {
      if (s.land !== 'NL') continue;
      for (const n of [s.namen?.lang, s.namen?.middel, s.namen?.kort, s.code, ...(s.synoniemen ?? [])]) {
        if (n && !index.has(norm(n))) index.set(norm(n), s);
      }
    }
    shared.stations = { index, until: Date.now() + 864e5 };
    return index;
  }

  let loading = null;
  async function stationIndex() {
    if (!(shared.stations?.until > Date.now())) await (loading ??= loadStations().finally(() => { loading = null; }));
    return shared.stations.index;
  }
  async function station(name) {
    if (!nsKey) return null;
    const index = await stationIndex();
    const q = norm(name);
    return index.get(q) ?? index.get(`${q} centraal`) ?? index.get(q.replace(/ centraal$/, '')) ?? null;
  }

  /** The n closest Dutch stations. */
  async function nearestStations(lat, lon, n) {
    return [...new Set((await stationIndex()).values())].filter((s) => s.lat && s.lng)
      .map((s) => ({ code: s.code, name: s.namen.lang, distance: metres({ lat, lon }, { lat: s.lat, lon: s.lng }) }))
      .sort((a, b) => a.distance - b.distance).slice(0, n);
  }

  // NS marks these two calls as deprecated, but their successor (timetable-api) is not open to Ns-App keys.
  // They only show the coming hour or so: NS ignores dateTime for Dutch stations.
  /** true: NS accepts this key. false: NS rejects it. Throws when NS cannot be reached. */
  async function checkKey() {
    try { await loadStations(); return true; } catch (e) { // always asks NS, never the shared list
      if (e.status === 401 || e.status === 403) return false;
      throw e;
    }
  }

  async function nsBoard(st, arrivals) {
    const data = await ns(`/api/v2/${arrivals ? 'arrivals' : 'departures'}`, {
      station: st.code, maxJourneys: '40',
    }, 20000);
    return (data.payload.departures ?? data.payload.arrivals ?? []).map((x) => ({
      source: 'NS', kind: 'train', number: String(x.product?.number ?? ''),
      line: { SPR: 'SPR', IC: 'IC', ICD: 'ICD' }[x.trainCategory] ?? x.product?.categoryCode ?? 'TR',
      name: x.direction ?? x.origin ?? '',
      planned: parseNs(x.plannedDateTime), actual: parseNs(x.actualDateTime ?? x.plannedDateTime),
      plannedTrack: x.plannedTrack ?? '', track: x.actualTrack ?? x.plannedTrack ?? '',
      cancelled: Boolean(x.cancelled), live: true,
    }));
  }

  /** One train between two stations, from the planner behind the NS app. Works for any date. */
  async function nsTrain(from, to, number, planned) {
    const data = await ns('/api/v3/trips', {
      fromStation: from.code, toStation: to.code, dateTime: planned.toISOString().replace('.000', ''),
    }, 20000);
    for (const t of data.trips ?? []) {
      for (const l of t.legs ?? []) {
        const { origin: o, destination: d } = l;
        const dep = parseNs(o?.plannedDateTime);
        if (l.product?.number !== number || !dep || Math.abs(dep - planned) > 30 * 60000) continue;
        if (o.stationCode !== from.code || d?.stationCode !== to.code) continue;
        return {
          line: l.product.categoryCode ?? 'TR', cancelled: Boolean(l.cancelled || l.partCancelled || o.cancelled || d.cancelled),
          plannedDep: dep, dep: parseNs(o.actualDateTime) ?? dep, plannedArr: parseNs(d.plannedDateTime),
          arr: parseNs(d.actualDateTime) ?? parseNs(d.plannedDateTime),
          plannedTrack: o.plannedTrack ?? '', track: o.actualTrack ?? o.plannedTrack ?? '',
        };
      }
    }
    return null;
  }

  async function motisBoard(place, modes, arrivals, when, { alerts = false, ttl = 20000 } = {}) {
    const hub = place.modes.some(isRail);
    const data = await motis('/api/v5/stoptimes', {
      center: `${place.lat},${place.lon}`, radius: hub ? '300' : '120', n: '24', mode: modes.join(','),
      withAlerts: String(alerts), arriveBy: String(arrivals), ...(when ? { time: when.toISOString() } : {}),
    }, ttl);
    // At a station, 300 m also reaches other bus stops. Only stops that belong to the station count.
    const here = (s) => !hub || (s.place.modes ?? []).some(isRail);
    return data.stopTimes.filter((s) => s.place[arrivals ? 'arrival' : 'departure'] && here(s)).map((s) => motisRow(s, arrivals));
  }

  function motisRow(s, arrivals) {
    const key = arrivals ? 'arrival' : 'departure';
    const scheduled = arrivals ? 'scheduledArrival' : 'scheduledDeparture';
    return {
      source: 'Transitous', kind: isRail(s.mode) ? 'train' : 'bus', number: s.tripShortName ?? '',
      line: (s.routeShortName ?? s.displayName ?? '').replace(/^.*ipv trein.*$/i, 'BUS'), name: (arrivals ? s.tripFrom?.name : s.headsign) ?? '',
      stop: s.place.name, tripId: s.tripId, alerts: [...(s.place.alerts ?? []), ...(s.alerts ?? [])],
      planned: new Date(s.place[scheduled] ?? s.place[key]), actual: new Date(s.place[key]),
      plannedTrack: s.place.scheduledTrack ?? '', track: s.place.track ?? '',
      cancelled: Boolean(s.cancelled || s.tripCancelled || s.place.cancelled), live: Boolean(s.realTime),
    };
  }

  /**
   * Bus, tram and metro stops around a point, closest first. Looks further away only when
   * nothing close by is wanted. Each side of the road is its own stop, so stops are joined by name.
   */
  async function nearbyStops(lat, lon, wanted = () => true) {
    for (const radius of [200, 500, 1200]) {
      const { stopTimes } = await motis('/api/v5/stoptimes', {
        center: `${lat},${lon}`, radius: String(radius), n: '150', mode: 'BUS,TRAM,SUBWAY', arriveBy: 'false',
      }, 20000);
      const stops = new Map();
      for (const s of stopTimes) {
        if (!s.place.departure) continue;
        const row = motisRow(s, false);
        const id = norm(s.place.name);
        const stop = stops.get(id) ?? { name: s.place.name, distance: Infinity, rows: [] };
        stop.distance = Math.min(stop.distance, metres({ lat, lon }, s.place));
        stop.rows.push(row);
        stops.set(id, stop);
      }
      const list = [...stops.values()].sort((a, b) => a.distance - b.distance);
      if (list.some((stop) => stop.rows.some((row) => wanted(row, stop)))) return list;
    }
    return [];
  }

  // How you get to the station. The planner ignores this for a stop id, so those need coordinates.
  const ACCESS = {
    walk: { transitModes: 'RAIL', preTransitModes: 'WALK', directModes: 'WALK', maxPreTransitTime: '2700', maxDirectTime: '3600' },
    bike: { transitModes: 'RAIL', preTransitModes: 'BIKE', directModes: 'BIKE', maxPreTransitTime: '2700', maxDirectTime: '3600' },
  };
  const plan = (from, to, when, arriveBy, mode = 'bus') => motis('/api/v5/plan', {
    ...ACCESS[mode], detailedLegs: 'false',
    fromPlace: (mode === 'bus' && from.id) || `${from.lat},${from.lon}`, toPlace: to.id ?? `${to.lat},${to.lon}`,
    time: when.toISOString(), arriveBy: String(arriveBy), numItineraries: '4', detailedTransfers: 'false',
  }, 20000);

  return { checkKey, geocode, station, nsBoard, nsTrain, nearestStations, nearbyStops, motisBoard, plan, hasNs: Boolean(nsKey) };
}
