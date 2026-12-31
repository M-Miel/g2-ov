// HTTP layer: two routes for "Hey Even" (custom agent) and one for the widget.
import { timingSafeEqual, createHash } from 'node:crypto';
import { parse } from './parse.mjs';
import { board, trip, toSpeech, toWidget, emptyWidget, words } from './ov.mjs';
import { OvError } from './sources.mjs';

const json = (data, status = 200) => new Response(JSON.stringify(data), {
  status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
});
const digest = (s) => createHash('sha256').update(String(s ?? '')).digest();

export function createServer({ token, places, src, store, clock = () => new Date() }) {
  const allowed = (given) => Boolean(token) && timingSafeEqual(digest(given), digest(token));
  const answer = (req, now) => (req.type === 'trip' ? trip(req, src, now, places)
    : board({ ...req, place: req.place && (places[req.place.toLowerCase()] ?? req.place) }, src, now));

  async function chat(request) {
    const body = await request.json().catch(() => ({}));
    const last = [...(body.messages ?? [])].reverse().find((m) => m.role === 'user')?.content ?? '';
    const text = Array.isArray(last) ? last.map((c) => c.text ?? '').join(' ') : String(last);
    const now = clock();
    const req = parse(text.slice(0, 400), now);
    const t = words(req.lang);
    let content;
    if (req.type === 'unknown') content = t.help;
    else {
      try {
        const a = await answer(req, now);
        content = toSpeech(a, req.lang);
        await store.set({ ...req, arriveAt: a.arriveAt, pinned: a.pinned }).then(() => { content += `\n${t.saved}`; }, () => {});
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

  async function widget(request) {
    const body = await request.json().catch(() => ({}));
    if (!allowed(body.token)) return json({ error: 'token' }, 401);
    const now = clock();
    const req = await store.get();
    const done = req?.arriveAt && now > new Date(new Date(req.arriveAt).getTime() + 20 * 60000);
    if (!req || done) return json(emptyWidget('G2 OV', 'Zeg: Hey Even, ik wil naar ...'));
    try {
      return json(toWidget(await answer(req, now), req.lang, now));
    } catch (e) {
      // An error status makes the glasses keep the last good screen, including its clock.
      console.error(e.message);
      return json({ error: 'bron niet bereikbaar' }, 502);
    }
  }

  return async function handle(request) {
    const { pathname } = new URL(request.url);
    if (pathname === '/api/widget') return request.method === 'POST' ? widget(request) : json({ error: 'POST' }, 405);
    if (!pathname.startsWith('/v1/')) return json({ error: 'not found' }, 404);
    if (!allowed(request.headers.get('authorization')?.replace(/^Bearer\s+/i, ''))) return json({ error: 'token' }, 401);
    if (pathname === '/v1/models') return json({ object: 'list', data: [{ id: 'g2-ov', object: 'model' }] });
    if (pathname === '/v1/chat/completions' && request.method === 'POST') return chat(request);
    return json({ error: 'not found' }, 404);
  };
}
