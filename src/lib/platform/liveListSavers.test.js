import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ICON_LIST_GAP_MS, LATE_ICONS_GAP_MS, createLiveIconSaver } from '../../../extension-youtube/src/liveIconSaver.js';
import { EMOTE_FIRST_SAVE_MS, EMOTE_KEEP_GAP_MS, EMOTE_SAVE_GAP_MS, createEmoteSaver } from '../../../extension-youtube/src/pfEmoteStore.js';

/** @type {Record<string, any>} */
let disk = {};
/** @type {string[]} */
let writes = [];
beforeEach(() => {
  vi.useFakeTimers();
  disk = {};
  writes = [];
  vi.stubGlobal('chrome', {
    storage: {
      local: {
        get: async (/** @type {string} */ k) => ({ [k]: disk[k] }),
        set: async (/** @type {Record<string, any>} */ bag) => {
          writes.push(...Object.keys(bag));
          Object.assign(disk, bag);
        },
      },
    },
  });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const face = (/** @type {string} */ n) => `https://x.test/${n}.png`;

describe('createLiveIconSaver', () => {
  it('間に合わなかった人は小さい鍵へ先に、一覧は1分に1回だけ書く', async () => {
    const s = createLiveIconSaver('yt_tw_icons', () => true);
    for (let i = 0; i < 30; i += 1) {
      s.remember(`a${i}`, face(`a${i}`), i % 10 === 0);
      await vi.advanceTimersByTimeAsync(1000);
    }
    expect(disk.yt_tw_icons).toBeUndefined();
    expect(Object.keys(disk.yt_tw_icons_late)).toEqual(['a0', 'a10', 'a20']);
    await vi.advanceTimersByTimeAsync(ICON_LIST_GAP_MS);
    expect(Object.keys(disk.yt_tw_icons)).toHaveLength(30);
    expect(writes.filter((k) => k === 'yt_tw_icons')).toHaveLength(1);
  });

  it('ほかのタブが同じ顔を置いてあれば書かない', async () => {
    disk = { yt_tw_icons: { alice: face('alice') } };
    const s = createLiveIconSaver('yt_tw_icons', () => true);
    s.remember('Alice', face('alice'), false);
    await vi.advanceTimersByTimeAsync(ICON_LIST_GAP_MS);
    expect(writes).toEqual([]);
  });

  it('いま書けないときは覚えたまま、次に書く', async () => {
    let ok = false;
    const s = createLiveIconSaver('yt_kk_icons', async () => ok);
    s.remember('bob', face('bob'), true);
    await vi.advanceTimersByTimeAsync(LATE_ICONS_GAP_MS);
    expect(writes).toEqual([]);
    ok = true;
    await s.flush();
    expect(disk.yt_kk_icons).toEqual({ bob: face('bob') });
    expect(disk.yt_kk_icons_late).toEqual({ bob: face('bob') });
  });
});

describe('createEmoteSaver', () => {
  const emote = (/** @type {string} */ name, /** @type {number} */ id) => ({ name, url: `https://files.kick.com/emotes/${id}/fullsize` });

  it('最初はすぐ、あとは新しい絵文字を10秒まとめて書く', async () => {
    const s = createEmoteSaver('yt_kk_emotes');
    s.takeFrom([{ emotes: [emote('KEKW', 1)] }]);
    await vi.advanceTimersByTimeAsync(EMOTE_FIRST_SAVE_MS);
    expect(writes).toHaveLength(1);
    for (let i = 2; i < 11; i += 1) {
      s.takeFrom([{ emotes: [emote(`E${i}`, i)] }]);
      await vi.advanceTimersByTimeAsync(EMOTE_SAVE_GAP_MS / 10);
    }
    await vi.advanceTimersByTimeAsync(EMOTE_SAVE_GAP_MS / 10);
    expect(writes).toHaveLength(2);
    expect(Object.keys(disk.yt_kk_emotes)).toHaveLength(10);
  });

  it('書けなかった絵文字は、次に絵文字が使われたときに一緒に書く', async () => {
    const s = createEmoteSaver('yt_kk_emotes');
    const ok = chrome.storage.local.set;
    chrome.storage.local.set = /** @type {any} */ (async () => { throw new Error('x'); });
    s.takeFrom([{ emotes: [emote('KEKW', 1)] }]);
    await vi.advanceTimersByTimeAsync(EMOTE_FIRST_SAVE_MS);
    chrome.storage.local.set = ok;
    s.takeFrom([{ emotes: [emote('POG', 2)] }]);
    await vi.advanceTimersByTimeAsync(EMOTE_SAVE_GAP_MS);
    expect(Object.keys(disk.yt_kk_emotes)).toEqual(['KEKW', 'POG']);
  });

  it('同じ絵文字だけなら書かず、別のタブに押し出されていたら1分以内に書き戻す', async () => {
    const s = createEmoteSaver('yt_kk_emotes');
    s.takeFrom([{ emotes: [emote('KEKW', 1)] }]);
    await vi.advanceTimersByTimeAsync(EMOTE_FIRST_SAVE_MS);
    s.takeFrom([{ emotes: [emote('KEKW', 1)] }]);
    await vi.advanceTimersByTimeAsync(EMOTE_KEEP_GAP_MS);
    expect(writes).toHaveLength(1);
    disk.yt_kk_emotes = { OTHER: emote('OTHER', 9).url };
    s.takeFrom([{ emotes: [emote('KEKW', 1)] }]);
    await vi.advanceTimersByTimeAsync(EMOTE_KEEP_GAP_MS);
    expect(Object.keys(disk.yt_kk_emotes)).toEqual(['OTHER', 'KEKW']);
  });
});
