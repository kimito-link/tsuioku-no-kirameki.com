// @vitest-environment happy-dom
import { afterEach, expect, it, vi } from 'vitest';

afterEach(() => vi.useRealTimers());

it('何本も配信を移ると前の配信の全行を手放し、戻ると同じ行・同じ番号で読み直す', async () => {
  vi.useFakeTimers({ now: Date.parse('2026-12-27T00:00:00Z'), toFake: ['Date'] });
  const vids = ['aaaaaaaaaa1', 'aaaaaaaaaa2', 'aaaaaaaaaa3', 'aaaaaaaaaa4', 'aaaaaaaaaa5'];
  let backgroundDown = false;
  const event = { addListener() {}, removeListener() {} };
  const rowsOf = (/** @type {string} */ vid) => Array.from({ length: 11_000 }, (_, i) => ({ id: `${vid}-${i}`, pk: `${vid}-${i}`, videoId: vid, channelId: `handle:@u${i % 50}`, name: `@u${i % 50}`, text: `t${i}`, recordedAt: 1_700_000_000_000 + i }));
  /** @type {any} */ (globalThis).chrome = {
    runtime: {
      id: 'x',
      getURL: (/** @type {string} */ p) => p,
      onMessage: event,
      sendMessage: async (/** @type {any} */ m) => {
        if (m?.type !== 'YT_GET_STREAM_COMMENTS') return undefined;
        if (backgroundDown) return undefined;
        return { ok: true, items: m.afterRecordedAt === undefined ? rowsOf(m.videoId) : [] };
      },
    },
    storage: { local: { get: async () => ({}), set: async () => {}, remove: async () => {} }, onChanged: event },
  };
  const shim = await import('../../../extension-youtube/src/ytNicoShim.js');
  const ask = async (/** @type {string} */ vid) => {
    const key = `nls_comments_${shim.pseudoLvForVideoId(vid)}`;
    return (await /** @type {any} */ (globalThis).chrome.storage.local.get([key]))[key];
  };
  const first = await ask(vids[0]);
  expect(first).toHaveLength(11_000);
  for (const vid of vids.slice(1)) {
    vi.setSystemTime(Date.now() + 10 * 60_000);
    expect(await ask(vid)).toHaveLength(11_000);
  }
  // 裏方が答えない間に聞くと、持っている配信だけが行を返す
  backgroundDown = true;
  vi.setSystemTime(Date.now() + 10 * 60_000);
  expect(await ask(vids[4])).toHaveLength(11_000);
  expect(await ask(vids[0])).toBeUndefined();
  backgroundDown = false;
  vi.setSystemTime(Date.now() + 5000);
  const back = await ask(vids[0]);
  expect(back.map((/** @type {any} */ e) => e.commentNo)).toEqual(first.map((/** @type {any} */ e) => e.commentNo));
}, 30_000);
