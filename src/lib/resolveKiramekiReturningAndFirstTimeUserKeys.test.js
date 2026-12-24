import { describe, expect, it } from 'vitest';
import {
  collectKiramekiPastUserIds,
  kiramekiComparableUserKeys,
  resolveKiramekiReturningAndFirstTimeUserKeys
} from './resolveKiramekiReturningAndFirstTimeUserKeys.js';

describe('resolveKiramekiReturningAndFirstTimeUserKeys', () => {
  it('過去履歴なし → 全員はじまり', () => {
    const { returningUserKeys, firstTimeUserKeys } =
      resolveKiramekiReturningAndFirstTimeUserKeys({
        currentUserKeys: ['u1', 'u2'],
        pastUserIds: new Set()
      });
    expect(returningUserKeys).toEqual([]);
    expect(firstTimeUserKeys).toEqual(['u1', 'u2']);
  });

  it('過去に出現した userKey はかよい、未出現ははじまり', () => {
    const { returningUserKeys, firstTimeUserKeys } =
      resolveKiramekiReturningAndFirstTimeUserKeys({
        currentUserKeys: ['u1', 'u2', 'u3'],
        pastUserIds: new Set(['u1', 'u3'])
      });
    expect(returningUserKeys).toEqual(['u1', 'u3']);
    expect(firstTimeUserKeys).toEqual(['u2']);
  });

  it('空文字 userKey は除外する', () => {
    const { returningUserKeys, firstTimeUserKeys } =
      resolveKiramekiReturningAndFirstTimeUserKeys({
        currentUserKeys: ['', '  ', 'u1'],
        pastUserIds: new Set()
      });
    expect(returningUserKeys).toEqual([]);
    expect(firstTimeUserKeys).toEqual(['u1']);
  });
});

describe('かよい/はじまりの突き合わせから配信の中だけの ID を外す', () => {
  it('過去の配信: 184(a:…・hashed・ID の無い is184)とツイキャス匿名の仮 ID は集めない。数値 ID に旧い is184 の印が残っていても集める', () => {
    const ids = collectKiramekiPastUserIds([
      {
        comments: [
          { userId: '2001', nickname: 'じょうれんさん' },
          { userId: '86255751', is184: true },
          { userId: 'a:Qx7p', is184: true },
          { userId: 'sIEHqCaHKR_Pe1v1ZU61TnVABv8' },
          { userId: 'tc:n:匿名#3', nickname: '匿名コメント#3' }
        ]
      },
      { comments: null }
    ]);
    expect([...ids].sort()).toEqual(['2001', '86255751']);
  });

  it('今の配信: ID 未取得・184・ツイキャス匿名の人は、かよいにもはじまりにも入れない', () => {
    expect(
      kiramekiComparableUserKeys([
        { userKey: '2001', nickname: 'じょうれんさん' },
        { userKey: '__unknown__', nickname: '' },
        { userKey: 'a:Zk3m', nickname: '' },
        { userKey: 'tc:n:匿名', nickname: '匿名コメント' },
        { userKey: 'UCa1B2c3D4e5F6g7H8i9J0kL', nickname: 'きらめき' }
      ])
    ).toEqual(['2001', 'UCa1B2c3D4e5F6g7H8i9J0kL']);
  });
});
