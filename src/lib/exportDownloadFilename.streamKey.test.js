import { afterEach, describe, expect, it } from 'vitest';
import {
  buildHtmlReportDownloadFilename,
  buildMarketingReportDownloadFilename
} from './exportDownloadFilename.js';
import { setYtLvMetaResolver } from './youtube/ytLvKeyBridge.js';
import { computePseudoLvForVideoId } from './youtube/ytPseudoLv.js';

// YouTube 版などの束(ytNicoShim)は 疑似 lv → 配信キー の引き方を登録する。ニコ生版の束は登録しない。
/** @param {string[]} keys */
function registerShimLike(keys) {
  const byLv = new Map(keys.map((k) => [computePseudoLvForVideoId(k), k]));
  setYtLvMetaResolver((lv) => {
    const key = byLv.get(String(lv || '').toLowerCase());
    return key ? { platform: 'youtube', channelId: '', key } : null;
  });
  return (/** @type {string} */ k) => computePseudoLvForVideoId(k);
}

const day = Date.UTC(2026, 11, 22, 3, 0, 0); // JST 2026-12-22

afterEach(() => {
  setYtLvMetaResolver(null);
});

describe('HTML レポートのファイル名: ニコ生以外は内部の番号(疑似 lv)を出さない', () => {
  it('YouTube の配信は動画の ID を名前にする(マーケ版と同じ形)', () => {
    const lvOf = registerShimLike(['dQw4w9WgXcQ']);
    const lv = lvOf('dQw4w9WgXcQ');
    expect(lv).toMatch(/^lv9\d+$/);
    const name = buildHtmlReportDownloadFilename(lv, { nowMs: day });
    expect(name).toBe('2026-12-22_dQw4w9WgXcQ.html');
    expect(name).not.toContain(lv);
    expect(buildMarketingReportDownloadFilename(lv, { nowMs: day })).toBe('2026-12-22_dQw4w9WgXcQ_marketing.html');
  });

  it('Twitch・Kick・TikTok・ツイキャスの配信キーも安全な文字にして名前にする', () => {
    const keys = ['tw.someone.123456', 'kk.streamer.98765', 'tt.@user.7123', 'tc.c:host.842'];
    const lvOf = registerShimLike(keys);
    expect(keys.map((k) => buildHtmlReportDownloadFilename(lvOf(k), { nowMs: day }))).toEqual([
      '2026-12-22_tw.someone.123456.html',
      '2026-12-22_kk.streamer.98765.html',
      '2026-12-22_tt.-user.7123.html',
      '2026-12-22_tc.c-host.842.html'
    ]);
  });

  it('streamKey を直接渡したときはそれを使う', () => {
    expect(buildHtmlReportDownloadFilename('lv917671174707', { nowMs: day, streamKey: 'tc.c:host.842' })).toBe(
      '2026-12-22_tc.c-host.842.html'
    );
  });

  it('パス区切り・.. を含むキーでもフォルダをまたがない', () => {
    const lvOf = registerShimLike(['../../evil/x']);
    const name = buildHtmlReportDownloadFilename(lvOf('../../evil/x'), { nowMs: day });
    expect(name).not.toMatch(/[/\\]/);
    expect(name).not.toContain('..');
  });

  it('ニコ生の lv は今までと同じ名前(引き方が登録されていても、知らない lv はそのまま)', () => {
    expect(buildHtmlReportDownloadFilename('lv350663807', { nowMs: day })).toBe('2026-12-22_lv350663807.html');
    registerShimLike(['dQw4w9WgXcQ']);
    expect(buildHtmlReportDownloadFilename('LV350663807', { nowMs: day })).toBe('2026-12-22_lv350663807.html');
  });
});
