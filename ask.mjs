// Test without glasses: NS_API_KEY=... HOME_PLACE="..." npm run ask -- "ik wil naar Oisterwijk om 9 uur"
import { createSources } from './lib/sources.mjs';
import { createServer } from './lib/server.mjs';
const key = process.env.NS_API_KEY ?? '';
const data = new Map();
const handle = createServer({
  sourcesFor: (nsKey) => createSources({ nsKey, contact: process.env.CONTACT || 'https://github.com/M-Miel/g2-ov' }),
  store: { get: async (k) => data.get(k), set: async (k, v) => { data.set(k, v); } },
});
const post = async (path, body) => {
  const r = await handle(new Request(`http://local${path}`, { method: 'POST', headers: { authorization: `Bearer ${key}` }, body: JSON.stringify({ key, ...body }) }));
  if (r.status === 401) { console.error('NS weigert deze sleutel. Klopt NS_API_KEY?'); process.exit(1); }
  if (r.status === 503) { console.error('NS is niet bereikbaar.'); process.exit(1); }
  return r.json();
};
if (process.env.HOME_PLACE) console.log('Thuis:', (await post('/api/settings', { home: process.env.HOME_PLACE })).found?.home ?? 'niet gevonden');
const r = await post('/v1/chat/completions', { messages: [{ role: 'user', content: process.argv.slice(2).join(' ') }] });
console.log(r.choices[0].message.content);
const w = await post('/api/widget');
console.log('\nWidget:', Object.fromEntries(Object.entries(w).filter(([k]) => !k.startsWith('big'))));
