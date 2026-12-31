// HTTP layer. Everyone brings their own NS key: it is the login for voice, widget and settings.
// The key is only passed on to NS. Saved trips and places are stored under a hash of it.
import { createHash } from 'node:crypto';
import { parse } from './parse.mjs';
import { board, trip, toSpeech, toWidget, emptyWidget, words } from './ov.mjs';
import { OvError } from './sources.mjs';

const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'Content-Type', 'Access-Control-Allow-Methods': 'POST' };
const json = (data, status = 200) => new Response(JSON.stringify(data), {
  status, headers: { ...CORS, 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
});
const clip = (v) => String(v ?? '').trim().slice(0, 120);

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

  const placesOf = async ({ id }) => {
    const { home, work } = (await store.get(`user/${id}`)) ?? {};
    return { ...(home && { thuis: home, huis: home, home }), ...(work && { werk: work, work }) };
  };
  const answer = (req, user, places, now) => (req.type === 'trip' ? trip(req, user.src, now, places)
    : board({ ...req, place: req.place && (places[req.place.toLowerCase()] ?? req.place) }, user.src, now));

  async function chat(body, user) {
    const last = [...(body.messages ?? [])].reverse().find((m) => m.role === 'user')?.content ?? '';
    const text = Array.isArray(last) ? last.map((c) => c.text ?? '').join(' ') : String(last);
    const now = clock();
    const req = parse(text.slice(0, 400), now);
    const t = words(req.lang);
    let content;
    if (req.type === 'unknown') content = t.help;
    else {
      try {
        const a = await answer(req, user, await placesOf(user), now);
        content = toSpeech(a, req.lang);
        await store.set(`last/${user.id}`, { ...req, arriveAt: a.arriveAt, pinned: a.pinned }).then(() => { content += `\n${t.saved}`; }, () => {});
      } catch (e) {
        if (!(e instanceof OvError)) console.error(e);
        content = e instanceof OvError ? e.message : 'Er ging iets mis. Probeer het opnieuw.';
      }
    }
    return json({
      id: `ov-${now.getTime()}`, object: 'chat.completion', created: Math.floor(now.getTime() / 1000), model: 'g2-ov',
      choices: [{ index: 0, message: { role: 'assistant', content }, finish_reason: 'stop' }],
    });
  }

  async function widget(user) {
    const now = clock();
    const req = await store.get(`last/${user.id}`);
    const done = req?.arriveAt && now > new Date(new Date(req.arriveAt).getTime() + 20 * 60000);
    if (!req || done) return json(emptyWidget('G2 OV', 'Zeg: Hey Even, ik wil naar ...'));
    try {
      return json(toWidget(await answer(req, user, await placesOf(user), now), req.lang, now));
    } catch (e) {
      // An error status makes the glasses keep the last good screen.
      console.error(e.message);
      return json({ error: 'bron niet bereikbaar' }, 502);
    }
  }

  /** Saves home and work, and reports which place was understood. */
  async function settings(body, user) {
    const saved = {};
    const found = {};
    for (const k of ['home', 'work']) {
      const text = clip(body[k]);
      if (!text) continue;
      try { found[k] = (await user.src.geocode(text)).name; } catch (e) { return json({ error: 'place', field: k, message: e.message }, 422); }
      saved[k] = text;
    }
    await store.set(`user/${user.id}`, saved);
    return json({ found });
  }

  return async function handle(request) {
    const { pathname } = new URL(request.url);
    const post = request.method === 'POST';
    if (pathname.startsWith('/api/')) {
      if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
      const run = { '/api/widget': (b, u) => widget(u), '/api/settings': settings }[pathname];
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
  };
}
