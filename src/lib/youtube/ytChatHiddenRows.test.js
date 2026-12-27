// @vitest-environment happy-dom
import { expect, it } from 'vitest';
import { YT_CHAT_HIDDEN_ROWS_EVENT, createYtChatHiddenRowsRelay, parseYtChatHiddenRows, ytChatRowsFromActions } from './ytChatHiddenRows.js';

const text = (id, over = {}) => ({
  clientId: `client-${id}`,
  item: { liveChatTextMessageRenderer: { id, authorName: { simpleText: '@さくら' }, authorExternalChannelId: 'UC1', authorPhoto: { thumbnails: [{ url: 'https://yt4.ggpht.com/a' }] }, message: { runs: [{ text: 'こんばんは' }] }, timestampUsec: '1798000000000000', ...over } }
});
const add = (id, over) => ({ addChatItemAction: text(id, over) });

it('行を読んだときと同じ形にし、埋め直しの印と時刻は付けない', () => {
  expect(ytChatRowsFromActions([add('a'), { removeChatItemAction: { targetItemId: 'x' } }])).toEqual([
    { clientId: 'client-a', row: { id: 'a', channelId: 'UC1', name: '@さくら', iconUrl: 'https://yt4.ggpht.com/a', text: 'こんばんは', kind: 'text', amount: 0, currency: '', badges: [], ts: '' } }
  ]);
});

it('本文の無いスーパーチャットは額を本文にし、ジュエルのギフトも渡す', () => {
  const rows = ytChatRowsFromActions([
    { addChatItemAction: { item: { liveChatPaidMessageRenderer: { id: 'p', authorName: { simpleText: '@こはる' }, purchaseAmountText: { simpleText: '¥1,000' } } } } },
    { addChatItemAction: { item: { giftMessageViewModel: { id: 'g', authorName: { content: '@こはる' }, text: { content: 'ハイ を送信しました' } } } } }
  ]).map((x) => x.row);
  expect(rows).toMatchObject([{ id: 'p', kind: 'superchat', amount: 1000, text: '¥1,000のスーパーチャット' }, { id: 'g', kind: 'yt_gift' }]);
});

it('見えている間は渡さず、隠れたときに直前の分から渡す', () => {
  let hidden = false;
  Object.defineProperty(document, 'hidden', { configurable: true, get: () => hidden });
  /** @type {string[][]} */
  const got = [];
  document.addEventListener(YT_CHAT_HIDDEN_ROWS_EVENT, (ev) => got.push(parseYtChatHiddenRows(/** @type {any} */ (ev).detail).map((x) => x.row.id)));
  const relay = createYtChatHiddenRowsRelay(document);
  relay([add('a')]);
  expect(got).toEqual([]);
  hidden = true;
  document.dispatchEvent(new Event('visibilitychange'));
  relay([add('b')]);
  relay(undefined);
  expect(got).toEqual([['a'], ['b']]);
});

it('形の違う知らせは捨てる', () => {
  expect(parseYtChatHiddenRows('x')).toEqual([]);
  expect(parseYtChatHiddenRows('[{"row":{}},null]')).toEqual([]);
});
