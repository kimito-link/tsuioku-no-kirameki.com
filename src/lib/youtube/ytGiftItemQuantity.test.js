/**
 * ギフト履歴の「アイテム種類別の合計」は、1行の個数(ytGiftCount)を数える(2026-12-23)。
 *
 * 前: buildYtGiftBags は記録の1行を1個と数えていた。TikTok でバラ ×10 と バラ ×1 が来ると、
 *     ポップアップのギフト履歴は「バラ ×2」、同じ配信のマーケの「ギフトの内訳」は「バラ ×11」だった。
 *
 * 行の通り道は本物と同じ:
 *   TikTok: 受信の枠(parseTtGift) → 連打のまとめ(createTtComboTracker) → 記録の行(ttGiftRow)
 *   SHOWROOM: gift_log の行(parseSrGift)
 *   → ytNicoShim.js がニコ生の行の形へ(ytRecordToNicoEntry)
 *   → ギフトの袋(buildYtGiftBags) → ポップアップが読む入口(withTrustedGiftItemCounts) → 描く HTML(buildGiftSubAppHistoryBlocksHtml)
 *   と、マーケの「ギフトの内訳」(sectionPlatformDedicatedHtml)を並べる。
 */
import { describe, it, expect } from 'vitest';
import { parseTtGift, parseTtGiftList, createTtComboTracker, ttGiftRow } from '../tiktok/ttParse.js';
import { parseSrGift, parseSrGiftList } from '../showroom/srParse.js';
import { ytRecordToNicoEntry } from '../../../extension-youtube/src/ytNicoShim.js';
import { buildYtGiftBags } from '../../../extension-youtube/src/ytGiftToNico.js';
import { withTrustedGiftItemCounts } from '../kokenGiftHistoryApi.js';
import { buildGiftSubAppHistoryBlocksHtml } from '../giftSubAppHistoryBlocksHtml.js';
import { sectionPlatformDedicatedHtml } from '../platform/marketingPlatformChapters.js';
import { marketingViewFor } from '../platform/marketingPlatformPlan.js';

const LV = 'lv912345678902';
const NOW = Date.parse('2026-12-23T12:00:00Z');

// TikTok の受信の枠を作る小さな書き手(ttParse.test.js と同じ形)
const enc = new TextEncoder();
/** @param {bigint|number} v */
function varint(v) {
  let x = BigInt(v);
  const out = [];
  do {
    let b = Number(x & 0x7fn);
    x >>= 7n;
    if (x) b |= 0x80;
    out.push(b);
  } while (x);
  return out;
}
/** @param {number} no @param {bigint|number} v */
const fv = (no, v) => [...varint((no << 3) | 0), ...varint(v)];
/** @param {number} no @param {Uint8Array|number[]|string} b */
const fb = (no, b) => {
  const bytes = typeof b === 'string' ? [...enc.encode(b)] : [...b];
  return [...varint((no << 3) | 2), ...varint(bytes.length), ...bytes];
};
const GIMG = 'https://p16-webcast.tiktokcdn.com/img/alisg/webcast-sg/resource/rose.png~tplv-obj.webp';
/** @param {string} id @param {string} nick @param {string} unique */
const ttUser = (id, nick, unique) => [...fv(1, BigInt(id)), ...fb(3, nick), ...fb(38, unique)];
/** 連打の1枠。end のときが終わりの印(9=1) @param {{ uid: string, nick: string, count: number, end: boolean, group: number, ms: number }} o */
const roseFrame = (o) =>
  new Uint8Array([
    ...fb(1, fv(4, o.ms)),
    ...fv(2, 5655),
    ...(o.end ? [] : fv(3, 1)),
    ...fv(5, o.count),
    ...fb(7, ttUser(o.uid, o.nick, o.nick.toLowerCase())),
    ...(o.end ? fv(9, 1) : []),
    ...fv(11, o.group),
    ...fb(15, [...fb(1, fb(1, GIMG)), ...fv(5, 5655), ...fv(11, 1), ...fv(12, 1)]),
  ]);

/** 裏方が記録した時刻を付けて、ytNicoShim の行の形へ @param {any[]} records */
const toEntries = (records) =>
  records.map((r, i) => ytRecordToNicoEntry({ ...r, recordedAt: NOW + i * 1000 }, i, LV, undefined, i));

/** ポップアップの「ギフトサイドバー履歴」に出る HTML @param {any[]} entries */
const popupHistoryHtml = (entries) => {
  const subApp = buildYtGiftBags(entries, LV, { now: NOW }).subApp;
  const payload = withTrustedGiftItemCounts(subApp);
  return buildGiftSubAppHistoryBlocksHtml({ history: payload?.history, totalCounts: payload?.totalCounts });
};
/** @param {string} name @param {string} html */
const typeCountIn = (name, html) => {
  const m = html.match(new RegExp(`<span class="nl-gift-nick">${name}</span> <code class="nl-gift-uid">×(\\d+)</code>`));
  return m ? Number(m[1]) : null;
};
/** @param {string} platform @param {any[]} entries */
const marketingBreakdown = (platform, entries) =>
  sectionPlatformDedicatedHtml(entries, /** @type {NonNullable<ReturnType<typeof marketingViewFor>>} */ (marketingViewFor(platform)), 0);

describe('ギフト履歴の種類別の合計は個数で数え、マーケの内訳とそろう', () => {
  it('TikTok: バラ ×10(連打) と バラ ×1 → ポップアップも「バラ ×11」(マーケの内訳と同じ)。送り主ごとの回数は投げた回数(2回)', () => {
    const gifts = new Map(parseTtGiftList({ data: { gifts: [{ id: 5655, name: 'バラ', diamond_count: 1, combo: true, type: 1, image: { url_list: [GIMG] } }] } }).map((g) => [g.id, g]));
    const tracker = createTtComboTracker({ waitMs: 8000 });
    /** @type {any[]} */
    const counted = [];
    // A さんの連打: 途中の枠(3・7)は数えず、終わりの印の 10 で1回
    for (const [count, end] of /** @type {Array<[number, boolean]>} */ ([[3, false], [7, false], [10, true]])) {
      const g = parseTtGift(roseFrame({ uid: '7000000000000000011', nick: 'Alice', count, end, group: 1762640001001, ms: NOW - 5000 }), { gifts, nowMs: NOW });
      counted.push(...tracker.push(/** @type {any} */ (g), NOW));
    }
    // B さんは1個
    const b = parseTtGift(roseFrame({ uid: '7000000000000000012', nick: 'Bob', count: 1, end: true, group: 1762640001002, ms: NOW - 4000 }), { gifts, nowMs: NOW });
    counted.push(...tracker.push(/** @type {any} */ (b), NOW));
    expect(counted.map((g) => g.count)).toEqual([10, 1]);

    const entries = toEntries(counted.map((g) => ttGiftRow(g, 'host.user')));
    expect(entries.map((e) => [e.ytPlatform, e.ytGiftName, e.ytGiftCount ?? 1])).toEqual([['tiktok', 'バラ', 10], ['tiktok', 'バラ', 1]]);

    expect(marketingBreakdown('tiktok', entries)).toContain('バラ ×11');
    expect(typeCountIn('バラ', popupHistoryHtml(entries))).toBe(11);
    // 個別の履歴は1行ずつ(2件)のまま
    expect(popupHistoryHtml(entries)).toContain('個別ギフト履歴（2 件中、最新 2 件）');

    // 送り主ごとの throwCount は「投げ N件」「N投げ」と出る=投げた回数。個数にはしない
    const bags = buildYtGiftBags(entries, LV, { now: NOW });
    expect(bags.throws?.map((t) => [t.nickname, t.throwCount, t.totalPoints])).toEqual([['Alice', 1, 10], ['Bob', 1, 1]]);
    expect(bags.count).toBe(2);
  });

  it('SHOWROOM: ハート ×3 を2回 と ハート ×1 → ポップアップも「ハート ×7」。A さんは2投げ', () => {
    const gifts = parseSrGiftList({ normal: [{ gift_id: 1601, gift_name: 'ハート', point: 10, free: false, image: '' }] });
    const records = [
      parseSrGift({ t: 2, u: 8, ac: 'A', g: 1601, n: 3, av: 1, created_at: 1766490000 }, { roomId: '99', gifts }),
      parseSrGift({ t: 2, u: 8, ac: 'A', g: 1601, n: 3, av: 1, created_at: 1766490010 }, { roomId: '99', gifts }),
      parseSrGift({ t: 2, u: 9, ac: 'B', g: 1601, n: 1, av: 1, created_at: 1766490020 }, { roomId: '99', gifts }),
    ];
    const entries = toEntries(records);
    expect(marketingBreakdown('showroom', entries)).toContain('ハート ×7');
    expect(typeCountIn('ハート', popupHistoryHtml(entries))).toBe(7);
    const bags = buildYtGiftBags(entries, LV, { now: NOW });
    expect(bags.throws?.map((t) => [t.nickname, t.throwCount, t.totalPoints])).toEqual([['A', 2, 60], ['B', 1, 10]]);
  });

  it('名前に個数が入っている行(ギフトサブ ×5 等)は、その名前の行の数のまま(×5 ×5 にしない)', () => {
    const entries = toEntries([
      { id: 'kk-g1', kind: 'membership_gift', giftCount: 5, channelId: 'kk:@rich', name: 'rich', text: '' },
      { id: 'kk-g2', kind: 'membership_gift', giftCount: 5, channelId: 'kk:@other', name: 'other', text: '' },
    ]);
    const html = popupHistoryHtml(entries);
    expect(typeCountIn('ギフトサブ ×5', html)).toBe(2);
  });
});
