import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { ytMergedOutgoingMessage } from '../youtube/ytMergedIsolation.js';
import {
  VIDEO_ARCHIVE_CAP,
  VIDEO_ARCHIVE_PRUNE_TO,
  VIDEO_ARCHIVE_KEY_PREFIX,
  videoArchiveKey,
  videoArchiveKeyForYoutubeVideo,
  videoWatchCardArchiveKey,
  isVideoArchiveKey,
  videoArchiveRowsFromRecordRows,
  videoArchiveFromCardWrap,
  archiveJobForStoredVideoCard,
  planVideoArchivePrune,
  mergeArchivedExportComments,
} from './videoCommentArchive.js';
import { videoCommentRowsForStore, VIDEO_ROWS_CAP } from './videoCommentRows.js';
import { computePseudoLvForVideoId } from '../youtube/ytPseudoLv.js';
import { exportCommentFromStoredRow } from '../youtube/exportStoredComments.js';
import { videoCardExportComments } from './videoCardMarketingSource.js';

const read = (/** @type {string} */ p) => readFileSync(new URL(`../../../${p}`, import.meta.url), 'utf8');

describe('videoCommentArchive: 鍵', () => {
  it('ニコ動の動画 ID と仮の lv だけ控えの鍵になる(ニコ生の本物の lv・空は作らない)', () => {
    expect(videoArchiveKey('sm9')).toBe('vc:sm9');
    expect(videoArchiveKey('SM9')).toBe('vc:sm9');
    const lv = computePseudoLvForVideoId('dQw4w9WgXcQ');
    expect(videoArchiveKey(lv)).toBe(`vc:${lv}`);
    expect(videoArchiveKey('lv348000000')).toBe('');
    expect(videoArchiveKey('')).toBe('');
  });
  it('YouTube の動画はマーケHTML と同じ仮の lv の鍵', () => {
    expect(videoArchiveKeyForYoutubeVideo('dQw4w9WgXcQ')).toBe(`vc:${computePseudoLvForVideoId('dQw4w9WgXcQ')}`);
    expect(videoArchiveKeyForYoutubeVideo('bad')).toBe('');
    expect(videoWatchCardArchiveKey({ videoId: 'dQw4w9WgXcQ', platform: 'youtube' }))
      .toBe(videoArchiveKeyForYoutubeVideo('dQw4w9WgXcQ'));
  });
  it('控えの鍵はライブの記録の鍵(動画 ID・tw: などの印)と重ならない', () => {
    expect(VIDEO_ARCHIVE_KEY_PREFIX).toBe('vc:');
    expect(isVideoArchiveKey('vc:sm9')).toBe(true);
    for (const live of ['dQw4w9WgXcQ', 'tw:someone', 'kk:abc', 'tc:abc', 'vc:']) expect(isVideoArchiveKey(live)).toBe(false);
  });
});

describe('videoCommentArchive: 控えの行', () => {
  it('番号のある行は番号のまま・id に vc: を付ける(ライブの「同じ番号」索引と重ならない)', () => {
    const rows = videoCommentRowsForStore([{ commentId: 'Ugx1', text: 'すごい', name: 'A', channelId: 'UC1', postedAtMs: 1000 }], { videoId: 'v', nowMs: 5000 });
    const out = videoArchiveRowsFromRecordRows(rows, { nowMs: 9000 });
    expect(out).toHaveLength(1);
    expect(out[0].commentId).toBe('Ugx1');
    expect(out[0].id).toBe('vc:Ugx1');
    expect(out[0].archivedAt).toBe(9000);
    expect(out[0].pk).toBeUndefined();
    expect(out[0].videoId).toBeUndefined();
  });
  it('番号の無い行は、読み直して並びが変わっても同じ印(書いた人+本文)', () => {
    const a = videoArchiveRowsFromRecordRows(videoCommentRowsForStore([{ text: 'x', name: 'A' }, { text: 'y', name: 'B' }], { videoId: 'v', nowMs: 5000 }));
    const b = videoArchiveRowsFromRecordRows(videoCommentRowsForStore([{ text: 'y', name: 'B' }, { text: 'x', name: 'A' }], { videoId: 'v', nowMs: 6000 }));
    expect(new Set(a.map((r) => r.commentId))).toEqual(new Set(b.map((r) => r.commentId)));
  });
  it('20,000 件を超える行は新しい分を残す', () => {
    const many = Array.from({ length: VIDEO_ARCHIVE_CAP + 50 }, (_, i) => ({ id: `c${i}`, pk: `p${i}`, text: `t${i}`, recordedAt: i + 1 }));
    const out = videoArchiveRowsFromRecordRows(many);
    expect(out).toHaveLength(VIDEO_ARCHIVE_CAP);
    expect(out[0].commentId).toBe('c50');
    expect(out[out.length - 1].commentId).toBe(`c${VIDEO_ARCHIVE_CAP + 49}`);
  });
  it('videoCommentRowsForStore は cap を渡したときだけ 200 件を超える', () => {
    const src = Array.from({ length: 500 }, (_, i) => ({ commentId: `c${i}`, text: `t${i}` }));
    expect(videoCommentRowsForStore(src, { videoId: 'v', nowMs: 1 })).toHaveLength(VIDEO_ROWS_CAP);
    expect(videoCommentRowsForStore(src, { videoId: 'v', nowMs: 1, cap: VIDEO_ARCHIVE_CAP })).toHaveLength(500);
  });
});

describe('videoCommentArchive: カードから', () => {
  it('録画のカード(videoRows)は仮の lv の鍵で控える', () => {
    const videoRows = videoCommentRowsForStore([{ commentId: 'k1', text: 'hi', name: 'A', channelId: 'tw:a' }], { videoId: 'twv:1', platform: 'twitch', nowMs: 10 });
    const got = videoArchiveFromCardWrap({ videoId: 'twv:1', card: { platform: 'twitch', pageKey: 'twv:1', videoRows } }, { nowMs: 20 });
    expect(got?.key).toBe(`vc:${computePseudoLvForVideoId('twv:1')}`);
    expect(got?.rows.map((r) => r.commentId)).toEqual(['k1']);
  });
  it('ニコ動のカード(人ごとの本文)は sm の鍵で、書き出しと同じ番号', () => {
    const wrap = { videoId: 'sm9', at: 1000, card: { platform: 'niconico', videoId: 'sm9', behavior: { rows: [
      { id: '123', name: 'A', comments: [{ id: '55', text: 'わこつ', at: 900 }] },
      { id: 'anon', isAnonymous: true, comments: [{ text: '匿名' }] },
    ] } } };
    const got = videoArchiveFromCardWrap(wrap, { nowMs: 2000 });
    expect(got?.key).toBe('vc:sm9');
    expect(got?.rows).toHaveLength(1);
    expect(got?.rows[0].commentId).toBe('vid:sm9:55');
    expect(videoCardExportComments(wrap, 'sm9')[0].id).toBe('vid:sm9:55');
  });
  it('YouTube のカード・コメントの無いカードは控えない', () => {
    expect(videoArchiveFromCardWrap({ videoId: 'dQw4w9WgXcQ', card: { platform: 'youtube', videoRows: [{ id: 'a', text: 'x' }] } })).toBeNull();
    expect(videoArchiveFromCardWrap({ videoId: 'twv:1', card: { platform: 'twitch', pageKey: 'twv:1', videoRows: [] } })).toBeNull();
    expect(videoArchiveFromCardWrap(null)).toBeNull();
  });
  it('記録の鍵が付いたカードは控えにコピーしない', () => {
    const videoRows = videoCommentRowsForStore([{ commentId: 'k1', text: 'hi', name: 'A', channelId: 'tw:a' }], { videoId: 'twv:1', platform: 'twitch', nowMs: 10 });
    const wrap = { videoId: 'twv:1', card: { platform: 'twitch', pageKey: 'twv:1', videoRows } };
    expect(archiveJobForStoredVideoCard(wrap, { nowMs: 20 })?.key).toBe(videoArchiveFromCardWrap(wrap, { nowMs: 20 })?.key);
    expect(archiveJobForStoredVideoCard({ ...wrap, card: { ...wrap.card, recordKey: 'vrec:lv1' } })).toBeNull();
  });
});

describe('videoCommentArchive: 上限と古いものから消す', () => {
  it('上限以下なら何も消さない', () => {
    expect(planVideoArchivePrune({ counts: { 'vc:a': 10000, 'vc:b': 10000 }, keepKey: 'vc:b' })).toEqual({ total: 20000, dropKeys: [], trimKeep: 0 });
  });
  it('超えたら、前に控えた動画から丸ごと消して 18,000 件まで戻す(いま書いた動画は残す)', () => {
    const plan = planVideoArchivePrune({
      counts: { 'vc:old': 3000, 'vc:mid': 9000, 'vc:new': 9000 },
      lastAt: { 'vc:old': 1, 'vc:mid': 5, 'vc:new': 9 },
      keepKey: 'vc:new',
    });
    expect(plan.total).toBe(21000);
    expect(plan.dropKeys).toEqual(['vc:old']);
    expect(plan.trimKeep).toBe(0);
  });
  it('時刻の分からない控えはいちばん古い扱い', () => {
    const plan = planVideoArchivePrune({ counts: { 'vc:x': 5000, 'vc:y': 5000, 'vc:k': 12000 }, lastAt: { 'vc:y': 3 }, keepKey: 'vc:k' });
    expect(plan.dropKeys).toEqual(['vc:x']);
  });
  it('いま書いた動画だけで超えるときは、その動画の古いコメントを削る', () => {
    const plan = planVideoArchivePrune({ counts: { 'vc:a': 500, 'vc:k': VIDEO_ARCHIVE_CAP }, lastAt: { 'vc:a': 1 }, keepKey: 'vc:k' });
    expect(plan.dropKeys).toEqual(['vc:a']);
    expect(plan.trimKeep).toBe(VIDEO_ARCHIVE_CAP - VIDEO_ARCHIVE_PRUNE_TO);
  });
  it('消したあとは必ず上限の 9 割以下', () => {
    for (let n = 1; n < 30; n += 1) {
      /** @type {Record<string, number>} */
      const counts = {};
      /** @type {Record<string, number>} */
      const lastAt = {};
      for (let i = 0; i < n; i += 1) { counts[`vc:${i}`] = 1500 + i * 37; lastAt[`vc:${i}`] = i; }
      const plan = planVideoArchivePrune({ counts, lastAt, keepKey: `vc:${n - 1}` });
      if (plan.total <= VIDEO_ARCHIVE_CAP) continue;
      const left = plan.total - plan.dropKeys.reduce((s, k) => s + counts[k], 0) - plan.trimKeep;
      expect(left).toBeLessThanOrEqual(VIDEO_ARCHIVE_PRUNE_TO);
      expect(plan.dropKeys).not.toContain(`vc:${n - 1}`);
    }
  });
});

describe('videoCommentArchive: 書き出しで合わせる', () => {
  const lid = 'lv900000000001';
  const exp = (/** @type {any} */ r, /** @type {number} */ i) => exportCommentFromStoredRow(r, i, lid);
  it('控えが空なら今までの列のまま', () => {
    const base = [{ id: 'a', text: 'x', userId: 'u', capturedAt: 1 }];
    expect(mergeArchivedExportComments(base, [])).toEqual(base);
  });
  it('同じ番号は1つ・控えにしかない分は足す・時刻の古い順', () => {
    const recs = videoArchiveRowsFromRecordRows(videoCommentRowsForStore(
      Array.from({ length: 300 }, (_, i) => ({ commentId: `c${i}`, text: `t${i}`, name: 'A', channelId: 'UC1', postedAtMs: 1000 + i })),
      { videoId: 'v', nowMs: 99999, cap: VIDEO_ARCHIVE_CAP },
    ));
    const archived = recs.map(exp);
    const cardRows = videoCommentRowsForStore(
      Array.from({ length: 300 }, (_, i) => ({ commentId: `c${i}`, text: `t${i}`, name: 'A', channelId: 'UC1', postedAtMs: 1000 + i })),
      { videoId: 'v', nowMs: 99999 },
    ).map(exp);
    expect(cardRows).toHaveLength(VIDEO_ROWS_CAP);
    const merged = mergeArchivedExportComments(cardRows, archived);
    expect(merged).toHaveLength(300);
    const times = merged.map((c) => Number(c.capturedAt));
    expect([...times].sort((a, b) => a - b)).toEqual(times);
  });
  it('番号が合わなくても、控えに同じ人の同じ本文があれば二重にしない・控えの中の繰り返しは残す', () => {
    const archived = [
      { id: 'h:1', commentId: 'h:1', userId: 'u', text: '草', capturedAt: 1 },
      { id: 'h:2', commentId: 'h:2', userId: 'u', text: '草', capturedAt: 2 },
    ];
    const base = [{ id: 'vid:x:0', userId: 'u', text: '草', capturedAt: 3 }, { id: 'n', userId: 'w', text: 'new', capturedAt: 4 }];
    const merged = mergeArchivedExportComments(base, archived);
    expect(merged.map((c) => c.id)).toEqual(['h:1', 'h:2', 'n']);
  });
});

describe('videoCommentArchive: つなぎ(書く所・読む所)', () => {
  it('background: 通常動画の全部のコメントを控え、録画・ニコ動はカードの知らせで足し、マーケHTML の頼みに答える', () => {
    const src = read('extension-youtube/src/background-entry.js');
    expect(src).toContain("kind === 'video' && lists.videoComments.length");
    expect(src).toContain('cap: VIDEO_ARCHIVE_CAP');
    expect(src).toContain('[KEY_VOD_VIDEO_WATCH_CARD, KEY_NICO_VIDEO_WATCH_CARD]');
    expect(src).toContain("message.type === 'YT_VIDEO_COMMENT_ARCHIVE_GET'");
    expect(src).not.toMatch(/new MutationObserver/);
  });
  it('控えは鍵の頭 vc: の行だけを数えて消す(ライブの記録に触らない)', () => {
    const src = read('extension-youtube/src/ytVideoCommentArchive.js');
    expect(src).toContain('scanYtCommentsByVideoIdPrefix(VIDEO_ARCHIVE_KEY_PREFIX');
    expect(src).toContain('planVideoArchivePrune(');
    expect(src).not.toMatch(/setInterval|setTimeout|MutationObserver|fetch\(/);
  });
  it('マーケHTML: 控えを読んでカードの行と合わせる', () => {
    const src = read('src/extension/marketing-export-entry.js');
    expect(src).toContain("type: 'YT_VIDEO_COMMENT_ARCHIVE_GET'");
    expect(src).toContain('mergeArchivedExportComments(');
  });
  it('YouTube 版のマーケ画面(yt-marketing-export.html)の仕切りを通る名前である(NLS_ だと捨てられ 200件のままになる)', () => {
    const msg = { type: 'YT_VIDEO_COMMENT_ARCHIVE_GET', liveId: 'lv912345678901' };
    expect(ytMergedOutgoingMessage(msg)).toEqual(msg);
    expect(ytMergedOutgoingMessage({ type: 'NLS_VIDEO_COMMENT_ARCHIVE_GET' })).toBeNull();
  });
});
