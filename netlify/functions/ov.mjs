import { getStore } from '@netlify/blobs';
import { createSources } from '../../lib/sources.mjs';
import { createServer } from '../../lib/server.mjs';

const env = process.env;
const blobs = () => getStore({ name: 'g2-ov', consistency: 'strong' });
let places = {};
try { places = Object.fromEntries(Object.entries(JSON.parse(env.PLACES || '{}')).map(([k, v]) => [k.toLowerCase(), v])); } catch { console.error('PLACES is not valid JSON'); }
if (env.HOME_PLACE) places = { huis: env.HOME_PLACE, home: env.HOME_PLACE, thuis: env.HOME_PLACE, ...places };

const handle = createServer({
  token: env.OV_TOKEN, places,
  src: createSources({ nsKey: env.NS_API_KEY, contact: env.CONTACT || 'https://github.com/' }),
  store: { get: () => blobs().get('last', { type: 'json' }), set: (v) => blobs().setJSON('last', v) },
});
export default (request) => handle(request);
export const config = { path: ['/v1/models', '/v1/chat/completions', '/api/widget'] };
