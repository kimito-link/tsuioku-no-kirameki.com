import { describe, it, expect } from 'vitest';
import { appendGiftEvents } from './giftEventStore.js';
import { claimGiftCommentThrowKeys } from './giftCommentThrowKey.js';

const T0 = 1_800_000_000_000;
const MIN = 60_000;
const NOTICE = '【ギフト貢献2位】あかねさんがギフト「花束（500pt）」を贈りました';

/** 視聴ページ1枚ぶんの読み取り。読み直すと seen だけが空に戻り、保存は残る。 */
function openPage(store) {
  const seen = new Map();
  return {
    notice(at, text = NOTICE, together = 1) {
      const incoming = claimGiftCommentThrowKeys(seen, text, '', together).map((noticeKey) => ({
        userId: '', nickname: 'あかね', itemName: '花束', point: 500, noticeKey
      }));
      const r = appendGiftEvents(store.events, incoming, at);
      store.events = r.next;
      return r.added.length;
    },
    ndgr(at, messageId) {
      store.events = appendGiftEvents(store.events, [
        { userId: '21', nickname: 'あかね', itemId: 'flower', itemName: '花束', point: 500, messageId }
      ], at).next;
    }
  };
}

describe('ページを読み直しても、コメント欄のギフト通知を二重に保存しない', () => {
  it('通知だけの配信: 読み直しても増えない', () => {
    const store = { events: [] };
    openPage(store).notice(T0);
    expect(openPage(store).notice(T0 + 10 * MIN)).toBe(0);
    expect(store.events).toHaveLength(1);
  });

  it('同じ通知が2行並ぶ(2回贈った): 2件のまま。読み直したあとの3回目は足す', () => {
    const store = { events: [] };
    openPage(store).notice(T0, NOTICE, 2);
    const again = openPage(store);
    again.notice(T0 + 10 * MIN, NOTICE, 2);
    expect(store.events).toHaveLength(2);
    again.notice(T0 + 11 * MIN, NOTICE, 3);
    expect(store.events).toHaveLength(3);
  });

  it.each([['通知が先', true], ['通信が先', false]])('通信のギフトと組になった通知(%s): 読み直しても増えない', (_n, noticeFirst) => {
    const store = { events: [] };
    const page = openPage(store);
    if (noticeFirst) page.notice(T0);
    page.ndgr(T0 + 500, 'm1');
    if (!noticeFirst) page.notice(T0 + 1000);
    expect(store.events).toHaveLength(1);
    openPage(store).notice(T0 + 10 * MIN);
    expect(store.events).toHaveLength(1);
  });

  it('順位の違う通知は、同じ人の別の1回として足す', () => {
    const store = { events: [] };
    openPage(store).notice(T0);
    openPage(store).notice(T0 + 10 * MIN, NOTICE.replace('2位', '1位'));
    expect(store.events).toHaveLength(2);
  });
});
