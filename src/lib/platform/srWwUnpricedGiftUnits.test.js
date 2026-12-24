/**
 * SHOWROOM の一覧に無いギフト・ふわっちの点の出ないアイテムの個数を、横の欄・会場の帯の「ギフト N件」の
 * 「個数にすると N 個です。」にも入れる(2026-12-24)。
 *
 * 前: SHOWROOM で ハート ×10(一覧にある・100pt)と 一覧に無いギフト ×10・×1 が来ると、
 *     チップは「ギフト 3件」「個数にすると 10 個です。」(値段の分かる分だけ)。
 *     同じ配信のポップアップのギフト履歴(種類別の合計)とマーケの「ギフトの内訳」は ×11 と ×10 = 21 個。
 *     ミクチャ/TikTok の値段の分からないギフトは前から個数に入っていた(estimatedSpendUnknownRowUnit.test.js)。
 *
 * 行の通り道は本物と同じ:
 *   SHOWROOM: ソケットの t=2(parseSrGift) / ふわっち: コメント(parseWwComment)
 *   → 横の欄・会場の帯: tallySupportItems → panelExtraChips
 *   → ポップアップ: ytRecordToNicoEntry → buildYtGiftBags(totalCounts)
 *   → マーケ: sectionPlatformDedicatedHtml(ギフトの内訳)
 */
import { describe, it, expect } from 'vitest';
import { parseSrGift, parseSrGiftList } from '../showroom/srParse.js';
import { parseWwComment } from '../whowatch/wwParse.js';
import { panelExtraChips, tallySupportItems, venueItemsForPlatform } from './platformMetrics.js';
import { ytRecordToNicoEntry } from '../../../extension-youtube/src/ytNicoShim.js';
import { buildYtGiftBags } from '../../../extension-youtube/src/ytGiftToNico.js';
import { sectionPlatformDedicatedHtml } from './marketingPlatformChapters.js';
import { marketingViewFor } from './marketingPlatformPlan.js';

const LV = 'lv912345678903';
const NOW = Date.parse('2026-12-24T12:00:00Z');

/** @param {any[]} records */
const toEntries = (records) => records.map((r, i) => ytRecordToNicoEntry({ ...r, recordedAt: NOW + i * 1000 }, i, LV, undefined, i));
/** @param {string} id @param {any[]} rows */
const paidChip = (id, rows) => panelExtraChips(id, { support: tallySupportItems(rows) }).find((c) => c.key === 'paidGifts');
/** 会場の帯の「ギフト」の枠 @param {string} id @param {any[]} rows */
const venueCell = (id, rows) =>
  venueItemsForPlatform(id, {
    records: { text: '3', isPlaceholder: false },
    concurrent: { text: '10', isPlaceholder: false },
    streamAge: { text: '10分', isPlaceholder: false },
    facts: { viewers: 10, support: tallySupportItems(rows) },
  })?.find((i) => i.key === 'paidGifts');
/** ポップアップのギフト履歴の種類別の合計を足した個数 @param {any[]} records */
const popupPieces = (records) => (buildYtGiftBags(toEntries(records), LV, { now: NOW }).subApp?.totalCounts || []).reduce((s, x) => s + x.count, 0);
/** マーケの「ギフトの内訳」の ×N を足した個数 @param {string} platform @param {any[]} records */
const marketingPieces = (platform, records) => {
  const html = sectionPlatformDedicatedHtml(toEntries(records), /** @type {any} */ (marketingViewFor(platform)), 0);
  return [...html.matchAll(/×(\d+)/g)].reduce((s, m) => s + Number(m[1]), 0);
};

const SR_GIFTS = parseSrGiftList({
  normal: [
    { gift_id: 1601, gift_name: 'ハート', point: 10, free: false, image: '' },
    { gift_id: 1, gift_name: '星', point: 1, free: true, image: '' },
  ],
});

describe('値段の無い SHOWROOM・ふわっちのギフトも、チップの個数に入れる(ポップアップ・マーケと同じ個数)', () => {
  it('SHOWROOM: ハート ×10 と 一覧に無いギフト ×10・×1 → 3件・個数 21(ポップアップ・マーケも 21)。無料の星は入れない', () => {
    const rows = [
      parseSrGift({ t: 2, u: 8, ac: 'A', g: 1601, n: 10, av: 1, created_at: 1766577600 }, { roomId: '99', gifts: SR_GIFTS }),
      parseSrGift({ t: 2, u: 8, ac: 'A', g: 77777, n: 10, av: 1, created_at: 1766577605 }, { roomId: '99', gifts: SR_GIFTS }),
      parseSrGift({ t: 2, u: 9, ac: 'B', g: 77777, n: 1, av: 1, created_at: 1766577610 }, { roomId: '99', gifts: SR_GIFTS }),
    ];
    // 無料のギフトは記録に入らない(星 ×10)
    expect(parseSrGift({ t: 2, u: 9, ac: 'B', g: 1, n: 10, av: 1, created_at: 1766577611 }, { roomId: '99', gifts: SR_GIFTS })).toEqual({ free: true });
    expect(rows.map((r) => [r.kind, r.amount, r.giftCount ?? 1])).toEqual([['superchat', 100, 10], ['text', 0, 10], ['text', 0, 1]]);

    const chip = paidChip('showroom', rows);
    expect(chip?.text).toBe('3件');
    expect(chip?.title).toContain('個数にすると 21 個です。');
    // 会場の帯も同じ枠・同じ説明
    expect(venueCell('showroom', rows)).toMatchObject({ text: '3件' });
    expect(/** @type {any} */ (venueCell('showroom', rows))?.title).toContain('個数にすると 21 個です。');
    expect(popupPieces(rows)).toBe(21);
    expect(marketingPieces('showroom', rows)).toBe(21);
    // pt の合計は値段の分かる分だけのまま
    expect(panelExtraChips('showroom', { support: tallySupportItems(rows) }).find((c) => c.key === 'nativeTotal')?.text).toBe('100pt');
  });

  it('SHOWROOM: 一覧に無いギフト ×10 の1回だけ → 1件・個数にすると 10 個(TikTok の値段の分からない ×3 と同じ決まり)', () => {
    const rows = [parseSrGift({ t: 2, u: 8, ac: 'A', g: 77777, n: 10, av: 1, created_at: 1766577600 }, { roomId: '99', gifts: SR_GIFTS })];
    const chip = paidChip('showroom', rows);
    expect(chip?.text).toBe('1件');
    expect(chip?.title).toContain('個数にすると 10 個です。');
    expect(popupPieces(rows)).toBe(10);
  });

  it('ふわっち: ハート ×3(75点)と 表彰状 ×5(点なし)→ 件数 2・個数 8(ポップアップ・マーケも 8)。点は 75 のまま', () => {
    const base = { comment_type: 'BY_PLAYITEM', user: { id: 9, name: 'ファンC' } };
    const rows = [
      parseWwComment({ ...base, id: 3, message: 'ハートを3個プレゼントしました (75点)', item_count: 3, play_item_pattern: { id: 5, name: 'ハート', image_url: '', quantity: 1 }, posted_at: 1766577600000 }, { liveId: '1' }),
      parseWwComment({ ...base, id: 4, message: '表彰状を5個プレゼントしました', item_count: 5, play_item_pattern: { id: 6, name: '表彰状', image_url: '', quantity: 1 }, posted_at: 1766577605000 }, { liveId: '1' }),
    ];
    const support = tallySupportItems(rows);
    expect(support.paidGiftCount).toBe(2);
    expect(support.paidGiftUnits).toBe(8);
    expect(popupPieces(rows)).toBe(8);
    expect(marketingPieces('whowatch', rows)).toBe(8);
    const chips = panelExtraChips('whowatch', { support });
    expect(chips.find((c) => c.key === 'paidGifts')?.text).toBe('2件');
    expect(chips.find((c) => c.key === 'nativeTotal')?.text).toBe('75点');
  });

  it('ふつうのコメントは数えない(名前の無い kind=text)', () => {
    const c = parseWwComment({ id: 5, comment_type: 'BY_PUBLIC', user: { id: 10, name: 'X' }, message: 'こんにちは', posted_at: 1766577600000 }, { liveId: '1' });
    const support = tallySupportItems([c]);
    expect(support.paidGiftCount).toBe(0);
    expect(support.paidGiftUnits).toBe(0);
  });
});
