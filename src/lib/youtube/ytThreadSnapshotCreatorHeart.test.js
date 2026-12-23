/**
 * マーケHTMLに渡す「画面のコメント欄」(readYtVideoCommentThreadSnapshot)のハートを、横の欄(ytVideoCommentAuthorsFromDom)と同じ決まりで読む。
 *   今の YouTube は、どのコメントにも空の #creator-heart の枠を置く(実ページの KviBaba)。
 *   ハートが付いたときだけ、その中に ytd-creator-heart-renderer が描かれる(実ページの HikakinTV)。
 *   前はマーケHTMLだけが空の枠もハートと読み、どのスレッドにも「ハートあり」が付いて「おへんじできる」が出なかった。
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Window } from 'happy-dom';
import { describe, expect, it } from 'vitest';
import { mergeYtThreadsOntoComments, readYtVideoCommentThreadSnapshot } from './ytVideoCommentThreadSnapshot.js';
import { ytVideoCommentAuthorsFromDom } from './ytVideoWatchMeta.js';
import { buildOperatorReportModel } from '../marketingOperatorReport.js';
import { renderOperatorReportHtml } from '../marketingOperatorReportHtml.js';

const FIX = join(dirname(fileURLToPath(import.meta.url)), 'fixtures/real-dom');
const NOW = Date.parse('2026-11-26T11:37:20+09:00');

/** @param {string} name */
function realDoc(name) {
  const win = new Window({ url: 'https://www.youtube.com/watch?v=kKl0E22tU78' });
  win.document.write(`<!DOCTYPE html><html><body>${readFileSync(join(FIX, `kKl0E22tU78-thread-${name}.slim.html`), 'utf8')}</body></html>`);
  return win.document;
}

describe('画面のコメント欄のハート(実ページ)', () => {
  it('前提: ハートの無い実ページのコメントにも、空の #creator-heart の枠がある', () => {
    const el = realDoc('kvibaba').querySelector('#creator-heart');
    expect(el).not.toBeNull();
    expect(el.querySelector('ytd-creator-heart-renderer')).toBeNull();
    expect(realDoc('pinned-hikakin').querySelector('#creator-heart ytd-creator-heart-renderer')).not.toBeNull();
  });

  it('マーケHTMLの行のハートは、横の欄と同じ(空の枠はハートにしない)', () => {
    for (const name of ['kvibaba', 'pinned-hikakin']) {
      const d = realDoc(name);
      const mkt = readYtVideoCommentThreadSnapshot(d, { nowMs: NOW, videoId: 'kKl0E22tU78' })[0];
      const side = ytVideoCommentAuthorsFromDom(d, { nowMs: NOW })[0];
      expect(mkt.creatorHeart).toBe(side.creatorHeart === true);
    }
    expect(readYtVideoCommentThreadSnapshot(realDoc('kvibaba'), { nowMs: NOW })[0].creatorHeart).toBe(false);
    expect(readYtVideoCommentThreadSnapshot(realDoc('pinned-hikakin'), { nowMs: NOW })[0].creatorHeart).toBe(true);
  });

  it('横の欄が「おへんじ待ち」にするコメントは、マーケHTMLでも「おへんじできる」(「ハートあり」にしない)', () => {
    const d = realDoc('kvibaba');
    const side = ytVideoCommentAuthorsFromDom(d, { nowMs: NOW });
    expect(side.filter((a) => a.pending === true)).toHaveLength(1);
    const threads = readYtVideoCommentThreadSnapshot(d, { nowMs: NOW, videoId: 'kKl0E22tU78' });
    const model = buildOperatorReportModel({
      liveId: 'yt_kKl0E22tU78',
      platformId: 'youtube',
      contentKind: 'video',
      comments: mergeYtThreadsOntoComments([], threads, 'yt_kKl0E22tU78'),
      videoThreads: threads,
    });
    const text = renderOperatorReportHtml(model).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
    expect(text).not.toContain('ハートあり');
    expect(text).toContain('おへんじできる');
    // 数も横の欄の「おへんじ待ち」と同じ 1件
    expect(text).toContain('投稿者のおへんじやハートがまだついていないコメントが 1件あります。');
  });
});
