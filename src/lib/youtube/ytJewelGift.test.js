import { describe, it, expect } from 'vitest';
import { parseYtJewelGiftText, withoutRecordedJewelGifts } from './ytJewelGift.js';
import { ytReplayResponseToRecords } from './ytReplayChatJson.js';

const START = 1766600000000;
const IMG = '//www.gstatic.com/youtube/img/pdg/gift/assets/samosa_v2.png';

// 2026-12-25 会社PC で取った本物の形(名前と URL は差し替え)
/** @param {string} id @param {number} off */
const jewel = (id, off, text = 'ジュエル 10 個のサモサを 5 個組み合わせました') => ({
  replayChatItemAction: {
    videoOffsetTimeMsec: String(off),
    actions: [{
      addChatItemAction: {
        item: {
          giftMessageViewModel: {
            text: { content: text, styleRuns: [{ startIndex: 0, length: 18 }] },
            authorName: { content: '@さくら ' },
            id,
            authorAvatar: { avatarViewModel: { image: { sources: [{ url: 'https://yt4.ggpht.com/a=s32', width: 32 }, { url: 'https://yt4.ggpht.com/a=s64', width: 64 }] } } },
            giftImage: { sources: [{ url: `${IMG}=w480-h480` }, { url: `${IMG}=w640-h640` }] },
          },
        },
        clientId: 'CMaD99Ha7JgDFUdcXgMdIVgjxg',
      },
    }],
  },
});
/** @param {string} id @param {number} off */
const chat = (id, off) => ({
  replayChatItemAction: {
    videoOffsetTimeMsec: String(off),
    actions: [{ addChatItemAction: { item: { liveChatTextMessageRenderer: { id, authorName: { simpleText: '@こはる' }, message: { runs: [{ text: 'やった' }] }, timestampUsec: String((START + off) * 1000) } } } }],
  },
});
/** @param {any[]} actions */
const res = (actions) => ({ continuationContents: { liveChatContinuation: { actions } } });

describe('parseYtJewelGiftText', () => {
  it.each([
    ['バイスシティのハート を送信しました', 'バイスシティのハート', 0],
    ['sent Vice City heart', 'Vice City heart', 0],
    ['ジュエル 10 個のサモサを 5 個組み合わせました', 'サモサ', 5],
    ['comboed x5 Samosa for 10 Jewels', 'Samosa', 5],
    ['Envió corazón', '', 0],
  ])('%s', (text, giftName, giftCount) => {
    expect(parseYtJewelGiftText(text)).toEqual({ giftName, giftCount });
  });
});

describe('アーカイブのジュエルのギフト', () => {
  it('人・絵・名前・個数を読み、時刻の代わりに再生位置を付ける', () => {
    const { items, gifts, startMs } = ytReplayResponseToRecords(res([jewel('g1', 1000), chat('c1', 2000)]));
    expect(items.map((x) => x.id)).toEqual(['c1']);
    expect(startMs).toBe(START);
    expect(gifts).toMatchObject([{
      offsetMs: 1000,
      record: { id: 'g1', name: '@さくら', kind: 'yt_gift', giftName: 'サモサ', giftCount: 5, backfill: true, iconUrl: 'https://yt4.ggpht.com/a=s64', giftImageUrl: `https:${IMG}=w640-h640` },
    }]);
  });
});

describe('withoutRecordedJewelGifts: 配信中に記録したギフトを二重に足さない', () => {
  const gift = (/** @type {string} */ id, /** @type {number} */ at) => ({ id, kind: 'yt_gift', name: '@さくら', giftImageUrl: `https:${IMG}=w640-h640`, postedAtMs: START + at, backfill: true });
  const live = (/** @type {number} */ at) => ({ id: `live-${at}`, kind: 'yt_gift', name: '@さくら', giftImageUrl: `https:${IMG}=w480-h480`, recordedAt: START + at });
  const items = [gift('g1', 0), gift('g2', 30_000), gift('g3', 900_000), { id: 'c1', kind: 'text' }];
  const ids = (/** @type {any[]} */ rows) => withoutRecordedJewelGifts(items, rows).map((x) => x.id);

  it('60秒以内に続いたギフトも、時刻の近い1個だけを外す', () => {
    expect(ids([live(1000)])).toEqual(['g2', 'g3', 'c1']);
    expect(ids([live(31_000)])).toEqual(['g1', 'g3', 'c1']);
    expect(ids([live(1000), live(31_000)])).toEqual(['g3', 'c1']);
  });
  it('チャット欄を開いたときに残っていた行(開いた時刻で記録される)も同じものとみなす', () => {
    expect(ids([live(240_000), live(240_001)])).toEqual(['g3', 'c1']);
    expect(ids([live(9_000_000)])).toEqual(['g1', 'g2', 'c1']); // 何時間もあとに開いたとき
  });
  it('人・絵が違う・ギフトより前の記録なら足す', () => {
    expect(ids([{ ...live(1000), name: '@こはる' }, { ...live(1000), giftImageUrl: 'https://www.gstatic.com/x/yes_jp.png' }, live(-60_000)])).toEqual(['g1', 'g2', 'g3', 'c1']);
  });
  it('前に足した分は id の重なりに任せ、残りだけを照らし合わせる', () => {
    expect(ids(items)).toEqual(['g1', 'g2', 'g3', 'c1']);
    expect(ids([gift('g2', 30_000), live(31_000)])).toEqual(['g2', 'g3', 'c1']);
  });
  it('配信中の記録がアーカイブと同じ id なら、ほかの1個を外さない', () => {
    expect(ids([{ ...live(31_000), id: 'g2' }])).toEqual(['g1', 'g2', 'g3', 'c1']);
  });
});
