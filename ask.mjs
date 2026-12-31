// Test without glasses: NS_API_KEY=... HOME_PLACE="..." npm run ask -- "ik wil naar Oisterwijk om 9 uur"
import { createSources } from './lib/sources.mjs';
import { createServer } from './lib/server.mjs';
let last = null;
const home = process.env.HOME_PLACE;
const handle = createServer({ token: 'local', places: home ? { thuis: home, huis: home, home } : {},
  src: createSources({ nsKey: process.env.NS_API_KEY, contact: process.env.CONTACT || 'https://github.com/' }),
  store: { get: async () => last, set: async (v) => { last = v; } } });
const post = (path, body) => handle(new Request(`http://local${path}`, { method: 'POST', headers: { authorization: 'Bearer local' }, body: JSON.stringify(body) })).then((r) => r.json());
const r = await post('/v1/chat/completions', { messages: [{ role: 'user', content: process.argv.slice(2).join(' ') }] });
console.log(r.choices[0].message.content);
console.log('\nWidget:', await post('/api/widget', { token: 'local' }));
