import { describe, it, expect } from 'vitest';
import { ytSuperChatTierColor, ytSuperChatFromRowText } from './ytSuperChatTier.js';

describe('ytSuperChatTierColor', () => {
  describe('境界値', () => {
    it('0 は最下位ティア', () => {
      expect(ytSuperChatTierColor(0)).toBe('#1e88e5');
    });
    it('1 は最下位ティア', () => {
      expect(ytSuperChatTierColor(1)).toBe('#1e88e5');
    });
    it('199 は #1e88e5、200 は #00e5ff', () => {
      expect(ytSuperChatTierColor(199)).toBe('#1e88e5');
      expect(ytSuperChatTierColor(200)).toBe('#00e5ff');
    });
    it('499 は #00e5ff、500 は #1de9b6', () => {
      expect(ytSuperChatTierColor(499)).toBe('#00e5ff');
      expect(ytSuperChatTierColor(500)).toBe('#1de9b6');
    });
    it('999 は #1de9b6、1000 は #ffca28', () => {
      expect(ytSuperChatTierColor(999)).toBe('#1de9b6');
      expect(ytSuperChatTierColor(1000)).toBe('#ffca28');
    });
    it('1999 は #ffca28、2000 は #f57c00', () => {
      expect(ytSuperChatTierColor(1999)).toBe('#ffca28');
      expect(ytSuperChatTierColor(2000)).toBe('#f57c00');
    });
    it('4999 は #f57c00、5000 は #e91e63', () => {
      expect(ytSuperChatTierColor(4999)).toBe('#f57c00');
      expect(ytSuperChatTierColor(5000)).toBe('#e91e63');
    });
    it('9999 は #e91e63、10000 は #e62117', () => {
      expect(ytSuperChatTierColor(9999)).toBe('#e91e63');
      expect(ytSuperChatTierColor(10000)).toBe('#e62117');
    });
    it('10001 以上も最上位ティア', () => {
      expect(ytSuperChatTierColor(10001)).toBe('#e62117');
      expect(ytSuperChatTierColor(50000)).toBe('#e62117');
    });
  });

  describe('小数', () => {
    it('199.9 は下のティア、200.0 は上のティア', () => {
      expect(ytSuperChatTierColor(199.9)).toBe('#1e88e5');
      expect(ytSuperChatTierColor(200.0)).toBe('#00e5ff');
    });
    it('499.99 は #00e5ff、500.5 は #1de9b6', () => {
      expect(ytSuperChatTierColor(499.99)).toBe('#00e5ff');
      expect(ytSuperChatTierColor(500.5)).toBe('#1de9b6');
    });
    it('9999.99 は #e91e63', () => {
      expect(ytSuperChatTierColor(9999.99)).toBe('#e91e63');
    });
    it('0.5 は正数なので 0 扱いではなく最下位ティア', () => {
      expect(ytSuperChatTierColor(0.5)).toBe('#1e88e5');
    });
  });

  describe('負数・ゼロ・非有限', () => {
    it('負数は 0 扱いで最下位ティア', () => {
      expect(ytSuperChatTierColor(-1)).toBe('#1e88e5');
      expect(ytSuperChatTierColor(-200)).toBe('#1e88e5');
      expect(ytSuperChatTierColor(-10000)).toBe('#1e88e5');
    });
    it('NaN は最下位ティア', () => {
      expect(ytSuperChatTierColor(NaN)).toBe('#1e88e5');
    });
    it('Infinity / -Infinity は有限でないため最下位ティア', () => {
      expect(ytSuperChatTierColor(Infinity)).toBe('#1e88e5');
      expect(ytSuperChatTierColor(-Infinity)).toBe('#1e88e5');
    });
  });

  describe('null / undefined / 空文字 / 非数値', () => {
    it('null は最下位ティア', () => {
      expect(ytSuperChatTierColor(null)).toBe('#1e88e5');
    });
    it('undefined は最下位ティア', () => {
      expect(ytSuperChatTierColor(undefined)).toBe('#1e88e5');
    });
    it('引数なしは最下位ティア', () => {
      expect(ytSuperChatTierColor()).toBe('#1e88e5');
    });
    it('空文字は最下位ティア', () => {
      expect(ytSuperChatTierColor('')).toBe('#1e88e5');
      expect(ytSuperChatTierColor('   ')).toBe('#1e88e5');
    });
    it('数値化できない文字列は最下位ティア', () => {
      expect(ytSuperChatTierColor('abc')).toBe('#1e88e5');
      expect(ytSuperChatTierColor('テスト')).toBe('#1e88e5');
      expect(ytSuperChatTierColor('🎉')).toBe('#1e88e5');
    });
    it('オブジェクトや配列の一部は Number 変換に従う', () => {
      expect(ytSuperChatTierColor({})).toBe('#1e88e5');
      expect(ytSuperChatTierColor([])).toBe('#1e88e5');
      expect(ytSuperChatTierColor([500])).toBe('#1de9b6');
      expect(ytSuperChatTierColor([200, 300])).toBe('#1e88e5');
    });
    it('boolean は Number 変換に従う', () => {
      expect(ytSuperChatTierColor(true)).toBe('#1e88e5');
      expect(ytSuperChatTierColor(false)).toBe('#1e88e5');
    });
  });

  describe('文字列の金額', () => {
    it('数字文字列は数値として判定する', () => {
      expect(ytSuperChatTierColor('0')).toBe('#1e88e5');
      expect(ytSuperChatTierColor('199')).toBe('#1e88e5');
      expect(ytSuperChatTierColor('200')).toBe('#00e5ff');
      expect(ytSuperChatTierColor('500')).toBe('#1de9b6');
      expect(ytSuperChatTierColor('10000')).toBe('#e62117');
    });
    it('前後に空白がある数字文字列も数値として判定する', () => {
      expect(ytSuperChatTierColor(' 500 ')).toBe('#1de9b6');
    });
    it('カンマ付き文字列は Number で NaN になるため最下位ティア', () => {
      expect(ytSuperChatTierColor('1,000')).toBe('#1e88e5');
      expect(ytSuperChatTierColor('10,000')).toBe('#1e88e5');
    });
    it('通貨記号付き文字列は NaN になるため最下位ティア', () => {
      expect(ytSuperChatTierColor('¥1000')).toBe('#1e88e5');
      expect(ytSuperChatTierColor('￥1000')).toBe('#1e88e5');
      expect(ytSuperChatTierColor('1000円')).toBe('#1e88e5');
    });
    it('全角数字文字列は NaN になるため最下位ティア', () => {
      expect(ytSuperChatTierColor('１０００')).toBe('#1e88e5');
      expect(ytSuperChatTierColor('２００')).toBe('#1e88e5');
    });
    it('指数表記文字列は数値として判定する', () => {
      expect(ytSuperChatTierColor('1e4')).toBe('#e62117');
      expect(ytSuperChatTierColor('2e2')).toBe('#00e5ff');
    });
  });

  describe('巨大な値', () => {
    it('非常に大きな数値は最上位ティア', () => {
      expect(ytSuperChatTierColor(1000000)).toBe('#e62117');
      expect(ytSuperChatTierColor(999999999999)).toBe('#e62117');
      expect(ytSuperChatTierColor(Number.MAX_SAFE_INTEGER)).toBe('#e62117');
      expect(ytSuperChatTierColor(1e100)).toBe('#e62117');
    });
  });
});

describe('ytSuperChatFromRowText', () => {
  describe('スーパーチャットでない行は null', () => {
    it('通常の行は null', () => {
      expect(ytSuperChatFromRowText('テストユーザーA コメント本文 100pt')).toBeNull();
      expect(ytSuperChatFromRowText('通常コメント ¥500')).toBeNull();
      expect(ytSuperChatFromRowText('hello world')).toBeNull();
    });
    it('空文字・null・undefined・falsy は null', () => {
      expect(ytSuperChatFromRowText('')).toBeNull();
      expect(ytSuperChatFromRowText(null)).toBeNull();
      expect(ytSuperChatFromRowText(undefined)).toBeNull();
      expect(ytSuperChatFromRowText()).toBeNull();
      expect(ytSuperChatFromRowText(0)).toBeNull();
      expect(ytSuperChatFromRowText(false)).toBeNull();
    });
    it('数値・オブジェクトは文字列化してもキーワードがなければ null', () => {
      expect(ytSuperChatFromRowText(123)).toBeNull();
      expect(ytSuperChatFromRowText(10000)).toBeNull();
      expect(ytSuperChatFromRowText({})).toBeNull();
      expect(ytSuperChatFromRowText([])).toBeNull();
    });
    it('キーワードが離れている場合は null', () => {
      expect(ytSuperChatFromRowText('スーパー チャット 100pt')).toBeNull();
      expect(ytSuperChatFromRowText('スーパーチャツト 100pt')).toBeNull();
      expect(ytSuperChatFromRowText('Super Chat 100pt')).toBeNull();
    });
    it('絵文字だけの行は null', () => {
      expect(ytSuperChatFromRowText('🎉🎉🎉 100pt')).toBeNull();
    });
  });

  describe('pt 形式', () => {
    it('基本の pt を読む', () => {
      expect(ytSuperChatFromRowText('スーパーチャット 100pt')).toEqual({ yen: 100 });
      expect(ytSuperChatFromRowText('スーパーチャット 1pt')).toEqual({ yen: 1 });
      expect(ytSuperChatFromRowText('スーパーチャット 0pt')).toEqual({ yen: 0 });
    });
    it('文中にキーワードと pt がある行を読む', () => {
      expect(ytSuperChatFromRowText('テストユーザーA スーパーチャット 250pt 応援メッセージ')).toEqual({ yen: 250 });
    });
    it('カンマ付き pt を読む', () => {
      expect(ytSuperChatFromRowText('スーパーチャット 1,000pt')).toEqual({ yen: 1000 });
      expect(ytSuperChatFromRowText('スーパーチャット 10,000pt')).toEqual({ yen: 10000 });
      expect(ytSuperChatFromRowText('スーパーチャット 1,234,567pt')).toEqual({ yen: 1234567 });
    });
    it('数字と pt の間の空白を許容する', () => {
      expect(ytSuperChatFromRowText('スーパーチャット 1,000 pt')).toEqual({ yen: 1000 });
      expect(ytSuperChatFromRowText('スーパーチャット 500  pt')).toEqual({ yen: 500 });
    });
    it('最初の pt が優先される', () => {
      expect(ytSuperChatFromRowText('スーパーチャット 100pt 9999pt')).toEqual({ yen: 100 });
    });
    it('巨大な pt を読む', () => {
      expect(ytSuperChatFromRowText('スーパーチャット 999999999999pt')).toEqual({ yen: 999999999999 });
      expect(ytSuperChatFromRowText('スーパーチャット 1,000,000,000pt')).toEqual({ yen: 1000000000 });
    });
    it('マイナス記号は数字に含まれず絶対値部分を読む', () => {
      expect(ytSuperChatFromRowText('スーパーチャット -100pt')).toEqual({ yen: 100 });
    });
    it('小数 pt は pt 直前の整数部分だけを読む', () => {
      expect(ytSuperChatFromRowText('スーパーチャット 100.5pt')).toEqual({ yen: 5 });
    });
    it('カンマだけの pt は 0', () => {
      expect(ytSuperChatFromRowText('スーパーチャット ,,,pt')).toEqual({ yen: 0 });
    });
    it('不規則なカンマ pt はカンマ除去後の数値', () => {
      expect(ytSuperChatFromRowText('スーパーチャット 1,2,3pt')).toEqual({ yen: 123 });
    });
    it('大文字 PT は pt として読まない', () => {
      expect(ytSuperChatFromRowText('スーパーチャット 100PT')).toEqual({ yen: 0 });
      expect(ytSuperChatFromRowText('スーパーチャット 100Pt')).toEqual({ yen: 0 });
    });
  });

  describe('円形式', () => {
    it('半角 ¥ を読む', () => {
      expect(ytSuperChatFromRowText('スーパーチャット ¥500')).toEqual({ yen: 500 });
      expect(ytSuperChatFromRowText('スーパーチャット ¥100')).toEqual({ yen: 100 });
      expect(ytSuperChatFromRowText('スーパーチャット ¥0')).toEqual({ yen: 0 });
    });
    it('全角 ￥ を読む', () => {
      expect(ytSuperChatFromRowText('スーパーチャット ￥500')).toEqual({ yen: 500 });
      expect(ytSuperChatFromRowText('スーパーチャット ￥10000')).toEqual({ yen: 10000 });
    });
    it('通貨記号の後の空白とカンマを許容する', () => {
      expect(ytSuperChatFromRowText('スーパーチャット ¥ 2,000')).toEqual({ yen: 2000 });
      expect(ytSuperChatFromRowText('スーパーチャット ￥ 2,000')).toEqual({ yen: 2000 });
      expect(ytSuperChatFromRowText('スーパーチャット ¥1,000')).toEqual({ yen: 1000 });
      expect(ytSuperChatFromRowText('スーパーチャット ￥10,000')).toEqual({ yen: 10000 });
    });
    it('小数金額は整数部分だけを読む', () => {
      expect(ytSuperChatFromRowText('スーパーチャット ¥100.5')).toEqual({ yen: 100 });
    });
    it('巨大な円金額を読む', () => {
      expect(ytSuperChatFromRowText('スーパーチャット ¥999,999,999')).toEqual({ yen: 999999999 });
    });
  });

  describe('pt と円の両方がある行は pt 優先', () => {
    it('円が先、pt が後でも pt を返す', () => {
      expect(ytSuperChatFromRowText('スーパーチャット ¥9999 100pt')).toEqual({ yen: 100 });
    });
    it('pt が先、円が後でも pt を返す', () => {
      expect(ytSuperChatFromRowText('スーパーチャット 200pt ¥500')).toEqual({ yen: 200 });
    });
    it('全角 ￥ と pt でも pt を返す', () => {
      expect(ytSuperChatFromRowText('スーパーチャット ￥5,000 300pt')).toEqual({ yen: 300 });
    });
  });

  describe('金額がない・読めない場合もキーワードがあれば yen: 0', () => {
    it('キーワードだけの行は yen: 0', () => {
      expect(ytSuperChatFromRowText('スーパーチャット')).toEqual({ yen: 0 });
      expect(ytSuperChatFromRowText('スーパーステッカー')).toEqual({ yen: 0 });
    });
    it('金額のない行は yen: 0', () => {
      expect(ytSuperChatFromRowText('スーパーチャット 応援メッセージ')).toEqual({ yen: 0 });
      expect(ytSuperChatFromRowText('スーパーチャット pt')).toEqual({ yen: 0 });
      expect(ytSuperChatFromRowText('スーパーチャット ¥')).toEqual({ yen: 0 });
      expect(ytSuperChatFromRowText('スーパーチャット ￥')).toEqual({ yen: 0 });
    });
    it('金額が文字の場合は yen: 0', () => {
      expect(ytSuperChatFromRowText('スーパーチャット ¥abc')).toEqual({ yen: 0 });
      expect(ytSuperChatFromRowText('スーパーチャット abcpt')).toEqual({ yen: 0 });
    });
    it('単位のない数字だけでは金額として読まない', () => {
      expect(ytSuperChatFromRowText('スーパーチャット 500')).toEqual({ yen: 0 });
      expect(ytSuperChatFromRowText('スーパーチャット 500円')).toEqual({ yen: 0 });
    });
  });

  describe('スーパーステッカー', () => {
    it('pt 形式のステッカーを読む', () => {
      expect(ytSuperChatFromRowText('スーパーステッカー 500pt')).toEqual({ yen: 500 });
      expect(ytSuperChatFromRowText('スーパーステッカー 1,000pt')).toEqual({ yen: 1000 });
    });
    it('円形式のステッカーを読む', () => {
      expect(ytSuperChatFromRowText('スーパーステッカー ¥1,500')).toEqual({ yen: 1500 });
      expect(ytSuperChatFromRowText('スーパーステッカー ￥1,500')).toEqual({ yen: 1500 });
    });
    it('ステッカーでも pt 優先', () => {
      expect(ytSuperChatFromRowText('スーパーステッカー ¥9999 400pt')).toEqual({ yen: 400 });
    });
  });

  describe('全角文字・絵文字・特殊な入力', () => {
    it('全角数字の pt は読めず yen: 0', () => {
      expect(ytSuperChatFromRowText('スーパーチャット １００pt')).toEqual({ yen: 0 });
    });
    it('全角数字の円金額は読めず yen: 0', () => {
      expect(ytSuperChatFromRowText('スーパーチャット ￥１００')).toEqual({ yen: 0 });
      expect(ytSuperChatFromRowText('スーパーチャット ¥１００')).toEqual({ yen: 0 });
    });
    it('全角スペースを挟んでも pt を読む', () => {
      expect(ytSuperChatFromRowText('スーパーチャット　300pt')).toEqual({ yen: 300 });
    });
    it('絵文字を含む行でも金額を読む', () => {
      expect(ytSuperChatFromRowText('スーパーチャット 🎉 300pt')).toEqual({ yen: 300 });
      expect(ytSuperChatFromRowText('🎉 スーパーチャット ¥500 🎉')).toEqual({ yen: 500 });
      expect(ytSuperChatFromRowText('スーパーステッカー ✨ 200pt')).toEqual({ yen: 200 });
    });
    it('改行・タブを含む行でも金額を読む', () => {
      expect(ytSuperChatFromRowText('スーパーチャット\n500pt')).toEqual({ yen: 500 });
      expect(ytSuperChatFromRowText('スーパーチャット\t¥500')).toEqual({ yen: 500 });
    });
    it('長い行でも金額を読む', () => {
      const longText = 'テストコメント '.repeat(100);
      expect(ytSuperChatFromRowText(`スーパーチャット 700pt ${longText}`)).toEqual({ yen: 700 });
    });
  });

  describe('境界値の金額', () => {
    it('ティア境界の pt をそのまま返す', () => {
      expect(ytSuperChatFromRowText('スーパーチャット 199pt')).toEqual({ yen: 199 });
      expect(ytSuperChatFromRowText('スーパーチャット 200pt')).toEqual({ yen: 200 });
      expect(ytSuperChatFromRowText('スーパーチャット 499pt')).toEqual({ yen: 499 });
      expect(ytSuperChatFromRowText('スーパーチャット 500pt')).toEqual({ yen: 500 });
      expect(ytSuperChatFromRowText('スーパーチャット 9,999pt')).toEqual({ yen: 9999 });
      expect(ytSuperChatFromRowText('スーパーチャット 10,000pt')).toEqual({ yen: 10000 });
    });
    it('ティア境界の円金額をそのまま返す', () => {
      expect(ytSuperChatFromRowText('スーパーチャット ¥199')).toEqual({ yen: 199 });
      expect(ytSuperChatFromRowText('スーパーチャット ¥200')).toEqual({ yen: 200 });
      expect(ytSuperChatFromRowText('スーパーチャット ￥10,000')).toEqual({ yen: 10000 });
    });
  });
});