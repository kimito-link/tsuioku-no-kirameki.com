import { describe, expect, it } from 'vitest';
import {
  giftBreakdownCountText, giftBreakdownFromKokenJson, giftBreakdownHeadHtml, giftBreakdownListHtml, giftBreakdownOf
} from './giftBreakdown.js';
import { buildYtGiftBags } from '../../extension-youtube/src/ytGiftToNico.js';
import { buildGiftHistoryNorthStarViewModel } from './giftHistoryViewModel.js';
import { buildGiftSubAppPayloadFromKokenJson, mergeGiftSubAppHistoryPayload } from './kokenGiftHistoryApi.js';
import { ytGiftUnitWording } from './youtube/ytWording.js';

const row = (id, itemName, point) => ({
  id, supporterId: 1, supporterName: 'a', itemName, itemThumbnailUrl: `https://img.example/${id}.png`, point, contribution: point * 10, publishedAt: 1700000000 + id
});
const koken = (histories, totalPoint) => ({ meta: { status: 200 }, data: { histories, totalPoint, nextCount: 0, showTimeBeginAt: 1700000000 } });

describe('giftBreakdown', () => {
  it('種類ごとに個数と pt をまとめ、pt の多い順に並べる(貢献度は使わない)', () => {
    const b = giftBreakdownFromKokenJson(koken([row(1, '花束', 100), row(2, 'ツリー', 600), row(3, '花束', 100)], 800));
    expect(b.items.map((i) => [i.name, i.count, i.points])).toEqual([['ツリー', 1, 600], ['花束', 2, 200]]);
    expect(giftBreakdownCountText(b)).toBe('2種類・3個');
    expect(b.officialPoints).toBe(800);
    expect(giftBreakdownHeadHtml(b)).toBe('<p class="gift-breakdown__sum"><b>800pt</b> 2種類・3個</p>');
  });

  it('公式が古い分を返さないときは、何 pt ぶんの内訳かを書く', () => {
    const b = giftBreakdownFromKokenJson(koken([row(1, '花束', 100)], 5000));
    expect(b.officialPoints).toBe(5000);
    expect(giftBreakdownHeadHtml(b)).toBe('<p class="gift-breakdown__sum"><b>5,000pt</b></p><p>公式が出しているのは新しい分だけです。下は 100pt ぶん（1種類・1個）の内訳です。</p>');
  });

  it('画面から読んだ行が公式の行と重なっても、個数も pt も二重に数えない', () => {
    const api = buildGiftSubAppPayloadFromKokenJson(koken([row(1, 'わこちゅ', 10), row(2, 'わこちゅ', 10)], 20), { now: 1, liveId: 'lv1' });
    const dom = { source: 'dom-scrape', history: [{ itemName: 'わこちゅ', senderName: 'a', points: 10, time: '0:16' }], totalCounts: [] };
    expect(giftBreakdownOf(mergeGiftSubAppHistoryPayload(api, dom))).toMatchObject({ count: 2, points: 20, officialPoints: 20 });
  });

  it('画面の回数のほうが多いときは、分かっている pt を「以上」と書く', () => {
    const b = giftBreakdownOf({ itemCountRule: 2, history: [{ itemName: 'わこちゅ', points: 10 }], totalCounts: [{ itemName: 'わこちゅ', count: 40 }, { itemName: '花', count: 2 }] });
    expect(b.items).toMatchObject([{ count: 40, points: 10, atLeast: true }, { count: 2, points: 0 }]);
    const html = giftBreakdownListHtml(b.items);
    expect(html).toContain('<b>10pt以上</b>');
    expect(html).toContain('<small>2個</small></span><b></b>');
  });

  it('公式と画面で個数と pt の多い方が違うときも、確かな pt に見せない', () => {
    const dom = { itemName: '花束', points: 10 };
    const b = giftBreakdownOf({ itemCountRule: 2, history: [{ itemName: '花束', points: 100, kokenHistoryId: '1' }, dom, dom, dom], totalCounts: [] });
    expect(b.items).toMatchObject([{ count: 3, points: 100, atLeast: true }]);
  });

  it('ギフトが無い・形が違うときは null', () => {
    expect(giftBreakdownFromKokenJson(koken([], 0))).toBeNull();
    expect(giftBreakdownFromKokenJson({})).toBeNull();
    expect(giftBreakdownOf(null)).toBeNull();
  });

  it('名前と画像の URL をそのまま HTML にしない', () => {
    const html = giftBreakdownListHtml([{ name: '<img onerror=x>', count: 1, points: 1, img: 'https://a.example/"x' }]);
    expect(html).not.toContain('<img onerror');
    expect(html).not.toContain('/"x');
  });
});

// どのサービスの記録からも、横の欄の「ギフトの内訳」が出る(ライブも録画も同じ保存の形を読む)。
const PLATFORMS = /** @type {const} */ ([
  ['youtube', { ytKind: 'superchat', ytAmount: 500, ytCurrency: 'JPY' }, '円', '500円'],
  ['twitch', { ytKind: 'superchat', ytAmount: 300, ytCurrency: 'BITS' }, 'Bits', '300 Bits'],
  ['kick', { ytKind: 'superchat', ytAmount: 50, ytCurrency: 'KICKS' }, 'KICKs', '50 KICKs'],
  ['whowatch', { ytKind: 'superchat', ytAmount: 500, ytCurrency: 'WWPT', ytGiftName: '花' }, '点', '500 点'],
  ['showroom', { ytKind: 'superchat', ytAmount: 10, ytCurrency: 'SRPT', ytGiftName: '星' }, 'pt', '10pt'],
  ['mixch', { ytKind: 'superchat', ytAmount: 10, ytCurrency: 'MXCOIN', ytGiftName: '花' }, 'コイン', '10 コイン'],
  ['tiktok', { ytKind: 'superchat', ytAmount: 10, ytCurrency: 'TTCOIN', ytGiftName: 'バラ', ytGiftCount: 10 }, 'コイン', '10 コイン'],
  ['twitcasting', { ytKind: 'superchat', ytAmount: 90, ytCurrency: 'TCSCORE', ytGiftName: 'お茶' }, 'スコア', '90 スコア']
]);

describe('ギフトの内訳が全サービスで出る', () => {
  it.each(PLATFORMS)('%s', (ytPlatform, gift, unit, amount) => {
    const { subApp } = buildYtGiftBags([{ id: '1', userId: 'u', nickname: 'a', capturedAt: 1700000000000, ytPlatform, ...gift }], 'lv900000000201');
    const html = String(buildGiftHistoryNorthStarViewModel(subApp)?.throwsTableHtml);
    expect(html).toContain('ギフトの内訳（1種類・');
    // 単位は横の欄の直し(ytGiftUnitWording)が、文字の節ごとに各サービスの言葉へ直す
    const points = String(html.match(/class="gift-breakdown">.*?<b>(.*?)<\/b>/)?.[1]);
    expect(ytGiftUnitWording(points, unit)).toBe(amount);
  });

  it('まとめて贈られたギフトは個数で数える(TikTok のバラ ×10)', () => {
    const { subApp } = buildYtGiftBags([{ id: '1', userId: 'u', nickname: 'a', capturedAt: 1700000000000, ytPlatform: 'tiktok', ytKind: 'superchat', ytAmount: 10, ytCurrency: 'TTCOIN', ytGiftName: 'バラ', ytGiftCount: 10 }], 'lv900000000201');
    expect(giftBreakdownListHtml(giftBreakdownOf(subApp).items)).toContain('<small>10個</small></span><b>10pt</b>');
  });
});
