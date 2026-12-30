// @vitest-environment happy-dom
// 投稿のレポートの「コメント記録」の章に、放送・配信者・枠・区間の長さが並んでいた(2026-12-31)。
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { buildHtmlReportDocument } from './htmlReportDocument.js';

const LIVE_WORDS = /配信|放送|番組|ギフト|区間の長さ|枠/;

beforeEach(() => {
  globalThis.chrome = /** @type {any} */ ({
    runtime: { getURL: (/** @type {string} */ p) => `chrome-extension://fake/${p}`, sendMessage: (/** @type {any} */ _m, /** @type {any} */ cb) => cb?.(null) },
    storage: { local: { get: vi.fn(async () => ({})), set: vi.fn(async () => {}) } }
  });
  globalThis.fetch = /** @type {any} */ (vi.fn(async () => ({ ok: false })));
});

/** @param {string} platform @param {string} contentKind @param {object[]} [more] 足す行 */
async function wordsOf(platform, contentKind, more = []) {
  const rows = [...Array.from({ length: 12 }, (_, i) => ({
    id: `c${i}`, liveId: 'lv900000001', commentNo: String(i + 1), text: 'すてき', userId: `u${i % 4}`, nickname: `合成${i % 4}`,
    capturedAt: Date.UTC(2026, 11, 20, 3, i)
  })), ...more];
  const html = await buildHtmlReportDocument(
    rows,
    /** @type {any} */ ({ platform, broadcastTitle: '合成の題', broadcasterName: '合成の人', platformFacts: { contentKind } }),
    null, 'lv900000001', 'https://example.com/p/1', null,
    /** @type {any} */ ({
      readOfficialEventDomBundleFromStorage: async () => null, resolveBroadcasterProfileModel: async () => ({ name: '合成の人', userId: 'u99', profileUrl: 'https://example.com/u99', sns: [] }),
      withTimeout: (/** @type {Promise<any>} */ p) => p, readAllCommentsForLive: async () => [], yieldToBrowserPaint: async () => {},
      getCachedAnonymousIdenticonDataUrl: () => '', watchMetaSnapshot: null, inlinePassive: false,
      watchSnapshotStorageKey: (/** @type {string} */ id) => `nls_watch_snapshot_${id}`, embedForMarketing: true
    })
  );
  const doc = new DOMParser().parseFromString(html, 'text/html');
  doc.querySelectorAll('script,style').forEach((n) => n.remove());
  const words = [...doc.body.querySelectorAll('*')].flatMap((n) => [...n.childNodes].filter((c) => c.nodeType === 3).map((c) => String(c.textContent).trim()));
  const attrs = [...doc.querySelectorAll('[alt],[placeholder]')].map((n) => n.getAttribute('alt') || n.getAttribute('placeholder') || '');
  return [...words, ...attrs].filter(Boolean);
}

describe('コメント記録の章の言葉', () => {
  it('Instagram の投稿に、配信のための言葉が出ない', async () => {
    const words = await wordsOf('instagram', 'video');
    expect(words.length).toBeGreaterThan(20);
    expect(words.filter((w) => LIVE_WORDS.test(w))).toEqual([]);
  });
  it('本人のコメントとお知らせの行が混ざっても、配信者・ギフトと書かない', async () => {
    const own = { id: 'own', liveId: 'lv900000001', commentNo: '13', text: 'ありがとう', userId: 'u99', nickname: '合成の人', isCreator: true, capturedAt: Date.UTC(2026, 11, 20, 4) };
    const notice = { ...own, id: 'notice', commentNo: '14', userId: 'u5', nickname: '合成5', isCreator: false, ytKind: 'paid' };
    for (const more of [[own, notice], [notice]]) {
      const words = await wordsOf('instagram', 'video', more);
      expect(words.filter((w) => LIVE_WORDS.test(w))).toEqual([]);
      expect(words.some((w) => /記録した \d+ 件.*インスタグラマー/.test(w))).toBe(true);
    }
  });
  it('Instagram の配信では今までどおり', async () => {
    expect(await wordsOf('instagram', 'live')).toEqual(expect.arrayContaining(['放送タイトル', '配信者ID']));
  });
});
