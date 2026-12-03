import { describe, it, expect } from 'vitest';
import { mergeStoredCommentDedupeVariants } from './storedCommentDedupeMerge.js';

describe('mergeStoredCommentDedupeVariants (extra)', () => {
  describe('text selection: shorter penalty wins', () => {
    it('keeps prev text when prev is shorter than next', () => {
      const result = mergeStoredCommentDedupeVariants(
        { text: 'テスト本文' },
        { text: 'テスト本文ですこれは長い文章です' },
      );
      expect(result.text).toBe('テスト本文');
    });

    it('uses next text when next is shorter than prev', () => {
      const result = mergeStoredCommentDedupeVariants(
        { text: 'テスト本文ですこれは長い文章です' },
        { text: 'テスト本文' },
      );
      expect(result.text).toBe('テスト本文');
    });

    it('keeps prev text when penalties are exactly equal (strictly < only)', () => {
      const result = mergeStoredCommentDedupeVariants(
        { text: 'あいう' },
        { text: 'かきく' },
      );
      expect(result.text).toBe('あいう');
    });

    it('keeps prev text when both texts are identical', () => {
      const result = mergeStoredCommentDedupeVariants(
        { text: 'テスト本文' },
        { text: 'テスト本文' },
      );
      expect(result.text).toBe('テスト本文');
    });

    it('uses next text when prev text is empty and next is not', () => {
      const result = mergeStoredCommentDedupeVariants(
        { text: '' },
        { text: 'テスト本文' },
      );
      expect(result.text).toBe('テスト本文');
    });

    it('keeps prev text when next text is empty', () => {
      const result = mergeStoredCommentDedupeVariants(
        { text: 'テスト本文' },
        { text: '' },
      );
      expect(result.text).toBe('テスト本文');
    });

    it('keeps prev raw text when both texts are empty', () => {
      expect(
        mergeStoredCommentDedupeVariants({ text: '' }, { text: '' }).text,
      ).toBe('');
      expect(
        mergeStoredCommentDedupeVariants({}, {}).text,
      ).toBeUndefined();
    });
  });

  describe('text selection: empty / whitespace / null / undefined', () => {
    it('treats whitespace-only next text (space, newline, fullwidth space) as empty', () => {
      const result = mergeStoredCommentDedupeVariants(
        { text: 'テスト本文' },
        { text: '   \n\u3000  ' },
      );
      expect(result.text).toBe('テスト本文');
    });

    it('uses next text when prev text is whitespace-only', () => {
      const result = mergeStoredCommentDedupeVariants(
        { text: '  \u3000 ' },
        { text: 'テスト本文' },
      );
      expect(result.text).toBe('テスト本文');
    });

    it('keeps the raw whitespace prev text when next is also empty', () => {
      const result = mergeStoredCommentDedupeVariants(
        { text: '   ' },
        { text: '' },
      );
      // preferNextText is false, so prev is spread as-is (not normalized)
      expect(result.text).toBe('   ');
    });

    it('treats null / undefined text as empty', () => {
      expect(
        mergeStoredCommentDedupeVariants({ text: null }, { text: 'テスト本文' }).text,
      ).toBe('テスト本文');
      expect(
        mergeStoredCommentDedupeVariants({ text: undefined }, { text: 'テスト本文' }).text,
      ).toBe('テスト本文');
      expect(
        mergeStoredCommentDedupeVariants({ text: 'テスト本文' }, { text: null }).text,
      ).toBe('テスト本文');
      expect(
        mergeStoredCommentDedupeVariants({ text: 'テスト本文' }, { text: undefined }).text,
      ).toBe('テスト本文');
    });

    it('coerces non-string text through String(): numeric next text becomes a string when it wins', () => {
      const result = mergeStoredCommentDedupeVariants(
        { text: '' },
        { text: 12345 },
      );
      expect(result.text).toBe('12345');
    });

    it('treats numeric 0 text as empty (value || "") and keeps the raw prev value when next is empty', () => {
      const result = mergeStoredCommentDedupeVariants(
        { text: 0 },
        { text: '' },
      );
      expect(result.text).toBe(0);
    });
  });

  describe('text normalization when next wins, raw prev when prev wins', () => {
    it('returns the normalized next text: CRLF becomes LF and each line is trimmed', () => {
      const result = mergeStoredCommentDedupeVariants(
        { text: '' },
        { text: '  前後の空白  \r\n  次の行  ' },
      );
      expect(result.text).toBe('前後の空白\n次の行');
    });

    it('returns the raw prev text unchanged (including CRLF and surrounding spaces) when prev wins', () => {
      const raw = '  前後の空白  \r\n  次の行  ';
      const result = mergeStoredCommentDedupeVariants(
        { text: raw },
        { text: '' },
      );
      expect(result.text).toBe(raw);
    });

    it('trims leading/trailing spaces and fullwidth spaces of the winning next text', () => {
      const result = mergeStoredCommentDedupeVariants(
        { text: '' },
        { text: '\u3000 テスト本文 \u3000' },
      );
      expect(result.text).toBe('テスト本文');
    });

    it('preserves an inner fullwidth space in the winning text', () => {
      const result = mergeStoredCommentDedupeVariants(
        { text: '' },
        { text: 'テスト\u3000本文' },
      );
      expect(result.text).toBe('テスト\u3000本文');
    });

    it('collapses consecutive newlines only for the penalty, not in the returned text', () => {
      // penalty of "あ\n\n\n\nあ" is length of "あ あ" (= 3), so it beats a 4-char plain text
      const result = mergeStoredCommentDedupeVariants(
        { text: 'ああああ' },
        { text: 'あ\n\n\n\nあ' },
      );
      expect(result.text).toBe('あ\n\n\n\nあ');
    });

    it('keeps a multi-newline prev text over a 4-char next text for the same penalty reason', () => {
      const result = mergeStoredCommentDedupeVariants(
        { text: 'あ\n\n\n\nあ' },
        { text: 'ああああ' },
      );
      expect(result.text).toBe('あ\n\n\n\nあ');
    });
  });

  describe('text selection: 3-9 digit numbered-token penalty', () => {
    const prev100 = { text: 'あ'.repeat(100) };

    it('does not penalize a single numbered token', () => {
      const result = mergeStoredCommentDedupeVariants(
        { text: 'テスト本文です' },
        { text: '123 テスト' },
      );
      // penalty is just length (7): "123 テスト" wins over nothing here via prev check below
      const kept = mergeStoredCommentDedupeVariants(
        { text: '123 テスト' },
        { text: 'テスト本文です長い' },
      );
      expect(kept.text).toBe('123 テスト');
      expect(result.text).toBe('テスト本文です');
    });

    it('penalizes each numbered token after the first by 240, so a plain short text beats a numbered-heavy one', () => {
      const result = mergeStoredCommentDedupeVariants(
        { text: '123 456 789 テスト' },
        { text: 'テスト本文' },
      );
      expect(result.text).toBe('テスト本文');
    });

    it('keeps a plain prev over a numbered-heavy next even when next is raw-shorter', () => {
      const result = mergeStoredCommentDedupeVariants(
        { text: 'テスト本文です' },
        { text: '123 456 短' },
      );
      expect(result.text).toBe('テスト本文です');
    });

    it('does not count 2-digit runs as numbered tokens', () => {
      const next = '12 34 ' + 'あ'.repeat(10); // length 16, penalty 16
      const result = mergeStoredCommentDedupeVariants(prev100, { text: next });
      expect(result.text).toBe(next);
    });

    it('counts 3-digit runs as numbered tokens', () => {
      const next = '123 456 ' + 'あ'.repeat(10); // length 18, penalty 18 + 240
      const result = mergeStoredCommentDedupeVariants(prev100, { text: next });
      expect(result.text).toBe(prev100.text);
    });

    it('counts 9-digit runs as numbered tokens', () => {
      const next = '123456789 987654321 ' + 'あ'.repeat(10); // length 30, penalty 30 + 240
      const result = mergeStoredCommentDedupeVariants(prev100, { text: next });
      expect(result.text).toBe(prev100.text);
    });

    it('does not count a 10-digit run as a numbered token', () => {
      const next = '1234567890 1234567890 ' + 'あ'.repeat(10); // length 32, penalty 32
      const result = mergeStoredCommentDedupeVariants(prev100, { text: next });
      expect(result.text).toBe(next);
    });

    it('does not count a numbered token at the very end (no following content)', () => {
      // "123" is followed by " 456", "456" is at the end: only 1 counted token, no extra penalty
      const result = mergeStoredCommentDedupeVariants(
        { text: 'あ'.repeat(50) },
        { text: '123 456' },
      );
      expect(result.text).toBe('123 456');
    });

    it('counts numbered tokens separated by a newline (newlines become spaces for the penalty)', () => {
      const result = mergeStoredCommentDedupeVariants(
        { text: 'テスト本文です' },
        { text: '123\n456\nテスト' },
      );
      expect(result.text).toBe('テスト本文です');
    });

    it('counts numbered tokens separated by a fullwidth space', () => {
      const result = mergeStoredCommentDedupeVariants(
        { text: 'テスト本文です' },
        { text: '123\u3000456\u3000テスト' },
      );
      expect(result.text).toBe('テスト本文です');
    });
  });

  describe('text: 1000-char limit, huge values and emoji', () => {
    it('truncates the winning next text to 1000 chars', () => {
      const result = mergeStoredCommentDedupeVariants(
        { text: '' },
        { text: 'c'.repeat(1500) },
      );
      expect(result.text).toBe('c'.repeat(1000));
      expect(result.text.length).toBe(1000);
    });

    it('keeps the raw prev text over 1000 chars when next is empty (no truncation on the prev path)', () => {
      const long = 'a'.repeat(1200);
      const result = mergeStoredCommentDedupeVariants(
        { text: long },
        { text: '' },
      );
      expect(result.text).toBe(long);
      expect(result.text.length).toBe(1200);
    });

    it('does not use a >1000-char next text when a short prev has a smaller penalty', () => {
      const result = mergeStoredCommentDedupeVariants(
        { text: '短い' },
        { text: 'b'.repeat(1200) },
      );
      expect(result.text).toBe('短い');
    });

    it('handles emoji text by plain length comparison', () => {
      expect(
        mergeStoredCommentDedupeVariants({ text: '😀😀😀' }, { text: '😀' }).text,
      ).toBe('😀');
      expect(
        mergeStoredCommentDedupeVariants({ text: '😀' }, { text: '😀😀😀 テスト本文です' }).text,
      ).toBe('😀');
    });

    it('truncates an emoji next text at 1000 UTF-16 code units (500 emoji) when it wins', () => {
      const result = mergeStoredCommentDedupeVariants(
        { text: '' },
        { text: '😀'.repeat(600) },
      );
      expect(result.text.length).toBe(1000);
      expect(result.text).toBe('😀'.repeat(500));
    });

    it('preserves fullwidth / emoji mixed text exactly when it wins', () => {
      const text = 'テスト🎉本文　テスト';
      const result = mergeStoredCommentDedupeVariants(
        { text: '' },
        { text },
      );
      expect(result.text).toBe(text);
    });
  });

  describe('userId', () => {
    it('prefers next userId over prev userId, trimmed', () => {
      const result = mergeStoredCommentDedupeVariants(
        { text: 'テスト本文', userId: 'u001' },
        { text: 'テスト本文', userId: '  u002  ' },
      );
      expect(result.userId).toBe('u002');
    });

    it('falls back to the trimmed prev userId when next userId is empty / whitespace / fullwidth-space only', () => {
      for (const nextUserId of ['', '   ', '\u3000', null, undefined]) {
        const result = mergeStoredCommentDedupeVariants(
          { text: 'テスト本文', userId: '  u001  ' },
          { text: 'テスト本文', userId: nextUserId },
        );
        expect(result.userId).toBe('u001');
      }
    });

    it('trims fullwidth spaces around next userId', () => {
      const result = mergeStoredCommentDedupeVariants(
        { text: 'テスト本文' },
        { text: 'テスト本文', userId: '\u3000u001\u3000' },
      );
      expect(result.userId).toBe('u001');
    });

    it('returns null when both userIds are empty / whitespace / missing', () => {
      expect(
        mergeStoredCommentDedupeVariants({ text: 'テスト本文', userId: '' }, { text: 'テスト本文', userId: '' }).userId,
      ).toBeNull();
      expect(
        mergeStoredCommentDedupeVariants({ text: 'テスト本文', userId: '   ' }, { text: 'テスト本文', userId: '\u3000' }).userId,
      ).toBeNull();
      expect(
        mergeStoredCommentDedupeVariants({ text: 'テスト本文', userId: null }, { text: 'テスト本文', userId: undefined }).userId,
      ).toBeNull();
      expect(
        mergeStoredCommentDedupeVariants({ text: 'テスト本文' }, { text: 'テスト本文' }).userId,
      ).toBeNull();
    });

    it('overwrites a prev userId with null when both are empty (key is present)', () => {
      const result = mergeStoredCommentDedupeVariants(
        { text: 'テスト本文', userId: '' },
        { text: 'テスト本文' },
      );
      expect(result).toHaveProperty('userId', null);
    });

    it('coerces a numeric userId to a string and treats 0 as empty', () => {
      expect(
        mergeStoredCommentDedupeVariants({ text: 'テスト本文' }, { text: 'テスト本文', userId: 123 }).userId,
      ).toBe('123');
      expect(
        mergeStoredCommentDedupeVariants({ text: 'テスト本文', userId: 0 }, { text: 'テスト本文', userId: '' }).userId,
      ).toBeNull();
    });

    it('preserves a very long userId without truncation and preserves fullwidth userId characters', () => {
      const longId = 'u'.repeat(10000);
      expect(
        mergeStoredCommentDedupeVariants({ text: 'テスト本文' }, { text: 'テスト本文', userId: longId }).userId,
      ).toBe(longId);
      expect(
        mergeStoredCommentDedupeVariants({ text: 'テスト本文' }, { text: 'テスト本文', userId: 'ｕ００１' }).userId,
      ).toBe('ｕ００１');
    });
  });

  describe('nickname / avatarUrl', () => {
    it('prefers next nickname / avatarUrl over prev, trimmed', () => {
      const result = mergeStoredCommentDedupeVariants(
        { text: 'テスト本文', nickname: '前の名前', avatarUrl: 'https://example.com/prev.png' },
        { text: 'テスト本文', nickname: '  次の名前  ', avatarUrl: '  https://example.com/a.png  ' },
      );
      expect(result.nickname).toBe('次の名前');
      expect(result.avatarUrl).toBe('https://example.com/a.png');
    });

    it('falls back to the trimmed prev nickname / avatarUrl when next is whitespace-only', () => {
      const result = mergeStoredCommentDedupeVariants(
        { text: 'テスト本文', nickname: '  前の名前  ', avatarUrl: '  https://example.com/prev.png  ' },
        { text: 'テスト本文', nickname: '   ', avatarUrl: '\u3000' },
      );
      expect(result.nickname).toBe('前の名前');
      expect(result.avatarUrl).toBe('https://example.com/prev.png');
    });

    it('falls back to prev when next nickname / avatarUrl are null / undefined / missing', () => {
      const result = mergeStoredCommentDedupeVariants(
        { text: 'テスト本文', nickname: '前の名前', avatarUrl: 'https://example.com/prev.png' },
        { text: 'テスト本文', nickname: null, avatarUrl: undefined },
      );
      expect(result.nickname).toBe('前の名前');
      expect(result.avatarUrl).toBe('https://example.com/prev.png');
    });

    it('keeps the raw prev nickname / avatarUrl when both sides are blank (no override is spread)', () => {
      const result = mergeStoredCommentDedupeVariants(
        { text: 'テスト本文', nickname: '   ', avatarUrl: '  ' },
        { text: 'テスト本文', nickname: '', avatarUrl: '' },
      );
      expect(result.nickname).toBe('   ');
      expect(result.avatarUrl).toBe('  ');
    });

    it('keeps a null prev nickname when both sides are blank, and adds no key when neither side has one', () => {
      expect(
        mergeStoredCommentDedupeVariants({ text: 'テスト本文', nickname: null }, { text: 'テスト本文' }).nickname,
      ).toBeNull();
      const bare = mergeStoredCommentDedupeVariants(
        { text: 'テスト本文' },
        { text: 'テスト本文' },
      );
      expect(bare).not.toHaveProperty('nickname');
      expect(bare).not.toHaveProperty('avatarUrl');
    });

    it('preserves fullwidth and emoji nicknames exactly apart from trimming', () => {
      const result = mergeStoredCommentDedupeVariants(
        { text: 'テスト本文' },
        { text: 'テスト本文', nickname: ' テスト🎉名前 ', avatarUrl: 'https://example.com/a.png' },
      );
      expect(result.nickname).toBe('テスト🎉名前');
      expect(result.avatarUrl).toBe('https://example.com/a.png');
    });
  });

  describe('selfPosted / avatarObserved: OR semantics', () => {
    it('is true when only prev is true', () => {
      const result = mergeStoredCommentDedupeVariants(
        { text: 'テスト本文', selfPosted: true, avatarObserved: true },
        { text: 'テスト本文', selfPosted: false, avatarObserved: false },
      );
      expect(result.selfPosted).toBe(true);
      expect(result.avatarObserved).toBe(true);
    });

    it('is true when only next is true', () => {
      const result = mergeStoredCommentDedupeVariants(
        { text: 'テスト本文', selfPosted: false, avatarObserved: false },
        { text: 'テスト本文', selfPosted: true, avatarObserved: true },
      );
      expect(result.selfPosted).toBe(true);
      expect(result.avatarObserved).toBe(true);
    });

    it('is true when both are true, and each flag is independent', () => {
      const result = mergeStoredCommentDedupeVariants(
        { text: 'テスト本文', selfPosted: true, avatarObserved: false },
        { text: 'テスト本文', selfPosted: false, avatarObserved: true },
      );
      expect(result.selfPosted).toBe(true);
      expect(result.avatarObserved).toBe(true);
    });

    it('keeps the prev false value when neither side is true', () => {
      const result = mergeStoredCommentDedupeVariants(
        { text: 'テスト本文', selfPosted: false, avatarObserved: false },
        { text: 'テスト本文' },
      );
      expect(result.selfPosted).toBe(false);
      expect(result.avatarObserved).toBe(false);
    });

    it('adds no flag key when neither side has the flag', () => {
      const result = mergeStoredCommentDedupeVariants(
        { text: 'テスト本文' },
        { text: 'テスト本文' },
      );
      expect(result).not.toHaveProperty('selfPosted');
      expect(result).not.toHaveProperty('avatarObserved');
    });

    it('treats truthy non-boolean values as true and falsy values as not true', () => {
      const truthy = mergeStoredCommentDedupeVariants(
        { text: 'テスト本文', selfPosted: 0, avatarObserved: '' },
        { text: 'テスト本文', selfPosted: 1, avatarObserved: 'yes' },
      );
      expect(truthy.selfPosted).toBe(true);
      expect(truthy.avatarObserved).toBe(true);

      const falsy = mergeStoredCommentDedupeVariants(
        { text: 'テスト本文', selfPosted: 0 },
        { text: 'テスト本文', selfPosted: '' },
      );
      expect(falsy.selfPosted).toBe(0);
    });
  });

  describe('other fields, result shape and abnormal inputs', () => {
    it('preserves all other prev fields and does not copy other next fields', () => {
      const result = mergeStoredCommentDedupeVariants(
        { text: 'テスト本文', commentNo: 42, source: 'prev', extra: '残る値' },
        { text: 'テスト本文', commentNo: 999, source: 'next', extraNext: '入らない値' },
      );
      expect(result.commentNo).toBe(42);
      expect(result.source).toBe('prev');
      expect(result.extra).toBe('残る値');
      expect(result).not.toHaveProperty('extraNext');
    });

    it('returns a new object and does not mutate prev or next', () => {
      const prev = { text: 'テスト本文です長い文章です', userId: 'u001', nickname: '前の名前' };
      const next = { text: 'テスト本文', userId: 'u002' };
      const result = mergeStoredCommentDedupeVariants(prev, next);
      expect(result).not.toBe(prev);
      expect(result).not.toBe(next);
      expect(prev).toEqual({ text: 'テスト本文です長い文章です', userId: 'u001', nickname: '前の名前' });
      expect(next).toEqual({ text: 'テスト本文', userId: 'u002' });
      expect(result.text).toBe('テスト本文');
      expect(result.userId).toBe('u002');
      expect(result.nickname).toBe('前の名前');
    });

    it('returns only { userId: null } for two empty objects', () => {
      expect(mergeStoredCommentDedupeVariants({}, {})).toEqual({ userId: null });
    });

    it('throws a TypeError when prev or next itself is null / undefined', () => {
      expect(() => mergeStoredCommentDedupeVariants(null, { text: 'テスト本文' })).toThrow(TypeError);
      expect(() => mergeStoredCommentDedupeVariants(undefined, { text: 'テスト本文' })).toThrow(TypeError);
      expect(() => mergeStoredCommentDedupeVariants({ text: 'テスト本文' }, null)).toThrow(TypeError);
      expect(() => mergeStoredCommentDedupeVariants({ text: 'テスト本文' }, undefined)).toThrow(TypeError);
    });

    it('combines a full merge: winning text, fallback id fields and OR flags together', () => {
      const result = mergeStoredCommentDedupeVariants(
        {
          text: '123 456 789 テスト',
          userId: 'u001',
          nickname: '前の名前',
          avatarUrl: '',
          selfPosted: false,
          avatarObserved: true,
          commentNo: 7,
        },
        {
          text: 'テスト本文',
          userId: '   ',
          nickname: '',
          avatarUrl: 'https://example.com/a.png',
          selfPosted: true,
          avatarObserved: false,
        },
      );
      expect(result).toEqual({
        text: 'テスト本文',
        userId: 'u001',
        nickname: '前の名前',
        avatarUrl: 'https://example.com/a.png',
        selfPosted: true,
        avatarObserved: true,
        commentNo: 7,
      });
    });
  });
});
