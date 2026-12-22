// 横の欄(POP)が開いていることを、同じウィンドウの前に出ているタブの会場へ伝える。
// つないだ port が切れることが「閉じた」の合図になるので、時計での見張りも保存も要らない。
import { PANEL_OPEN_CLASS, PANEL_PRESENCE_HELLO, PANEL_PRESENCE_PORT } from '../lib/panelPresence.js';

/** 横の欄側。 */
export function startPanelPresence() {
  /** @type {{ tabId: number, port: chrome.runtime.Port } | null} */
  let link = null;
  /** @param {number} tabId */
  const connect = (tabId) => {
    if (link?.tabId === tabId) return;
    link?.port.disconnect();
    const port = chrome.tabs.connect(tabId, { name: PANEL_PRESENCE_PORT, frameId: 0 });
    link = { tabId, port };
    port.onDisconnect.addListener(() => {
      void chrome.runtime.lastError; // 会場の無いタブ
      if (link?.port === port) link = null;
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
  void connectActive();
}

/**
 * 会場側。
 * @param {HTMLElement} root .nlsb-root
 * @param {() => void} onChange
 */
export function watchPanelPresence(root, onChange) {
  /** @type {Set<chrome.runtime.Port>} */
  const ports = new Set();
  const paint = () => {
    root.classList.toggle(PANEL_OPEN_CLASS, ports.size > 0);
    onChange();
  };
  chrome.runtime.onConnect.addListener((port) => {
    if (port.name !== PANEL_PRESENCE_PORT) return;
    ports.add(port);
    port.onDisconnect.addListener(() => {
      ports.delete(port);
      paint();
    });
    paint();
  });
  const hello = () => chrome.runtime.sendMessage({ type: PANEL_PRESENCE_HELLO }).catch(() => {}); // 横の欄が開いていなければ受け手がいない
  void hello();
  window.addEventListener('pageshow', (e) => { if (e.persisted) void hello(); });
}
