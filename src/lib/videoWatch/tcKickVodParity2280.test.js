// v0.1.2280: ツイキャス録画・Kick VOD を YouTube の通常動画と同じ体験にそろえる
//   (本文 → 会場の席・気持ちの色、返信先、計器の「画面」の列・このサービスに無い項目)。
//   DOM は 2026-11-29 に実ページ(twitcasting.tv/c:yuucho311/movie/843232645・kick.com/xqc/videos/01a214cb-…)で確認した形。
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { Window } from 'happy-dom';
import { readVodWatchDom } from './vodCommentsFromDom.js';
import { buildVodVideoWatchCardModel } from './videoWatchCard.js';
import { vodHandleOfId } from './vodHandle.js';
import { buildVideoVenueGridModel } from '../videoVenueGrid.js';
import { buildPageCaptureGauge, collectPageCaptureGaugeInput } from '../pageCaptureGauge.js';
import { commentMetaLineOf } from '../commentMetaLine.js';

const TC_FIXTURE = readFileSync(new URL('./fixtures/twitcasting-movie-843232645-comment-items.slim.html', import.meta.url), 'utf8');

/** 実測の Kick 再生チャットの行(通常・返信つき) */
const kickRow = (/** @type {number} */ i, /** @type {string} */ name, /** @type {string} */ body, /** @type {string} */ time, /** @type {string} */ replyTo = '') =>
  `<div data-index="${i}"><div class="group relative px-2 lg:px-3"><div class="w-full min-w-0 shrink-0">` +
  (replyTo ? `<button class="flex"><span class="ml-1"><span>${replyTo}</span>に返信: <span class="inline">quoted text</span></span></button>` : '') +
  `<div class="w-full min-w-0"><div class="inline-flex max-w-full flex-nowrap items-baseline"><span class="text-neutral pr-1 font-semibold whitespace-nowrap">${time}</span>` +
  `<div class="inline-flex"><button class="inline font-bold truncate" title="${name}" data-prevent-expand="true">${name}</button></div>` +
  `<span class="inline-flex font-bold" aria-hidden="true">:&nbsp;</span></div><span class="leading-[1.55] font-normal">${body}</span></div></div></div></div>`;

function kickDoc() {
  const win = new Window({ url: 'https://kick.com/xqc/videos/01a214cb-42f8-75cd-b00f-f083ea893dfd' });
  win.document.body.innerHTML = `<div id="chatroom-messages">` +
    kickRow(0, 'iixbenzema9', 'ok bro go find me a job', '01:00:00') +
    kickRow(1, 'N33T0_M4GN1T0', 'talktothewatch', '01:00:04', 'Avn666') +
    kickRow(2, 'iixbenzema9', 'great stream thanks', '01:00:09') +
    `</div>`;
  return win;
}

function tcDoc() {
  const win = new Window({ url: 'https://twitcasting.tv/c:yuucho311/movie/843232645' });
  win.document.body.innerHTML = TC_FIXTURE;
  return win;
}

describe('ツイキャス録画 (0.1.2280)', () => {
  it('プレイヤーのコメント一覧から本文を読む(以前は名前だけで、会場の席が空だった)', () => {
    const win = tcDoc();
    const r = readVodWatchDom(/** @type {any} */ (win.document), { platform: 'twitcasting', ownerId: 'c:yuucho311' });
    const texts = r.authors.flatMap((a) => (/** @type {any} */ (a).comments || []).map((/** @type {any} */ c) => c.text));
    expect(texts).toEqual(expect.arrayContaining(['おつー', 'ありがと', 'あざしたー！']));
    // コメント id は data-comment-id 等ではなく、人の id + 番号で衝突しない
    const ids = r.authors.flatMap((a) => (/** @type {any} */ (a).comments || []).map((/** @type {any} */ c) => c.id));
    expect(new Set(ids).size).toBe(ids.length);
    expect(r.pageSignals).toMatchObject({ faces: 3, texts: 3, replies: 0, likes: 0, gifts: 0 });
    expect(r.pageSignals?.authorIds.map((x) => x.value)).toEqual(['aqua2207', 'c:tw3', 'coke_x1']);
    win.close();
  });

  it('同じ人の2件の本文が1件に潰れない(履歴の形・data-comment-id あり)', () => {
    const win = new Window({ url: 'https://twitcasting.tv/u/movie/1' });
    const item = (/** @type {string} */ id, /** @type {string} */ t) => `<div class="tw-comment-history-item" data-comment-id="${id}"><div class="tw-comment-history-item__content"><div class="tw-comment-history-item__content__text">${t}</div></div>` +
      `<div class="tw-comment-history-item__info"><div class="tw-comment-history-item__info__user"><a href="/aaa"><img src="https://imagegw02.twitcasting.tv/x.jpg" class="tw-comment-history-item__user__icon"></a>` +
      `<div class="tw-comment-history-item__details"><div class="tw-comment-history-item__details__user"><a class="tw-comment-history-item__details__user-link" href="/aaa">A</a></div></div></div></div></div>`;
    win.document.body.innerHTML = `<div class="tw-comment-history">${item('11', 'うれしい')}${item('12', 'ありがとう')}</div>`;
    const r = readVodWatchDom(/** @type {any} */ (win.document), { platform: 'twitcasting', ownerId: 'u' });
    expect(/** @type {any} */ (r.authors[0]).comments.map((/** @type {any} */ c) => c.text).sort()).toEqual(['ありがとう', 'うれしい']);
    win.close();
  });

  it('プレイヤーの一覧で同じ人が2回書いても、本文が1件に潰れない(行にコメント id が無い)', () => {
    const win = new Window({ url: 'https://twitcasting.tv/u/movie/1' });
    const item = (/** @type {string} */ t, /** @type {string} */ at) => `<div class="tw-comment-item" data-type="other"><a class="tw-comment-item-icon" href="#"><img src="https://imagegw02.twitcasting.tv/x.jpg"></a>` +
      `<div class="tw-comment-item-body"><div class="tw-comment-item-info"><a class="tw-comment-item-name" href="/aaa">A</a><span class="tw-comment-item-screen-id">@aaa</span></div>` +
      `<div class="tw-comment-item-comment"><span>${t}</span>&nbsp;</div><time class="tw-comment-item-date" datetime="${at}">${at}</time></div></div>`;
    win.document.body.innerHTML = `<div class="tw-comment-list-view">${item('2つめ', '2026/11/22 10:07:38')}${item('1つめ', '2026/11/22 10:07:30')}</div>`;
    const r = readVodWatchDom(/** @type {any} */ (win.document), { platform: 'twitcasting', ownerId: 'u' });
    expect(/** @type {any} */ (r.authors[0]).comments.map((/** @type {any} */ c) => c.text)).toEqual(['2つめ', '1つめ']);
    expect(r.pageSignals).toMatchObject({ faces: 1, texts: 2 });
    win.close();
  });

  it('カード → 会場の席に本文と気持ちの色が出る・計器は返信と👍を「このサービスには無い」にする', () => {
    const win = tcDoc();
    const r = readVodWatchDom(/** @type {any} */ (win.document), { platform: 'twitcasting', ownerId: 'c:yuucho311' });
    const card = buildVodVideoWatchCardModel({ platform: 'twitcasting', videoId: '843232645', pageKey: 'tcmov:c:yuucho311/843232645', videoAuthors: r.authors, pageSignals: r.pageSignals, nowMs: Date.UTC(2026, 10, 29) });
    const grid = buildVideoVenueGridModel(card?.behavior);
    expect(grid?.seatCount).toBe(3);
    expect(grid?.moodColors.every((c) => /^#[0-9a-f]{6}$/i.test(c))).toBe(true);
    expect(grid?.bands[0].seats.map((s) => s.text)).toEqual(expect.arrayContaining(['おつー']));
    const input = collectPageCaptureGaugeInput({ platform: 'twitcasting', contentKind: 'video', videoId: card?.videoId }, { videoId: card?.videoId, card });
    const g = buildPageCaptureGauge(input);
    expect(g.text).toMatchObject({ page: 3, captured: 3, shown: 3 });
    expect(g.reply.drop).toBe('このサービスのコメントに返信は無い');
    expect(g.likes.drop).toBe('このサービスのコメントに👍は無い');
    expect(g.faces.page).toBe(3);
    expect(g.order.label).not.toBe('未計測');
    win.close();
  });
});

describe('Kick VOD (0.1.2280)', () => {
  it('「〇〇に返信」の返信先を読み、本文の下の1行に ↩ で出す', () => {
    const win = kickDoc();
    const r = readVodWatchDom(/** @type {any} */ (win.document), { platform: 'kick', ownerId: 'xqc' });
    const neet = /** @type {any} */ (r.authors.find((a) => a.id === 'kk:@n33t0-m4gn1t0'));
    expect(neet.comments[0]).toMatchObject({ text: 'talktothewatch', replyToName: 'Avn666' });
    expect(commentMetaLineOf(neet.comments[0])).toBe('↩ Avn666');
    expect(r.pageSignals).toMatchObject({ faces: 2, texts: 3, replies: 1, likes: 0, gifts: 0 });
    // ページの新しい順(下ほど新しい)で、同じ人は1回
    expect(r.pageSignals?.authorIds.map((x) => x.value)).toEqual(['iixbenzema9', 'n33t0-m4gn1t0']);
    win.close();
  });

  it('計器: 返信先が数えられ、👍は「このサービスには無い」、並びはコメント欄と比べられる', () => {
    const win = kickDoc();
    const r = readVodWatchDom(/** @type {any} */ (win.document), { platform: 'kick', ownerId: 'xqc' });
    const card = buildVodVideoWatchCardModel({ platform: 'kick', videoId: '01a214cb', pageKey: 'kkvod:xqc/01a214cb', videoAuthors: r.authors, pageSignals: r.pageSignals, nowMs: 1 });
    const g = buildPageCaptureGauge(collectPageCaptureGaugeInput({ platform: 'kick', contentKind: 'video', videoId: card?.videoId }, { videoId: card?.videoId, card }));
    expect(g.reply).toMatchObject({ page: 1, captured: 1, shown: 1, tone: 'ok' });
    expect(g.likes.drop).toBe('このサービスのコメントに👍は無い');
    expect(g.order).toMatchObject({ label: '同じ', tone: 'ok' });
    const grid = buildVideoVenueGridModel(card?.behavior);
    expect(grid?.seatCount).toBe(2);
    win.close();
  });
});

describe('vodHandleOfId', () => {
  it('ツイキャス・Kick の id だけハンドルにする', () => {
    expect(vodHandleOfId('tc:Aqua2207')).toBe('aqua2207');
    expect(vodHandleOfId('kk:@xqc')).toBe('xqc');
    expect(vodHandleOfId('kk:名前だけ')).toBe('');
    expect(vodHandleOfId('tw:foo')).toBe('');
  });
});
