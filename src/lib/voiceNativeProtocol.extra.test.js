import { describe, it, expect } from 'vitest';
import { nativeBase64Size } from './voiceNativeProtocol.js';

// voiceNativeProtocol.extra.test.js — nativeBase64Size のみ対象
// （validNativeWav の既存テストとは重複させない）
// 期待値は実装に基づく:
// - string でない / 長さ > 65536 / 長さ % 4 !== 0 / 正規表現に一致しない場合は -1
// - それ以外は length / 4 * 3 - padding（'==' は 2、'=' は 1）
// - 空文字は正規表現に一致し、0 を返す
// Base64 はすべて作り物のみを使う

describe('nativeBase64Size', () => {
  describe('正常な Base64（padding なし）', () => {
    it('空文字は 0 を返す', () => {
      expect(nativeBase64Size('')).toBe(0);
    });

    it('4 文字で padding なしは 3 を返す', () => {
      expect(nativeBase64Size('AAAA')).toBe(3);
      expect(nativeBase64Size('QUJD')).toBe(3);
      expect(nativeBase64Size('abcd')).toBe(3);
      expect(nativeBase64Size('1234')).toBe(3);
      expect(nativeBase64Size('0000')).toBe(3);
    });

    it('記号 + と / を含んでも有効である', () => {
      expect(nativeBase64Size('++++')).toBe(3);
      expect(nativeBase64Size('////')).toBe(3);
      expect(nativeBase64Size('+/+/')).toBe(3);
      expect(nativeBase64Size('AB+/')).toBe(3);
    });

    it('8 文字で padding なしは 6 を返す', () => {
      expect(nativeBase64Size('QUJDREVG')).toBe(6);
      expect(nativeBase64Size('AAAAAAAA')).toBe(6);
    });

    it('12 文字で padding なしは 9 を返す', () => {
      expect(nativeBase64Size('QUJDREVGSEkJ')).toBe(9);
    });

    it('長さに比例してサイズが増える', () => {
      expect(nativeBase64Size('A'.repeat(16))).toBe(12);
      expect(nativeBase64Size('A'.repeat(100))).toBe(75);
      expect(nativeBase64Size('A'.repeat(1024))).toBe(768);
    });
  });

  describe('正常な Base64（padding あり）', () => {
    it("'AA==' は 1 を返す", () => {
      expect(nativeBase64Size('AA==')).toBe(1);
      expect(nativeBase64Size('QQ==')).toBe(1);
      expect(nativeBase64Size('AB==')).toBe(1);
    });

    it("'AAA=' は 2 を返す", () => {
      expect(nativeBase64Size('AAA=')).toBe(2);
      expect(nativeBase64Size('QUE=')).toBe(2);
      expect(nativeBase64Size('QUI=')).toBe(2);
    });

    it('8 文字で末尾 == は 4 を返す', () => {
      expect(nativeBase64Size('QUJDRA==')).toBe(4);
      expect(nativeBase64Size('AAAAAA==')).toBe(4);
    });

    it('8 文字で末尾 = は 5 を返す', () => {
      expect(nativeBase64Size('QUJDREU=')).toBe(5);
      expect(nativeBase64Size('AAAAAAA=')).toBe(5);
    });

    it('12 文字で末尾 == は 7、末尾 = は 8 を返す', () => {
      expect(nativeBase64Size('QUJDREVGSA==')).toBe(7);
      expect(nativeBase64Size('QUJDREVGSEE=')).toBe(8);
    });
  });

  describe('長さの境界値', () => {
    it('上限 65536 文字ちょうど（padding なし）は 49152 を返す', () => {
      expect(nativeBase64Size('A'.repeat(65536))).toBe(49152);
    });

    it('上限 65536 文字ちょうど（末尾 ==）は 49150 を返す', () => {
      expect(nativeBase64Size('A'.repeat(65534) + '==')).toBe(49150);
    });

    it('上限 65536 文字ちょうど（末尾 =）は 49151 を返す', () => {
      expect(nativeBase64Size('A'.repeat(65535) + '=')).toBe(49151);
    });

    it('上限の 1 つ手前 65532 文字は 49149 を返す', () => {
      expect(nativeBase64Size('A'.repeat(65532))).toBe(49149);
    });

    it('上限を超える 65540 文字は -1 を返す', () => {
      expect(nativeBase64Size('A'.repeat(65540))).toBe(-1);
    });

    it('上限を超える 65537 文字は -1 を返す', () => {
      expect(nativeBase64Size('A'.repeat(65537))).toBe(-1);
    });

    it('巨大な値は -1 を返す', () => {
      expect(nativeBase64Size('A'.repeat(100000))).toBe(-1);
      expect(nativeBase64Size('A'.repeat(1000000))).toBe(-1);
      expect(nativeBase64Size('QUJD'.repeat(20000))).toBe(-1);
    });
  });

  describe('長さが 4 の倍数でない場合は -1', () => {
    it('長さ 1, 2, 3 は -1 を返す', () => {
      expect(nativeBase64Size('A')).toBe(-1);
      expect(nativeBase64Size('AA')).toBe(-1);
      expect(nativeBase64Size('AAA')).toBe(-1);
    });

    it('padding があっても長さが 4 の倍数でなければ -1 を返す', () => {
      expect(nativeBase64Size('A=')).toBe(-1);
      expect(nativeBase64Size('AA=')).toBe(-1);
      expect(nativeBase64Size('AAA==')).toBe(-1);
    });

    it('長さ 5, 6, 7, 9 は -1 を返す', () => {
      expect(nativeBase64Size('AAAAA')).toBe(-1);
      expect(nativeBase64Size('QUJDRA')).toBe(-1);
      expect(nativeBase64Size('QUJDRA=')).toBe(-1);
      expect(nativeBase64Size('QUJDREVGA')).toBe(-1);
    });
  });

  describe('不正な文字・形式は -1', () => {
    it('Base64URL の - と _ は使えない', () => {
      expect(nativeBase64Size('AB-_')).toBe(-1);
      expect(nativeBase64Size('AB--')).toBe(-1);
      expect(nativeBase64Size('AB__')).toBe(-1);
      expect(nativeBase64Size('QUJDRA-_')).toBe(-1);
    });

    it('空白・改行・タブを含むと -1 を返す', () => {
      expect(nativeBase64Size('    ')).toBe(-1);
      expect(nativeBase64Size('QU D')).toBe(-1);
      expect(nativeBase64Size('QUJD ')).toBe(-1);
      expect(nativeBase64Size(' QUJD')).toBe(-1);
      expect(nativeBase64Size('QUJD\nAAA')).toBe(-1);
      expect(nativeBase64Size('QUJD\tAAA')).toBe(-1);
      expect(nativeBase64Size('AA==\n')).toBe(-1);
    });

    it('記号や句読点を含むと -1 を返す', () => {
      expect(nativeBase64Size('QUJ!')).toBe(-1);
      expect(nativeBase64Size('QUJ?')).toBe(-1);
      expect(nativeBase64Size('QUJ.')).toBe(-1);
      expect(nativeBase64Size('QUJ,')).toBe(-1);
      expect(nativeBase64Size('QUJ:')).toBe(-1);
      expect(nativeBase64Size('****')).toBe(-1);
    });

    it('padding の位置や数が不正だと -1 を返す', () => {
      expect(nativeBase64Size('====')).toBe(-1);
      expect(nativeBase64Size('A===')).toBe(-1);
      expect(nativeBase64Size('AA=A')).toBe(-1);
      expect(nativeBase64Size('=AAA')).toBe(-1);
      expect(nativeBase64Size('AAA=AAAA')).toBe(-1);
      expect(nativeBase64Size('AA==AA==')).toBe(-1);
      expect(nativeBase64Size('AAAA====')).toBe(-1);
      expect(nativeBase64Size('QUJDRA=A')).toBe(-1);
    });

    it('末尾以外の = は -1 を返す', () => {
      expect(nativeBase64Size('=')).toBe(-1);
      expect(nativeBase64Size('==')).toBe(-1);
      expect(nativeBase64Size('===')).toBe(-1);
    });
  });

  describe('全角文字・日本語・絵文字は -1', () => {
    it('全角英数字は -1 を返す', () => {
      expect(nativeBase64Size('ＡＡＡＡ')).toBe(-1);
      expect(nativeBase64Size('ＱＵＪＥ')).toBe(-1);
      expect(nativeBase64Size('１２３４')).toBe(-1);
      expect(nativeBase64Size('ＡAＡA')).toBe(-1);
    });

    it('日本語を含むと -1 を返す', () => {
      expect(nativeBase64Size('ああああ')).toBe(-1);
      expect(nativeBase64Size('テストデタ')).toBe(-1);
      expect(nativeBase64Size('QUJあ')).toBe(-1);
    });

    it('絵文字を含むと -1 を返す', () => {
      expect(nativeBase64Size('😀😀')).toBe(-1);
      expect(nativeBase64Size('😀😀😀😀')).toBe(-1);
      expect(nativeBase64Size('QUJ😀')).toBe(-1);
      expect(nativeBase64Size('🎵🎵🎵🎵')).toBe(-1);
    });

    it('全角の巨大な文字列も -1 を返す', () => {
      expect(nativeBase64Size('あ'.repeat(65536))).toBe(-1);
      expect(nativeBase64Size('Ａ'.repeat(100))).toBe(-1);
    });
  });

  describe('string でない入力は -1', () => {
    it('null / undefined は -1 を返す', () => {
      expect(nativeBase64Size(null)).toBe(-1);
      expect(nativeBase64Size(undefined)).toBe(-1);
      expect(nativeBase64Size()).toBe(-1);
    });

    it('数値は -1 を返す', () => {
      expect(nativeBase64Size(0)).toBe(-1);
      expect(nativeBase64Size(3)).toBe(-1);
      expect(nativeBase64Size(1234)).toBe(-1);
      expect(nativeBase64Size(-1)).toBe(-1);
      expect(nativeBase64Size(NaN)).toBe(-1);
      expect(nativeBase64Size(Infinity)).toBe(-1);
      expect(nativeBase64Size(-Infinity)).toBe(-1);
      expect(nativeBase64Size(1.5)).toBe(-1);
    });

    it('boolean は -1 を返す', () => {
      expect(nativeBase64Size(true)).toBe(-1);
      expect(nativeBase64Size(false)).toBe(-1);
    });

    it('オブジェクト・配列は -1 を返す', () => {
      expect(nativeBase64Size({})).toBe(-1);
      expect(nativeBase64Size({ value: 'QUJD' })).toBe(-1);
      expect(nativeBase64Size([])).toBe(-1);
      expect(nativeBase64Size(['QUJD'])).toBe(-1);
      expect(nativeBase64Size(['A', 'A', 'A', 'A'])).toBe(-1);
    });

    it('String オブジェクトは typeof が object のため -1 を返す', () => {
      expect(nativeBase64Size(new String('AAAA'))).toBe(-1);
      expect(nativeBase64Size(new String(''))).toBe(-1);
    });

    it('関数・Symbol・BigInt は -1 を返す', () => {
      expect(nativeBase64Size(() => 'QUJD')).toBe(-1);
      expect(nativeBase64Size(Symbol('QUJD'))).toBe(-1);
      expect(nativeBase64Size(1234n)).toBe(-1);
    });
  });
});
