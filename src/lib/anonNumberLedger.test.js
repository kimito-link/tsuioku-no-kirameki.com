import { describe, it, expect } from 'vitest';
import {
  ANON_NUMBER_KEEP_LIVES,
  ANON_NUMBER_MAX_IDS,
  anonNumberMapFromLedger,
  anonNumberStorageKey,
  appendAnonIds,
  isLedgerAnonId,
  liveIdFromAnonNumberKey,
  normalizeAnonNumberLedger,
  touchAnonNumberIndex
} from './anonNumberLedger.js';

describe('anonNumberLedger(匿名番号の台帳・登場順)', () => {
  it('匿名 ID だけを載せる(数値 ID・空・記号混じりは載せない)', () => {
    expect(isLedgerAnonId('a:AbCdEf0123456789')).toBe(true);
    expect(isLedgerAnonId('12345678')).toBe(false);
    expect(isLedgerAnonId('')).toBe(false);
    expect(isLedgerAnonId('匿名さん')).toBe(false);
    expect(isLedgerAnonId('a:<script>')).toBe(false);
  });

  it('来た順に 1,2,3… と振り、既にいる人は足さない(番号が変わらない)', () => {
    const r1 = appendAnonIds(null, ['a:aaaa1111', 'a:bbbb2222', 'a:aaaa1111']);
    expect(r1.added).toEqual(['a:aaaa1111', 'a:bbbb2222']);
    const r2 = appendAnonIds(r1.ledger, ['a:cccc3333', 'a:bbbb2222']);
    expect(r2.added).toEqual(['a:cccc3333']);
    const map = anonNumberMapFromLedger(r2.ledger);
    expect(map.get('a:aaaa1111')).toBe(1);
    expect(map.get('a:bbbb2222')).toBe(2);
    expect(map.get('a:cccc3333')).toBe(3);
  });

  it('数百人いても番号は全員ちがう', () => {
    const ids = Array.from({ length: 2000 }, (_, i) => `a:${String(i).padStart(16, 'x')}`);
    const { ledger } = appendAnonIds(null, ids);
    const nums = [...anonNumberMapFromLedger(ledger).values()];
    expect(new Set(nums).size).toBe(2000);
    expect(Math.max(...nums)).toBe(2000);
  });

  it('壊れた台帳でも使える形にそろう・上限を超えて膨らまない', () => {
    expect(normalizeAnonNumberLedger('x')).toEqual({ v: 1, ids: [] });
    expect(normalizeAnonNumberLedger({ ids: ['a:aaaa1111', 5, null, 'a:aaaa1111'] }).ids).toEqual(['a:aaaa1111']);
    const many = Array.from({ length: ANON_NUMBER_MAX_IDS + 5 }, (_, i) => `a:${i}zzzz`);
    expect(appendAnonIds(null, many).ledger.ids.length).toBe(ANON_NUMBER_MAX_IDS);
  });

  it('キーと lv の行き来', () => {
    expect(anonNumberStorageKey('LV123')).toBe('nls_anon_numbers_v1_lv123');
    expect(anonNumberStorageKey('yt:abc')).toBe('');
    expect(liveIdFromAnonNumberKey('nls_anon_numbers_v1_lv123')).toBe('lv123');
    expect(liveIdFromAnonNumberKey('nls_comments_lv123')).toBe('');
  });

  it('目次は新しい順・あふれた古い放送を返す(台帳を消すため)', () => {
    let idx = [];
    for (let i = 1; i <= ANON_NUMBER_KEEP_LIVES; i += 1) idx = touchAnonNumberIndex(idx, `lv${i}`).index;
    expect(idx[0]).toBe(`lv${ANON_NUMBER_KEEP_LIVES}`);
    const r = touchAnonNumberIndex(idx, 'lv999');
    expect(r.index[0]).toBe('lv999');
    expect(r.index.length).toBe(ANON_NUMBER_KEEP_LIVES);
    expect(r.dropped).toEqual(['lv1']);
    const same = touchAnonNumberIndex(r.index, 'lv999');
    expect(same.changed).toBe(false);
    expect(same.dropped).toEqual([]);
  });
});
