// 円ではない単位の正本(nativeCurrencyUnits.js)に載った単位が、数字を出す全部の所で同じに扱われるかを確かめる。
//   新しい単位を正本に足して、どこか1か所だけ「WWPT 500」のような生のコードや円の換算が出たら、ここで赤くなる。
import { describe, it, expect } from 'vitest';
import { NATIVE_CURRENCY_UNITS, NON_FIAT_CURRENCY_CODES, NATIVE_TOTAL_CURRENCY_CODES, nativeCurrencyUnitWord } from './nativeCurrencyUnits.js';
import { jpyPerCurrencyUnit } from '../estimatedViewerSpend.js';
import { ytAmountLabel, ytAmountToPoints } from '../../../extension-youtube/src/ytGiftToNico.js';
import { createSupportTally, addSupportTallyRow } from './platformMetrics.js';
import { STREAM_PLATFORMS } from './streamPlatform.js';

describe('円ではない単位の正本', () => {
  it('全部の単位は円にしない・数のまま pt にする・単位の言葉で書く', () => {
    for (const code of NON_FIAT_CURRENCY_CODES) {
      expect(jpyPerCurrencyUnit(code), code).toBeNull();
      expect(ytAmountToPoints(500, code), code).toBe(500);
      const label = ytAmountLabel(500, code);
      expect(label, code).not.toContain(code);
      expect(label, code).toMatch(/^500 \S+$/);
    }
  });
  it('そのサービスの単位のまま合計する単位は、集計の nativeTotals に入る', () => {
    for (const code of NATIVE_TOTAL_CURRENCY_CODES) {
      const t = createSupportTally();
      addSupportTallyRow(t, { kind: 'superchat', amount: 40, currency: code, giftCount: 4 });
      expect(t.nativeTotals[code], code).toBe(40);
    }
  });
  it('各サービスの有料の単位(paidCurrency)は正本にある', () => {
    for (const p of Object.values(STREAM_PLATFORMS)) {
      const cur = String(/** @type {any} */ (p).paidCurrency || '');
      if (!cur) continue;
      expect(NON_FIAT_CURRENCY_CODES, `${p.id}:${cur}`).toContain(cur);
      expect(NATIVE_CURRENCY_UNITS[cur].legacy, cur).not.toBe(true);
    }
  });
  it('ふわっちのアイテムは「点」(本文の「(500点)」)で数える。件数は1行=1件・個数は giftCount', () => {
    expect(nativeCurrencyUnitWord('WWPT')).toBe('点');
    expect(ytAmountLabel(2500, 'WWPT')).toBe('2,500 点');
    const t = createSupportTally();
    addSupportTallyRow(t, { kind: 'superchat', amount: 40, currency: 'WWPT', giftCount: 4, channelId: 'ww:1' });
    addSupportTallyRow(t, { kind: 'superchat', amount: 500, currency: 'WWPT', channelId: 'ww:2' });
    expect(t.nativeTotals.WWPT).toBe(540);
    expect(t.paidGiftCount).toBe(2);
    expect(t.paidGiftUnits).toBe(5);
    // 以前の版の記録(個数)は点と足さない
    addSupportTallyRow(t, { kind: 'superchat', amount: 3, currency: 'WWITEM', channelId: 'ww:3' });
    expect(t.nativeTotals.WWPT).toBe(540);
    expect(t.nativeTotals.WWITEM).toBe(3);
  });
});
