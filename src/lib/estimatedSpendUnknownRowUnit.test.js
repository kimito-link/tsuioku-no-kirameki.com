// 推定（視聴者の購入額）の「ほか N件は金額不明」の N を、同じ画面の「ギフト N件」「アイテム（記録） N件」・
//   マーケの「ギフトの件数」と同じ数え方(1行=1件)にそろえる。
//   前は N だけ個数(ギフトの個数 ×3 を 3件)で数えていたので、値段の分からないギフト ×3 の1行で
//   横の欄に「ギフト 1件」と「ほか 3件は金額不明」が並んでいた(TikTok・ミクチャ・ツイキャス)。
//   行は本物の形を入口の読み手(parseTtGift + 連打のまとめ役 + ttGiftRow / parseMxMessage / parseTcEvent)で作り、
//   保存した行 → 集計(tallySupportItems)→ 横の欄・会場の帯の文字、保存した行 → マーケ出力の行 → マーケの欄の文字に通す。
import { describe, expect, it } from 'vitest';
import { parseTtGift, ttGiftRow, createTtComboTracker } from './tiktok/ttParse.js';
import { parseMxMessage } from './mixch/mxParse.js';
import { parseTcEvent } from './twitcasting/tcParse.js';
import { panelExtraChips, tallySupportItems, venueItemsForPlatform } from './platform/platformMetrics.js';
import { estimateViewerSpendFromComments, formatEstimatedViewerSpendDisplay } from './estimatedViewerSpend.js';
import { exportCommentFromStoredRow } from './youtube/exportStoredComments.js';
import { buildOperatorReportModel } from './marketingOperatorReport.js';

const T = Date.parse('2026-12-23T12:00:00.000Z');

// TikTok の WebcastGiftMessage の小さな書き手(番号は ttParse.test.js と同じ 2026-11-09 PC 実測の形)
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
/** @param {number} no @param {number[]|string} b */
const fb = (no, b) => {
  const bytes = typeof b === 'string' ? [...enc.encode(b)] : [...b];
  return [...varint((no << 3) | 2), ...varint(bytes.length), ...bytes];
};
/** @param {string} id @param {string} nick @param {string} unique */
const ttUser = (id, nick, unique) => [...fv(1, BigInt(id)), ...fb(3, nick), ...fb(38, unique)];
/**
 * 連打できるギフト(type 1)。diamond 0 = 一覧にも枠にもコイン数が無いギフト
 * @param {{ uid: string, giftId: number, count: number, end: boolean, diamond: number, group: number }} o
 */
const ttGiftFrame = (o) =>
  new Uint8Array([
    ...fb(1, fv(4, T)),
    ...fv(2, o.giftId),
    ...(o.end ? [] : fv(3, 1)),
    ...fv(5, o.count),
    ...fb(7, ttUser(o.uid, 'おくりて', `giver${o.uid.slice(-2)}`)),
    ...(o.end ? fv(9, 1) : []),
    ...fv(11, o.group),
    ...fb(15, [...fv(5, o.giftId), ...fv(11, 1), ...fv(12, o.diamond), ...fb(16, 'Mystery')]),
  ]);

/** 入口(tt-content-entry.js)と同じく、連打のまとめ役が数えると決めたものだけを記録の行にする */
function ttStoredRows(/** @type {Uint8Array[]} */ frames) {
  const tracker = createTtComboTracker({ waitMs: 8000 });
  /** @type {any[]} */
  const rows = [];
  frames.forEach((f, i) => {
    const g = parseTtGift(f, { nowMs: T });
    if (!g) return;
    for (const done of tracker.push(g, i * 100)) rows.push({ ...ttGiftRow(done, 'caster'), recordedAt: T + i * 1000 });
  });
  return rows;
}

/** 値段の分からないギフトを1回で3個(連打の途中2枠と終わりの枠) */
const ttUnknownX3 = () => [
  ttGiftFrame({ uid: '7000000000000000021', giftId: 99001, count: 1, end: false, diamond: 0, group: 1762640001001 }),
  ttGiftFrame({ uid: '7000000000000000021', giftId: 99001, count: 2, end: false, diamond: 0, group: 1762640001001 }),
  ttGiftFrame({ uid: '7000000000000000021', giftId: 99001, count: 3, end: true, diamond: 0, group: 1762640001001 }),
];
/** コイン数の分かるギフト1個(30コイン) */
const ttKnown30 = () => [ttGiftFrame({ uid: '7000000000000000022', giftId: 99002, count: 1, end: true, diamond: 30, group: 1762640002002 })];

/** @param {any[]} chips @param {string} key */
const chipText = (chips, key) => chips.find((c) => c.key === key)?.text;
/** @param {string} id @param {any} support */
const venueText = (id, support, /** @type {string} */ key) =>
  venueItemsForPlatform(id, {
    records: { text: '3', isPlaceholder: false },
    concurrent: { text: '10', isPlaceholder: false },
    streamAge: { text: '10分', isPlaceholder: false },
    facts: { viewers: 10, support },
  })?.find((i) => i.key === key)?.text;

/** 保存した行 → マーケ出力の行 → マーケの「ギフトの件数」と推定の欄 */
function marketingGiftCards(/** @type {any[]} */ rows, /** @type {string} */ platformId, /** @type {string} */ liveId) {
  const comments = rows.map((r, i) => exportCommentFromStoredRow({ ...r, platform: platformId }, i, liveId, {}));
  const model = buildOperatorReportModel({ liveId, platformId, contentKind: 'live', comments });
  const cards = model.sections.find((s) => s.key === 'gifts')?.data?.cards || [];
  return { comments, cards };
}

describe('「ほか N件は金額不明」の N は、同じ画面の「ギフト N件」と同じく1行=1件', () => {
  it('前提: TikTok の値段の分からない連打 ×3 は、記録の1行(kind text・個数 3・金額 0)になる', () => {
    const rows = ttStoredRows(ttUnknownX3());
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ kind: 'text', amount: 0, currency: '', giftName: 'Mystery', giftCount: 3, channelId: 'tt:7000000000000000021' });
    expect(rows[0].id).toMatch(/^tt-g-7000000000000000021-1762640001001-99001$/);
  });

  it('TikTok: 横の欄・会場の帯で「ギフト 1件」の隣が「ほか 1件は金額不明」(個数 3 は「個数にすると 3 個」)', () => {
    const support = tallySupportItems(ttStoredRows(ttUnknownX3()));
    const chips = panelExtraChips('tiktok', { support });
    expect(chipText(chips, 'paidGifts')).toBe('1件');
    expect(chips.find((c) => c.key === 'paidGifts')?.title).toContain('個数にすると 3 個です。');
    expect(chipText(chips, 'estimatedViewerSpend')).toBe('ほか 1件は金額不明');
    expect(venueText('tiktok', support, 'paidGifts')).toBe('1件');
    expect(venueText('tiktok', support, 'estimatedViewerSpend')).toBe('ほか 1件は金額不明');
  });

  it('TikTok: コイン数の分かるギフトと並んでも、値段の分からない分は行の数(ギフト 2件・ほか 1件)', () => {
    const support = tallySupportItems(ttStoredRows([...ttKnown30(), ...ttUnknownX3()]));
    const chips = panelExtraChips('tiktok', { support });
    expect(chipText(chips, 'paidGifts')).toBe('2件');
    expect(chipText(chips, 'estimatedViewerSpend')).toBe('約¥56（ほか 1件は金額不明）');
    const est = chips.find((c) => c.key === 'estimatedViewerSpend');
    expect(est?.title).toContain('コイン数不明のギフト（ほか 1件は金額不明）は円換算していません。');
  });

  it('TikTok: 同じ連打の行が2回記録されても1件(連打の番号で二重に数えない今の決まりのまま)', () => {
    const [row] = ttStoredRows(ttUnknownX3());
    const support = tallySupportItems([row, { ...row, recordedAt: row.recordedAt + 1 }]);
    expect(chipText(panelExtraChips('tiktok', { support }), 'estimatedViewerSpend')).toBe('ほか 1件は金額不明');
  });

  it('TikTok: マーケの「ギフトの件数 1件」と推定の欄・振り返りの式も同じ数え方', () => {
    const { comments, cards } = marketingGiftCards(ttStoredRows([...ttKnown30(), ...ttUnknownX3()]), 'tiktok', 'tt-unknown-x3');
    expect(cards.find((c) => c.label === 'ギフトの件数')?.value).toBe('2件');
    expect(cards.find((c) => /^推定/.test(c.label))?.value).toBe('約¥56（ほか 1件は金額不明）');
    expect(formatEstimatedViewerSpendDisplay(estimateViewerSpendFromComments('tiktok', comments))?.text).toBe('約¥56（ほか 1件は金額不明）');
  });

  it('ミクチャ: 一覧に無いギフト ×3 の1行で「ギフト 1件」と「ほか 1件は金額不明」', () => {
    const row = parseMxMessage(
      { kind: 45, message_id: 'm-unk3', user_id: 14, name: 'ふしぎ', item_id: 9999, count: 3, created: 1766491200 },
      { userId: '999', items: new Map(), nowMs: T },
    );
    expect(row).toMatchObject({ kind: 'text', amount: 0, giftName: 'ギフト', giftCount: 3, channelId: 'mx:14' });
    const support = tallySupportItems([{ ...row, recordedAt: T }]);
    const chips = panelExtraChips('mixch', { support });
    expect(chipText(chips, 'paidGifts')).toBe('1件');
    expect(chipText(chips, 'estimatedViewerSpend')).toBe('ほか 1件は金額不明');
    const { comments } = marketingGiftCards([{ ...row, recordedAt: T }], 'mixch', 'mx-unknown-x3');
    expect(formatEstimatedViewerSpendDisplay(estimateViewerSpendFromComments('mixch', comments))?.text).toBe('ほか 1件は金額不明');
  });

  it('ツイキャス: 表にない有料アイテム ×3 の1行で「アイテム（記録） 1件」と「ほか 1件は金額不明」', () => {
    const row = parseTcEvent(
      {
        type: 'gift',
        id: 'gunk3',
        isPaidGift: true,
        item: { name: 'スペシャル花火ｘ3', showsSenderInfo: true },
        sender: { id: 'c:fan3', name: 'fan3', screenName: 'c:fan3' },
        score_items: [{ title: '🍡', text: '✨' }],
      },
      { user: 'caster', nowMs: T },
    );
    expect(row).toMatchObject({ kind: 'superchat', currency: 'TCSCORE', giftName: 'スペシャル花火ｘ3', giftCount: 3, badges: ['paid'] });
    const support = tallySupportItems([{ ...row, recordedAt: T }]);
    const chips = panelExtraChips('twitcasting', { support });
    expect(chipText(chips, 'paidItems')).toBe('1件');
    expect(chipText(chips, 'estimatedViewerSpend')).toBe('ほか 1件は金額不明');
    const { comments } = marketingGiftCards([{ ...row, recordedAt: T }], 'twitcasting', 'tc-unknown-x3');
    expect(formatEstimatedViewerSpendDisplay(estimateViewerSpendFromComments('twitcasting', comments))?.text).toBe('ほか 1件は金額不明');
  });
});
