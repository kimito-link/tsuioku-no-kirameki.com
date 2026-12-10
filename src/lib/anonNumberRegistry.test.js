import { describe, it, expect, beforeEach } from 'vitest';
import {
  dropAnonNumberLedger,
  lookupAnonNumber,
  onAnonNumbersChanged,
  resetAnonNumberRegistryForTest,
  setAnonNumberLedger
} from './anonNumberRegistry.js';
import { anonymousDisplayLabel } from './nicoUserPage.js';

describe('anonNumberRegistry と表示名の正本', () => {
  beforeEach(() => resetAnonNumberRegistryForTest());

  it('台帳に載っている人は登場順の番号・載っていない人は予備のハッシュ番号', () => {
    const before = anonymousDisplayLabel('a:zzzz9999');
    setAnonNumberLedger('lv1', { ids: ['a:aaaa1111', 'a:bbbb2222'] });
    expect(anonymousDisplayLabel('a:aaaa1111')).toBe('匿名1');
    expect(anonymousDisplayLabel('a:bbbb2222')).toBe('匿名2');
    expect(anonymousDisplayLabel('a:zzzz9999')).toBe(before);
  });

  it('台帳が消えたら予備の番号に戻る', () => {
    setAnonNumberLedger('lv1', { ids: ['a:aaaa1111'] });
    expect(lookupAnonNumber('a:aaaa1111')).toBe(1);
    dropAnonNumberLedger('lv1');
    expect(lookupAnonNumber('a:aaaa1111')).toBe(0);
  });

  it('台帳が増えたら知らせる(同じ人数なら知らせない)', () => {
    let n = 0;
    const off = onAnonNumbersChanged(() => { n += 1; });
    setAnonNumberLedger('lv1', { ids: ['a:aaaa1111'] });
    setAnonNumberLedger('lv1', { ids: ['a:aaaa1111'] });
    setAnonNumberLedger('lv1', { ids: ['a:aaaa1111', 'a:bbbb2222'] });
    expect(n).toBe(2);
    off();
    setAnonNumberLedger('lv1', { ids: ['a:aaaa1111', 'a:bbbb2222', 'a:cccc3333'] });
    expect(n).toBe(2);
  });

  it('新しく番号が付いた人だけを知らせる(画面はその人の札だけ書き直す)', () => {
    /** @type {string[][]} */
    const seen = [];
    onAnonNumbersChanged((added) => { seen.push([...added]); });
    setAnonNumberLedger('lv1', { ids: ['a:aaaa1111', 'a:bbbb2222'] });
    setAnonNumberLedger('lv1', { ids: ['a:aaaa1111', 'a:bbbb2222', 'a:cccc3333'] });
    dropAnonNumberLedger('lv1');
    expect(seen).toEqual([['a:aaaa1111', 'a:bbbb2222'], ['a:cccc3333'], []]);
  });

  it('同じ放送の中では何百人いても番号が重ならない(実配信で 647人中17組重なった件)', () => {
    const ids = Array.from({ length: 800 }, (_, i) => `a:${(i * 7919).toString(36).padStart(16, 'q')}`);
    setAnonNumberLedger('lv1', { ids });
    const labels = ids.map((id) => anonymousDisplayLabel(id));
    expect(new Set(labels).size).toBe(800);
  });
});
