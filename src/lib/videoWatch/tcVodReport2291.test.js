/**
 * v0.1.2291: ツイキャスの録画(実ページ revol_ution00/movie/843527866)で見つかった2件。
 *   1. 「お茶爆あげる」と書いただけのふつうのコメントを、アイテム・お茶爆・ギフトに数えていた(カード items 2・teaBombs 2・gifts 2)。
 *      アイテムの行は、行に付いたアイテムの画像(構造の印)だけで決める。印が無ければ「未取得」(0 にもしない)。
 *   2. 録画からマーケHTML へ行く道が無かった(ボタンは CSS で押せず、開いても「コメントが0件です」)。
 *      動画のカード(nls_vod_video_watch_card_v1)から、入口 → レポートの HTML まで通す。
 */
import { describe, expect, it } from 'vitest';
import { Window } from 'happy-dom';
import { readVodWatchDom } from './vodCommentsFromDom.js';
import { buildVodVideoWatchCardModel } from './videoWatchCard.js';
import { videoFactsLineHtml } from './videoFacts.js';
import { videoIdentityFromUrl } from './videoIdentity.js';
import {
  videoCardExportComments,
  videoCardExportSnapshot,
  videoCardForMarketingId,
  videoCardMarketingId,
  videoPageMarketingId,
} from './videoCardMarketingSource.js';
import { sectionVideoPageChapterHtml, isVideoReportKind, VIDEO_CHAPTER_ID } from '../platform/marketingVideoChapter.js';
import { aggregateMarketingReport } from '../marketingAggregate.js';
import { buildMarketingDashboardHtml } from '../marketingChartsHtml.js';
import { marketingViewFor } from '../platform/marketingPlatformPlan.js';
import { computePseudoLvForVideoId, isYtPseudoLvShape } from '../youtube/ytPseudoLv.js';

const URL_B = 'https://twitcasting.tv/revol_ution00/movie/843527866';
const NOW = Date.parse('2026-11-30T03:00:00Z');

/** @param {string} name @param {string} text @param {string} [extra] */
const row = (name, text, extra = '') => `
  <div class="tw-comment-item" data-comment-id="${name}">
    <a class="tw-comment-item-name" href="/${name}">${name}</a>
    <span class="tw-comment-item-screen-id">${name}</span>
    <time class="tw-comment-item-date" datetime="2026-11-29T12:00:00+09:00">12:00</time>
    <div class="tw-comment-item-comment"><span>${text}</span></div>
    <div class="tw-comment-item-attachment">${extra}</div>
  </div>`;

/** 実ページ 843527866 と同じ形: 画像の無い2行(お茶爆の話)＋ふつうのコメント */
const PAGE_B = `<div id="comment-count">192</div>
  ${row('alice', 'して！原宿ドックとお茶爆あげる')}
  ${row('bob', 'お茶爆を1000を5回投げたらなんかありますか？')}
  ${row('carol', 'こんばんは！')}
  ${row('dave', 'すごい！最高')}`;

/** @param {string} body */
function read(body) {
  const win = new Window({ url: URL_B });
  win.document.body.innerHTML = body;
  const out = readVodWatchDom(/** @type {any} */ (win.document), { platform: 'twitcasting', ownerId: 'revol_ution00', videoId: '843527866' });
  win.close();
  return out;
}

/** 横の欄(vod-video-watch-entry.js)が書く置き場の値と同じ形 @param {any} r */
function storedWrap(r) {
  const key = /** @type {any} */ (videoIdentityFromUrl(URL_B)).key;
  const card = buildVodVideoWatchCardModel({ platform: 'twitcasting', pageKey: key, videoId: key, title: '<i>録画B</i>', facts: r.facts, videoAuthors: r.authors, nowMs: NOW });
  return JSON.parse(JSON.stringify({ videoId: key, at: NOW, card }));
}

describe('1. お茶爆の話をしただけのコメントは、アイテム・お茶爆・ギフトにしない', () => {
  const r = read(PAGE_B);
  it('画像の印が無い行はアイテムにしない(「未取得」: 0 にも 2 にもしない)', () => {
    expect(r.pageSignals.gifts).toBe(0);
    expect(r.facts?.gifts).toBeUndefined();
    expect(r.facts?.extras?.items).toBeUndefined();
    expect(r.facts?.extras?.teaBombs).toBeUndefined();
    const wrap = storedWrap(r);
    expect(wrap.card.facts).toMatchObject({ gifts: null, items: null, teaBombs: null });
    // 横の欄の1行に「ギフト 2」を出さない
    expect(videoFactsLineHtml(wrap.card.facts)).not.toContain('ギフト');
    const html = sectionVideoPageChapterHtml({ platformId: 'twitcasting', contentKind: 'video', facts: videoCardExportSnapshot(wrap)?.platformFacts, comments: [] });
    expect(html).toContain('<th>アイテム</th><td>未取得</td>');
    expect(html).toContain('<th>お茶爆</th><td>未取得</td>');
    expect(html).toContain('<th>ギフト</th><td>未取得</td>');
  });
  it('アイテムの画像の印がある行は数える(お茶爆の画像はお茶爆にも)', () => {
    const withItems = read(`${PAGE_B}
      ${row('erin', 'お茶ｘ10(+🍡100)', '<img class="tw-comment-item-item" src="/img/item_tea_10.autumn.png" alt="お茶ｘ10">')}
      ${row('fay', 'がんばれ', '<img src="https://imagegw02.twitcasting.tv/img05/games/items/e7/3e/item.png" alt="Tea Bomb 100">')}`);
    expect(withItems.facts.extras).toMatchObject({ items: 2, teaBombs: 1 });
    expect(withItems.facts.gifts).toBe(2);
  });
});

describe('2. 録画 → マーケHTML(入口からレポートの HTML まで)', () => {
  const r = read(PAGE_B);
  const wrap = storedWrap(r);
  const lid = videoCardMarketingId(wrap);
  it('開く ID は録画の仮の lv(書き出しが受け付ける形)', () => {
    expect(lid).toBe(computePseudoLvForVideoId(wrap.videoId));
    expect(isYtPseudoLvShape(lid)).toBe(true);
    expect(videoPageMarketingId({ .../** @type {any} */ (videoIdentityFromUrl(URL_B)), card: wrap })).toBe(lid);
  });
  it('保存したカードから、章(見出し「録画」・公式の数・気持ち)が出て「0件」で止まらない', () => {
    // marketing-export-entry.js の runExport と同じ手順(関所の後)
    const picked = videoCardForMarketingId([null, wrap], lid);
    expect(picked).toBe(wrap);
    const snapshot = /** @type {any} */ (videoCardExportSnapshot(picked));
    const comments = videoCardExportComments(picked, lid);
    expect(comments.length).toBeGreaterThanOrEqual(4);
    const facts = snapshot.platformFacts;
    expect(isVideoReportKind(facts.contentKind)).toBe(true);
    const view = marketingViewFor(snapshot.platform);
    const report = aggregateMarketingReport(/** @type {any} */ (comments), lid, { contentKind: 'video' });
    const html = buildMarketingDashboardHtml(report, {
      platform: view?.id,
      commentsForAnalytics: comments,
      contentKind: 'video',
      broadcastTitle: snapshot.broadcastTitle,
      videoReport: { platformId: snapshot.platform, contentKind: 'video', facts: { ...facts } },
    });
    const i = html.indexOf(`id="${VIDEO_CHAPTER_ID}"`);
    expect(i).toBeGreaterThan(0);
    const chapter = html.slice(i, html.indexOf('</section>', i));
    expect(chapter).toContain('この録画の公式の数字と気持ち');
    // 公式の数は、カードに読めた値ならその数、読めていなければ「未取得」(どちらでも行は消さない)
    const total = facts.commentCount;
    expect(chapter).toContain(total == null ? '<th>コメント</th><td>未取得</td>' : `<th>コメント</th><td>${Number(total).toLocaleString('ja-JP')} 件</td>`);
    expect(chapter).toContain('<th>アイテム</th><td>未取得</td>');
    expect(chapter).toContain(`本文のあるコメント ${comments.length} 件`);
    expect(html).not.toContain('<i>録画B</i>');
  });
  it('カードの行が0件なら開かない(押せない)', () => {
    const empty = storedWrap(read('<div id="comment-count">0</div>'));
    expect(videoPageMarketingId({ .../** @type {any} */ (videoIdentityFromUrl(URL_B)), card: empty })).toBe('');
  });
});
