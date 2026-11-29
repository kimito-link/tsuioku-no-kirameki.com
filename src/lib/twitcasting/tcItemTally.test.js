/**
 * v0.1.2288: ツイキャスのアイテム・お茶爆の数え方(tcItemTally.js)と、録画のページ → カード → マーケHTML の動画の章。
 */
import { describe, expect, it } from 'vitest';
import { Window } from 'happy-dom';
import { tcItemTally } from './tcItemTally.js';
import { parseTcEvent } from './tcParse.js';
import { readVodWatchDom } from '../videoWatch/vodCommentsFromDom.js';
import { buildVodVideoWatchCardModel } from '../videoWatch/videoWatchCard.js';
import { videoCardFactCount } from '../youtube/ytVideoWatchCard.js';
import { sectionVideoPageChapterHtml } from '../platform/marketingVideoChapter.js';

describe('アイテムとお茶爆の数え方', () => {
  const rows = [
    { giftName: 'お茶ｘ10', hasGift: true },
    { giftName: 'お茶爆100', hasGift: true, teaBomb: true },
    { giftName: 'Tea Bomb 500', hasGift: true },
    { text: 'こんにちは' },
  ];
  it('お茶爆はアイテムの内訳(二重に数えない: アイテムの件数に含まれる)', () => {
    const t = tcItemTally(rows);
    expect(t.items).toEqual({ value: 3, state: 'ok' });
    expect(t.teaBombs).toEqual({ value: 2, state: 'ok' });
    expect(/** @type {number} */ (t.teaBombs.value)).toBeLessThanOrEqual(/** @type {number} */ (t.items.value));
  });
  it('一覧が全部そろっていて0件なら 0(読めた)', () => {
    const t = tcItemTally([{ text: 'a' }, { text: 'b' }], { complete: true });
    expect(t.items).toEqual({ value: 0, state: 'ok' });
    expect(t.teaBombs).toEqual({ value: 0, state: 'ok' });
  });
  it('一覧が一部(録画のページ)で0件なら「未取得」(0 にしない)', () => {
    const t = tcItemTally([{ text: 'a' }]);
    expect(t.items).toEqual({ value: null, state: 'unread' });
    expect(t.teaBombs).toEqual({ value: null, state: 'unread' });
    const mixed = tcItemTally([{ giftName: 'お茶ｘ10', hasGift: true }]);
    expect(mixed.items).toEqual({ value: 1, state: 'ok' });
    expect(mixed.teaBombs).toEqual({ value: null, state: 'unread' });
  });
  it('行が無ければ、complete でも「未取得」', () => {
    expect(tcItemTally([], { complete: true }).items.state).toBe('unread');
    expect(tcItemTally(/** @type {any} */ (null)).items.state).toBe('unread');
  });
  it('ライブの記録の行(parseTcEvent のギフト)も同じ決まりで数えられる', () => {
    const base = { type: 'gift', id: 'g1', createdAt: 1700000000000, sender: { id: 'alice', name: 'アリス', screenName: 'alice' }, score_items: [{ title: '🍡', text: '90' }] };
    const a = parseTcEvent({ ...base, item: { name: 'お茶ｘ10', showsSenderInfo: true } }, { user: 'u' });
    const b = parseTcEvent({ ...base, id: 'g2', isPaidGift: true, item: { name: 'お茶爆100', showsSenderInfo: true }, score_items: [{ title: '🍡', text: '✨' }] }, { user: 'u' });
    const c = parseTcEvent({ type: 'comment', id: 'c1', message: 'やあ', createdAt: 1700000000000, author: { id: 'bob', name: 'ボブ', screenName: 'bob' } }, { user: 'u' });
    const t = tcItemTally([a, b, c].filter(Boolean), { complete: true });
    expect(t.items).toEqual({ value: 2, state: 'ok' });
    expect(t.teaBombs).toEqual({ value: 1, state: 'ok' });
  });
});

/** @param {string} body */
function tcRecording(body) {
  const win = new Window({ url: 'https://twitcasting.tv/c:yuucho311/movie/843232645' });
  win.document.body.innerHTML = body;
  const read = readVodWatchDom(/** @type {any} */ (win.document), { platform: 'twitcasting', ownerId: 'c:yuucho311', videoId: '843232645' });
  win.close();
  return read;
}

const ITEM_ROWS = `
  <div id="comment-count">12</div>
  <div class="tw-comment-item" data-comment-id="1">
    <a class="tw-comment-item-name" href="/alice">アリス</a>
    <div class="tw-comment-item-comment"><span>お茶ｘ10(+🍡100)</span></div>
    <img class="tw-comment-item-item" src="/img/item_tea_10.autumn.png" alt="お茶ｘ10">
  </div>
  <div class="tw-comment-item" data-comment-id="2">
    <a class="tw-comment-item-name" href="/bob">ボブ</a>
    <div class="tw-comment-item-comment"><span>お茶爆100</span></div>
    <img src="https://imagegw02.twitcasting.tv/img05/games/items/e7/3e/item.png" alt="Tea Bomb 100">
  </div>
  <div class="tw-comment-item" data-comment-id="3">
    <a class="tw-comment-item-name" href="/carol">キャロル</a>
    <div class="tw-comment-item-comment"><span>こんにちは</span></div>
  </div>`;

describe('ツイキャスの録画: ページ → カード → マーケHTML の動画の章', () => {
  it('アイテムとお茶爆がカードの facts に入り、章に数で出る(お茶爆はアイテムの内訳と注記)', () => {
    const read = tcRecording(ITEM_ROWS);
    expect(read.facts.extras).toMatchObject({ items: 2, teaBombs: 1 });
    const card = buildVodVideoWatchCardModel({ platform: 'twitcasting', pageKey: '843232645', videoId: '843232645', facts: read.facts, videoAuthors: read.authors });
    expect(card.facts).toMatchObject({ items: 2, teaBombs: 1 });
    const wrap = { videoId: '843232645', card };
    // ytNicoShim の platformFacts と同じ読み方
    const facts = {
      platform: 'twitcasting',
      contentKind: 'video',
      itemCount: videoCardFactCount(wrap, '843232645', 'items'),
      teaBombs: videoCardFactCount(wrap, '843232645', 'teaBombs'),
      giftCount: videoCardFactCount(wrap, '843232645', 'gifts'),
    };
    const html = sectionVideoPageChapterHtml({ platformId: 'twitcasting', contentKind: 'video', facts, comments: [] });
    expect(html).toContain('<th>アイテム</th><td>2</td>');
    expect(html).toContain('<th>お茶爆</th><td>1</td>');
    expect(html).toContain('お茶爆はアイテムの一部です');
    expect(html).toContain('この録画の公式の数字と気持ち');
  });
  it('アイテムの行が画面に無ければ「未取得」(0 と混ぜない)', () => {
    const read = tcRecording('<div id="comment-count">12</div><div class="tw-comment-item" data-comment-id="3"><a class="tw-comment-item-name" href="/carol">キャロル</a><div class="tw-comment-item-comment"><span>こんにちは</span></div></div>');
    expect(read.facts?.extras?.items).toBeUndefined();
    const html = sectionVideoPageChapterHtml({ platformId: 'twitcasting', contentKind: 'video', facts: { ...(read.facts || {}) }, comments: [] });
    expect(html).toContain('<th>アイテム</th><td>未取得</td>');
    expect(html).toContain('<th>お茶爆</th><td>未取得</td>');
    expect(html).not.toContain('<th>アイテム</th><td>0</td>');
  });
  it('ライブでは章を出さない(ライブのマーケHTML は変えない)', () => {
    expect(sectionVideoPageChapterHtml({ platformId: 'twitcasting', contentKind: 'live', facts: { itemCount: 3, teaBombs: 1 }, comments: [] })).toBe('');
  });
});
