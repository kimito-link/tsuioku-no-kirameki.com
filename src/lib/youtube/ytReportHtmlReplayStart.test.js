// 横の欄の「💾 HTML」「📊 マーケ」(ytReportHtml.js)も、マーケ出力(#1468)と同じ決め方で
// アーカイブのチャットのリプレイの行を「書かれた時刻」(配信の開始 + 動画の中の経過時間)にする。
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { buildYtCommentLogReportHtml, buildYtMarketingReportHtml } from './ytReportHtml.js';

const S = new Date(2026, 11, 1, 10, 0, 0).getTime(); // 配信の開始 12/1 10:00(手元の時刻)
const T = new Date(2026, 11, 15, 21, 0, 0).getTime(); // 見た時刻 12/15 21:00

const p = (/** @type {number} */ n) => String(n).padStart(2, '0');
const clock = (/** @type {number} */ ms) => {
  const d = new Date(ms);
  return `${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
};
const dateTime = (/** @type {number} */ ms) => {
  const d = new Date(ms);
  return `${d.getFullYear()}/${p(d.getMonth() + 1)}/${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
};

/** 動画の 1:00:00 のコメントを先に見て、そのあと 0:30:00 へ戻って見た(受け取った順と動画の中の順が逆) */
function replayRows() {
  return [
    { id: 'a', channelId: 'UCa', name: 'A', text: 'いちじかん', kind: 'text', replay: true, ts: '1:00:00', recordedAt: T },
    { id: 'b', channelId: 'UCb', name: 'B', text: 'さんじっぷん', kind: 'text', replay: true, ts: '0:30:00', recordedAt: T + 60_000 },
  ];
}

/** @param {string} html */
function logTimes(html) {
  return [...html.matchAll(/<tr data-s="[^"]*"><td class="num">([^<]*)<\/td>/g)].map((m) => m[1]);
}

describe('💾 HTML(記録レポート)のリプレイの行の時刻', () => {
  it('開始時刻が分かれば、時刻の欄は 開始 + 経過時間 で、その順に並ぶ', () => {
    const html = buildYtCommentLogReportHtml({ summary: { title: 'T' }, items: replayRows(), streamStartedAt: S, nowMs: T });
    expect(logTimes(html)).toEqual([clock(S + 1_800_000), clock(S + 3_600_000)]);
    expect(html.indexOf('さんじっぷん')).toBeLessThan(html.indexOf('いちじかん'));
  });
  it('開始時刻が分からなければ、今までどおり受け取った時刻', () => {
    for (const streamStartedAt of [0, undefined]) {
      const html = buildYtCommentLogReportHtml({ summary: { title: 'T' }, items: replayRows(), streamStartedAt, nowMs: T });
      expect(logTimes(html)).toEqual([clock(T), clock(T + 60_000)]);
    }
  });
  it('リプレイでない行は開始時刻があっても受け取った時刻のまま', () => {
    const items = replayRows().map((r) => ({ ...r, replay: false, ts: '' }));
    const html = buildYtCommentLogReportHtml({ summary: { title: 'T' }, items, streamStartedAt: S, nowMs: T });
    expect(logTimes(html)).toEqual([clock(T), clock(T + 60_000)]);
  });
  it('渡した行は書き換えない', () => {
    const items = replayRows();
    buildYtCommentLogReportHtml({ summary: { title: 'T' }, items, streamStartedAt: S, nowMs: T });
    expect(items[0].recordedAt).toBe(T);
  });
});

describe('📊 マーケ(分析レポート)のリプレイの行の時刻', () => {
  it('開始時刻が分かれば、記録期間と記録した時間は 開始 + 経過時間 で数える', () => {
    const html = buildYtMarketingReportHtml({ summary: { title: 'T' }, items: replayRows(), streamStartedAt: S, nowMs: T });
    expect(html).toContain(`記録期間: ${dateTime(S + 1_800_000)} 〜 ${dateTime(S + 3_600_000)}`);
    expect(html).toContain('<div class="k">記録した時間</div><div class="v">30分</div>');
  });
  it('開始時刻が分からなければ、今までどおり受け取った時刻', () => {
    const html = buildYtMarketingReportHtml({ summary: { title: 'T' }, items: replayRows(), streamStartedAt: 0, nowMs: T });
    expect(html).toContain(`記録期間: ${dateTime(T)} 〜 ${dateTime(T + 60_000)}`);
    expect(html).toContain('<div class="k">記録した時間</div><div class="v">1分</div>');
  });
  it('リプレイでない行は開始時刻があっても受け取った時刻のまま', () => {
    const items = replayRows().map((r) => ({ ...r, replay: false, ts: '' }));
    const html = buildYtMarketingReportHtml({ summary: { title: 'T' }, items, streamStartedAt: S, nowMs: T });
    expect(html).toContain(`記録期間: ${dateTime(T)} 〜 ${dateTime(T + 60_000)}`);
  });
});

describe('横の欄の書き出しの配線', () => {
  const src = readFileSync(new URL('../../../extension-youtube/src/sidepanel-entry.js', import.meta.url), 'utf8');
  it('開始時刻はマーケ出力と同じ ytReplayStreamStartedAt で決める(配信のまとめ全部を渡す)', () => {
    expect(src).toMatch(/ytReplayStreamStartedAt\(items, selectedVideoId, \(\) => summaries\)/);
  });
  it('「💾 HTML」「📊 マーケ」の両方に開始時刻を渡す', () => {
    expect(src).toContain('buildYtCommentLogReportHtml({ summary, items, streamStartedAt, nowMs: now })');
    expect(src).toContain('buildYtMarketingReportHtml({ summary, items, streamStartedAt, nowMs: now })');
  });
});
