import { describe, it, expect } from 'vitest';
import {
  parseInterestArrivalComment,
  isInterestArrivalCommentText,
} from './parseInterestArrivalComment.js';

describe('parseInterestArrivalComment - normal cases', () => {
  it('parses a basic interest arrival comment', () => {
    expect(parseInterestArrivalComment('「料理」が好きな3人が来場しました')).toEqual({
      tag: '料理',
      count: 3,
    });
  });

  it('parses a comment with count 1', () => {
    expect(parseInterestArrivalComment('「雑談」が好きな1人が来場しました')).toEqual({
      tag: '雑談',
      count: 1,
    });
  });

  it('parses a large count as a number', () => {
    expect(parseInterestArrivalComment('「料理」が好きな999999人が来場しました')).toEqual({
      tag: '料理',
      count: 999999,
    });
  });

  it('parses a count with a leading zero', () => {
    expect(parseInterestArrivalComment('「料理」が好きな01人が来場しました')).toEqual({
      tag: '料理',
      count: 1,
    });
  });

  it('returns count as a number type', () => {
    const result = parseInterestArrivalComment('「雑談」が好きな42人が来場しました');
    expect(result).toEqual({ tag: '雑談', count: 42 });
    expect(typeof result.count).toBe('number');
  });
});

describe('parseInterestArrivalComment - surrounding whitespace', () => {
  it('allows leading and trailing half-width spaces', () => {
    expect(parseInterestArrivalComment('  「料理」が好きな3人が来場しました  ')).toEqual({
      tag: '料理',
      count: 3,
    });
  });

  it('allows leading and trailing full-width spaces', () => {
    expect(
      parseInterestArrivalComment('\u3000「料理」が好きな3人が来場しました\u3000'),
    ).toEqual({ tag: '料理', count: 3 });
  });

  it('allows leading and trailing tabs', () => {
    expect(parseInterestArrivalComment('\t「雑談」が好きな2人が来場しました\t')).toEqual({
      tag: '雑談',
      count: 2,
    });
  });

  it('allows leading and trailing newlines', () => {
    expect(parseInterestArrivalComment('\n「雑談」が好きな2人が来場しました\n')).toEqual({
      tag: '雑談',
      count: 2,
    });
  });

  it('allows mixed whitespace around the text', () => {
    expect(
      parseInterestArrivalComment(' \u3000\t\n「料理」が好きな5人が来場しました\n\t\u3000 '),
    ).toEqual({ tag: '料理', count: 5 });
  });

  it('trims whitespace inside the brackets around the tag', () => {
    expect(parseInterestArrivalComment('「 料理 」が好きな3人が来場しました')).toEqual({
      tag: '料理',
      count: 3,
    });
  });
});

describe('parseInterestArrivalComment - tag content', () => {
  it('keeps an emoji in the tag as-is', () => {
    expect(parseInterestArrivalComment('「料理🍳」が好きな3人が来場しました')).toEqual({
      tag: '料理🍳',
      count: 3,
    });
  });

  it('keeps a tag consisting only of emoji', () => {
    expect(parseInterestArrivalComment('「🎮✨」が好きな7人が来場しました')).toEqual({
      tag: '🎮✨',
      count: 7,
    });
  });

  it('keeps alphanumeric characters in the tag as-is', () => {
    expect(parseInterestArrivalComment('「ABC123」が好きな4人が来場しました')).toEqual({
      tag: 'ABC123',
      count: 4,
    });
  });

  it('keeps a mixed tag with kanji, alphanumeric and emoji', () => {
    expect(parseInterestArrivalComment('「Game実況2024🎮」が好きな9人が来場しました')).toEqual({
      tag: 'Game実況2024🎮',
      count: 9,
    });
  });

  it('keeps an inner half-width space in the tag', () => {
    expect(parseInterestArrivalComment('「a b」が好きな2人が来場しました')).toEqual({
      tag: 'a b',
      count: 2,
    });
  });

  it('uses the shortest match when there are multiple bracket pairs', () => {
    expect(parseInterestArrivalComment('「a」「b」が好きな2人が来場しました')).toEqual({
      tag: 'a」「b',
      count: 2,
    });
  });

  it('parses a very long tag', () => {
    const longTag = 'あ'.repeat(1000);
    expect(
      parseInterestArrivalComment(`「${longTag}」が好きな1人が来場しました`),
    ).toEqual({ tag: longTag, count: 1 });
  });

  it('parses a single-character tag', () => {
    expect(parseInterestArrivalComment('「歌」が好きな1人が来場しました')).toEqual({
      tag: '歌',
      count: 1,
    });
  });
});

describe('parseInterestArrivalComment - invalid text patterns', () => {
  it('returns null for an empty tag', () => {
    expect(parseInterestArrivalComment('「」が好きな3人が来場しました')).toBeNull();
  });

  it('returns null for a tag that is only a half-width space', () => {
    expect(parseInterestArrivalComment('「 」が好きな3人が来場しました')).toBeNull();
  });

  it('returns null for a tag that is only a full-width space', () => {
    expect(parseInterestArrivalComment('「\u3000」が好きな3人が来場しました')).toBeNull();
  });

  it('returns null for count 0', () => {
    expect(parseInterestArrivalComment('「料理」が好きな0人が来場しました')).toBeNull();
  });

  it('returns null for count 00', () => {
    expect(parseInterestArrivalComment('「料理」が好きな00人が来場しました')).toBeNull();
  });

  it('returns null for a full-width digit count', () => {
    expect(parseInterestArrivalComment('「料理」が好きな１人が来場しました')).toBeNull();
  });

  it('returns null for a full-width multi-digit count', () => {
    expect(parseInterestArrivalComment('「料理」が好きな１２人が来場しました')).toBeNull();
  });

  it('returns null when the count is missing', () => {
    expect(parseInterestArrivalComment('「料理」が好きな人が来場しました')).toBeNull();
  });

  it('returns null for a negative count', () => {
    expect(parseInterestArrivalComment('「料理」が好きな-1人が来場しました')).toBeNull();
  });

  it('returns null for a decimal count', () => {
    expect(parseInterestArrivalComment('「料理」が好きな1.5人が来場しました')).toBeNull();
  });

  it('returns null when the text does not end with the arrival phrase', () => {
    expect(parseInterestArrivalComment('「料理」が好きな3人')).toBeNull();
    expect(parseInterestArrivalComment('「料理」が好きな3人が来場した')).toBeNull();
    expect(parseInterestArrivalComment('「料理」が好きな3人が来場しました。')).toBeNull();
  });

  it('returns null when there is an extra character before the text', () => {
    expect(parseInterestArrivalComment('x「料理」が好きな3人が来場しました')).toBeNull();
    expect(parseInterestArrivalComment('あ「料理」が好きな3人が来場しました')).toBeNull();
  });

  it('returns null when there is an extra character after the text', () => {
    expect(parseInterestArrivalComment('「料理」が好きな3人が来場しましたx')).toBeNull();
    expect(parseInterestArrivalComment('「料理」が好きな3人が来場しましたあ')).toBeNull();
  });

  it('returns null when the opening bracket is missing', () => {
    expect(parseInterestArrivalComment('料理」が好きな3人が来場しました')).toBeNull();
  });

  it('returns null when the closing bracket is missing', () => {
    expect(parseInterestArrivalComment('「料理が好きな3人が来場しました')).toBeNull();
  });

  it('returns null for a completely different sentence', () => {
    expect(parseInterestArrivalComment('こんにちは')).toBeNull();
    expect(parseInterestArrivalComment('「料理」が好きな3人')).toBeNull();
    expect(parseInterestArrivalComment('料理が好きな3人が来場しました')).toBeNull();
  });

  it('returns null for a very long non-matching string', () => {
    expect(parseInterestArrivalComment('あ'.repeat(10000))).toBeNull();
  });
});

describe('parseInterestArrivalComment - non-string and empty inputs', () => {
  it('returns null for null', () => {
    expect(parseInterestArrivalComment(null)).toBeNull();
  });

  it('returns null for undefined', () => {
    expect(parseInterestArrivalComment(undefined)).toBeNull();
  });

  it('returns null when called with no argument', () => {
    expect(parseInterestArrivalComment()).toBeNull();
  });

  it('returns null for a number', () => {
    expect(parseInterestArrivalComment(3)).toBeNull();
    expect(parseInterestArrivalComment(0)).toBeNull();
    expect(parseInterestArrivalComment(NaN)).toBeNull();
  });

  it('returns null for a boolean', () => {
    expect(parseInterestArrivalComment(true)).toBeNull();
    expect(parseInterestArrivalComment(false)).toBeNull();
  });

  it('returns null for an object', () => {
    expect(parseInterestArrivalComment({})).toBeNull();
    expect(
      parseInterestArrivalComment({ tag: '料理', count: 3 }),
    ).toBeNull();
  });

  it('returns null for an array', () => {
    expect(parseInterestArrivalComment([])).toBeNull();
    expect(
      parseInterestArrivalComment(['「料理」が好きな3人が来場しました']),
    ).toBeNull();
  });

  it('returns null for an empty string', () => {
    expect(parseInterestArrivalComment('')).toBeNull();
  });

  it('returns null for a string of only half-width spaces', () => {
    expect(parseInterestArrivalComment('   ')).toBeNull();
  });

  it('returns null for a string of only a full-width space', () => {
    expect(parseInterestArrivalComment('\u3000')).toBeNull();
  });

  it('returns null for a string of only tabs and newlines', () => {
    expect(parseInterestArrivalComment('\t\n\r\n')).toBeNull();
  });

  it('returns null for a string of only mixed whitespace', () => {
    expect(parseInterestArrivalComment(' \u3000\t\n ')).toBeNull();
  });
});

describe('isInterestArrivalCommentText', () => {
  it('returns true for a valid interest arrival comment', () => {
    expect(isInterestArrivalCommentText('「料理」が好きな3人が来場しました')).toBe(true);
    expect(isInterestArrivalCommentText('「雑談」が好きな1人が来場しました')).toBe(true);
  });

  it('returns true for a valid comment with surrounding whitespace', () => {
    expect(
      isInterestArrivalCommentText('\u3000 「料理」が好きな3人が来場しました \n'),
    ).toBe(true);
  });

  it('returns true for a valid comment with an emoji tag and a large count', () => {
    expect(
      isInterestArrivalCommentText('「料理🍳」が好きな999999人が来場しました'),
    ).toBe(true);
  });

  it('returns false for count 0', () => {
    expect(isInterestArrivalCommentText('「料理」が好きな0人が来場しました')).toBe(false);
  });

  it('returns false for a full-width digit count', () => {
    expect(isInterestArrivalCommentText('「料理」が好きな１人が来場しました')).toBe(false);
  });

  it('returns false for an empty tag', () => {
    expect(isInterestArrivalCommentText('「」が好きな3人が来場しました')).toBe(false);
  });

  it('returns false for a text not ending with the arrival phrase', () => {
    expect(isInterestArrivalCommentText('「料理」が好きな3人')).toBe(false);
  });

  it('returns false for a text with extra characters around it', () => {
    expect(isInterestArrivalCommentText('x「料理」が好きな3人が来場しました')).toBe(false);
    expect(isInterestArrivalCommentText('「料理」が好きな3人が来場しましたx')).toBe(false);
  });

  it('returns false for an empty string and whitespace-only strings', () => {
    expect(isInterestArrivalCommentText('')).toBe(false);
    expect(isInterestArrivalCommentText('   ')).toBe(false);
    expect(isInterestArrivalCommentText('\u3000')).toBe(false);
    expect(isInterestArrivalCommentText('\t\n')).toBe(false);
  });

  it('returns false for non-string inputs', () => {
    expect(isInterestArrivalCommentText(null)).toBe(false);
    expect(isInterestArrivalCommentText(undefined)).toBe(false);
    expect(isInterestArrivalCommentText(3)).toBe(false);
    expect(isInterestArrivalCommentText(true)).toBe(false);
    expect(isInterestArrivalCommentText({})).toBe(false);
    expect(isInterestArrivalCommentText([])).toBe(false);
  });

  it('matches whether parseInterestArrivalComment returns non-null', () => {
    const cases = [
      '「料理」が好きな3人が来場しました',
      '「雑談」が好きな1人が来場しました',
      '「」が好きな3人が来場しました',
      '「料理」が好きな0人が来場しました',
      '「料理」が好きな１人が来場しました',
      '「料理」が好きな3人',
      '',
      '   ',
      null,
      undefined,
      42,
      {},
      [],
    ];
    for (const value of cases) {
      expect(isInterestArrivalCommentText(value)).toBe(
        parseInterestArrivalComment(value) !== null,
      );
    }
  });
});