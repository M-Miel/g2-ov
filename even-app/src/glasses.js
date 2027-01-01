// The screen on the glasses: buses of the closest stop on top, trains of the closest station below.
import {
  CreateStartUpPageContainer, RebuildPageContainer, TextContainerProperty, TextContainerUpgrade, OsEventTypeList,
} from '@evenrealities/even_hub_sdk';
import manifest from '../public/widget/manifest.json';

export const api = (path, body) => fetch(new URL(path, manifest.data.endpoint), {
  method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(15000),
});

export const TIMES_EVERY = 30000;
const LOCATION_EVERY = 4; // every fourth refresh: 2 minutes
const HALF = 144; // height of one half; a line is 28

// Eight text blocks is the most the glasses allow, and exactly one may catch taps.
const column = (id, name, x, y, width, height, tap = 0) => ({ containerID: id, containerName: name, xPosition: x, yPosition: y, width, height, isEventCapture: tap });
const halfBlocks = (id, name, y, tap) => [
  column(id, `${name}Title`, 8, y, 386, 28, tap), column(id + 1, `${name}Times`, 8, y + 28, 62, 112),
  column(id + 2, `${name}Names`, 76, y + 28, 320, 112), column(id + 3, `${name}Info`, 400, y, 168, 140), // starts at the title line: the clock is its first line
];
export const LAYOUTS = {
  board: [...halfBlocks(1, 'bus', 2, 1), ...halfBlocks(5, 'train', 2 + HALF, 0)],
  message: [column(1, 'message', 8, 4, 560, 276, 1)],
};

let created = false;
let shown = { layout: null, texts: [] };
let turn = 0; // goes up with every start and exit, so a late answer cannot replace a newer screen
let onEvent = null;

/** Changes only the texts that are different, so the screen does not flash every 30 seconds. */
async function draw(bridge, layout, texts) {
  const blocks = LAYOUTS[layout].map((b, i) => ({ ...b, content: texts[i] || ' ' }));
  const old = shown;
  shown = { layout, texts: blocks.map((b) => b.content) };
  if (created && old.layout === layout) {
    let ok = true;
    for (const [i, { containerID, containerName, content }] of blocks.entries()) {
      if (content === old.texts[i]) continue;
      ok = (await bridge.textContainerUpgrade(new TextContainerUpgrade({ containerID, containerName, contentOffset: 0, contentLength: old.texts[i].length, content }))) !== false && ok;
    }
    if (ok) return;
  }
  const page = { containerTotalNum: blocks.length, textObject: blocks.map((b) => new TextContainerProperty(b)) };
  if (created) await bridge.rebuildPageContainer(new RebuildPageContainer(page));
  else created = (await bridge.createStartUpPageContainer(new CreateStartUpPageContainer(page))) === 0;
}

async function ask(path, body) {
  let res;
  try { res = await api(path, body); } catch { throw new Error('De server is niet bereikbaar.'); }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.message ?? (res.status === 401 ? 'NS weigert je sleutel. Open G2 OV op je telefoon.' : res.status === 503 ? 'NS is nu niet bereikbaar.' : 'De server is niet bereikbaar.'));
  return data;
}

/** Column texts of a board. `old` marks times that could not be refreshed, `gps` a place that could not. */
function texts({ clock, bus, train }, { old, gps }) {
  const lines = (a) => a.join('\n');
  const head = `${old ? 'OUD' : 'nu'} ${clock}${gps ? `, gps ${gps}` : ''}`;
  return [bus.title, lines(bus.times), lines(bus.names), lines([head, ...bus.info]), train.title, lines(train.times), lines(train.names), lines([' ', ...train.info])];
}

/**
 * Starts the screen and keeps it up to date until the app closes.
 * onData gets { data } or { error } after every refresh, for the page on the phone.
 * Returns refresh(), to ask for new times at once.
 */
export async function startNearby(bridge, key, onData = () => {}) {
  turn += 1;
  const id = turn;
  const left = () => id !== turn;
  let pos = null; let gps = ''; let last = null; let round = 0; let busy = null; let timer = null;
  const stop = () => { clearInterval(timer); if (!left()) turn += 1; };

  const fail = async (message) => {
    onData({ error: message });
    if (last) await draw(bridge, 'board', texts(last, { old: true, gps }));
    else await draw(bridge, 'message', [`${message}\n\nTik om het opnieuw te proberen.`]);
  };
  async function load(locate) {
    if (locate || !pos) {
      let found = null;
      try { found = await bridge.getAppLocation({ accuracy: 'high', timeoutMs: 8000 }); } catch { /* no permission or no signal */ }
      if (left()) return;
      if (found) { pos = { lat: found.latitude, lon: found.longitude }; gps = ''; } else if (last && !gps) gps = last.clock;
      if (!pos) { await fail('Je locatie is niet gevonden. Mag de Even app je locatie gebruiken?'); return; }
    }
    try {
      const data = await ask('/api/nearby', { key, ...pos });
      if (left()) return;
      last = data;
      onData({ data });
      await draw(bridge, 'board', texts(data, { old: false, gps }));
    } catch (e) { if (!left()) await fail(e.message); }
  }
  // One refresh at a time. Asked again meanwhile: run once more afterwards, because the ignore list may have changed.
  let again = false;
  const refresh = (locate = false) => {
    if (busy) { again = true; return busy; }
    busy = (async () => {
      do { again = false; await load(locate); locate = false; } while (again && !left());
    })().finally(() => { busy = null; });
    return busy;
  };

  if (!onEvent) bridge.onEvenHubEvent((e) => onEvent(e));
  onEvent = ({ textEvent, sysEvent, listEvent }) => {
    const event = textEvent ?? sysEvent ?? listEvent;
    if (!event) return;
    const type = event.eventType ?? OsEventTypeList.CLICK_EVENT; // the glasses leave out 0
    // Closing asks the user to confirm, so keep refreshing until the app really stops.
    if (type === OsEventTypeList.DOUBLE_CLICK_EVENT) bridge.shutDownPageContainer(1);
    else if (type === OsEventTypeList.SYSTEM_EXIT_EVENT || type === OsEventTypeList.ABNORMAL_EXIT_EVENT) stop();
    else if (type === OsEventTypeList.CLICK_EVENT && key && !busy && !left()) refresh(true);
  };
  if (!key) { await draw(bridge, 'message', ['Open G2 OV op je telefoon en vul je NS-sleutel in.']); return { refresh: async () => {} }; }

  await draw(bridge, 'message', ['Locatie zoeken...']);
  timer = setInterval(() => {
    if (left()) { clearInterval(timer); return; }
    if (busy) return;
    round += 1;
    refresh(round % LOCATION_EVERY === 0);
  }, TIMES_EVERY);
  await refresh(true);
  return { refresh };
}
