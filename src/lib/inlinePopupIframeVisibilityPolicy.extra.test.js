import { describe, it, expect } from 'vitest';
import { shouldRevealInlineIframeAfterSameSrc } from './inlinePopupIframeVisibilityPolicy.js';

describe('shouldRevealInlineIframeAfterSameSrc extra', () => {
  describe('host が隠れている場合は readyState が complete でも再表示しない', () => {
    it('hostDisplay が none のとき false', () => {
      expect(
        shouldRevealInlineIframeAfterSameSrc({
          hostDisplay: 'none',
          hostVisibility: 'visible',
          iframeDocReadyState: 'complete',
        }),
      ).toEqual({ shouldReveal: false });
    });

    it('hostDisplay が大文字 NONE のとき false', () => {
      expect(
        shouldRevealInlineIframeAfterSameSrc({
          hostDisplay: 'NONE',
          hostVisibility: 'visible',
          iframeDocReadyState: 'complete',
        }),
      ).toEqual({ shouldReveal: false });
    });

    it('hostDisplay が混在ケース NoNe のとき false', () => {
      expect(
        shouldRevealInlineIframeAfterSameSrc({
          hostDisplay: 'NoNe',
          hostVisibility: '',
          iframeDocReadyState: 'COMPLETE',
        }),
      ).toEqual({ shouldReveal: false });
    });

    it('hostVisibility が hidden のとき false', () => {
      expect(
        shouldRevealInlineIframeAfterSameSrc({
          hostDisplay: 'block',
          hostVisibility: 'hidden',
          iframeDocReadyState: 'complete',
        }),
      ).toEqual({ shouldReveal: false });
    });

    it('hostVisibility が大文字 HIDDEN のとき false', () => {
      expect(
        shouldRevealInlineIframeAfterSameSrc({
          hostDisplay: 'block',
          hostVisibility: 'HIDDEN',
          iframeDocReadyState: 'complete',
        }),
      ).toEqual({ shouldReveal: false });
    });

    it('hostVisibility が混在ケース HiDdEn のとき false', () => {
      expect(
        shouldRevealInlineIframeAfterSameSrc({
          hostDisplay: '',
          hostVisibility: 'HiDdEn',
          iframeDocReadyState: 'Complete',
        }),
      ).toEqual({ shouldReveal: false });
    });

    it('hostDisplay と hostVisibility の両方が隠れているとき false', () => {
      expect(
        shouldRevealInlineIframeAfterSameSrc({
          hostDisplay: 'none',
          hostVisibility: 'hidden',
          iframeDocReadyState: 'complete',
        }),
      ).toEqual({ shouldReveal: false });
    });

    it('host が隠れていて readyState が complete 以外でも false', () => {
      expect(
        shouldRevealInlineIframeAfterSameSrc({
          hostDisplay: 'none',
          hostVisibility: 'visible',
          iframeDocReadyState: 'loading',
        }),
      ).toEqual({ shouldReveal: false });
      expect(
        shouldRevealInlineIframeAfterSameSrc({
          hostDisplay: 'block',
          hostVisibility: 'hidden',
          iframeDocReadyState: null,
        }),
      ).toEqual({ shouldReveal: false });
    });
  });

  describe('host が隠れていない場合の readyState 判定', () => {
    it('complete のとき true', () => {
      expect(
        shouldRevealInlineIframeAfterSameSrc({
          hostDisplay: 'block',
          hostVisibility: 'visible',
          iframeDocReadyState: 'complete',
        }),
      ).toEqual({ shouldReveal: true });
    });

    it('COMPLETE / Complete / CoMpLeTe は大文字小文字を無視して true', () => {
      for (const iframeDocReadyState of ['COMPLETE', 'Complete', 'CoMpLeTe', 'cOmPlEtE']) {
        expect(
          shouldRevealInlineIframeAfterSameSrc({
            hostDisplay: 'block',
            hostVisibility: 'visible',
            iframeDocReadyState,
          }),
        ).toEqual({ shouldReveal: true });
      }
    });

    it('interactive のとき false', () => {
      expect(
        shouldRevealInlineIframeAfterSameSrc({
          hostDisplay: 'block',
          hostVisibility: 'visible',
          iframeDocReadyState: 'interactive',
        }),
      ).toEqual({ shouldReveal: false });
    });

    it('loading のとき false', () => {
      expect(
        shouldRevealInlineIframeAfterSameSrc({
          hostDisplay: 'block',
          hostVisibility: 'visible',
          iframeDocReadyState: 'loading',
        }),
      ).toEqual({ shouldReveal: false });
    });

    it('空文字のとき false', () => {
      expect(
        shouldRevealInlineIframeAfterSameSrc({
          hostDisplay: 'block',
          hostVisibility: 'visible',
          iframeDocReadyState: '',
        }),
      ).toEqual({ shouldReveal: false });
    });

    it('null のとき false', () => {
      expect(
        shouldRevealInlineIframeAfterSameSrc({
          hostDisplay: 'block',
          hostVisibility: 'visible',
          iframeDocReadyState: null,
        }),
      ).toEqual({ shouldReveal: false });
    });

    it('undefined のとき false', () => {
      expect(
        shouldRevealInlineIframeAfterSameSrc({
          hostDisplay: 'block',
          hostVisibility: 'visible',
          iframeDocReadyState: undefined,
        }),
      ).toEqual({ shouldReveal: false });
    });

    it('プロパティ自体が省略されたとき false', () => {
      expect(
        shouldRevealInlineIframeAfterSameSrc({
          hostDisplay: 'block',
          hostVisibility: 'visible',
        }),
      ).toEqual({ shouldReveal: false });
    });

    it('数値のとき false（文字列化されても complete 扱いにならない）', () => {
      for (const iframeDocReadyState of [0, 1, -1, 123, NaN, Infinity, -Infinity]) {
        expect(
          shouldRevealInlineIframeAfterSameSrc({
            hostDisplay: 'block',
            hostVisibility: 'visible',
            iframeDocReadyState,
          }),
        ).toEqual({ shouldReveal: false });
      }
    });

    it('真偽値・オブジェクト・配列のとき false', () => {
      for (const iframeDocReadyState of [true, false, {}, [], ['complete'], { value: 'complete' }]) {
        expect(
          shouldRevealInlineIframeAfterSameSrc({
            hostDisplay: 'block',
            hostVisibility: 'visible',
            iframeDocReadyState,
          }),
        ).toEqual({ shouldReveal: false });
      }
    });

    it('complete に前後空白があるときは trim されないので false', () => {
      for (const iframeDocReadyState of [' complete', 'complete ', ' complete ', '\tcomplete\n']) {
        expect(
          shouldRevealInlineIframeAfterSameSrc({
            hostDisplay: 'block',
            hostVisibility: 'visible',
            iframeDocReadyState,
          }),
        ).toEqual({ shouldReveal: false });
      }
    });

    it('complete の近似文字列のとき false', () => {
      for (const iframeDocReadyState of [
        'complet',
        'completee',
        'completed',
        'com-plete',
        'complete.',
        'uncomplete',
        'incomplete',
      ]) {
        expect(
          shouldRevealInlineIframeAfterSameSrc({
            hostDisplay: 'block',
            hostVisibility: 'visible',
            iframeDocReadyState,
          }),
        ).toEqual({ shouldReveal: false });
      }
    });
  });

  describe('hostDisplay / hostVisibility の空・undefined・空白', () => {
    it('両方とも空文字で complete のとき true', () => {
      expect(
        shouldRevealInlineIframeAfterSameSrc({
          hostDisplay: '',
          hostVisibility: '',
          iframeDocReadyState: 'complete',
        }),
      ).toEqual({ shouldReveal: true });
    });

    it('両方とも undefined で complete のとき true', () => {
      expect(
        shouldRevealInlineIframeAfterSameSrc({
          hostDisplay: undefined,
          hostVisibility: undefined,
          iframeDocReadyState: 'complete',
        }),
      ).toEqual({ shouldReveal: true });
    });

    it('両方とも null で complete のとき true', () => {
      expect(
        shouldRevealInlineIframeAfterSameSrc({
          hostDisplay: null,
          hostVisibility: null,
          iframeDocReadyState: 'complete',
        }),
      ).toEqual({ shouldReveal: true });
    });

    it('空のオブジェクトを渡すと false', () => {
      expect(shouldRevealInlineIframeAfterSameSrc({})).toEqual({ shouldReveal: false });
    });

    it("前後に空白のある ' none ' は trim されないので none 扱いにならず complete なら true", () => {
      for (const hostDisplay of [' none ', ' none', 'none ', '\tnone\n', '  NONE  ']) {
        expect(
          shouldRevealInlineIframeAfterSameSrc({
            hostDisplay,
            hostVisibility: 'visible',
            iframeDocReadyState: 'complete',
          }),
        ).toEqual({ shouldReveal: true });
      }
    });

    it("前後に空白のある ' hidden ' は trim されないので hidden 扱いにならず complete なら true", () => {
      for (const hostVisibility of [' hidden ', ' hidden', 'hidden ', '\thidden\n', '  HIDDEN  ']) {
        expect(
          shouldRevealInlineIframeAfterSameSrc({
            hostDisplay: 'block',
            hostVisibility,
            iframeDocReadyState: 'complete',
          }),
        ).toEqual({ shouldReveal: true });
      }
    });

    it('none / hidden の近似文字列は隠れている扱いにならず complete なら true', () => {
      for (const hostDisplay of ['nonee', 'non', 'none-block', 'xnone', 'none ']) {
        expect(
          shouldRevealInlineIframeAfterSameSrc({
            hostDisplay,
            hostVisibility: 'visible',
            iframeDocReadyState: 'complete',
          }),
        ).toEqual({ shouldReveal: true });
      }
      for (const hostVisibility of ['hiddenn', 'hidde', 'hiddenx', 'xhidden']) {
        expect(
          shouldRevealInlineIframeAfterSameSrc({
            hostDisplay: 'block',
            hostVisibility,
            iframeDocReadyState: 'complete',
          }),
        ).toEqual({ shouldReveal: true });
      }
    });

    it('hostDisplay / hostVisibility が数値・真偽値のとき complete なら true', () => {
      for (const hostDisplay of [0, 1, 123, false, true, NaN]) {
        expect(
          shouldRevealInlineIframeAfterSameSrc({
            hostDisplay,
            hostVisibility: 'visible',
            iframeDocReadyState: 'complete',
          }),
        ).toEqual({ shouldReveal: true });
      }
      for (const hostVisibility of [0, 1, 123, false, true, NaN]) {
        expect(
          shouldRevealInlineIframeAfterSameSrc({
            hostDisplay: 'block',
            hostVisibility,
            iframeDocReadyState: 'complete',
          }),
        ).toEqual({ shouldReveal: true });
      }
    });

    it("hostDisplay が配列 ['none'] のときは文字列化されて none 扱いになり false", () => {
      expect(
        shouldRevealInlineIframeAfterSameSrc({
          hostDisplay: ['none'],
          hostVisibility: 'visible',
          iframeDocReadyState: 'complete',
        }),
      ).toEqual({ shouldReveal: false });
    });

    it("hostVisibility が配列 ['hidden'] のときは文字列化されて hidden 扱いになり false", () => {
      expect(
        shouldRevealInlineIframeAfterSameSrc({
          hostDisplay: 'block',
          hostVisibility: ['hidden'],
          iframeDocReadyState: 'complete',
        }),
      ).toEqual({ shouldReveal: false });
    });
  });

  describe('全角文字・絵文字・巨大な値', () => {
    it('全角の ｎｏｎｅ は none 扱いにならず complete なら true', () => {
      expect(
        shouldRevealInlineIframeAfterSameSrc({
          hostDisplay: 'ｎｏｎｅ',
          hostVisibility: 'visible',
          iframeDocReadyState: 'complete',
        }),
      ).toEqual({ shouldReveal: true });
      expect(
        shouldRevealInlineIframeAfterSameSrc({
          hostDisplay: 'ＮＯＮＥ',
          hostVisibility: 'visible',
          iframeDocReadyState: 'complete',
        }),
      ).toEqual({ shouldReveal: true });
    });

    it('全角の ｈｉｄｄｅｎ は hidden 扱いにならず complete なら true', () => {
      expect(
        shouldRevealInlineIframeAfterSameSrc({
          hostDisplay: 'block',
          hostVisibility: 'ｈｉｄｄｅｎ',
          iframeDocReadyState: 'complete',
        }),
      ).toEqual({ shouldReveal: true });
      expect(
        shouldRevealInlineIframeAfterSameSrc({
          hostDisplay: 'block',
          hostVisibility: 'ＨＩＤＤＥＮ',
          iframeDocReadyState: 'complete',
        }),
      ).toEqual({ shouldReveal: true });
    });

    it('全角の ｃｏｍｐｌｅｔｅ / ＣＯＭＰＬＥＴＥ は complete 扱いにならず false', () => {
      for (const iframeDocReadyState of ['ｃｏｍｐｌｅｔｅ', 'ＣＯＭＰＬＥＴＥ']) {
        expect(
          shouldRevealInlineIframeAfterSameSrc({
            hostDisplay: 'block',
            hostVisibility: 'visible',
            iframeDocReadyState,
          }),
        ).toEqual({ shouldReveal: false });
      }
    });

    it('絵文字が付いた none / hidden は完全一致しないので complete なら true', () => {
      expect(
        shouldRevealInlineIframeAfterSameSrc({
          hostDisplay: 'none🙂',
          hostVisibility: 'visible',
          iframeDocReadyState: 'complete',
        }),
      ).toEqual({ shouldReveal: true });
      expect(
        shouldRevealInlineIframeAfterSameSrc({
          hostDisplay: 'block',
          hostVisibility: '🙂hidden',
          iframeDocReadyState: 'complete',
        }),
      ).toEqual({ shouldReveal: true });
      expect(
        shouldRevealInlineIframeAfterSameSrc({
          hostDisplay: '🙂',
          hostVisibility: '🙂',
          iframeDocReadyState: 'complete',
        }),
      ).toEqual({ shouldReveal: true });
    });

    it('絵文字が付いた complete は完全一致しないので false', () => {
      for (const iframeDocReadyState of ['complete🙂', '🙂complete', '🙂', 'complete🎉🎉']) {
        expect(
          shouldRevealInlineIframeAfterSameSrc({
            hostDisplay: 'block',
            hostVisibility: 'visible',
            iframeDocReadyState,
          }),
        ).toEqual({ shouldReveal: false });
      }
    });

    it('巨大な hostDisplay でも none でなければ complete なら true', () => {
      expect(
        shouldRevealInlineIframeAfterSameSrc({
          hostDisplay: 'x'.repeat(100000),
          hostVisibility: 'visible',
          iframeDocReadyState: 'complete',
        }),
      ).toEqual({ shouldReveal: true });
      expect(
        shouldRevealInlineIframeAfterSameSrc({
          hostDisplay: 'none' + 'x'.repeat(100000),
          hostVisibility: 'visible',
          iframeDocReadyState: 'complete',
        }),
      ).toEqual({ shouldReveal: true });
      expect(
        shouldRevealInlineIframeAfterSameSrc({
          hostDisplay: 'none'.repeat(25000),
          hostVisibility: 'visible',
          iframeDocReadyState: 'complete',
        }),
      ).toEqual({ shouldReveal: true });
    });

    it('巨大な hostVisibility でも hidden でなければ complete なら true', () => {
      expect(
        shouldRevealInlineIframeAfterSameSrc({
          hostDisplay: 'block',
          hostVisibility: 'y'.repeat(100000),
          iframeDocReadyState: 'complete',
        }),
      ).toEqual({ shouldReveal: true });
      expect(
        shouldRevealInlineIframeAfterSameSrc({
          hostDisplay: 'block',
          hostVisibility: 'hidden'.repeat(20000),
          iframeDocReadyState: 'complete',
        }),
      ).toEqual({ shouldReveal: true });
    });

    it('巨大な readyState は complete と完全一致しないので false', () => {
      for (const iframeDocReadyState of [
        'complete' + 'x'.repeat(100000),
        'x'.repeat(100000),
        'complete'.repeat(20000),
        '🙂'.repeat(10000),
      ]) {
        expect(
          shouldRevealInlineIframeAfterSameSrc({
            hostDisplay: 'block',
            hostVisibility: 'visible',
            iframeDocReadyState,
          }),
        ).toEqual({ shouldReveal: false });
      }
    });
  });

  describe('異常な引数と返り値の形', () => {
    it('引数が null のとき TypeError を投げる', () => {
      expect(() => shouldRevealInlineIframeAfterSameSrc(null)).toThrow(TypeError);
    });

    it('引数が undefined / 省略されたとき TypeError を投げる', () => {
      expect(() => shouldRevealInlineIframeAfterSameSrc(undefined)).toThrow(TypeError);
      expect(() => shouldRevealInlineIframeAfterSameSrc()).toThrow(TypeError);
    });

    it('引数が文字列・数値・配列のときはプロパティが読めず false', () => {
      for (const p of ['complete', 123, 0, true, []]) {
        expect(shouldRevealInlineIframeAfterSameSrc(p)).toEqual({ shouldReveal: false });
      }
    });

    it('返り値は毎回 shouldReveal だけを持つオブジェクトである', () => {
      const cases = [
        { hostDisplay: 'none', hostVisibility: 'visible', iframeDocReadyState: 'complete' },
        { hostDisplay: 'block', hostVisibility: 'hidden', iframeDocReadyState: 'complete' },
        { hostDisplay: 'block', hostVisibility: 'visible', iframeDocReadyState: 'complete' },
        { hostDisplay: 'block', hostVisibility: 'visible', iframeDocReadyState: 'interactive' },
        { hostDisplay: '', hostVisibility: '', iframeDocReadyState: '' },
        { hostDisplay: undefined, hostVisibility: undefined, iframeDocReadyState: undefined },
        { hostDisplay: ' none ', hostVisibility: ' hidden ', iframeDocReadyState: 'complete' },
        { hostDisplay: 'block', hostVisibility: 'visible', iframeDocReadyState: null },
        { hostDisplay: 'block', hostVisibility: 'visible', iframeDocReadyState: 42 },
        {},
      ];
      for (const p of cases) {
        const result = shouldRevealInlineIframeAfterSameSrc(p);
        expect(Object.keys(result)).toEqual(['shouldReveal']);
        expect(typeof result.shouldReveal).toBe('boolean');
      }
    });

    it('同じ入力では毎回同じ真偽値を返す', () => {
      const p = {
        hostDisplay: 'block',
        hostVisibility: 'visible',
        iframeDocReadyState: 'complete',
      };
      expect(shouldRevealInlineIframeAfterSameSrc(p)).toEqual({ shouldReveal: true });
      expect(shouldRevealInlineIframeAfterSameSrc(p)).toEqual({ shouldReveal: true });
      expect(shouldRevealInlineIframeAfterSameSrc({ ...p, hostDisplay: 'NONE' })).toEqual({
        shouldReveal: false,
      });
    });
  });
});