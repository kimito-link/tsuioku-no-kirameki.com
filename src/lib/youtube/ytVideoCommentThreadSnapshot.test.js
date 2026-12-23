import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Window } from 'happy-dom';
import {
  parseYtLikeCountFromText,
  readYtVideoCommentThreadSnapshot,
  commentsFromYtThreadSnapshot,
  mergeYtThreadsOntoComments,
} from './ytVideoCommentThreadSnapshot.js';
import { exportCommentsFromStoredRows } from './exportStoredComments.js';
import { parseYtReplyCountLabel } from './ytReplyCount.js';
import { parseCompactMetricCount } from '../videoWatch/videoOfficialMetricsExtras.js';

const FIX = join(dirname(fileURLToPath(import.meta.url)), 'fixtures/real-dom');

function doc(html) {
  const win = new Window({ url: 'https://www.youtube.com/watch?v=kKl0E22tU78' });
  win.document.write(html);
  return win.document;
}

describe('parseYtLikeCountFromText', () => {
  it('件数と「万」を読み、空は null（0 と混ぜない）', () => {
    expect(parseYtLikeCountFromText('')).toBeNull();
    expect(parseYtLikeCountFromText('46')).toBe(46);
    expect(parseYtLikeCountFromText('いいね 46 件')).toBe(46);
    expect(parseYtLikeCountFromText('1.2万')).toBe(12000);
  });

  it('英語表示の「1.2K」を頭の「1」だけで読まない・「1.13万」を 1 少なく切り捨てない', () => {
    expect(parseYtLikeCountFromText('1.2K')).toBe(1_200);
    expect(parseYtLikeCountFromText(' 15K ')).toBe(15_000);
    expect(parseYtLikeCountFromText('2.3M')).toBe(2_300_000);
    expect(parseYtLikeCountFromText('1.13万')).toBe(11_300);
    expect(parseYtLikeCountFromText('View 1.2K replies')).toBe(1_200);
    // 単位の付かない文はこれまでどおり
    expect(parseYtLikeCountFromText('12 more replies')).toBe(12);
    expect(parseYtLikeCountFromText('Like this comment along with 1,234 other people')).toBe(1_234);
    // いいねの読み方は、マーケの読み取り(parseCompactMetricCount)と同じ数になる
    for (const t of ['1.2K', '2.3M', '1.13万']) {
      expect(parseYtLikeCountFromText(t)).toBe(parseCompactMetricCount(t));
    }
    // 返信ボタンの文は、返信の数の正本(parseYtReplyCountLabel)と同じ数になる
    for (const t of ['View 1.2K replies', '1.2K replies', '1.5万 件の返信', '6 件の返信']) {
      expect(parseYtLikeCountFromText(t)).toBe(parseYtReplyCountLabel(t));
    }
  });
});

describe('readYtVideoCommentThreadSnapshot', () => {
  it('実ファイルのスレッドから本文を読む', () => {
    const html = readFileSync(join(FIX, 'kKl0E22tU78-thread-kvibaba.slim.html'), 'utf8');
    const rows = readYtVideoCommentThreadSnapshot(doc(`<!doctype html><html><body><ytd-comment-thread-renderer>${html}</ytd-comment-thread-renderer></body></html>`));
    expect(rows.length).toBeGreaterThan(0);
    expect(rows[0].text).toMatch(/ヒカキンさん、皆さん、ありがとうございます/);
    const comments = commentsFromYtThreadSnapshot(rows, 'lv9');
    expect(comments[0].text).toBe(rows[0].text);
    expect(comments[0].ytPlatform).toBe('youtube');
  });

  it('投稿者の印は投稿者本人だけ(公式チェックの箱がある視聴者には付けない)', () => {
    const creators = ['kvibaba', 'pinned-hikakin'].map((name) => {
      const html = readFileSync(join(FIX, `kKl0E22tU78-thread-${name}.slim.html`), 'utf8');
      return readYtVideoCommentThreadSnapshot(doc(`<!doctype html><html><body><ytd-comment-thread-renderer>${html}</ytd-comment-thread-renderer></body></html>`))[0].isCreator;
    });
    expect(creators).toEqual([false, true]);
  });

  it('いいね数とハートを DOM から取る(ハートは枠の中に描かれた部品があるときだけ)', () => {
    const rows = readYtVideoCommentThreadSnapshot(doc(`<!doctype html><html><body><ytd-comment-thread-renderer>
      <ytd-comment-view-model comment-id="Ug1">
        <a id="author-text" href="/channel/UC1111111111111111111111">春風ごま</a>
        <yt-attributed-string id="content-text">夜の歌が好きです</yt-attributed-string>
        <a id="published-time-text" href="/watch?v=aaa&lc=Ug1">3日前</a>
        <span id="vote-count-middle">46</span>
        <div id="creator-heart"><ytd-creator-heart-renderer></ytd-creator-heart-renderer></div>
      </ytd-comment-view-model>
    </ytd-comment-thread-renderer></body></html>`));
    expect(rows[0]).toMatchObject({
      commentId: 'Ug1',
      name: '春風ごま',
      text: '夜の歌が好きです',
      likeCount: 46,
      creatorHeart: true,
    });
  });

  it('英語表示のいいね「1.2K」を DOM から 1200 で取る(1 にしない)', () => {
    const rows = readYtVideoCommentThreadSnapshot(doc(`<!doctype html><html><body><ytd-comment-thread-renderer>
      <ytd-comment-view-model comment-id="Ug2">
        <a id="author-text" href="/channel/UC2222222222222222222222">Haru</a>
        <yt-attributed-string id="content-text">love this song</yt-attributed-string>
        <a id="published-time-text" href="/watch?v=aaa&lc=Ug2">3 days ago</a>
        <ytd-comment-engagement-bar><span id="vote-count-middle"> 1.2K </span></ytd-comment-engagement-bar>
      </ytd-comment-view-model>
    </ytd-comment-thread-renderer></body></html>`));
    expect(rows[0]).toMatchObject({ commentId: 'Ug2', likeText: '1.2K', likeCount: 1_200 });
    // マーケ画面へ渡す行も同じ数
    expect(commentsFromYtThreadSnapshot(rows, 'lv9')[0].likeCount).toBe(1_200);
  });
});

describe('mergeYtThreadsOntoComments（同じコメントを二重にしない）', () => {
  it('保存行と画面行が同じ commentId なら 1 件にまとめ、人キーは channelId に揃える', async () => {
    const stored = await exportCommentsFromStoredRows(
      [
        {
          id: 'Ug1',
          text: '夜の歌が好きです',
          name: '春風ごま',
          channelId: 'UC1111111111111111111111',
          recordedAt: 1,
        },
      ],
      'lv_yt_video',
    );
    expect(stored).toHaveLength(1);
    expect(stored[0].commentId).toBe('Ug1');
    expect(stored[0].userId).toBe('UC1111111111111111111111');

    const threads = [
      {
        commentId: 'Ug1',
        name: '春風ごま',
        text: '夜の歌が好きです',
        channelId: 'UC1111111111111111111111',
        likeCount: 46,
        creatorHeart: true,
      },
    ];
    const merged = mergeYtThreadsOntoComments(stored, threads, 'lv_yt_video');
    expect(merged).toHaveLength(1);
    expect(merged[0].commentId).toBe('Ug1');
    expect(merged[0].userId).toBe('UC1111111111111111111111');
    expect(merged[0].likeCount).toBe(46);
    expect(merged[0].creatorHeart).toBe(true);
  });

  it('保存行に commentId が無くても、id が同じなら 1 件のまま', () => {
    const merged = mergeYtThreadsOntoComments(
      [{ id: 'Ug1', text: '夜の歌が好きです', userId: '8000000001', nickname: '春風ごま' }],
      [{ commentId: 'Ug1', name: '春風ごま', text: '夜の歌が好きです', channelId: 'UC1111111111111111111111', likeCount: 2 }],
      'lv_yt_video',
    );
    expect(merged).toHaveLength(1);
    expect(merged[0].commentId).toBe('Ug1');
    expect(merged[0].userId).toBe('UC1111111111111111111111');
    expect(merged[0].likeCount).toBe(2);
  });
});
