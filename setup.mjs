// npm run backend -- https://your-site.netlify.app
import { readFileSync, writeFileSync } from 'node:fs';
const url = new URL(process.argv[2] ?? '');
if (url.protocol !== 'https:') throw new Error('Use an https address');
const edit = (file, fn) => { const j = JSON.parse(readFileSync(file)); fn(j); writeFileSync(file, `${JSON.stringify(j, null, 1)}\n`); };
edit('even-app/public/widget/manifest.json', (m) => { m.data.endpoint = `${url.origin}/api/widget`; m.data.request.url = m.data.endpoint; });
edit('even-app/app.json', (a) => { a.permissions[0].whitelist = [url.origin]; });
console.log(`Backend set to ${url.origin}`);
