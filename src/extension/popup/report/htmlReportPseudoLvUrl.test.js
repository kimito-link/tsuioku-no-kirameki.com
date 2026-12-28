// Twitch・YouTube など疑似 lv の配信を「レポート」(マーケ分析＋コメント記録の章)で出したとき、
// コメント記録の章の「概要」の URL に、ニコ生の作り物の住所(live.nicovideo.jp/watch/lv9…)が出ていた。
// マーケの書き出しと同じ道(保存層の行 → exportCommentsFromStoredRows → buildHtmlReportDocument・embedForMarketing)で確かめる。
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { pseudoLvForVideoId, ytSummaryToNicoSnapshot } from '../../../../extension-youtube/src/ytNicoShim.js';
import { exportCommentsFromStoredRows } from '../../../lib/youtube/exportStoredComments.js';
import { setYtLvMetaResolver, ytLvMetaForLv } from '../../../lib/youtube/ytLvKeyBridge.js';
import { buildHtmlReportDocument } from './htmlReportDocument.js';

function installChromeStub() {
  globalThis.chrome = /** @type {any} */ ({
    runtime: {
      getURL: (/** @type {string} */ p) => `chrome-extension://fake/${p}`,
      sendMessage: (/** @type {any} */ _msg, /** @type {any} */ cb) => {
        if (typeof cb === 'function') cb(null);
      },
      lastError: undefined
    },
    storage: { local: { get: vi.fn(async () => ({})), set: vi.fn(async () => {}) } }
  });
  globalThis.fetch = /** @type {any} */ (vi.fn(async () => ({ ok: false })));
}

function deps() {
  return {
    readOfficialEventDomBundleFromStorage: vi.fn(async () => null),
    resolveBroadcasterProfileModel: vi.fn(async () => null),
    withTimeout: (/** @type {Promise<any>} */ p) => p,
    readAllCommentsForLive: vi.fn(async () => []),
    yieldToBrowserPaint: vi.fn(async () => {}),
    getCachedAnonymousIdenticonDataUrl: vi.fn(() => ''),
    watchMetaSnapshot: null,
    inlinePassive: false,
    watchSnapshotStorageKey: (/** @type {string} */ id) => `nls_watch_snapshot_${id}`,
    embedForMarketing: true
  };
}

/** @param {string} platform */
function storedRows(platform) {
  const t0 = Date.parse('2026-12-28T12:00:00.000Z');
  return [
    { channelId: 'tw:1001', name: 'ファンA', text: 'わこつ', recordedAt: t0 + 60_000, postedAtMs: t0 + 60_000, ytPlatform: platform },
    { channelId: 'tw:1002', name: 'ファンB', text: 'こんばんは', recordedAt: t0 + 120_000, postedAtMs: t0 + 120_000, ytPlatform: platform }
  ];
}

/** 概要の表の URL の行(無ければ null) @param {string} html */
function overviewUrlRow(html) {
  const sec = html.slice(html.indexOf('id="sec-overview"'));
  const body = sec.slice(0, sec.indexOf('</tbody>'));
  const m = body.match(/<tr[^>]*><th>URL<\/th><td class="mono">([^<]*)<\/td><\/tr>/);
  return m ? m[1] : null;
}

/** マーケの書き出し(marketing-export-entry.js)と同じ引数で作る @param {string} key @param {string} platform @param {any} sum */
async function marketingCommentChapter(key, platform, sum) {
  const lv = pseudoLvForVideoId(key);
  const snapshot = ytSummaryToNicoSnapshot(sum, key, '', {});
  const comments = await exportCommentsFromStoredRows(storedRows(platform), lv, () => {});
  return buildHtmlReportDocument(/** @type {any} */ (comments), snapshot, '', lv, `https://live.nicovideo.jp/watch/${lv}`, null, /** @type {any} */ (deps()));
}

describe('コメント記録の章の「概要」の URL(疑似 lv)', () => {
  beforeEach(() => {
    installChromeStub();
  });

  it('Twitch の配信は Twitch のページを出し、ニコ生の作り物の住所を出さない', async () => {
    const html = await marketingCommentChapter(
      'tw.kimito_link.41234567890',
      'twitch',
      { title: '雑談', broadcasterName: 'きみとりんく', broadcasterChannelId: 'tw:713936733', broadcasterHandle: 'kimito_link', updatedAt: 1 }
    );
    expect(overviewUrlRow(html)).toBe('https://www.twitch.tv/kimito_link');
    expect(html).not.toMatch(/live\.nicovideo\.jp\/watch\/lv9\d{11}/);
  });

  it('YouTube の配信は YouTube の動画のページを出す', async () => {
    const html = await marketingCommentChapter('dQw4w9WgXcQ', '', { title: '歌枠', broadcasterName: 'りんく', updatedAt: 1 });
    expect(overviewUrlRow(html)).toBe('https://www.youtube.com/watch?v=dQw4w9WgXcQ');
    expect(html).not.toMatch(/live\.nicovideo\.jp\/watch\/lv9\d{11}/);
  });

  it('本当のページが分からない疑似 lv は、URL の行ごと出さない(違う住所を出さない)', async () => {
    const lv = 'lv912345678901';
    expect(ytLvMetaForLv(lv)?.watchUrl ?? '').toBe('');
    const comments = await exportCommentsFromStoredRows(storedRows('twitch'), lv, () => {});
    const html = await buildHtmlReportDocument(
      /** @type {any} */ (comments),
      { url: `https://live.nicovideo.jp/watch/${lv}`, title: '', broadcastTitle: '雑談' },
      '',
      lv,
      `https://live.nicovideo.jp/watch/${lv}`,
      null,
      /** @type {any} */ (deps())
    );
    expect(overviewUrlRow(html)).toBeNull();
    expect(html).not.toMatch(/live\.nicovideo\.jp\/watch\/lv9\d{11}/);
  });

  // ファイルの最後(登録を差し替えるので、ほかのテストより後に置く。vitest はファイルごとに読み直す)
  it('javascript: などの住所は出さない(http/https だけ)', async () => {
    const lv = 'lv912345678902';
    setYtLvMetaResolver((x) => (x === lv ? { platform: 'twitch', channelId: '', key: 'k', watchUrl: 'javascript:alert(1)' } : null));
    const comments = await exportCommentsFromStoredRows(storedRows('twitch'), lv, () => {});
    const html = await buildHtmlReportDocument(/** @type {any} */ (comments), null, '', lv, `https://live.nicovideo.jp/watch/${lv}`, null, /** @type {any} */ (deps()));
    expect(overviewUrlRow(html)).toBeNull();
    expect(html).not.toContain('javascript:alert');
  });
});
