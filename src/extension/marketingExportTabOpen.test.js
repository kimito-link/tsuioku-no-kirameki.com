/** @vitest-environment happy-dom */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { openOrFocusMarketingExportTab } from './marketingExportTabOpen.js';

/**
 * ポップアップの「マーケ」ボタン(devMonitorExportMarketingBtn)を続けて押したとき、
 * 1 回目の「開いているタブを探す(chrome.tabs.query)」が返る前に 2 回目が来ると、
 * 両方が「タブなし」と見てマーケ分析タブが 2 枚開いていた。
 * ボタンが await している本物の関数を、返事の遅い chrome.tabs で確かめる。
 */

const BASE = 'chrome-extension://abc/';
const delay = (ms) => new Promise((r) => setTimeout(r, ms));

/** @type {Array<{ id: number, url: string, windowId: number, pendingUrl?: string }>} */
let tabs = [];
let nextId = 1;

beforeEach(() => {
  tabs = [];
  nextId = 1;
  globalThis.chrome = /** @type {any} */ ({
    runtime: { getURL: (p) => BASE + p },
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
      update: vi.fn(async (id, props) => {
        await delay(5);
        const t = tabs.find((x) => x.id === id);
        if (t && props.url) t.url = props.url;
        return t;
      })
    },
    windows: { update: vi.fn(async () => ({})) }
  });
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('マーケ分析タブを開く(続けて押しても 1 枚)', () => {
  it('2 回続けて押しても、タブは 1 枚だけ開く', async () => {
    await Promise.all([openOrFocusMarketingExportTab('lv1'), openOrFocusMarketingExportTab('lv1')]);
    expect(chrome.tabs.create).toHaveBeenCalledTimes(1);
    expect(tabs).toHaveLength(1);
  });

  it('3 回連打しても 1 枚', async () => {
    await Promise.all([
      openOrFocusMarketingExportTab('lv1'),
      openOrFocusMarketingExportTab('lv1'),
      openOrFocusMarketingExportTab('lv1')
    ]);
    expect(tabs).toHaveLength(1);
  });

  it('1 回押し: タブが無ければ開く', async () => {
    await openOrFocusMarketingExportTab('lv1');
    expect(chrome.tabs.create).toHaveBeenCalledWith({ url: `${BASE}marketing-export.html?lv=lv1` });
    expect(chrome.tabs.update).not.toHaveBeenCalled();
  });

  it('1 回押し: 同じ配信のタブがあれば前に出すだけ(開かない)', async () => {
    tabs.push({ id: 7, url: `${BASE}marketing-export.html?lv=lv1`, windowId: 3 });
    await openOrFocusMarketingExportTab('lv1');
    expect(chrome.tabs.create).not.toHaveBeenCalled();
    expect(chrome.tabs.update).toHaveBeenCalledWith(7, { active: true });
    expect(chrome.windows.update).toHaveBeenCalledWith(3, { focused: true });
  });

  it('1 回目が終わったあとにもう一度押せば、開いたタブを前に出す', async () => {
    await openOrFocusMarketingExportTab('lv1');
    await openOrFocusMarketingExportTab('lv1');
    expect(chrome.tabs.create).toHaveBeenCalledTimes(1);
    expect(chrome.tabs.update).toHaveBeenCalledWith(1, { active: true });
  });

  it('開いたタブがまだ読み込み中(url が空で pendingUrl だけ)でも、もう一度押せばそのタブを前に出す', async () => {
    const target = `${BASE}marketing-export.html?lv=lv1`;
    tabs.push({ id: 7, url: '', pendingUrl: target, windowId: 3 });
    await openOrFocusMarketingExportTab('lv1');
    expect(chrome.tabs.create).not.toHaveBeenCalled();
    expect(tabs).toHaveLength(1);
    expect(chrome.tabs.update).toHaveBeenCalledWith(7, { active: true }); // 読み込み中のタブは作り直さない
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
    await openOrFocusMarketingExportTab('lv1');
    await openOrFocusMarketingExportTab('lv1');
    expect(chrome.tabs.create).toHaveBeenCalledTimes(1);
    expect(tabs).toHaveLength(1);
    expect(chrome.tabs.update).toHaveBeenCalledWith(1, { active: true });
  });

  it('読み込み中のタブの url が about:blank でも、pendingUrl で見分ける', async () => {
    tabs.push({ id: 8, url: 'about:blank', pendingUrl: `${BASE}marketing-export.html?lv=lv1`, windowId: 2 });
    await openOrFocusMarketingExportTab('lv1');
    expect(chrome.tabs.create).not.toHaveBeenCalled();
    expect(chrome.tabs.update).toHaveBeenCalledWith(8, { active: true });
  });

  it('読み込み中のタブが別の配信なら、前に出さずに開く', async () => {
    tabs.push({ id: 8, url: '', pendingUrl: `${BASE}marketing-export.html?lv=lv2`, windowId: 2 });
    await openOrFocusMarketingExportTab('lv1');
    expect(chrome.tabs.create).toHaveBeenCalledTimes(1);
    expect(chrome.tabs.update).not.toHaveBeenCalled();
  });

  it('別の配信なら、それぞれ開く', async () => {
    await Promise.all([openOrFocusMarketingExportTab('lv1'), openOrFocusMarketingExportTab('lv2')]);
    expect(tabs.map((t) => t.url).sort()).toEqual([
      `${BASE}marketing-export.html?lv=lv1`,
      `${BASE}marketing-export.html?lv=lv2`
    ]);
  });

  it('タブを開くのに失敗しても、次に押せばまた開こうとする', async () => {
    chrome.tabs.create.mockRejectedValueOnce(new Error('ctx'));
    expect(await openOrFocusMarketingExportTab('lv1'), '開けなかったと分かる').toEqual({ ok: false });
    expect(await openOrFocusMarketingExportTab('lv1')).toEqual({ ok: true });
    expect(chrome.tabs.create).toHaveBeenCalledTimes(2);
    expect(tabs).toHaveLength(1);
  });
});

describe('ポップアップの「マーケ」ボタンがこの関数を使っている', () => {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
  const src = readFileSync(path.join(root, 'src/extension/popup-entry.js'), 'utf8');

  it('この部品から読み込み、自前の同名関数を持たない', () => {
    expect(src).toContain("import { openOrFocusMarketingExportTab } from './marketingExportTabOpen.js';");
    expect(src).not.toContain('async function openOrFocusMarketingExportTab(');
  });

  it('マーケボタンの押下でこの関数を待つ', () => {
    const body = src.slice(src.indexOf("$('devMonitorExportMarketingBtn')?.addEventListener('click'"));
    const handler = body.slice(0, body.indexOf('});'));
    expect(handler).toMatch(/await openOrTell\(.*openOrFocusMarketingExportTab\(lid\)\)/);
  });
});
