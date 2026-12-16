import { describe, it, expect } from 'vitest';
import { giftThrowerStorageKeys, giftThrowerSourcesFromBag } from './giftThrowerSources.js';

describe('giftThrowerSources', () => {
  it('送り主一覧(+2,000 人からあふれた古い人の置き場)・個別イベント(+500 件からあふれた古い分の置き場)・公式履歴の鍵（小文字の lv）', () => {
    expect(giftThrowerStorageKeys(' LV123 ')).toEqual([
      'nls_gift_users_lv123',
      'nls_giftusr_old_lv123',
      'nls_gift_events_lv123',
      'nls_giftev_old_lv123',
      'nls_gift_history_throws_lv123'
    ]);
  });

  it('袋から3つを取り出す。無い・壊れた値は空配列', () => {
    const src = giftThrowerSourcesFromBag(
      {
        nls_gift_users_lv1: [{ userId: '12345' }],
        nls_gift_history_throws_lv1: 'broken'
      },
      'lv1'
    );
    expect(src.giftUsers).toEqual([{ userId: '12345' }]);
    expect(src.giftEvents).toEqual([]);
    expect(src.giftHistoryThrows).toEqual([]);
    expect(giftThrowerSourcesFromBag(null, 'lv1').giftUsers).toEqual([]);
  });
});
