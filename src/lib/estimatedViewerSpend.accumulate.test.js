import { describe, it, expect } from 'vitest';
import {
  accumulateTwitcastingGiftItem,
  accumulateMixchGiftItem,
  accumulateTiktokGiftItem,
  ESTIMATED_VIEWER_SPEND_RATES,
} from './estimatedViewerSpend.js';

// Direct tests for the three pure accumulators. Higher-level
// estimate*SpendFromComments coverage lives in estimatedViewerSpend.test.js
// and is not duplicated here. Synthetic fixtures only; gift names below are
// official catalog names (お茶爆 / 極茶爆) or clearly synthetic unknowns.
// Each case mutates a fresh accumulator and asserts the field deltas.
// The accumulators return void and must not throw on null acc/row.

const twAcc = () => ({
  ticketJpy: 0,
  ticketCount: 0,
  confirmedPt: 0,
  confirmedCount: 0,
  unknownPaidCount: 0,
});

const coinAcc = () => ({ coins: 0, giftCount: 0, unknownGiftCount: 0 });

describe('official TwitCasting tables used by these tests', () => {
  it('match the specified ticket yen / confirmed pt values', () => {
    const { itemsJpy } = ESTIMATED_VIEWER_SPEND_RATES.twitcastingTicketJpy;
    const { itemsPt } = ESTIMATED_VIEWER_SPEND_RATES.twitcastingItemPt;
    expect(itemsJpy['お茶爆50']).toBe(500);
    expect(itemsJpy['お茶爆100']).toBe(1000);
    expect(itemsJpy['お茶爆300']).toBe(3000);
    expect(itemsJpy['お茶爆500']).toBe(5000);
    expect(itemsJpy['極茶爆1000']).toBe(10000);
    expect(itemsPt['お茶爆50']).toBe(500);
    expect(itemsPt['お茶爆100']).toBe(1000);
    // Ticket-only items have no confirmed pt entry.
    expect(itemsPt['お茶爆300']).toBeUndefined();
    expect(itemsPt['お茶爆500']).toBeUndefined();
    expect(itemsPt['極茶爆1000']).toBeUndefined();
  });
});

describe('accumulateTwitcastingGiftItem', () => {
  it('adds both ticket yen and confirmed pt for お茶爆100', () => {
    const acc = twAcc();
    const ret = accumulateTwitcastingGiftItem(acc, { giftName: 'お茶爆100' });
    expect(ret).toBeUndefined();
    expect(acc).toEqual({
      ticketJpy: 1000,
      ticketCount: 1,
      confirmedPt: 1000,
      confirmedCount: 1,
      unknownPaidCount: 0,
    });
  });

  it('multiplies yen and pt by the ｘN suffix count (お茶爆100ｘ2)', () => {
    const acc = twAcc();
    accumulateTwitcastingGiftItem(acc, { giftName: 'お茶爆100ｘ2' });
    expect(acc).toEqual({
      ticketJpy: 2000,
      ticketCount: 2,
      confirmedPt: 2000,
      confirmedCount: 2,
      unknownPaidCount: 0,
    });
  });

  it('accepts ytGiftName / ytGiftCount aliases and explicit count', () => {
    const acc = twAcc();
    accumulateTwitcastingGiftItem(acc, {
      ytKind: 'gift',
      ytGiftName: 'お茶爆50',
      ytGiftCount: 3,
    });
    expect(acc).toEqual({
      ticketJpy: 1500,
      ticketCount: 3,
      confirmedPt: 1500,
      confirmedCount: 3,
      unknownPaidCount: 0,
    });
  });

  it('counts kind superchat the same as gift', () => {
    const acc = twAcc();
    accumulateTwitcastingGiftItem(acc, { kind: 'superchat', giftName: 'お茶爆100' });
    expect(acc.ticketJpy).toBe(1000);
    expect(acc.confirmedPt).toBe(1000);
  });

  it('adds ticket yen but no confirmed pt for 極茶爆1000', () => {
    const acc = twAcc();
    accumulateTwitcastingGiftItem(acc, { giftName: '極茶爆1000' });
    expect(acc).toEqual({
      ticketJpy: 10000,
      ticketCount: 1,
      confirmedPt: 0,
      confirmedCount: 0,
      unknownPaidCount: 0,
    });
  });

  it('adds ticket yen but no confirmed pt for お茶爆300 (ticket-only table entry)', () => {
    const acc = twAcc();
    accumulateTwitcastingGiftItem(acc, { giftName: 'お茶爆300' });
    expect(acc.ticketJpy).toBe(3000);
    expect(acc.ticketCount).toBe(1);
    expect(acc.confirmedPt).toBe(0);
    expect(acc.confirmedCount).toBe(0);
  });

  it.each([{ giftName: 'お茶' }, { giftName: 'お茶×10' }, { giftName: 'お茶', giftCount: 10 }])(
    'excludes the free お茶 item: %o',
    (row) => {
      const acc = twAcc();
      accumulateTwitcastingGiftItem(acc, row);
      expect(acc).toEqual(twAcc());
    },
  );

  it('does nothing when isPaidGift is false, even for a catalog item', () => {
    const acc = twAcc();
    accumulateTwitcastingGiftItem(acc, { giftName: 'お茶爆100', isPaidGift: false });
    expect(acc).toEqual(twAcc());
  });

  it('does nothing for a non-gift kind such as text', () => {
    const acc = twAcc();
    accumulateTwitcastingGiftItem(acc, { kind: 'text', giftName: 'お茶爆100' });
    accumulateTwitcastingGiftItem(acc, { ytKind: 'TEXT', giftName: 'お茶爆100' });
    expect(acc).toEqual(twAcc());
  });

  it('counts an unknown item as unknownPaidCount when isPaidGift is true', () => {
    const acc = twAcc();
    accumulateTwitcastingGiftItem(acc, {
      giftName: '合成アイテムX',
      giftCount: 3,
      isPaidGift: true,
    });
    expect(acc).toEqual({ ...twAcc(), unknownPaidCount: 3 });
  });

  it("counts an unknown item as unknownPaidCount when badges include 'paid'", () => {
    const acc = twAcc();
    accumulateTwitcastingGiftItem(acc, {
      giftName: '合成アイテムX',
      badges: ['paid'],
    });
    expect(acc).toEqual({ ...twAcc(), unknownPaidCount: 1 });
  });

  it('does nothing for an unknown item with no paid marker', () => {
    const acc = twAcc();
    accumulateTwitcastingGiftItem(acc, { giftName: '合成アイテムX', giftCount: 2 });
    accumulateTwitcastingGiftItem(acc, {
      giftName: '合成アイテムX',
      badges: ['regular'],
    });
    expect(acc).toEqual(twAcc());
  });

  it('does nothing for an empty or missing gift name', () => {
    const acc = twAcc();
    accumulateTwitcastingGiftItem(acc, { giftName: '' });
    accumulateTwitcastingGiftItem(acc, {});
    expect(acc).toEqual(twAcc());
  });

  it('accumulates across multiple rows on the same acc', () => {
    const acc = twAcc();
    accumulateTwitcastingGiftItem(acc, { giftName: 'お茶爆100' });
    accumulateTwitcastingGiftItem(acc, { giftName: 'お茶爆50' });
    expect(acc).toEqual({
      ticketJpy: 1500,
      ticketCount: 2,
      confirmedPt: 1500,
      confirmedCount: 2,
      unknownPaidCount: 0,
    });
  });

  it.each([
    [null, { giftName: 'お茶爆100' }],
    [undefined, { giftName: 'お茶爆100' }],
    [twAcc(), null],
    [twAcc(), undefined],
    [null, null],
    [twAcc(), 'gift'],
    [twAcc(), 42],
  ])('does not throw on null/invalid acc or row: acc=%s row=%s', (acc, row) => {
    expect(() => accumulateTwitcastingGiftItem(acc, row)).not.toThrow();
  });
});

describe('accumulateMixchGiftItem', () => {
  it('adds floored coins and gift count for an MXCOIN row', () => {
    const acc = coinAcc();
    const ret = accumulateMixchGiftItem(acc, {
      currency: 'MXCOIN',
      amount: 120,
      giftCount: 1,
    });
    expect(ret).toBeUndefined();
    expect(acc).toEqual({ coins: 120, giftCount: 1, unknownGiftCount: 0 });
  });

  it('accepts ytCurrency / ytAmount / ytGiftCount / ytKind aliases', () => {
    const acc = coinAcc();
    accumulateMixchGiftItem(acc, {
      ytKind: 'gift',
      ytCurrency: 'MXCOIN',
      ytAmount: 45,
      ytGiftCount: 2,
    });
    expect(acc).toEqual({ coins: 45, giftCount: 2, unknownGiftCount: 0 });
  });

  it('normalizes a lowercase mxcoin currency and floors fractional amounts', () => {
    const acc = coinAcc();
    accumulateMixchGiftItem(acc, { currency: 'mxcoin', amount: 120.9, giftCount: 1 });
    expect(acc).toEqual({ coins: 120, giftCount: 1, unknownGiftCount: 0 });
  });

  it('counts a gift with a name but no amount as unknownGiftCount', () => {
    const acc = coinAcc();
    accumulateMixchGiftItem(acc, { giftName: '合成ギフト', giftCount: 3 });
    expect(acc).toEqual({ coins: 0, giftCount: 0, unknownGiftCount: 3 });
  });

  it.each([
    [{ kind: 'gift', amount: 0 }, 1],
    [{ kind: 'superchat' }, 1],
    [{ ytKind: 'gift', ytGiftName: '合成ギフト', ytGiftCount: 2 }, 2],
  ])('counts amount-less gift rows as unknown with default/floored count: %o', (row, unk) => {
    const acc = coinAcc();
    accumulateMixchGiftItem(acc, row);
    expect(acc).toEqual({ coins: 0, giftCount: 0, unknownGiftCount: unk });
  });

  it.each(['mx_fan', 'follow', 'membership', 'membership_gift', 'tw_raid'])(
    'skips kind %s even with MXCOIN and an amount',
    (kind) => {
      const acc = coinAcc();
      accumulateMixchGiftItem(acc, {
        kind,
        currency: 'MXCOIN',
        amount: 100,
        giftCount: 1,
      });
      expect(acc).toEqual(coinAcc());
    },
  );

  it('does nothing for another currency (JPY), even with a gift name and amount', () => {
    const acc = coinAcc();
    accumulateMixchGiftItem(acc, {
      currency: 'JPY',
      amount: 500,
      giftName: '合成ギフト',
      giftCount: 1,
    });
    expect(acc).toEqual(coinAcc());
  });

  it('does nothing for kind text with no gift name and no MXCOIN marker', () => {
    const acc = coinAcc();
    accumulateMixchGiftItem(acc, { kind: 'text', amount: 999, giftCount: 1 });
    accumulateMixchGiftItem(acc, {});
    expect(acc).toEqual(coinAcc());
  });

  it.each([
    [null, { currency: 'MXCOIN', amount: 1 }],
    [undefined, { currency: 'MXCOIN', amount: 1 }],
    [coinAcc(), null],
    [coinAcc(), undefined],
    [null, null],
    [coinAcc(), 'gift'],
  ])('does not throw on null/invalid acc or row: acc=%s row=%s', (acc, row) => {
    expect(() => accumulateMixchGiftItem(acc, row)).not.toThrow();
  });
});

describe('accumulateTiktokGiftItem', () => {
  it('adds coins and gift count for a TTCOIN row', () => {
    const acc = coinAcc();
    const ret = accumulateTiktokGiftItem(acc, {
      currency: 'TTCOIN',
      amount: 30,
      giftCount: 1,
    });
    expect(ret).toBeUndefined();
    expect(acc).toEqual({ coins: 30, giftCount: 1, unknownGiftCount: 0 });
  });

  it('accepts ytCurrency / ytAmount / ytGiftCount aliases and floors amounts', () => {
    const acc = coinAcc();
    accumulateTiktokGiftItem(acc, {
      ytKind: 'gift',
      ytCurrency: 'TTCOIN',
      ytAmount: 30.9,
      ytGiftCount: 2,
    });
    expect(acc).toEqual({ coins: 30, giftCount: 2, unknownGiftCount: 0 });
  });

  it('counts a gift with a name but no amount as unknownGiftCount', () => {
    const acc = coinAcc();
    accumulateTiktokGiftItem(acc, { giftName: '合成ギフト', giftCount: 2 });
    expect(acc).toEqual({ coins: 0, giftCount: 0, unknownGiftCount: 2 });
  });

  it.each(['follow', 'mx_fan', 'membership', 'membership_gift', 'tw_raid'])(
    'skips kind %s even with TTCOIN and an amount',
    (kind) => {
      const acc = coinAcc();
      accumulateTiktokGiftItem(acc, {
        kind,
        currency: 'TTCOIN',
        amount: 100,
        giftCount: 1,
      });
      expect(acc).toEqual(coinAcc());
    },
  );

  it('does nothing for another currency, even with a gift name and amount', () => {
    const acc = coinAcc();
    accumulateTiktokGiftItem(acc, {
      currency: 'JPY',
      amount: 500,
      giftName: '合成ギフト',
    });
    accumulateTiktokGiftItem(acc, {
      currency: 'MXCOIN',
      amount: 500,
      giftName: '合成ギフト',
    });
    expect(acc).toEqual(coinAcc());
  });

  it('does nothing for kind text with no gift name and no TTCOIN marker', () => {
    const acc = coinAcc();
    accumulateTiktokGiftItem(acc, { kind: 'text', amount: 999, giftCount: 1 });
    expect(acc).toEqual(coinAcc());
  });

  describe('combo group collapse (tt-g-<user>-<group != 0>-<gift>)', () => {
    const comboRow = (patch) => ({
      id: 'tt-g-user-1-99',
      currency: 'TTCOIN',
      ...patch,
    });

    it('keeps only the max amount across rows of the same combo id (10 then 25 -> 25, not 35)', () => {
      const acc = coinAcc();
      accumulateTiktokGiftItem(acc, comboRow({ amount: 10, giftCount: 1 }));
      accumulateTiktokGiftItem(acc, comboRow({ amount: 25, giftCount: 1 }));
      expect(acc.coins).toBe(25);
      expect(acc.giftCount).toBe(1);
      expect(acc.unknownGiftCount).toBe(0);
    });

    it('does not decrease coins when a later combo row has a smaller amount', () => {
      const acc = coinAcc();
      accumulateTiktokGiftItem(acc, comboRow({ amount: 25, giftCount: 1 }));
      accumulateTiktokGiftItem(acc, comboRow({ amount: 10, giftCount: 1 }));
      expect(acc.coins).toBe(25);
      expect(acc.giftCount).toBe(1);
    });

    it('grows giftCount by the delta when the combo count increases', () => {
      const acc = coinAcc();
      accumulateTiktokGiftItem(acc, comboRow({ amount: 10, giftCount: 1 }));
      accumulateTiktokGiftItem(acc, comboRow({ amount: 25, giftCount: 3 }));
      expect(acc.coins).toBe(25);
      expect(acc.giftCount).toBe(3);
    });

    it('replaces an earlier unknown combo row once an amount arrives', () => {
      const acc = coinAcc();
      accumulateTiktokGiftItem(acc, comboRow({ giftCount: 1 }));
      expect(acc.unknownGiftCount).toBe(1);
      accumulateTiktokGiftItem(acc, comboRow({ amount: 25, giftCount: 1 }));
      expect(acc.coins).toBe(25);
      expect(acc.giftCount).toBe(1);
      expect(acc.unknownGiftCount).toBe(0);
    });

    it('keeps only the max unknown count across amount-less combo rows', () => {
      const acc = coinAcc();
      accumulateTiktokGiftItem(acc, comboRow({ giftCount: 1 }));
      accumulateTiktokGiftItem(acc, comboRow({ giftCount: 3 }));
      expect(acc.unknownGiftCount).toBe(3);
      expect(acc.coins).toBe(0);
    });

    it('ignores an amount-less combo row after the group already has coins', () => {
      const acc = coinAcc();
      accumulateTiktokGiftItem(acc, comboRow({ amount: 25, giftCount: 1 }));
      accumulateTiktokGiftItem(acc, comboRow({ giftCount: 5 }));
      expect(acc.coins).toBe(25);
      expect(acc.giftCount).toBe(1);
      expect(acc.unknownGiftCount).toBe(0);
    });

    it('tracks different combo ids independently (their maxima sum)', () => {
      const acc = coinAcc();
      accumulateTiktokGiftItem(acc, comboRow({ amount: 10, giftCount: 1 }));
      accumulateTiktokGiftItem(
        acc,
        comboRow({ id: 'tt-g-user-2-99', amount: 25, giftCount: 1 }),
      );
      expect(acc.coins).toBe(35);
      expect(acc.giftCount).toBe(2);
    });
  });

  it.each([
    [{ id: 'tt-g-user-0-99' }, 'group id 0 is not a combo group'],
    [{ id: 'plain-row-1' }, 'non tt-g id'],
    [{}, 'no id'],
  ])('sums non-combo rows normally (10 + 25 = 35): %s', (patch, _label) => {
    const acc = coinAcc();
    accumulateTiktokGiftItem(acc, { currency: 'TTCOIN', amount: 10, giftCount: 1, ...patch });
    accumulateTiktokGiftItem(acc, { currency: 'TTCOIN', amount: 25, giftCount: 1, ...patch });
    expect(acc.coins).toBe(35);
    expect(acc.giftCount).toBe(2);
    expect(acc.unknownGiftCount).toBe(0);
  });

  it.each([
    [null, { currency: 'TTCOIN', amount: 1 }],
    [undefined, { currency: 'TTCOIN', amount: 1 }],
    [coinAcc(), null],
    [coinAcc(), undefined],
    [null, null],
    [coinAcc(), 'gift'],
  ])('does not throw on null/invalid acc or row: acc=%s row=%s', (acc, row) => {
    expect(() => accumulateTiktokGiftItem(acc, row)).not.toThrow();
  });
});
