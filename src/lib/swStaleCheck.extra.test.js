import { describe, it, expect } from 'vitest';
import { swStaleDecision, SW_STALE_RELOAD_MIN_GAP_MS } from './swStaleCheck.js';

const MIN = SW_STALE_RELOAD_MIN_GAP_MS;
const staleDisk = 'var x=1;let NLB="9999-999999";';
const staleBase = {
  runningBuildId: '0000-000000',
  diskText: staleDisk,
  isStore: false,
  lastReloadAt: 0,
  now: 1e12,
};

describe('SW_STALE_RELOAD_MIN_GAP_MS (extra)', () => {
  it('30分（1800000ms）で固定されている', () => {
    expect(SW_STALE_RELOAD_MIN_GAP_MS).toBe(1800000);
    expect(SW_STALE_RELOAD_MIN_GAP_MS).toBe(30 * 60 * 1000);
  });
});

describe('swStaleDecision (extra) — 引数自体が無い / falsy', () => {
  it('引数なし・null・undefined は unknown', () => {
    expect(swStaleDecision()).toBe('unknown');
    expect(swStaleDecision(null)).toBe('unknown');
    expect(swStaleDecision(undefined)).toBe('unknown');
  });

  it('0・false・空文字・NaN は unknown', () => {
    expect(swStaleDecision(0)).toBe('unknown');
    expect(swStaleDecision(false)).toBe('unknown');
    expect(swStaleDecision('')).toBe('unknown');
    expect(swStaleDecision(NaN)).toBe('unknown');
  });

  it('空オブジェクト・空配列・文字列は id が無いので unknown', () => {
    expect(swStaleDecision({})).toBe('unknown');
    expect(swStaleDecision([])).toBe('unknown');
    expect(swStaleDecision('1110-033218')).toBe('unknown');
  });
});

describe('swStaleDecision (extra) — isStore の優先順位と truthy / falsy', () => {
  it('isStore が truthy なら id や diskText が無効でも store', () => {
    expect(swStaleDecision({ runningBuildId: '', diskText: null, isStore: true, lastReloadAt: 0, now: 1 })).toBe('store');
    expect(swStaleDecision({ runningBuildId: '', diskText: '', isStore: 1, lastReloadAt: 0, now: 1 })).toBe('store');
    expect(swStaleDecision({ runningBuildId: '', diskText: null, isStore: 'yes', lastReloadAt: 0, now: 1 })).toBe('store');
    expect(swStaleDecision({ isStore: true })).toBe('store');
  });

  it('isStore が truthy なら fresh になる条件でも store が優先される', () => {
    expect(
      swStaleDecision({ runningBuildId: '9999-999999', diskText: staleDisk, isStore: true, lastReloadAt: 0, now: 1e12 }),
    ).toBe('store');
  });

  it('isStore が falsy なら store にはならない', () => {
    expect(swStaleDecision({ ...staleBase, isStore: false })).toBe('reload');
    expect(swStaleDecision({ ...staleBase, isStore: 0 })).toBe('reload');
    expect(swStaleDecision({ ...staleBase, isStore: '' })).toBe('reload');
    expect(swStaleDecision({ ...staleBase, isStore: null })).toBe('reload');
    expect(swStaleDecision({ ...staleBase, isStore: undefined })).toBe('reload');
    expect(swStaleDecision({ ...staleBase, isStore: NaN })).toBe('reload');
  });
});

describe('swStaleDecision (extra) — runningBuildId が無効なら unknown', () => {
  it('null・undefined・0・false・空文字は unknown', () => {
    expect(swStaleDecision({ ...staleBase, runningBuildId: null })).toBe('unknown');
    expect(swStaleDecision({ ...staleBase, runningBuildId: undefined })).toBe('unknown');
    expect(swStaleDecision({ ...staleBase, runningBuildId: 0 })).toBe('unknown');
    expect(swStaleDecision({ ...staleBase, runningBuildId: false })).toBe('unknown');
    expect(swStaleDecision({ ...staleBase, runningBuildId: '' })).toBe('unknown');
  });

  it('diskText が文字列でない・空なら unknown', () => {
    expect(swStaleDecision({ ...staleBase, diskText: undefined })).toBe('unknown');
    expect(swStaleDecision({ ...staleBase, diskText: '' })).toBe('unknown');
    expect(swStaleDecision({ ...staleBase, diskText: 0 })).toBe('unknown');
    expect(swStaleDecision({ ...staleBase, diskText: 123 })).toBe('unknown');
    expect(swStaleDecision({ ...staleBase, diskText: false })).toBe('unknown');
    expect(swStaleDecision({ ...staleBase, diskText: {} })).toBe('unknown');
    expect(swStaleDecision({ ...staleBase, diskText: ['"0000-000000"'] })).toBe('unknown');
  });
});

describe('swStaleDecision (extra) — fresh 判定は JSON.stringify(id) の完全な引用符付き一致', () => {
  it('引用符なし・シングルクォートでは fresh にならない', () => {
    expect(swStaleDecision({ ...staleBase, runningBuildId: 'abc', diskText: 'abc' })).toBe('reload');
    expect(swStaleDecision({ ...staleBase, runningBuildId: 'abc', diskText: "'abc'" })).toBe('reload');
    expect(swStaleDecision({ ...staleBase, runningBuildId: 'abc', diskText: 'xabcx' })).toBe('reload');
  });

  it('ダブルクォートで囲まれていれば前後に何があっても fresh', () => {
    expect(swStaleDecision({ ...staleBase, runningBuildId: 'abc', diskText: '"abc"' })).toBe('fresh');
    expect(swStaleDecision({ ...staleBase, runningBuildId: 'abc', diskText: 'xx"abc"yy' })).toBe('fresh');
    expect(swStaleDecision({ ...staleBase, runningBuildId: 'abc', diskText: '全角テスト"abc"絵文字😀' })).toBe('fresh');
  });

  it('fresh なら時刻や再読み込み間隔に関係なく fresh', () => {
    expect(
      swStaleDecision({ runningBuildId: 'abc', diskText: '"abc"', isStore: false, lastReloadAt: 100, now: 100 }),
    ).toBe('fresh');
    expect(
      swStaleDecision({ runningBuildId: 'abc', diskText: '"abc"', isStore: false, lastReloadAt: 0, now: NaN }),
    ).toBe('fresh');
  });

  it('数値・真偽値の runningBuildId は文字列化されて判定される', () => {
    expect(
      swStaleDecision({ runningBuildId: 123, diskText: 'id="123";', isStore: false, lastReloadAt: 0, now: 1 }),
    ).toBe('fresh');
    expect(
      swStaleDecision({ runningBuildId: 123, diskText: 'id=123;', isStore: false, lastReloadAt: 0, now: 1e12 }),
    ).toBe('reload');
    expect(
      swStaleDecision({ runningBuildId: true, diskText: '"true"', isStore: false, lastReloadAt: 0, now: 1 }),
    ).toBe('fresh');
  });

  it('空白を含む id は空白込みで一致する必要がある', () => {
    expect(
      swStaleDecision({ runningBuildId: ' a ', diskText: '" a "', isStore: false, lastReloadAt: 0, now: 1 }),
    ).toBe('fresh');
    expect(
      swStaleDecision({ runningBuildId: ' a ', diskText: '"a"', isStore: false, lastReloadAt: 0, now: 1e12 }),
    ).toBe('reload');
    expect(
      swStaleDecision({ runningBuildId: ' ', diskText: '" "', isStore: false, lastReloadAt: 0, now: 1 }),
    ).toBe('fresh');
    expect(
      swStaleDecision({ runningBuildId: ' ', diskText: ' ', isStore: false, lastReloadAt: 0, now: 1e12 }),
    ).toBe('reload');
  });

  it('全角文字・絵文字の id', () => {
    expect(
      swStaleDecision({ runningBuildId: '１２３４', diskText: 'x"１２３４"y', isStore: false, lastReloadAt: 0, now: 1 }),
    ).toBe('fresh');
    expect(
      swStaleDecision({ runningBuildId: '１２３４', diskText: 'x"1234"y', isStore: false, lastReloadAt: 0, now: 1e12 }),
    ).toBe('reload');
    expect(
      swStaleDecision({ runningBuildId: '😀abc', diskText: '"😀abc"', isStore: false, lastReloadAt: 0, now: 1 }),
    ).toBe('fresh');
    expect(
      swStaleDecision({ runningBuildId: '😀abc', diskText: '😀abc', isStore: false, lastReloadAt: 0, now: 1e12 }),
    ).toBe('reload');
  });

  it('引用符・バックスラッシュ・改行を含む id はエスケープされた形でだけ一致する', () => {
    expect(
      swStaleDecision({ runningBuildId: 'a"b', diskText: '"a\\"b"', isStore: false, lastReloadAt: 0, now: 1 }),
    ).toBe('fresh');
    expect(
      swStaleDecision({ runningBuildId: 'a"b', diskText: '"a"b"', isStore: false, lastReloadAt: 0, now: 1e12 }),
    ).toBe('reload');
    expect(
      swStaleDecision({ runningBuildId: 'a\\b', diskText: '"a\\\\b"', isStore: false, lastReloadAt: 0, now: 1 }),
    ).toBe('fresh');
    expect(
      swStaleDecision({ runningBuildId: 'a\\b', diskText: '"a\\b"', isStore: false, lastReloadAt: 0, now: 1e12 }),
    ).toBe('reload');
    expect(
      swStaleDecision({ runningBuildId: 'a\nb', diskText: '"a\\nb"', isStore: false, lastReloadAt: 0, now: 1 }),
    ).toBe('fresh');
    expect(
      swStaleDecision({ runningBuildId: 'a\nb', diskText: '"a\nb"', isStore: false, lastReloadAt: 0, now: 1e12 }),
    ).toBe('reload');
  });

  it('巨大な diskText・巨大な id でも includes 判定は変わらない', () => {
    const hugeDisk = `${'x'.repeat(100000)}"big-id"${'y'.repeat(100000)}`;
    expect(
      swStaleDecision({ runningBuildId: 'big-id', diskText: hugeDisk, isStore: false, lastReloadAt: 0, now: 1 }),
    ).toBe('fresh');

    const hugeId = 'a'.repeat(10000);
    expect(
      swStaleDecision({ runningBuildId: hugeId, diskText: `"${hugeId}"`, isStore: false, lastReloadAt: 0, now: 1 }),
    ).toBe('fresh');
    expect(
      swStaleDecision({ runningBuildId: hugeId, diskText: hugeId, isStore: false, lastReloadAt: 0, now: 1e12 }),
    ).toBe('reload');
  });

  it('空白だけ・全角空白だけの diskText は unknown ではなく stale 判定に進む', () => {
    expect(
      swStaleDecision({ runningBuildId: 'abc', diskText: ' ', isStore: false, lastReloadAt: 0, now: 1e12 }),
    ).toBe('reload');
    expect(
      swStaleDecision({ runningBuildId: 'abc', diskText: '\n\t', isStore: false, lastReloadAt: 0, now: 1 }),
    ).toBe('stale-wait');
    expect(
      swStaleDecision({ runningBuildId: 'abc', diskText: '　', isStore: false, lastReloadAt: 0, now: 1e12 }),
    ).toBe('reload');
  });
});

describe('swStaleDecision (extra) — 再読み込み間隔の境界値', () => {
  it('差がちょうど MIN なら reload、MIN-1 なら stale-wait、MIN+1 なら reload', () => {
    expect(swStaleDecision({ ...staleBase, lastReloadAt: 0, now: MIN })).toBe('reload');
    expect(swStaleDecision({ ...staleBase, lastReloadAt: 0, now: MIN - 1 })).toBe('stale-wait');
    expect(swStaleDecision({ ...staleBase, lastReloadAt: 0, now: MIN + 1 })).toBe('reload');
    expect(swStaleDecision({ ...staleBase, lastReloadAt: 0, now: 0 })).toBe('stale-wait');
    expect(swStaleDecision({ ...staleBase, lastReloadAt: 0, now: 1 })).toBe('stale-wait');
  });

  it('lastReloadAt をずらしても差が MIN ちょうどで reload になる', () => {
    const now = 1e12;
    expect(swStaleDecision({ ...staleBase, lastReloadAt: now - MIN, now })).toBe('reload');
    expect(swStaleDecision({ ...staleBase, lastReloadAt: now - MIN + 1, now })).toBe('stale-wait');
    expect(swStaleDecision({ ...staleBase, lastReloadAt: now - MIN - 1, now })).toBe('reload');
    expect(swStaleDecision({ ...staleBase, lastReloadAt: now, now })).toBe('stale-wait');
  });

  it('now が lastReloadAt より小さい（差が負）なら stale-wait', () => {
    expect(swStaleDecision({ ...staleBase, lastReloadAt: 1000, now: 100 })).toBe('stale-wait');
    expect(swStaleDecision({ ...staleBase, lastReloadAt: 1e12, now: 0 })).toBe('stale-wait');
    expect(swStaleDecision({ ...staleBase, lastReloadAt: Number.MAX_SAFE_INTEGER, now: 1e12 })).toBe('stale-wait');
  });

  it('lastReloadAt が負なら差が広がり reload 側に倒れる', () => {
    expect(swStaleDecision({ ...staleBase, lastReloadAt: -MIN, now: 0 })).toBe('reload');
    expect(swStaleDecision({ ...staleBase, lastReloadAt: -MIN + 1, now: 0 })).toBe('stale-wait');
    expect(swStaleDecision({ ...staleBase, lastReloadAt: -1, now: 0 })).toBe('stale-wait');
  });
});

describe('swStaleDecision (extra) — lastReloadAt / now の型変換と異常値', () => {
  it('lastReloadAt が数値化できない値は 0 扱いになる', () => {
    expect(swStaleDecision({ ...staleBase, lastReloadAt: NaN, now: 1e12 })).toBe('reload');
    expect(swStaleDecision({ ...staleBase, lastReloadAt: 'abc', now: 1e12 })).toBe('reload');
    expect(swStaleDecision({ ...staleBase, lastReloadAt: null, now: 1e12 })).toBe('reload');
    expect(swStaleDecision({ ...staleBase, lastReloadAt: undefined, now: 1e12 })).toBe('reload');
    expect(swStaleDecision({ ...staleBase, lastReloadAt: '', now: 1e12 })).toBe('reload');
    expect(swStaleDecision({ ...staleBase, lastReloadAt: false, now: 1e12 })).toBe('reload');
    expect(swStaleDecision({ ...staleBase, lastReloadAt: NaN, now: MIN - 1 })).toBe('stale-wait');
    expect(swStaleDecision({ ...staleBase, lastReloadAt: 'abc', now: MIN })).toBe('reload');
  });

  it('lastReloadAt が数値文字列なら数値として使われる', () => {
    const now = 1e12;
    expect(swStaleDecision({ ...staleBase, lastReloadAt: String(now - MIN), now })).toBe('reload');
    expect(swStaleDecision({ ...staleBase, lastReloadAt: String(now - MIN + 1), now })).toBe('stale-wait');
    expect(swStaleDecision({ ...staleBase, lastReloadAt: '0', now: MIN })).toBe('reload');
  });

  it('now が数値化できない・小さい場合は stale-wait', () => {
    expect(swStaleDecision({ ...staleBase, lastReloadAt: 0, now: NaN })).toBe('stale-wait');
    expect(swStaleDecision({ ...staleBase, lastReloadAt: 0, now: undefined })).toBe('stale-wait');
    expect(swStaleDecision({ ...staleBase, lastReloadAt: 0, now: null })).toBe('stale-wait');
    expect(swStaleDecision({ ...staleBase, lastReloadAt: 0, now: '' })).toBe('stale-wait');
    expect(swStaleDecision({ ...staleBase, lastReloadAt: 0, now: 'abc' })).toBe('stale-wait');
    expect(swStaleDecision({ ...staleBase, lastReloadAt: 0, now: false })).toBe('stale-wait');
  });

  it('now が数値文字列・Infinity・巨大値なら reload になり得る', () => {
    expect(swStaleDecision({ ...staleBase, lastReloadAt: 0, now: String(MIN) })).toBe('reload');
    expect(swStaleDecision({ ...staleBase, lastReloadAt: 0, now: String(MIN - 1) })).toBe('stale-wait');
    expect(swStaleDecision({ ...staleBase, lastReloadAt: 0, now: Infinity })).toBe('reload');
    expect(swStaleDecision({ ...staleBase, lastReloadAt: 0, now: Number.MAX_SAFE_INTEGER })).toBe('reload');
    expect(swStaleDecision({ ...staleBase, lastReloadAt: 0, now: 1e100 })).toBe('reload');
  });

  it('lastReloadAt が Infinity なら有限の now では stale-wait、now も Infinity なら差が NaN で stale-wait', () => {
    expect(swStaleDecision({ ...staleBase, lastReloadAt: Infinity, now: 1e12 })).toBe('stale-wait');
    expect(swStaleDecision({ ...staleBase, lastReloadAt: Infinity, now: Infinity })).toBe('stale-wait');
    expect(swStaleDecision({ ...staleBase, lastReloadAt: -Infinity, now: 0 })).toBe('reload');
  });

  it('小数を含む時刻でも差の比較はそのまま行われる', () => {
    expect(swStaleDecision({ ...staleBase, lastReloadAt: 0.5, now: MIN + 0.5 })).toBe('reload');
    expect(swStaleDecision({ ...staleBase, lastReloadAt: 0.5, now: MIN - 0.5 })).toBe('stale-wait');
  });
});
