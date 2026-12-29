import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createKkVodPause, KK_VOD_PAUSE_MAX_MS, KK_VOD_PAUSE_MIN_MS } from './kkVodPause.js';

describe('Kick 録画の 429 のあとの休み', () => {
  it('続けて断られると休みが倍にのび、5分で止まる', () => {
    const p = createKkVodPause();
    let t = 1_000;
    for (const ms of [30_000, 60_000, 120_000, 240_000, 300_000, 300_000]) {
      p.limited(t, t);
      expect(p.active(t + ms - 1)).toBe(true);
      expect(p.active(t + ms)).toBe(false);
      t += ms;
    }
    expect(KK_VOD_PAUSE_MAX_MS).toBe(300_000);
  });

  it('断られる前に頼んだ分の返事では、のばさず戻しもしない', () => {
    const p = createKkVodPause();
    p.limited(1_000, 2_000);
    p.limited(1_500, 2_500);
    expect(p.active(2_000 + KK_VOD_PAUSE_MIN_MS)).toBe(false);
    p.succeeded(1_800);
    p.limited(40_000, 40_000);
    expect(p.active(40_000 + KK_VOD_PAUSE_MIN_MS)).toBe(true);
  });

  it('読めたら、次は最初の長さから', () => {
    const p = createKkVodPause();
    p.limited(1_000, 1_000);
    p.succeeded(32_000);
    p.limited(40_000, 40_000);
    expect(p.active(40_000 + KK_VOD_PAUSE_MIN_MS)).toBe(false);
  });
});

describe('コメントとフォロワー数で休みを共有する', () => {
  const prevChrome = globalThis.chrome;
  beforeEach(() => {
    vi.resetModules();
    globalThis.chrome = /** @type {any} */ ({
      storage: { local: { get: async () => ({}), set: async () => {} } },
      runtime: { sendMessage: async () => ({ ok: true }) },
    });
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    if (prevChrome === undefined) Reflect.deleteProperty(globalThis, 'chrome');
    else globalThis.chrome = prevChrome;
  });

  it.each([
    ['コメントの読み足し', 'kickVodFetchJson', 'https://web.kick.com/api/v1/chat/1/history'],
    ['チャンネルの情報', 'kickPageJson', 'https://kick.com/api/v2/channels/streamer'],
  ])('%sが 429 なら、フォロワー数を聞きに行かない', async (_name, reader, url) => {
    const fetchMock = vi.fn(async () => ({ ok: false, status: 429, json: async () => ({}) }));
    vi.stubGlobal('fetch', fetchMock);
    const seed = /** @type {any} */ (await import('./kkVodCommentSeed.js'));
    const client = await import('../../extension/influenceCacheClient.js');
    await expect(seed[reader](url)).rejects.toThrow('429');
    expect(fetchMock).toHaveBeenCalledTimes(1);
    client.scheduleKkVodCommenterFollowers([{ id: 'kk:@viewer1' }]);
    await vi.waitFor(() => expect(client.influenceReadStats().queued).toBe(0));
    await new Promise((r) => setTimeout(r, 30));
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
