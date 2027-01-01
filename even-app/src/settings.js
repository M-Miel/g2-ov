// The page on the phone: the NS key, what is near you, and what you have hidden.
import { waitForEvenAppBridge } from '@evenrealities/even_hub_sdk';
import { startNearby, api } from './glasses.js';

const $ = (id) => document.getElementById(id);
const say = (s) => { $('status').textContent = s; };
let screen = null; // the running glasses screen
let key = '';

const arrow = (to) => (to ? ` naar ${to}` : ', alle richtingen');
const label = (e) => (e.kind === 'line' ? `${e.mode === 'bus' ? `Lijn ${e.line}` : e.line}${arrow(e.to)}` : e.kind === 'stop' ? `Halte ${e.name}` : `Station ${e.name}`);

function row(text, button, run, strong = false) {
  const li = document.createElement('li');
  const span = document.createElement(strong ? 'strong' : 'span');
  span.textContent = text;
  const b = document.createElement('button');
  b.type = 'button'; b.textContent = button; b.setAttribute('aria-label', `${button}: ${text}`);
  b.addEventListener('click', run);
  li.append(span, b);
  return li;
}

/** Hides something, or shows it again, and then refreshes the glasses. */
async function change(body) {
  document.querySelectorAll('li button').forEach((b) => { b.disabled = true; });
  say('');
  try {
    const res = await api('/api/ignore', { key, ...body });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.message);
    showIgnored(data.ignore);
    await screen?.refresh();
  } catch (e) { say(e.message && e.name === 'Error' ? e.message : 'Dat is niet gelukt. Probeer het opnieuw.'); }
  document.querySelectorAll('li button').forEach((b) => { b.disabled = false; });
}

function showIgnored(list) {
  $('ignored').replaceChildren(...list.map((e) => row(label(e), 'Toon weer', () => change({ remove: e }))));
  $('none').hidden = list.length > 0;
}

function show({ data, error }) {
  $('nearby').hidden = false;
  $('note').textContent = error ?? `Bijgewerkt om ${data.clock}.`;
  if (!data) return;
  $('near').replaceChildren(...data.near.flatMap((p) => [
    row(`${p.name}, ${p.distance}`, 'Negeer', () => change({ add: p.entry }), true),
    ...p.lines.map((e) => row(label(e), 'Negeer', () => change({ add: e }))),
  ]));
  if (!data.near.length) $('note').textContent += ' Er vertrekt niets in de buurt.';
  showIgnored(data.ignore);
}

async function save(bridge) {
  const given = $('key').value.trim();
  say('Sleutel controleren...');
  let res;
  try { res = await api('/api/settings', { key: given }); } catch { return say('De backend is niet bereikbaar. Er is niets opgeslagen.'); }
  if (res.status === 401) return say('NS weigert deze sleutel. Controleer of je hem helemaal hebt gekopieerd.');
  if (res.status === 503) return say('NS is nu niet bereikbaar. Probeer het later opnieuw.');
  if (!res.ok) return say(`De backend gaf fout ${res.status}.`);
  if (!(await bridge.setLocalStorage('nsKey', given))) return say('Opslaan in de Even app is niet gelukt.');
  say('Opgeslagen. Je sleutel werkt.');
  return start(bridge, given);
}

async function start(bridge, given) {
  key = given;
  screen = null;
  screen = await startNearby(bridge, key, show);
}

(async () => {
  const bridge = await waitForEvenAppBridge();
  $('key').value = (await bridge.getLocalStorage('nsKey')) || '';
  $('form').addEventListener('submit', async (e) => {
    e.preventDefault();
    $('save').disabled = true;
    try { await save(bridge); } catch { say('Er ging iets mis. Probeer het opnieuw.'); }
    $('save').disabled = false;
  });
  await start(bridge, $('key').value.trim());
})();
