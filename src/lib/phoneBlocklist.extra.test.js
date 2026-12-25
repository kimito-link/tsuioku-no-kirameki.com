import { describe, it, expect } from 'vitest';
import {
  PHONE_BLOCKLIST_KEY,
  PHONE_BLOCKLIST_MAX,
  COMMENT_AUTHOR_MEMORY_MAX,
  parseBlocklist,
  applyPhoneBlocklist,
  recentPeopleForBlock,
  dropBlockedRows,
  rememberCommentAuthors,
  isBlockedCommentNo,
  isUnknownAuthorCommentNo,
} from './phoneBlocklist.js';

describe('constants', () => {
  it('exposes the storage key and limits from the implementation', () => {
    expect(PHONE_BLOCKLIST_KEY).toBe('nls_phone_blocklist_v1');
    expect(PHONE_BLOCKLIST_MAX).toBe(200);
    expect(COMMENT_AUTHOR_MEMORY_MAX).toBe(600);
  });
});

describe('parseBlocklist', () => {
  it('parses a JSON string array, stringifies, trims and dedupes', () => {
    expect(parseBlocklist('["a"," a ","b",null,1]')).toEqual(['a', 'b', '1']);
  });

  it('accepts a non-string array input directly', () => {
    expect(parseBlocklist([' u1 ', 'u2', 'u1', ''])).toEqual(['u1', 'u2']);
    expect(parseBlocklist([1, 0, true, false])).toEqual(['1', '0', 'true', 'false']);
  });

  it('returns [] for broken JSON strings', () => {
    expect(parseBlocklist('[')).toEqual([]);
    expect(parseBlocklist('not json')).toEqual([]);
    expect(parseBlocklist('')).toEqual([]);
    expect(parseBlocklist('["a",]')).toEqual([]);
  });

  it('returns [] when the parsed / passed value is not an array', () => {
    expect(parseBlocklist('"str"')).toEqual([]);
    expect(parseBlocklist('{}')).toEqual([]);
    expect(parseBlocklist('123')).toEqual([]);
    expect(parseBlocklist('null')).toEqual([]);
    expect(parseBlocklist('true')).toEqual([]);
    expect(parseBlocklist({})).toEqual([]);
    expect(parseBlocklist('str')).toEqual([]);
    expect(parseBlocklist(123)).toEqual([]);
    expect(parseBlocklist(null)).toEqual([]);
    expect(parseBlocklist(undefined)).toEqual([]);
    expect(parseBlocklist(true)).toEqual([]);
  });

  it('returns [] for an empty array / empty JSON array', () => {
    expect(parseBlocklist([])).toEqual([]);
    expect(parseBlocklist('[]')).toEqual([]);
  });

  it('drops null, undefined, empty and whitespace-only entries', () => {
    expect(parseBlocklist([null, undefined, '', '   ', '\t\n', 'x'])).toEqual(['x']);
    expect(parseBlocklist('[null,"","  "]')).toEqual([]);
  });

  it('trims full-width spaces as whitespace', () => {
    expect(parseBlocklist(['　u1　', '　', 'u2'])).toEqual(['u1', 'u2']);
  });

  it('keeps only the first occurrence after trimming', () => {
    expect(parseBlocklist(['a', ' a ', 'a', 'b', ' b '])).toEqual(['a', 'b']);
  });

  it('keeps 64-character ids and drops 65-character and longer ids', () => {
    const id64 = 'x'.repeat(64);
    const id65 = 'y'.repeat(65);
    const id100 = 'z'.repeat(100);
    expect(parseBlocklist([id64, id65, id100, 'ok'])).toEqual([id64, 'ok']);
  });

  it('measures length in UTF-16 code units for emoji', () => {
    const emoji32 = '😀'.repeat(32); // length 64
    const emoji33 = '😀'.repeat(33); // length 66
    expect(emoji32.length).toBe(64);
    expect(parseBlocklist([emoji32, emoji33])).toEqual([emoji32]);
  });

  it('keeps full-width characters and emoji as ids', () => {
    expect(parseBlocklist(['ＡＢＣ', 'あいう', '😀😀', 'ＡＢＣ'])).toEqual(['ＡＢＣ', 'あいう', '😀😀']);
  });

  it('stringifies object elements', () => {
    expect(parseBlocklist([{}])).toEqual(['[object Object]']);
  });

  it('keeps only the last PHONE_BLOCKLIST_MAX entries', () => {
    const input = Array.from({ length: 205 }, (_, i) => `id${i}`);
    const out = parseBlocklist(input);
    expect(out).toHaveLength(200);
    expect(out[0]).toBe('id5');
    expect(out[199]).toBe('id204');
  });

  it('keeps exactly 200 entries unchanged in order', () => {
    const input = Array.from({ length: 200 }, (_, i) => `id${i}`);
    expect(parseBlocklist(input)).toEqual(input);
  });

  it('handles a huge input by keeping the last 200', () => {
    const input = Array.from({ length: 5000 }, (_, i) => `id${i}`);
    const out = parseBlocklist(input);
    expect(out).toHaveLength(200);
    expect(out[0]).toBe('id4800');
    expect(out[199]).toBe('id4999');
  });

  it('does not mutate the input array', () => {
    const input = [' b ', 'a', 'a'];
    const copy = [...input];
    parseBlocklist(input);
    expect(input).toEqual(copy);
  });
});

describe('applyPhoneBlocklist', () => {
  it('returns the same reference for falsy or non-object blobs', () => {
    expect(applyPhoneBlocklist(null, ['u1'])).toBe(null);
    expect(applyPhoneBlocklist(undefined, ['u1'])).toBe(undefined);
    expect(applyPhoneBlocklist(0, ['u1'])).toBe(0);
    expect(applyPhoneBlocklist('', ['u1'])).toBe('');
    expect(applyPhoneBlocklist('blob', ['u1'])).toBe('blob');
    expect(applyPhoneBlocklist(42, ['u1'])).toBe(42);
  });

  it('returns the same reference when blocked is empty or not an array', () => {
    const blob = { commentTimelineMirror: { rows: [{ userId: 'u1' }] } };
    expect(applyPhoneBlocklist(blob, [])).toBe(blob);
    expect(applyPhoneBlocklist(blob, null)).toBe(blob);
    expect(applyPhoneBlocklist(blob, undefined)).toBe(blob);
    expect(applyPhoneBlocklist(blob, 'u1')).toBe(blob);
    expect(applyPhoneBlocklist(blob, {})).toBe(blob);
  });

  it('filters rows and only the known lane tiers (spec example)', () => {
    const blob = {
      commentTimelineMirror: { rows: [{ userId: 'u1' }, { userId: 'u2' }] },
      laneMirror: {
        gift: [{ entry: { userId: 'u1' } }, { userId: 'u3' }],
        other: [{ userId: 'u1' }],
      },
      meta: { note: 'keep' },
    };
    const out = applyPhoneBlocklist(blob, ['u1']);
    expect(out).not.toBe(blob);
    expect(out.commentTimelineMirror.rows).toEqual([{ userId: 'u2' }]);
    expect(out.laneMirror.gift).toEqual([{ userId: 'u3' }]);
    expect(out.laneMirror.other).toEqual([{ userId: 'u1' }]);
    expect(out.laneMirror.other).toBe(blob.laneMirror.other);
    expect(out.meta).toBe(blob.meta);
  });

  it('filters every known lane tier: link, konta, tanu, gift, ad', () => {
    const mk = () => [{ userId: 'u1' }, { userId: 'u2' }];
    const blob = {
      laneMirror: { link: mk(), konta: mk(), tanu: mk(), gift: mk(), ad: mk(), extra: mk() },
    };
    const out = applyPhoneBlocklist(blob, ['u1']);
    for (const tier of ['link', 'konta', 'tanu', 'gift', 'ad']) {
      expect(out.laneMirror[tier]).toEqual([{ userId: 'u2' }]);
    }
    expect(out.laneMirror.extra).toEqual([{ userId: 'u1' }, { userId: 'u2' }]);
  });

  it('matches by entry.userId when userId is missing or falsy', () => {
    const blob = {
      commentTimelineMirror: {
        rows: [
          { entry: { userId: 'u1' } },
          { userId: '', entry: { userId: 'u1' } },
          { entry: { userId: 'u2' } },
          { entry: {} },
          {},
        ],
      },
    };
    const out = applyPhoneBlocklist(blob, ['u1']);
    expect(out.commentTimelineMirror.rows).toEqual([
      { entry: { userId: 'u2' } },
      { entry: {} },
      {},
    ]);
  });

  it('prefers a truthy userId over entry.userId', () => {
    const blob = {
      commentTimelineMirror: {
        rows: [{ userId: 'u2', entry: { userId: 'u1' } }],
      },
    };
    expect(applyPhoneBlocklist(blob, ['u1']).commentTimelineMirror.rows).toEqual([
      { userId: 'u2', entry: { userId: 'u1' } },
    ]);
    expect(applyPhoneBlocklist(blob, ['u2']).commentTimelineMirror.rows).toEqual([]);
  });

  it('keeps null / falsy rows', () => {
    const blob = { commentTimelineMirror: { rows: [null, undefined, 0, { userId: 'u1' }] } };
    const out = applyPhoneBlocklist(blob, ['u1']);
    expect(out.commentTimelineMirror.rows).toEqual([null, undefined, 0]);
  });

  it('does not mutate the original blob', () => {
    const rows = [{ userId: 'u1' }, { userId: 'u2' }];
    const gift = [{ userId: 'u1' }];
    const blob = {
      commentTimelineMirror: { rows, keep: 1 },
      laneMirror: { gift },
    };
    const out = applyPhoneBlocklist(blob, ['u1']);
    expect(blob.commentTimelineMirror.rows).toBe(rows);
    expect(blob.laneMirror.gift).toBe(gift);
    expect(rows).toHaveLength(2);
    expect(gift).toHaveLength(1);
    expect(out.commentTimelineMirror).not.toBe(blob.commentTimelineMirror);
    expect(out.commentTimelineMirror.keep).toBe(1);
    expect(out.laneMirror).not.toBe(blob.laneMirror);
  });

  it('leaves non-array rows and non-object laneMirror as-is', () => {
    const blob1 = { commentTimelineMirror: { rows: 'not-array' }, laneMirror: 'nope' };
    const out1 = applyPhoneBlocklist(blob1, ['u1']);
    expect(out1).not.toBe(blob1);
    expect(out1.commentTimelineMirror).toBe(blob1.commentTimelineMirror);
    expect(out1.laneMirror).toBe('nope');

    const blob2 = { commentTimelineMirror: null, laneMirror: null, other: 1 };
    const out2 = applyPhoneBlocklist(blob2, ['u1']);
    expect(out2).toEqual({ commentTimelineMirror: null, laneMirror: null, other: 1 });

    const blob3 = { laneMirror: { gift: 'not-array', link: [{ userId: 'u1' }] } };
    const out3 = applyPhoneBlocklist(blob3, ['u1']);
    expect(out3.laneMirror.gift).toBe('not-array');
    expect(out3.laneMirror.link).toEqual([]);
  });

  it('still returns a shallow copy when nothing matches', () => {
    const blob = { commentTimelineMirror: { rows: [{ userId: 'u9' }] } };
    const out = applyPhoneBlocklist(blob, ['u1']);
    expect(out).not.toBe(blob);
    expect(out.commentTimelineMirror.rows).toEqual([{ userId: 'u9' }]);
    expect(out.commentTimelineMirror.rows).not.toBe(blob.commentTimelineMirror.rows);
  });

  it('handles a blob with no mirrors at all', () => {
    const blob = { a: 1 };
    const out = applyPhoneBlocklist(blob, ['u1']);
    expect(out).not.toBe(blob);
    expect(out).toEqual({ a: 1 });
  });

  it('matches numeric userIds by string conversion only via blocked strings', () => {
    const blob = { commentTimelineMirror: { rows: [{ userId: 1 }, { userId: '1' }] } };
    const out = applyPhoneBlocklist(blob, ['1']);
    // keep() does set.has(String(r.userId ...)) so both 1 and "1" are removed
    expect(out.commentTimelineMirror.rows).toEqual([]);
  });
});

describe('recentPeopleForBlock', () => {
  it('returns newest first, deduped, with anonymous fallback and 40-char text (spec example)', () => {
    const rows = [
      { userId: 'u1', name: '', text: 't1' },
      { userId: 'u2', text: 'x'.repeat(50) },
      { userId: 'u1', name: 'N', text: 't3' },
    ];
    expect(recentPeopleForBlock(rows, 2)).toEqual([
      { userId: 'u1', name: 'N', text: 't3' },
      { userId: 'u2', name: '匿名', text: 'x'.repeat(40) },
    ]);
  });

  it('returns [] for non-array, null, undefined and empty inputs', () => {
    expect(recentPeopleForBlock(null)).toEqual([]);
    expect(recentPeopleForBlock(undefined)).toEqual([]);
    expect(recentPeopleForBlock('rows')).toEqual([]);
    expect(recentPeopleForBlock({})).toEqual([]);
    expect(recentPeopleForBlock([])).toEqual([]);
  });

  it('skips rows with empty, whitespace-only or missing userId, and null rows', () => {
    const rows = [
      { userId: '', name: 'A', text: 'a' },
      { userId: '   ', name: 'B', text: 'b' },
      { name: 'C', text: 'c' },
      null,
      undefined,
      { userId: ' u1 ', name: 'D', text: 'd' },
    ];
    expect(recentPeopleForBlock(rows)).toEqual([{ userId: 'u1', name: 'D', text: 'd' }]);
  });

  it('trims userId but not name or text beyond the 40-char slice', () => {
    const rows = [{ userId: '  u1  ', name: ' 名前 ', text: '  hello  ' }];
    expect(recentPeopleForBlock(rows)).toEqual([
      { userId: 'u1', name: ' 名前 ', text: '  hello  ' },
    ]);
  });

  it('uses 匿名 only when name is falsy', () => {
    const rows = [
      { userId: 'u1', name: null, text: '' },
      { userId: 'u2', name: 0, text: '' },
      { userId: 'u3', name: ' ', text: '' },
    ];
    expect(recentPeopleForBlock(rows)).toEqual([
      { userId: 'u3', name: ' ', text: '' },
      { userId: 'u2', name: '匿名', text: '' },
      { userId: 'u1', name: '匿名', text: '' },
    ]);
  });

  it('stringifies name and text and treats falsy text as empty', () => {
    const rows = [
      { userId: 'u1', name: 123, text: 0 },
      { userId: 'u2', name: 'N', text: 456 },
    ];
    expect(recentPeopleForBlock(rows)).toEqual([
      { userId: 'u2', name: 'N', text: '456' },
      { userId: 'u1', name: '123', text: '' },
    ]);
  });

  it('slices text to exactly 40 characters', () => {
    const rows = [
      { userId: 'u1', name: 'A', text: 'a'.repeat(40) },
      { userId: 'u2', name: 'B', text: 'b'.repeat(41) },
      { userId: 'u3', name: 'C', text: 'c'.repeat(39) },
    ];
    const out = recentPeopleForBlock(rows);
    expect(out[0].text).toBe('c'.repeat(39));
    expect(out[1].text).toBe('b'.repeat(40));
    expect(out[2].text).toBe('a'.repeat(40));
  });

  it('slices emoji text by UTF-16 code units', () => {
    const rows = [{ userId: 'u1', name: 'A', text: '😀'.repeat(50) }];
    expect(recentPeopleForBlock(rows)[0].text).toBe('😀'.repeat(20));
  });

  it('keeps full-width text intact up to 40 characters', () => {
    const rows = [{ userId: 'u1', name: 'Ａ', text: 'あ'.repeat(50) }];
    expect(recentPeopleForBlock(rows)[0].text).toBe('あ'.repeat(40));
  });

  it('defaults to at most 15 people, newest first', () => {
    const rows = Array.from({ length: 20 }, (_, i) => ({
      userId: `u${i}`,
      name: `N${i}`,
      text: `t${i}`,
    }));
    const out = recentPeopleForBlock(rows);
    expect(out).toHaveLength(15);
    expect(out[0].userId).toBe('u19');
    expect(out[14].userId).toBe('u5');
  });

  it('respects max = 0 and negative max', () => {
    const rows = [{ userId: 'u1', name: 'A', text: 't' }];
    expect(recentPeopleForBlock(rows, 0)).toEqual([]);
    expect(recentPeopleForBlock(rows, -1)).toEqual([]);
  });

  it('returns all distinct people when max exceeds the count', () => {
    const rows = [
      { userId: 'u1', name: 'A', text: '1' },
      { userId: 'u2', name: 'B', text: '2' },
    ];
    expect(recentPeopleForBlock(rows, 100)).toHaveLength(2);
  });

  it('does not mutate the input rows', () => {
    const rows = [{ userId: 'u1', name: 'A', text: 't' }];
    recentPeopleForBlock(rows);
    expect(rows).toEqual([{ userId: 'u1', name: 'A', text: 't' }]);
  });
});

describe('dropBlockedRows', () => {
  it('returns [] when rows is not an array', () => {
    expect(dropBlockedRows(null, ['u1'])).toEqual([]);
    expect(dropBlockedRows(undefined, ['u1'])).toEqual([]);
    expect(dropBlockedRows('rows', ['u1'])).toEqual([]);
    expect(dropBlockedRows({}, ['u1'])).toEqual([]);
    expect(dropBlockedRows(42, ['u1'])).toEqual([]);
  });

  it('returns the same reference when blocked is empty or not an array', () => {
    const rows = [{ userId: 'u1' }];
    expect(dropBlockedRows(rows, [])).toBe(rows);
    expect(dropBlockedRows(rows, null)).toBe(rows);
    expect(dropBlockedRows(rows, undefined)).toBe(rows);
    expect(dropBlockedRows(rows, 'u1')).toBe(rows);
  });

  it('drops rows whose userId is blocked and returns a new array otherwise', () => {
    const rows = [{ userId: 'u1' }, { userId: 'u2' }, { userId: 'u1' }];
    const out = dropBlockedRows(rows, ['u1']);
    expect(out).toEqual([{ userId: 'u2' }]);
    expect(out).not.toBe(rows);
    expect(rows).toHaveLength(3);
  });

  it('does not drop rows matched only via entry.userId', () => {
    const rows = [{ entry: { userId: 'u1' } }, { userId: 'u2' }];
    expect(dropBlockedRows(rows, ['u1'])).toEqual(rows);
  });

  it('keeps rows with missing userId and null rows unless "" is blocked', () => {
    const rows = [{}, { name: 'A' }, null, undefined];
    expect(dropBlockedRows(rows, ['u1'])).toEqual(rows);
    expect(dropBlockedRows(rows, [''])).toEqual([]);
  });

  it('matches numeric userIds by string conversion', () => {
    const rows = [{ userId: 1 }, { userId: '2' }];
    expect(dropBlockedRows(rows, ['1'])).toEqual([{ userId: '2' }]);
  });

  it('handles emoji and full-width userIds exactly', () => {
    const rows = [{ userId: '😀' }, { userId: 'ＡＢ' }, { userId: 'u1' }];
    expect(dropBlockedRows(rows, ['😀', 'ＡＢ'])).toEqual([{ userId: 'u1' }]);
    expect(dropBlockedRows(rows, ['😀 '])).toEqual(rows);
  });

  it('returns a new empty array when every row is blocked', () => {
    const rows = [{ userId: 'u1' }];
    const out = dropBlockedRows(rows, ['u1']);
    expect(out).toEqual([]);
    expect(out).not.toBe(rows);
  });
});

describe('rememberCommentAuthors', () => {
  it('remembers only valid rows, moves repeats to newest, and trims by max (spec example)', () => {
    const map = new Map();
    const rows = [
      { no: 1, userId: 'a' },
      { no: 'x', userId: 'b' },
      { no: 2, userId: ' ' },
      { no: 3, userId: 'c' },
      { no: 1, userId: 'd' },
    ];
    const out = rememberCommentAuthors(map, rows, 2);
    expect(out).toBe(map);
    expect([...map.entries()]).toEqual([
      ['3', 'c'],
      ['1', 'd'],
    ]);
  });

  it('returns the passed value unchanged when map is not a Map', () => {
    const notMap = {};
    expect(rememberCommentAuthors(notMap, [{ no: 1, userId: 'a' }])).toBe(notMap);
    expect(rememberCommentAuthors(null, [{ no: 1, userId: 'a' }])).toBe(null);
    expect(rememberCommentAuthors(undefined, [{ no: 1, userId: 'a' }])).toBe(undefined);
    expect(rememberCommentAuthors('map', [{ no: 1, userId: 'a' }])).toBe('map');
  });

  it('returns the same Map unchanged when rows is not an array', () => {
    const map = new Map([['1', 'a']]);
    expect(rememberCommentAuthors(map, null)).toBe(map);
    expect(rememberCommentAuthors(map, 'rows')).toBe(map);
    expect(rememberCommentAuthors(map, {})).toBe(map);
    expect([...map.entries()]).toEqual([['1', 'a']]);
  });

  it('accepts 1 to 10 digit numbers and rejects everything else', () => {
    const map = new Map();
    rememberCommentAuthors(map, [
      { no: 0, userId: 'zero' },
      { no: '007', userId: 'bond' },
      { no: '1234567890', userId: 'ten' },
      { no: '12345678901', userId: 'eleven' },
      { no: -1, userId: 'neg' },
      { no: 1.5, userId: 'float' },
      { no: ' 1', userId: 'space-before' },
      { no: '1 ', userId: 'space-after' },
      { no: '', userId: 'empty' },
      { no: null, userId: 'null-no' },
      { no: undefined, userId: 'undef-no' },
      { no: '１２３', userId: 'fullwidth' },
      { no: '1a', userId: 'mixed' },
    ]);
    expect([...map.entries()]).toEqual([
      ['0', 'zero'],
      ['007', 'bond'],
      ['1234567890', 'ten'],
    ]);
  });

  it('trims userId and skips empty userIds', () => {
    const map = new Map();
    rememberCommentAuthors(map, [
      { no: 1, userId: '  a  ' },
      { no: 2, userId: '' },
      { no: 3, userId: '　' },
      { no: 4, userId: null },
      { no: 5 },
      null,
      undefined,
      {},
    ]);
    expect([...map.entries()]).toEqual([['1', 'a']]);
  });

  it('keeps emoji and full-width userIds after trimming', () => {
    const map = new Map();
    rememberCommentAuthors(map, [
      { no: 1, userId: ' 😀 ' },
      { no: 2, userId: 'ＡＢ' },
    ]);
    expect([...map.entries()]).toEqual([
      ['1', '😀'],
      ['2', 'ＡＢ'],
    ]);
  });

  it('evicts the oldest entries when exceeding max', () => {
    const map = new Map();
    rememberCommentAuthors(
      map,
      [
        { no: 1, userId: 'a' },
        { no: 2, userId: 'b' },
        { no: 3, userId: 'c' },
        { no: 4, userId: 'd' },
      ],
      3,
    );
    expect([...map.entries()]).toEqual([
      ['2', 'b'],
      ['3', 'c'],
      ['4', 'd'],
    ]);
  });

  it('with max = 0 remembers nothing', () => {
    const map = new Map();
    rememberCommentAuthors(map, [{ no: 1, userId: 'a' }], 0);
    expect(map.size).toBe(0);
  });

  it('also evicts pre-existing oldest entries when the map already exceeds max', () => {
    const map = new Map([
      ['1', 'a'],
      ['2', 'b'],
      ['3', 'c'],
    ]);
    rememberCommentAuthors(map, [{ no: 4, userId: 'd' }], 2);
    expect([...map.entries()]).toEqual([
      ['3', 'c'],
      ['4', 'd'],
    ]);
  });

  it('uses the default max so a small batch is fully kept', () => {
    const map = new Map();
    const rows = Array.from({ length: 10 }, (_, i) => ({ no: i + 1, userId: `u${i}` }));
    rememberCommentAuthors(map, rows);
    expect(map.size).toBe(10);
  });
});

describe('isBlockedCommentNo', () => {
  it('is true when the remembered author is blocked', () => {
    const map = new Map([
      ['1', 'u1'],
      ['2', 'u2'],
    ]);
    expect(isBlockedCommentNo(map, '1', ['u1'])).toBe(true);
    expect(isBlockedCommentNo(map, 1, ['u1', 'u9'])).toBe(true);
    expect(isBlockedCommentNo(map, '2', ['u1'])).toBe(false);
  });

  it('is false for unknown numbers', () => {
    const map = new Map([['1', 'u1']]);
    expect(isBlockedCommentNo(map, '999', ['u1'])).toBe(false);
    expect(isBlockedCommentNo(map, '', ['u1'])).toBe(false);
    expect(isBlockedCommentNo(map, null, ['u1'])).toBe(false);
    expect(isBlockedCommentNo(map, undefined, ['u1'])).toBe(false);
  });

  it('is false when blocked is empty or not an array', () => {
    const map = new Map([['1', 'u1']]);
    expect(isBlockedCommentNo(map, '1', [])).toBe(false);
    expect(isBlockedCommentNo(map, '1', null)).toBe(false);
    expect(isBlockedCommentNo(map, '1', undefined)).toBe(false);
    expect(isBlockedCommentNo(map, '1', 'u1')).toBe(false);
  });

  it('is false when map is not a Map', () => {
    expect(isBlockedCommentNo(null, '1', ['u1'])).toBe(false);
    expect(isBlockedCommentNo(undefined, '1', ['u1'])).toBe(false);
    expect(isBlockedCommentNo({}, '1', ['u1'])).toBe(false);
    expect(isBlockedCommentNo('map', '1', ['u1'])).toBe(false);
  });

  it('requires an exact blocked match', () => {
    const map = new Map([['1', 'u1']]);
    expect(isBlockedCommentNo(map, '1', [' u1', 'u1 '])).toBe(false);
    expect(isBlockedCommentNo(map, '1', ['U1'])).toBe(false);
  });

  it('works end-to-end with rememberCommentAuthors', () => {
    const map = new Map();
    rememberCommentAuthors(map, [
      { no: 10, userId: 'blocked-user' },
      { no: 11, userId: 'normal-user' },
    ]);
    expect(isBlockedCommentNo(map, '10', ['blocked-user'])).toBe(true);
    expect(isBlockedCommentNo(map, '11', ['blocked-user'])).toBe(false);
    expect(isBlockedCommentNo(map, '12', ['blocked-user'])).toBe(false);
  });
});

describe('isUnknownAuthorCommentNo', () => {
  it('隠す人がいるときだけ、書いた人をまだ覚えていない番号で true', () => {
    const map = new Map([['5', 'a']]);
    expect(isUnknownAuthorCommentNo(map, '6', ['b'])).toBe(true);
    expect(isUnknownAuthorCommentNo(map, '5', ['b'])).toBe(false);
    expect(isUnknownAuthorCommentNo(map, '6', [])).toBe(false);
    expect(isUnknownAuthorCommentNo(null, '6', ['b'])).toBe(false);
  });
});

describe('rememberCommentAuthors keepNoAuthor', () => {
  it('書いた人の無い行の番号を空で覚え、隠す判定には使わない・覚えている人は上書きしない', () => {
    const map = new Map([['2', 'a']]);
    rememberCommentAuthors(map, [{ no: 1 }, { no: 2, userId: '' }, { no: 'x' }], COMMENT_AUTHOR_MEMORY_MAX, { keepNoAuthor: true });
    expect([...map.entries()]).toEqual([['2', 'a'], ['1', '']]);
    expect(isBlockedCommentNo(map, '1', [''])).toBe(false);
    expect(isUnknownAuthorCommentNo(map, '1', ['b'])).toBe(false);
  });
});
