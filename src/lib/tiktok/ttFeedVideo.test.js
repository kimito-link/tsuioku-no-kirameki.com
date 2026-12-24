// @vitest-environment happy-dom
import { beforeEach, describe, expect, it } from 'vitest';
import { createTtFeedVideoReader, isTtFeedUrl, isTtFeedVideoOfTab, TT_FEED_SETTLE_MS } from './ttFeedVideo.js';

const A = '7282612548646554922';
const B = '7282612548646554933';

/** 本物の形(2026-12-24): 番号は動画の箱、投稿者は箱の外の重ね表示に1つ */
function show(/** @type {[string, number][]} */ boxes, /** @type {string} */ authorHref) {
  document.body.innerHTML = boxes.map(([id]) => `<article><section data-e2e="feed-video" data-player-item-id="${id}"></section></article>`).join('')
    + `<div data-e2e="cinema-creator-identity"><a data-e2e="video-author-avatar" href="${authorHref}"></a></div>`;
  boxes.forEach(([, top], i) => {
    document.querySelectorAll('section')[i].getBoundingClientRect = () => /** @type {any} */ ({ top, bottom: top + 800 });
  });
}

describe('TikTok のおすすめで、いま見ている動画', () => {
  beforeEach(() => { /** @type {any} */ (window).innerHeight = 900; });

  it('URL に動画が無い画面だけ', () => {
    for (const p of ['', 'foryou', 'foryou?lang=ja-JP', 'following', 'friends']) expect(isTtFeedUrl(`https://www.tiktok.com/${p}`), p).toBe(true);
    for (const u of ['https://www.tiktok.com/explore', 'https://www.tiktok.com/@a.b/live', `https://www.tiktok.com/@a.b/video/${A}`, 'https://www.tiktok.com/@a.b', 'https://example.com/', '']) expect(isTtFeedUrl(u), u).toBe(false);
  });

  it('画面の中央にかかる動画の住所を返し、送った直後は投稿者が追いつくまで前の動画のまま', () => {
    const read = createTtFeedVideoReader();
    show([[A, 50], [B, 900]], '/@first.user');
    expect(read(document, 1000)).toBe(`https://www.tiktok.com/@first.user/video/${A}`);
    show([[A, -800], [B, 50]], '/@first.user'); // 番号だけ先に変わった瞬間
    expect(read(document, 2000)).toContain(A);
    show([[A, -800], [B, 50]], '/@second.user/live?enter_from=video'); // 投稿者がライブ中
    expect(read(document, 2000 + TT_FEED_SETTLE_MS)).toBe(`https://www.tiktok.com/@second.user/video/${B}`);
  });

  it('動画の無い画面(フォロー中の人の一覧など)では空', () => {
    document.body.innerHTML = '<article data-e2e="recommend-card"></article>';
    expect(createTtFeedVideoReader()(document, 0)).toBe('');
  });

  it('横の欄は、その動画を書いたタブにだけ使う', () => {
    const wrap = { feedTabId: 7, videoId: `ttvid:first.user/${A}` };
    expect(isTtFeedVideoOfTab({ id: 7, url: 'https://www.tiktok.com/foryou' }, wrap)).toBe(true);
    expect(isTtFeedVideoOfTab({ id: 8, url: 'https://www.tiktok.com/foryou' }, wrap)).toBe(false);
    expect(isTtFeedVideoOfTab({ id: 7, url: 'https://www.tiktok.com/@a.b/live' }, wrap)).toBe(false);
    expect(isTtFeedVideoOfTab({ id: 7, url: 'https://www.tiktok.com/foryou' }, null)).toBe(false);
  });
});
