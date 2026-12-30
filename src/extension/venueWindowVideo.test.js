/** @vitest-environment happy-dom */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { focusOrOpenWatchTab } from './venueWindowVideo.js';

/**
 * 別ウィンドウの会場の「元のタブへ」を続けて押したとき、1 回目の「開いているタブを探す
 * (chrome.tabs.query)」が返る前に 2 回目が来ると、両方が「タブなし」と見て配信のタブが
 * 2 枚以上開いていた。ボタンが await している本物の関数を、返事の遅い chrome.tabs で確かめる。
 */

const WATCH = 'https://live.nicovideo.jp/watch/lv1';
const delay = (ms) => new Promise((r) => setTimeout(r, ms));
const isLv = (/** @type {string} */ id) => (/** @type {string} */ u) => u.endsWith(`/watch/${id}`);

/** @type {Array<{ id: number, url: string, windowId: number, __ytUrl?: string, pendingUrl?: string }>} */
let tabs = [];
let nextId = 1;

beforeEach(() => {
  tabs = [];
  nextId = 1;
  globalThis.chrome = /** @type {any} */ ({
    tabs: {
      // 遅い PC: 探した時点の一覧を、少し遅れて返す
      query: vi.fn(async () => {
        const snap = tabs.map((t) => ({ ...t }));
        await delay(20);
        return snap;
      }),
      create: vi.fn(async ({ url }) => {
        await delay(20);
        const t = { id: nextId++, url, windowId: 1 };
        tabs.push(t);
        return t;
      }),
      update: vi.fn(async (id) => {
        await delay(20);
        return tabs.find((x) => x.id === id);
      })
    },
    windows: {
      update: vi.fn(async () => {
        await delay(20);
        return {};
      })
    }
  });
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('会場の「元のタブへ」(続けて押しても 1 枚)', () => {
  it('2 回続けて押しても、タブは 1 枚だけ開く', async () => {
    await Promise.all([focusOrOpenWatchTab(WATCH, isLv('lv1')), focusOrOpenWatchTab(WATCH, isLv('lv1'))]);
    expect(chrome.tabs.create).toHaveBeenCalledTimes(1);
    expect(tabs).toHaveLength(1);
  });

  it('3 回連打しても 1 枚', async () => {
    await Promise.all([
      focusOrOpenWatchTab(WATCH, isLv('lv1')),
      focusOrOpenWatchTab(WATCH, isLv('lv1')),
      focusOrOpenWatchTab(WATCH, isLv('lv1'))
    ]);
    expect(chrome.tabs.create).toHaveBeenCalledTimes(1);
    expect(tabs).toHaveLength(1);
  });

  it('1 回押し: タブが無ければ開く', async () => {
    await focusOrOpenWatchTab(WATCH, isLv('lv1'));
    expect(chrome.tabs.create).toHaveBeenCalledWith({ url: WATCH });
    expect(chrome.tabs.update).not.toHaveBeenCalled();
  });

  it('1 回押し: 同じ配信のタブがあれば前に出すだけ(開かない)', async () => {
    tabs.push({ id: 7, url: WATCH, windowId: 3 });
    await focusOrOpenWatchTab(WATCH, isLv('lv1'));
    expect(chrome.tabs.create).not.toHaveBeenCalled();
    expect(chrome.tabs.update).toHaveBeenCalledWith(7, { active: true });
    expect(chrome.windows.update).toHaveBeenCalledWith(3, { focused: true });
  });

  it('1 回押し: YouTube 系のタブは __ytUrl で見分けて前に出す', async () => {
    tabs.push({ id: 9, url: 'https://live.nicovideo.jp/watch/lv999', __ytUrl: WATCH, windowId: 4 });
    await focusOrOpenWatchTab(WATCH, isLv('lv1'));
    expect(chrome.tabs.create).not.toHaveBeenCalled();
    expect(chrome.tabs.update).toHaveBeenCalledWith(9, { active: true });
  });

  it('続けて押したとき、あるタブを前に出すのも 1 回で済む', async () => {
    tabs.push({ id: 7, url: WATCH, windowId: 3 });
    await Promise.all([focusOrOpenWatchTab(WATCH, isLv('lv1')), focusOrOpenWatchTab(WATCH, isLv('lv1'))]);
    expect(chrome.tabs.create).not.toHaveBeenCalled();
    expect(chrome.tabs.update).toHaveBeenCalledTimes(1);
  });

  it('URL が無い(開き先が分からない)ときは、探すだけで開かない', async () => {
    await focusOrOpenWatchTab('', isLv('lv1'));
    expect(chrome.tabs.create).not.toHaveBeenCalled();
  });

  it('1 回目が終わったあとにもう一度押せば、開いたタブを前に出す', async () => {
    await focusOrOpenWatchTab(WATCH, isLv('lv1'));
    await focusOrOpenWatchTab(WATCH, isLv('lv1'));
    expect(chrome.tabs.create).toHaveBeenCalledTimes(1);
    expect(chrome.tabs.update).toHaveBeenCalledWith(1, { active: true });
  });

  it('タブを開くのに失敗しても、次に押せばまた開こうとする', async () => {
    chrome.tabs.create.mockRejectedValueOnce(new Error('ctx'));
    await expect(focusOrOpenWatchTab(WATCH, isLv('lv1'))).rejects.toThrow('ctx');
    await focusOrOpenWatchTab(WATCH, isLv('lv1'));
    expect(chrome.tabs.create).toHaveBeenCalledTimes(2);
    expect(tabs).toHaveLength(1);
  });

  it('開いたタブがまだ読み込み中(url が空で pendingUrl だけ)でも、もう一度押せばそのタブを前に出す', async () => {
    tabs.push({ id: 7, url: '', pendingUrl: WATCH, windowId: 3 });
    await focusOrOpenWatchTab(WATCH, isLv('lv1'));
    expect(chrome.tabs.create).not.toHaveBeenCalled();
    expect(tabs).toHaveLength(1);
    expect(chrome.tabs.update).toHaveBeenCalledWith(7, { active: true });
    expect(chrome.windows.update).toHaveBeenCalledWith(3, { focused: true });
  });

  it('1 回目で開いたタブがまだ読み込み中のうちに 2 回目を押しても、2 枚目は開かない', async () => {
    // 本物の Chrome: tabs.create が返った直後のタブは url が空で、行き先は pendingUrl にだけある
    chrome.tabs.create.mockImplementationOnce(async ({ url }) => {
      await delay(20);
      const t = { id: nextId++, url: '', pendingUrl: url, windowId: 1 };
      tabs.push(t);
      return t;
    });
    await focusOrOpenWatchTab(WATCH, isLv('lv1'));
    await focusOrOpenWatchTab(WATCH, isLv('lv1'));
    expect(chrome.tabs.create).toHaveBeenCalledTimes(1);
    expect(tabs).toHaveLength(1);
    expect(chrome.tabs.update).toHaveBeenCalledWith(1, { active: true });
  });

  it('読み込み中のタブの url が about:blank でも、pendingUrl で見分ける', async () => {
    tabs.push({ id: 8, url: 'about:blank', pendingUrl: WATCH, windowId: 2 });
    await focusOrOpenWatchTab(WATCH, isLv('lv1'));
    expect(chrome.tabs.create).not.toHaveBeenCalled();
    expect(chrome.tabs.update).toHaveBeenCalledWith(8, { active: true });
  });

  it('読み込み中のタブが別の配信なら、前に出さずに開く', async () => {
    tabs.push({ id: 8, url: '', pendingUrl: 'https://live.nicovideo.jp/watch/lv2', windowId: 2 });
    await focusOrOpenWatchTab(WATCH, isLv('lv1'));
    expect(chrome.tabs.create).toHaveBeenCalledTimes(1);
    expect(chrome.tabs.update).not.toHaveBeenCalled();
  });

  it('別の配信なら、それぞれ開く', async () => {
    const other = 'https://live.nicovideo.jp/watch/lv2';
    await Promise.all([focusOrOpenWatchTab(WATCH, isLv('lv1')), focusOrOpenWatchTab(other, isLv('lv2'))]);
    expect(tabs.map((t) => t.url).sort()).toEqual([WATCH, other]);
  });
});

describe('会場の窓(venue-entry.js)の「元のタブへ」がこの関数を使っている', () => {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
  const src = readFileSync(path.join(root, 'src/extension/venue-entry.js'), 'utf8');

  it('この部品から読み込んで、押したときに待つ', () => {
    expect(src).toContain("import { focusOrOpenWatchTab } from './venueWindowVideo.js';");
    expect(src).toContain('await focusOrOpenWatchTab(');
  });
});
