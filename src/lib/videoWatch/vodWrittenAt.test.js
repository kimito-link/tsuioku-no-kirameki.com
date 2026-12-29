// 2026-12-23: Twitch・Kick の録画のレポートで、書かれた時刻でなく読み込んだ時刻を使っていた
//   (1時間の録画が「記録1分・毎分2,345件」になった)。録画の行は書かれた時刻を持つ。
import { describe, expect, it } from 'vitest';
import { Window } from 'happy-dom';
import { readVodWatchDom } from './vodCommentsFromDom.js';
import { vodCommentsInPageOrder } from './videoWatchCard.js';
import { videoCommentRowsForStore, storedVideoCommentTimeText } from './videoCommentRows.js';
import { mergeVideoRecordedRows, videoRecordedCommentId } from './videoRecordedCard.js';
import { exportCommentsFromStoredRows } from '../youtube/exportStoredComments.js';
import { buildTwVideoCommentsQuery, parseTwVideoComments } from '../twitch/twGql.js';

const START = Date.parse('2026-12-20T10:00:00Z');
const NOW = Date.parse('2026-12-23T00:00:00Z');
const doc = (html) => {
  const win = new Window();
  win.document.body.innerHTML = html;
  return /** @type {any} */ (win.document);
};
const rowsOf = (platform, read) => videoCommentRowsForStore(vodCommentsInPageOrder(read.authors), { videoId: 'v', platform, nowMs: NOW, cap: 20_000 })
  .map((r) => ({ ...r, id: videoRecordedCommentId({ author: r.channelId, time: r.replayTimeText, text: r.text, officialId: r.id }) }));

const kickDom = '<div id="chatroom-messages"><div data-index="0"><span class="whitespace-nowrap">30:00</span>' +
  '<button title="late" data-prevent-expand="true">late</button><span class="font-normal">domだけ</span></div></div>';
const kickSeed = [[5, 'aaa', 'はじめ'], [1800, 'bbb', 'なかば'], [3600, 'aaa', 'おわり']]
  .map(([sec, slug, text], i) => ({ commentId: `k${i}`, slug, name: slug, avatarUrl: '', text, offsetSec: sec, createdAtMs: START + sec * 1000 }));

describe('録画のコメントの時刻', () => {
  it('Kick: 種の行は書かれた時刻、画面にだけある行は録画の頭 + 再生位置', () => {
    const rows = rowsOf('kick', readVodWatchDom(doc(kickDom), { platform: 'kick' }, { kkSeedRows: kickSeed }));
    const at = Object.fromEntries(rows.map((r) => [r.text, r.recordedAt]));
    expect(at['はじめ']).toBe(START + 5_000);
    expect(at['おわり']).toBe(START + 3_600_000);
    expect(at['domだけ']).toBeGreaterThan(START + 1_799_000);
    expect(at['domだけ']).toBeLessThanOrEqual(START + 1_800_000);
    // 席に出すのは今までどおり再生位置
    expect(storedVideoCommentTimeText(rows[0], NOW)).toBe('0:05');
  });

  it('Twitch: 問い合わせに書かれた時刻を頼み、行まで運ぶ', () => {
    expect(buildTwVideoCommentsQuery('123')?.query).toContain('createdAt contentOffsetSeconds');
    const seed = parseTwVideoComments({ data: { video: { comments: { edges: [[3, 'a'], [3600, 'b']].map(([sec, text], i) => ({ node: {
      id: `t${i}`, createdAt: new Date(START + Number(sec) * 1000).toISOString(), contentOffsetSeconds: sec, commenter: { login: 'viewer', displayName: 'V' }, message: { fragments: [{ text }] },
    } })) } } } });
    const rows = rowsOf('twitch', readVodWatchDom(doc(''), { platform: 'twitch' }, { twSeedRows: seed }));
    expect(rows.map((r) => r.recordedAt)).toEqual([START + 3_000, START + 3_600_000]);
  });

  it.each(['twitch', 'kick'])('%s 録画で同じ秒の同文を別番号ごとに保存し、履歴の再取得では増やさない', (platform) => {
    const read = (ids) => {
      const seed = ids.map(commentId => ({
        commentId, login: 'viewer', slug: 'viewer', name: 'viewer', text: '草', offsetSec: 10, createdAtMs: START + 10000,
      }));
      return rowsOf(platform, readVodWatchDom(doc(''), { platform }, { twSeedRows: seed, kkSeedRows: seed }));
    };
    const first = read(['a', 'b']);
    expect(first).toHaveLength(2);
    const merged = mergeVideoRecordedRows(first, read(['b', 'a']));
    expect(merged).toHaveLength(2);
    expect(mergeVideoRecordedRows(merged, read(['c']))).toHaveLength(3);
    const domOnly = read(['']);
    expect(mergeVideoRecordedRows(domOnly, first)).toHaveLength(2);
    expect(mergeVideoRecordedRows(first, domOnly)).toHaveLength(2);
  });

  it('長い録画でも、並びの番号で時刻がずれない', () => {
    const seed = Array.from({ length: 5000 }, (_, i) => ({ commentId: `k${i}`, slug: `u${i % 50}`, name: 'u', avatarUrl: '', text: `c${i}`, offsetSec: i, createdAtMs: START + i * 1000 }));
    const rows = rowsOf('kick', readVodWatchDom(doc(''), { platform: 'kick' }, { kkSeedRows: seed }));
    expect(rows.length).toBe(5000);
    expect(rows.every((r) => r.recordedAt === START + Number(r.text.slice(1)) * 1000)).toBe(true);
  });

  it('前の版の控え(読み込んだ時刻)は、開き直したときに書かれた時刻へ入れ替わる', () => {
    const rows = rowsOf('kick', readVodWatchDom(doc(''), { platform: 'kick' }, { kkSeedRows: kickSeed }));
    const old = rows.map(({ writtenAtKnown: _w, ...r }, i) => ({ ...r, recordedAt: NOW - i, postedAtMs: NOW - i }));
    const merged = mergeVideoRecordedRows(old, rows);
    expect(merged.map((r) => r.recordedAt)).toEqual(rows.map((r) => r.recordedAt));
    // 入れ替えたあとは同じ行をそのまま使う(毎回書き直さない)
    expect(mergeVideoRecordedRows(merged, rows).every((r, i) => r === merged[i])).toBe(true);
  });

  it('書き出し: 前の版の控えだけでも、コメントの間隔は再生位置どおり', async () => {
    const row = (/** @type {number} */ i, /** @type {string} */ t, extra = {}) => ({ id: `x${i}`, text: 'a', platform: 'kick', videoComment: true, skipVoice: true, replayTimeText: t, recordedAt: NOW + i, postedAtMs: NOW + i, ...extra });
    const old = await exportCommentsFromStoredRows([row(0, '0:00'), row(1, '1:00:00')], 'lv1');
    expect(Number(old[1].capturedAt) - Number(old[0].capturedAt)).toBe(3_600_000);
    // 書かれた時刻の分かる行が1つでもあれば、時計も合わせる
    const mixed = await exportCommentsFromStoredRows([row(0, '0:10'), row(1, '1:00:00', { recordedAt: START + 3_600_000, postedAtMs: START + 3_600_000, writtenAtKnown: true })], 'lv1');
    expect(mixed.map((c) => c.capturedAt)).toEqual([START + 10_000, START + 3_600_000]);
    // ニコ動の再生位置は動画の中の位置。書かれた時刻のまま
    const nico = await exportCommentsFromStoredRows([row(0, '1:00', { platform: 'niconico' })], 'sm1');
    expect(nico[0].capturedAt).toBe(NOW);
  });
});
