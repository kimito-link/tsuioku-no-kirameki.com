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
  it('流れの順のまま、同じ返事のコメントから分かる時刻で入る', () => {
    const { items, startMs } = ytReplayResponseToRecords(res([jewel('g1', 1000), chat('c1', 2000), jewel('g2', 3000)]));
    expect(items.map((x) => [x.id, x.postedAtMs])).toEqual([['g1', START + 1000], ['c1', START + 2000], ['g2', START + 3000]]);
    expect(startMs).toBe(START);
    expect(items[0]).toMatchObject({
      name: '@さくら', kind: 'yt_gift', giftName: 'サモサ', giftCount: 5, backfill: true,
      iconUrl: 'https://yt4.ggpht.com/a=s64', giftImageUrl: `https:${IMG}=w640-h640`,
    });
  });
  it('コメントの無い返事では前の返事の時刻を使い、それも無ければ入れない', () => {
    expect(ytReplayResponseToRecords(res([jewel('g1', 1000)]), START).items[0].postedAtMs).toBe(START + 1000);
    expect(ytReplayResponseToRecords(res([jewel('g1', 1000)])).items).toEqual([]);
  });
});

describe('withoutRecordedJewelGifts: 配信中に記録したギフトを二重に足さない', () => {
  const { items } = ytReplayResponseToRecords(res([jewel('g1', 1000), jewel('g2', 9000), jewel('g3', 900_000), chat('c1', 5000)]));
  const live = (/** @type {number} */ at) => ({ id: `live-${at}`, kind: 'yt_gift', name: '@さくら', giftImageUrl: `https:${IMG}=w480-h480`, recordedAt: START + at });
  const ids = (/** @type {any[]} */ rows) => withoutRecordedJewelGifts(items, rows).map((x) => x.id);

  it('記録1件につき1件だけ外す(同じ人が続けて贈った分は残る)', () => {
    expect(ids([live(3000)])).toEqual(['g2', 'g3', 'c1']);
    expect(ids([live(3000), live(11_000)])).toEqual(['g3', 'c1']);
  });
  it('人・絵・時刻のどれかが違えば足す', () => {
    expect(ids([{ ...live(3000), name: '@こはる' }, { ...live(3000), giftImageUrl: 'https://www.gstatic.com/x/yes_jp.png' }, live(300_000)])).toEqual(['g1', 'g2', 'g3', 'c1']);
  });
  it('前に足した分は id の重なりに任せる(ほかの行を外す材料にしない)', () => {
    expect(ids(items)).toEqual(['g1', 'g2', 'g3', 'c1']);
  });
});
