import { describe, it, expect } from 'vitest';
import { parseYtMembershipGiftCount, ytMembershipGiftUnits } from './ytMembershipGift.js';

describe('parseYtMembershipGiftCount', () => {
  it('日本語のチャット欄の書き方から件数を読む', () => {
    expect(parseYtMembershipGiftCount('10 件の「りんくちゃんねる」のメンバーシップ ギフトを贈りました')).toBe(10);
    expect(parseYtMembershipGiftCount('〇〇さんが 10 件のメンバーシップ ギフトを贈りました')).toBe(10);
    expect(parseYtMembershipGiftCount('1 件の「りんくちゃんねる」のメンバーシップ ギフトを贈りました')).toBe(1);
    expect(parseYtMembershipGiftCount('「りんくちゃんねる」のメンバーシップ ギフトを 5 人に贈りました')).toBe(5);
    expect(parseYtMembershipGiftCount('メンバーシップ ギフトを 5 個贈りました')).toBe(5);
    expect(parseYtMembershipGiftCount('「10個チャンネル」のメンバーシップ ギフトを 5 個贈りました')).toBe(5);
  });

  it('英語の書き方(Sent / Gifted)から件数を読む。1件・3桁区切りも読む', () => {
    expect(parseYtMembershipGiftCount('Sent 5 Channel Name gift memberships')).toBe(5);
    expect(parseYtMembershipGiftCount('Sent 1 Channel Name gift membership')).toBe(1);
    expect(parseYtMembershipGiftCount('Gifted 10 Coffee Lounge memberships')).toBe(10);
    expect(parseYtMembershipGiftCount('Gifted 1,000 Club 77 memberships')).toBe(1000);
    expect(parseYtMembershipGiftCount('5 memberships')).toBe(5);
  });

  it('チャンネル名の数字は拾わない(先頭の件数を読む)', () => {
    expect(parseYtMembershipGiftCount('Sent 20 Studio 54 gift memberships')).toBe(20);
    expect(parseYtMembershipGiftCount('3 件の「24時間ラジオ」のメンバーシップ ギフトを贈りました')).toBe(3);
  });

  it('読めない書き方・ギフトの話でない文は 0(数えるときは 1 件のまま)', () => {
    expect(parseYtMembershipGiftCount('')).toBe(0);
    expect(parseYtMembershipGiftCount(null)).toBe(0);
    expect(parseYtMembershipGiftCount('メンバーシップ ギフトを贈りました')).toBe(0);
    expect(parseYtMembershipGiftCount('ハイ を送信しました')).toBe(0);
    expect(parseYtMembershipGiftCount('今日は 3 件目の配信です')).toBe(0);
    expect(parseYtMembershipGiftCount('Sent 0 Channel gift memberships')).toBe(0);
  });
});

describe('ytMembershipGiftUnits', () => {
  it('giftCount があればその数、無い古い行は 1、まとめ贈りの内訳(giftPartOf)は 0', () => {
    expect(ytMembershipGiftUnits({ kind: 'membership_gift', giftCount: 10 })).toBe(10);
    expect(ytMembershipGiftUnits({ kind: 'membership_gift' })).toBe(1);
    expect(ytMembershipGiftUnits({ kind: 'membership_gift', giftCount: 'x' })).toBe(1);
    expect(ytMembershipGiftUnits({ kind: 'membership_gift', giftCount: 0, giftPartOf: 'g1' })).toBe(0);
    expect(ytMembershipGiftUnits({ kind: 'membership_gift', giftCount: 0 })).toBe(0);
    expect(ytMembershipGiftUnits(null)).toBe(0);
  });
});
