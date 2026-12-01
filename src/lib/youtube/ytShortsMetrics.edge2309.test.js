/** @vitest-environment happy-dom */
// v0.1.2309 edge cases: Shorts のコメント件数・再生数パーサ。
// Happy path は ytShortsMetrics2302.test.js が正本。ここは境界だけを固定する。
// commentCountFromShortsCommentButton は非公開なので、公開関数経由でのみ確かめる。
import { describe, expect, it } from 'vitest';
import {
  viewCountFromPlayerVideoDetails,
  ytCommentCountFromDom,
  ytShortsCommentCountFromDom,
} from './ytVideoWatchMeta.js';

const VID = 'ABCDEFGHIJK';
const OTHER_VID = 'ZZZZZZZZZZZ';

/** @param {string} html */
function docWith(html) {
  const doc = document.implementation.createHTMLDocument('');
  doc.body.innerHTML = html;
  return doc;
}

/**
 * 標準の Shorts 構造（ytd-shorts > reel renderer > overlay）の中にボタンを置く。
 * @param {string} buttonsHtml
 */
function shortsDoc(buttonsHtml) {
  return docWith(`
    <ytd-shorts>
      <ytd-reel-video-renderer is-active>
        <ytd-reel-player-overlay-renderer>
          ${buttonsHtml}
        </ytd-reel-player-overlay-renderer>
      </ytd-reel-video-renderer>
    </ytd-shorts>`);
}

describe('viewCountFromPlayerVideoDetails: 境界', () => {
  it('viewCount が number のときはそのまま整数で返す（文字列でなくてもよい）', () => {
    const player = { videoDetails: { videoId: VID, viewCount: 135321 } };
    expect(viewCountFromPlayerVideoDetails(player, VID)).toBe(135321);
  });

  it('前後に空白がある数字文字列は trim してから読む', () => {
    const player = { videoDetails: { videoId: VID, viewCount: ' 135321 ' } };
    expect(viewCountFromPlayerVideoDetails(player, VID)).toBe(135321);
  });

  it('0 は本物の件数として返す（number でも文字列でも null にしない）', () => {
    expect(viewCountFromPlayerVideoDetails({ videoDetails: { videoId: VID, viewCount: 0 } }, VID)).toBe(0);
    expect(viewCountFromPlayerVideoDetails({ videoDetails: { videoId: VID, viewCount: '0' } }, VID)).toBe(0);
  });

  it('上限ちょうどは返し、上限超えと負数は null', () => {
    expect(
      viewCountFromPlayerVideoDetails({ videoDetails: { videoId: VID, viewCount: 50_000_000_000 } }, VID),
    ).toBe(50_000_000_000);
    expect(
      viewCountFromPlayerVideoDetails({ videoDetails: { videoId: VID, viewCount: 50_000_000_001 } }, VID),
    ).toBeNull();
    expect(
      viewCountFromPlayerVideoDetails({ videoDetails: { videoId: VID, viewCount: '50000000001' } }, VID),
    ).toBeNull();
    expect(viewCountFromPlayerVideoDetails({ videoDetails: { videoId: VID, viewCount: -1 } }, VID)).toBeNull();
  });

  it('文字列 branch は /^\\d+$/ のみ: 小数 "12.5" とカンマ "12,345" は null', () => {
    expect(viewCountFromPlayerVideoDetails({ videoDetails: { videoId: VID, viewCount: '12.5' } }, VID)).toBeNull();
    expect(viewCountFromPlayerVideoDetails({ videoDetails: { videoId: VID, viewCount: '12,345' } }, VID)).toBeNull();
  });

  it('wantId が不正・空のときは照合をせず、player の件数を返す', () => {
    const player = { videoDetails: { videoId: OTHER_VID, viewCount: '135321' } };
    expect(viewCountFromPlayerVideoDetails(player, '')).toBe(135321);
    expect(viewCountFromPlayerVideoDetails(player, 'short')).toBe(135321);
    expect(viewCountFromPlayerVideoDetails(player, 'not-a-video-id')).toBe(135321);
    expect(viewCountFromPlayerVideoDetails(player, undefined)).toBe(135321);
  });

  it('player 側の videoId が空・欠落のときは wantId があっても件数を返す', () => {
    expect(viewCountFromPlayerVideoDetails({ videoDetails: { videoId: '', viewCount: '4242' } }, VID)).toBe(4242);
    expect(viewCountFromPlayerVideoDetails({ videoDetails: { viewCount: '4242' } }, VID)).toBe(4242);
  });
});

describe('ytShortsCommentCountFromDom: 英語ラベルと title フォールバック', () => {
  it('英語 aria-label "1,369 comments" を読む（本文は空にして aria だけを確かめる）', () => {
    const doc = shortsDoc(`<button id="comments-button" aria-label="1,369 comments"></button>`);
    expect(ytShortsCommentCountFromDom(doc)).toBe(1369);
    // 通常動画の見出しが無いときは ytCommentCountFromDom も Shorts 側へ落ちる
    expect(ytCommentCountFromDom(doc)).toBe(1369);
  });

  it('英語 aria-label "Comments 1.3K" を読む（単位 K = 1000）', () => {
    const doc = shortsDoc(`<button id="comments-button" aria-label="Comments 1.3K"></button>`);
    expect(ytShortsCommentCountFromDom(doc)).toBe(1300);
    expect(ytCommentCountFromDom(doc)).toBe(1300);
  });

  it('件数が title にだけあるとき（aria-label 無し）も読む', () => {
    const doc = shortsDoc(`<button id="comments-button" title="コメント 2,048 件"></button>`);
    expect(ytShortsCommentCountFromDom(doc)).toBe(2048);
  });
});

describe('ytShortsCommentCountFromDom: スコープの境界', () => {
  it('ytd-shorts が無く #shorts-container 直下でも読む', () => {
    const doc = docWith(`
      <div id="shorts-container">
        <button id="comments-button" aria-label="コメント 512 件">512</button>
      </div>`);
    expect(ytShortsCommentCountFromDom(doc)).toBe(512);
    expect(ytCommentCountFromDom(doc)).toBe(512);
  });

  it('ytd-shorts が無く #shorts-inner-container 直下でも読む', () => {
    const doc = docWith(`
      <div id="shorts-inner-container">
        <button id="comments-button" aria-label="コメント 256 件">256</button>
      </div>`);
    expect(ytShortsCommentCountFromDom(doc)).toBe(256);
    expect(ytCommentCountFromDom(doc)).toBe(256);
  });
});

describe('ytShortsCommentCountFromDom: いいねと取り違えない', () => {
  it('aria-label が "likes 3,265" だけのボタンは、本文に数字があっても無視する', () => {
    const doc = shortsDoc(`<button id="comments-button" aria-label="likes 3,265">3,265</button>`);
    expect(ytShortsCommentCountFromDom(doc)).toBeNull();
    expect(ytCommentCountFromDom(doc)).toBeNull();
  });

  it('likes ラベルのボタンの後に本物のコメントボタンがあるときはコメント件数が勝つ', () => {
    const doc = docWith(`
      <ytd-shorts>
        <ytd-reel-player-overlay-renderer>
          <button id="comments-button" aria-label="likes 3,265">3,265</button>
        </ytd-reel-player-overlay-renderer>
        <ytd-reel-player-overlay-renderer>
          <button id="comments-button" aria-label="コメント 777 件">777</button>
        </ytd-reel-player-overlay-renderer>
      </ytd-shorts>`);
    expect(ytShortsCommentCountFromDom(doc)).toBe(777);
  });

  it('別 id のいいねボタンと並んでいるときもコメント件数が勝つ', () => {
    const doc = shortsDoc(`
      <button id="like-button" aria-label="likes 3,265">3,265</button>
      <button id="comments-button" aria-label="888 comments">888</button>`);
    expect(ytShortsCommentCountFromDom(doc)).toBe(888);
  });
});

describe('ytShortsCommentCountFromDom: 本文フォールバックと欠落', () => {
  it('aria-label が汎用文言だけのときは本文 "1.3万" から読む', () => {
    const doc = shortsDoc(`<button id="comments-button" aria-label="コメント">1.3万</button>`);
    expect(ytShortsCommentCountFromDom(doc)).toBe(13000);
  });

  it('aria-label が空のときも本文 "1.3万" から読む', () => {
    const doc = shortsDoc(`<button id="comments-button" aria-label="">1.3万</button>`);
    expect(ytShortsCommentCountFromDom(doc)).toBe(13000);
  });

  it('root が null / undefined のときは null', () => {
    expect(ytShortsCommentCountFromDom(null)).toBeNull();
    expect(ytShortsCommentCountFromDom(undefined)).toBeNull();
    expect(ytCommentCountFromDom(null)).toBeNull();
    expect(ytCommentCountFromDom(undefined)).toBeNull();
  });
});
