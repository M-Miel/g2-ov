// The menu on the glasses: pick a place, compare walk, bike and bus, pick one.
import {
  CreateStartUpPageContainer, RebuildPageContainer, ListContainerProperty, ListItemContainerProperty, TextContainerProperty, OsEventTypeList,
} from '@evenrealities/even_hub_sdk';
import manifest from '../public/widget/manifest.json';

export const api = (path, body) => fetch(new URL(path, manifest.data.endpoint), {
  method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
});

let created = false;
let listening = false;
let current = { items: [], back: null };
let turn = 0; // goes up with every screen, so a late answer cannot replace a newer one

async function draw(bridge, title, items, back = null) {
  turn += 1;
  const id = turn;
  current = { items, back };
  const head = new TextContainerProperty({ containerID: 1, containerName: 'title', xPosition: 8, yPosition: 4, width: 560, height: items.length ? 32 : 276, content: title, isEventCapture: items.length ? 0 : 1 });
  const list = items.length ? [new ListContainerProperty({
    containerID: 2, containerName: 'menu', xPosition: 8, yPosition: 44, width: 560, height: 236, isEventCapture: 1,
    itemContainer: new ListItemContainerProperty({ itemCount: items.length, itemWidth: 550, isItemSelectBorderEn: 1, itemName: items.map((x) => x.label.slice(0, 48)) }),
  })] : [];
  const page = { containerTotalNum: 1 + list.length, textObject: [head], ...(list.length && { listObject: list }) };
  if (created) await bridge.rebuildPageContainer(new RebuildPageContainer(page));
  else created = (await bridge.createStartUpPageContainer(new CreateStartUpPageContainer(page))) === 0;
  return id;
}

async function ask(path, body) {
  const res = await api(path, body);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.message ?? (res.status === 401 ? 'NS weigert je sleutel. Open G2 OV op je telefoon.' : 'De server is niet bereikbaar.'));
  return data;
}

export async function startMenu(bridge, key, onGps) {
  if (!listening) {
    listening = true;
    bridge.onEvenHubEvent(({ listEvent, textEvent, sysEvent }) => {
      const type = listEvent?.eventType ?? textEvent?.eventType ?? sysEvent?.eventType ?? OsEventTypeList.CLICK_EVENT;
      if (type === OsEventTypeList.DOUBLE_CLICK_EVENT) { if (current.back) current.back(); else bridge.shutDownPageContainer(1); return; }
      // The glasses leave out index 0, so a missing index means the first item.
      if (listEvent && type === OsEventTypeList.CLICK_EVENT) current.items[listEvent.currentSelectItemIndex ?? 0]?.run?.();
    });
  }
  if (!key) { await draw(bridge, 'Open G2 OV op je telefoon en vul je NS-sleutel in.', []); return; }

  const again = () => startMenu(bridge, key, onGps);
  const fail = (e, back) => draw(bridge, e.message, [{ label: 'Opnieuw', run: back }], again);
  const left = (id) => id !== turn;
  const first = await draw(bridge, 'Locatie zoeken...', []);
  let pos = null;
  try { pos = await bridge.getAppLocation({ accuracy: 'high', timeoutMs: 8000 }); } catch { /* no permission or no signal: start from home */ }
  if (left(first)) return;
  let menu;
  try { menu = await ask('/api/start', { key, ...(pos && { lat: pos.latitude, lon: pos.longitude }) }); } catch (e) { if (!left(first)) fail(e, again); return; }
  onGps?.(menu.here);
  if (left(first)) return;

  const done = async (place, mode) => {
    const id = await draw(bridge, 'Reis ophalen...', [], places);
    try {
      const { text } = await ask('/api/go', { key, to: place.to, mode });
      if (!left(id)) await draw(bridge, text, [], menu.travel === 'ask' ? () => choose(place) : places);
    } catch (e) { if (!left(id)) fail(e, () => choose(place)); }
  };
  const choose = async (place) => {
    if (menu.travel !== 'ask') { done(place, menu.travel); return; }
    const id = await draw(bridge, `${place.label}: vergelijken...`, [], places);
    try {
      const c = await ask('/api/go', { key, to: place.to });
      if (!left(id)) await draw(bridge, `Naar ${c.title}`, c.options.map((o) => ({ label: `${o.label}: weg ${o.leave}, aan ${o.arrive}`, run: () => done(place, o.mode) })), places);
    } catch (e) { if (!left(id)) fail(e, places); }
  };
  function places() {
    const from = menu.here ? 'Vanaf je locatie naar' : 'Vanaf thuis naar';
    if (!menu.places.length) return draw(bridge, 'Nog geen plaatsen. Zeg: Hey Even, ik wil naar ...', []);
    return draw(bridge, from, menu.places.map((p) => ({ label: p.label, run: () => choose(p) })));
  }
  await places();
}
