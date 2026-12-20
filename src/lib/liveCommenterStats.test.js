import { describe, it, expect } from 'vitest';
import { summarizeRecordedCommenters } from './liveCommenterStats.js';

// 行はどれも視聴者のコメント(本文あり)。本文の無い行・来場のお知らせは数えない(下の describe)。

describe('summarizeRecordedCommenters', () => {
  it('空配列', () => {
    expect(summarizeRecordedCommenters([])).toEqual({
      totalComments: 0,
      uniqueKnownUserIds: 0,
      commentsWithoutUserId: 0,
      distinctAvatarUrls: 0
    });
  });

  it('userId ありは distinct で数える', () => {
    const r = summarizeRecordedCommenters([
      { userId: '111', text: 'c' },
      { userId: '222', text: 'c' },
      { userId: '111', text: 'c' }
    ]);
    expect(r.totalComments).toBe(3);
    expect(r.uniqueKnownUserIds).toBe(2);
    expect(r.commentsWithoutUserId).toBe(0);
    expect(r.distinctAvatarUrls).toBe(0);
  });

  it('null / 空文字 / 空白のみは未取得として数える', () => {
    const r = summarizeRecordedCommenters([
      { userId: null, text: 'c' },
      { userId: '', text: 'c' },
      { userId: '   ', text: 'c' },
      { userId: '99', text: 'c' }
    ]);
    expect(r.totalComments).toBe(4);
    expect(r.uniqueKnownUserIds).toBe(1);
    expect(r.commentsWithoutUserId).toBe(3);
    expect(r.distinctAvatarUrls).toBe(0);
  });

  it('文字列化してトリムしてから distinct', () => {
    const r = summarizeRecordedCommenters([
      { userId: '  42  ', text: 'c' },
      { userId: 42, text: 'c' }
    ]);
    expect(r.uniqueKnownUserIds).toBe(1);
    expect(r.commentsWithoutUserId).toBe(0);
    expect(r.distinctAvatarUrls).toBe(0);
  });

  it('userId が無くても https avatarUrl の種類数を数える', () => {
    const r = summarizeRecordedCommenters([
      { userId: null, avatarUrl: 'https://x.test/a.png', text: 'c' },
      { userId: null, avatarUrl: 'https://x.test/a.png', text: 'c' },
      { userId: null, avatarUrl: 'https://x.test/b.png', text: 'c' }
    ]);
    expect(r.uniqueKnownUserIds).toBe(0);
    expect(r.distinctAvatarUrls).toBe(2);
  });
});

describe('summarizeRecordedCommenters（配信者本人の除外）', () => {
  it('broadcasterUserId を渡すと、その人のコメント（アイコンも）を数えない', () => {
    const r = summarizeRecordedCommenters(
      [
        { userId: '111', avatarUrl: 'https://example.com/a.png', text: 'c' },
        { userId: '999', avatarUrl: 'https://example.com/caster.png', text: 'c' },
        { userId: ' 999 ', text: 'c' }
      ],
      { broadcasterUserId: '999' }
    );
    expect(r.uniqueKnownUserIds).toBe(1);
    expect(r.totalComments).toBe(1);
    expect(r.distinctAvatarUrls).toBe(1);
  });

  it('broadcasterUserId が空なら誰も除かない（配信者不明のとき）', () => {
    const r = summarizeRecordedCommenters([{ userId: '111', text: 'c' }, { userId: '999', text: 'c' }], { broadcasterUserId: '  ' });
    expect(r.uniqueKnownUserIds).toBe(2);
  });
});

describe('summarizeRecordedCommenters（視聴者のコメントだけ数える）', () => {
  // マーケ分析の「総コメント数」・HTML レポートの「コメントした人」と同じ決まり(isViewerCommentRow)。
  it('本文が空の行の人と来場のお知らせは、人にも ID 未取得の件数にも数えない', () => {
    const r = summarizeRecordedCommenters([
      { userId: '111', text: 'わこつ' },
      { userId: '222', text: '' }, // ギフトだけ等で本文が空
      { userId: '333', text: '   ' },
      { userId: null, text: '「ゲーム」が好きな1人が来場しました' },
      { userId: null, text: 'IDなしのコメント' }
    ]);
    expect(r.uniqueKnownUserIds).toBe(1);
    expect(r.commentsWithoutUserId).toBe(1);
    expect(r.totalComments).toBe(2);
  });
});
