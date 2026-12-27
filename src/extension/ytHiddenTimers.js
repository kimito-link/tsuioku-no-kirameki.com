/**
 * 【この箱の仕事】隠れて音も出ていない YouTube のタブでも、チャット欄のタイマーを遅らせない。
 * 【理由】Chrome は隠れて音の出ていないタブのタイマーを、最長で1分に1回まで減らす。YouTube はタイマーで行を足し、
 *   通信も開き直すので、会場を別ウィンドウにして元のタブが隠れるとコメントが止まっていた(2026-12-27 会社PC: 90秒で264件届き、会場に114件)。
 * 【しくみ】裏方(service worker)のタイマーは減らされない。隠れている間だけ裏方から合図を受け、期限の来た分を実行する。
 *   元のタイマーも残し、早いほうで1回だけ動かす。見えている間は元のタイマーだけで動く。
 * 【この箱に入らないもの】行の読み取り・記録(content-chat-entry.js)。
 */

/** 裏方との線の名前と、チャット欄の2つの世界へ配る DOM イベントの名前 */
const TICK = 'nl-yt-hidden-tick';
const TICK_MS = 500;
const CHECK_MS = 1000;
const SILENT_MS = 3000;

/**
 * チャット欄の文書の世界1つで、タイマーを合図でも動くようにする。ページの世界と隔離された世界の両方で呼ぶ
 * (YouTube が行を足すタイマーと、その行を記録係が送るタイマーの両方が遅れるため)。
 * @param {any} win
 */
export function installYtHiddenTimers(win) {
  if (!/^\/live_chat(_replay)?$/.test(win.location.pathname)) return;
  const doc = win.document;
  const { setTimeout, setInterval, clearTimeout, clearInterval } = win;
  /** @type {Map<number, { fire: () => void, due: number, every: number }>} */
  const timers = new Map();

  /** @param {any} native @param {boolean} repeat */
  const wrap = (native, repeat) => (/** @type {any} */ fn, /** @type {any} */ ms, /** @type {any[]} */ ...args) => {
    if (typeof fn !== 'function') return native.call(win, fn, ms, ...args);
    const wait = Math.max(0, Number(ms) || 0);
    const timer = { fire: () => fn.apply(win, args), due: Date.now() + wait, every: repeat ? Math.max(4, wait) : 0 };
    const id = native.call(win, () => {
      if (!timers.has(id)) return;
      if (!repeat) timers.delete(id);
      else if (doc.hidden && Date.now() < timer.due - wait / 2) return; // 合図で動かしたばかり
      timer.due = Date.now() + wait;
      timer.fire();
    }, ms);
    timers.set(id, timer);
    return id;
  };
  /** @param {any} native */
  const wrapClear = (native) => (/** @type {any} */ id) => {
    timers.delete(id);
    native.call(win, id);
  };
  win.setTimeout = wrap(setTimeout, false);
  win.setInterval = wrap(setInterval, true);
  win.clearTimeout = wrapClear(clearTimeout);
  win.clearInterval = wrapClear(clearInterval);

  doc.addEventListener(TICK, () => {
    if (!doc.hidden) return;
    const now = Date.now();
    const due = [...timers].filter(([, t]) => t.due <= now).sort(([, a], [, b]) => a.due - b.due);
    for (const [id, timer] of due) {
      if (!timers.has(id)) continue; // 先に動いた分が止めた
      if (timer.every) timer.due = now + timer.every;
      else win.clearTimeout(id);
      try {
        timer.fire();
      } catch (error) {
        win.reportError(error);
      }
    }
  });
}

/** 隔離された世界で、隠れている間だけ裏方から合図を受けて2つの世界へ配る。 @param {any} win @param {any} chrome */
export function relayYtHiddenTicks(win, chrome) {
  if (!/^\/live_chat(_replay)?$/.test(win.location.pathname)) return;
  const doc = win.document;
  /** @type {any} */
  let port = null;
  let lastTickAt = 0;
  const close = () => {
    port?.disconnect();
    port = null;
  };
  const connect = () => {
    if (port || !doc.hidden || !chrome.runtime?.id) return; // 拡張が入れ替わったあとは、つなぎ直さない
    lastTickAt = Date.now();
    const opened = chrome.runtime.connect({ name: TICK });
    port = opened;
    opened.onMessage.addListener(() => {
      lastTickAt = Date.now();
      doc.dispatchEvent(new win.CustomEvent(TICK));
    });
    opened.onDisconnect.addListener(() => {
      if (port === opened) port = null;
    });
  };
  doc.addEventListener('visibilitychange', () => (doc.hidden ? connect() : close()));
  connect();
  // 裏方が途中で止まると、切れた知らせが来ないまま合図だけ止まる(2026-12-28 会社PC)。
  //   裏方が動き直した知らせでつなぎ直す。下の見張りもページのタイマーなので、隠れて5分を過ぎると当てにできない
  chrome.runtime.onMessage.addListener((/** @type {any} */ msg) => {
    if (msg?.type !== TICK) return;
    close();
    connect();
  });
  win.setInterval(() => {
    if (port && Date.now() - lastTickAt > SILENT_MS) close();
    connect();
  }, CHECK_MS);
}

/**
 * 裏方で、つながっている間だけ合図を送る。つながっている間は目覚ましも掛け、裏方が止まっても30秒以内に動き直させる。
 * 動き始めたら YouTube のタブへ知らせ、前の線を切ってつなぎ直してもらう。
 * @param {any} chrome
 */
export function serveYtHiddenTicks(chrome) {
  const ports = new Set();
  chrome.runtime.onConnect.addListener((/** @type {any} */ port) => {
    if (port.name !== TICK) return;
    ports.add(port);
    chrome.alarms.create(TICK, { periodInMinutes: 0.5 });
    const timer = setInterval(() => port.postMessage(0), TICK_MS);
    port.onDisconnect.addListener(() => {
      clearInterval(timer);
      ports.delete(port);
    });
  });
  chrome.alarms.onAlarm.addListener((/** @type {any} */ alarm) => {
    if (alarm.name === TICK && ports.size === 0) chrome.alarms.clear(TICK);
  });
  chrome.tabs.query({ url: 'https://www.youtube.com/*' }).then((/** @type {any[]} */ tabs) => {
    for (const tab of tabs) chrome.tabs.sendMessage(tab.id, { type: TICK }).catch(() => {}); // 読み込み中などで受け手が無いタブ
  });
}
