import { describe, expect, it } from 'vitest';
import { Window } from 'happy-dom';
import { buildOfficialMetrics, officialMetricsFromFacts, officialMetricValue } from './videoOfficialMetrics.js';
import { normalizeVideoFacts, videoFactsLineHtml } from './videoFacts.js';
import { videoVenueItems } from '../platform/platformMetrics.js';
import { buildPageCaptureGauge, pageCaptureGaugeInnerHtml } from '../pageCaptureGauge.js';
import {
  kickVodSupportHintsFromText,
  readVodWatchDom,
  tiktokVideoStatsFromDoc,
} from './vodCommentsFromDom.js';
import { videoIdentityFromUrl } from './videoIdentity.js';
import { buildVodVideoWatchCardModel } from './videoWatchCard.js';

function textOf(html) {
  return String(html || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
}

describe('0.1.2285 公式指標と録画入口', () => {
  it('ツイキャス録画は画面に出ているアイテム・お茶爆を gifts/extras に載せ、未描画なら未計測', async () => {
    const win = new Window({ url: 'https://twitcasting.tv/c:yuucho311/movie/843232645' });
    win.document.body.innerHTML = `
      <div id="comment-count">12</div>
      <div class="tw-comment-item" data-comment-id="1">
        <a class="tw-comment-item-name" href="/alice">アリス</a>
        <span class="tw-comment-item-screen-id">alice</span>
        <div class="tw-comment-item-comment"><span>お茶ｘ10(+🍡100)</span></div>
        <img class="tw-comment-item-item" src="/img/item_tea_10.autumn.png" alt="お茶ｘ10">
      </div>
      <div class="tw-comment-item" data-comment-id="2">
        <a class="tw-comment-item-name" href="/bob">ボブ</a>
        <span class="tw-comment-item-screen-id">bob</span>
        <div class="tw-comment-item-comment"><span>お茶爆100</span></div>
        <img src="https://imagegw02.twitcasting.tv/img05/games/items/e7/3e/item.png" alt="Tea Bomb 100">
      </div>
      <div class="tw-comment-item" data-comment-id="3">
        <a class="tw-comment-item-name" href="/carol">キャロル</a>
        <span class="tw-comment-item-screen-id">carol</span>
        <div class="tw-comment-item-comment"><span>こんにちは</span></div>
      </div>
      <section class="tw-top-supporters">
        <div class="tw-top-supporter" data-rank="1">
          <a class="tw-user-name-icon" data-user-id="c:first"></a>
          <a class="tw-supporter-user-name" href="/c:first"><span>いちばん</span></a>
          <div class="tw-supporter-point-stat"><span class="tw-supporter-point-stat-current">100</span></div>
        </div>
      </section>
    `;
    const read = readVodWatchDom(win.document, { platform: 'twitcasting', ownerId: 'c:yuucho311', videoId: '843232645' });
    expect(read.pageSignals.gifts).toBe(2);
    expect(read.facts.gifts).toBe(2);
    expect(read.facts.extras.items).toBe(2);
    expect(read.facts.extras.teaBombs).toBe(1);
    expect(read.facts.extras.supporters).toBe(1);
    const official = officialMetricsFromFacts({ ...read.facts, platform: 'twitcasting', contentKind: 'video' }, { platform: 'twitcasting', contentKind: 'video' });
    expect(official.gifts).toEqual({ value: 2, state: 'ok' });
    expect(official.likes.state).toBe('missingConcept');
    expect(official.extras.supporters).toBe(1);
    const venue = videoVenueItems({ platform: 'twitcasting', gifts: 2, extras: official.extras });
    expect(venue.some((it) => it.key === 'gifts' && it.text === '2')).toBe(true);
    expect(venue.some((it) => it.key === 'supporters')).toBe(true);
    expect(textOf(videoFactsLineHtml(normalizeVideoFacts(read.facts)))).toMatch(/ギフト 2/);
    expect(textOf(videoFactsLineHtml(normalizeVideoFacts(read.facts)))).toMatch(/サポーター 1/);
    win.close();

    const empty = new Window({ url: 'https://twitcasting.tv/c:yuucho311/movie/843232645' });
    empty.document.body.innerHTML = `<div id="comment-count">12</div><div id="comment-root"></div>`;
    const unread = readVodWatchDom(empty.document, { platform: 'twitcasting', ownerId: 'c:yuucho311', videoId: '843232645' });
    expect(unread.facts?.gifts).toBeUndefined();
    const um = officialMetricsFromFacts({ ...unread.facts, platform: 'twitcasting', contentKind: 'video' }, { platform: 'twitcasting', contentKind: 'video' });
    expect(um.gifts).toEqual({ value: null, state: 'unread' });
    empty.close();

    const plain = new Window({ url: 'https://twitcasting.tv/c:yuucho311/movie/843232645' });
    plain.document.body.innerHTML = `
      <div id="comment-count">12</div>
      <div class="tw-comment-item" data-comment-id="3">
        <a class="tw-comment-item-name" href="/carol">キャロル</a>
        <span class="tw-comment-item-screen-id">carol</span>
        <div class="tw-comment-item-comment"><span>こんにちは</span></div>
      </div>
    `;
    const none = readVodWatchDom(plain.document, { platform: 'twitcasting', ownerId: 'c:yuucho311', videoId: '843232645' });
    expect(none.pageSignals.gifts).toBe(0);
    expect(none.facts?.gifts).toBeUndefined();
    const nm = officialMetricsFromFacts({ ...none.facts, platform: 'twitcasting', contentKind: 'video' }, { platform: 'twitcasting', contentKind: 'video' });
    expect(nm.gifts).toEqual({ value: null, state: 'unread' });
    plain.close();
  });

  it('TikTok は既読 UNIVERSAL_DATA の play/digg/comment/share を載せ、欠けたら未計測(0にしない)', async () => {
    const data = {
      __DEFAULT_SCOPE__: {
        'webapp.video-detail': {
          itemInfo: {
            itemStruct: {
              id: '711',
              stats: { playCount: 9000, diggCount: 5000, commentCount: 42, shareCount: 17 },
              authorStats: { diggCount: 999999, playCount: 1 },
            },
          },
        },
      },
    };
    const win = new Window();
    const el = win.document.createElement('script');
    el.id = '__UNIVERSAL_DATA_FOR_REHYDRATION__';
    el.textContent = JSON.stringify(data);
    win.document.body.appendChild(el);
    expect(tiktokVideoStatsFromDoc(win.document, '711')).toEqual({
      views: 9000, likes: 5000, commentTotal: 42, shares: 17,
    });
    expect(tiktokVideoStatsFromDoc(win.document, '999')).toEqual({});
    const read = readVodWatchDom(win.document, { platform: 'tiktok', videoId: '711' });
    expect(read.viewCount).toBe(9000);
    expect(read.facts).toMatchObject({ views: 9000, likes: 5000, commentTotal: 42, shares: 17 });
    const official = officialMetricsFromFacts({
      platform: 'tiktok', contentKind: 'video', viewCount: 9000, likes: 5000, commentTotal: 42, shares: 17,
    }, { platform: 'tiktok', contentKind: 'video' });
    expect(official.views.value).toBe(9000);
    expect(official.likes.value).toBe(5000);
    expect(official.comments.value).toBe(42);
    expect(official.extras.shares).toBe(17);
    expect(official.hype.state).toBe('missingConcept');
    const venue = videoVenueItems({ platform: 'tiktok', viewCount: 9000, likes: 5000, shares: 17, contentKind: 'video' });
    expect(venue.some((it) => it.key === 'likes')).toBe(true);
    expect(venue.some((it) => it.key === 'shares' && it.text === '17')).toBe(true);
    expect(textOf(videoFactsLineHtml(normalizeVideoFacts({ likes: 5000, shares: 17 })))).toBe('高評価 5,000 ・ シェア 17');
    win.close();

    const none = officialMetricsFromFacts({ platform: 'tiktok', contentKind: 'video' }, { platform: 'tiktok', contentKind: 'video' });
    expect(none.views.state).toBe('unread');
    expect(none.likes.state).toBe('unread');
    expect(none.comments.state).toBe('unread');
    expect(officialMetricValue(none.views)).toBeNull();
    expect(none.extras.shares).toBeUndefined();
  });

  it('Kick 録画は KICKs / ギフトサブを本文から補強し、公式いいね・ハイプ・ブックマークは missingConcept のまま', () => {
    expect(kickVodSupportHintsFromText('sent a Rage Quit for 500 KICKs')).toMatchObject({
      hasGift: true, giftLabel: 'KICKs', giftAmount: 500,
    });
    expect(kickVodSupportHintsFromText('is gifting 3 Tier 1 Subs')).toMatchObject({ hasGift: true, giftCount: 3 });
    expect(kickVodSupportHintsFromText('hello from kick chat')).toEqual({});
    const m = buildOfficialMetrics({ platform: 'kick', contentKind: 'video', values: { views: 10, gifts: 4 } });
    expect(m.likes.state).toBe('missingConcept');
    expect(m.hype.state).toBe('missingConcept');
    expect(m.bookmarks.state).toBe('missingConcept');
    expect(m.gifts.state).toBe('missingConcept');
  });

  it('ふわっち / SHOWROOM / ミクチャの録画 URL は身元とカードの受け皿になり、ライブ URL は動画にしない', () => {
    expect(videoIdentityFromUrl('https://www.showroom-live.com/premium_live/nil_room/m90251')).toEqual({
      service: 'showroom', videoId: 'm90251', key: 'srpl:nil_room/m90251',
    });
    expect(videoIdentityFromUrl('https://www.showroom-live.com/r/nil_room')).toBeNull();
    expect(videoIdentityFromUrl('https://mixch.tv/u/17526391/live_archives/99')).toMatchObject({
      service: 'mixch', key: 'mxarc:17526391/99',
    });
    expect(videoIdentityFromUrl('https://mixch.tv/u/17526391/live')).toBeNull();
    expect(videoIdentityFromUrl('https://whowatch.tv/archives/12345')).toMatchObject({
      service: 'whowatch', key: 'wwarc:12345',
    });
    expect(videoIdentityFromUrl('https://whowatch.tv/viewer/12345')).toBeNull();

    const card = buildVodVideoWatchCardModel({
      platform: 'showroom',
      pageKey: 'srpl:nil_room/m90251',
      videoId: 'm90251',
      title: 'プレミアム',
    });
    expect(card).toBeTruthy();
    expect(card.platform).toBe('showroom');
    const official = officialMetricsFromFacts({ platform: 'showroom', contentKind: 'video' }, { platform: 'showroom', contentKind: 'video' });
    expect(official.views.state).toBe('unread');
    expect(official.comments.state).toBe('missingConcept');
    expect(official.gifts.state).toBe('missingConcept');
    const mx = officialMetricsFromFacts({ platform: 'mixch', contentKind: 'video' }, { platform: 'mixch', contentKind: 'video' });
    expect(mx.gifts.state).toBe('unread');
    const ww = officialMetricsFromFacts({ platform: 'whowatch', contentKind: 'video' }, { platform: 'whowatch', contentKind: 'video' });
    expect(ww.gifts.state).toBe('unread');
  });

  it('計器は動画の公式ギフト行を出し、ライブでは出さない。未読は 0 にしない', () => {
    const g = buildPageCaptureGauge({
      platform: 'twitcasting',
      contentKind: 'video',
      officialGifts: { value: 2, state: 'ok' },
      officialLikes: { value: null, state: 'missingConcept' },
    });
    expect(g.officialGifts.page).toBe(2);
    expect(pageCaptureGaugeInnerHtml(g)).toMatch(/ギフト/);
    const live = buildPageCaptureGauge({
      platform: 'twitch',
      contentKind: 'live',
      officialGifts: { value: 2, state: 'ok' },
    });
    expect(live.officialGifts).toBeUndefined();
    const unread = buildPageCaptureGauge({
      platform: 'tiktok',
      contentKind: 'video',
      officialLikes: { value: null, state: 'unread' },
    });
    expect(pageCaptureGaugeInnerHtml(unread)).toMatch(/未計測/);
    expect(pageCaptureGaugeInnerHtml(unread)).not.toMatch(/>0<\/td>[^<]*高評価/);
  });
});
