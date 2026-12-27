// @vitest-environment happy-dom
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { installYtHiddenTimers, relayYtHiddenTicks, serveYtHiddenTicks } from './ytHiddenTimers.js';

const TICK = 'nl-yt-hidden-tick';
/** タイマーが1分に1回まで減らされた窓。 */
function throttledWindow(pathname = '/live_chat') {
  const doc = Object.assign(new EventTarget(), { hidden: false });
  const slow = (/** @type {number} */ ms) => (doc.hidden ? Math.ceil((Number(ms) || 0) / 60_000) * 60_000 : ms);
  return {
    location: { pathname },
    document: doc,
    CustomEvent,
    reportError: vi.fn(),
    setTimeout: (/** @type {any} */ fn, /** @type {number} */ ms) => setTimeout(fn, slow(ms)),
    setInterval: (/** @type {any} */ fn, /** @type {number} */ ms) => setInterval(fn, slow(ms)),
    clearTimeout: (/** @type {any} */ id) => clearTimeout(id),
    clearInterval: (/** @type {any} */ id) => clearInterval(id)
  };
}
/** 裏方から0.5秒ごとの合図が来ている状態で時間を進める */
function passWithTicks(/** @type {any} */ win, /** @type {number} */ ms) {
  for (let t = 0; t < ms; t += 500) {
    vi.advanceTimersByTime(500);
    win.document.dispatchEvent(new CustomEvent(TICK));
  }
}

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

it('隠れて減らされても期限どおりに、1回だけ動く', () => {
  const win = throttledWindow();
  installYtHiddenTimers(win);
  win.document.hidden = true;
  const once = vi.fn();
  const every = vi.fn();
  win.setTimeout(once, 1000, 'a');
  win.setInterval(every, 2000);
  passWithTicks(win, 10_000);
  expect(once.mock.calls).toEqual([['a']]);
  expect(every).toHaveBeenCalledTimes(5);
  passWithTicks(win, 60_000);
  expect(once).toHaveBeenCalledTimes(1);
});

it('止めたタイマーは合図でも動かず、1つの失敗でほかを止めない', () => {
  const win = throttledWindow();
  installYtHiddenTimers(win);
  win.document.hidden = true;
  const stopped = vi.fn();
  const after = vi.fn();
  const id = win.setTimeout(stopped, 1000);
  win.setTimeout(() => {
    win.clearTimeout(id);
    throw new Error('x');
  }, 500);
  win.setTimeout(after, 1000);
  passWithTicks(win, 2000);
  expect(stopped).not.toHaveBeenCalled();
  expect(after).toHaveBeenCalledTimes(1);
  expect(win.reportError).toHaveBeenCalledTimes(1);
});

it('見えている間は合図で動かさず、ふだんのタイマーと同じ回数だけ動く', () => {
  const win = throttledWindow();
  installYtHiddenTimers(win);
  const every = vi.fn();
  win.setInterval(every, 3000);
  passWithTicks(win, 9000);
  expect(every).toHaveBeenCalledTimes(3);
});

it('チャット欄でないページのタイマーは触らない', () => {
  const win = throttledWindow('/watch');
  const before = win.setTimeout;
  installYtHiddenTimers(win);
  expect(win.setTimeout).toBe(before);
});

it('隠れている間だけ裏方につながり、切れたらつなぎ直す', async () => {
  /** @type {any} */
  let onConnect;
  /** @type {any[]} */
  const ports = [];
  const event = () => {
    /** @type {any[]} */
    const fns = [];
    return { addListener: (/** @type {any} */ fn) => fns.push(fn), emit: (/** @type {any} */ value) => fns.forEach((fn) => fn(value)) };
  };
  const onMessage = event();
  const onAlarm = event();
  const chrome = {
    alarms: { create: vi.fn(), clear: vi.fn(), onAlarm },
    tabs: { query: async () => [{ id: 1 }], sendMessage: async (/** @type {number} */ _id, /** @type {any} */ msg) => onMessage.emit(msg) },
    runtime: {
      id: 'x',
      onMessage,
      onConnect: { addListener: (/** @type {any} */ fn) => (onConnect = fn) },
      connect: ({ name = '' }) => {
        const client = { onMessage: event(), onDisconnect: event(), disconnect: () => server.onDisconnect.emit() };
        const server = { name, postMessage: () => client.onMessage.emit(), onDisconnect: event() };
        ports.push({ client, server });
        onConnect(server);
        return client;
      }
    }
  };
  serveYtHiddenTicks(chrome);
  await vi.advanceTimersByTimeAsync(0);
  const win = throttledWindow();
  const ticks = vi.fn();
  win.document.addEventListener(TICK, ticks);
  relayYtHiddenTicks(win, chrome);
  expect(ports).toHaveLength(0);
  const show = (/** @type {boolean} */ visible) => {
    win.document.hidden = !visible;
    win.document.dispatchEvent(new Event('visibilitychange'));
  };
  show(false);
  vi.advanceTimersByTime(1000);
  expect(ticks).toHaveBeenCalledTimes(2);
  ports[0].server.onDisconnect.emit(); // 裏方が止まり、切れた知らせは来ない
  vi.advanceTimersByTime(60_000);
  expect(ports).toHaveLength(2);
  ports[1].server.onDisconnect.emit();
  ports[1].client.onDisconnect.emit(); // 切れた知らせが来る止まり方
  vi.advanceTimersByTime(60_000);
  expect(ports).toHaveLength(3);
  expect(chrome.alarms.create).toHaveBeenCalledWith(TICK, { periodInMinutes: 0.5 });
  onAlarm.emit({ name: TICK });
  expect(chrome.alarms.clear).not.toHaveBeenCalled();
  ports[2].server.onDisconnect.emit();
  serveYtHiddenTicks(chrome); // 裏方が動き直した。ページのタイマーを待たずにつなぎ直す
  await vi.advanceTimersByTimeAsync(0);
  expect(ports).toHaveLength(4);
  show(true);
  onAlarm.emit({ name: TICK });
  expect(chrome.alarms.clear).toHaveBeenCalledWith(TICK);
  ticks.mockClear();
  vi.advanceTimersByTime(5000);
  expect(ticks).not.toHaveBeenCalled();
});
