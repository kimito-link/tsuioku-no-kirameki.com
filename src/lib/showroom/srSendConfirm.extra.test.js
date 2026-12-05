import { describe, it, expect } from 'vitest';
import { readSrCommentConfirmText } from './srSendConfirm.js';

describe('readSrCommentConfirmText - live priority', () => {
  it('returns live value when both written and live have values', () => {
    expect(
      readSrCommentConfirmText({ value: 'written-text' }, { value: 'live-text' }),
    ).toBe('live-text');
  });

  it('does not fall back to written when live.value is an empty string', () => {
    expect(
      readSrCommentConfirmText({ value: 'written-text' }, { value: '' }),
    ).toBe('');
  });

  it('does not fall back to written when live is an empty object', () => {
    expect(readSrCommentConfirmText({ value: 'written-text' }, {})).toBe('');
  });

  it('does not fall back to written when live.value is missing', () => {
    expect(
      readSrCommentConfirmText({ value: 'written-text' }, { value: undefined }),
    ).toBe('');
  });

  it('does not fall back to written when live.value is null', () => {
    expect(
      readSrCommentConfirmText({ value: 'written-text' }, { value: null }),
    ).toBe('');
  });

  it('does not fall back to written when live.value is 0', () => {
    expect(
      readSrCommentConfirmText({ value: 'written-text' }, { value: 0 }),
    ).toBe('');
  });

  it('does not fall back to written when live.value is false', () => {
    expect(
      readSrCommentConfirmText({ value: 'written-text' }, { value: false }),
    ).toBe('');
  });

  it('uses written when live is null', () => {
    expect(readSrCommentConfirmText({ value: 'written-text' }, null)).toBe(
      'written-text',
    );
  });

  it('uses written when live is undefined', () => {
    expect(readSrCommentConfirmText({ value: 'written-text' }, undefined)).toBe(
      'written-text',
    );
  });

  it('uses written when live argument is omitted', () => {
    expect(readSrCommentConfirmText({ value: 'written-text' })).toBe(
      'written-text',
    );
  });

  it('uses written when live is falsy 0', () => {
    expect(readSrCommentConfirmText({ value: 'written-text' }, 0)).toBe(
      'written-text',
    );
  });

  it('uses written when live is falsy empty string', () => {
    expect(readSrCommentConfirmText({ value: 'written-text' }, '')).toBe(
      'written-text',
    );
  });

  it('uses written when live is falsy false', () => {
    expect(readSrCommentConfirmText({ value: 'written-text' }, false)).toBe(
      'written-text',
    );
  });
});

describe('readSrCommentConfirmText - null / undefined / missing', () => {
  it('returns empty string when both are null', () => {
    expect(readSrCommentConfirmText(null, null)).toBe('');
  });

  it('returns empty string when both are undefined', () => {
    expect(readSrCommentConfirmText(undefined, undefined)).toBe('');
  });

  it('returns empty string when both arguments are omitted', () => {
    expect(readSrCommentConfirmText()).toBe('');
  });

  it('returns empty string when written is null and live is undefined', () => {
    expect(readSrCommentConfirmText(null, undefined)).toBe('');
  });

  it('returns empty string when written is undefined and live is null', () => {
    expect(readSrCommentConfirmText(undefined, null)).toBe('');
  });

  it('returns empty string when written is an empty object and live is null', () => {
    expect(readSrCommentConfirmText({}, null)).toBe('');
  });

  it('returns empty string when written value is missing', () => {
    expect(readSrCommentConfirmText({}, null)).toBe('');
    expect(readSrCommentConfirmText({ isConnected: true }, null)).toBe('');
  });

  it('returns empty string when written value is null', () => {
    expect(readSrCommentConfirmText({ value: null }, null)).toBe('');
  });

  it('returns empty string when written value is undefined', () => {
    expect(readSrCommentConfirmText({ value: undefined }, null)).toBe('');
  });

  it('returns empty string when written value is an empty string', () => {
    expect(readSrCommentConfirmText({ value: '' }, null)).toBe('');
  });
});

describe('readSrCommentConfirmText - isConnected does not affect the result', () => {
  it('returns written value regardless of isConnected true', () => {
    expect(
      readSrCommentConfirmText({ isConnected: true, value: 'sample-a' }, null),
    ).toBe('sample-a');
  });

  it('returns written value regardless of isConnected false', () => {
    expect(
      readSrCommentConfirmText({ isConnected: false, value: 'sample-a' }, null),
    ).toBe('sample-a');
  });

  it('returns written value when isConnected is missing', () => {
    expect(readSrCommentConfirmText({ value: 'sample-a' }, null)).toBe(
      'sample-a',
    );
  });

  it('returns empty string for a disconnected-looking written with no value', () => {
    expect(readSrCommentConfirmText({ isConnected: false }, null)).toBe('');
  });

  it('still prioritises live even when written isConnected is false', () => {
    expect(
      readSrCommentConfirmText(
        { isConnected: false, value: 'written-text' },
        { value: '' },
      ),
    ).toBe('');
    expect(
      readSrCommentConfirmText(
        { isConnected: false, value: 'written-text' },
        { value: 'live-text' },
      ),
    ).toBe('live-text');
  });

  it('still prioritises live even when written isConnected is true', () => {
    expect(
      readSrCommentConfirmText(
        { isConnected: true, value: 'written-text' },
        { value: 'live-text' },
      ),
    ).toBe('live-text');
  });
});

describe('readSrCommentConfirmText - trim', () => {
  it('trims leading and trailing half-width spaces', () => {
    expect(readSrCommentConfirmText({ value: '  hello  ' }, null)).toBe('hello');
  });

  it('trims tabs and newlines', () => {
    expect(readSrCommentConfirmText({ value: '\t\n\r hello \r\n\t' }, null)).toBe(
      'hello',
    );
  });

  it('trims full-width spaces', () => {
    expect(readSrCommentConfirmText({ value: '　　hello　　' }, null)).toBe(
      'hello',
    );
  });

  it('trims a mix of full-width spaces, tabs and newlines', () => {
    expect(
      readSrCommentConfirmText({ value: '　\t\n hello world \n\t　' }, null),
    ).toBe('hello world');
  });

  it('trims live value as well as written value', () => {
    expect(
      readSrCommentConfirmText({ value: 'written' }, { value: '　 live 　' }),
    ).toBe('live');
  });

  it('returns empty string for whitespace-only values', () => {
    expect(readSrCommentConfirmText({ value: '   ' }, null)).toBe('');
    expect(readSrCommentConfirmText({ value: '　　' }, null)).toBe('');
    expect(readSrCommentConfirmText({ value: '\t\n\r 　 ' }, null)).toBe('');
  });

  it('preserves interior whitespace', () => {
    expect(readSrCommentConfirmText({ value: 'a  b' }, null)).toBe('a  b');
    expect(readSrCommentConfirmText({ value: 'a　b' }, null)).toBe('a　b');
    expect(readSrCommentConfirmText({ value: 'a\nb' }, null)).toBe('a\nb');
    expect(readSrCommentConfirmText({ value: 'a\tb' }, null)).toBe('a\tb');
  });

  it('does not trim interior content after trimming the edges', () => {
    expect(readSrCommentConfirmText({ value: '  a b  c  ' }, null)).toBe('a b  c');
  });
});

describe('readSrCommentConfirmText - value coercion', () => {
  it('returns empty string when value is 0', () => {
    expect(readSrCommentConfirmText({ value: 0 }, null)).toBe('');
  });

  it('returns empty string when value is false', () => {
    expect(readSrCommentConfirmText({ value: false }, null)).toBe('');
  });

  it('returns empty string when value is NaN', () => {
    expect(readSrCommentConfirmText({ value: NaN }, null)).toBe('');
  });

  it('converts numeric 5 to string "5"', () => {
    expect(readSrCommentConfirmText({ value: 5 }, null)).toBe('5');
  });

  it('converts live numeric 5 to string "5"', () => {
    expect(readSrCommentConfirmText({ value: 'written' }, { value: 5 })).toBe('5');
  });

  it('converts negative and decimal numbers', () => {
    expect(readSrCommentConfirmText({ value: -1 }, null)).toBe('-1');
    expect(readSrCommentConfirmText({ value: 1.5 }, null)).toBe('1.5');
  });

  it('keeps string "0" as "0"', () => {
    expect(readSrCommentConfirmText({ value: '0' }, null)).toBe('0');
  });

  it('converts true to "true"', () => {
    expect(readSrCommentConfirmText({ value: true }, null)).toBe('true');
  });
});

describe('readSrCommentConfirmText - abnormal inputs', () => {
  it('returns empty string when written is a primitive string', () => {
    expect(readSrCommentConfirmText('written-text', null)).toBe('');
  });

  it('returns empty string when written is a number', () => {
    expect(readSrCommentConfirmText(5, null)).toBe('');
  });

  it('returns empty string when live is a primitive string', () => {
    expect(readSrCommentConfirmText({ value: 'written-text' }, 'live-text')).toBe(
      '',
    );
  });

  it('returns empty string when live is a number', () => {
    expect(readSrCommentConfirmText({ value: 'written-text' }, 5)).toBe('');
  });

  it('returns empty string when live is true', () => {
    expect(readSrCommentConfirmText({ value: 'written-text' }, true)).toBe('');
  });
});

describe('readSrCommentConfirmText - full-width, emoji and large values', () => {
  it('preserves full-width characters', () => {
    expect(readSrCommentConfirmText({ value: 'テストコメント１２３' }, null)).toBe(
      'テストコメント１２３',
    );
  });

  it('preserves full-width characters in live', () => {
    expect(
      readSrCommentConfirmText({ value: 'abc' }, { value: 'あいうえお' }),
    ).toBe('あいうえお');
  });

  it('preserves emoji', () => {
    expect(readSrCommentConfirmText({ value: 'hello 👋🌟' }, null)).toBe(
      'hello 👋🌟',
    );
  });

  it('preserves emoji sequences and trims around them', () => {
    expect(
      readSrCommentConfirmText({ value: '　 👨‍👩‍👧‍👦 test 🎉 　' }, null),
    ).toBe('👨‍👩‍👧‍👦 test 🎉');
  });

  it('returns empty string for a value that is only spaces around no content', () => {
    expect(readSrCommentConfirmText({ value: ' 　 \n' }, { value: '  ' })).toBe('');
  });

  it('handles a large value without truncation', () => {
    const large = 'a'.repeat(10000);
    expect(readSrCommentConfirmText({ value: large }, null)).toBe(large);
    expect(readSrCommentConfirmText({ value: large }, null)).toHaveLength(10000);
  });

  it('handles a large value with surrounding whitespace', () => {
    const large = 'x'.repeat(5000);
    expect(readSrCommentConfirmText({ value: `\u3000  ${large} \u3000\n` }, null)).toBe(
      large,
    );
  });

  it('handles a large repeated full-width and emoji value', () => {
    const large = 'あ🎉'.repeat(2000);
    expect(readSrCommentConfirmText(null, { value: large })).toBe(large);
  });

  it('handles a large whitespace-only value', () => {
    expect(readSrCommentConfirmText({ value: ' '.repeat(10000) }, null)).toBe('');
    expect(readSrCommentConfirmText({ value: '　'.repeat(10000) }, null)).toBe('');
  });

  it('handles a single character as a boundary value', () => {
    expect(readSrCommentConfirmText({ value: 'a' }, null)).toBe('a');
    expect(readSrCommentConfirmText({ value: ' あ ' }, null)).toBe('あ');
    expect(readSrCommentConfirmText({ value: '🎉' }, null)).toBe('🎉');
  });
});