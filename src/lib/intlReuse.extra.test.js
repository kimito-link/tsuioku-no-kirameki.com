import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  reusedDateTimeFormat,
  reusedSegmenter,
  reusedRuntimeUrl,
  resetIntlReuseForTest,
  INTL_REUSE_MAX_KEYS,
  RUNTIME_URL_MAX_KEYS,
} from './intlReuse.js';

beforeEach(() => {
  resetIntlReuseForTest();
});

afterEach(() => {
  vi.unstubAllGlobals();
  resetIntlReuseForTest();
});

describe('reusedDateTimeFormat', () => {
  it('同じ locale と options では同じインスタンスを返す', () => {
    const a = reusedDateTimeFormat('ja-JP', { year: 'numeric', month: '2-digit' });
    const b = reusedDateTimeFormat('ja-JP', { year: 'numeric', month: '2-digit' });
    expect(b).toBe(a);
  });

  it('locale が違えば別のインスタンスを返す', () => {
    const a = reusedDateTimeFormat('ja-JP', { year: 'numeric' });
    const b = reusedDateTimeFormat('en-US', { year: 'numeric' });
    expect(b).not.toBe(a);
  });

  it('options の中身が違えば別のインスタンスを返す', () => {
    const a = reusedDateTimeFormat('en-US', { year: 'numeric' });
    const b = reusedDateTimeFormat('en-US', { year: 'numeric', month: '2-digit' });
    expect(b).not.toBe(a);
  });

  it('options のキーの順番が違うと別のインスタンスになる（キーは JSON 文字列）', () => {
    const a = reusedDateTimeFormat('en-US', { year: 'numeric', month: '2-digit' });
    const b = reusedDateTimeFormat('en-US', { month: '2-digit', year: 'numeric' });
    expect(b).not.toBe(a);
    // それぞれは自分のキーで再利用される
    expect(reusedDateTimeFormat('en-US', { year: 'numeric', month: '2-digit' })).toBe(a);
    expect(reusedDateTimeFormat('en-US', { month: '2-digit', year: 'numeric' })).toBe(b);
    // 意味的には同じ整形結果になる
    const d = new Date(Date.UTC(2026, 0, 2, 0, 0, 0));
    expect(b.format(d)).toBe(a.format(d));
  });

  it('options の undefined / 省略 / {} は同じインスタンスを返す', () => {
    const a = reusedDateTimeFormat('en-US', undefined);
    expect(reusedDateTimeFormat('en-US')).toBe(a);
    expect(reusedDateTimeFormat('en-US', {})).toBe(a);
  });

  it('options の null はキーの上では {} と同じだが、生成時に TypeError を投げて覚えられない', () => {
    expect(() => reusedDateTimeFormat('en-US', null)).toThrow(TypeError);
    expect(() => reusedDateTimeFormat('en-US', null)).toThrow(TypeError);
    // 失敗は覚えられていないので、{} では通常どおり作れて再利用される
    const a = reusedDateTimeFormat('en-US', {});
    expect(reusedDateTimeFormat('en-US', undefined)).toBe(a);
  });

  it('options の false / 0 も {} と同じキーになる（|| {} のため）', () => {
    const a = reusedDateTimeFormat('en-US', {});
    expect(reusedDateTimeFormat('en-US', false)).toBe(a);
    expect(reusedDateTimeFormat('en-US', 0)).toBe(a);
  });

  it('locale が undefined のときは既定の locale で作られ、再利用される', () => {
    const a = reusedDateTimeFormat(undefined, { year: 'numeric' });
    expect(a).toBeInstanceOf(Intl.DateTimeFormat);
    expect(reusedDateTimeFormat(undefined, { year: 'numeric' })).toBe(a);
  });

  it('整形結果は通常の DateTimeFormat と同じで、全角文字を含む locale でも動く', () => {
    const f = reusedDateTimeFormat('ja-JP', {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      timeZone: 'UTC',
    });
    expect(f.format(new Date(Date.UTC(2026, 0, 2, 0, 0, 0)))).toBe('2026/01/02');
    expect(f.resolvedOptions().locale).toBe('ja-JP');
  });

  it('空文字の locale は RangeError を投げ、繰り返しても投げる（失敗は覚えない）', () => {
    expect(() => reusedDateTimeFormat('', {})).toThrow(RangeError);
    expect(() => reusedDateTimeFormat('', {})).toThrow(RangeError);
  });

  it('null の locale は TypeError を投げる', () => {
    expect(() => reusedDateTimeFormat(null, {})).toThrow(TypeError);
  });

  it('不正な locale は RangeError を投げる', () => {
    expect(() => reusedDateTimeFormat('!!!', {})).toThrow(RangeError);
    expect(() => reusedDateTimeFormat('あ'.repeat(100), {})).toThrow();
  });

  it('巨大な locale は RangeError を投げる', () => {
    expect(() => reusedDateTimeFormat('a'.repeat(10000), {})).toThrow(RangeError);
  });

  it('絵文字だけの locale は RangeError を投げる', () => {
    expect(() => reusedDateTimeFormat('😀😀', {})).toThrow(RangeError);
  });

  it('不正な options の値は RangeError を投げる', () => {
    expect(() => reusedDateTimeFormat('en-US', { year: 'invalid-value' })).toThrow(RangeError);
  });

  it('循環参照の options は JSON 化で TypeError を投げる', () => {
    const cyclic = { year: 'numeric' };
    cyclic.self = cyclic;
    expect(() => reusedDateTimeFormat('en-US', cyclic)).toThrow(TypeError);
  });

  it('BigInt を含む options は JSON 化で TypeError を投げる', () => {
    expect(() => reusedDateTimeFormat('en-US', { year: 'numeric', n: 10n })).toThrow(TypeError);
  });

  it('未知のキーだけが違う options は別インスタンスだが整形結果は同じ', () => {
    const a = reusedDateTimeFormat('en-US', { year: 'numeric', markerA: 'x' });
    const b = reusedDateTimeFormat('en-US', { year: 'numeric', markerA: 'y' });
    expect(b).not.toBe(a);
    const d = new Date(Date.UTC(2026, 0, 1, 0, 0, 0));
    expect(a.format(d)).toBe('2026');
    expect(b.format(d)).toBe('2026');
  });

  it('巨大な文字列を含む options でも作れて再利用される', () => {
    const options = { year: 'numeric', note: 'x'.repeat(10000) };
    const a = reusedDateTimeFormat('en-US', options);
    expect(reusedDateTimeFormat('en-US', { year: 'numeric', note: 'x'.repeat(10000) })).toBe(a);
  });

  it('INTL_REUSE_MAX_KEYS は 64', () => {
    expect(INTL_REUSE_MAX_KEYS).toBe(64);
  });

  it('上限まで溜めると次の新規作成で全消去され、古いキーは作り直される', () => {
    const first = reusedDateTimeFormat('en-US', { year: 'numeric', seq: 0 });
    for (let i = 1; i < INTL_REUSE_MAX_KEYS; i++) {
      reusedDateTimeFormat('en-US', { year: 'numeric', seq: i });
    }
    // 上限ちょうどではまだ消えていない
    expect(reusedDateTimeFormat('en-US', { year: 'numeric', seq: 0 })).toBe(first);
    // 上限に達した状態での新規作成で clear される
    const overflow = reusedDateTimeFormat('en-US', { year: 'numeric', seq: INTL_REUSE_MAX_KEYS });
    expect(reusedDateTimeFormat('en-US', { year: 'numeric', seq: INTL_REUSE_MAX_KEYS })).toBe(overflow);
    const recreated = reusedDateTimeFormat('en-US', { year: 'numeric', seq: 0 });
    expect(recreated).not.toBe(first);
    expect(recreated.format(new Date(Date.UTC(2026, 0, 1)))).toBe(
      first.format(new Date(Date.UTC(2026, 0, 1))),
    );
  });

  it('resetIntlReuseForTest の後は新しいインスタンスが返る', () => {
    const a = reusedDateTimeFormat('en-US', { year: 'numeric' });
    resetIntlReuseForTest();
    const b = reusedDateTimeFormat('en-US', { year: 'numeric' });
    expect(b).not.toBe(a);
    expect(b.format(new Date(Date.UTC(2026, 0, 1)))).toBe(a.format(new Date(Date.UTC(2026, 0, 1))));
  });
});

describe('reusedSegmenter', () => {
  it('同じ locale と granularity では同じインスタンスを返す', () => {
    const a = reusedSegmenter('ja', 'word');
    expect(a).not.toBeNull();
    expect(reusedSegmenter('ja', 'word')).toBe(a);
  });

  it('granularity が違えば別のインスタンスを返す', () => {
    const a = reusedSegmenter('en', 'word');
    const b = reusedSegmenter('en', 'grapheme');
    const c = reusedSegmenter('en', 'sentence');
    expect(b).not.toBe(a);
    expect(c).not.toBe(a);
    expect(c).not.toBe(b);
  });

  it('locale が違えば別のインスタンスを返す', () => {
    expect(reusedSegmenter('ja', 'word')).not.toBe(reusedSegmenter('en', 'word'));
  });

  it('locale の undefined / 空文字 / null は同じキーになる（|| "" のため）', () => {
    const a = reusedSegmenter(undefined, 'word');
    expect(a).not.toBeNull();
    // 最初に undefined で作られたものが、同じキーの後続呼び出しでも返る
    expect(reusedSegmenter('', 'word')).toBe(a);
    expect(reusedSegmenter(null, 'word')).toBe(a);
  });

  it('空文字の locale だけを先に呼ぶと null が返り、それが覚えられる', () => {
    expect(reusedSegmenter('', 'word')).toBeNull();
    // 同じキー（undefined / null）でも覚えた null が返る
    expect(reusedSegmenter(undefined, 'word')).toBeNull();
    expect(reusedSegmenter(null, 'word')).toBeNull();
  });

  it('null の locale だけを先に呼ぶと null が返る', () => {
    expect(reusedSegmenter(null, 'word')).toBeNull();
  });

  it('不正な locale では throw せず null を返す', () => {
    expect(reusedSegmenter('!!!', 'word')).toBeNull();
    expect(reusedSegmenter('😀', 'word')).toBeNull();
    expect(reusedSegmenter('a'.repeat(10000), 'word')).toBeNull();
  });

  it('不正な granularity では throw せず null を返し、null が再利用される', () => {
    expect(reusedSegmenter('en', 'invalid-value')).toBeNull();
    expect(reusedSegmenter('en', 'invalid-value')).toBeNull();
    expect(reusedSegmenter('en', '')).toBeNull();
    expect(reusedSegmenter('en', null)).toBeNull();
  });

  it('granularity が undefined のときは grapheme として作られる', () => {
    const seg = reusedSegmenter('en', undefined);
    expect(seg).not.toBeNull();
    expect(seg.resolvedOptions().granularity).toBe('grapheme');
    expect(reusedSegmenter('en', undefined)).toBe(seg);
  });

  it('grapheme では絵文字と全角文字がそれぞれ1つの単位になる', () => {
    const seg = reusedSegmenter('en', 'grapheme');
    expect([...seg.segment('a😀ｂ')].map((s) => s.segment)).toEqual(['a', '😀', 'ｂ']);
    expect([...seg.segment('👨‍👩‍👧')].map((s) => s.segment)).toEqual(['👨‍👩‍👧']);
    expect([...seg.segment('')].map((s) => s.segment)).toEqual([]);
  });

  it('word では日本語と全角スペースを分かち書きできる', () => {
    const seg = reusedSegmenter('ja', 'word');
    expect([...seg.segment('テスト　文です')].map((s) => s.segment)).toEqual([
      'テスト',
      '　',
      '文',
      'です',
    ]);
  });

  it('巨大な文字列でも segment できる', () => {
    const seg = reusedSegmenter('en', 'grapheme');
    const parts = [...seg.segment('あ'.repeat(10000))];
    expect(parts).toHaveLength(10000);
    expect(parts[0].segment).toBe('あ');
  });

  it('上限を超えると全消去され、古いキーは作り直される', () => {
    const first = reusedSegmenter('en', 'word');
    // 無効な granularity は null になるが、キーとしては溜まる
    for (let i = 0; i < INTL_REUSE_MAX_KEYS - 1; i++) {
      expect(reusedSegmenter('en', `filler-${i}`)).toBeNull();
    }
    expect(reusedSegmenter('en', 'word')).toBe(first);
    const overflow = reusedSegmenter('ja', 'word');
    expect(reusedSegmenter('ja', 'word')).toBe(overflow);
    expect(reusedSegmenter('en', 'word')).not.toBe(first);
  });

  it('resetIntlReuseForTest の後は新しいインスタンスが返り、null の記憶も消える', () => {
    const a = reusedSegmenter('en', 'word');
    expect(reusedSegmenter('en', 'invalid-value')).toBeNull();
    resetIntlReuseForTest();
    expect(reusedSegmenter('en', 'word')).not.toBe(a);
    expect(reusedSegmenter('', 'word')).toBeNull();
    resetIntlReuseForTest();
    // 消えた後は undefined のキーで正常に作れる
    expect(reusedSegmenter(undefined, 'word')).not.toBeNull();
  });
});

describe('reusedRuntimeUrl', () => {
  it('chrome が無いときは相対パスをそのまま返し、覚えない', () => {
    expect(typeof globalThis.chrome).toBe('undefined');
    expect(reusedRuntimeUrl('assets/sample.png')).toBe('assets/sample.png');
    expect(reusedRuntimeUrl('assets/sample.png')).toBe('assets/sample.png');
    // 覚えていないので、後から chrome を置けば変換される
    const getURL = vi.fn((p) => `chrome-extension://mock-extension-id/${p}`);
    vi.stubGlobal('chrome', { runtime: { getURL } });
    expect(reusedRuntimeUrl('assets/sample.png')).toBe(
      'chrome-extension://mock-extension-id/assets/sample.png',
    );
    expect(getURL).toHaveBeenCalledTimes(1);
  });

  it('chrome.runtime が無い / getURL が関数でないときはそのまま返す', () => {
    vi.stubGlobal('chrome', {});
    expect(reusedRuntimeUrl('a/b.js')).toBe('a/b.js');
    vi.stubGlobal('chrome', { runtime: {} });
    expect(reusedRuntimeUrl('a/b.js')).toBe('a/b.js');
    vi.stubGlobal('chrome', { runtime: { getURL: 'not-a-function' } });
    expect(reusedRuntimeUrl('a/b.js')).toBe('a/b.js');
    vi.stubGlobal('chrome', { runtime: null });
    expect(reusedRuntimeUrl('a/b.js')).toBe('a/b.js');
  });

  it('同じパスでは getURL は1回だけ呼ばれ、結果が再利用される', () => {
    const getURL = vi.fn((p) => `chrome-extension://mock-extension-id/${p}`);
    vi.stubGlobal('chrome', { runtime: { getURL } });
    expect(reusedRuntimeUrl('pages/sample.html')).toBe(
      'chrome-extension://mock-extension-id/pages/sample.html',
    );
    expect(reusedRuntimeUrl('pages/sample.html')).toBe(
      'chrome-extension://mock-extension-id/pages/sample.html',
    );
    expect(getURL).toHaveBeenCalledTimes(1);
    expect(getURL).toHaveBeenCalledWith('pages/sample.html');
  });

  it('パスが違えばそれぞれ getURL が呼ばれる', () => {
    const getURL = vi.fn((p) => `chrome-extension://mock-extension-id/${p}`);
    vi.stubGlobal('chrome', { runtime: { getURL } });
    expect(reusedRuntimeUrl('one.js')).toBe('chrome-extension://mock-extension-id/one.js');
    expect(reusedRuntimeUrl('two.js')).toBe('chrome-extension://mock-extension-id/two.js');
    expect(getURL).toHaveBeenCalledTimes(2);
  });

  it('getURL が throw するときは相対パスをそのまま返し、覚えない', () => {
    const failing = vi.fn(() => {
      throw new Error('mock failure');
    });
    vi.stubGlobal('chrome', { runtime: { getURL: failing } });
    expect(reusedRuntimeUrl('x/y.css')).toBe('x/y.css');
    expect(reusedRuntimeUrl('x/y.css')).toBe('x/y.css');
    expect(failing).toHaveBeenCalledTimes(2);
    // 直した後は変換され、その結果が覚えられる
    const getURL = vi.fn((p) => `chrome-extension://mock-extension-id/${p}`);
    vi.stubGlobal('chrome', { runtime: { getURL } });
    expect(reusedRuntimeUrl('x/y.css')).toBe('chrome-extension://mock-extension-id/x/y.css');
    expect(reusedRuntimeUrl('x/y.css')).toBe('chrome-extension://mock-extension-id/x/y.css');
    expect(getURL).toHaveBeenCalledTimes(1);
  });

  it('null / undefined / 空文字はすべて空文字として扱われ、キーを共有する', () => {
    const getURL = vi.fn((p) => `chrome-extension://mock-extension-id/${p}`);
    vi.stubGlobal('chrome', { runtime: { getURL } });
    expect(reusedRuntimeUrl(null)).toBe('chrome-extension://mock-extension-id/');
    expect(reusedRuntimeUrl(undefined)).toBe('chrome-extension://mock-extension-id/');
    expect(reusedRuntimeUrl('')).toBe('chrome-extension://mock-extension-id/');
    expect(reusedRuntimeUrl()).toBe('chrome-extension://mock-extension-id/');
    expect(getURL).toHaveBeenCalledTimes(1);
    expect(getURL).toHaveBeenCalledWith('');
  });

  it('chrome が無いときの null / undefined / 空文字は空文字を返す', () => {
    expect(reusedRuntimeUrl(null)).toBe('');
    expect(reusedRuntimeUrl(undefined)).toBe('');
    expect(reusedRuntimeUrl('')).toBe('');
    expect(reusedRuntimeUrl()).toBe('');
  });

  it('数値と真偽値は文字列化されてキーになる', () => {
    expect(reusedRuntimeUrl(0)).toBe('0');
    expect(reusedRuntimeUrl(123)).toBe('123');
    expect(reusedRuntimeUrl(false)).toBe('false');
    const getURL = vi.fn((p) => `chrome-extension://mock-extension-id/${p}`);
    vi.stubGlobal('chrome', { runtime: { getURL } });
    // chrome が無いときの結果は覚えられていないので、変換し直される
    expect(reusedRuntimeUrl(456)).toBe('chrome-extension://mock-extension-id/456');
    expect(getURL).toHaveBeenCalledWith('456');
    // 文字列化した結果が同じなら、文字列での呼び出しとキーを共有する
    expect(reusedRuntimeUrl('456')).toBe('chrome-extension://mock-extension-id/456');
    expect(getURL).toHaveBeenCalledTimes(1);
  });

  it('全角文字と絵文字を含むパスはそのまま getURL に渡される', () => {
    const getURL = vi.fn((p) => `chrome-extension://mock-extension-id/${p}`);
    vi.stubGlobal('chrome', { runtime: { getURL } });
    const rel = 'アイコン/😀 サンプル.png';
    expect(reusedRuntimeUrl(rel)).toBe(`chrome-extension://mock-extension-id/${rel}`);
    expect(getURL).toHaveBeenCalledWith(rel);
  });

  it('chrome が無いときの全角・絵文字パスと巨大なパスはそのまま返る', () => {
    expect(reusedRuntimeUrl('アイコン/😀.png')).toBe('アイコン/😀.png');
    const huge = `dir/${'x'.repeat(10000)}.js`;
    expect(reusedRuntimeUrl(huge)).toBe(huge);
  });

  it('巨大なパスでも chrome があるときは変換され再利用される', () => {
    const getURL = vi.fn((p) => `chrome-extension://mock-extension-id/${p}`);
    vi.stubGlobal('chrome', { runtime: { getURL } });
    const huge = `dir/${'y'.repeat(10000)}.js`;
    expect(reusedRuntimeUrl(huge)).toBe(`chrome-extension://mock-extension-id/${huge}`);
    expect(reusedRuntimeUrl(huge)).toBe(`chrome-extension://mock-extension-id/${huge}`);
    expect(getURL).toHaveBeenCalledTimes(1);
  });

  it('RUNTIME_URL_MAX_KEYS は 512', () => {
    expect(RUNTIME_URL_MAX_KEYS).toBe(512);
  });

  it('上限まで溜めると次の新規作成で全消去され、古いキーは作り直される', () => {
    const getURL = vi.fn((p) => `chrome-extension://mock-extension-id/${p}`);
    vi.stubGlobal('chrome', { runtime: { getURL } });
    for (let i = 0; i < RUNTIME_URL_MAX_KEYS; i++) {
      reusedRuntimeUrl(`file-${i}.js`);
    }
    expect(getURL).toHaveBeenCalledTimes(RUNTIME_URL_MAX_KEYS);
    // 上限ちょうどではまだ覚えている
    expect(reusedRuntimeUrl('file-0.js')).toBe('chrome-extension://mock-extension-id/file-0.js');
    expect(getURL).toHaveBeenCalledTimes(RUNTIME_URL_MAX_KEYS);
    // 上限に達した状態での新規作成で clear される
    expect(reusedRuntimeUrl('file-overflow.js')).toBe(
      'chrome-extension://mock-extension-id/file-overflow.js',
    );
    expect(getURL).toHaveBeenCalledTimes(RUNTIME_URL_MAX_KEYS + 1);
    expect(reusedRuntimeUrl('file-overflow.js')).toBe(
      'chrome-extension://mock-extension-id/file-overflow.js',
    );
    expect(getURL).toHaveBeenCalledTimes(RUNTIME_URL_MAX_KEYS + 1);
    // 古いキーは消えているので getURL が呼ばれ直す
    expect(reusedRuntimeUrl('file-0.js')).toBe('chrome-extension://mock-extension-id/file-0.js');
    expect(getURL).toHaveBeenCalledTimes(RUNTIME_URL_MAX_KEYS + 2);
  });

  it('resetIntlReuseForTest の後は getURL が呼ばれ直す', () => {
    const getURL = vi.fn((p) => `chrome-extension://mock-extension-id/${p}`);
    vi.stubGlobal('chrome', { runtime: { getURL } });
    expect(reusedRuntimeUrl('reset/sample.js')).toBe(
      'chrome-extension://mock-extension-id/reset/sample.js',
    );
    resetIntlReuseForTest();
    expect(reusedRuntimeUrl('reset/sample.js')).toBe(
      'chrome-extension://mock-extension-id/reset/sample.js',
    );
    expect(getURL).toHaveBeenCalledTimes(2);
  });
});

describe('resetIntlReuseForTest', () => {
  it('何度呼んでも安全で、その後の各関数は通常どおり動く', () => {
    resetIntlReuseForTest();
    resetIntlReuseForTest();
    expect(reusedDateTimeFormat('en-US', { year: 'numeric' })).toBeInstanceOf(Intl.DateTimeFormat);
    expect(reusedSegmenter('en', 'word')).not.toBeNull();
    expect(reusedRuntimeUrl('plain/path.js')).toBe('plain/path.js');
  });

  it('3種類のキャッシュをすべて消す', () => {
    const getURL = vi.fn((p) => `chrome-extension://mock-extension-id/${p}`);
    vi.stubGlobal('chrome', { runtime: { getURL } });
    const f1 = reusedDateTimeFormat('en-US', { year: 'numeric' });
    const s1 = reusedSegmenter('en', 'word');
    reusedRuntimeUrl('all/clear.js');
    resetIntlReuseForTest();
    expect(reusedDateTimeFormat('en-US', { year: 'numeric' })).not.toBe(f1);
    expect(reusedSegmenter('en', 'word')).not.toBe(s1);
    reusedRuntimeUrl('all/clear.js');
    expect(getURL).toHaveBeenCalledTimes(2);
  });
});