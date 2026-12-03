import { describe, it, expect } from 'vitest';
import { extractPairsFromBinaryUtf8 } from './interceptBinaryTextExtract.js';

describe('extractPairsFromBinaryUtf8', () => {
  describe('null / undefined / empty / short inputs', () => {
    it('returns [] for null', () => {
      expect(extractPairsFromBinaryUtf8(null)).toEqual([]);
    });

    it('returns [] for undefined', () => {
      expect(extractPairsFromBinaryUtf8(undefined)).toEqual([]);
    });

    it('returns [] for empty string', () => {
      expect(extractPairsFromBinaryUtf8('')).toEqual([]);
    });

    it('returns [] for a string shorter than 4 characters', () => {
      expect(extractPairsFromBinaryUtf8('a')).toEqual([]);
      expect(extractPairsFromBinaryUtf8('ab')).toEqual([]);
      expect(extractPairsFromBinaryUtf8('abc')).toEqual([]);
      expect(extractPairsFromBinaryUtf8('"no')).toEqual([]);
    });

    it('returns [] for exactly 4 characters with no pair', () => {
      expect(extractPairsFromBinaryUtf8('abcd')).toEqual([]);
      expect(extractPairsFromBinaryUtf8('    ')).toEqual([]);
      expect(extractPairsFromBinaryUtf8('"no"')).toEqual([]);
    });

    it('returns [] for whitespace-only and control-like strings', () => {
      expect(extractPairsFromBinaryUtf8('     ')).toEqual([]);
      expect(extractPairsFromBinaryUtf8('\n\t\r\n')).toEqual([]);
      expect(extractPairsFromBinaryUtf8('\0\0\0\0\0')).toEqual([]);
    });

    it('returns [] for non-string abnormal inputs that yield no match', () => {
      expect(extractPairsFromBinaryUtf8(0)).toEqual([]);
      expect(extractPairsFromBinaryUtf8(12345)).toEqual([]);
      expect(extractPairsFromBinaryUtf8(true)).toEqual([]);
      expect(extractPairsFromBinaryUtf8([])).toEqual([]);
      expect(extractPairsFromBinaryUtf8({})).toEqual([]);
    });
  });

  describe('uid only / no only', () => {
    it('returns [] when only uid is present', () => {
      expect(extractPairsFromBinaryUtf8('"uid":"abcde"')).toEqual([]);
      expect(extractPairsFromBinaryUtf8('"user_id":"syn_user_01"')).toEqual([]);
    });

    it('returns [] when only no is present', () => {
      expect(extractPairsFromBinaryUtf8('"no":123')).toEqual([]);
      expect(extractPairsFromBinaryUtf8('"commentNo":42')).toEqual([]);
    });

    it('returns [] when text contains neither key', () => {
      expect(extractPairsFromBinaryUtf8('hello world, this is a synthetic text')).toEqual([]);
      expect(extractPairsFromBinaryUtf8('{"name":"synthetic","value":12345}')).toEqual([]);
    });
  });

  describe('basic pairing', () => {
    it('extracts a pair when uid comes before no', () => {
      expect(extractPairsFromBinaryUtf8('"uid":"abcde" "no":123')).toEqual([
        { no: '123', uid: 'abcde' },
      ]);
    });

    it('extracts a pair when no comes before uid', () => {
      expect(extractPairsFromBinaryUtf8('"no":123 "uid":"abcde"')).toEqual([
        { no: '123', uid: 'abcde' },
      ]);
    });

    it('returns no as a string and preserves leading zeros', () => {
      expect(extractPairsFromBinaryUtf8('"uid":"abcde" "no":0012')).toEqual([
        { no: '0012', uid: 'abcde' },
      ]);
    });

    it('extracts a pair embedded in binary-like noise', () => {
      const text = '\x00\x01\x02"uid":"syn01" \xff\xfe "no":7 \x00\x03';
      expect(extractPairsFromBinaryUtf8(text)).toEqual([{ no: '7', uid: 'syn01' }]);
    });

    it('pairs each uid with the nearest no and keeps uid order', () => {
      const text = '"no":1 "uid":"aaaaa" "no":2 "uid":"bbbbb"';
      // aaaaa is closer to no:1 / no:2 depending on position; check via nearest rule:
      // positions: no:1 at 0, aaaaa uid at 8, no:2 after, bbbbb last and nearest to no:2
      const result = extractPairsFromBinaryUtf8(text);
      expect(result).toHaveLength(2);
      expect(result[0].uid).toBe('aaaaa');
      expect(result[1].uid).toBe('bbbbb');
      expect(result[1].no).toBe('2');
    });

    it('allows the same no to be paired with multiple uids', () => {
      const text = '"uid":"aaaaa" "no":99 "uid":"bbbbb"';
      expect(extractPairsFromBinaryUtf8(text)).toEqual([
        { no: '99', uid: 'aaaaa' },
        { no: '99', uid: 'bbbbb' },
      ]);
    });

    it('chooses the nearer no even when it appears later', () => {
      const uidPart = '"uid":"abcde"';
      const text = `"no":111${' '.repeat(50)}${uidPart} "no":222`;
      expect(extractPairsFromBinaryUtf8(text)).toEqual([{ no: '222', uid: 'abcde' }]);
    });

    it('is repeatable across calls (no shared global regex state)', () => {
      const text = '"uid":"abcde" "no":5';
      expect(extractPairsFromBinaryUtf8(text)).toEqual([{ no: '5', uid: 'abcde' }]);
      expect(extractPairsFromBinaryUtf8(text)).toEqual([{ no: '5', uid: 'abcde' }]);
    });
  });

  describe('key name variations', () => {
    it.each([
      'user_id',
      'userId',
      'uid',
      'hashed_user_id',
      'hashedUserId',
      'raw_user_id',
    ])('accepts uid key "%s"', (key) => {
      expect(extractPairsFromBinaryUtf8(`"${key}":"syn01" "no":10`)).toEqual([
        { no: '10', uid: 'syn01' },
      ]);
    });

    it.each(['no', 'commentNo', 'comment_no'])('accepts no key "%s"', (key) => {
      expect(extractPairsFromBinaryUtf8(`"uid":"syn01" "${key}":20`)).toEqual([
        { no: '20', uid: 'syn01' },
      ]);
    });

    it('accepts a combination of variant keys', () => {
      expect(
        extractPairsFromBinaryUtf8('"hashed_user_id":"hash_abc01" "comment_no":77'),
      ).toEqual([{ no: '77', uid: 'hash_abc01' }]);
      expect(extractPairsFromBinaryUtf8('"raw_user_id":"raw_zz999" "commentNo":78')).toEqual([
        { no: '78', uid: 'raw_zz999' },
      ]);
    });

    it('rejects unknown or differently-cased keys', () => {
      expect(extractPairsFromBinaryUtf8('"UID":"abcde" "no":1')).toEqual([]);
      expect(extractPairsFromBinaryUtf8('"UserId":"abcde" "no":1')).toEqual([]);
      expect(extractPairsFromBinaryUtf8('"user":"abcde" "no":1')).toEqual([]);
      expect(extractPairsFromBinaryUtf8('"uid":"abcde" "NO":1')).toEqual([]);
      expect(extractPairsFromBinaryUtf8('"uid":"abcde" "number":1')).toEqual([]);
    });

    it('rejects keys without surrounding double quotes', () => {
      expect(extractPairsFromBinaryUtf8('uid:"abcde" no:1')).toEqual([]);
      expect(extractPairsFromBinaryUtf8("'uid':'abcde' 'no':1")).toEqual([]);
    });
  });

  describe('uid length boundaries', () => {
    it('rejects a 4-character uid', () => {
      expect(extractPairsFromBinaryUtf8('"uid":"abcd" "no":1')).toEqual([]);
    });

    it('accepts a 5-character uid', () => {
      expect(extractPairsFromBinaryUtf8('"uid":"abcde" "no":1')).toEqual([
        { no: '1', uid: 'abcde' },
      ]);
    });

    it('accepts a 26-character uid in full', () => {
      const uid = 'a'.repeat(26);
      expect(extractPairsFromBinaryUtf8(`"uid":"${uid}" "no":2`)).toEqual([
        { no: '2', uid },
      ]);
    });

    it('truncates a 27-character uid to the first 26 characters', () => {
      const uid27 = 'a'.repeat(27);
      expect(extractPairsFromBinaryUtf8(`"uid":"${uid27}" "no":3`)).toEqual([
        { no: '3', uid: 'a'.repeat(26) },
      ]);
    });

    it('accepts uids made of digits and underscores (\\w)', () => {
      expect(extractPairsFromBinaryUtf8('"uid":"_1234" "no":4')).toEqual([
        { no: '4', uid: '_1234' },
      ]);
      expect(extractPairsFromBinaryUtf8('"uid":"12345" "no":4')).toEqual([
        { no: '4', uid: '12345' },
      ]);
    });

    it('rejects a uid broken by a hyphen before 5 word characters', () => {
      expect(extractPairsFromBinaryUtf8('"uid":"abc-de12345" "no":5')).toEqual([]);
    });

    it('captures only the word-character prefix before a hyphen', () => {
      expect(extractPairsFromBinaryUtf8('"uid":"abcde-123" "no":5')).toEqual([
        { no: '5', uid: 'abcde' },
      ]);
    });
  });

  describe('quoting and spacing', () => {
    it('accepts an unquoted uid value', () => {
      expect(extractPairsFromBinaryUtf8('"uid":abcde "no":6')).toEqual([
        { no: '6', uid: 'abcde' },
      ]);
      expect(extractPairsFromBinaryUtf8('"user_id":syn_001,"no":6')).toEqual([
        { no: '6', uid: 'syn_001' },
      ]);
    });

    it('accepts spaces around the colon', () => {
      expect(extractPairsFromBinaryUtf8('"uid" : "abcde" , "no" : 8')).toEqual([
        { no: '8', uid: 'abcde' },
      ]);
      expect(extractPairsFromBinaryUtf8('"uid":  "abcde" "no":\t9')).toEqual([
        { no: '9', uid: 'abcde' },
      ]);
    });

    it('rejects a quoted no value', () => {
      expect(extractPairsFromBinaryUtf8('"uid":"abcde" "no":"123"')).toEqual([]);
    });

    it('rejects a non-numeric no value', () => {
      expect(extractPairsFromBinaryUtf8('"uid":"abcde" "no":abc')).toEqual([]);
    });
  });

  describe('pair distance boundary (MAX_PAIR_DISTANCE = 600)', () => {
    const uidPart = '"uid":"abcde"';
    const noPart = '"no":42';

    it('pairs when the distance is exactly 599 (uid before no)', () => {
      const pad = 599 - uidPart.length;
      const text = uidPart + ' '.repeat(pad) + noPart;
      expect(extractPairsFromBinaryUtf8(text)).toEqual([{ no: '42', uid: 'abcde' }]);
    });

    it('does not pair when the distance is exactly 600 (uid before no)', () => {
      const pad = 600 - uidPart.length;
      const text = uidPart + ' '.repeat(pad) + noPart;
      expect(extractPairsFromBinaryUtf8(text)).toEqual([]);
    });

    it('does not pair when the distance is 601 (uid before no)', () => {
      const pad = 601 - uidPart.length;
      const text = uidPart + ' '.repeat(pad) + noPart;
      expect(extractPairsFromBinaryUtf8(text)).toEqual([]);
    });

    it('pairs when the distance is exactly 599 (no before uid)', () => {
      const pad = 599 - noPart.length;
      const text = noPart + ' '.repeat(pad) + uidPart;
      expect(extractPairsFromBinaryUtf8(text)).toEqual([{ no: '42', uid: 'abcde' }]);
    });

    it('does not pair when the distance is exactly 600 (no before uid)', () => {
      const pad = 600 - noPart.length;
      const text = noPart + ' '.repeat(pad) + uidPart;
      expect(extractPairsFromBinaryUtf8(text)).toEqual([]);
    });

    it('pairs a uid with a near no even if another no is too far', () => {
      const farPad = 700 - uidPart.length;
      const text = `${uidPart}${' '.repeat(farPad)}${noPart} "uid":"fghij"`;
      // first uid is 700 away from no:42 and far from the second uid's pairing;
      // second uid is right after no:42, so only it pairs
      expect(extractPairsFromBinaryUtf8(text)).toEqual([{ no: '42', uid: 'fghij' }]);
    });
  });

  describe('tie-breaking at the same distance', () => {
    it('wins the first-found no when two nos are equidistant from a uid', () => {
      const no1 = '"no":111';
      const uidPart = '"uid":"abcde"';
      const no2 = '"no":222';
      // dist(uid, no1) = no1.length + pad1, dist(uid, no2) = uidPart.length + pad2
      // choose pad2 = 10, pad1 = 15 so both distances equal 23
      const pad2 = 10;
      const pad1 = uidPart.length + pad2 - no1.length;
      const text = no1 + ' '.repeat(pad1) + uidPart + ' '.repeat(pad2) + no2;
      expect(extractPairsFromBinaryUtf8(text)).toEqual([{ no: '111', uid: 'abcde' }]);
    });
  });

  describe('full-width characters and emoji', () => {
    it('does not match a full-width uid value', () => {
      expect(extractPairsFromBinaryUtf8('"uid":"ａｂｃｄｅ" "no":11')).toEqual([]);
    });

    it('does not match full-width keys', () => {
      expect(extractPairsFromBinaryUtf8('＂ｕｉｄ＂：＂ａｂｃｄｅ＂ ＂ｎｏ＂：１１')).toEqual([]);
    });

    it('still extracts an ASCII pair surrounded by full-width Japanese text', () => {
      const text = '合成テキスト、全角の文章です。"uid":"syn01"、続きの文章。"no":12、終わり。';
      expect(extractPairsFromBinaryUtf8(text)).toEqual([{ no: '12', uid: 'syn01' }]);
    });

    it('does not match an emoji uid value', () => {
      expect(extractPairsFromBinaryUtf8('"uid":"😀😀😀😀😀" "no":13')).toEqual([]);
    });

    it('still extracts an ASCII pair surrounded by emoji', () => {
      const text = '😀🎉 "uid":"emoji01" 😀 "no":14 🎉';
      expect(extractPairsFromBinaryUtf8(text)).toEqual([{ no: '14', uid: 'emoji01' }]);
    });

    it('counts emoji padding toward distance by string index', () => {
      // Each 😀 is 2 UTF-16 code units; a large emoji gap exceeds 600 distance units
      const text = `"uid":"abcde"${'😀'.repeat(400)}"no":15`;
      expect(extractPairsFromBinaryUtf8(text)).toEqual([]);
    });
  });

  describe('large inputs', () => {
    it('returns [] for a huge string with no pair', () => {
      expect(extractPairsFromBinaryUtf8('x'.repeat(100000))).toEqual([]);
    });

    it('extracts a pair at the end of a huge string', () => {
      const text = `${'x'.repeat(50000)}"uid":"big01" "no":100`;
      expect(extractPairsFromBinaryUtf8(text)).toEqual([{ no: '100', uid: 'big01' }]);
    });

    it('does not pair across a huge gap', () => {
      const text = `"uid":"big01"${' '.repeat(100000)}"no":100`;
      expect(extractPairsFromBinaryUtf8(text)).toEqual([]);
    });

    it('captures a huge no value in full', () => {
      const bigNo = '9'.repeat(50);
      expect(extractPairsFromBinaryUtf8(`"uid":"big02" "no":${bigNo}`)).toEqual([
        { no: bigNo, uid: 'big02' },
      ]);
    });

    it('extracts many pairs from a large repeated input', () => {
      const chunk = '"uid":"syn01" "no":1 ';
      const result = extractPairsFromBinaryUtf8(chunk.repeat(1000));
      expect(result).toHaveLength(1000);
      expect(result[0]).toEqual({ no: '1', uid: 'syn01' });
      expect(result[999]).toEqual({ no: '1', uid: 'syn01' });
    });
  });
});