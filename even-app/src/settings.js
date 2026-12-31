import { waitForEvenAppBridge } from '@evenrealities/even_hub_sdk';

const $ = (id) => document.getElementById(id);
const say = (s) => { $('status').textContent = s; };

(async () => {
  const bridge = await waitForEvenAppBridge();
  $('token').value = (await bridge.getLocalStorage('ovToken')) || '';
  $('form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const token = $('token').value.trim();
    if (!(await bridge.setLocalStorage('ovToken', token))) return say('Opslaan is niet gelukt.');
    say('Opgeslagen. Verbinding testen...');
    try {
      const { data } = await (await fetch('widget/manifest.json')).json();
      const res = await fetch(data.endpoint, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token }) });
      if (res.status === 401) return say('De token klopt niet.');
      if (!res.ok) return say(`Backend gaf fout ${res.status}.`);
      const w = await res.json();
      say(`Werkt. In je widget staat nu: ${w.title}`);
    } catch { say('Opgeslagen, maar de backend is vanaf deze pagina niet bereikbaar. Controleer de widget zelf.'); }
  });
})();
