/**
 * v0.1.2289: ツイキャスのライブのアイテムとお茶爆を、会場の帯・横の欄の既存のチップ(panelExtraChips)に出す。
 *   数える元は記録の行だけ(tallySupportItems の1回の走査に相乗り・記録が変わったときだけ数え直す既存の持ち方のまま)。
 */
import { describe, expect, it } from 'vitest';
import { PLATFORM_METRIC_IDS, panelExtraChips, tallySupportItems, venueItemsForPlatform } from './platformMetrics.js';
import { parseTcEvent } from '../twitcasting/tcParse.js';
import { isTcItemRow, isTcTeaBombRow } from '../twitcasting/tcItemTally.js';

const base = {
  type: 'gift',
  id: 'g1',
  message: '',
  plainMessage: '',
  isPaidGift: true,
  sender: { id: 'c:v2', name: '視聴者2', screenName: 'c:v2', profileImage: '' },
  createdAt: 1731300001000,
};
/** @param {string} id @param {string} name @param {boolean} [paid] */
const gift = (id, name, paid = true) => parseTcEvent({ ...base, id, isPaidGift: paid, item: { name, image: '', showsSenderInfo: true } }, { user: 'host' });
const comment = parseTcEvent({ type: 'comment', id: 'c1', message: 'こんにちは', createdAt: 1731300001000, author: { id: 'c:v3', name: 'v3', screenName: 'c:v3' } }, { user: 'host' });

/** @param {string} id @param {unknown[]} rows */
const chipsOf = (id, rows) => panelExtraChips(id, { support: tallySupportItems(rows) });
/** @param {ReturnType<typeof chipsOf>} chips @param {string} key */
const textOf = (chips, key) => chips.find((c) => c.key === key)?.text;

describe('お茶爆の行の見分け方', () => {
  it('お茶爆・極茶爆・Tea Bomb はお茶爆。お茶(お茶ｘ10)はアイテムだがお茶爆ではない', () => {
    expect(isTcTeaBombRow(gift('a', 'お茶爆100'))).toBe(true);
    expect(isTcTeaBombRow(gift('b', '極茶爆1000'))).toBe(true);
    expect(isTcTeaBombRow({ ytGiftName: 'Tea Bomb 500' })).toBe(true);
    expect(isTcItemRow(gift('c', 'お茶ｘ10', false))).toBe(true);
    expect(isTcTeaBombRow(gift('c', 'お茶ｘ10', false))).toBe(false);
    expect(isTcTeaBombRow(comment)).toBe(false);
  });
});

describe('ツイキャスのライブ: 会場の帯・横の欄のチップ', () => {
  it('お茶爆はアイテムの内訳(アイテムの件数に含まれ、二重に数えない)', () => {
    const rows = [gift('a', 'お茶爆100'), gift('b', 'お茶爆100'), gift('c', 'お茶ｘ10', false), comment];
    const support = tallySupportItems(rows);
    expect(support.tcTeaBombCount).toBe(2);
    const chips = panelExtraChips('twitcasting', { support });
    expect(textOf(chips, 'paidItems')).toBe('3件');
    expect(textOf(chips, 'teaBombs')).toBe('2件');
    const keys = chips.map((c) => c.key);
    expect(keys.indexOf('teaBombs')).toBe(keys.indexOf('paidItems') + 1);
    expect(chips.find((c) => c.key === 'teaBombs')?.label).toBe('うちお茶爆（記録）');
    expect(chips.find((c) => c.key === 'teaBombs')?.title).toContain('アイテム（記録）の件数に含まれています');
  });
  it('記録を読めてお茶爆が無ければ 0件(読めた)', () => {
    const chips = chipsOf('twitcasting', [gift('c', 'お茶ｘ10', false), comment]);
    expect(textOf(chips, 'teaBombs')).toBe('0件');
    expect(textOf(chips, 'paidItems')).toBe('1件');
  });
  it('記録がまだ無い(数えていない)ときはチップを出さない(未取得・0 と混ぜない)', () => {
    expect(panelExtraChips('twitcasting', {}).some((c) => c.key === 'teaBombs')).toBe(false);
    expect(panelExtraChips('twitcasting', { support: { ready: false } }).some((c) => c.key === 'teaBombs')).toBe(false);
  });
  it('会場の帯(venueItemsForPlatform)にも同じチップが出る', () => {
    const support = tallySupportItems([gift('a', 'お茶爆100'), comment]);
    const items = venueItemsForPlatform('twitcasting', {
      records: { text: '2', isPlaceholder: false },
      concurrent: { text: '10', isPlaceholder: false },
      streamAge: { text: '5分', isPlaceholder: false },
      facts: { support },
    });
    expect(items?.find((it) => it.key === 'teaBombs')).toMatchObject({ label: 'うちお茶爆（記録）', text: '1件' });
  });
  it('録画(contentKind video)の会場の帯は今までどおり(チップの経路を通らない)', () => {
    const support = tallySupportItems([gift('a', 'お茶爆100')]);
    const items = venueItemsForPlatform('twitcasting', { records: { text: '1', isPlaceholder: false }, concurrent: { text: '1', isPlaceholder: false }, streamAge: { text: '', isPlaceholder: true }, facts: { support, contentKind: 'video' } });
    expect(items?.some((it) => it.key === 'teaBombs')).toBe(false);
  });
});

describe('ツイキャス以外では1文字も変わらない', () => {
  const rows = [gift('a', 'お茶爆100'), gift('c', 'お茶ｘ10', false), comment];
  it.each(PLATFORM_METRIC_IDS.filter((id) => id !== 'twitcasting'))('%s: お茶爆の数があっても無くても同じチップ', (id) => {
    const support = tallySupportItems(rows);
    const without = { ...support };
    delete (/** @type {any} */ (without)).tcTeaBombCount;
    const a = JSON.stringify(panelExtraChips(id, { support }));
    const b = JSON.stringify(panelExtraChips(id, { support: without }));
    expect(a).toBe(b);
    expect(a).not.toContain('teaBombs');
  });
});
