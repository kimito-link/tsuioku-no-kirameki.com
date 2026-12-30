// 横の欄(POP)と会場が、互いに出ていることを伝え合う。
// つないだ port が切れることが「閉じた」の合図になるので、時計での見張りも保存も要らない。
import { PANEL_OPEN_CLASS, PANEL_PRESENCE_HELLO, PANEL_PRESENCE_PORT, POP_OTHER_LIVE_MESSAGE, VENUE_ABSENT, VENUE_PRESENCE_MESSAGE } from '../lib/panelPresence.js';

/** @typedef {import('../lib/panelPresence.js').VenuePresence} VenuePresence */

/** 横の欄側(sidepanel.html)。同じウィンドウの前に出ているタブの会場とつなぎ、中の POP(iframe)へ中継する。 */
export function startPanelPresence() {
  const frame = document.querySelector('iframe');
  /** @type {{ tabId: number, port: chrome.runtime.Port } | null} */
  let link = null;
  /** @type {VenuePresence} */
  let venue = VENUE_ABSENT;
  const relay = () => frame?.contentWindow?.postMessage({ type: VENUE_PRESENCE_MESSAGE, venue }, location.origin);
  /** @param {VenuePresence} next */
  const setVenue = (next) => {
    venue = next;
    relay();
  };
  /** @param {number} tabId */
  const connect = (tabId) => {
    if (link?.tabId === tabId) return;
    link?.port.disconnect();
    setVenue(VENUE_ABSENT);
    const port = chrome.tabs.connect(tabId, { name: PANEL_PRESENCE_PORT, frameId: 0 });
    link = { tabId, port };
    port.onMessage.addListener((next) => {
      if (link?.port === port) setVenue(next);
    });
    port.onDisconnect.addListener(() => {
      void chrome.runtime.lastError; // 会場の無いタブ
      if (link?.port !== port) return;
      link = null;
      setVenue(VENUE_ABSENT);
    });
  };
  const connectActive = async () => {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (tab?.id !== undefined) connect(tab.id);
  };
  chrome.tabs.onActivated.addListener(() => void connectActive());
  chrome.runtime.onMessage.addListener((msg, sender) => {
    if (msg?.type === PANEL_PRESENCE_HELLO && sender.tab?.active) void connectActive();
  });
  window.addEventListener('message', (e) => {
    if (e.source !== frame?.contentWindow || e.origin !== location.origin || e.data?.type !== POP_OTHER_LIVE_MESSAGE) return;
    if (e.data.ready) relay(); // 中の POP が読み込み直された
    else link?.port.postMessage({ otherLive: e.data.otherLive === true });
  });
  void connectActive();
}

/**
 * 会場側。
 * @param {HTMLElement} root .nlsb-root
 * @param {{ live: () => string, compose: () => boolean, noteHost: () => HTMLElement, onChange: () => void }} deps
 * @returns {() => void} 会場の開け閉め・配信の切り替えのあとに呼ぶ(変わったときだけ伝える)
 */
export function watchPanelPresence(root, deps) {
  /** @type {Map<chrome.runtime.Port, { sent: string, otherLive: boolean }>} */
  const ports = new Map();
  let noted = false;
  const note = () => {
    if (noted) return;
    noted = true;
    const el = document.createElement('div');
    el.className = 'nlsb-panel-note';
    el.setAttribute('role', 'status');
    el.textContent = '数字は横の欄に出しています';
    deps.noteHost().append(el);
    setTimeout(() => el.remove(), 4000);
  };
  const sync = () => {
    const open = root.classList.contains('nlsb-is-open') && !root.classList.contains('nlsb-is-tucked');
    const state = { open, live: deps.live(), compose: deps.compose() };
    const text = JSON.stringify(state);
    for (const [port, p] of ports) {
      if (p.sent === text) continue;
      p.sent = text;
      port.postMessage(state);
    }
    if (open && root.classList.contains(PANEL_OPEN_CLASS)) note();
  };
  const paint = () => {
    root.classList.toggle(PANEL_OPEN_CLASS, [...ports.values()].some((p) => !p.otherLive));
    deps.onChange();
    sync();
  };
  chrome.runtime.onConnect.addListener((port) => {
    if (port.name !== PANEL_PRESENCE_PORT) return;
    ports.set(port, { sent: '', otherLive: false });
    port.onMessage.addListener((msg) => {
      const p = ports.get(port);
      if (!p || p.otherLive === msg.otherLive) return;
      p.otherLive = msg.otherLive;
      paint();
    });
    port.onDisconnect.addListener(() => {
      ports.delete(port);
      paint();
    });
    paint();
  });
  const hello = () => chrome.runtime.sendMessage({ type: PANEL_PRESENCE_HELLO }).catch(() => {}); // 横の欄が開いていなければ受け手がいない
  void hello();
  window.addEventListener('pageshow', (e) => { if (e.persisted) void hello(); });
  return sync;
}
