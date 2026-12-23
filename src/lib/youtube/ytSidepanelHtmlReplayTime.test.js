/**
 * 横の欄の「💾 HTML」(本物の経路)で、アーカイブのチャットのリプレイの行を「書かれた時刻」にする。
 *
 * 本物の経路: YouTube 版の横の欄 = ニコ生版 popup-entry.js(scripts/youtube-build.mjs の sidepanel-nico-entry.js)。
 *   「💾 HTML」→ downloadCommentsHtml → resolveCommentsForHtmlExport → readCommentsForExport(lib)
 *   → chrome.storage の nls_comments_<疑似lv>(ytNicoShim.js が ytRecordToNicoEntry で作る行)。
 *   横の欄の行の capturedAt は「いま来た」の判定のため受け取った時刻のままなので、書き出しのときだけ直す。
 * (#1473 は使われていない extension-youtube/src/sidepanel-entry.js を直していた)
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { ytRecordToNicoEntry } from '../../../extension-youtube/src/ytNicoShim.js';
import { readCommentsForExport } from '../readAllCommentsForLive.js';
import { commentsStorageKey } from '../storageKeys.js';
import { buildReportCommentsTableSectionHtml } from '../reportCommentsTableSection.js';
import { ytExportRowsAtPostedTime } from './ytPostedAt.js';

const LV = 'lv900000000001';
const S = Date.UTC(2026, 11, 1, 1, 0, 0); // 配信の開始
const WATCH = Date.UTC(2026, 11, 15, 12, 0, 0); // アーカイブを見た時刻

/** 動画を戻して見た: 1:00:00 を先に見て、あとで 0:30:00 を見た */
function sidepanelEntries(startedAt) {
  const rows = [
    { id: 'b', channelId: 'UCbbbbbbbbbbbbbbbbbbbbbb', name: 'B', text: '1時間', replay: true, ts: '1:00:00', recordedAt: WATCH },
    { id: 'a', channelId: 'UCaaaaaaaaaaaaaaaaaaaaaa', name: 'A', text: '30分', replay: true, ts: '30:00', recordedAt: WATCH + 60_000 },
  ];
  return rows.map((r, i) => ytRecordToNicoEntry({ ...r, _streamStartedAt: startedAt }, i, LV, r.channelId, i));
}

/** @param {unknown[]} entries */
async function readForHtmlExport(entries) {
  const key = commentsStorageKey(LV);
  return readCommentsForExport(LV, {
    readAllFromCommentDb: async () => null,
    getMany: async (keys) => (keys.includes(key) ? { [key]: entries } : {}),
    nowMs: WATCH + 120_000,
  });
}

describe('横の欄の「💾 HTML」: アーカイブのリプレイの行を書かれた時刻にする', () => {
  it('開始時刻が分かれば 0:30:00 → 開始+30分・1:00:00 → 開始+1時間 で、書かれた順に並ぶ', async () => {
    const out = /** @type {any[]} */ (await readForHtmlExport(sidepanelEntries(S)));
    expect(out.map((c) => c.text)).toEqual(['30分', '1時間']);
    expect(out.map((c) => c.capturedAt)).toEqual([S + 30 * 60_000, S + 3600_000]);
    const html = buildReportCommentsTableSectionHtml({
      comments: out,
      userKeyToResolvedThumb: new Map(),
      identiconResolver: () => '',
      formatDateTime: (ms) => new Date(ms).toISOString(),
      reportCommentsCsv: '',
    });
    expect(html).toContain('2026-12-01T01:30:00.000Z');
    expect(html).toContain('2026-12-01T02:00:00.000Z');
    expect(html).not.toContain('2026-12-15T12:00:00.000Z');
  });

  it('横の欄の行そのもの(会場・コメビュの「いま来た」)は受け取った時刻のまま', () => {
    const [b] = sidepanelEntries(S);
    expect(b.capturedAt).toBe(WATCH);
    expect(b.ytPostedAt).toBe(S + 3600_000);
  });

  it('開始時刻が分からない配信は、受け取った時刻・受け取った順のまま(同じ配列)', async () => {
    const entries = sidepanelEntries(0);
    const out = /** @type {any[]} */ (await readForHtmlExport(entries));
    expect(out).toBe(entries);
    expect(out.map((c) => c.capturedAt)).toEqual([WATCH, WATCH + 60_000]);
  });

  it('リプレイでない行(生配信・ニコ生)は触らない(同じ配列)', () => {
    const live = [ytRecordToNicoEntry({ id: 'x', channelId: 'UCxxxxxxxxxxxxxxxxxxxxxx', name: 'X', text: 'x', ts: '9:00 PM', recordedAt: WATCH }, 0, LV, 'UCxxxxxxxxxxxxxxxxxxxxxx', 0)];
    expect(ytExportRowsAtPostedTime(live)).toBe(live);
    const nico = [{ liveId: 'lv1', commentNo: '1', text: 'n', capturedAt: 5 }];
    expect(ytExportRowsAtPostedTime(nico)).toBe(nico);
  });

  it('投稿の時刻をサービスが付けた行(Twitch など)は、保存が遅れても投稿の時刻で出て、その順に並ぶ', () => {
    const rec = (/** @type {string} */ id, /** @type {number} */ postedAtMs, /** @type {number} */ recordedAt) =>
      ytRecordToNicoEntry({ id, channelId: 'tw:1', name: 'X', text: id, postedAtMs, recordedAt }, 0, LV, 'tw:1', 0);
    const rows = [rec('b', S + 60_000, S + 600_000), rec('a', S, S + 600_001)];
    const out = ytExportRowsAtPostedTime(rows);
    expect(out.map((r) => [r.text, r.capturedAt])).toEqual([['a', S], ['b', S + 60_000]]);
    expect(rows[0].capturedAt).toBe(S + 600_000);
  });

  it('渡した行は書き換えない', () => {
    const entries = sidepanelEntries(S);
    ytExportRowsAtPostedTime(entries);
    expect(entries.map((c) => c.capturedAt)).toEqual([WATCH, WATCH + 60_000]);
  });

  it('配線: 横の欄の「💾 HTML」は readCommentsForExport を通る', () => {
    const src = readFileSync(new URL('../../extension/popup-entry.js', import.meta.url), 'utf8');
    const fn = src.slice(src.indexOf('async function resolveCommentsForHtmlExport('));
    expect(fn.slice(0, 600)).toContain('await readCommentsForExport(liveId,');
    expect(src).toMatch(/await downloadCommentsHtml\(lv, key, watchUrl/);
  });
});
