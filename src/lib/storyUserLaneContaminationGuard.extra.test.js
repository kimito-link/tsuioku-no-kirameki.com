import { describe, it, expect } from 'vitest';
import { shouldSkipStoryUserLaneCandidateByContamination } from './storyUserLaneContaminationGuard.js';

describe('shouldSkipStoryUserLaneCandidateByContamination', () => {
  describe('candidateUserId が空・空白・欠落のときは除外する', () => {
    it('空文字は除外する', () => {
      expect(shouldSkipStoryUserLaneCandidateByContamination({ candidateUserId: '' })).toBe(true);
    });

    it('半角スペースだけは除外する', () => {
      expect(shouldSkipStoryUserLaneCandidateByContamination({ candidateUserId: '   ' })).toBe(true);
    });

    it('タブ・改行だけは除外する', () => {
      expect(shouldSkipStoryUserLaneCandidateByContamination({ candidateUserId: '\t\n\r ' })).toBe(true);
    });

    it('全角スペースだけは除外する', () => {
      expect(shouldSkipStoryUserLaneCandidateByContamination({ candidateUserId: '　' })).toBe(true);
    });

    it('全角スペースと半角スペースの混在だけは除外する', () => {
      expect(shouldSkipStoryUserLaneCandidateByContamination({ candidateUserId: ' 　 　 ' })).toBe(true);
    });

    it('null は除外する', () => {
      expect(shouldSkipStoryUserLaneCandidateByContamination({ candidateUserId: null })).toBe(true);
    });

    it('undefined は除外する', () => {
      expect(shouldSkipStoryUserLaneCandidateByContamination({ candidateUserId: undefined })).toBe(true);
    });

    it('プロパティ自体が無い場合は除外する', () => {
      expect(shouldSkipStoryUserLaneCandidateByContamination({})).toBe(true);
    });

    it('数値の 0 は falsy として空扱いで除外する', () => {
      expect(shouldSkipStoryUserLaneCandidateByContamination({ candidateUserId: 0 })).toBe(true);
    });

    it('false は falsy として空扱いで除外する', () => {
      expect(shouldSkipStoryUserLaneCandidateByContamination({ candidateUserId: false })).toBe(true);
    });

    it('空でも viewer / broadcaster が指定されていても除外する', () => {
      expect(
        shouldSkipStoryUserLaneCandidateByContamination({
          candidateUserId: '',
          viewerUserId: 'viewer-001',
          broadcasterUserId: 'broadcaster-001',
        }),
      ).toBe(true);
    });
  });

  describe('opts を渡さない・null の呼び出しは例外になる', () => {
    it('引数なしは例外になる', () => {
      expect(() => shouldSkipStoryUserLaneCandidateByContamination()).toThrow();
    });

    it('undefined は例外になる', () => {
      expect(() => shouldSkipStoryUserLaneCandidateByContamination(undefined)).toThrow();
    });

    it('null は例外になる', () => {
      expect(() => shouldSkipStoryUserLaneCandidateByContamination(null)).toThrow();
    });
  });

  describe('isOwnPosted の扱い', () => {
    it('isOwnPosted: true で viewer と一致しても除外しない', () => {
      expect(
        shouldSkipStoryUserLaneCandidateByContamination({
          candidateUserId: 'user-001',
          viewerUserId: 'user-001',
          isOwnPosted: true,
        }),
      ).toBe(false);
    });

    it('isOwnPosted: true で broadcaster と一致しても除外しない', () => {
      expect(
        shouldSkipStoryUserLaneCandidateByContamination({
          candidateUserId: 'user-001',
          broadcasterUserId: 'user-001',
          isOwnPosted: true,
        }),
      ).toBe(false);
    });

    it('isOwnPosted: true で viewer と broadcaster の両方と一致しても除外しない', () => {
      expect(
        shouldSkipStoryUserLaneCandidateByContamination({
          candidateUserId: 'user-001',
          viewerUserId: 'user-001',
          broadcasterUserId: 'user-001',
          isOwnPosted: true,
        }),
      ).toBe(false);
    });

    it('isOwnPosted: true でも candidate が空なら除外する（空チェックが先）', () => {
      expect(
        shouldSkipStoryUserLaneCandidateByContamination({
          candidateUserId: '',
          viewerUserId: 'viewer-001',
          isOwnPosted: true,
        }),
      ).toBe(true);
      expect(
        shouldSkipStoryUserLaneCandidateByContamination({
          candidateUserId: '   ',
          isOwnPosted: true,
        }),
      ).toBe(true);
    });

    it('isOwnPosted: false では通常の一致判定を行う', () => {
      expect(
        shouldSkipStoryUserLaneCandidateByContamination({
          candidateUserId: 'user-001',
          viewerUserId: 'user-001',
          isOwnPosted: false,
        }),
      ).toBe(true);
      expect(
        shouldSkipStoryUserLaneCandidateByContamination({
          candidateUserId: 'user-001',
          viewerUserId: 'viewer-999',
          isOwnPosted: false,
        }),
      ).toBe(false);
    });

    it('isOwnPosted 未指定では通常の一致判定を行う', () => {
      expect(
        shouldSkipStoryUserLaneCandidateByContamination({
          candidateUserId: 'user-001',
          viewerUserId: 'user-001',
        }),
      ).toBe(true);
    });

    it('isOwnPosted が truthy な値（1）でも除外しない', () => {
      expect(
        shouldSkipStoryUserLaneCandidateByContamination({
          candidateUserId: 'user-001',
          viewerUserId: 'user-001',
          isOwnPosted: 1,
        }),
      ).toBe(false);
    });

    it('isOwnPosted が falsy な値（0）では一致判定を行う', () => {
      expect(
        shouldSkipStoryUserLaneCandidateByContamination({
          candidateUserId: 'user-001',
          viewerUserId: 'user-001',
          isOwnPosted: 0,
        }),
      ).toBe(true);
    });
  });

  describe('viewerUserId との一致判定', () => {
    it('完全一致は除外する', () => {
      expect(
        shouldSkipStoryUserLaneCandidateByContamination({
          candidateUserId: 'viewer-001',
          viewerUserId: 'viewer-001',
        }),
      ).toBe(true);
    });

    it('不一致は除外しない', () => {
      expect(
        shouldSkipStoryUserLaneCandidateByContamination({
          candidateUserId: 'candidate-001',
          viewerUserId: 'viewer-001',
        }),
      ).toBe(false);
    });

    it('candidate 側の前後空白は trim して一致とみなす', () => {
      expect(
        shouldSkipStoryUserLaneCandidateByContamination({
          candidateUserId: '  viewer-001  ',
          viewerUserId: 'viewer-001',
        }),
      ).toBe(true);
    });

    it('viewer 側の前後空白は trim して一致とみなす', () => {
      expect(
        shouldSkipStoryUserLaneCandidateByContamination({
          candidateUserId: 'viewer-001',
          viewerUserId: '  viewer-001  ',
        }),
      ).toBe(true);
    });

    it('両側の前後空白・タブ・改行は trim して一致とみなす', () => {
      expect(
        shouldSkipStoryUserLaneCandidateByContamination({
          candidateUserId: '\t viewer-001 \n',
          viewerUserId: ' viewer-001\t',
        }),
      ).toBe(true);
    });

    it('全角スペースで囲まれていても trim して一致とみなす', () => {
      expect(
        shouldSkipStoryUserLaneCandidateByContamination({
          candidateUserId: '　viewer-001　',
          viewerUserId: 'viewer-001',
        }),
      ).toBe(true);
    });

    it('viewer 未指定（undefined）は除外しない', () => {
      expect(
        shouldSkipStoryUserLaneCandidateByContamination({
          candidateUserId: 'candidate-001',
          viewerUserId: undefined,
        }),
      ).toBe(false);
    });

    it('viewer が null は除外しない', () => {
      expect(
        shouldSkipStoryUserLaneCandidateByContamination({
          candidateUserId: 'candidate-001',
          viewerUserId: null,
        }),
      ).toBe(false);
    });

    it('viewer が空文字は除外しない', () => {
      expect(
        shouldSkipStoryUserLaneCandidateByContamination({
          candidateUserId: 'candidate-001',
          viewerUserId: '',
        }),
      ).toBe(false);
    });

    it('viewer が空白だけは除外しない', () => {
      expect(
        shouldSkipStoryUserLaneCandidateByContamination({
          candidateUserId: 'candidate-001',
          viewerUserId: '   ',
        }),
      ).toBe(false);
    });

    it('大文字小文字が異なる場合は一致とみなさない', () => {
      expect(
        shouldSkipStoryUserLaneCandidateByContamination({
          candidateUserId: 'Viewer-001',
          viewerUserId: 'viewer-001',
        }),
      ).toBe(false);
    });

    it('内部の空白は除去されないので一致とみなさない', () => {
      expect(
        shouldSkipStoryUserLaneCandidateByContamination({
          candidateUserId: 'viewer 001',
          viewerUserId: 'viewer001',
        }),
      ).toBe(false);
      expect(
        shouldSkipStoryUserLaneCandidateByContamination({
          candidateUserId: 'viewer 001',
          viewerUserId: 'viewer 001',
        }),
      ).toBe(true);
    });

    it('前方一致だけでは除外しない', () => {
      expect(
        shouldSkipStoryUserLaneCandidateByContamination({
          candidateUserId: 'viewer-001-extra',
          viewerUserId: 'viewer-001',
        }),
      ).toBe(false);
      expect(
        shouldSkipStoryUserLaneCandidateByContamination({
          candidateUserId: 'viewer-001',
          viewerUserId: 'viewer-001-extra',
        }),
      ).toBe(false);
    });
  });

  describe('broadcasterUserId との一致判定', () => {
    it('完全一致は除外する', () => {
      expect(
        shouldSkipStoryUserLaneCandidateByContamination({
          candidateUserId: 'broadcaster-001',
          broadcasterUserId: 'broadcaster-001',
        }),
      ).toBe(true);
    });

    it('不一致は除外しない', () => {
      expect(
        shouldSkipStoryUserLaneCandidateByContamination({
          candidateUserId: 'candidate-001',
          broadcasterUserId: 'broadcaster-001',
        }),
      ).toBe(false);
    });

    it('candidate 側の前後空白は trim して一致とみなす', () => {
      expect(
        shouldSkipStoryUserLaneCandidateByContamination({
          candidateUserId: '  broadcaster-001 ',
          broadcasterUserId: 'broadcaster-001',
        }),
      ).toBe(true);
    });

    it('broadcaster 側の前後空白は trim して一致とみなす', () => {
      expect(
        shouldSkipStoryUserLaneCandidateByContamination({
          candidateUserId: 'broadcaster-001',
          broadcasterUserId: '\n broadcaster-001 \t',
        }),
      ).toBe(true);
    });

    it('broadcaster 未指定・null・空文字・空白だけは除外しない', () => {
      expect(
        shouldSkipStoryUserLaneCandidateByContamination({
          candidateUserId: 'candidate-001',
        }),
      ).toBe(false);
      expect(
        shouldSkipStoryUserLaneCandidateByContamination({
          candidateUserId: 'candidate-001',
          broadcasterUserId: null,
        }),
      ).toBe(false);
      expect(
        shouldSkipStoryUserLaneCandidateByContamination({
          candidateUserId: 'candidate-001',
          broadcasterUserId: '',
        }),
      ).toBe(false);
      expect(
        shouldSkipStoryUserLaneCandidateByContamination({
          candidateUserId: 'candidate-001',
          broadcasterUserId: '  ',
        }),
      ).toBe(false);
    });
  });

  describe('viewer と broadcaster の組み合わせ', () => {
    it('両方未指定なら除外しない', () => {
      expect(
        shouldSkipStoryUserLaneCandidateByContamination({
          candidateUserId: 'candidate-001',
        }),
      ).toBe(false);
      expect(
        shouldSkipStoryUserLaneCandidateByContamination({
          candidateUserId: 'candidate-001',
          viewerUserId: undefined,
          broadcasterUserId: undefined,
        }),
      ).toBe(false);
      expect(
        shouldSkipStoryUserLaneCandidateByContamination({
          candidateUserId: 'candidate-001',
          viewerUserId: null,
          broadcasterUserId: null,
        }),
      ).toBe(false);
      expect(
        shouldSkipStoryUserLaneCandidateByContamination({
          candidateUserId: 'candidate-001',
          viewerUserId: '',
          broadcasterUserId: '',
        }),
      ).toBe(false);
    });

    it('viewer のみに一致すれば除外する', () => {
      expect(
        shouldSkipStoryUserLaneCandidateByContamination({
          candidateUserId: 'shared-001',
          viewerUserId: 'shared-001',
          broadcasterUserId: 'broadcaster-999',
        }),
      ).toBe(true);
    });

    it('broadcaster のみに一致すれば除外する', () => {
      expect(
        shouldSkipStoryUserLaneCandidateByContamination({
          candidateUserId: 'shared-001',
          viewerUserId: 'viewer-999',
          broadcasterUserId: 'shared-001',
        }),
      ).toBe(true);
    });

    it('viewer と broadcaster が同じ値で candidate も同じなら除外する', () => {
      expect(
        shouldSkipStoryUserLaneCandidateByContamination({
          candidateUserId: 'same-001',
          viewerUserId: 'same-001',
          broadcasterUserId: 'same-001',
        }),
      ).toBe(true);
    });

    it('どちらとも一致しなければ除外しない', () => {
      expect(
        shouldSkipStoryUserLaneCandidateByContamination({
          candidateUserId: 'candidate-001',
          viewerUserId: 'viewer-001',
          broadcasterUserId: 'broadcaster-001',
        }),
      ).toBe(false);
    });
  });

  describe('数値 id の String 化', () => {
    it('candidate が数値で viewer が文字列でも一致すれば除外する', () => {
      expect(
        shouldSkipStoryUserLaneCandidateByContamination({
          candidateUserId: 12345,
          viewerUserId: '12345',
        }),
      ).toBe(true);
    });

    it('candidate が文字列で viewer が数値でも一致すれば除外する', () => {
      expect(
        shouldSkipStoryUserLaneCandidateByContamination({
          candidateUserId: '12345',
          viewerUserId: 12345,
        }),
      ).toBe(true);
    });

    it('candidate と broadcaster がともに数値で一致すれば除外する', () => {
      expect(
        shouldSkipStoryUserLaneCandidateByContamination({
          candidateUserId: 98765,
          broadcasterUserId: 98765,
        }),
      ).toBe(true);
    });

    it('数値同士で不一致なら除外しない', () => {
      expect(
        shouldSkipStoryUserLaneCandidateByContamination({
          candidateUserId: 12345,
          viewerUserId: 12346,
          broadcasterUserId: 99999,
        }),
      ).toBe(false);
    });

    it('数値 123 と文字列 "0123" は一致とみなさない', () => {
      expect(
        shouldSkipStoryUserLaneCandidateByContamination({
          candidateUserId: 123,
          viewerUserId: '0123',
        }),
      ).toBe(false);
    });

    it('viewer が数値 0 の場合は空扱いで除外しない', () => {
      expect(
        shouldSkipStoryUserLaneCandidateByContamination({
          candidateUserId: 'candidate-001',
          viewerUserId: 0,
        }),
      ).toBe(false);
    });

    it('大きな数値でも String 化して一致すれば除外する', () => {
      expect(
        shouldSkipStoryUserLaneCandidateByContamination({
          candidateUserId: 9007199254740991,
          viewerUserId: '9007199254740991',
        }),
      ).toBe(true);
    });
  });

  describe('全角文字・絵文字・巨大な値', () => {
    it('全角文字同士が完全一致すれば除外する', () => {
      expect(
        shouldSkipStoryUserLaneCandidateByContamination({
          candidateUserId: 'ユーザー００１',
          viewerUserId: 'ユーザー００１',
        }),
      ).toBe(true);
    });

    it('全角と半角は正規化されないので一致とみなさない', () => {
      expect(
        shouldSkipStoryUserLaneCandidateByContamination({
          candidateUserId: 'ｕｓｅｒ－００１',
          viewerUserId: 'user-001',
        }),
      ).toBe(false);
    });

    it('日本語 id 同士が一致すれば除外し、不一致なら除外しない', () => {
      expect(
        shouldSkipStoryUserLaneCandidateByContamination({
          candidateUserId: 'てすとゆーざー',
          broadcasterUserId: 'てすとゆーざー',
        }),
      ).toBe(true);
      expect(
        shouldSkipStoryUserLaneCandidateByContamination({
          candidateUserId: 'てすとゆーざー',
          broadcasterUserId: 'てすとゆーざー２',
        }),
      ).toBe(false);
    });

    it('絵文字を含む id が一致すれば除外する', () => {
      expect(
        shouldSkipStoryUserLaneCandidateByContamination({
          candidateUserId: 'user-😀-001',
          viewerUserId: 'user-😀-001',
        }),
      ).toBe(true);
    });

    it('絵文字だけの id が一致すれば除外し、異なれば除外しない', () => {
      expect(
        shouldSkipStoryUserLaneCandidateByContamination({
          candidateUserId: '😀😃😄',
          viewerUserId: '😀😃😄',
        }),
      ).toBe(true);
      expect(
        shouldSkipStoryUserLaneCandidateByContamination({
          candidateUserId: '😀😃😄',
          viewerUserId: '😀😃😅',
        }),
      ).toBe(false);
    });

    it('絵文字 id の前後空白は trim して一致とみなす', () => {
      expect(
        shouldSkipStoryUserLaneCandidateByContamination({
          candidateUserId: '  🎉user-001🎉  ',
          viewerUserId: '🎉user-001🎉',
        }),
      ).toBe(true);
    });

    it('巨大な文字列でも一致すれば除外し、不一致なら除外しない', () => {
      const huge = 'a'.repeat(10000);
      expect(
        shouldSkipStoryUserLaneCandidateByContamination({
          candidateUserId: huge,
          viewerUserId: huge,
        }),
      ).toBe(true);
      expect(
        shouldSkipStoryUserLaneCandidateByContamination({
          candidateUserId: huge,
          viewerUserId: `${huge}b`,
        }),
      ).toBe(false);
      expect(
        shouldSkipStoryUserLaneCandidateByContamination({
          candidateUserId: huge,
          viewerUserId: 'viewer-001',
          broadcasterUserId: 'broadcaster-001',
        }),
      ).toBe(false);
    });

    it('巨大な文字列の前後空白は trim して一致とみなす', () => {
      const huge = 'x'.repeat(5000);
      expect(
        shouldSkipStoryUserLaneCandidateByContamination({
          candidateUserId: `  ${huge}  `,
          broadcasterUserId: huge,
        }),
      ).toBe(true);
    });

    it('1文字の id でも一致すれば除外し、不一致なら除外しない', () => {
      expect(
        shouldSkipStoryUserLaneCandidateByContamination({
          candidateUserId: 'a',
          viewerUserId: 'a',
        }),
      ).toBe(true);
      expect(
        shouldSkipStoryUserLaneCandidateByContamination({
          candidateUserId: 'a',
          viewerUserId: 'b',
        }),
      ).toBe(false);
    });
  });
});