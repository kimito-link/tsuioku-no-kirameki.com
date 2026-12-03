import { describe, it, expect } from 'vitest';
import { isEtagMatch } from './statusEtag.js';

describe('isEtagMatch - exact match / mismatch', () => {
  it('matches identical quoted etags', () => {
    expect(isEtagMatch('"syn-etag-1"', '"syn-etag-1"')).toBe(true);
    expect(isEtagMatch('"a"', '"a"')).toBe(true);
    expect(isEtagMatch('"syn-etag-1"', '"syn-etag-2"')).toBe(false);
    expect(isEtagMatch('"syn-etag-2"', '"syn-etag-1"')).toBe(false);
  });

  it('matches identical unquoted values, and a lone quote char as a value', () => {
    expect(isEtagMatch('syn-plain-1', 'syn-plain-1')).toBe(true);
    expect(isEtagMatch('syn-plain-1', 'syn-plain-2')).toBe(false);
    expect(isEtagMatch('"', '"')).toBe(true);
    expect(isEtagMatch('""', '"')).toBe(false);
  });

  it('treats an empty quoted string "" as a non-empty etag', () => {
    expect(isEtagMatch('""', '""')).toBe(true);
    expect(isEtagMatch('""', '"syn-1"')).toBe(false);
    expect(isEtagMatch('"syn-1"', '""')).toBe(false);
    expect(isEtagMatch('""', 'W/""')).toBe(true);
  });

  it('is case-sensitive', () => {
    expect(isEtagMatch('"AbC-1"', '"AbC-1"')).toBe(true);
    expect(isEtagMatch('"ABC-1"', '"abc-1"')).toBe(false);
    expect(isEtagMatch('"abc-1"', '"ABC-1"')).toBe(false);
  });
});

describe('isEtagMatch - weak comparison (W/ prefix, both sides)', () => {
  it('strips W/ from the etag side, the header side, and both sides', () => {
    expect(isEtagMatch('"syn-1"', 'W/"syn-1"')).toBe(true);
    expect(isEtagMatch('W/"syn-1"', '"syn-1"')).toBe(true);
    expect(isEtagMatch('W/"syn-1"', 'W/"syn-1"')).toBe(true);
    expect(isEtagMatch('W/"syn-1"', 'W/"syn-2"')).toBe(false);
    expect(isEtagMatch('W/"syn-1"', '"syn-2"')).toBe(false);
  });

  it('strips W/ inside a comma-separated list', () => {
    expect(isEtagMatch('W/"syn-1", W/"syn-2"', '"syn-2"')).toBe(true);
    expect(isEtagMatch('"syn-1", W/"syn-2"', 'W/"syn-1"')).toBe(true);
    expect(isEtagMatch('W/"syn-1", W/"syn-2"', '"syn-3"')).toBe(false);
  });

  it('does not strip a lowercase w/ prefix', () => {
    expect(isEtagMatch('w/"syn-1"', '"syn-1"')).toBe(false);
    expect(isEtagMatch('"syn-1"', 'w/"syn-1"')).toBe(false);
    expect(isEtagMatch('w/"syn-1"', 'w/"syn-1"')).toBe(true);
  });

  it('strips W/ only once', () => {
    expect(isEtagMatch('W/W/"syn-1"', '"syn-1"')).toBe(false);
    expect(isEtagMatch('"syn-1"', 'W/W/"syn-1"')).toBe(false);
    expect(isEtagMatch('W/W/"syn-1"', 'W/W/"syn-1"')).toBe(true);
  });

  it('does not re-trim after stripping W/, so a space after W/ breaks the match', () => {
    expect(isEtagMatch('W/ "syn-1"', '"syn-1"')).toBe(false);
    expect(isEtagMatch('"syn-1"', 'W/ "syn-1"')).toBe(false);
    expect(isEtagMatch('W/\t"syn-1"', '"syn-1"')).toBe(false);
    expect(isEtagMatch('W/ "syn-1"', 'W/ "syn-1"')).toBe(true);
  });

  it('does not strip a full-width Ｗ/ prefix', () => {
    expect(isEtagMatch('Ｗ/"syn-1"', '"syn-1"')).toBe(false);
    expect(isEtagMatch('"syn-1"', 'Ｗ/"syn-1"')).toBe(false);
    expect(isEtagMatch('Ｗ/"syn-1"', 'Ｗ/"syn-1"')).toBe(true);
  });

  it('treats an etag that is only W/ as empty', () => {
    expect(isEtagMatch('"syn-1"', 'W/')).toBe(false);
    expect(isEtagMatch('"syn-1"', ' W/ ')).toBe(false);
    expect(isEtagMatch('"syn-1"', 'W/   ')).toBe(false);
    expect(isEtagMatch('*', 'W/')).toBe(false);
    expect(isEtagMatch('W/', '"syn-1"')).toBe(false);
  });
});

describe('isEtagMatch - comma-separated lists and surrounding whitespace', () => {
  it('matches any one value in the list', () => {
    expect(isEtagMatch('"syn-1", "syn-2", "syn-3"', '"syn-1"')).toBe(true);
    expect(isEtagMatch('"syn-1", "syn-2", "syn-3"', '"syn-2"')).toBe(true);
    expect(isEtagMatch('"syn-1", "syn-2", "syn-3"', '"syn-3"')).toBe(true);
    expect(isEtagMatch('"syn-1", "syn-2", "syn-3"', '"syn-4"')).toBe(false);
    expect(isEtagMatch('"syn-1","syn-2"', '"syn-2"')).toBe(true);
  });

  it('ignores whitespace around the header and around each list item', () => {
    expect(isEtagMatch('  "syn-1"  ', '"syn-1"')).toBe(true);
    expect(isEtagMatch('"syn-1"', '  "syn-1"  ')).toBe(true);
    expect(isEtagMatch('  "syn-1"  ,  "syn-2"  ', '"syn-2"')).toBe(true);
    expect(isEtagMatch('\t"syn-1"\n,\r\n"syn-2"\t', '"syn-2"')).toBe(true);
    expect(isEtagMatch('\u00A0"syn-1"\u00A0', '"syn-1"')).toBe(true);
    expect(isEtagMatch('\u3000"syn-1"\u3000', '"syn-1"')).toBe(true);
    expect(isEtagMatch('"syn-1"', '\u3000"syn-1"\u3000')).toBe(true);
  });

  it('tolerates empty items from leading, trailing, and doubled commas', () => {
    expect(isEtagMatch(', "syn-2"', '"syn-2"')).toBe(true);
    expect(isEtagMatch('"syn-2",', '"syn-2"')).toBe(true);
    expect(isEtagMatch('"syn-1",,"syn-2"', '"syn-2"')).toBe(true);
    expect(isEtagMatch(',', '"syn-2"')).toBe(false);
    expect(isEtagMatch(', ,', '"syn-2"')).toBe(false);
    expect(isEtagMatch(',,,', '"syn-2"')).toBe(false);
  });

  it('keeps whitespace inside the quotes significant', () => {
    expect(isEtagMatch('"syn 1"', '"syn 1"')).toBe(true);
    expect(isEtagMatch('"syn  1"', '"syn 1"')).toBe(false);
    expect(isEtagMatch('" syn-1"', '"syn-1"')).toBe(false);
    expect(isEtagMatch('"syn-1 "', '"syn-1"')).toBe(false);
    expect(isEtagMatch('"\u3000syn-1"', '"syn-1"')).toBe(false);
  });
});

describe('isEtagMatch - "*" wildcard', () => {
  it('matches when the whole header is a single *', () => {
    expect(isEtagMatch('*', '"syn-1"')).toBe(true);
    expect(isEtagMatch(' * ', '"syn-1"')).toBe(true);
    expect(isEtagMatch('\t*\n', '"syn-1"')).toBe(true);
    expect(isEtagMatch('\u3000*\u3000', '"syn-1"')).toBe(true);
    expect(isEtagMatch('*', '*')).toBe(true);
  });

  it('does not match * when the etag side is empty or non-string', () => {
    expect(isEtagMatch('*', '')).toBe(false);
    expect(isEtagMatch('*', '   ')).toBe(false);
    expect(isEtagMatch('*', null)).toBe(false);
    expect(isEtagMatch('*', undefined)).toBe(false);
    expect(isEtagMatch('*', 123)).toBe(false);
  });

  it('does not treat * inside a list as a wildcard', () => {
    expect(isEtagMatch('*, "syn-1"', '"syn-2"')).toBe(false);
    expect(isEtagMatch('"syn-1", *', '"syn-2"')).toBe(false);
    expect(isEtagMatch('*, *', '"syn-1"')).toBe(false);
    expect(isEtagMatch('*, "syn-1"', '"syn-1"')).toBe(true);
    expect(isEtagMatch('"syn-1", *', '"syn-1"')).toBe(true);
  });

  it('does not treat look-alikes of * as a wildcard', () => {
    expect(isEtagMatch('**', '"syn-1"')).toBe(false);
    expect(isEtagMatch('* *', '"syn-1"')).toBe(false);
    expect(isEtagMatch('W/*', '"syn-1"')).toBe(false);
    expect(isEtagMatch('"*"', '"syn-1"')).toBe(false);
    expect(isEtagMatch('"*"', '"*"')).toBe(true);
  });

  it('matches a literal * etag appearing as a list item', () => {
    expect(isEtagMatch('"syn-1", *', '*')).toBe(true);
    expect(isEtagMatch('"syn-1", "syn-2"', '*')).toBe(false);
  });
});

describe('isEtagMatch - empty and non-string inputs return false', () => {
  it('returns false when the etag is empty or whitespace only', () => {
    expect(isEtagMatch('"syn-1"', '')).toBe(false);
    expect(isEtagMatch('"syn-1"', '   ')).toBe(false);
    expect(isEtagMatch('"syn-1"', '\t\r\n')).toBe(false);
    expect(isEtagMatch('"syn-1"', '\u3000')).toBe(false);
  });

  it('returns false when the header is empty or whitespace only', () => {
    expect(isEtagMatch('', '"syn-1"')).toBe(false);
    expect(isEtagMatch('   ', '"syn-1"')).toBe(false);
    expect(isEtagMatch('\t\r\n', '"syn-1"')).toBe(false);
    expect(isEtagMatch('\u3000', '"syn-1"')).toBe(false);
    expect(isEtagMatch('', '')).toBe(false);
  });

  it('returns false for null / undefined on either side', () => {
    expect(isEtagMatch(null, '"syn-1"')).toBe(false);
    expect(isEtagMatch(undefined, '"syn-1"')).toBe(false);
    expect(isEtagMatch('"syn-1"', null)).toBe(false);
    expect(isEtagMatch('"syn-1"', undefined)).toBe(false);
    expect(isEtagMatch(null, null)).toBe(false);
    expect(isEtagMatch(undefined, undefined)).toBe(false);
    expect(isEtagMatch(null, undefined)).toBe(false);
  });

  it('returns false for non-string types on either side, without coercion', () => {
    expect(isEtagMatch(123, '"syn-1"')).toBe(false);
    expect(isEtagMatch('"syn-1"', 123)).toBe(false);
    expect(isEtagMatch(123, 123)).toBe(false);
    expect(isEtagMatch(0, 0)).toBe(false);
    expect(isEtagMatch(NaN, NaN)).toBe(false);
    expect(isEtagMatch(true, '"syn-1"')).toBe(false);
    expect(isEtagMatch('"syn-1"', true)).toBe(false);
    expect(isEtagMatch(false, false)).toBe(false);
    expect(isEtagMatch(123n, 123n)).toBe(false);
    expect(isEtagMatch(['"syn-1"'], '"syn-1"')).toBe(false);
    expect(isEtagMatch('"syn-1"', ['"syn-1"'])).toBe(false);
    expect(isEtagMatch({ toString: () => '"syn-1"' }, '"syn-1"')).toBe(false);
    expect(isEtagMatch('"syn-1"', { toString: () => '"syn-1"' })).toBe(false);
    expect(isEtagMatch(Symbol('syn-1'), '"syn-1"')).toBe(false);
    expect(isEtagMatch('"syn-1"', Symbol('syn-1'))).toBe(false);
    expect(isEtagMatch(Object.create(null), '"syn-1"')).toBe(false);
  });
});

describe('isEtagMatch - quotes must match exactly', () => {
  it('does not match when only one side is quoted', () => {
    expect(isEtagMatch('"syn-1"', 'syn-1')).toBe(false);
    expect(isEtagMatch('syn-1', '"syn-1"')).toBe(false);
    expect(isEtagMatch('"syn-1", "syn-2"', 'syn-2')).toBe(false);
  });

  it('does not match different quote characters or missing quotes', () => {
    expect(isEtagMatch("'syn-1'", '"syn-1"')).toBe(false);
    expect(isEtagMatch('"syn-1"', "'syn-1'")).toBe(false);
    expect(isEtagMatch("'syn-1'", "'syn-1'")).toBe(true);
    expect(isEtagMatch('"syn-1', '"syn-1"')).toBe(false);
    expect(isEtagMatch('syn-1"', '"syn-1"')).toBe(false);
    expect(isEtagMatch('＂syn-1＂', '"syn-1"')).toBe(false);
    expect(isEtagMatch('＂syn-1＂', '＂syn-1＂')).toBe(true);
  });
});

describe('isEtagMatch - full-width characters and emoji', () => {
  it('does not fold full-width characters to half-width', () => {
    expect(isEtagMatch('"ｓｙｎ-１"', '"syn-1"')).toBe(false);
    expect(isEtagMatch('"syn-1"', '"ｓｙｎ-１"')).toBe(false);
    expect(isEtagMatch('"ｓｙｎ-１"', '"ｓｙｎ-１"')).toBe(true);
    expect(isEtagMatch('"syn\uFF0D1"', '"syn-1"')).toBe(false);
  });

  it('matches emoji etags only when exactly equal', () => {
    expect(isEtagMatch('"syn-😀-1"', '"syn-😀-1"')).toBe(true);
    expect(isEtagMatch('"syn-😀-1"', '"syn-😃-1"')).toBe(false);
    expect(isEtagMatch('"🎉"', '"🎉"')).toBe(true);
    expect(isEtagMatch('"🎉"', '"🎊"')).toBe(false);
    expect(isEtagMatch('"syn-👨‍👩‍👧-1"', '"syn-👨‍👩‍👧-1"')).toBe(true);
    expect(isEtagMatch('"syn-👨‍👩‍👧-1"', '"syn-👨‍👩‍👦-1"')).toBe(false);
    expect(isEtagMatch('"syn-1", "syn-😀-2"', '"syn-😀-2"')).toBe(true);
  });
});

describe('isEtagMatch - huge values', () => {
  it('matches a very long etag exactly and rejects a last-character difference', () => {
    const longId = 'syn-' + 'a'.repeat(10000);
    const longEtag = '"' + longId + '"';
    expect(isEtagMatch(longEtag, longEtag)).toBe(true);
    expect(isEtagMatch(longEtag, '"' + longId + 'b"')).toBe(false);
    expect(isEtagMatch('"' + longId + 'b"', longEtag)).toBe(false);
    expect(isEtagMatch('W/' + longEtag, longEtag)).toBe(true);
  });

  it('finds the target at the end of a very long list, and reports absence', () => {
    const parts = [];
    for (let i = 0; i < 500; i += 1) parts.push('"syn-item-' + i + '"');
    const header = parts.join(', ');
    expect(isEtagMatch(header, '"syn-item-499"')).toBe(true);
    expect(isEtagMatch(header, '"syn-item-0"')).toBe(true);
    expect(isEtagMatch(header, '"syn-item-500"')).toBe(false);
  });

  it('handles very long whitespace padding and a very long whitespace-only header', () => {
    const pad = ' '.repeat(5000);
    expect(isEtagMatch(pad + '"syn-1"' + pad, '"syn-1"')).toBe(true);
    expect(isEtagMatch(' '.repeat(10000), '"syn-1"')).toBe(false);
    expect(isEtagMatch('"syn-1"', ' '.repeat(10000))).toBe(false);
  });
});