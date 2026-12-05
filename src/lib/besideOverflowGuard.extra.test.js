import { describe, it, expect } from 'vitest';
import {
  decideBesideOverflow,
  createBesideOverflowMemory,
  besideOverflowFor,
  rememberBesideOverflow,
} from './besideOverflowGuard.js';

describe('decideBesideOverflow', () => {
  describe('正常系と提示例', () => {
    it('はみ出しが大きく、縮めれば収まる場合は cap になる', () => {
      expect(
        decideBesideOverflow({
          viewportWidth: 1000,
          hostRect: { right: 1100, width: 640 },
        }),
      ).toEqual({ action: 'cap', capPx: 528 });
    });

    it('右端が viewportWidth + 1 ちょうどなら none になる', () => {
      expect(
        decideBesideOverflow({
          viewportWidth: 1000,
          hostRect: { right: 1001, width: 640 },
        }),
      ).toEqual({ action: 'none' });
    });

    it('右端が viewportWidth 以下なら none になる', () => {
      expect(
        decideBesideOverflow({
          viewportWidth: 1000,
          hostRect: { right: 900, width: 640 },
        }),
      ).toEqual({ action: 'none' });
    });

    it('縮めても minCapPx 未満なら below になる', () => {
      expect(
        decideBesideOverflow({
          viewportWidth: 1000,
          hostRect: { right: 1400, width: 640 },
        }),
      ).toEqual({ action: 'below' });
    });

    it('trailingRights の最大値と scrollX を使い、NaN は無視する', () => {
      expect(
        decideBesideOverflow({
          viewportWidth: 1000,
          hostRect: { right: 900, width: 640 },
          trailingRights: [1200, NaN],
          scrollX: 10,
        }),
      ).toEqual({ action: 'cap', capPx: 418 });
    });
  });

  describe('境界値', () => {
    it('はみ出しが 1 をわずかに超えると cap 判定になる', () => {
      expect(
        decideBesideOverflow({
          viewportWidth: 1000,
          hostRect: { right: 1002, width: 640 },
        }),
      ).toEqual({ action: 'cap', capPx: 626 });
    });

    it('小数のはみ出しでは capPx が切り捨てられる', () => {
      expect(
        decideBesideOverflow({
          viewportWidth: 1000,
          hostRect: { right: 1001.5, width: 640 },
        }),
      ).toEqual({ action: 'cap', capPx: 626 });
    });

    it('capPx が既定の minCapPx ちょうど 320 なら cap になる', () => {
      expect(
        decideBesideOverflow({
          viewportWidth: 1000,
          hostRect: { right: 1308, width: 640 },
        }),
      ).toEqual({ action: 'cap', capPx: 320 });
    });

    it('capPx が既定の minCapPx より 1 小さい 319 なら below になる', () => {
      expect(
        decideBesideOverflow({
          viewportWidth: 1000,
          hostRect: { right: 1309, width: 640 },
        }),
      ).toEqual({ action: 'below' });
    });

    it('カスタム minCapPx と capPx が一致すれば cap になる', () => {
      expect(
        decideBesideOverflow({
          viewportWidth: 1000,
          hostRect: { right: 1100, width: 640 },
          minCapPx: 528,
        }),
      ).toEqual({ action: 'cap', capPx: 528 });
    });

    it('カスタム minCapPx を capPx が 1 下回れば below になる', () => {
      expect(
        decideBesideOverflow({
          viewportWidth: 1000,
          hostRect: { right: 1100, width: 640 },
          minCapPx: 529,
        }),
      ).toEqual({ action: 'below' });
    });

    it('minCapPx が 0 なら通常は below になる量でも cap になる', () => {
      expect(
        decideBesideOverflow({
          viewportWidth: 1000,
          hostRect: { right: 1400, width: 640 },
          minCapPx: 0,
        }),
      ).toEqual({ action: 'cap', capPx: 228 });
    });

    it('safeRight が 0 ならその分だけ capPx が大きくなる', () => {
      expect(
        decideBesideOverflow({
          viewportWidth: 1000,
          hostRect: { right: 1100, width: 640 },
          safeRight: 0,
        }),
      ).toEqual({ action: 'cap', capPx: 540 });
    });

    it('safeRight が負数ならその分だけ capPx が大きくなる', () => {
      expect(
        decideBesideOverflow({
          viewportWidth: 1000,
          hostRect: { right: 1100, width: 640 },
          safeRight: -12,
        }),
      ).toEqual({ action: 'cap', capPx: 552 });
    });

    it('width が小数なら計算後に切り捨てられる', () => {
      expect(
        decideBesideOverflow({
          viewportWidth: 1000,
          hostRect: { right: 1100, width: 640.9 },
        }),
      ).toEqual({ action: 'cap', capPx: 528 });
    });
  });

  describe('trailingRights / scrollX', () => {
    it('trailingRights が hostRect.right より小さいだけなら無視される', () => {
      expect(
        decideBesideOverflow({
          viewportWidth: 1000,
          hostRect: { right: 950, width: 640 },
          trailingRights: [800, 900, 949],
        }),
      ).toEqual({ action: 'none' });
    });

    it('trailingRights が空配列・null・undefined でも hostRect だけで判定する', () => {
      const base = {
        viewportWidth: 1000,
        hostRect: { right: 1100, width: 640 },
      };
      expect(decideBesideOverflow({ ...base, trailingRights: [] })).toEqual({
        action: 'cap',
        capPx: 528,
      });
      expect(decideBesideOverflow({ ...base, trailingRights: null })).toEqual({
        action: 'cap',
        capPx: 528,
      });
      expect(
        decideBesideOverflow({ ...base, trailingRights: undefined }),
      ).toEqual({ action: 'cap', capPx: 528 });
    });

    it('trailingRights の Infinity・文字列・全角文字・絵文字・null は有限数でないため無視される', () => {
      expect(
        decideBesideOverflow({
          viewportWidth: 1000,
          hostRect: { right: 1100, width: 640 },
          trailingRights: [Infinity, -Infinity, '1200', '１２００', '🔥', null, undefined, {}],
        }),
      ).toEqual({ action: 'cap', capPx: 528 });
    });

    it('trailingRights が文字列なら各文字は有限数でないため無視される', () => {
      expect(
        decideBesideOverflow({
          viewportWidth: 1000,
          hostRect: { right: 1100, width: 640 },
          trailingRights: '1200',
        }),
      ).toEqual({ action: 'cap', capPx: 528 });
    });

    it('trailingRights が反復可能でない数値なら TypeError になる', () => {
      expect(() =>
        decideBesideOverflow({
          viewportWidth: 1000,
          hostRect: { right: 1100, width: 640 },
          trailingRights: 1200,
        }),
      ).toThrow(TypeError);
    });

    it('scrollX が負数ならはみ出しがその分減る', () => {
      expect(
        decideBesideOverflow({
          viewportWidth: 1000,
          hostRect: { right: 1100, width: 640 },
          scrollX: -50,
        }),
      ).toEqual({ action: 'cap', capPx: 578 });
    });

    it('scrollX が数値文字列なら数値として使われる', () => {
      expect(
        decideBesideOverflow({
          viewportWidth: 1000,
          hostRect: { right: 1100, width: 640 },
          scrollX: '10',
        }),
      ).toEqual({ action: 'cap', capPx: 518 });
    });

    it('scrollX が NaN・null・空文字・絵文字なら 0 として扱われる', () => {
      const base = {
        viewportWidth: 1000,
        hostRect: { right: 1100, width: 640 },
      };
      for (const scrollX of [NaN, null, undefined, '', '🔥', 'あ']) {
        expect(decideBesideOverflow({ ...base, scrollX })).toEqual({
          action: 'cap',
          capPx: 528,
        });
      }
    });

    it('scrollX が Infinity なら収まらないため below になる', () => {
      expect(
        decideBesideOverflow({
          viewportWidth: 1000,
          hostRect: { right: 1100, width: 640 },
          scrollX: Infinity,
        }),
      ).toEqual({ action: 'below' });
    });

    it('scrollX が巨大なら below になる', () => {
      expect(
        decideBesideOverflow({
          viewportWidth: 1000,
          hostRect: { right: 1100, width: 640 },
          scrollX: 1_000_000_000,
        }),
      ).toEqual({ action: 'below' });
    });
  });

  describe('safeRight / minCapPx のフォールバック', () => {
    it('safeRight が有限数でない場合は既定の 12 になる', () => {
      const base = {
        viewportWidth: 1000,
        hostRect: { right: 1100, width: 640 },
      };
      for (const safeRight of [NaN, Infinity, -Infinity, null, undefined, '0', '１２', '🔥']) {
        expect(decideBesideOverflow({ ...base, safeRight })).toEqual({
          action: 'cap',
          capPx: 528,
        });
      }
    });

    it('minCapPx が有限数でない場合は既定の 320 になる', () => {
      const base = {
        viewportWidth: 1000,
        hostRect: { right: 1400, width: 640 },
      };
      for (const minCapPx of [NaN, Infinity, -Infinity, null, undefined, '100', '３２０', '🔥']) {
        expect(decideBesideOverflow({ ...base, minCapPx })).toEqual({
          action: 'below',
        });
      }
    });
  });

  describe('異常な入力では none になる', () => {
    it('引数が無い・null・undefined・空文字・数値・文字列でも例外なく none になる', () => {
      expect(decideBesideOverflow()).toEqual({ action: 'none' });
      expect(decideBesideOverflow(null)).toEqual({ action: 'none' });
      expect(decideBesideOverflow(undefined)).toEqual({ action: 'none' });
      expect(decideBesideOverflow('')).toEqual({ action: 'none' });
      expect(decideBesideOverflow(1000)).toEqual({ action: 'none' });
      expect(decideBesideOverflow('テスト用文字列🔥')).toEqual({ action: 'none' });
      expect(decideBesideOverflow([])).toEqual({ action: 'none' });
      expect(decideBesideOverflow({})).toEqual({ action: 'none' });
    });

    it('viewportWidth が正でない・有限な数値に変換できない場合は none になる', () => {
      const hostRect = { right: 1100, width: 640 };
      for (const viewportWidth of [0, -1, -1000, NaN, null, undefined, '', 'abc', '１０００', '🔥', false]) {
        expect(decideBesideOverflow({ viewportWidth, hostRect })).toEqual({
          action: 'none',
        });
      }
    });

    it('viewportWidth が Infinity ならはみ出しは負の無限大となり none になる', () => {
      expect(
        decideBesideOverflow({
          viewportWidth: Infinity,
          hostRect: { right: 1100, width: 640 },
        }),
      ).toEqual({ action: 'none' });
    });

    it('viewportWidth が数値文字列なら数値として使われる', () => {
      expect(
        decideBesideOverflow({
          viewportWidth: '1000',
          hostRect: { right: 1100, width: 640 },
        }),
      ).toEqual({ action: 'cap', capPx: 528 });
      expect(
        decideBesideOverflow({
          viewportWidth: ' 1000 ',
          hostRect: { right: 1100, width: 640 },
        }),
      ).toEqual({ action: 'cap', capPx: 528 });
    });

    it('hostRect が無い・null・空オブジェクトの場合は none になる', () => {
      expect(decideBesideOverflow({ viewportWidth: 1000 })).toEqual({
        action: 'none',
      });
      expect(
        decideBesideOverflow({ viewportWidth: 1000, hostRect: null }),
      ).toEqual({ action: 'none' });
      expect(
        decideBesideOverflow({ viewportWidth: 1000, hostRect: undefined }),
      ).toEqual({ action: 'none' });
      expect(decideBesideOverflow({ viewportWidth: 1000, hostRect: {} })).toEqual({
        action: 'none',
      });
    });

    it('hostRect.right が有限数でない場合は none になる', () => {
      for (const right of [NaN, Infinity, -Infinity, null, undefined, '', '1100', '１１００', '🔥']) {
        expect(
          decideBesideOverflow({
            viewportWidth: 1000,
            hostRect: { right, width: 640 },
          }),
        ).toEqual({ action: 'none' });
      }
    });

    it('hostRect.width が正でない場合は none になる', () => {
      for (const width of [0, -1, -640, NaN, null, undefined, '', 'あ', '🔥']) {
        expect(
          decideBesideOverflow({
            viewportWidth: 1000,
            hostRect: { right: 1100, width },
          }),
        ).toEqual({ action: 'none' });
      }
    });

    it('hostRect.right が負数ならはみ出さないため none になる', () => {
      expect(
        decideBesideOverflow({
          viewportWidth: 1000,
          hostRect: { right: -100, width: 640 },
        }),
      ).toEqual({ action: 'none' });
    });
  });

  describe('巨大な値', () => {
    it('width が巨大なら capPx も巨大になる', () => {
      expect(
        decideBesideOverflow({
          viewportWidth: 1000,
          hostRect: { right: 1100, width: 1_000_000_000_000 },
        }),
      ).toEqual({ action: 'cap', capPx: 999_999_999_888 });
    });

    it('width が Infinity なら capPx は Infinity になる', () => {
      expect(
        decideBesideOverflow({
          viewportWidth: 1000,
          hostRect: { right: 1100, width: Infinity },
        }),
      ).toEqual({ action: 'cap', capPx: Infinity });
    });

    it('viewportWidth と right が巨大でも差分で判定する', () => {
      expect(
        decideBesideOverflow({
          viewportWidth: 1_000_000_000_000,
          hostRect: { right: 1_000_000_000_100, width: 640 },
        }),
      ).toEqual({ action: 'cap', capPx: 528 });
    });
  });
});

describe('createBesideOverflowMemory', () => {
  it('初期状態は { vw: 0, capPx: null, below: false } である', () => {
    expect(createBesideOverflowMemory()).toEqual({
      vw: 0,
      capPx: null,
      below: false,
    });
  });

  it('呼ぶたびに新しいオブジェクトを返し、一方を変更しても他方に影響しない', () => {
    const a = createBesideOverflowMemory();
    const b = createBesideOverflowMemory();
    expect(a).toEqual(b);
    expect(a).not.toBe(b);

    a.vw = 1000;
    a.capPx = 400;
    a.below = true;

    expect(b).toEqual({ vw: 0, capPx: null, below: false });
    expect(createBesideOverflowMemory()).toEqual({
      vw: 0,
      capPx: null,
      below: false,
    });
  });
});

describe('besideOverflowFor', () => {
  it('mem が無い場合は null になる', () => {
    expect(besideOverflowFor(null, 1000)).toBeNull();
    expect(besideOverflowFor(undefined, 1000)).toBeNull();
    expect(besideOverflowFor('', 1000)).toBeNull();
  });

  it('何も覚えていない場合は vw が一致しても null になる', () => {
    const mem = createBesideOverflowMemory();
    expect(besideOverflowFor(mem, 0)).toBeNull();
    expect(besideOverflowFor({ vw: 1000, capPx: null, below: false }, 1000)).toBeNull();
    expect(besideOverflowFor({ vw: 1000, capPx: undefined, below: false }, 1000)).toBeNull();
  });

  it('空オブジェクトの mem は vw が一致しないため null になる', () => {
    expect(besideOverflowFor({}, 1000)).toBeNull();
    expect(besideOverflowFor({}, 0)).toBeNull();
  });

  it('覚えた cap を同じ vw で取り出せる', () => {
    const mem = createBesideOverflowMemory();
    rememberBesideOverflow(mem, 1000, { action: 'cap', capPx: 528 });
    expect(besideOverflowFor(mem, 1000)).toEqual({
      capPx: 528,
      below: false,
    });
  });

  it('覚えた below を同じ vw で取り出せる', () => {
    const mem = createBesideOverflowMemory();
    rememberBesideOverflow(mem, 1000, { action: 'below' });
    expect(besideOverflowFor(mem, 1000)).toEqual({
      capPx: null,
      below: true,
    });
  });

  it('capPx が 0 の場合も覚えているものとして取り出せる', () => {
    expect(besideOverflowFor({ vw: 1000, capPx: 0, below: false }, 1000)).toEqual({
      capPx: 0,
      below: false,
    });
  });

  it('vw が違う場合は null になる', () => {
    const mem = createBesideOverflowMemory();
    rememberBesideOverflow(mem, 1000, { action: 'cap', capPx: 528 });
    expect(besideOverflowFor(mem, 999)).toBeNull();
    expect(besideOverflowFor(mem, 1001)).toBeNull();
    expect(besideOverflowFor(mem, 0)).toBeNull();
  });

  it('vw は四捨五入して比較される', () => {
    const mem = createBesideOverflowMemory();
    rememberBesideOverflow(mem, 1000, { action: 'cap', capPx: 528 });
    expect(besideOverflowFor(mem, 1000.4)).toEqual({
      capPx: 528,
      below: false,
    });
    expect(besideOverflowFor(mem, 999.5)).toEqual({
      capPx: 528,
      below: false,
    });
    expect(besideOverflowFor(mem, 1000.5)).toBeNull();
  });

  it('vw が数値文字列なら数値として比較され、全角・空文字・絵文字・null は 0 として比較される', () => {
    const mem = createBesideOverflowMemory();
    rememberBesideOverflow(mem, 1000, { action: 'cap', capPx: 528 });
    expect(besideOverflowFor(mem, '1000')).toEqual({
      capPx: 528,
      below: false,
    });
    expect(besideOverflowFor(mem, '１０００')).toBeNull();
    expect(besideOverflowFor(mem, '')).toBeNull();
    expect(besideOverflowFor(mem, '🔥')).toBeNull();
    expect(besideOverflowFor(mem, null)).toBeNull();
    expect(besideOverflowFor(mem, undefined)).toBeNull();
    expect(besideOverflowFor(mem, NaN)).toBeNull();
  });

  it('返されるオブジェクトはコピーであり、変更しても記憶に影響しない', () => {
    const mem = createBesideOverflowMemory();
    rememberBesideOverflow(mem, 1000, { action: 'cap', capPx: 528 });
    const first = besideOverflowFor(mem, 1000);
    const second = besideOverflowFor(mem, 1000);
    expect(first).toEqual(second);
    expect(first).not.toBe(second);
    first.capPx = 1;
    first.below = true;
    expect(besideOverflowFor(mem, 1000)).toEqual({
      capPx: 528,
      below: false,
    });
  });
});

describe('rememberBesideOverflow', () => {
  it('mem が無い場合は false になる', () => {
    expect(rememberBesideOverflow(null, 1000, { action: 'below' })).toBe(false);
    expect(rememberBesideOverflow(undefined, 1000, { action: 'below' })).toBe(false);
  });

  it('decision が無い場合は false で記憶は変わらない', () => {
    const mem = createBesideOverflowMemory();
    expect(rememberBesideOverflow(mem, 1000, null)).toBe(false);
    expect(rememberBesideOverflow(mem, 1000, undefined)).toBe(false);
    expect(mem).toEqual({ vw: 0, capPx: null, below: false });
  });

  it("decision が 'none' の場合は false で、vw が違っても記憶は消えない", () => {
    const mem = createBesideOverflowMemory();
    expect(rememberBesideOverflow(mem, 1000, { action: 'cap', capPx: 528 })).toBe(true);
    expect(rememberBesideOverflow(mem, 2000, { action: 'none' })).toBe(false);
    expect(mem).toEqual({ vw: 1000, capPx: 528, below: false });
    expect(besideOverflowFor(mem, 1000)).toEqual({
      capPx: 528,
      below: false,
    });
  });

  it('cap は同じ幅ではより小さいときだけ更新される流れを確認する', () => {
    const mem = createBesideOverflowMemory();

    expect(rememberBesideOverflow(mem, 1000, { action: 'cap', capPx: 528 })).toBe(true);
    expect(mem).toEqual({ vw: 1000, capPx: 528, below: false });

    expect(rememberBesideOverflow(mem, 1000, { action: 'cap', capPx: 600 })).toBe(false);
    expect(mem).toEqual({ vw: 1000, capPx: 528, below: false });

    expect(rememberBesideOverflow(mem, 1000, { action: 'cap', capPx: 528 })).toBe(false);
    expect(mem).toEqual({ vw: 1000, capPx: 528, below: false });

    expect(rememberBesideOverflow(mem, 1000, { action: 'cap', capPx: 400 })).toBe(true);
    expect(mem).toEqual({ vw: 1000, capPx: 400, below: false });
    expect(besideOverflowFor(mem, 1000)).toEqual({
      capPx: 400,
      below: false,
    });
  });

  it('cap の後に below を覚えると、以後の cap・below は同じ幅では更新されない', () => {
    const mem = createBesideOverflowMemory();

    expect(rememberBesideOverflow(mem, 1000, { action: 'cap', capPx: 400 })).toBe(true);
    expect(rememberBesideOverflow(mem, 1000, { action: 'below' })).toBe(true);
    expect(mem).toEqual({ vw: 1000, capPx: 400, below: true });
    expect(besideOverflowFor(mem, 1000)).toEqual({
      capPx: 400,
      below: true,
    });

    expect(rememberBesideOverflow(mem, 1000, { action: 'cap', capPx: 100 })).toBe(false);
    expect(rememberBesideOverflow(mem, 1000, { action: 'below' })).toBe(false);
    expect(mem).toEqual({ vw: 1000, capPx: 400, below: true });
  });

  it('below だけを覚えた場合は capPx は null のままである', () => {
    const mem = createBesideOverflowMemory();
    expect(rememberBesideOverflow(mem, 1000, { action: 'below' })).toBe(true);
    expect(mem).toEqual({ vw: 1000, capPx: null, below: true });
    expect(rememberBesideOverflow(mem, 1000, { action: 'cap', capPx: 500 })).toBe(false);
    expect(mem).toEqual({ vw: 1000, capPx: null, below: true });
  });

  it('vw が変わったら記憶を消してから入れ直すため、大きい cap や below 解除が起きる', () => {
    const mem = createBesideOverflowMemory();

    expect(rememberBesideOverflow(mem, 1000, { action: 'below' })).toBe(true);
    expect(mem).toEqual({ vw: 1000, capPx: null, below: true });

    expect(rememberBesideOverflow(mem, 1200, { action: 'cap', capPx: 600 })).toBe(true);
    expect(mem).toEqual({ vw: 1200, capPx: 600, below: false });
    expect(besideOverflowFor(mem, 1000)).toBeNull();
    expect(besideOverflowFor(mem, 1200)).toEqual({
      capPx: 600,
      below: false,
    });

    expect(rememberBesideOverflow(mem, 800, { action: 'below' })).toBe(true);
    expect(mem).toEqual({ vw: 800, capPx: null, below: true });
  });

  it('vw の四捨五入が同じなら幅変更として扱わず、小さい cap への更新だけが起きる', () => {
    const mem = createBesideOverflowMemory();

    expect(rememberBesideOverflow(mem, 1000, { action: 'cap', capPx: 528 })).toBe(true);
    expect(rememberBesideOverflow(mem, 1000.4, { action: 'cap', capPx: 500 })).toBe(true);
    expect(mem).toEqual({ vw: 1000, capPx: 500, below: false });

    expect(rememberBesideOverflow(mem, 1000.5, { action: 'cap', capPx: 600 })).toBe(true);
    expect(mem).toEqual({ vw: 1001, capPx: 600, below: false });
  });

  it('vw が数値文字列なら四捨五入した数値として覚え、全角・絵文字などは 0 として覚える', () => {
    const mem = createBesideOverflowMemory();
    expect(rememberBesideOverflow(mem, '1000', { action: 'cap', capPx: 500 })).toBe(true);
    expect(mem).toEqual({ vw: 1000, capPx: 500, below: false });

    const memZero = createBesideOverflowMemory();
    expect(rememberBesideOverflow(memZero, '🔥', { action: 'cap', capPx: 500 })).toBe(true);
    expect(memZero).toEqual({ vw: 0, capPx: 500, below: false });
    expect(besideOverflowFor(memZero, '')).toEqual({
      capPx: 500,
      below: false,
    });
    expect(besideOverflowFor(memZero, '０')).toEqual({
      capPx: 500,
      below: false,
    });
  });

  it('capPx が 0 の cap も覚えられ、同じ 0 の再登録は false になる', () => {
    const mem = createBesideOverflowMemory();
    expect(rememberBesideOverflow(mem, 1000, { action: 'cap', capPx: 0 })).toBe(true);
    expect(mem).toEqual({ vw: 1000, capPx: 0, below: false });
    expect(rememberBesideOverflow(mem, 1000, { action: 'cap', capPx: 0 })).toBe(false);
    expect(rememberBesideOverflow(mem, 1000, { action: 'cap', capPx: -10 })).toBe(true);
    expect(mem).toEqual({ vw: 1000, capPx: -10, below: false });
  });

  it('巨大な capPx も覚えられ、より小さい値でのみ更新される', () => {
    const mem = createBesideOverflowMemory();
    expect(
      rememberBesideOverflow(mem, 1000, {
        action: 'cap',
        capPx: 1_000_000_000_000,
      }),
    ).toBe(true);
    expect(
      rememberBesideOverflow(mem, 1000, {
        action: 'cap',
        capPx: 1_000_000_000_001,
      }),
    ).toBe(false);
    expect(
      rememberBesideOverflow(mem, 1000, {
        action: 'cap',
        capPx: 999_999_999_999,
      }),
    ).toBe(true);
    expect(besideOverflowFor(mem, 1000)).toEqual({
      capPx: 999_999_999_999,
      below: false,
    });
  });

  it('decideBesideOverflow の結果を続けて渡す流れでも締める方向にだけ更新される', () => {
    const mem = createBesideOverflowMemory();
    const base = { viewportWidth: 1000, hostRect: { right: 1100, width: 640 } };

    const first = decideBesideOverflow(base);
    expect(first).toEqual({ action: 'cap', capPx: 528 });
    expect(rememberBesideOverflow(mem, 1000, first)).toBe(true);

    const second = decideBesideOverflow({
      viewportWidth: 1000,
      hostRect: { right: 1200, width: 640 },
    });
    expect(second).toEqual({ action: 'cap', capPx: 428 });
    expect(rememberBesideOverflow(mem, 1000, second)).toBe(true);

    const third = decideBesideOverflow(base);
    expect(rememberBesideOverflow(mem, 1000, third)).toBe(false);
    expect(besideOverflowFor(mem, 1000)).toEqual({
      capPx: 428,
      below: false,
    });

    const fourth = decideBesideOverflow({
      viewportWidth: 1000,
      hostRect: { right: 1400, width: 640 },
    });
    expect(fourth).toEqual({ action: 'below' });
    expect(rememberBesideOverflow(mem, 1000, fourth)).toBe(true);
    expect(besideOverflowFor(mem, 1000)).toEqual({
      capPx: 428,
      below: true,
    });
  });
});