import { describe, it, expect } from 'vitest';
import {
  userIdObservationStrength,
  pickStrongerUserId,
  mergeUserIdForEnrichment,
} from './userIdPreference.js';

describe('userIdObservationStrength', () => {
  it('空・欠損は 0', () => {
    expect(userIdObservationStrength('')).toBe(0);
    expect(userIdObservationStrength('   ')).toBe(0);
    expect(userIdObservationStrength(' \t\n ')).toBe(0);
    expect(userIdObservationStrength(null)).toBe(0);
    expect(userIdObservationStrength(undefined)).toBe(0);
  });

  it('半角数字 5〜14 桁は 2（境界値を含む）', () => {
    expect(userIdObservationStrength('12345')).toBe(2);
    expect(userIdObservationStrength('123456')).toBe(2);
    expect(userIdObservationStrength('00000')).toBe(2);
    expect(userIdObservationStrength('99999')).toBe(2);
    expect(userIdObservationStrength('1234567890')).toBe(2);
    expect(userIdObservationStrength('12345678901234')).toBe(2);
    expect(userIdObservationStrength('00000000000000')).toBe(2);
  });

  it('前後の空白は trim されてから判定される', () => {
    expect(userIdObservationStrength(' 12345 ')).toBe(2);
    expect(userIdObservationStrength('\t12345678901234\n')).toBe(2);
    expect(userIdObservationStrength(' 1234 ')).toBe(1);
    expect(userIdObservationStrength(' abc ')).toBe(1);
  });

  it('半角数字でも 4 桁以下・15 桁以上は 1', () => {
    expect(userIdObservationStrength('0')).toBe(1);
    expect(userIdObservationStrength('1')).toBe(1);
    expect(userIdObservationStrength('123')).toBe(1);
    expect(userIdObservationStrength('1234')).toBe(1);
    expect(userIdObservationStrength('123456789012345')).toBe(1);
    expect(userIdObservationStrength('1234567890123456')).toBe(1);
    expect(userIdObservationStrength('1'.repeat(100))).toBe(1);
    expect(userIdObservationStrength('9'.repeat(1000))).toBe(1);
  });

  it('数字以外の文字列は 1', () => {
    expect(userIdObservationStrength('a')).toBe(1);
    expect(userIdObservationStrength('abc')).toBe(1);
    expect(userIdObservationStrength('a:hash')).toBe(1);
    expect(userIdObservationStrength('user_12345')).toBe(1);
    expect(userIdObservationStrength('12345a')).toBe(1);
    expect(userIdObservationStrength('a12345')).toBe(1);
    expect(userIdObservationStrength('1234 5')).toBe(1);
    expect(userIdObservationStrength('12-345')).toBe(1);
    expect(userIdObservationStrength('+12345')).toBe(1);
    expect(userIdObservationStrength('-12345')).toBe(1);
    expect(userIdObservationStrength('12345.0')).toBe(1);
  });

  it('全角数字・全角文字は半角数字として扱われず 1', () => {
    expect(userIdObservationStrength('１２３４５')).toBe(1);
    expect(userIdObservationStrength('１２３４')).toBe(1);
    expect(userIdObservationStrength('１２３４５６７８９０１２３４')).toBe(1);
    expect(userIdObservationStrength('あいうえお')).toBe(1);
    expect(userIdObservationStrength('テスト用ＩＤ')).toBe(1);
    expect(userIdObservationStrength('１２３45')).toBe(1);
  });

  it('絵文字を含む文字列は 1', () => {
    expect(userIdObservationStrength('😀')).toBe(1);
    expect(userIdObservationStrength('😀12345')).toBe(1);
    expect(userIdObservationStrength('12345😀')).toBe(1);
    expect(userIdObservationStrength('🎉🎉🎉🎉🎉')).toBe(1);
  });

  it('数値など文字列以外の入力は String 化されて判定される', () => {
    expect(userIdObservationStrength(12345)).toBe(2);
    expect(userIdObservationStrength(1234)).toBe(1);
    expect(userIdObservationStrength(0)).toBe(1);
    expect(userIdObservationStrength(12345678901234)).toBe(2);
    expect(userIdObservationStrength(true)).toBe(1);
    expect(userIdObservationStrength(false)).toBe(1);
    expect(userIdObservationStrength(NaN)).toBe(1);
  });

  it('巨大な文字列でも例外にならず 1', () => {
    expect(userIdObservationStrength('a'.repeat(10000))).toBe(1);
    expect(userIdObservationStrength('😀'.repeat(1000))).toBe(1);
  });
});

describe('pickStrongerUserId', () => {
  it('両方空なら空文字', () => {
    expect(pickStrongerUserId('', '')).toBe('');
    expect(pickStrongerUserId(null, null)).toBe('');
    expect(pickStrongerUserId(undefined, undefined)).toBe('');
    expect(pickStrongerUserId(null, undefined)).toBe('');
    expect(pickStrongerUserId('   ', '  ')).toBe('');
  });

  it('片方だけならその値（trim 済み）を返す', () => {
    expect(pickStrongerUserId(' x ', '')).toBe('x');
    expect(pickStrongerUserId('', ' y ')).toBe('y');
    expect(pickStrongerUserId(null, 'abc')).toBe('abc');
    expect(pickStrongerUserId('abc', null)).toBe('abc');
    expect(pickStrongerUserId(undefined, '12345')).toBe('12345');
    expect(pickStrongerUserId('12345', undefined)).toBe('12345');
    expect(pickStrongerUserId(' 12345 ', '   ')).toBe('12345');
  });

  it('強度が高い方を採用する', () => {
    expect(pickStrongerUserId('a', '12345')).toBe('12345');
    expect(pickStrongerUserId('12345', 'a')).toBe('12345');
    expect(pickStrongerUserId('a:hash', '12345678901234')).toBe('12345678901234');
    expect(pickStrongerUserId('12345678901234', 'a:hash')).toBe('12345678901234');
    expect(pickStrongerUserId('1234', '12345')).toBe('12345');
    expect(pickStrongerUserId('12345', '1234')).toBe('12345');
    expect(pickStrongerUserId('123456789012345', '12345')).toBe('12345');
    expect(pickStrongerUserId('12345', '123456789012345')).toBe('12345');
  });

  it('強度の差があるときは tiePrefer より強度が優先される', () => {
    expect(pickStrongerUserId('12345', 'a', 'incoming')).toBe('12345');
    expect(pickStrongerUserId('a', '12345', 'existing')).toBe('12345');
    expect(pickStrongerUserId('12345', 'a', 'existing')).toBe('12345');
    expect(pickStrongerUserId('a', '12345', 'incoming')).toBe('12345');
  });

  it('全角数字は強度 1 なので半角数字に負ける', () => {
    expect(pickStrongerUserId('１２３４５', '12345')).toBe('12345');
    expect(pickStrongerUserId('12345', '１２３４５')).toBe('12345');
  });

  it('同強度で同じ値なら existing を返す', () => {
    expect(pickStrongerUserId('a', 'a')).toBe('a');
    expect(pickStrongerUserId('12345', '12345')).toBe('12345');
    expect(pickStrongerUserId(' a ', 'a')).toBe('a');
    expect(pickStrongerUserId('a', ' a ')).toBe('a');
    expect(pickStrongerUserId('a', 'a', 'incoming')).toBe('a');
    expect(pickStrongerUserId('a', 'a', 'existing')).toBe('a');
  });

  it('同強度で違う値なら既定は incoming', () => {
    expect(pickStrongerUserId('a', 'b')).toBe('b');
    expect(pickStrongerUserId('a', 'b', 'incoming')).toBe('b');
    expect(pickStrongerUserId('12345', '67890')).toBe('67890');
    expect(pickStrongerUserId('abc', 'def')).toBe('def');
    expect(pickStrongerUserId('😀', '🎉')).toBe('🎉');
  });

  it("同強度で違う値なら tiePrefer='existing' のときだけ existing", () => {
    expect(pickStrongerUserId('a', 'b', 'existing')).toBe('a');
    expect(pickStrongerUserId('12345', '67890', 'existing')).toBe('12345');
    expect(pickStrongerUserId('abc', 'def', 'existing')).toBe('abc');
  });

  it("tiePrefer が 'existing' 以外なら incoming 扱い", () => {
    expect(pickStrongerUserId('a', 'b', undefined)).toBe('b');
    expect(pickStrongerUserId('a', 'b', '')).toBe('b');
    expect(pickStrongerUserId('a', 'b', null)).toBe('b');
    expect(pickStrongerUserId('a', 'b', 'EXISTING')).toBe('b');
    expect(pickStrongerUserId('a', 'b', 'Existing')).toBe('b');
    expect(pickStrongerUserId('a', 'b', 'foo')).toBe('b');
  });

  it('戻り値は常に trim 済み', () => {
    expect(pickStrongerUserId('  a  ', '  b  ')).toBe('b');
    expect(pickStrongerUserId('  a  ', '  b  ', 'existing')).toBe('a');
    expect(pickStrongerUserId('  12345  ', '  a  ')).toBe('12345');
    expect(pickStrongerUserId('\tabc\n', '\tdef\n')).toBe('def');
  });

  it('数値入力は String 化・trim 相当で扱われる', () => {
    expect(pickStrongerUserId(12345, 'a')).toBe('12345');
    expect(pickStrongerUserId('a', 12345)).toBe('12345');
    expect(pickStrongerUserId(11111, 22222)).toBe('22222');
    expect(pickStrongerUserId(11111, 22222, 'existing')).toBe('11111');
    expect(pickStrongerUserId(0, '')).toBe('0');
    expect(pickStrongerUserId('', 0)).toBe('0');
  });

  it('絵文字・全角・巨大な値でも例外にならない', () => {
    expect(pickStrongerUserId('😀😀', '12345')).toBe('12345');
    expect(pickStrongerUserId('あいう', 'かきく')).toBe('かきく');
    expect(pickStrongerUserId('あいう', 'かきく', 'existing')).toBe('あいう');
    const huge = 'a'.repeat(10000);
    expect(pickStrongerUserId(huge, '12345')).toBe('12345');
    expect(pickStrongerUserId('12345', huge)).toBe('12345');
    expect(pickStrongerUserId(huge, 'b'.repeat(10000))).toBe('b'.repeat(10000));
  });
});

describe('mergeUserIdForEnrichment', () => {
  describe('汚染時（rowLikelyContaminated が truthy）', () => {
    it('intercepted があれば強度に関係なく intercepted を返す', () => {
      expect(mergeUserIdForEnrichment('12345', 'abc', true)).toBe('abc');
      expect(mergeUserIdForEnrichment('abc', '12345', true)).toBe('12345');
      expect(mergeUserIdForEnrichment('12345', '67890', true)).toBe('67890');
      expect(mergeUserIdForEnrichment('abc', 'def', true)).toBe('def');
      expect(mergeUserIdForEnrichment('', 'abc', true)).toBe('abc');
      expect(mergeUserIdForEnrichment(null, 'abc', true)).toBe('abc');
      expect(mergeUserIdForEnrichment('１２３４５', '😀', true)).toBe('😀');
    });

    it('intercepted が空なら row を返し、両方空なら null', () => {
      expect(mergeUserIdForEnrichment('12345', '', true)).toBe('12345');
      expect(mergeUserIdForEnrichment('abc', '   ', true)).toBe('abc');
      expect(mergeUserIdForEnrichment('abc', null, true)).toBe('abc');
      expect(mergeUserIdForEnrichment('abc', undefined, true)).toBe('abc');
      expect(mergeUserIdForEnrichment('', '', true)).toBeNull();
      expect(mergeUserIdForEnrichment(null, null, true)).toBeNull();
      expect(mergeUserIdForEnrichment(undefined, undefined, true)).toBeNull();
      expect(mergeUserIdForEnrichment('   ', '  ', true)).toBeNull();
    });

    it('truthy な値全般で汚染扱いになる', () => {
      expect(mergeUserIdForEnrichment('12345', 'abc', 1)).toBe('abc');
      expect(mergeUserIdForEnrichment('12345', 'abc', 'yes')).toBe('abc');
      expect(mergeUserIdForEnrichment('12345', 'abc', 'false')).toBe('abc');
    });

    it('戻り値は trim 済み', () => {
      expect(mergeUserIdForEnrichment(' 12345 ', '  abc ', true)).toBe('abc');
      expect(mergeUserIdForEnrichment(' 12345 ', '   ', true)).toBe('12345');
    });
  });

  describe('非汚染時（rowLikelyContaminated が falsy）', () => {
    it('両方空なら null、片方だけならその値', () => {
      expect(mergeUserIdForEnrichment('', '', false)).toBeNull();
      expect(mergeUserIdForEnrichment(null, null, false)).toBeNull();
      expect(mergeUserIdForEnrichment(undefined, undefined, false)).toBeNull();
      expect(mergeUserIdForEnrichment('   ', '  ', false)).toBeNull();
      expect(mergeUserIdForEnrichment('', '', undefined)).toBeNull();
      expect(mergeUserIdForEnrichment('', '12345', false)).toBe('12345');
      expect(mergeUserIdForEnrichment('', 'abc', false)).toBe('abc');
      expect(mergeUserIdForEnrichment('12345', '', false)).toBe('12345');
      expect(mergeUserIdForEnrichment('abc', '', false)).toBe('abc');
      expect(mergeUserIdForEnrichment(null, 'abc', false)).toBe('abc');
      expect(mergeUserIdForEnrichment('abc', null, false)).toBe('abc');
    });

    it('falsy な値全般で非汚染扱いになる', () => {
      expect(mergeUserIdForEnrichment('abc', '12345', false)).toBe('12345');
      expect(mergeUserIdForEnrichment('abc', '12345', 0)).toBe('12345');
      expect(mergeUserIdForEnrichment('abc', '12345', '')).toBe('12345');
      expect(mergeUserIdForEnrichment('abc', '12345', null)).toBe('12345');
      expect(mergeUserIdForEnrichment('abc', '12345', undefined)).toBe('12345');
      expect(mergeUserIdForEnrichment('abc', 'def', false)).toBe('abc');
    });

    it('強度が高い方を採用する', () => {
      expect(mergeUserIdForEnrichment('abc', '12345', false)).toBe('12345');
      expect(mergeUserIdForEnrichment('12345', 'abc', false)).toBe('12345');
      expect(mergeUserIdForEnrichment('1234', '12345', false)).toBe('12345');
      expect(mergeUserIdForEnrichment('12345', '1234', false)).toBe('12345');
      expect(mergeUserIdForEnrichment('123456789012345', '12345', false)).toBe('12345');
      expect(mergeUserIdForEnrichment('12345', '123456789012345', false)).toBe('12345');
      expect(mergeUserIdForEnrichment('１２３４５', '12345', false)).toBe('12345');
      expect(mergeUserIdForEnrichment('12345', '１２３４５', false)).toBe('12345');
      expect(mergeUserIdForEnrichment('😀', '12345', false)).toBe('12345');
    });

    it('同強度なら pickStrongerUserId と違い row を優先する', () => {
      expect(mergeUserIdForEnrichment('abc', 'def', false)).toBe('abc');
      expect(mergeUserIdForEnrichment('def', 'abc', false)).toBe('def');
      expect(mergeUserIdForEnrichment('11111', '22222', false)).toBe('11111');
      expect(mergeUserIdForEnrichment('a:hash', 'b:hash', false)).toBe('a:hash');
      expect(mergeUserIdForEnrichment('😀', '🎉', false)).toBe('😀');
      expect(mergeUserIdForEnrichment('あいう', 'かきく', false)).toBe('あいう');
    });

    it('同値ならその値を返す', () => {
      expect(mergeUserIdForEnrichment('abc', 'abc', false)).toBe('abc');
      expect(mergeUserIdForEnrichment('12345', '12345', false)).toBe('12345');
      expect(mergeUserIdForEnrichment(' abc ', 'abc', false)).toBe('abc');
    });

    it('戻り値は trim 済みで、数値入力は String 化される', () => {
      expect(mergeUserIdForEnrichment('  abc  ', '  def  ', false)).toBe('abc');
      expect(mergeUserIdForEnrichment('  abc  ', '  12345  ', false)).toBe('12345');
      expect(mergeUserIdForEnrichment(12345, 'abc', false)).toBe('12345');
      expect(mergeUserIdForEnrichment('abc', 12345, false)).toBe('12345');
      expect(mergeUserIdForEnrichment(11111, 22222, false)).toBe('11111');
      expect(mergeUserIdForEnrichment(11111, 22222, true)).toBe('22222');
    });

    it('巨大な値でも例外にならない', () => {
      const huge = 'a'.repeat(10000);
      expect(mergeUserIdForEnrichment(huge, '12345', false)).toBe('12345');
      expect(mergeUserIdForEnrichment('12345', huge, false)).toBe('12345');
      expect(mergeUserIdForEnrichment(huge, 'b'.repeat(10000), false)).toBe(huge);
      expect(mergeUserIdForEnrichment(huge, 'b'.repeat(10000), true)).toBe('b'.repeat(10000));
    });
  });
});
