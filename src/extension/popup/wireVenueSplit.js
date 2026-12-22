/**
 * 会場と POP を両方出している間、会場に出ているもの(順位・席・発言欄)を POP ではしまう。
 * 何をしまうかの正本は lib/panelPresence.js。会場の様子は外枠(sidepanel.html)から届く。
 */
import { KEY_POP_KEEP_ALL } from '../../lib/popHelpers.js';
import { POP_OTHER_LIVE_MESSAGE, POP_SPLIT_CLASS, POP_SPLIT_COMPOSE_CLASS, POP_SPLIT_CSS, POP_SPLIT_ROW_ID, VENUE_ABSENT, VENUE_PRESENCE_MESSAGE, isOtherLive } from '../../lib/panelPresence.js';

/**
 * @param {Document} doc
 * @param {() => string} popLive いま POP が出している配信
 * @returns {() => void} 配信が変わったあとに呼ぶ
 */
export function wireVenueSplit(doc, popLive) {
  const win = doc.defaultView;
  const anchor = doc.getElementById('liveStatCards');
  if (!win || win.parent === win || !anchor) return () => {};
  const style = doc.createElement('style');
  style.textContent = POP_SPLIT_CSS;
  doc.head.append(style);

  const row = doc.createElement('div');
  row.id = POP_SPLIT_ROW_ID;
  row.hidden = true;
  const text = doc.createElement('span');
  const button = doc.createElement('button');
  button.type = 'button';
  row.append(text, button);
  // 数字の上。下に置くと、カードの多いサービス(YouTube 等)で最初の画面に入らない。
  anchor.before(row);

  /** @type {import('../../lib/panelPresence.js').VenuePresence} */
  let venue = VENUE_ABSENT;
  let keepAll = false;
  let otherLive = false;
  const paint = () => {
    const other = venue.open && isOtherLive(venue.live, popLive());
    if (other !== otherLive) {
      otherLive = other;
      win.parent.postMessage({ type: POP_OTHER_LIVE_MESSAGE, otherLive }, win.location.origin);
    }
    const both = venue.open && !other;
    const root = doc.documentElement;
    root.classList.toggle(POP_SPLIT_CLASS, both && !keepAll);
    root.classList.toggle(POP_SPLIT_COMPOSE_CLASS, both && !keepAll && venue.compose);
    row.hidden = !both;
    text.textContent = keepAll ? '会場と同じものも出しています' : venue.compose ? '順位・席・発言欄は会場に出ています' : '順位・席は会場に出ています';
    button.textContent = keepAll ? 'しまう' : 'ここにも出す';
  };

  button.addEventListener('click', () => {
    keepAll = !keepAll;
    paint();
    void chrome.storage.local.set({ [KEY_POP_KEEP_ALL]: keepAll });
  });
  win.addEventListener('message', (e) => {
    if (e.source !== win.parent || e.origin !== win.location.origin || e.data?.type !== VENUE_PRESENCE_MESSAGE) return;
    venue = e.data.venue;
    if (!venue.open) otherLive = false;
    paint();
  });
  void chrome.storage.local.get(KEY_POP_KEEP_ALL).then((bag) => {
    keepAll = bag[KEY_POP_KEEP_ALL] === true;
    paint();
    win.parent.postMessage({ type: POP_OTHER_LIVE_MESSAGE, ready: true }, win.location.origin);
  });
  return paint;
}
