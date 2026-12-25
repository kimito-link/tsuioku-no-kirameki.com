/**
 * マーケHTMLに渡す「画面のコメント欄」(readYtVideoCommentThreadSnapshot)を、実際の YouTube の入れ子の形で確かめる。
 *   今の YouTube は、開いた返信を親のスレッドの中に、もう一つの ytd-comment-thread-renderer(is-sub-thread)として置く。
 *   返信の数「54 件の返信」は、コメント本体(ytd-comment-view-model)の外、同じスレッドの ytd-comment-replies-renderer にある。
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Window } from 'happy-dom';
import { describe, expect, it } from 'vitest';
import { mergeYtThreadsOntoComments, readYtVideoCommentThreadSnapshot } from './ytVideoCommentThreadSnapshot.js';
import { ytVideoCommentsFromDom } from './ytVideoWatchMeta.js';
import { buildOperatorReportModel } from '../marketingOperatorReport.js';
import { renderOperatorReportHtml } from '../marketingOperatorReportHtml.js';

const FIX = join(dirname(fileURLToPath(import.meta.url)), 'fixtures/real-dom');
const NOW = Date.parse('2026-11-26T11:37:20+09:00');
const HIKAKIN_ID = 'Ugw27FMYslim-puwlZl4AaABAg';
const KVIBABA_ID = 'Ugw27FMYslim-puwlZl4AaABAg.Ad5gXhdT6LKAd6eL0yoT5i';

/** 実ページと同じく、返信のスレッド(kvibaba)が親のスレッド(hikakin)の #expanded-threads の中に入る */
function realThreadDoc({ replyByOwner = false } = {}) {
  const win = new Window({ url: 'https://www.youtube.com/watch?v=kKl0E22tU78' });
  win.document.write(
    `<!DOCTYPE html><html><body>${readFileSync(join(FIX, 'kKl0E22tU78-thread-pinned-hikakin.slim.html'), 'utf8')}${readFileSync(join(FIX, 'kKl0E22tU78-thread-kvibaba.slim.html'), 'utf8')}</body></html>`,
  );
  // 実ページの KviBaba は公式チェックの付いた別の人。投稿者本人の返信を確かめるときだけ、投稿者の印(creator)を付ける
  if (replyByOwner) win.document.querySelector('[is-sub-thread] ytd-author-comment-badge-renderer').setAttribute('creator', '');
  return win.document;
}

describe('画面のコメント欄の読み取り(実ページの入れ子)', () => {
  it('前提: 返信のスレッドは親のスレッドの中にある・「54 件の返信」はコメント本体の外にある', () => {
    const d = realThreadDoc();
    const ths = [...d.querySelectorAll('ytd-comment-thread-renderer')];
    expect(ths).toHaveLength(2);
    expect(ths[1].hasAttribute('is-sub-thread')).toBe(true);
    expect(ths[1].parentElement.closest('ytd-comment-thread-renderer')).toBe(ths[0]);
    const top = ths[0].querySelector('ytd-comment-view-model');
    expect(top.querySelector('#more-replies')).toBeNull();
    expect(ths[0].querySelector('ytd-comment-replies-renderer #more-replies [aria-label]').getAttribute('aria-label')).toBe('54 件の返信');
  });

  it('同じ返信を2回読まない(親のスレッドと入れ子のスレッドの両方から拾わない)', () => {
    const rows = readYtVideoCommentThreadSnapshot(realThreadDoc(), { nowMs: NOW });
    expect(rows.map((r) => r.commentId)).toEqual([HIKAKIN_ID, KVIBABA_ID]);
    expect(rows[1]).toMatchObject({ replyLevel: 1, parentId: HIKAKIN_ID, name: 'KviBaba' });
  });

  it('少しずつ読んでも(start/budget)、返信は1回だけ', () => {
    const d = realThreadDoc();
    const progress = { next: 0, done: false };
    /** @type {any[]} */
    const all = [];
    for (let i = 0; i < 5 && !progress.done; i += 1) {
      all.push(...readYtVideoCommentThreadSnapshot(d, { nowMs: NOW, start: progress.next, budget: 1, progress }));
    }
    expect(progress.done).toBe(true);
    expect(all.map((r) => r.commentId)).toEqual([HIKAKIN_ID, KVIBABA_ID]);
  });

  it('親のコメントの返信の数は、横の欄と同じ 54(コメント本体の外のボタンから読む)', () => {
    const d = realThreadDoc();
    const rows = readYtVideoCommentThreadSnapshot(d, { nowMs: NOW });
    const side = ytVideoCommentsFromDom(d, { nowMs: NOW });
    expect(side.find((c) => c.commentId === HIKAKIN_ID)?.replyCount).toBe(54);
    expect(rows[0].replyCount).toBe(54);
    // 「返信を表示」(数の無い文)は数にしない
    expect(rows[1].replyCount).toBeNull();
  });

  it('マーケHTML: 記録に無い返信を二重に足さない(件数・スレッドの投稿者の返信が1回)', () => {
    /** @param {{ replyByOwner?: boolean }} [doc] */
    const reportText = (doc) => {
      const threads = readYtVideoCommentThreadSnapshot(realThreadDoc(doc), { nowMs: NOW, videoId: 'kKl0E22tU78' });
      const comments = mergeYtThreadsOntoComments([], threads, 'yt_kKl0E22tU78');
      expect(comments.filter((c) => c.commentId === KVIBABA_ID)).toHaveLength(1);
      expect(comments).toHaveLength(2);
      const model = buildOperatorReportModel({
        liveId: 'yt_kKl0E22tU78',
        platformId: 'youtube',
        contentKind: 'video',
        comments,
        videoThreads: threads,
      });
      return renderOperatorReportHtml(model).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
    };
    // 固定コメントの HikakinTV は投稿者なので、視聴者のコメントは KviBaba の1件
    const text = reportText();
    expect(text).toContain('このPCの記録 1件から');
    expect(text).toContain('コメントの記録は 11月13日の1日分です（1件）');
    // 「よく書いてくれた人」: KviBaba はコメント 1・いいね 601(2 と 1,202 にしない)
    expect(text).toContain('KviBaba 1 601');
    // 投稿者の返信は、スレッドの下に1回だけ
    expect(reportText({ replyByOwner: true }).split('引き続きお楽しみください').length - 1).toBe(1);
  });
});
