import { describe, it, expect } from 'vitest';
import { commentComposeKeyAction } from './commentComposeShortcuts.js';

const base = {
  key: 'Enter',
  ctrlKey: false,
  metaKey: false,
  shiftKey: false,
  isComposing: false,
  enterSendsComment: false,
};

const make = (overrides = {}) => ({ ...base, ...overrides });

describe('commentComposeKeyAction', () => {
  describe('key が Enter 以外のときは常に default', () => {
    it.each([
      ['enter'],
      ['ENTER'],
      ['Enter '],
      [' Enter'],
      [' Enter '],
      ['\tEnter'],
      ['Enter\n'],
      ['Enter\r\n'],
      ['Tab'],
      ['Escape'],
      ['Shift'],
      ['Control'],
      ['Meta'],
      ['Alt'],
      [' '],
      [''],
      ['a'],
      ['e'],
      ['Ente'],
      ['Enterr'],
      ['EnterEnter'],
      ['Ｅｎｔｅｒ'],
      ['ＥNTER'],
      ['エンター'],
      ['えんたー'],
      ['改行'],
      ['送信'],
      ['😀'],
      ['🔥'],
      ['⌨️'],
      ['Enter😀'],
      ['😀Enter'],
      ['\u0000'],
      ['\u0000Enter'],
      ['Enter\u0000'],
    ])('key=%j では修飾キーや設定にかかわらず default', (key) => {
      expect(commentComposeKeyAction(make({ key }))).toBe('default');
      expect(
        commentComposeKeyAction(
          make({ key, ctrlKey: true, enterSendsComment: true }),
        ),
      ).toBe('default');
      expect(
        commentComposeKeyAction(
          make({ key, metaKey: true, enterSendsComment: true }),
        ),
      ).toBe('default');
      expect(
        commentComposeKeyAction(
          make({
            key,
            ctrlKey: true,
            metaKey: true,
            shiftKey: false,
            isComposing: false,
            enterSendsComment: true,
          }),
        ),
      ).toBe('default');
    });

    it.each([[null], [undefined], [0], [1], [false], [true], [NaN]])(
      'key が文字列でない値 %j のときは default',
      (key) => {
        expect(commentComposeKeyAction(make({ key }))).toBe('default');
        expect(
          commentComposeKeyAction(
            make({ key, ctrlKey: true, enterSendsComment: true }),
          ),
        ).toBe('default');
      },
    );

    it('key が巨大な文字列のときは default', () => {
      const huge = 'x'.repeat(100000);
      expect(commentComposeKeyAction(make({ key: huge }))).toBe('default');
      expect(
        commentComposeKeyAction(
          make({ key: `Enter${huge}`, ctrlKey: true, enterSendsComment: true }),
        ),
      ).toBe('default');
      expect(
        commentComposeKeyAction(
          make({ key: `${huge}Enter`, metaKey: true, enterSendsComment: true }),
        ),
      ).toBe('default');
      expect(
        commentComposeKeyAction(make({ key: 'あ'.repeat(10000) }))).toBe(
          'default',
        );
      expect(
        commentComposeKeyAction(make({ key: '😀'.repeat(10000) }))).toBe(
          'default',
        );
    });

    it('key が Enter と完全一致するときだけ Enter として扱われる', () => {
      expect(
        commentComposeKeyAction(make({ key: 'Enter', enterSendsComment: true })),
      ).toBe('submit');
      expect(
        commentComposeKeyAction(
          make({ key: String.fromCharCode(69, 110, 116, 101, 114), enterSendsComment: true }),
        ),
      ).toBe('submit');
    });
  });

  describe('isComposing が true のときは常に default', () => {
    it.each([
      [{ ctrlKey: true }, 'Ctrl+Enter'],
      [{ metaKey: true }, 'Meta+Enter'],
      [{ ctrlKey: true, metaKey: true }, 'Ctrl+Meta+Enter'],
      [{ ctrlKey: true, shiftKey: true }, 'Ctrl+Shift+Enter'],
      [{ metaKey: true, shiftKey: true }, 'Meta+Shift+Enter'],
      [{ shiftKey: true }, 'Shift+Enter'],
      [{ enterSendsComment: true }, 'enterSendsComment=true'],
      [
        { ctrlKey: true, enterSendsComment: true },
        'Ctrl+Enter / enterSendsComment=true',
      ],
      [
        { metaKey: true, enterSendsComment: false },
        'Meta+Enter / enterSendsComment=false',
      ],
      [
        {
          ctrlKey: true,
          metaKey: true,
          shiftKey: true,
          enterSendsComment: true,
        },
        '全修飾あり',
      ],
      [{}, '修飾なし'],
    ])('%s (%s) でも default', (overrides) => {
      expect(
        commentComposeKeyAction(make({ ...overrides, isComposing: true })),
      ).toBe('default');
    });

    it.each([[1], ['true'], ['yes'], [{}], [[]]])(
      'isComposing が truthy な値 %j のときは default',
      (isComposing) => {
        expect(
          commentComposeKeyAction(
            make({ isComposing, ctrlKey: true, enterSendsComment: true }),
          ),
        ).toBe('default');
      },
    );

    it.each([[false], [0], [''], [null], [undefined], [NaN]])(
      'isComposing が falsy な値 %j のときは通常判定に進む',
      (isComposing) => {
        expect(
          commentComposeKeyAction(
            make({ isComposing, enterSendsComment: true }),
          ),
        ).toBe('submit');
        expect(
          commentComposeKeyAction(
            make({ isComposing, enterSendsComment: false }),
          ),
        ).toBe('default');
      },
    );
  });

  describe('Ctrl / Meta 付き Enter は submit', () => {
    it.each([
      [{ ctrlKey: true, metaKey: false }],
      [{ ctrlKey: false, metaKey: true }],
      [{ ctrlKey: true, metaKey: true }],
    ])('%o では enterSendsComment や shiftKey にかかわらず submit', (mod) => {
      expect(
        commentComposeKeyAction(
          make({ ...mod, enterSendsComment: false, shiftKey: false }),
        ),
      ).toBe('submit');
      expect(
        commentComposeKeyAction(
          make({ ...mod, enterSendsComment: false, shiftKey: true }),
        ),
      ).toBe('submit');
      expect(
        commentComposeKeyAction(
          make({ ...mod, enterSendsComment: true, shiftKey: false }),
        ),
      ).toBe('submit');
      expect(
        commentComposeKeyAction(
          make({ ...mod, enterSendsComment: true, shiftKey: true }),
        ),
      ).toBe('submit');
    });

    it.each([
      [{ ctrlKey: 1 }],
      [{ ctrlKey: 'yes' }],
      [{ ctrlKey: {} }],
      [{ ctrlKey: [] }],
      [{ metaKey: 1 }],
      [{ metaKey: 'yes' }],
      [{ metaKey: {} }],
      [{ metaKey: [] }],
      [{ ctrlKey: 0, metaKey: 'x' }],
      [{ ctrlKey: 'x', metaKey: null }],
    ])('ctrlKey / metaKey が truthy な %o のときは submit', (mod) => {
      expect(
        commentComposeKeyAction(
          make({ ...mod, enterSendsComment: false, shiftKey: true }),
        ),
      ).toBe('submit');
    });

    it.each([
      [{ ctrlKey: 0, metaKey: '' }],
      [{ ctrlKey: null, metaKey: undefined }],
      [{ ctrlKey: false, metaKey: NaN }],
      [{ ctrlKey: '', metaKey: 0 }],
    ])('ctrlKey / metaKey が共に falsy な %o のときは修飾なしとして扱われる', (mod) => {
      expect(
        commentComposeKeyAction(make({ ...mod, enterSendsComment: false })),
      ).toBe('default');
      expect(
        commentComposeKeyAction(make({ ...mod, enterSendsComment: true })),
      ).toBe('submit');
      expect(
        commentComposeKeyAction(
          make({ ...mod, enterSendsComment: true, shiftKey: true }),
        ),
      ).toBe('default');
    });
  });

  describe('修飾なし Enter', () => {
    it('enterSendsComment=true かつ shiftKey=false なら submit', () => {
      expect(
        commentComposeKeyAction(
          make({ enterSendsComment: true, shiftKey: false }),
        ),
      ).toBe('submit');
    });

    it('enterSendsComment=true かつ shiftKey=true なら default', () => {
      expect(
        commentComposeKeyAction(
          make({ enterSendsComment: true, shiftKey: true }),
        ),
      ).toBe('default');
    });

    it('enterSendsComment=false なら shiftKey にかかわらず default', () => {
      expect(
        commentComposeKeyAction(
          make({ enterSendsComment: false, shiftKey: false }),
        ),
      ).toBe('default');
      expect(
        commentComposeKeyAction(
          make({ enterSendsComment: false, shiftKey: true }),
        ),
      ).toBe('default');
    });

    it.each([[1], ['true'], ['yes'], [{}], [[]]])(
      'enterSendsComment が truthy な値 %j なら shiftKey なしで submit / ありで default',
      (enterSendsComment) => {
        expect(
          commentComposeKeyAction(make({ enterSendsComment, shiftKey: false })),
        ).toBe('submit');
        expect(
          commentComposeKeyAction(make({ enterSendsComment, shiftKey: true })),
        ).toBe('default');
      },
    );

    it.each([[false], [0], [''], [null], [undefined], [NaN]])(
      'enterSendsComment が falsy な値 %j なら default',
      (enterSendsComment) => {
        expect(
          commentComposeKeyAction(make({ enterSendsComment, shiftKey: false })),
        ).toBe('default');
        expect(
          commentComposeKeyAction(make({ enterSendsComment, shiftKey: true })),
        ).toBe('default');
      },
    );

    it.each([[1], ['shift'], [{}], [[]]])(
      'shiftKey が truthy な値 %j なら enterSendsComment=true でも default',
      (shiftKey) => {
        expect(
          commentComposeKeyAction(make({ enterSendsComment: true, shiftKey })),
        ).toBe('default');
      },
    );

    it.each([[false], [0], [''], [null], [undefined], [NaN]])(
      'shiftKey が falsy な値 %j なら enterSendsComment=true で submit',
      (shiftKey) => {
        expect(
          commentComposeKeyAction(make({ enterSendsComment: true, shiftKey })),
        ).toBe('submit');
      },
    );
  });

  describe('全 boolean の組み合わせ (key=Enter)', () => {
    // [ctrlKey, metaKey, shiftKey, isComposing, enterSendsComment, expected]
    it.each([
      // isComposing=true: 常に default (16通り)
      [false, false, false, true, false, 'default'],
      [false, false, false, true, true, 'default'],
      [false, false, true, true, false, 'default'],
      [false, false, true, true, true, 'default'],
      [false, true, false, true, false, 'default'],
      [false, true, false, true, true, 'default'],
      [false, true, true, true, false, 'default'],
      [false, true, true, true, true, 'default'],
      [true, false, false, true, false, 'default'],
      [true, false, false, true, true, 'default'],
      [true, false, true, true, false, 'default'],
      [true, false, true, true, true, 'default'],
      [true, true, false, true, false, 'default'],
      [true, true, false, true, true, 'default'],
      [true, true, true, true, false, 'default'],
      [true, true, true, true, true, 'default'],
      // isComposing=false, 修飾なし
      [false, false, false, false, false, 'default'],
      [false, false, false, false, true, 'submit'],
      [false, false, true, false, false, 'default'],
      [false, false, true, false, true, 'default'],
      // isComposing=false, Meta のみ
      [false, true, false, false, false, 'submit'],
      [false, true, false, false, true, 'submit'],
      [false, true, true, false, false, 'submit'],
      [false, true, true, false, true, 'submit'],
      // isComposing=false, Ctrl のみ
      [true, false, false, false, false, 'submit'],
      [true, false, false, false, true, 'submit'],
      [true, false, true, false, false, 'submit'],
      [true, false, true, false, true, 'submit'],
      // isComposing=false, Ctrl+Meta
      [true, true, false, false, false, 'submit'],
      [true, true, false, false, true, 'submit'],
      [true, true, true, false, false, 'submit'],
      [true, true, true, false, true, 'submit'],
    ])(
      'ctrl=%s meta=%s shift=%s composing=%s enterSends=%s => %s',
      (ctrlKey, metaKey, shiftKey, isComposing, enterSendsComment, expected) => {
        expect(
          commentComposeKeyAction({
            key: 'Enter',
            ctrlKey,
            metaKey,
            shiftKey,
            isComposing,
            enterSendsComment,
          }),
        ).toBe(expected);
      },
    );
  });

  describe('異常な入力・欠けた入力', () => {
    it('p が null だと TypeError になる (実装はガードしない)', () => {
      expect(() => commentComposeKeyAction(null)).toThrow(TypeError);
    });

    it('p が undefined だと TypeError になる (実装はガードしない)', () => {
      expect(() => commentComposeKeyAction(undefined)).toThrow(TypeError);
      expect(() => commentComposeKeyAction()).toThrow(TypeError);
    });

    it('空オブジェクトでは key が Enter でないため default', () => {
      expect(commentComposeKeyAction({})).toBe('default');
    });

    it('key だけがあり他の項目が undefined なら default', () => {
      expect(commentComposeKeyAction({ key: 'Enter' })).toBe('default');
    });

    it('key=Enter と enterSendsComment=true だけなら submit', () => {
      expect(
        commentComposeKeyAction({ key: 'Enter', enterSendsComment: true }),
      ).toBe('submit');
    });

    it('key=Enter と ctrlKey=true だけなら submit', () => {
      expect(commentComposeKeyAction({ key: 'Enter', ctrlKey: true })).toBe(
        'submit',
      );
    });

    it('key=Enter と metaKey=true だけなら submit', () => {
      expect(commentComposeKeyAction({ key: 'Enter', metaKey: true })).toBe(
        'submit',
      );
    });

    it('key=Enter と isComposing=true だけなら default', () => {
      expect(
        commentComposeKeyAction({
          key: 'Enter',
          isComposing: true,
          ctrlKey: true,
          enterSendsComment: true,
        }),
      ).toBe('default');
    });

    it.each([[''], [0], [false]])(
      'p が null / undefined 以外のプリミティブ %j なら key が undefined 扱いで default',
      (p) => {
        expect(commentComposeKeyAction(p)).toBe('default');
      },
    );

    it('余分なプロパティがあっても結果は変わらない', () => {
      expect(
        commentComposeKeyAction({
          ...make({ enterSendsComment: true }),
          extra: '合成データ',
          altKey: true,
          repeat: true,
          keyCode: 13,
          which: 13,
          text: '合成コメント本文',
        }),
      ).toBe('submit');
      expect(
        commentComposeKeyAction({
          ...make({ enterSendsComment: false }),
          altKey: true,
          repeat: true,
        }),
      ).toBe('default');
    });

    it('入力オブジェクトを変更しない', () => {
      const p = make({ enterSendsComment: true });
      const snapshot = { ...p };
      expect(commentComposeKeyAction(p)).toBe('submit');
      expect(p).toEqual(snapshot);

      const frozen = Object.freeze(make({ ctrlKey: true }));
      expect(commentComposeKeyAction(frozen)).toBe('submit');
      expect(frozen).toEqual(make({ ctrlKey: true }));
    });

    it('同じ入力では常に同じ結果を返す', () => {
      const p = make({ enterSendsComment: true });
      expect(commentComposeKeyAction(p)).toBe('submit');
      expect(commentComposeKeyAction(p)).toBe('submit');
      expect(commentComposeKeyAction({ ...p })).toBe('submit');
    });
  });
});