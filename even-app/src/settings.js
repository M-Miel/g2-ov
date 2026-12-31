import { waitForEvenAppBridge } from '@evenrealities/even_hub_sdk';
import manifest from '../public/widget/manifest.json'; // built in, so the address is the same as the widget's

const $ = (id) => document.getElementById(id);
const say = (s) => { $('status').textContent = s; };
const FIELDS = { key: 'nsKey', home: 'home', work: 'work' }; // form field: name in the Even app's storage

async function save(bridge) {
  const v = Object.fromEntries(Object.keys(FIELDS).map((f) => [f, $(f).value.trim()]));
  say('Sleutel en plaatsen controleren...');
  const url = new URL('/api/settings', manifest.data.endpoint);
  let res;
  try {
    res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(v) });
  } catch { return say('De backend is niet bereikbaar. Er is niets opgeslagen.'); }
  if (res.status === 401) return say('NS weigert deze sleutel. Controleer of je hem helemaal hebt gekopieerd.');
  if (res.status === 503) return say('NS is nu niet bereikbaar. Probeer het later opnieuw.');
  const body = await res.json().catch(() => ({}));
  if (res.status === 422) return say(body.message);
  if (!res.ok) return say(`De backend gaf fout ${res.status}.`);
  for (const [f, name] of Object.entries(FIELDS)) {
    if (!(await bridge.setLocalStorage(name, v[f]))) return say('Opslaan in de Even app is niet gelukt.');
  }
  return say(['Opgeslagen. Je sleutel werkt.', body.found.home && `Thuis: ${body.found.home}`, body.found.work && `Werk: ${body.found.work}`,
    `\nVoor spraak: Even AI > Settings > Agent configuration > Custom agent\nURL: ${url.origin}/v1/chat/completions\nToken: dezelfde NS-sleutel`].filter(Boolean).join('\n'));
}

(async () => {
  const bridge = await waitForEvenAppBridge();
  for (const [f, name] of Object.entries(FIELDS)) $(f).value = (await bridge.getLocalStorage(name)) || '';
  $('form').addEventListener('submit', async (e) => {
    e.preventDefault();
    $('save').disabled = true;
    try { await save(bridge); } catch { say('Er ging iets mis. Probeer het opnieuw.'); }
    $('save').disabled = false;
  });
})();
