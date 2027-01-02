// The screen on the glasses: buses of the closest stop on top, trains of the closest station below.
import {
  CreateStartUpPageContainer, RebuildPageContainer, TextContainerProperty, TextContainerUpgrade, OsEventTypeList,
} from '@evenrealities/even_hub_sdk';
import manifest from '../public/widget/manifest.json';
import { alignRight } from '../../lib/fit.mjs';
import { scramble } from './scramble.js';

export const api = (path, body) => fetch(new URL(path, manifest.data.endpoint), {
  method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(15000),
});

export const TIMES_EVERY = 30000;
const LOCATION_EVERY = 4; // every fourth refresh: 2 minutes
const HALF = 146; // height of one half; a line is 27
export const SCRAMBLE = 450; // the text scramble, in ms
const STEP = 75; // time between two steps of it

// Eight text blocks is the most the glasses allow, and exactly one may catch taps.
const column = (id, name, x, y, width, height, tap = 0) => ({ containerID: id, containerName: name, xPosition: x, yPosition: y, width, height, isEventCapture: tap });
const CARD = { borderWidth: 2, borderColor: 8, borderRadius: 6 };
// A card with the stop, on top of a card with the departures. The block with times is the lower card itself,
// because a separate box would be a ninth block. That is why titles and times start with spaces.
const halfBlocks = (id, name, y, tap) => [
  { ...column(id, `${name}Title`, 0, y, 300, 31, tap), ...CARD, textColor: 2 }, { ...column(id + 1, `${name}Times`, 0, y + 29, 576, 113), ...CARD },
  column(id + 2, `${name}Names`, 82, y + 31, 320, 108), column(id + 3, `${name}Info`, 404, y + 4, 172, 135), // starts beside the title: the clock is its first line
];
const PAD = '  ';
export const LAYOUTS = {
  board: [...halfBlocks(1, 'bus', 0, 1), ...halfBlocks(5, 'train', HALF, 0)],
  message: [column(1, 'message', 8, 4, 560, 276, 1)],
};

let created = false;
let shown = { layout: null, texts: [] };
let turn = 0; // goes up with every start and exit, so a late answer cannot replace a newer screen
let onEvent = null;

let pace = 15; // how long the glasses take for one text, in ms; measured all the time

/** Changes one text on the page. */
async function put(bridge, i, content) {
  const old = shown.texts[i];
  if (content === old) return true;
  const { containerID, containerName } = LAYOUTS[shown.layout][i];
  shown.texts[i] = content;
  const start = Date.now();
  const ok = (await bridge.textContainerUpgrade(new TextContainerUpgrade({ containerID, containerName, contentOffset: 0, contentLength: old.length, content }))) !== false;
  pace = (pace + Date.now() - start) / 2;
  return ok;
}

/** Builds a whole page. This flashes, so it is only for a different layout. */
async function build(bridge, layout, texts) {
  shown = { layout, texts: [...texts] };
  const textObject = LAYOUTS[layout].map((b, i) => new TextContainerProperty({ ...b, content: texts[i] }));
  const page = { containerTotalNum: textObject.length, textObject };
  if (created) await bridge.rebuildPageContainer(new RebuildPageContainer(page));
  else created = (await bridge.createStartUpPageContainer(new CreateStartUpPageContainer(page))) === 0;
}

const filled = (layout, texts) => LAYOUTS[layout].map((_, i) => texts[i] || ' ');
const onPage = (layout) => created && shown.layout === layout;

/** Changes only the texts that are different, so the screen does not flash every 30 seconds. */
async function draw(bridge, layout, texts) {
  const goal = filled(layout, texts);
  if (onPage(layout)) {
    let ok = true;
    for (const [i, content] of goal.entries()) ok = (await put(bridge, i, content)) && ok;
    if (ok) return;
  }
  await build(bridge, layout, goal);
}

/**
 * Draws the board with a text scramble. It goes by the clock and keeps time free for the real texts,
 * so slow glasses show fewer steps, or none, instead of taking longer. cut() ends it early.
 */
async function reveal(bridge, texts, cut) {
  const goal = filled('board', texts);
  const fresh = !onPage('board');
  const before = fresh ? goal.map(() => '') : [...shown.texts];
  const at = (i, p) => scramble(goal[i], before[i], p);
  if (fresh) await build(bridge, 'board', goal.map((_, i) => at(i, 0)));
  const start = Date.now();
  const spent = () => Date.now() - start;
  const waiting = () => goal.filter((text, i) => text !== shown.texts[i]).length;
  const late = () => cut() || spent() + (waiting() + 1) * pace >= SCRAMBLE;
  for (let step = fresh ? 1 : 0; waiting() && !late(); step += 1) {
    const pause = step * STEP - spent();
    if (pause > 0) await new Promise((r) => { setTimeout(r, pause); });
    for (let i = 0; i < goal.length && !late(); i += 1) await put(bridge, i, at(i, spent() / SCRAMBLE));
  }
  if (!cut()) await draw(bridge, 'board', goal);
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
  const corner = (s) => alignRight(s, 172);
  const half = (x, top) => [PAD + x.title, lines(x.times.map((s) => PAD + s)), lines(x.names), lines([corner(top), ...x.info])];
  return [...half(bus, `${old ? 'OUD ' : ''}${clock}`), ...half(train, gps ? `gps ${gps}` : ' ')];
}

const OPENING = [`${PAD}Bus`, ' ', 'Locatie zoeken...', ' ', `${PAD}Trein`];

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
  let opened = null; // the opening; nothing else draws until it is done
  let ready = false; // there is something to show, so the opening must not keep it waiting
  const stop = () => { clearInterval(timer); if (!left()) turn += 1; };

  const fail = async (message) => {
    onData({ error: message });
    ready = true;
    await opened;
    if (left()) return;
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
      ready = true;
      await opened;
      if (left()) return;
      await reveal(bridge, texts(data, { old: false, gps }), left);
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

  opened = reveal(bridge, OPENING, () => ready || left());
  opened.catch(() => {}); // load() waits for it too and reports the problem
  timer = setInterval(() => {
    if (left()) { clearInterval(timer); return; }
    if (busy) return;
    round += 1;
    refresh(round % LOCATION_EVERY === 0);
  }, TIMES_EVERY);
  await refresh(true);
  return { refresh };
}
