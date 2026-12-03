import { describe, it, expect } from 'vitest';
import { shouldAcceptCommentPostInWatchFrame } from './watchFrameCommentPostGate.js';

describe('shouldAcceptCommentPostInWatchFrame', () => {
  describe('5つの真偽値の組み合わせの優先順位（全32通り）', () => {
    // [hasEditor, hasCommentPanel, isMainTopFrame, isWatchUrl, locationAllowsRecording, expected]
    it.each([
      // hasEditor === true のときは他の値によらず true
      [true, true, true, true, true, true],
      [true, true, true, true, false, true],
      [true, true, true, false, true, true],
      [true, true, true, false, false, true],
      [true, true, false, true, true, true],
      [true, true, false, true, false, true],
      [true, true, false, false, true, true],
      [true, true, false, false, false, true],
      [true, false, true, true, true, true],
      [true, false, true, true, false, true],
      [true, false, true, false, true, true],
      [true, false, true, false, false, true],
      [true, false, false, true, true, true],
      [true, false, false, true, false, true],
      [true, false, false, false, true, true],
      [true, false, false, false, false, true],
      // hasEditor === false かつ hasCommentPanel === true のときは他の値によらず true
      [false, true, true, true, true, true],
      [false, true, true, true, false, true],
      [false, true, true, false, true, true],
      [false, true, true, false, false, true],
      [false, true, false, true, true, true],
      [false, true, false, true, false, true],
      [false, true, false, false, true, true],
      [false, true, false, false, false, true],
      // hasEditor / hasCommentPanel ともに false かつ isMainTopFrame && isWatchUrl のときは false
      [false, false, true, true, true, false],
      [false, false, true, true, false, false],
      // それ以外は locationAllowsRecording の真偽に従う
      [false, false, true, false, true, true],
      [false, false, true, false, false, false],
      [false, false, false, true, true, true],
      [false, false, false, true, false, false],
      [false, false, false, false, true, true],
      [false, false, false, false, false, false],
    ])(
      'hasEditor=%s, hasCommentPanel=%s, isMainTopFrame=%s, isWatchUrl=%s, locationAllowsRecording=%s => %s',
      (hasEditor, hasCommentPanel, isMainTopFrame, isWatchUrl, locationAllowsRecording, expected) => {
        expect(
          shouldAcceptCommentPostInWatchFrame({
            hasEditor,
            hasCommentPanel,
            isMainTopFrame,
            isWatchUrl,
            locationAllowsRecording,
          }),
        ).toBe(expected);
      },
    );
  });

  describe('locationAllowsRecording の Boolean 化', () => {
    it.each([
      [1, true],
      ['yes', true],
      [0, false],
      ['', false],
      [undefined, false],
    ])('locationAllowsRecording=%s のとき %s を返す', (locationAllowsRecording, expected) => {
      const result = shouldAcceptCommentPostInWatchFrame({
        hasEditor: false,
        hasCommentPanel: false,
        isMainTopFrame: false,
        isWatchUrl: false,
        locationAllowsRecording,
      });
      expect(result).toBe(expected);
      expect(typeof result).toBe('boolean');
    });

    it.each([
      [true, true],
      [false, false],
      [null, false],
      [NaN, false],
      ['true', true],
      ['false', true],
      [' ', true],
      ['　', true],
      ['０', true],
      ['😀', true],
      [[], true],
      [{}, true],
      [-1, true],
      [Number.MAX_SAFE_INTEGER, true],
      [Number.MAX_VALUE, true],
      [Infinity, true],
      [-Infinity, true],
      ['x'.repeat(100000), true],
    ])('locationAllowsRecording が %s のとき Boolean 化して %s を返す', (locationAllowsRecording, expected) => {
      expect(
        shouldAcceptCommentPostInWatchFrame({
          hasEditor: false,
          hasCommentPanel: false,
          isMainTopFrame: false,
          isWatchUrl: true,
          locationAllowsRecording,
        }),
      ).toBe(expected);
    });

    it('isMainTopFrame かつ isWatchUrl のときは locationAllowsRecording が truthy でも false を返す', () => {
      expect(
        shouldAcceptCommentPostInWatchFrame({
          hasEditor: false,
          hasCommentPanel: false,
          isMainTopFrame: true,
          isWatchUrl: true,
          locationAllowsRecording: 1,
        }),
      ).toBe(false);
      expect(
        shouldAcceptCommentPostInWatchFrame({
          hasEditor: false,
          hasCommentPanel: false,
          isMainTopFrame: true,
          isWatchUrl: true,
          locationAllowsRecording: 'yes',
        }),
      ).toBe(false);
    });
  });

  describe('hasEditor / hasCommentPanel の truthy な非真偽値', () => {
    it.each([
      ['x'],
      ['false'],
      [' '],
      ['　'],
      ['ｘ'],
      ['テスト用文字列'],
      ['😀'],
      ['😀🎉✨'],
      [1],
      [-1],
      [Number.MAX_SAFE_INTEGER],
      [Infinity],
      [[]],
      [{}],
      ['x'.repeat(100000)],
    ])('hasEditor が truthy な値 %s のとき true を返す', (hasEditor) => {
      expect(
        shouldAcceptCommentPostInWatchFrame({
          hasEditor,
          hasCommentPanel: false,
          isMainTopFrame: true,
          isWatchUrl: true,
          locationAllowsRecording: false,
        }),
      ).toBe(true);
    });

    it.each([
      ['x'],
      ['false'],
      ['ｘ'],
      ['😀'],
      [1],
      [[]],
      [{}],
    ])('hasCommentPanel が truthy な値 %s のとき true を返す', (hasCommentPanel) => {
      expect(
        shouldAcceptCommentPostInWatchFrame({
          hasEditor: false,
          hasCommentPanel,
          isMainTopFrame: true,
          isWatchUrl: true,
          locationAllowsRecording: false,
        }),
      ).toBe(true);
    });

    it.each([
      [false],
      [0],
      [''],
      [null],
      [undefined],
      [NaN],
    ])('hasEditor が falsy な値 %s のとき hasEditor では通らない', (hasEditor) => {
      expect(
        shouldAcceptCommentPostInWatchFrame({
          hasEditor,
          hasCommentPanel: false,
          isMainTopFrame: false,
          isWatchUrl: false,
          locationAllowsRecording: false,
        }),
      ).toBe(false);
    });
  });

  describe('isMainTopFrame / isWatchUrl の truthy・falsy な非真偽値', () => {
    it.each([
      [1, 1],
      ['x', 'yes'],
      ['ｘ', 'ｙ'],
      ['😀', '🎉'],
      [[], {}],
    ])('isMainTopFrame=%s かつ isWatchUrl=%s がともに truthy なら false を返す', (isMainTopFrame, isWatchUrl) => {
      expect(
        shouldAcceptCommentPostInWatchFrame({
          hasEditor: false,
          hasCommentPanel: false,
          isMainTopFrame,
          isWatchUrl,
          locationAllowsRecording: true,
        }),
      ).toBe(false);
    });

    it.each([
      [1, 0],
      [0, 1],
      ['x', ''],
      ['', 'x'],
      [null, true],
      [true, undefined],
      [undefined, undefined],
    ])('isMainTopFrame=%s と isWatchUrl=%s のどちらかが falsy なら locationAllowsRecording に従う', (isMainTopFrame, isWatchUrl) => {
      expect(
        shouldAcceptCommentPostInWatchFrame({
          hasEditor: false,
          hasCommentPanel: false,
          isMainTopFrame,
          isWatchUrl,
          locationAllowsRecording: true,
        }),
      ).toBe(true);
      expect(
        shouldAcceptCommentPostInWatchFrame({
          hasEditor: false,
          hasCommentPanel: false,
          isMainTopFrame,
          isWatchUrl,
          locationAllowsRecording: false,
        }),
      ).toBe(false);
    });
  });

  describe('異常な入力・欠けた入力', () => {
    it('引数が null のとき TypeError を投げる', () => {
      expect(() => shouldAcceptCommentPostInWatchFrame(null)).toThrow(TypeError);
    });

    it('引数が undefined のとき TypeError を投げる', () => {
      expect(() => shouldAcceptCommentPostInWatchFrame(undefined)).toThrow(TypeError);
    });

    it('引数なしのとき TypeError を投げる', () => {
      expect(() => shouldAcceptCommentPostInWatchFrame()).toThrow(TypeError);
    });

    it('空オブジェクトのとき false を返す', () => {
      expect(shouldAcceptCommentPostInWatchFrame({})).toBe(false);
    });

    it('すべてのプロパティが undefined のとき false を返す', () => {
      expect(
        shouldAcceptCommentPostInWatchFrame({
          hasEditor: undefined,
          hasCommentPanel: undefined,
          isMainTopFrame: undefined,
          isWatchUrl: undefined,
          locationAllowsRecording: undefined,
        }),
      ).toBe(false);
    });

    it('すべてのプロパティが null のとき false を返す', () => {
      expect(
        shouldAcceptCommentPostInWatchFrame({
          hasEditor: null,
          hasCommentPanel: null,
          isMainTopFrame: null,
          isWatchUrl: null,
          locationAllowsRecording: null,
        }),
      ).toBe(false);
    });

    it('すべてのプロパティが空文字のとき false を返す', () => {
      expect(
        shouldAcceptCommentPostInWatchFrame({
          hasEditor: '',
          hasCommentPanel: '',
          isMainTopFrame: '',
          isWatchUrl: '',
          locationAllowsRecording: '',
        }),
      ).toBe(false);
    });

    it.each([
      [''],
      [0],
      [false],
      ['テスト用'],
      ['😀'],
      [12345],
      [[]],
    ])('引数がオブジェクトでないプリミティブ %s のとき false を返す', (p) => {
      expect(shouldAcceptCommentPostInWatchFrame(p)).toBe(false);
    });

    it('余分なプロパティがあっても判定に影響しない', () => {
      expect(
        shouldAcceptCommentPostInWatchFrame({
          hasEditor: false,
          hasCommentPanel: false,
          isMainTopFrame: false,
          isWatchUrl: false,
          locationAllowsRecording: false,
          extraId: 'sample-extra-001',
          extraText: '😀'.repeat(1000),
        }),
      ).toBe(false);
      expect(
        shouldAcceptCommentPostInWatchFrame({
          hasEditor: false,
          hasCommentPanel: false,
          isMainTopFrame: false,
          isWatchUrl: false,
          locationAllowsRecording: true,
          extraId: 'sample-extra-002',
        }),
      ).toBe(true);
    });

    it('入力オブジェクトを変更しない', () => {
      const p = Object.freeze({
        hasEditor: false,
        hasCommentPanel: false,
        isMainTopFrame: true,
        isWatchUrl: false,
        locationAllowsRecording: true,
      });
      expect(shouldAcceptCommentPostInWatchFrame(p)).toBe(true);
      expect(p).toEqual({
        hasEditor: false,
        hasCommentPanel: false,
        isMainTopFrame: true,
        isWatchUrl: false,
        locationAllowsRecording: true,
      });
    });

    it('戻り値は常に真偽値である', () => {
      const inputs = [
        { hasEditor: 'x', hasCommentPanel: false, isMainTopFrame: false, isWatchUrl: false, locationAllowsRecording: false },
        { hasEditor: false, hasCommentPanel: '😀', isMainTopFrame: false, isWatchUrl: false, locationAllowsRecording: false },
        { hasEditor: false, hasCommentPanel: false, isMainTopFrame: true, isWatchUrl: true, locationAllowsRecording: 'yes' },
        { hasEditor: false, hasCommentPanel: false, isMainTopFrame: false, isWatchUrl: false, locationAllowsRecording: 1 },
        { hasEditor: false, hasCommentPanel: false, isMainTopFrame: false, isWatchUrl: false, locationAllowsRecording: '' },
        {},
      ];
      for (const p of inputs) {
        expect(typeof shouldAcceptCommentPostInWatchFrame(p)).toBe('boolean');
      }
    });
  });
});