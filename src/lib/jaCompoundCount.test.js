import { describe, expect, it } from 'vitest';
import { JA_COMPOUND_COUNT_SOURCE, parseJaCompoundCount } from './jaCompoundCount.js';

describe('parseJaCompoundCount: 万・億と下の位が続く数', () => {
  it.each([
    ['1万2345', 12345, true],
    ['1万2,345', 12345, true],
    ['1億2000万', 120000000, false],
    ['1億2345万6789', 123456789, true],
    ['1億2,345万6,789', 123456789, true],
    ['9999万9999', 99999999, true],
    ['1万0', 10000, true],
    ['12,345億6789万', 1234567890000, false],
    // 2026-12-22: 万の位が 0 の「1億2345」(=1億と2345)・兆の付く数
    ['1億2345', 100002345, true],
    ['2億5', 200000005, true],
    ['1兆2000億', 1200000000000, false],
    ['1兆2億3万4', 1000200030004, true],
    ['1兆5000万', 1000050000000, false],
    ['3兆', 3000000000000, false],
  ])('%s → %d (一の位まで: %s)', (token, value, exact) => {
    expect(parseJaCompoundCount(token)).toEqual({ value, exact });
  });

  it.each([
    ['1万'],
    ['1億'],
    ['4.6万'],
    ['1.2億'],
    ['5,650'],
    ['12.3K'],
    ['1万12345'], // 下の位が 1万 以上はこの形ではない
    ['1億12345万'],
    ['1億2000万12345'],
    ['1万 2345'], // 空白を挟んだものはつなげない
    ['1.5万2000'],
    ['12345万6789'], // 万の前が 5 桁以上なら億で書くはず
    ['1億12345'], // 億の下の一の位も 4 桁まで
    ['1兆12345億'],
    ['1兆 2000億'], // 空白を挟んだものはつなげない
    ['1.5兆'], // 小数の兆は呼ぶ側の読み方のまま
    ['10000兆'], // 安全に数えられる大きさを超える
    [''],
  ])('%s はこの形でない → null', (token) => {
    expect(parseJaCompoundCount(token)).toBeNull();
  });

  it('文字列でなければ null', () => {
    expect(parseJaCompoundCount(12345)).toBeNull();
    expect(parseJaCompoundCount(null)).toBeNull();
  });
});

describe('JA_COMPOUND_COUNT_SOURCE: 文の中から見つける', () => {
  const re = new RegExp(JA_COMPOUND_COUNT_SOURCE);
  /** @param {string} s */
  const find = (s) => re.exec(s)?.[0] ?? null;

  it('文の中の「1万2345人」「1億2000万回」を丸ごと拾う', () => {
    expect(find('フォロワー 1万2345人')).toBe('1万2345');
    expect(find('1億2000万回視聴')).toBe('1億2000万');
    expect(find('高評価 1億2345万6789')).toBe('1億2345万6789');
  });

  it('別々の数「1万 2345件」はつなげない', () => {
    expect(find('1万 2345件')).toBeNull();
  });

  it('おかしな下の位「1万12345」・数の途中「12345万6789」・単位 1 つの「4.6万」は拾わない', () => {
    expect(find('1万12345人')).toBeNull();
    expect(find('12345万6789')).toBeNull();
    expect(find('4.6万人')).toBeNull();
    expect(find('1万2345.6')).toBeNull();
    expect(find('1万2345万')).toBeNull();
  });
});
