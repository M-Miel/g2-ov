import { getStore } from '@netlify/blobs';
import { createSources } from '../../lib/sources.mjs';
import { createServer } from '../../lib/server.mjs';

// No secrets here: every user sends their own NS key.
const contact = process.env.CONTACT || 'https://github.com/M-Miel/g2-ov';
const blobs = () => getStore({ name: 'g2-ov', consistency: 'strong' });
const handle = createServer({
  sourcesFor: (nsKey) => createSources({ nsKey, contact }),
  store: { get: (name) => blobs().get(name, { type: 'json' }), set: (name, value) => blobs().setJSON(name, value) },
});
export default (request) => handle(request);
export const config = { path: ['/v1/models', '/v1/chat/completions', '/api/widget', '/api/settings', '/api/start', '/api/go'] };
