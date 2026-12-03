import { describe, it, expect } from 'vitest';
import { isBackgroundWatchTab } from './backgroundWatchTab.js';

describe('isBackgroundWatchTab - 基本判定', () => {
  it('active:false かつ tabId が 0 のとき true', () => {
    expect(isBackgroundWatchTab({ active: false, tabId: 0 })).toBe(true);
  });

  it('active:false かつ tabId が正の整数のとき true', () => {
    expect(isBackgroundWatchTab({ active: false, tabId: 1 })).toBe(true);
    expect(isBackgroundWatchTab({ active: false, tabId: 5 })).toBe(true);
    expect(isBackgroundWatchTab({ active: false, tabId: 123 })).toBe(true);
    expect(isBackgroundWatchTab({ active: false, tabId: 9999 })).toBe(true);
  });

  it('active:false かつ tabId が文字列数値 "5" のとき true', () => {
    expect(isBackgroundWatchTab({ active: false, tabId: '5' })).toBe(true);
    expect(isBackgroundWatchTab({ active: false, tabId: '0' })).toBe(true);
    expect(isBackgroundWatchTab({ active: false, tabId: '123' })).toBe(true);
  });

  it('active:false かつ tabId が小数のとき true', () => {
    expect(isBackgroundWatchTab({ active: false, tabId: 0.5 })).toBe(true);
    expect(isBackgroundWatchTab({ active: false, tabId: 1.5 })).toBe(true);
    expect(isBackgroundWatchTab({ active: false, tabId: 3.14 })).toBe(true);
    expect(isBackgroundWatchTab({ active: false, tabId: '2.5' })).toBe(true);
    expect(isBackgroundWatchTab({ active: false, tabId: 0.1 })).toBe(true);
  });

  it('ほかのキーがあるオブジェクトでも判定できる', () => {
    expect(
      isBackgroundWatchTab({ active: false, tabId: 42, id: 'sample-001', title: 'テスト用タブ', url: 'https://example.com/watch/sample' })
    ).toBe(true);
    expect(
      isBackgroundWatchTab({ active: false, tabId: 7, extra: null, nested: { a: 1 }, list: [1, 2, 3] })
    ).toBe(true);
  });

  it('active:false かつ tabId が -0 のとき true（-0 < 0 は false）', () => {
    expect(isBackgroundWatchTab({ active: false, tabId: -0 })).toBe(true);
  });
});

describe('isBackgroundWatchTab - active の厳密判定', () => {
  it('active が true なら tabId が有効でも false', () => {
    expect(isBackgroundWatchTab({ active: true, tabId: 0 })).toBe(false);
    expect(isBackgroundWatchTab({ active: true, tabId: 5 })).toBe(false);
  });

  it('active が undefined なら false', () => {
    expect(isBackgroundWatchTab({ active: undefined, tabId: 5 })).toBe(false);
    expect(isBackgroundWatchTab({ tabId: 5 })).toBe(false);
  });

  it('active が 0 なら false（厳密に false ではない）', () => {
    expect(isBackgroundWatchTab({ active: 0, tabId: 5 })).toBe(false);
  });

  it('active が文字列 "false" なら false', () => {
    expect(isBackgroundWatchTab({ active: 'false', tabId: 5 })).toBe(false);
    expect(isBackgroundWatchTab({ active: 'FALSE', tabId: 5 })).toBe(false);
    expect(isBackgroundWatchTab({ active: '', tabId: 5 })).toBe(false);
  });

  it('active が null なら false', () => {
    expect(isBackgroundWatchTab({ active: null, tabId: 5 })).toBe(false);
  });

  it('active がその他の truthy / falsy 値なら false', () => {
    expect(isBackgroundWatchTab({ active: 1, tabId: 5 })).toBe(false);
    expect(isBackgroundWatchTab({ active: -1, tabId: 5 })).toBe(false);
    expect(isBackgroundWatchTab({ active: NaN, tabId: 5 })).toBe(false);
    expect(isBackgroundWatchTab({ active: {}, tabId: 5 })).toBe(false);
    expect(isBackgroundWatchTab({ active: [], tabId: 5 })).toBe(false);
  });
});

describe('isBackgroundWatchTab - tabId の無効値', () => {
  it('tabId が負数なら false', () => {
    expect(isBackgroundWatchTab({ active: false, tabId: -1 })).toBe(false);
    expect(isBackgroundWatchTab({ active: false, tabId: -0.5 })).toBe(false);
    expect(isBackgroundWatchTab({ active: false, tabId: -100 })).toBe(false);
    expect(isBackgroundWatchTab({ active: false, tabId: '-1' })).toBe(false);
  });

  it('tabId が NaN なら false', () => {
    expect(isBackgroundWatchTab({ active: false, tabId: NaN })).toBe(false);
    expect(isBackgroundWatchTab({ active: false, tabId: Number('abc') })).toBe(false);
  });

  it('tabId が Infinity / -Infinity なら false', () => {
    expect(isBackgroundWatchTab({ active: false, tabId: Infinity })).toBe(false);
    expect(isBackgroundWatchTab({ active: false, tabId: -Infinity })).toBe(false);
    expect(isBackgroundWatchTab({ active: false, tabId: 'Infinity' })).toBe(false);
  });

  it('tabId が undefined なら false', () => {
    expect(isBackgroundWatchTab({ active: false, tabId: undefined })).toBe(false);
    expect(isBackgroundWatchTab({ active: false })).toBe(false);
  });

  it('tabId が文字列 "abc" など数値化できない値なら false', () => {
    expect(isBackgroundWatchTab({ active: false, tabId: 'abc' })).toBe(false);
    expect(isBackgroundWatchTab({ active: false, tabId: 'tab-5' })).toBe(false);
    expect(isBackgroundWatchTab({ active: false, tabId: '5abc' })).toBe(false);
    expect(isBackgroundWatchTab({ active: false, tabId: {} })).toBe(false);
    expect(isBackgroundWatchTab({ active: false, tabId: { value: 5 } })).toBe(false);
  });
});

describe('isBackgroundWatchTab - tabId の Number 変換に依存する境界', () => {
  it('tabId が null のとき Number(null) が 0 なので true', () => {
    expect(isBackgroundWatchTab({ active: false, tabId: null })).toBe(true);
  });

  it('tabId が空文字のとき Number("") が 0 なので true', () => {
    expect(isBackgroundWatchTab({ active: false, tabId: '' })).toBe(true);
  });

  it('tabId が空白文字のとき Number が 0 なので true', () => {
    expect(isBackgroundWatchTab({ active: false, tabId: ' ' })).toBe(true);
    expect(isBackgroundWatchTab({ active: false, tabId: '   ' })).toBe(true);
    expect(isBackgroundWatchTab({ active: false, tabId: '\t\n' })).toBe(true);
  });

  it('tabId が boolean のとき Number 変換に従う', () => {
    expect(isBackgroundWatchTab({ active: false, tabId: false })).toBe(true);
    expect(isBackgroundWatchTab({ active: false, tabId: true })).toBe(true);
  });

  it('tabId が配列のとき Number 変換に従う', () => {
    expect(isBackgroundWatchTab({ active: false, tabId: [] })).toBe(true);
    expect(isBackgroundWatchTab({ active: false, tabId: [5] })).toBe(true);
    expect(isBackgroundWatchTab({ active: false, tabId: [1, 2] })).toBe(false);
  });

  it('tabId が前後に空白のある数値文字列のとき true', () => {
    expect(isBackgroundWatchTab({ active: false, tabId: ' 5 ' })).toBe(true);
    expect(isBackgroundWatchTab({ active: false, tabId: '  0  ' })).toBe(true);
  });

  it('tabId が指数表記・16進表記のとき Number 変換に従う', () => {
    expect(isBackgroundWatchTab({ active: false, tabId: '1e3' })).toBe(true);
    expect(isBackgroundWatchTab({ active: false, tabId: 1e3 })).toBe(true);
    expect(isBackgroundWatchTab({ active: false, tabId: '0x10' })).toBe(true);
  });
});

describe('isBackgroundWatchTab - 巨大な値', () => {
  it('tabId が大きな有限数なら true', () => {
    expect(isBackgroundWatchTab({ active: false, tabId: Number.MAX_SAFE_INTEGER })).toBe(true);
    expect(isBackgroundWatchTab({ active: false, tabId: Number.MAX_VALUE })).toBe(true);
    expect(isBackgroundWatchTab({ active: false, tabId: 1e308 })).toBe(true);
    expect(isBackgroundWatchTab({ active: false, tabId: '123456789' })).toBe(true);
  });

  it('tabId が Number 化すると Infinity になる巨大値なら false', () => {
    expect(isBackgroundWatchTab({ active: false, tabId: Number('1e309') })).toBe(false);
    expect(isBackgroundWatchTab({ active: false, tabId: '1e309' })).toBe(false);
    expect(isBackgroundWatchTab({ active: false, tabId: '9'.repeat(400) })).toBe(false);
  });

  it('tabId が大きな負数なら false', () => {
    expect(isBackgroundWatchTab({ active: false, tabId: -Number.MAX_SAFE_INTEGER })).toBe(false);
    expect(isBackgroundWatchTab({ active: false, tabId: -1e308 })).toBe(false);
  });

  it('tabId が最小値周辺でも判定できる', () => {
    expect(isBackgroundWatchTab({ active: false, tabId: Number.MIN_VALUE })).toBe(true);
    expect(isBackgroundWatchTab({ active: false, tabId: Number.EPSILON })).toBe(true);
  });
});

describe('isBackgroundWatchTab - 全角文字・絵文字', () => {
  it('tabId が全角数字なら Number 化できないため false', () => {
    expect(isBackgroundWatchTab({ active: false, tabId: '５' })).toBe(false);
    expect(isBackgroundWatchTab({ active: false, tabId: '１２３' })).toBe(false);
    expect(isBackgroundWatchTab({ active: false, tabId: '０' })).toBe(false);
  });

  it('tabId が全角文字を含む文字列なら false', () => {
    expect(isBackgroundWatchTab({ active: false, tabId: 'テスト５' })).toBe(false);
    expect(isBackgroundWatchTab({ active: false, tabId: 'タブ番号' })).toBe(false);
  });

  it('tabId が絵文字なら false', () => {
    expect(isBackgroundWatchTab({ active: false, tabId: '😀' })).toBe(false);
    expect(isBackgroundWatchTab({ active: false, tabId: '🎬5' })).toBe(false);
    expect(isBackgroundWatchTab({ active: false, tabId: '5🎬' })).toBe(false);
  });

  it('active が全角・絵文字混じりなら false で、ほかのキーに絵文字があっても本体判定は変わらない', () => {
    expect(isBackgroundWatchTab({ active: 'ｆａｌｓｅ', tabId: 5 })).toBe(false);
    expect(isBackgroundWatchTab({ active: false, tabId: 8, title: 'テスト🎬タイトル', note: '全角テスト' })).toBe(true);
  });
});

describe('isBackgroundWatchTab - tabInfo 自体の異常な入力', () => {
  it('tabInfo が null / undefined なら false', () => {
    expect(isBackgroundWatchTab(null)).toBe(false);
    expect(isBackgroundWatchTab(undefined)).toBe(false);
    expect(isBackgroundWatchTab()).toBe(false);
  });

  it('tabInfo が文字列・数値・boolean なら false', () => {
    expect(isBackgroundWatchTab('false')).toBe(false);
    expect(isBackgroundWatchTab('')).toBe(false);
    expect(isBackgroundWatchTab(0)).toBe(false);
    expect(isBackgroundWatchTab(5)).toBe(false);
    expect(isBackgroundWatchTab(-1)).toBe(false);
    expect(isBackgroundWatchTab(NaN)).toBe(false);
    expect(isBackgroundWatchTab(true)).toBe(false);
    expect(isBackgroundWatchTab(false)).toBe(false);
  });

  it('tabInfo が空オブジェクトなら false', () => {
    expect(isBackgroundWatchTab({})).toBe(false);
  });

  it('tabInfo が配列なら active が厳密に false でないため false', () => {
    expect(isBackgroundWatchTab([])).toBe(false);
    expect(isBackgroundWatchTab([false, 5])).toBe(false);
    expect(isBackgroundWatchTab([{ active: false, tabId: 5 }])).toBe(false);
  });

  it('tabInfo が関数なら typeof が object でないため false', () => {
    expect(isBackgroundWatchTab(() => {})).toBe(false);
  });

  it('active:false のみで tabId がないオブジェクトは false', () => {
    expect(isBackgroundWatchTab({ active: false })).toBe(false);
    expect(isBackgroundWatchTab({ active: false, other: 5 })).toBe(false);
  });

  it('tabId のみで active がないオブジェクトは false', () => {
    expect(isBackgroundWatchTab({ tabId: 5 })).toBe(false);
    expect(isBackgroundWatchTab({ tabId: 0 })).toBe(false);
  });
});