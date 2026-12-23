/** @vitest-environment happy-dom */
// 「1万2345」「1億2000万」のような数を、各サービスのページの数を読む所が丸ごと読むか。
// 直す前は頭の「1万」や下の「2345」だけで読んで少なく記録していた。
// 単位 1 つの数(「4.6万」「1.2億」「5,650」「12.3K」)の読み方は変えない。
import { describe, expect, it } from 'vitest';
import { parseLikeText } from './likeText.js';
import { parseFollowerCountText } from './platform/followerCountSample.js';
import {
  extractHypePointsFromText,
  extractPlatformExtrasFromText,
  parseCompactMetricCount,
} from './videoWatch/videoOfficialMetricsExtras.js';
import {
  parseYtViewCountFromText,
  ytCommentCountFromDom,
  ytShortsCommentCountFromDom,
} from './youtube/ytVideoWatchMeta.js';
import { parseYtReplyCountLabel } from './youtube/ytReplyCount.js';
import { parseYtLikeCountFromText } from './youtube/ytVideoCommentThreadSnapshot.js';
import { extractYtWatchConcurrentViewersFromText } from './youtube/ytChatParse.js';

/** @param {string} html */
function docWith(html) {
  const doc = document.implementation.createHTMLDocument('');
  doc.body.innerHTML = html;
  return doc;
}

describe('likeText: 高評価', () => {
  it('「1万2345」「1万2,345」は 12345(一の位まであるので正確)', () => {
    expect(parseLikeText('1万2345')).toEqual({ value: 12345, exact: true, state: 'ok' });
    expect(parseLikeText('1万2,345')).toEqual({ value: 12345, exact: true, state: 'ok' });
  });
  it('「1億2000万」は 120000000(万で終わるので概数)、「1億2345万6789」は 123456789', () => {
    expect(parseLikeText('1億2000万')).toEqual({ value: 120000000, exact: false, state: 'ok' });
    expect(parseLikeText('1億2345万6789')).toEqual({ value: 123456789, exact: true, state: 'ok' });
  });
  it('今までの読み方は変えない(4.6万・1.2億・5,650・12.3K)', () => {
    expect(parseLikeText('4.6万')).toEqual({ value: 46000, exact: false, state: 'ok' });
    expect(parseLikeText('1.2億').value).toBe(120000000);
    expect(parseLikeText('5,650')).toEqual({ value: 5650, exact: true, state: 'ok' });
    expect(parseLikeText('12.3K').value).toBe(12300);
  });
  it('空白で分かれた「1万 2345」・おかしな「1万12345」はつなげず、今までどおり頭の「1万」', () => {
    expect(parseLikeText('1万 2345').value).toBe(10000);
    expect(parseLikeText('1万12345').value).toBe(10000);
  });
});

describe('followerCountSample: フォロワー・登録者の数', () => {
  it('「1万2345人」は 12345 の正確な人数', () => {
    expect(parseFollowerCountText('フォロワー 1万2345人')).toEqual({ count: 12345, rounded: false });
    expect(parseFollowerCountText('チャンネル登録者数 1万2,345人')).toEqual({ count: 12345, rounded: false });
  });
  it('「1億2000万人」は 120000000 の概数、「1億2345万6789人」は正確な人数', () => {
    expect(parseFollowerCountText('登録者 1億2000万人')).toEqual({ count: 120000000, rounded: true, raw: '1億2000万' });
    expect(parseFollowerCountText('1億2345万6789 フォロワー')).toEqual({ count: 123456789, rounded: false });
  });
  it('今までの読み方は変えない(4.6万人・1.2億人・5,650人・12.3K)', () => {
    expect(parseFollowerCountText('フォロワー 4.6万人')).toEqual({ count: 46000, rounded: true, raw: '4.6万' });
    expect(parseFollowerCountText('1.2億人').count).toBe(120000000);
    expect(parseFollowerCountText('5,650人')).toEqual({ count: 5650, rounded: false });
    expect(parseFollowerCountText('12.3K followers').count).toBe(12300);
  });
  it('空白で分かれた「1万 2345人」・おかしな「1万12345人」はつなげず、今までどおり「1万」の概数', () => {
    expect(parseFollowerCountText('1万 2345人')).toEqual({ count: 10000, rounded: true, raw: '1万' });
    expect(parseFollowerCountText('1万12345人')).toEqual({ count: 10000, rounded: true, raw: '1万' });
  });
  it('視聴の文は今までどおり捨てる', () => {
    expect(parseFollowerCountText('1万2345人が視聴中')).toBeNull();
  });
});

describe('videoOfficialMetricsExtras: 動画の公式の数', () => {
  it('parseCompactMetricCount が「1万2345」「1万2,345件」「1億2000万回」「1億2345万6789」を読む', () => {
    expect(parseCompactMetricCount('1万2345')).toBe(12345);
    expect(parseCompactMetricCount('1万2,345件')).toBe(12345);
    expect(parseCompactMetricCount('1億2000万回')).toBe(120000000);
    expect(parseCompactMetricCount('１億２３４５万６７８９')).toBe(123456789);
  });
  it('今までの読み方は変えない(4.6万・1.2億・5,650・12.3K)', () => {
    expect(parseCompactMetricCount('4.6万')).toBe(46000);
    expect(parseCompactMetricCount('1.2億')).toBe(120000000);
    expect(parseCompactMetricCount('5,650')).toBe(5650);
    expect(parseCompactMetricCount('12.3K')).toBe(12300);
  });
  it('空白で分かれた「1万 2345」・おかしな「1万12345」は今までどおり読めない(null)', () => {
    expect(parseCompactMetricCount('1万 2345')).toBeNull();
    expect(parseCompactMetricCount('1万12345')).toBeNull();
  });
  it('文の中の「いいね 1万2345」「1万2345 ハイプポイント」も丸ごと読む', () => {
    expect(extractPlatformExtrasFromText('tiktok', 'いいね 1万2345 シェア 890').likes).toBe(12345);
    expect(extractHypePointsFromText('1万2345 ハイプポイント')).toBe(12345);
    expect(extractPlatformExtrasFromText('tiktok', 'いいね 3.4万 シェア 890').likes).toBe(34000);
  });
  it('空白で分かれた「いいね 1万 2345」は、今までどおり「1万」だけ読む', () => {
    expect(extractPlatformExtrasFromText('tiktok', 'いいね 1万 2345').likes).toBe(10000);
  });
});

describe('ytVideoWatchMeta: YouTube の再生数・コメント件数', () => {
  it('「1万2345 回視聴」「1億2000万回視聴」を丸ごと読む', () => {
    expect(parseYtViewCountFromText('1万2345 回視聴')).toBe(12345);
    expect(parseYtViewCountFromText('1億2000万回視聴')).toBe(120000000);
    expect(parseYtViewCountFromText('1億2345万6789 回視聴')).toBe(123456789);
  });
  it('今までの読み方は変えない(1.2万 回視聴・12,345 回視聴・1.5M views)', () => {
    expect(parseYtViewCountFromText('1.2万 回視聴')).toBe(12000);
    expect(parseYtViewCountFromText('12,345 回視聴')).toBe(12345);
    expect(parseYtViewCountFromText('1.5M views')).toBe(1500000);
  });
  it('コメント欄の見出し「1万2345 件のコメント」を 12345 と読む', () => {
    const doc = docWith('<ytd-comments-header-renderer><span id="count">1万2345 件のコメント</span></ytd-comments-header-renderer>');
    expect(ytCommentCountFromDom(doc)).toBe(12345);
  });
  it('Shorts のコメントボタン「1万2345 件のコメント」を 12345 と読む(下の 2345 だけにしない)', () => {
    const doc = docWith(`
      <ytd-shorts><ytd-reel-video-renderer is-active><ytd-reel-player-overlay-renderer>
        <button id="comments-button" aria-label="1万2345 件のコメント"></button>
      </ytd-reel-player-overlay-renderer></ytd-reel-video-renderer></ytd-shorts>`);
    expect(ytShortsCommentCountFromDom(doc)).toBe(12345);
  });
  it('Shorts のコメントボタンの「1.2万 件のコメント」は今までどおり 12000', () => {
    const doc = docWith(`
      <ytd-shorts><ytd-reel-video-renderer is-active><ytd-reel-player-overlay-renderer>
        <button id="comments-button" aria-label="1.2万 件のコメント"></button>
      </ytd-reel-player-overlay-renderer></ytd-reel-video-renderer></ytd-shorts>`);
    expect(ytShortsCommentCountFromDom(doc)).toBe(12000);
  });
});

describe('YouTube の返信数・コメントの高評価・同時視聴', () => {
  it('返信「1万2345 件の返信」は 12345、「1万 件の返信」は今までどおり 10000', () => {
    expect(parseYtReplyCountLabel('1万2345 件の返信')).toBe(12345);
    expect(parseYtReplyCountLabel('1万 件の返信')).toBe(10000);
  });
  it('コメントの高評価「1万2,345」は 12345、「1.2万」は今までどおり 12000', () => {
    expect(parseYtLikeCountFromText('1万2,345')).toBe(12345);
    expect(parseYtLikeCountFromText('1.2万')).toBe(12000);
  });
  it('同時視聴「1万2345 人が視聴中」は 12345(下の 2345 だけにしない)、「1.2万 人が視聴中」は今までどおり', () => {
    expect(extractYtWatchConcurrentViewersFromText('1万2345 人が視聴中')).toBe(12345);
    expect(extractYtWatchConcurrentViewersFromText('1.2万 人が視聴中')).toBe(12000);
    expect(extractYtWatchConcurrentViewersFromText('1,234 人が視聴中')).toBe(1234);
  });
});

// 2026-12-22: 万の位が 0 の「1億2345」(=1億と2345)と、兆の付く数。
//   直す前は YouTube の「1億2345 回視聴」を 2345 回、同時視聴「1億2345 人が視聴中」を 2345 人と読み、
//   「3兆」を高評価・返信・登録者の「3」と読んでいた。
describe('「1億2345」「1兆2000億」「3兆」を丸ごと読む', () => {
  it('再生数「1億2345 回視聴」は 100002345(下の 2345 だけにしない)', () => {
    expect(parseYtViewCountFromText('1億2345 回視聴')).toBe(100002345);
    expect(parseYtViewCountFromText('2億5回視聴')).toBe(200000005);
  });
  it('同時視聴「1億2345 人が視聴中」は 2345 人と読まない(多すぎるので読めない=null)', () => {
    expect(extractYtWatchConcurrentViewersFromText('1億2345 人が視聴中')).toBeNull();
  });
  it('高評価・返信・コメントの高評価の「1億2345」は 100002345', () => {
    expect(parseLikeText('1億2345')).toEqual({ value: 100002345, exact: true, state: 'ok' });
    expect(parseYtReplyCountLabel('1億2345 件の返信')).toBe(100002345);
    expect(parseYtLikeCountFromText('1億2345')).toBe(100002345);
    expect(parseCompactMetricCount('1億2345回')).toBe(100002345);
  });
  it('登録者「1億2345人」は 100002345 の正確な人数', () => {
    expect(parseFollowerCountText('登録者 1億2345人')).toEqual({ count: 100002345, rounded: false });
  });
  it('「1兆2000億」「3兆」を頭や下の位だけで読まない', () => {
    expect(parseLikeText('1兆2000億')).toEqual({ value: 1200000000000, exact: false, state: 'ok' });
    expect(parseLikeText('3兆').value).toBe(3000000000000);
    expect(parseYtReplyCountLabel('3兆 件の返信')).toBe(3000000000000);
    expect(parseYtLikeCountFromText('3兆')).toBe(3000000000000);
    expect(parseYtViewCountFromText('1兆2000億 回視聴')).toBe(1200000000000);
    expect(parseCompactMetricCount('1兆2000億回')).toBe(1200000000000);
    expect(parseCompactMetricCount('3兆')).toBe(3000000000000);
  });
  it('登録者の数として大きすぎる「3兆人」「1兆2000億人」は、下の位や頭の数字で読まず null', () => {
    expect(parseFollowerCountText('登録者 3兆人')).toBeNull();
    expect(parseFollowerCountText('登録者 1兆2000億人')).toBeNull();
    expect(parseFollowerCountText('登録者 12,345億6789万人')).toBeNull();
  });
  it('今までの読み方は変えない(1億 回視聴・1.2億・1万 2345・4.6万)', () => {
    expect(parseYtViewCountFromText('2億 回視聴')).toBe(200000000);
    expect(parseLikeText('1.2億').value).toBe(120000000);
    expect(parseLikeText('1万 2345').value).toBe(10000);
    expect(parseFollowerCountText('フォロワー 4.6万人')).toEqual({ count: 46000, rounded: true, raw: '4.6万' });
  });
});
