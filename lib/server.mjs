// HTTP layer. Everyone brings their own NS key: it is the login for voice, widget and settings.
// The key is only passed on to NS. Saved trips and places are stored under a hash of it.
import { createHash } from 'node:crypto';
import { parse } from './parse.mjs';
import { board, trip, compare, compareToSpeech, toSpeech, toWidget, emptyWidget, words, alias } from './ov.mjs';
import { OvError } from './sources.mjs';
import { cleanEntry, emptyCards, entryId, findNearby, toBoard, toCards, toScreen } from './nearby.mjs';

const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'Content-Type', 'Access-Control-Allow-Methods': 'POST' };
const json = (data, status = 200) => new Response(JSON.stringify(data), {
  status, headers: { ...CORS, 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
});
const HERE_MINUTES = 15; // after this, your last known position no longer counts
const MAX_IGNORED = 100;
const clip = (v) => String(v ?? '').trim().slice(0, 120);

/** Four decimals is about 10 metres: enough to find a stop, and no more precise than needed. */
function position({ lat, lon }) {
  const ok = typeof lat === 'number' && typeof lon === 'number' && Math.abs(lat) <= 90 && Math.abs(lon) <= 180;
  return ok ? { lat: Number(lat.toFixed(4)), lon: Number(lon.toFixed(4)) } : null;
}

/** sourcesFor(nsKey) gives the data sources; store has async get(name) and set(name, value). */
export function createServer({ sourcesFor, store, clock = () => new Date() }) {
  const users = new Map();

  /** Returns the user behind a key, or a Response that says why not. */
  async function login(given) {
    const key = String(given ?? '').trim();
    if (!/^[\w-]{16,128}$/.test(key)) return json({ error: 'key' }, 401);
    const id = createHash('sha256').update(`g2-ov:${key}`).digest('hex');
    if (users.has(id)) return users.get(id);
    const src = sourcesFor(key);
    try {
      if (!(await src.checkKey())) return json({ error: 'key' }, 401);
    } catch {
      // NS is down or busy. Let known users in: their buses still work, and trains are marked unchecked.
      if (!(await store.get(`user/${id}`))) return json({ error: 'ns' }, 503);
      return { id, src };
    }
    if (!(await store.get(`user/${id}`))) await store.set(`user/${id}`, {});
    if (users.size > 100) users.clear();
    const user = { id, src };
    users.set(id, user);
    return user;
  }

  /** Everything we know about a user: settings, and where they are if that is recent. */
  async function contextOf({ id }, now) {
    const [{ home, work, travel = 'ask', margin = 3 } = {}, loc] = await Promise.all([store.get(`user/${id}`).then((x) => x ?? {}), store.get(`loc/${id}`)]);
    const fresh = loc && now - new Date(loc.at) < HERE_MINUTES * 60000;
    return {
      places: { ...(home && { thuis: home, huis: home, home }), ...(work && { werk: work, work }) },
      here: fresh ? { lat: loc.lat, lon: loc.lon, modes: [] } : null, travel, margin,
    };
  }
  const answer = (req, user, ctx, now) => (req.type === 'trip' ? trip(req, user.src, now, ctx)
    : board({ ...req, place: req.place && alias(req.place, ctx.places) }, user.src, now));

  async function remember(req, a, user) {
    const last = store.set(`last/${user.id}`, { ...req, arriveAt: a.arriveAt, pinned: a.pinned });
    if (req.type !== 'trip') { await last; return; }
    const recent = async () => {
      const old = (await store.get(`recent/${user.id}`)) ?? [];
      await store.set(`recent/${user.id}`, [req.to, ...old.filter((x) => x.toLowerCase() !== req.to.toLowerCase())].slice(0, 4));
    };
    await Promise.all([last, recent()]);
  }

  async function chat(body, user) {
    const last = [...(body.messages ?? [])].reverse().find((m) => m.role === 'user')?.content ?? '';
    const text = Array.isArray(last) ? last.map((c) => c.text ?? '').join(' ') : String(last);
    const now = clock();
    let req = parse(text.slice(0, 400), now);
    const t = words(req.lang);
    let content;
    if (req.type === 'unknown') content = t.help;
    else {
      try {
        const ctx = await contextOf(user, now);
        if (req.type === 'mode') {
          const asked = await store.get(`ask/${user.id}`);
          if (!asked || now - new Date(asked.at) > 10 * 60000) throw new OvError(t.nothing);
          req = { ...asked.req, mode: req.mode };
        } else if (req.type === 'trip' && !req.mode && ctx.travel !== 'ask') req.mode = ctx.travel;
        if (req.type === 'trip' && !req.mode) {
          const c = await compare(req, user.src, now, ctx);
          if (c.options.length > 1) {
            await store.set(`ask/${user.id}`, { req, at: now.toISOString() });
            return reply(compareToSpeech(c, req.lang), now);
          }
          req.mode = c.options[0].mode;
        }
        const a = await answer(req, user, ctx, now);
        content = toSpeech(a, req.lang);
        await remember(req, a, user).catch(() => {});
      } catch (e) {
        if (!(e instanceof OvError)) console.error(e);
        content = e instanceof OvError ? e.message : t.oops;
      }
    }
    return reply(content, now);
  }

  function reply(content, now) {
    return json({
      id: `ov-${now.getTime()}`, object: 'chat.completion', created: Math.floor(now.getTime() / 1000), model: 'g2-ov',
      choices: [{ index: 0, message: { role: 'assistant', content }, finish_reason: 'stop' }],
    });
  }

  /** What leaves near you, for the glasses and the list on the phone. */
  async function nearby(body, user) {
    const at = position(body);
    if (!at) return json({ error: 'location', message: 'Geen locatie ontvangen.' }, 400);
    const now = clock();
    const [ignore] = await Promise.all([ignored(user), store.set(`loc/${user.id}`, { ...at, at: now.toISOString() })]);
    const a = await findNearby(user.src, { ...at, ignore, now });
    if (a.down) return json({ error: 'sources', message: a.down }, 502);
    return json({ ...toScreen(a, now), ignore });
  }

  const ignored = async (user) => (await store.get(`ignore/${user.id}`)) ?? [];

  /** Hides a line, stop or station, or shows it again. Kept apart from the settings, which are saved as a whole. */
  async function ignore(body, user) {
    const entry = cleanEntry(body.add ?? body.remove);
    if (!entry) return json({ error: 'entry' }, 400);
    const list = (await ignored(user)).filter((x) => entryId(x) !== entryId(entry));
    if (body.add) {
      if (list.length >= MAX_IGNORED) return json({ error: 'full', message: `Je kunt hooguit ${MAX_IGNORED} dingen negeren.` }, 422);
      list.push(entry);
    }
    await store.set(`ignore/${user.id}`, list);
    return json({ ignore: list });
  }

  /** The widget cannot ask where you are, so it uses your last known place and says how old that is. */
  const cards = (body, user) => lastPlace(user, () => emptyCards('Open G2 OV'), toCards);

  /** The widget up to app version 1.3.0. Newer versions use /api/cards. */
  async function widget(body, user) {
    if (body.view === 'trip') return tripWidget(user);
    return lastPlace(user, () => emptyWidget('G2 OV', 'Open G2 OV'), (a, seen, now) => toWidget(toBoard(a, seen, now), 'nl', now));
  }

  async function lastPlace(user, empty, show) {
    const now = clock();
    const [loc, ignore] = await Promise.all([store.get(`loc/${user.id}`), ignored(user)]);
    if (!loc) return json(empty());
    const a = await findNearby(user.src, { lat: loc.lat, lon: loc.lon, ignore, now });
    // An error status makes the glasses keep the last good screen.
    if (a.down) return json({ error: 'bron niet bereikbaar' }, 502);
    return json(show(a, new Date(loc.at), now));
  }

  /** The widget of the trip planner, which is parked: see work/trip-planner. */
  async function tripWidget(user) {
    const now = clock();
    const req = await store.get(`last/${user.id}`);
    const done = req?.arriveAt && now > new Date(new Date(req.arriveAt).getTime() + 20 * 60000);
    if (!req || done) return json(emptyWidget('G2 OV', 'Zeg: Hey Even, ik wil naar ...'));
    // A list for 9 o'clock is of no use at 10: from then on, show what leaves now.
    if (req.type === 'board' && req.when && new Date(req.when) < now) req.when = null;
    try {
      return json(toWidget(await answer(req, user, req.pinned ? {} : await contextOf(user, now), now), req.lang, now));
    } catch (e) {
      // An error status makes the glasses keep the last good screen.
      console.error(e.message);
      return json({ error: 'bron niet bereikbaar' }, 502);
    }
  }

  /** Saves home and work, and reports which place was understood. What the page does not send stays as it was. */
  async function settings(body, user) {
    const saved = { ...await store.get(`user/${user.id}`) };
    const found = {};
    const wrong = await Promise.all(['home', 'work'].map(async (k) => {
      if (body[k] === undefined) return null;
      const text = clip(body[k]);
      if (!text) { delete saved[k]; return null; }
      try { found[k] = (await user.src.geocode(text)).name; } catch (e) { return json({ error: 'place', field: k, message: e.message }, 422); }
      saved[k] = text;
      return null;
    }));
    if (wrong.some(Boolean)) return wrong.find(Boolean);
    if (['ask', 'walk', 'bike', 'bus'].includes(body.travel)) saved.travel = body.travel;
    if (body.margin !== undefined && body.margin !== '') saved.margin = Math.min(15, Math.max(0, Math.round(Number(body.margin)) || 0));
    await store.set(`user/${user.id}`, saved);
    return json({ found });
  }

  /** The menu on the glasses. Saves where you are and returns the places to choose from. */
  async function start(body, user) {
    const at = position(body);
    if (at) await store.set(`loc/${user.id}`, { ...at, at: clock().toISOString() });
    const ctx = await contextOf(user, clock());
    const recent = (await store.get(`recent/${user.id}`)) ?? [];
    const own = [ctx.places.thuis && { label: 'Thuis', to: 'thuis' }, ctx.places.werk && { label: 'Werk', to: 'werk' }].filter(Boolean);
    const known = new Set(['thuis', 'huis', 'home', 'werk', 'work', 'mijn werk', 'my work', ...Object.values(ctx.places).map((x) => x.toLowerCase())]);
    return json({ here: Boolean(ctx.here), travel: ctx.travel, places: [...own, ...recent.filter((x) => !known.has(x.toLowerCase())).map((x) => ({ label: x, to: x }))].slice(0, 6) });
  }

  /** From the menu on the glasses: compare ways to travel, or choose one. */
  async function go(body, user) {
    const now = clock();
    const req = { type: 'trip', from: null, to: clip(body.to), when: null, arriveBy: false, mode: null, lang: 'nl' };
    if (!req.to) return json({ error: 'to' }, 400);
    try {
      const ctx = await contextOf(user, now);
      if (['walk', 'bike', 'bus'].includes(body.mode)) {
        req.mode = body.mode;
        const a = await trip(req, user.src, now, ctx);
        await remember(req, a, user);
        return json({ text: toSpeech(a, 'nl') });
      }
      return json(await compare(req, user.src, now, ctx));
    } catch (e) {
      if (!(e instanceof OvError)) console.error(e);
      return json({ error: 'trip', message: e instanceof OvError ? e.message : 'Er ging iets mis.' }, 422);
    }
  }

  return async function handle(request) {
    try { return await route(request); } catch (e) {
      console.error(e);
      return json({ error: 'server' }, 500);
    }
  };

  async function route(request) {
    const { pathname } = new URL(request.url);
    const post = request.method === 'POST';
    if (pathname.startsWith('/api/')) {
      if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
      const run = { '/api/widget': widget, '/api/cards': cards, '/api/nearby': nearby, '/api/ignore': ignore, '/api/settings': settings, '/api/start': start, '/api/go': go }[pathname];
      if (!run || !post) return json({ error: 'not found' }, 404);
      const body = (await request.json().catch(() => null)) ?? {};
      const user = await login(body.key);
      return user instanceof Response ? user : run(body, user);
    }
    if (!pathname.startsWith('/v1/')) return json({ error: 'not found' }, 404);
    const user = await login(request.headers.get('authorization')?.replace(/^Bearer\s+/i, ''));
    if (user instanceof Response) return user;
    if (pathname === '/v1/models') return json({ object: 'list', data: [{ id: 'g2-ov', object: 'model' }] });
    if (pathname === '/v1/chat/completions' && post) return chat((await request.json().catch(() => null)) ?? {}, user);
    return json({ error: 'not found' }, 404);
  }
}
