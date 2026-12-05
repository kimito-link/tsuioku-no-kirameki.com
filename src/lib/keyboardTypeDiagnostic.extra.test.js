import { describe, it, expect } from 'vitest';
import { classifyKeyboardType, diagnoseKeyboardTypes } from './keyboardTypeDiagnostic.js';

const EMPTY_COUNTS = { emoji: 0, short: 0, long: 0, quiet: 0, balanced: 0 };

describe('classifyKeyboardType', () => {
  describe('null / undefined / 空 / 異常な型', () => {
    it('stats が null なら quiet', () => {
      expect(classifyKeyboardType(null)).toBe('quiet');
    });

    it('stats が undefined なら quiet', () => {
      expect(classifyKeyboardType(undefined)).toBe('quiet');
    });

    it('stats が空オブジェクトなら quiet', () => {
      expect(classifyKeyboardType({})).toBe('quiet');
    });

    it('各フィールドが null なら 0 とみなして quiet', () => {
      expect(classifyKeyboardType({ count: null, totalChars: null, emojiCount: null })).toBe('quiet');
    });

    it('各フィールドが文字列なら number でないので 0 とみなして quiet', () => {
      expect(classifyKeyboardType({ count: '2', totalChars: '10', emojiCount: '3' })).toBe('quiet');
    });

    it('count が真偽値なら number でないので 0 とみなして quiet', () => {
      expect(classifyKeyboardType({ count: true, totalChars: 100, emojiCount: 100 })).toBe('quiet');
    });

    it('count だけ number で totalChars が文字列なら totalChars は 0 になり short', () => {
      expect(classifyKeyboardType({ count: 2, totalChars: '10', emojiCount: undefined })).toBe('short');
    });

    it('emojiCount だけ文字列なら emojiCount は 0 になり、平均 5 で balanced', () => {
      expect(classifyKeyboardType({ count: 2, totalChars: 10, emojiCount: '3' })).toBe('balanced');
    });

    it('count が NaN なら平均も NaN になり、どの閾値にも当てはまらず balanced', () => {
      expect(classifyKeyboardType({ count: NaN, totalChars: 10, emojiCount: 0 })).toBe('balanced');
    });

    it('count が Infinity なら平均は 0 になり short', () => {
      expect(classifyKeyboardType({ count: Infinity, totalChars: 10, emojiCount: 0 })).toBe('short');
    });
  });

  describe('quiet の境界値', () => {
    it('count が 0 なら、絵文字比率が高くても quiet', () => {
      expect(classifyKeyboardType({ count: 0, totalChars: 100, emojiCount: 100 })).toBe('quiet');
    });

    it('count が 1 なら、長文でも絵文字でも quiet', () => {
      expect(classifyKeyboardType({ count: 1, totalChars: 100, emojiCount: 100 })).toBe('quiet');
    });

    it('count が負数なら quiet', () => {
      expect(classifyKeyboardType({ count: -5, totalChars: 100, emojiCount: 0 })).toBe('quiet');
    });

    it('count が 2 になると quiet ではなくなる', () => {
      expect(classifyKeyboardType({ count: 2, totalChars: 10, emojiCount: 0 })).toBe('balanced');
    });
  });

  describe('emoji の境界値', () => {
    it('絵文字比率がちょうど 0.3 なら emoji', () => {
      expect(classifyKeyboardType({ count: 2, totalChars: 10, emojiCount: 3 })).toBe('emoji');
    });

    it('絵文字比率が 0.3 を超えたら emoji', () => {
      expect(classifyKeyboardType({ count: 2, totalChars: 10, emojiCount: 4 })).toBe('emoji');
    });

    it('絵文字比率が 0.3 未満なら emoji ではなく、平均 5 で balanced', () => {
      expect(classifyKeyboardType({ count: 2, totalChars: 10, emojiCount: 2 })).toBe('balanced');
    });

    it('絵文字判定は short より優先される', () => {
      expect(classifyKeyboardType({ count: 2, totalChars: 4, emojiCount: 2 })).toBe('emoji');
    });

    it('絵文字判定は long より優先される', () => {
      expect(classifyKeyboardType({ count: 2, totalChars: 100, emojiCount: 30 })).toBe('emoji');
    });

    it('totalChars が 0 なら emojiCount が大きくても emoji にならず short', () => {
      expect(classifyKeyboardType({ count: 2, totalChars: 0, emojiCount: 10 })).toBe('short');
    });

    it('emojiCount が負数なら比率は負になり emoji にならない', () => {
      expect(classifyKeyboardType({ count: 2, totalChars: 10, emojiCount: -3 })).toBe('balanced');
    });
  });

  describe('short / balanced / long の境界値', () => {
    it('平均が 4.99 なら short', () => {
      expect(classifyKeyboardType({ count: 100, totalChars: 499, emojiCount: 0 })).toBe('short');
    });

    it('平均がちょうど 5 なら short ではなく balanced', () => {
      expect(classifyKeyboardType({ count: 2, totalChars: 10, emojiCount: 0 })).toBe('balanced');
    });

    it('平均が 24.99 なら balanced', () => {
      expect(classifyKeyboardType({ count: 100, totalChars: 2499, emojiCount: 0 })).toBe('balanced');
    });

    it('平均がちょうど 25 なら long', () => {
      expect(classifyKeyboardType({ count: 2, totalChars: 50, emojiCount: 0 })).toBe('long');
    });

    it('平均が 25 を超えたら long', () => {
      expect(classifyKeyboardType({ count: 2, totalChars: 51, emojiCount: 0 })).toBe('long');
    });

    it('totalChars が 0 で count が 2 以上なら平均 0 で short', () => {
      expect(classifyKeyboardType({ count: 2, totalChars: 0, emojiCount: 0 })).toBe('short');
    });

    it('totalChars が負数なら平均も負になり short', () => {
      expect(classifyKeyboardType({ count: 2, totalChars: -10, emojiCount: 0 })).toBe('short');
    });
  });

  describe('巨大な値', () => {
    it('totalChars が巨大で平均も巨大なら long', () => {
      expect(classifyKeyboardType({ count: 2, totalChars: 1_000_000, emojiCount: 0 })).toBe('long');
    });

    it('count も totalChars も巨大で平均が 1 なら short', () => {
      expect(classifyKeyboardType({ count: 1_000_000, totalChars: 1_000_000, emojiCount: 0 })).toBe('short');
    });

    it('巨大な totalChars でも比率がちょうど 0.3 なら emoji', () => {
      expect(classifyKeyboardType({ count: 2, totalChars: 1_000_000, emojiCount: 300_000 })).toBe('emoji');
    });
  });
});

describe('diagnoseKeyboardTypes', () => {
  describe('仕様例', () => {
    it('絵文字中心の人と短文の人を分類し、配信者は数えない', () => {
      const comments = [
        { userId: 'u1', text: '😀😀' },
        { userId: 'u1', text: '😀' },
        { userId: 'u2', text: 'あいうえ' },
        { userId: 'u2', text: 'かき' },
        { userId: ' b ', text: 'あいうえおかきくけこさしすせそたちつてと' },
        { userId: ' b ', text: 'あいうえおかきくけこさしすせそたちつてと' },
      ];
      const result = diagnoseKeyboardTypes(comments, { broadcasterUserId: 'b' });
      expect(result.userTypeMap).toEqual({ u1: 'emoji', u2: 'short' });
      expect(result.counts).toEqual({ emoji: 1, short: 1, long: 0, quiet: 0, balanced: 0 });
    });
  });

  describe('comments / opts が異常な入力', () => {
    it('comments が null なら空の結果で投げない', () => {
      expect(diagnoseKeyboardTypes(null)).toEqual({ userTypeMap: {}, counts: EMPTY_COUNTS });
    });

    it('comments が undefined なら空の結果で投げない', () => {
      expect(diagnoseKeyboardTypes(undefined)).toEqual({ userTypeMap: {}, counts: EMPTY_COUNTS });
    });

    it('comments が配列でない文字列なら空の結果', () => {
      expect(diagnoseKeyboardTypes('not-an-array')).toEqual({ userTypeMap: {}, counts: EMPTY_COUNTS });
    });

    it('comments が配列でない数値・オブジェクト・真偽値なら空の結果', () => {
      expect(diagnoseKeyboardTypes(123)).toEqual({ userTypeMap: {}, counts: EMPTY_COUNTS });
      expect(diagnoseKeyboardTypes({ userId: 'u1', text: 'あ' })).toEqual({ userTypeMap: {}, counts: EMPTY_COUNTS });
      expect(diagnoseKeyboardTypes(true)).toEqual({ userTypeMap: {}, counts: EMPTY_COUNTS });
    });

    it('comments が空配列なら空の結果', () => {
      expect(diagnoseKeyboardTypes([])).toEqual({ userTypeMap: {}, counts: EMPTY_COUNTS });
    });

    it('opts が null でも投げずに分類する', () => {
      const result = diagnoseKeyboardTypes(
        [
          { userId: 'u1', text: 'あいうえ' },
          { userId: 'u1', text: 'かき' },
        ],
        null,
      );
      expect(result.userTypeMap).toEqual({ u1: 'short' });
      expect(result.counts).toEqual({ ...EMPTY_COUNTS, short: 1 });
    });

    it('opts が undefined でも分類する', () => {
      const result = diagnoseKeyboardTypes(
        [
          { userId: 'u1', text: 'あいうえ' },
          { userId: 'u1', text: 'かき' },
        ],
        undefined,
      );
      expect(result.userTypeMap).toEqual({ u1: 'short' });
    });

    it('配列中の null / undefined / プリミティブな要素は読み飛ばす', () => {
      const result = diagnoseKeyboardTypes([
        null,
        undefined,
        'u1',
        123,
        true,
        { userId: 'u1', text: 'あいうえ' },
        { userId: 'u1', text: 'かき' },
      ]);
      expect(result.userTypeMap).toEqual({ u1: 'short' });
      expect(result.counts).toEqual({ ...EMPTY_COUNTS, short: 1 });
    });
  });

  describe('userId の扱い', () => {
    it('userId が空文字・空白のみ・null・undefined・欠落なら読み飛ばす', () => {
      const result = diagnoseKeyboardTypes([
        { userId: '', text: 'あいうえお' },
        { userId: '   ', text: 'あいうえお' },
        { userId: null, text: 'あいうえお' },
        { userId: undefined, text: 'あいうえお' },
        { text: 'あいうえお' },
      ]);
      expect(result).toEqual({ userTypeMap: {}, counts: EMPTY_COUNTS });
    });

    it('前後の空白が違うだけの userId は同一人物として合算する', () => {
      const result = diagnoseKeyboardTypes([
        { userId: ' u1 ', text: 'あいうえ' },
        { userId: 'u1', text: 'かき' },
      ]);
      expect(result.userTypeMap).toEqual({ u1: 'short' });
    });

    it('数値の userId は String 化され、文字列の同じ id と合算する', () => {
      const result = diagnoseKeyboardTypes([
        { userId: 42, text: 'あいうえ' },
        { userId: '42', text: 'かき' },
      ]);
      expect(result.userTypeMap).toEqual({ '42': 'short' });
    });

    it('userId が 0 なら文字列 "0" として数える', () => {
      const result = diagnoseKeyboardTypes([
        { userId: 0, text: 'あいうえ' },
        { userId: 0, text: 'かき' },
      ]);
      expect(result.userTypeMap).toEqual({ '0': 'short' });
    });
  });

  describe('配信者の除外', () => {
    it('broadcasterUserId 側の空白も trim して比べる', () => {
      const result = diagnoseKeyboardTypes(
        [
          { userId: 'b', text: 'あいうえお' },
          { userId: 'b', text: 'かきくけこ' },
        ],
        { broadcasterUserId: '  b  ' },
      );
      expect(result).toEqual({ userTypeMap: {}, counts: EMPTY_COUNTS });
    });

    it('大文字小文字が違う配信者 id は除外しない', () => {
      const result = diagnoseKeyboardTypes(
        [
          { userId: 'B', text: 'あいうえ' },
          { userId: 'B', text: 'かき' },
        ],
        { broadcasterUserId: 'b' },
      );
      expect(result.userTypeMap).toEqual({ B: 'short' });
    });

    it('broadcasterUserId が文字列でない場合は除外しない', () => {
      const result = diagnoseKeyboardTypes(
        [
          { userId: '123', text: 'あいうえ' },
          { userId: '123', text: 'かき' },
        ],
        { broadcasterUserId: 123 },
      );
      expect(result.userTypeMap).toEqual({ '123': 'short' });
    });

    it('broadcasterUserId が空文字なら誰も除外しない', () => {
      const result = diagnoseKeyboardTypes(
        [
          { userId: 'u1', text: 'あいうえ' },
          { userId: 'u1', text: 'かき' },
        ],
        { broadcasterUserId: '' },
      );
      expect(result.userTypeMap).toEqual({ u1: 'short' });
    });
  });

  describe('text の扱い', () => {
    it('text が null / undefined / 欠落なら空文字として件数だけ数え、2 件で short', () => {
      const result = diagnoseKeyboardTypes([
        { userId: 'u1', text: null },
        { userId: 'u1' },
      ]);
      expect(result.userTypeMap).toEqual({ u1: 'short' });
    });

    it('text が空文字だけ 1 件なら quiet', () => {
      const result = diagnoseKeyboardTypes([{ userId: 'u1', text: '' }]);
      expect(result.userTypeMap).toEqual({ u1: 'quiet' });
      expect(result.counts).toEqual({ ...EMPTY_COUNTS, quiet: 1 });
    });

    it('数値の text は String 化して長さを数える', () => {
      const result = diagnoseKeyboardTypes([
        { userId: 'u1', text: 123 },
        { userId: 'u1', text: 12 },
      ]);
      expect(result.userTypeMap).toEqual({ u1: 'short' });
    });

    it('1 件だけの長文は quiet になる', () => {
      const result = diagnoseKeyboardTypes([
        { userId: 'u1', text: 'あいうえおかきくけこさしすせそたちつてとなにぬねの' },
      ]);
      expect(result.userTypeMap).toEqual({ u1: 'quiet' });
    });
  });

  describe('文字数と絵文字数の数え方', () => {
    it('絵文字 1 つは UTF-16 で 2 文字として数える', () => {
      const result = diagnoseKeyboardTypes([
        { userId: 'u1', text: '😀😀' },
        { userId: 'u1', text: '😀ああああ' },
      ]);
      // 合計 10 文字中、絵文字 3 個で比率はちょうど 0.3
      expect(result.userTypeMap).toEqual({ u1: 'emoji' });
    });

    it('バリエーションセレクタ付きの絵文字は 2 文字で絵文字 1 個として数える', () => {
      const result = diagnoseKeyboardTypes([
        { userId: 'u1', text: '❤️' },
        { userId: 'u1', text: '❤️' },
      ]);
      // 合計 4 文字中、絵文字 2 個
      expect(result.userTypeMap).toEqual({ u1: 'emoji' });
    });

    it('ZWJ でつながった絵文字は構成要素ごとに数える', () => {
      const result = diagnoseKeyboardTypes([
        { userId: 'u1', text: '👨‍👩‍👧' },
        { userId: 'u1', text: '👨‍👩‍👧' },
      ]);
      // 1 件 8 文字中、絵文字 3 個。合計 16 文字中 6 個で比率 0.375
      expect(result.userTypeMap).toEqual({ u1: 'emoji' });
    });

    it('国旗の絵文字は Extended_Pictographic に一致せず絵文字 0 個として数える', () => {
      const result = diagnoseKeyboardTypes([
        { userId: 'u1', text: '🇯🇵' },
        { userId: 'u1', text: '🇯🇵' },
      ]);
      // 合計 8 文字、絵文字 0 個、平均 4 で short
      expect(result.userTypeMap).toEqual({ u1: 'short' });
    });

    it('© は Extended_Pictographic に一致し絵文字として数える', () => {
      const result = diagnoseKeyboardTypes([
        { userId: 'u1', text: '©©' },
        { userId: 'u1', text: '©©' },
      ]);
      expect(result.userTypeMap).toEqual({ u1: 'emoji' });
    });

    it('全角ひらがなは 1 文字ずつ数え、平均 5 で balanced', () => {
      const result = diagnoseKeyboardTypes([
        { userId: 'u1', text: 'あいうえお' },
        { userId: 'u1', text: 'かきくけこ' },
      ]);
      expect(result.userTypeMap).toEqual({ u1: 'balanced' });
    });

    it('全角英字は絵文字ではなく通常の文字として数える', () => {
      const result = diagnoseKeyboardTypes([
        { userId: 'u1', text: 'ＡＢＣＤ' },
        { userId: 'u1', text: 'ＥＦ' },
      ]);
      // 合計 6 文字、平均 3 で short
      expect(result.userTypeMap).toEqual({ u1: 'short' });
    });

    it('全角・半角・空白が混ざっても length のまま数える', () => {
      const result = diagnoseKeyboardTypes([
        { userId: 'u1', text: 'あ い う' },
        { userId: 'u1', text: 'a b' },
      ]);
      // 合計 5 + 3 = 8 文字、平均 4 で short
      expect(result.userTypeMap).toEqual({ u1: 'short' });
    });
  });

  describe('各型と counts', () => {
    it('5 型が 1 人ずついる場合に counts が各 1 になる', () => {
      const result = diagnoseKeyboardTypes([
        { userId: 'emoji-user', text: '😀😀' },
        { userId: 'emoji-user', text: '😀' },
        { userId: 'short-user', text: 'あいうえ' },
        { userId: 'short-user', text: 'かき' },
        { userId: 'long-user', text: 'あ'.repeat(25) },
        { userId: 'long-user', text: 'あ'.repeat(25) },
        { userId: 'quiet-user', text: 'あいうえおかきくけこ' },
        { userId: 'balanced-user', text: 'あいうえお' },
        { userId: 'balanced-user', text: 'かきくけこ' },
      ]);
      expect(result.userTypeMap).toEqual({
        'emoji-user': 'emoji',
        'short-user': 'short',
        'long-user': 'long',
        'quiet-user': 'quiet',
        'balanced-user': 'balanced',
      });
      expect(result.counts).toEqual({ emoji: 1, short: 1, long: 1, quiet: 1, balanced: 1 });
    });

    it('平均がちょうど 25 の人は long になる', () => {
      const result = diagnoseKeyboardTypes([
        { userId: 'u1', text: 'あ'.repeat(30) },
        { userId: 'u1', text: 'あ'.repeat(20) },
      ]);
      expect(result.userTypeMap).toEqual({ u1: 'long' });
      expect(result.counts).toEqual({ ...EMPTY_COUNTS, long: 1 });
    });
  });

  describe('巨大な値', () => {
    it('巨大な長文を 2 件送った人は long になる', () => {
      const result = diagnoseKeyboardTypes([
        { userId: 'u1', text: 'あ'.repeat(10_000) },
        { userId: 'u1', text: 'あ'.repeat(10_000) },
      ]);
      expect(result.userTypeMap).toEqual({ u1: 'long' });
    });

    it('大量の絵文字を送った人は emoji になる', () => {
      const result = diagnoseKeyboardTypes([
        { userId: 'u1', text: '😀'.repeat(5_000) },
        { userId: 'u1', text: '😀'.repeat(5_000) },
      ]);
      // 合計 20_000 文字中、絵文字 10_000 個
      expect(result.userTypeMap).toEqual({ u1: 'emoji' });
    });

    it('件数が多い短文の人は short のままになる', () => {
      const comments = Array.from({ length: 1_000 }, () => ({ userId: 'u1', text: 'あい' }));
      const result = diagnoseKeyboardTypes(comments);
      expect(result.userTypeMap).toEqual({ u1: 'short' });
      expect(result.counts).toEqual({ ...EMPTY_COUNTS, short: 1 });
    });
  });
});