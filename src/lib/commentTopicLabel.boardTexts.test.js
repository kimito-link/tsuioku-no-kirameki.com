import { describe, expect, it } from 'vitest';
import { boardCommentTexts } from './commentTopicLabel.js';

describe('boardCommentTexts', () => {
  it('席のコメント本文だけを、並びのまま集める', () => {
    const board = {
      rows: [
        { comments: [{ text: 'syn-a' }, { text: '' }, null, { text: 0 }, { note: 'syn-skip' }] },
        { comments: 'syn-not-a-list' },
        null,
        { comments: [{ text: 'syn-b' }, { text: '  syn-c  ' }] }
      ]
    };
    expect(boardCommentTexts(board)).toEqual(['syn-a', 'syn-b', '  syn-c  ']);
  });

  it('席が無い材料は空', () => {
    expect(boardCommentTexts(null)).toEqual([]);
    expect(boardCommentTexts(undefined)).toEqual([]);
    expect(boardCommentTexts({})).toEqual([]);
    expect(boardCommentTexts({ rows: null })).toEqual([]);
    expect(boardCommentTexts({ rows: [{ comments: [] }] })).toEqual([]);
  });
});
