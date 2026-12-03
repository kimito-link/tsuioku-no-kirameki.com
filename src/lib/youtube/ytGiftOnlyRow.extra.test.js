import { describe, it, expect } from 'vitest';
import { isYtGiftOnlyCommentRow } from './ytGiftOnlyRow.js';

const base = (overrides = {}) => ({
  ytKind: 'superchat',
  ytPlatform: 'test-platform',
  ytGiftName: '星屑ギフト',
  text: '星屑ギフト',
  ...overrides,
});

describe('isYtGiftOnlyCommentRow', () => {
  describe('ギフト名だけの行は true', () => {
    it('text がギフト名と完全一致する', () => {
      expect(isYtGiftOnlyCommentRow(base())).toBe(true);
    });

    it('text の前後の半角空白は trim される', () => {
      expect(isYtGiftOnlyCommentRow(base({ text: '  星屑ギフト  ' }))).toBe(true);
    });

    it('text の前後のタブ・改行は trim される', () => {
      expect(isYtGiftOnlyCommentRow(base({ text: '\t\r\n星屑ギフト\n' }))).toBe(true);
    });

    it('text の前後の全角空白は trim される', () => {
      expect(isYtGiftOnlyCommentRow(base({ text: '　星屑ギフト　' }))).toBe(true);
    });

    it('ギフト名の前後の空白は trim される', () => {
      expect(
        isYtGiftOnlyCommentRow(base({ ytGiftName: '  星屑ギフト  ', text: '星屑ギフト' })),
      ).toBe(true);
    });

    it('ギフト名の前後の全角空白は trim される', () => {
      expect(
        isYtGiftOnlyCommentRow(base({ ytGiftName: '　星屑ギフト　', text: '星屑ギフト' })),
      ).toBe(true);
    });

    it('ギフト名の途中の空白は保持され、一致すれば true', () => {
      expect(
        isYtGiftOnlyCommentRow(base({ ytGiftName: '星屑 ギフト', text: '星屑 ギフト' })),
      ).toBe(true);
    });
  });

  describe('「名前 ×数字」の行は true', () => {
    it.each([
      ['空白なし', '星屑ギフト×3'],
      ['× の前に空白', '星屑ギフト ×3'],
      ['× の後ろに空白', '星屑ギフト× 3'],
      ['× の前後に空白', '星屑ギフト × 3'],
      ['× の前後に複数の空白', '星屑ギフト  ×  12'],
      ['× の前後にタブ', '星屑ギフト\t×\t42'],
      ['× の前後に改行', '星屑ギフト\n×\n8'],
      ['× の前後に全角空白', '星屑ギフト　×　7'],
      ['個数 0', '星屑ギフト×0'],
      ['個数 1', '星屑ギフト×1'],
      ['個数 9', '星屑ギフト×9'],
      ['個数 10', '星屑ギフト×10'],
      ['先行ゼロあり', '星屑ギフト×003'],
      ['末尾の空白は trim される', '星屑ギフト×3 '],
      ['末尾の改行は trim される', '星屑ギフト×3\n'],
    ])('%s: %s', (_label, text) => {
      expect(isYtGiftOnlyCommentRow(base({ text }))).toBe(true);
    });

    it('巨大な個数でも true', () => {
      expect(
        isYtGiftOnlyCommentRow(base({ text: '星屑ギフト×99999999999999999999999999' })),
      ).toBe(true);
    });
  });

  describe('× の後ろが数字だけではない行は false', () => {
    it.each([
      ['× だけ', '星屑ギフト×'],
      ['× と空白だけ（trim 後は × だけ）', '星屑ギフト× '],
      ['文字', '星屑ギフト×a'],
      ['数字の後ろに文字', '星屑ギフト×3a'],
      ['数字の後ろに単位', '星屑ギフト×3個'],
      ['小数', '星屑ギフト×3.5'],
      ['マイナス', '星屑ギフト×-3'],
      ['プラス', '星屑ギフト×+3'],
      ['数字の途中に空白', '星屑ギフト×3 4'],
      ['全角数字', '星屑ギフト×３'],
      ['全角数字の混在', '星屑ギフト×3４'],
      ['アラビア・インド数字', '星屑ギフト×٣'],
      ['ASCII の x', '星屑ギフトx3'],
      ['ASCII の X', '星屑ギフトX3'],
      ['全角の Ｘ', '星屑ギフトＸ3'],
      ['× ではない記号 ✕', '星屑ギフト✕3'],
      ['× が 2 つ', '星屑ギフト××3'],
      ['×数字 が 2 組', '星屑ギフト×3×2'],
      ['×数字 の後ろに言葉', '星屑ギフト×3 ありがとう'],
    ])('%s: %s', (_label, text) => {
      expect(isYtGiftOnlyCommentRow(base({ text }))).toBe(false);
    });
  });

  describe('ギフト名だけではない text は false', () => {
    it.each([
      ['言葉が添えてある', '星屑ギフト ありがとう'],
      ['言葉だけ', 'ありがとう'],
      ['ギフト名の後ろに別の文字', '星屑ギフトA'],
      ['ギフト名の後ろに絵文字', '星屑ギフト🎁'],
      ['ギフト名より短い', '星屑ギフ'],
      ['ギフト名の途中が違う', '星屑ギフト改'],
      ['ギフト名の途中の空白が無い', '星屑ギフト'],
      ['空文字', ''],
      ['空白だけ', '   '],
      ['全角空白だけ', '　'],
    ])('%s: %s', (_label, text) => {
      const ytGiftName = _label === 'ギフト名の途中の空白が無い' ? '星屑 ギフト' : '星屑ギフト';
      expect(isYtGiftOnlyCommentRow(base({ ytGiftName, text }))).toBe(false);
    });

    it('text が無い行は false', () => {
      expect(isYtGiftOnlyCommentRow(base({ text: undefined }))).toBe(false);
      expect(isYtGiftOnlyCommentRow(base({ text: null }))).toBe(false);
      // eslint-disable-next-line no-unused-vars
      const { text: _removed, ...rest } = base();
      expect(isYtGiftOnlyCommentRow(rest)).toBe(false);
    });

    it('大文字小文字が違うと false', () => {
      expect(
        isYtGiftOnlyCommentRow(base({ ytGiftName: 'GiftA', text: 'gifta' })),
      ).toBe(false);
      expect(
        isYtGiftOnlyCommentRow(base({ ytGiftName: 'GiftA', text: 'GIFTA×3' })),
      ).toBe(false);
      expect(
        isYtGiftOnlyCommentRow(base({ ytGiftName: 'GiftA', text: 'GiftA' })),
      ).toBe(true);
      expect(
        isYtGiftOnlyCommentRow(base({ ytGiftName: 'GiftA', text: 'GiftA×3' })),
      ).toBe(true);
    });
  });

  describe('ytKind が superchat 以外は false', () => {
    it.each([
      ['空文字', ''],
      ['別の種類', 'gift'],
      ['似た文字列', 'super-chat'],
      ['大文字混在', 'Superchat'],
      ['全部大文字', 'SUPERCHAT'],
      ['前に空白', ' superchat'],
      ['後ろに空白', 'superchat '],
      ['後ろに改行', 'superchat\n'],
    ])('%s: %s', (_label, ytKind) => {
      expect(isYtGiftOnlyCommentRow(base({ ytKind }))).toBe(false);
    });

    it.each([
      ['undefined', undefined],
      ['null', null],
      ['0', 0],
      ['false', false],
      ['数値', 123],
    ])('ytKind が %s のときは false', (_label, ytKind) => {
      expect(isYtGiftOnlyCommentRow(base({ ytKind }))).toBe(false);
    });

    it('ytKind が無い行は false', () => {
      // eslint-disable-next-line no-unused-vars
      const { ytKind: _removed, ...rest } = base();
      expect(isYtGiftOnlyCommentRow(rest)).toBe(false);
    });
  });

  describe('ytPlatform が無い行は false', () => {
    it.each([
      ['undefined', undefined],
      ['null', null],
      ['空文字', ''],
      ['0', 0],
      ['false', false],
      ['NaN', NaN],
    ])('ytPlatform が %s のときは false', (_label, ytPlatform) => {
      expect(isYtGiftOnlyCommentRow(base({ ytPlatform }))).toBe(false);
    });

    it('ytPlatform が無い行は false', () => {
      // eslint-disable-next-line no-unused-vars
      const { ytPlatform: _removed, ...rest } = base();
      expect(isYtGiftOnlyCommentRow(rest)).toBe(false);
    });

    it.each([
      ['通常の文字列', 'test-platform'],
      ['空白 1 文字（truthy）', ' '],
      ['数値 1（truthy）', 1],
      ['true（truthy）', true],
    ])('ytPlatform が %s のときは他の条件を満たせば true', (_label, ytPlatform) => {
      expect(isYtGiftOnlyCommentRow(base({ ytPlatform }))).toBe(true);
    });
  });

  describe('ギフト名が空白だけ・無い行は false', () => {
    it.each([
      ['空文字', ''],
      ['半角空白だけ', '   '],
      ['タブ・改行だけ', '\t\r\n'],
      ['全角空白だけ', '　　'],
      ['undefined', undefined],
      ['null', null],
      ['0', 0],
      ['false', false],
    ])('ytGiftName が %s のときは text が一致しても false', (_label, ytGiftName) => {
      expect(isYtGiftOnlyCommentRow(base({ ytGiftName, text: '' }))).toBe(false);
      expect(isYtGiftOnlyCommentRow(base({ ytGiftName, text: '星屑ギフト' }))).toBe(false);
    });

    it('ytGiftName が無い行は false', () => {
      // eslint-disable-next-line no-unused-vars
      const { ytGiftName: _removed, ...rest } = base();
      expect(isYtGiftOnlyCommentRow(rest)).toBe(false);
    });
  });

  describe('入力そのものが異常な場合は false', () => {
    it.each([
      ['null', null],
      ['undefined', undefined],
      ['空文字', ''],
      ['文字列', 'superchat'],
      ['0', 0],
      ['数値', 123],
      ['true', true],
      ['false', false],
      ['NaN', NaN],
      ['関数', () => {}],
      ['Symbol', Symbol('test')],
      ['配列', []],
      ['空オブジェクト', {}],
    ])('%s は false', (_label, c) => {
      expect(isYtGiftOnlyCommentRow(c)).toBe(false);
    });

    it('プロトタイプの無いオブジェクトでも通常どおり判定する', () => {
      const c = Object.create(null);
      c.ytKind = 'superchat';
      c.ytPlatform = 'test-platform';
      c.ytGiftName = '星屑ギフト';
      c.text = '星屑ギフト×2';
      expect(isYtGiftOnlyCommentRow(c)).toBe(true);
    });

    it('余分なプロパティがあっても判定に影響しない', () => {
      expect(
        isYtGiftOnlyCommentRow(base({ extra: 'dummy', count: 999, nested: { a: 1 } })),
      ).toBe(true);
    });
  });

  describe('文字列以外は String 化されて判定される', () => {
    it('ytGiftName が数値で text がその文字列表現なら true', () => {
      expect(isYtGiftOnlyCommentRow(base({ ytGiftName: 123, text: '123' }))).toBe(true);
      expect(isYtGiftOnlyCommentRow(base({ ytGiftName: 123, text: '123×2' }))).toBe(true);
    });

    it('text が数値でギフト名の文字列表現と一致すれば true', () => {
      expect(isYtGiftOnlyCommentRow(base({ ytGiftName: '123', text: 123 }))).toBe(true);
    });

    it('ytGiftName が true で text が "true" なら true', () => {
      expect(isYtGiftOnlyCommentRow(base({ ytGiftName: true, text: 'true' }))).toBe(true);
    });

    it('text が 0 のときは空文字扱いになり false', () => {
      expect(isYtGiftOnlyCommentRow(base({ ytGiftName: '0', text: 0 }))).toBe(false);
    });

    it('ytKind が配列 ["superchat"] のときは String 化で "superchat" になり true', () => {
      expect(isYtGiftOnlyCommentRow(base({ ytKind: ['superchat'] }))).toBe(true);
    });

    it('ytKind が toString で "superchat" を返すオブジェクトなら true', () => {
      expect(
        isYtGiftOnlyCommentRow(base({ ytKind: { toString: () => 'superchat' } })),
      ).toBe(true);
    });

    it('ytGiftName が配列なら String 化した文字列で判定する', () => {
      expect(
        isYtGiftOnlyCommentRow(base({ ytGiftName: ['星屑ギフト'], text: '星屑ギフト' })),
      ).toBe(true);
    });

    it('text が配列なら String 化した文字列で判定する', () => {
      expect(
        isYtGiftOnlyCommentRow(base({ text: ['星屑ギフト'] })),
      ).toBe(true);
    });
  });

  describe('全角文字・絵文字', () => {
    it('全角文字だけのギフト名でも一致すれば true', () => {
      expect(
        isYtGiftOnlyCommentRow(base({ ytGiftName: 'ギフトＡＢＣ１２３', text: 'ギフトＡＢＣ１２３' })),
      ).toBe(true);
      expect(
        isYtGiftOnlyCommentRow(
          base({ ytGiftName: 'ギフトＡＢＣ１２３', text: 'ギフトＡＢＣ１２３×4' }),
        ),
      ).toBe(true);
    });

    it('半角カタカナのギフト名でも一致すれば true', () => {
      expect(
        isYtGiftOnlyCommentRow(base({ ytGiftName: 'ｷﾞﾌﾄ', text: 'ｷﾞﾌﾄ×2' })),
      ).toBe(true);
    });

    it('絵文字を含むギフト名でも一致すれば true', () => {
      expect(
        isYtGiftOnlyCommentRow(base({ ytGiftName: '🎁🌟ギフト', text: '🎁🌟ギフト' })),
      ).toBe(true);
      expect(
        isYtGiftOnlyCommentRow(base({ ytGiftName: '🎁🌟ギフト', text: '🎁🌟ギフト×5' })),
      ).toBe(true);
    });

    it('絵文字の異体字セレクタが余分に付くと false', () => {
      // '🎁️' は '🎁' + U+FE0F で、slice の残りが正規表現に一致しない
      expect(
        isYtGiftOnlyCommentRow(base({ ytGiftName: '🎁', text: '🎁️' })),
      ).toBe(false);
    });

    it('ギフト名側に異体字セレクタがあり text 側に無いと false', () => {
      expect(
        isYtGiftOnlyCommentRow(base({ ytGiftName: '🎁️', text: '🎁' })),
      ).toBe(false);
    });
  });

  describe('巨大な値', () => {
    it('巨大なギフト名でも一致すれば true', () => {
      const longName = 'あ'.repeat(10000);
      expect(
        isYtGiftOnlyCommentRow(base({ ytGiftName: longName, text: longName })),
      ).toBe(true);
      expect(
        isYtGiftOnlyCommentRow(base({ ytGiftName: longName, text: `${longName}×123` })),
      ).toBe(true);
    });

    it('巨大な個数でも true、末尾に文字があれば false', () => {
      const digits = '9'.repeat(10000);
      expect(
        isYtGiftOnlyCommentRow(base({ text: `星屑ギフト×${digits}` })),
      ).toBe(true);
      expect(
        isYtGiftOnlyCommentRow(base({ text: `星屑ギフト×${digits}a` })),
      ).toBe(false);
    });

    it('巨大な text がギフト名で始まらなければ false', () => {
      expect(
        isYtGiftOnlyCommentRow(base({ text: 'あ'.repeat(10000) })),
      ).toBe(false);
    });
  });
});