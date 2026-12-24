import { describe, expect, it } from 'vitest';
import { freshGifts, giftSightingsOf, mergeNewGifts, newGiftsListHtml } from './newGifts.js';

const NOW = Date.UTC(2026, 11, 24, 3);
const DAY = 86_400_000;
const sec = (ms) => Math.floor(ms / 1000);
const live = { liveId: 'lv352074745', title: '料理 <準備>', streamer: { id: '48916387', name: '月福' } };
const row = (file, name, madeMs, point = 100) => ({
  itemName: name, point, itemThumbnailUrl: `https://ir.cdn.nimg.jp/res/nage/thumbnail/${file}.png?updatedAt=${sec(madeMs)}`
});
const ownNew = row('user48916387_3_cgs', 'イヤだね', NOW - DAY);
const official = row('xmastree', 'クリスマスツリー', NOW - DAY, 600);
const old = row('user1_1_cgs', '昔の', NOW - 30 * DAY);
const sight = (...histories) => giftSightingsOf(live, { data: { histories } });
const all = (s) => new Set(s.map((x) => x.key));

describe('giftSightingsOf', () => {
  it('種類ごとに1つ。作った人が配信者なら名前も持つ', () => {
    const s = sight(ownNew, ownNew, row('user5_1_cgs', '他の人の', NOW));
    expect(s).toHaveLength(2);
    expect(s[0]).toMatchObject({ key: 'user48916387_3_cgs.png', makerId: '48916387', makerName: '月福', point: 100, liveId: 'lv352074745' });
    expect(s[1]).toMatchObject({ makerId: '5', makerName: '' });
  });
  it('形の変わった応答・日時の無い絵は捨てて残りを返す', () => {
    expect(giftSightingsOf(live, null)).toEqual([]);
    expect(sight(null, { itemName: 'x', itemThumbnailUrl: 'javascript:1' }, { itemName: 'x', itemThumbnailUrl: 'https://a.example/b.png' }, ownNew)).toHaveLength(1);
  });
});

describe('mergeNewGifts', () => {
  it('はじめて見た・7日以内に作られたものだけ。前に見たもの(絵の差し替え)は入れない', () => {
    const s = sight(ownNew, old);
    expect(mergeNewGifts(null, s, all(s), NOW).gifts.map((g) => g.name)).toEqual(['イヤだね']);
    expect(mergeNewGifts(null, s, new Set(), NOW).gifts).toEqual([]);
  });
  it('公式のギフトは記録を始めて3日たってから', () => {
    const s = sight(official);
    expect(mergeNewGifts(null, s, all(s), NOW).gifts).toEqual([]);
    expect(mergeNewGifts({ since: NOW - 3 * DAY, at: 0, gifts: [] }, s, all(s), NOW).gifts).toHaveLength(1);
  });
  it('もう一度見たら配信だけ新しくし、見えなくなったら放送中を外し、7日で消す', () => {
    const s = sight(ownNew);
    const first = mergeNewGifts(null, s, all(s), NOW);
    const again = mergeNewGifts(first, giftSightingsOf({ liveId: 'lv9999999', title: '次', streamer: { id: '1' } }, { data: { histories: [ownNew] } }), new Set(), NOW + DAY);
    expect(again.gifts[0]).toMatchObject({ firstAt: NOW, liveId: 'lv9999999', makerName: '月福', onAir: true });
    const later = mergeNewGifts(again, [], new Set(), NOW + 2 * DAY);
    expect(later).toMatchObject({ since: NOW, gifts: [{ onAir: false }] });
    expect(mergeNewGifts(later, [], new Set(), NOW + 8 * DAY).gifts).toEqual([]);
  });
  it('見つけたのが遅くても、作ってから7日で消す', () => {
    const s = sight(row('user5_1_cgs', '6日前の', NOW - 6 * DAY));
    const first = mergeNewGifts(null, s, all(s), NOW);
    expect(first.gifts).toHaveLength(1);
    expect(mergeNewGifts(first, s, new Set(), NOW + 2 * DAY).gifts).toEqual([]);
    expect(freshGifts(first.gifts, NOW + 2 * DAY)).toEqual([]);
  });
});

it('一覧の行: 値段・作った人・届いた配信。文字は無害化する', () => {
  const s = sight(ownNew);
  const html = newGiftsListHtml(mergeNewGifts(null, s, all(s), NOW).gifts);
  expect(html).toContain('100pt・<a href="https://www.nicovideo.jp/user/48916387"');
  expect(html).toContain('12/24に発見');
  expect(html).toContain('放送中: 料理 &lt;準備&gt;');
});
