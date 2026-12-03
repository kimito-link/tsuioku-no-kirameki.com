import { describe, it, expect } from 'vitest';
import { mergeLiveMcpSnapshot } from './mcpBridge/mergeLiveMcpSnapshot.js';

function snap({
  seq = 1,
  liveId = 'test-live-001',
  gift = {},
  diag = {},
  version = 'test-v1',
  meta = {},
  watch = {},
} = {}) {
  return {
    nlsMcpSnapshotVersion: version,
    meta: { seq, ...meta },
    watch: { liveId, ...watch },
    gift,
    diag: { mismatchReasons: [], ...diag },
  };
}

function deepFreeze(value) {
  if (value && typeof value === 'object') {
    for (const v of Object.values(value)) deepFreeze(v);
    Object.freeze(value);
  }
  return value;
}

describe('mergeLiveMcpSnapshot: null / undefined / falsy', () => {
  it('両方 null なら null', () => {
    expect(mergeLiveMcpSnapshot(null, null)).toBeNull();
  });

  it('両方 undefined なら null', () => {
    expect(mergeLiveMcpSnapshot(undefined, undefined)).toBeNull();
  });

  it('null と undefined なら null', () => {
    expect(mergeLiveMcpSnapshot(null, undefined)).toBeNull();
    expect(mergeLiveMcpSnapshot(undefined, null)).toBeNull();
  });

  it('引数なしなら null', () => {
    expect(mergeLiveMcpSnapshot()).toBeNull();
  });

  it('片方が null なら他方をそのまま返す（同一参照）', () => {
    const b = snap();
    expect(mergeLiveMcpSnapshot(null, b)).toBe(b);
    expect(mergeLiveMcpSnapshot(undefined, b)).toBe(b);
  });

  it('片方が undefined なら他方をそのまま返す（同一参照）', () => {
    const a = snap();
    expect(mergeLiveMcpSnapshot(a, null)).toBe(a);
    expect(mergeLiveMcpSnapshot(a, undefined)).toBe(a);
  });

  it('falsy なプリミティブ同士なら null', () => {
    expect(mergeLiveMcpSnapshot('', '')).toBeNull();
    expect(mergeLiveMcpSnapshot(0, false)).toBeNull();
    expect(mergeLiveMcpSnapshot(false, 0)).toBeNull();
  });

  it('片方が falsy プリミティブなら他方をそのまま返す', () => {
    const b = snap();
    expect(mergeLiveMcpSnapshot('', b)).toBe(b);
    expect(mergeLiveMcpSnapshot(0, b)).toBe(b);
    const a = snap();
    expect(mergeLiveMcpSnapshot(a, '')).toBe(a);
  });

  it('空オブジェクト同士はマージされ、空の meta/watch/gift と空の mismatchReasons になる', () => {
    const result = mergeLiveMcpSnapshot({}, {});
    expect(result).not.toBeNull();
    expect(result.nlsMcpSnapshotVersion).toBeUndefined();
    expect(result.meta).toEqual({});
    expect(result.watch).toEqual({});
    expect(result.gift).toEqual({});
    expect(result.diag).toEqual({ mismatchReasons: [] });
    expect('rankingSnippet' in result.diag).toBe(false);
  });

  it('真値プリミティブ同士でも例外なく空のスナップショット形になる', () => {
    const result = mergeLiveMcpSnapshot('test-a', 'test-b');
    expect(result.meta).toEqual({});
    expect(result.watch).toEqual({});
    expect(result.gift).toEqual({});
    expect(result.diag).toEqual({ mismatchReasons: [] });
  });
});

describe('mergeLiveMcpSnapshot: seq による base 選択', () => {
  it('seq が大きい方が base になり、その version/meta/watch を使う', () => {
    const a = snap({ seq: 2, version: 'test-v-a', meta: { tag: 'a' } });
    const b = snap({ seq: 10, version: 'test-v-b', meta: { tag: 'b' } });
    const result = mergeLiveMcpSnapshot(a, b);
    expect(result).not.toBe(a);
    expect(result).not.toBe(b);
    expect(result.nlsMcpSnapshotVersion).toBe('test-v-b');
    expect(result.meta).toEqual({ seq: 10, tag: 'b' });
    const reversed = mergeLiveMcpSnapshot(b, a);
    expect(reversed.nlsMcpSnapshotVersion).toBe('test-v-b');
    expect(reversed.meta).toEqual({ seq: 10, tag: 'b' });
  });

  it('seq が同値なら a 優先', () => {
    const a = snap({ seq: 5, version: 'test-v-a' });
    const b = snap({ seq: 5, version: 'test-v-b' });
    expect(mergeLiveMcpSnapshot(a, b).nlsMcpSnapshotVersion).toBe('test-v-a');
    expect(mergeLiveMcpSnapshot(b, a).nlsMcpSnapshotVersion).toBe('test-v-b');
  });

  it('seq が文字列数値なら Number 変換される', () => {
    const a = snap({ seq: '10', version: 'test-v-a' });
    const b = snap({ seq: 2, version: 'test-v-b' });
    expect(mergeLiveMcpSnapshot(a, b).nlsMcpSnapshotVersion).toBe('test-v-a');
  });

  it('seq が NaN / null / 空文字 / undefined なら 0 扱い', () => {
    // undefined は snap のデフォルト引数により 1 になるため、NaN, null, '' のみテスト
    for (const bad of [NaN, null, '']) {
      const a = snap({ seq: bad, version: 'test-v-a' });
      const b = snap({ seq: 1, version: 'test-v-b' });
      expect(mergeLiveMcpSnapshot(a, b).nlsMcpSnapshotVersion).toBe('test-v-b');
    }
    // undefined の場合は snap のデフォルト値 1 が使われる
    const aUndef = snap({ seq: undefined, version: 'test-v-a' });
    const bUndef = snap({ seq: 0, version: 'test-v-b' });
    expect(mergeLiveMcpSnapshot(aUndef, bUndef).nlsMcpSnapshotVersion).toBe('test-v-a');

    const a = snap({ seq: NaN, version: 'test-v-a' });
    const b = snap({ seq: null, version: 'test-v-b' });
    // 両方 0 扱いなので同値 → a 優先
    expect(mergeLiveMcpSnapshot(a, b).nlsMcpSnapshotVersion).toBe('test-v-a');
  });

  it('meta 自体が無い場合は seq 0 扱い', () => {
    const a = { watch: { liveId: 'test-live-001' }, gift: {}, diag: {} };
    const b = snap({ seq: 3, version: 'test-v-b' });
    expect(mergeLiveMcpSnapshot(a, b).nlsMcpSnapshotVersion).toBe('test-v-b');
  });

  it('負の seq はそのまま比較される', () => {
    const a = snap({ seq: -5, version: 'test-v-a' });
    const b = snap({ seq: -1, version: 'test-v-b' });
    expect(mergeLiveMcpSnapshot(a, b).nlsMcpSnapshotVersion).toBe('test-v-b');
  });

  it('巨大な seq (MAX_SAFE_INTEGER) を比較できる', () => {
    const a = snap({ seq: Number.MAX_SAFE_INTEGER, version: 'test-v-a' });
    const b = snap({ seq: Number.MAX_SAFE_INTEGER - 1, version: 'test-v-b' });
    expect(mergeLiveMcpSnapshot(a, b).nlsMcpSnapshotVersion).toBe('test-v-a');
    expect(mergeLiveMcpSnapshot(b, a).nlsMcpSnapshotVersion).toBe('test-v-a');
  });

  it('seq が Infinity なら有限値より新しい扱いになる', () => {
    const a = snap({ seq: Infinity, version: 'test-v-a' });
    const b = snap({ seq: Number.MAX_VALUE, version: 'test-v-b' });
    expect(mergeLiveMcpSnapshot(a, b).nlsMcpSnapshotVersion).toBe('test-v-a');
  });

  it('seq が BigInt なら Number 変換される', () => {
    const a = snap({ seq: 10n, version: 'test-v-a' });
    const b = snap({ seq: 2, version: 'test-v-b' });
    expect(mergeLiveMcpSnapshot(a, b).nlsMcpSnapshotVersion).toBe('test-v-a');
  });

  it('seq が Symbol なら Number 変換で TypeError', () => {
    const a = snap({ seq: Symbol('test-seq') });
    const b = snap({ seq: 1 });
    expect(() => mergeLiveMcpSnapshot(a, b)).toThrow(TypeError);
  });
});

describe('mergeLiveMcpSnapshot: liveId mismatch', () => {
  it('liveId が両方非空で異なればマージせず seq の新しい方をそのまま返す', () => {
    const a = snap({ seq: 1, liveId: 'test-live-001' });
    const b = snap({ seq: 9, liveId: 'test-live-002' });
    expect(mergeLiveMcpSnapshot(a, b)).toBe(b);
    expect(mergeLiveMcpSnapshot(b, a)).toBe(b);
  });

  it('liveId mismatch かつ seq 同値なら a をそのまま返す', () => {
    const a = snap({ seq: 4, liveId: 'test-live-001' });
    const b = snap({ seq: 4, liveId: 'test-live-999' });
    expect(mergeLiveMcpSnapshot(a, b)).toBe(a);
  });

  it('liveId は前後空白を除いて比較される（trim 一致ならマージする）', () => {
    const a = snap({ seq: 1, liveId: '  test-live-001  ' });
    const b = snap({ seq: 2, liveId: 'test-live-001' });
    const result = mergeLiveMcpSnapshot(a, b);
    expect(result).not.toBe(a);
    expect(result).not.toBe(b);
    expect(result.watch.liveId).toBe('test-live-001');
  });

  it('trim 後に異なる liveId は mismatch', () => {
    const a = snap({ seq: 8, liveId: ' test-live-001 ' });
    const b = snap({ seq: 1, liveId: ' test-live-002 ' });
    expect(mergeLiveMcpSnapshot(a, b)).toBe(a);
  });

  it('片方の liveId が空文字なら mismatch にならずマージする', () => {
    const a = snap({ seq: 1, liveId: '' });
    const b = snap({ seq: 2, liveId: 'test-live-002' });
    const result = mergeLiveMcpSnapshot(a, b);
    expect(result).not.toBe(b);
    expect(result.watch.liveId).toBe('test-live-002');
  });

  it('liveId が空白のみなら空扱いでマージする', () => {
    const a = snap({ seq: 1, liveId: '   ' });
    const b = snap({ seq: 2, liveId: 'test-live-002' });
    expect(mergeLiveMcpSnapshot(a, b)).not.toBe(b);
  });

  it('liveId が null / undefined / 欠落なら空扱いでマージする', () => {
    const a = snap({ seq: 1, liveId: null });
    const b = snap({ seq: 2, liveId: 'test-live-002' });
    expect(mergeLiveMcpSnapshot(a, b)).not.toBe(b);
    const c = { meta: { seq: 1 }, watch: {}, gift: {}, diag: {} };
    expect(mergeLiveMcpSnapshot(c, b)).not.toBe(b);
  });

  it('数値 liveId は文字列化して比較される', () => {
    const a = snap({ seq: 1, liveId: 123 });
    const b = snap({ seq: 2, liveId: '123' });
    expect(mergeLiveMcpSnapshot(a, b)).not.toBe(b);
    const c = snap({ seq: 1, liveId: 123 });
    const d = snap({ seq: 2, liveId: 456 });
    expect(mergeLiveMcpSnapshot(c, d)).toBe(d);
  });

  it('liveId が 0 なら空扱いでマージする', () => {
    const a = snap({ seq: 1, liveId: 0 });
    const b = snap({ seq: 2, liveId: 'test-live-002' });
    expect(mergeLiveMcpSnapshot(a, b)).not.toBe(b);
  });

  it('全角文字の liveId はそのまま比較され、異なる全角同士は mismatch', () => {
    const a = snap({ seq: 1, liveId: 'ｔｅｓｔ－ｌｉｖｅ－００１' });
    const b = snap({ seq: 2, liveId: 'ｔｅｓｔ－ｌｉｖｅ－００２' });
    expect(mergeLiveMcpSnapshot(a, b)).toBe(b);
    const c = snap({ seq: 1, liveId: 'ｔｅｓｔ－ｌｉｖｅ－００１' });
    const d = snap({ seq: 2, liveId: 'ｔｅｓｔ－ｌｉｖｅ－００１' });
    expect(mergeLiveMcpSnapshot(c, d)).not.toBe(d);
  });

  it('絵文字を含む liveId もそのまま比較される', () => {
    const a = snap({ seq: 1, liveId: '🎁✨test-live' });
    const b = snap({ seq: 2, liveId: '🎁✨test-live' });
    expect(mergeLiveMcpSnapshot(a, b)).not.toBe(b);
    const c = snap({ seq: 3, liveId: '🎁test-live' });
    const d = snap({ seq: 2, liveId: '✨test-live' });
    expect(mergeLiveMcpSnapshot(c, d)).toBe(c);
  });

  it('巨大な liveId でも比較・マージできる', () => {
    const huge = 'x'.repeat(10000);
    const a = snap({ seq: 1, liveId: huge });
    const b = snap({ seq: 2, liveId: huge });
    const result = mergeLiveMcpSnapshot(a, b);
    expect(result).not.toBe(b);
    expect(result.watch.liveId).toHaveLength(10000);
    const c = snap({ seq: 1, liveId: huge });
    const d = snap({ seq: 2, liveId: `${huge}y` });
    expect(mergeLiveMcpSnapshot(c, d)).toBe(d);
  });
});

describe('mergeLiveMcpSnapshot: gift の depleted-fill', () => {
  it('base に無い field は other で補完され、その値は同一参照で入る', () => {
    const star = { value: 5 };
    const a = snap({ seq: 10, gift: { coin: { value: 10 } } });
    const b = snap({ seq: 1, gift: { coin: { value: 99 }, star } });
    const result = mergeLiveMcpSnapshot(a, b);
    expect(result.gift.coin).toEqual({ value: 10 });
    expect(result.gift.star).toBe(star);
  });

  it('base の value が null なら other の値で置き換える', () => {
    const otherCoin = { value: 7 };
    const a = snap({ seq: 10, gift: { coin: { value: null } } });
    const b = snap({ seq: 1, gift: { coin: otherCoin } });
    expect(mergeLiveMcpSnapshot(a, b).gift.coin).toBe(otherCoin);
  });

  it('base の value が undefined（欠落含む）なら other の値で置き換える', () => {
    const otherCoin = { value: 7 };
    const a = snap({ seq: 10, gift: { coin: {} } });
    const b = snap({ seq: 1, gift: { coin: otherCoin } });
    expect(mergeLiveMcpSnapshot(a, b).gift.coin).toBe(otherCoin);
    const c = snap({ seq: 10, gift: { coin: { value: undefined } } });
    expect(mergeLiveMcpSnapshot(c, b).gift.coin).toBe(otherCoin);
  });

  it('base の value が 0 / 空文字 / false なら値ありとして保持する', () => {
    for (const kept of [0, '', false]) {
      const a = snap({ seq: 10, gift: { item: { value: kept } } });
      const b = snap({ seq: 1, gift: { item: { value: 'other-test-value' } } });
      expect(mergeLiveMcpSnapshot(a, b).gift.item).toEqual({ value: kept });
    }
  });

  it('other の value も null / undefined なら base の null は置き換えない', () => {
    const baseCoin = { value: null };
    const a = snap({ seq: 10, gift: { coin: baseCoin } });
    const b = snap({ seq: 1, gift: { coin: { value: null } } });
    expect(mergeLiveMcpSnapshot(a, b).gift.coin).toBe(baseCoin);
    const c = snap({ seq: 1, gift: { coin: {} } });
    expect(mergeLiveMcpSnapshot(a, c).gift.coin).toBe(baseCoin);
  });

  it('base に無い field は other の value が null のオブジェクトでもそのまま補完される', () => {
    const otherCoin = { value: null };
    const a = snap({ seq: 10, gift: {} });
    const b = snap({ seq: 1, gift: { coin: otherCoin } });
    expect(mergeLiveMcpSnapshot(a, b).gift.coin).toBe(otherCoin);
  });

  it('other の falsy な entry は補完されない', () => {
    const a = snap({ seq: 10, gift: {} });
    const b = snap({
      seq: 1,
      gift: { p1: null, p2: 0, p3: '', p4: false, p5: undefined, p6: NaN },
    });
    const result = mergeLiveMcpSnapshot(a, b);
    expect(result.gift).toEqual({});
  });

  it('base の gift が欠落していても other で補完される', () => {
    const a = { meta: { seq: 10 }, watch: { liveId: 'test-live-001' }, diag: {} };
    const b = snap({ seq: 1, gift: { coin: { value: 3 } } });
    expect(mergeLiveMcpSnapshot(a, b).gift).toEqual({ coin: { value: 3 } });
  });

  it('other の gift が null / 欠落なら base の gift のまま', () => {
    const a = snap({ seq: 10, gift: { coin: { value: 10 } } });
    const b = snap({ seq: 1, gift: null });
    expect(mergeLiveMcpSnapshot(a, b).gift).toEqual({ coin: { value: 10 } });
    const c = { meta: { seq: 1 }, watch: { liveId: 'test-live-001' }, diag: {} };
    expect(mergeLiveMcpSnapshot(a, c).gift).toEqual({ coin: { value: 10 } });
  });

  it('seq が小さい方が other になる（引数順に依存しない）', () => {
    const low = snap({ seq: 1, gift: { star: { value: 5 } } });
    const high = snap({ seq: 10, gift: {} });
    expect(mergeLiveMcpSnapshot(low, high).gift).toEqual({ star: { value: 5 } });
    expect(mergeLiveMcpSnapshot(high, low).gift).toEqual({ star: { value: 5 } });
  });

  it('全角・絵文字を含む gift 値や巨大な文字列もそのまま補完される', () => {
    const hugeText = `${'あ'.repeat(5000)}🎁✨`;
    const a = snap({ seq: 10, gift: {} });
    const b = snap({
      seq: 1,
      gift: {
        fullwidth: { value: 'ｔｅｓｔ　ｇｉｆｔ' },
        emoji: { value: '🎁✨⭐' },
        huge: { value: hugeText },
      },
    });
    const result = mergeLiveMcpSnapshot(a, b);
    expect(result.gift.fullwidth).toEqual({ value: 'ｔｅｓｔ　ｇｉｆｔ' });
    expect(result.gift.emoji).toEqual({ value: '🎁✨⭐' });
    expect(result.gift.huge.value).toBe(hugeText);
  });
});

describe('mergeLiveMcpSnapshot: diag.rankingSnippet', () => {
  it('base 優先で採用され、structuredClone される（同一参照ではない）', () => {
    const baseRs = { title: 'test-ranking-a', nested: { count: 1 } };
    const otherRs = { title: 'test-ranking-b', nested: { count: 2 } };
    const a = snap({ seq: 10, diag: { rankingSnippet: baseRs } });
    const b = snap({ seq: 1, diag: { rankingSnippet: otherRs } });
    const result = mergeLiveMcpSnapshot(a, b);
    expect(result.diag.rankingSnippet).toEqual(baseRs);
    expect(result.diag.rankingSnippet).not.toBe(baseRs);
    expect(result.diag.rankingSnippet.nested).not.toBe(baseRs.nested);
  });

  it('結果の rankingSnippet を書き換えても base は変わらない', () => {
    const baseRs = { nested: { count: 1 } };
    const a = snap({ seq: 10, diag: { rankingSnippet: baseRs } });
    const b = snap({ seq: 1 });
    const result = mergeLiveMcpSnapshot(a, b);
    result.diag.rankingSnippet.nested.count = 999;
    expect(baseRs.nested.count).toBe(1);
  });

  it('base の rankingSnippet が配列なら other のオブジェクトを使う', () => {
    const otherRs = { title: 'test-ranking-b' };
    const a = snap({ seq: 10, diag: { rankingSnippet: ['test-a'] } });
    const b = snap({ seq: 1, diag: { rankingSnippet: otherRs } });
    const result = mergeLiveMcpSnapshot(a, b);
    expect(result.diag.rankingSnippet).toEqual(otherRs);
    expect(result.diag.rankingSnippet).not.toBe(otherRs);
  });

  it('base の rankingSnippet が文字列 / null / 数値なら other を使う', () => {
    for (const bad of ['test-text', null, 42, undefined]) {
      const otherRs = { title: 'test-ranking-b' };
      const a = snap({ seq: 10, diag: { rankingSnippet: bad } });
      const b = snap({ seq: 1, diag: { rankingSnippet: otherRs } });
      expect(mergeLiveMcpSnapshot(a, b).diag.rankingSnippet).toEqual(otherRs);
    }
  });

  it('両方ともオブジェクトでなければ rankingSnippet キー自体が無い', () => {
    const a = snap({ seq: 10, diag: { rankingSnippet: ['x'] } });
    const b = snap({ seq: 1, diag: { rankingSnippet: 'test-text' } });
    const result = mergeLiveMcpSnapshot(a, b);
    expect('rankingSnippet' in result.diag).toBe(false);
    expect(result.diag).toEqual({ mismatchReasons: [] });
  });

  it('空オブジェクトの rankingSnippet は採用される', () => {
    const a = snap({ seq: 10, diag: { rankingSnippet: {} } });
    const b = snap({ seq: 1 });
    expect(mergeLiveMcpSnapshot(a, b).diag.rankingSnippet).toEqual({});
  });

  it('全角・絵文字を含む rankingSnippet も clone して保持する', () => {
    const rs = { label: 'ｒａｎｋｉｎｇ🎁✨', items: ['あ', 'い'] };
    const a = snap({ seq: 10, diag: { rankingSnippet: rs } });
    const b = snap({ seq: 1 });
    const result = mergeLiveMcpSnapshot(a, b);
    expect(result.diag.rankingSnippet).toEqual(rs);
    expect(result.diag.rankingSnippet).not.toBe(rs);
  });

  it('base 以外の diag フィールドは引き継がれない', () => {
    const a = snap({ seq: 10, diag: { rankingSnippet: { t: 'x' }, extraA: 'keep-not' } });
    const b = snap({ seq: 1, diag: { extraB: 'keep-not' } });
    const result = mergeLiveMcpSnapshot(a, b);
    expect(result.diag).toEqual({
      mismatchReasons: [],
      rankingSnippet: { t: 'x' },
    });
  });
});

describe('mergeLiveMcpSnapshot: diag.mismatchReasons', () => {
  it('base → other の順で和集合になり重複は除かれる', () => {
    const a = snap({ seq: 10, diag: { mismatchReasons: ['test-r-a', 'test-r-b', 'test-r-a'] } });
    const b = snap({ seq: 1, diag: { mismatchReasons: ['test-r-b', 'test-r-c'] } });
    expect(mergeLiveMcpSnapshot(a, b).diag.mismatchReasons).toEqual([
      'test-r-a',
      'test-r-b',
      'test-r-c',
    ]);
  });

  it('seq が入れ替われば base 側の順序も入れ替わる', () => {
    const a = snap({ seq: 1, diag: { mismatchReasons: ['test-r-a'] } });
    const b = snap({ seq: 10, diag: { mismatchReasons: ['test-r-b'] } });
    expect(mergeLiveMcpSnapshot(a, b).diag.mismatchReasons).toEqual(['test-r-b', 'test-r-a']);
  });

  it('両方空なら空配列', () => {
    expect(mergeLiveMcpSnapshot(snap(), snap()).diag.mismatchReasons).toEqual([]);
  });

  it('diag や mismatchReasons が欠落していても空として扱う', () => {
    const a = { meta: { seq: 10 }, watch: { liveId: 'test-live-001' }, gift: {} };
    const b = { meta: { seq: 1 }, watch: { liveId: 'test-live-001' }, gift: {}, diag: {} };
    expect(mergeLiveMcpSnapshot(a, b).diag.mismatchReasons).toEqual([]);
  });

  it('要素は String 化される（数値・真偽値・null・undefined）', () => {
    const a = snap({ seq: 10, diag: { mismatchReasons: [42, true, null] } });
    const b = snap({ seq: 1, diag: { mismatchReasons: [undefined, 42] } });
    expect(mergeLiveMcpSnapshot(a, b).diag.mismatchReasons).toEqual([
      '42',
      'true',
      'null',
      'undefined',
    ]);
  });

  it('オブジェクト要素は String 化され "[object Object]" になる', () => {
    const a = snap({ seq: 10, diag: { mismatchReasons: [{ code: 1 }] } });
    const b = snap({ seq: 1 });
    expect(mergeLiveMcpSnapshot(a, b).diag.mismatchReasons).toEqual(['[object Object]']);
  });

  it('空文字の要素もそのまま残る', () => {
    const a = snap({ seq: 10, diag: { mismatchReasons: ['', 'test-r-a'] } });
    const b = snap({ seq: 1, diag: { mismatchReasons: [''] } });
    expect(mergeLiveMcpSnapshot(a, b).diag.mismatchReasons).toEqual(['', 'test-r-a']);
  });

  it('全角・絵文字の理由もそのまま保持・重複排除される', () => {
    const a = snap({ seq: 10, diag: { mismatchReasons: ['ｒｅａｓｏｎ🎁', '理由テスト'] } });
    const b = snap({ seq: 1, diag: { mismatchReasons: ['ｒｅａｓｏｎ🎁', '✨test'] } });
    expect(mergeLiveMcpSnapshot(a, b).diag.mismatchReasons).toEqual([
      'ｒｅａｓｏｎ🎁',
      '理由テスト',
      '✨test',
    ]);
  });

  it('文字列の mismatchReasons は文字単位で反復される（異常入力の実挙動）', () => {
    const a = snap({ seq: 10, diag: { mismatchReasons: 'ab' } });
    const b = snap({ seq: 1 });
    expect(mergeLiveMcpSnapshot(a, b).diag.mismatchReasons).toEqual(['a', 'b']);
  });

  it('数値の mismatchReasons は反復不能で TypeError', () => {
    const a = snap({ seq: 10, diag: { mismatchReasons: 123 } });
    const b = snap({ seq: 1 });
    expect(() => mergeLiveMcpSnapshot(a, b)).toThrow(TypeError);
  });

  it('大量の mismatchReasons でも順序と重複排除が保たれる', () => {
    const many = Array.from({ length: 1000 }, (_, i) => `test-r-${i % 100}`);
    const a = snap({ seq: 10, diag: { mismatchReasons: many } });
    const b = snap({ seq: 1, diag: { mismatchReasons: ['test-r-0', 'test-r-extra'] } });
    const result = mergeLiveMcpSnapshot(a, b);
    expect(result.diag.mismatchReasons).toHaveLength(101);
    expect(result.diag.mismatchReasons[0]).toBe('test-r-0');
    expect(result.diag.mismatchReasons[100]).toBe('test-r-extra');
  });
});

describe('mergeLiveMcpSnapshot: 不変性と新規オブジェクト性', () => {
  it('入力オブジェクトを書き換えない', () => {
    const a = snap({
      seq: 10,
      gift: { coin: { value: null } },
      diag: { mismatchReasons: ['test-r-a'], rankingSnippet: { nested: { count: 1 } } },
    });
    const b = snap({
      seq: 1,
      gift: { coin: { value: 7 }, star: { value: 5 } },
      diag: { mismatchReasons: ['test-r-b'] },
    });
    const aBefore = structuredClone(a);
    const bBefore = structuredClone(b);
    mergeLiveMcpSnapshot(a, b);
    expect(a).toEqual(aBefore);
    expect(b).toEqual(bBefore);
  });

  it('結果は新規オブジェクトで meta/watch/gift/diag も新規オブジェクト', () => {
    const a = snap({ seq: 10 });
    const b = snap({ seq: 1 });
    const result = mergeLiveMcpSnapshot(a, b);
    expect(result).not.toBe(a);
    expect(result).not.toBe(b);
    expect(result.meta).not.toBe(a.meta);
    expect(result.watch).not.toBe(a.watch);
    expect(result.gift).not.toBe(a.gift);
    expect(result.diag).not.toBe(a.diag);
    expect(result.diag.mismatchReasons).not.toBe(a.diag.mismatchReasons);
  });

  it('結果の meta を書き換えても base の meta は変わらない', () => {
    const a = snap({ seq: 10 });
    const b = snap({ seq: 1 });
    const result = mergeLiveMcpSnapshot(a, b);
    result.meta.seq = 999;
    result.watch.liveId = 'test-changed';
    expect(a.meta.seq).toBe(10);
    expect(a.watch.liveId).toBe('test-live-001');
  });

  it('deep freeze した入力でも例外なくマージできる', () => {
    const a = deepFreeze(
      snap({ seq: 10, gift: { coin: { value: null } }, diag: { mismatchReasons: ['test-r-a'] } }),
    );
    const b = deepFreeze(
      snap({ seq: 1, gift: { coin: { value: 7 } }, diag: { mismatchReasons: ['test-r-b'] } }),
    );
    const result = mergeLiveMcpSnapshot(a, b);
    expect(result.gift.coin).toEqual({ value: 7 });
    expect(result.diag.mismatchReasons).toEqual(['test-r-a', 'test-r-b']);
  });

  it('同じ入力からは同じ出力になる（決定的）', () => {
    const make = () => [
      snap({ seq: 3, gift: { coin: { value: null } }, diag: { mismatchReasons: ['test-r-a'] } }),
      snap({ seq: 8, gift: { star: { value: 1 } }, diag: { mismatchReasons: ['test-r-b'] } }),
    ];
    const [a1, b1] = make();
    const [a2, b2] = make();
    expect(mergeLiveMcpSnapshot(a1, b1)).toEqual(mergeLiveMcpSnapshot(a2, b2));
  });
});