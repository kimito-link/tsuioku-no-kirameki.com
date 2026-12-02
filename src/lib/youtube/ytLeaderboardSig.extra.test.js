import { describe, it, expect } from 'vitest';
import { ytLeaderboardSig } from './ytLeaderboardSig.js';

describe('ytLeaderboardSig (extra) — rows が配列でない場合', () => {
  it('引数なし / null は空配列と同じ', () => {
    expect(ytLeaderboardSig()).toBe('\u0002');
    expect(ytLeaderboardSig(null)).toBe('\u0002');
    expect(ytLeaderboardSig(null)).toBe(ytLeaderboardSig([]));
  });

  it('文字列・数値・真偽値・通常オブジェクトは空配列扱い', () => {
    expect(ytLeaderboardSig('作り物の表')).toBe('\u0002');
    expect(ytLeaderboardSig(123)).toBe('\u0002');
    expect(ytLeaderboardSig(0)).toBe('\u0002');
    expect(ytLeaderboardSig(true)).toBe('\u0002');
    expect(ytLeaderboardSig(false)).toBe('\u0002');
    expect(ytLeaderboardSig({ rank: 1, name: '作り物', xp: 10 })).toBe('\u0002');
  });

  it('配列でない場合でも period は反映される', () => {
    expect(ytLeaderboardSig(null, 'WEEK')).toBe('WEEK\u0002');
    expect(ytLeaderboardSig('x', 'MONTH')).toBe('MONTH\u0002');
  });
});

describe('ytLeaderboardSig (extra) — period の境界値', () => {
  it('空文字 / null / undefined / 0 / false は空の period になる', () => {
    expect(ytLeaderboardSig([], '')).toBe('\u0002');
    expect(ytLeaderboardSig([], null)).toBe('\u0002');
    expect(ytLeaderboardSig([], undefined)).toBe('\u0002');
    expect(ytLeaderboardSig([], 0)).toBe('\u0002');
    expect(ytLeaderboardSig([], false)).toBe('\u0002');
  });

  it('数値 period は文字列化される', () => {
    expect(ytLeaderboardSig([], 123)).toBe('123\u0002');
    expect(ytLeaderboardSig([], -1)).toBe('-1\u0002');
  });

  it('空白・全角文字・絵文字の period はそのまま残る', () => {
    expect(ytLeaderboardSig([], ' ')).toBe(' \u0002');
    expect(ytLeaderboardSig([], '月間')).toBe('月間\u0002');
    expect(ytLeaderboardSig([], '期間😀')).toBe('期間😀\u0002');
    expect(ytLeaderboardSig([], 'ＭＯＮＴＨ')).toBe('ＭＯＮＴＨ\u0002');
  });

  it('period の大文字小文字は区別される', () => {
    expect(ytLeaderboardSig([], 'month')).not.toBe(ytLeaderboardSig([], 'MONTH'));
  });
});

describe('ytLeaderboardSig (extra) — 壊れた行・空の行', () => {
  it('null / undefined / 数値 / 文字列 / 空オブジェクトの行は 0・空文字・0・空文字になる', () => {
    const emptyRowSig = '\u00020\u0001\u00010\u0001';
    expect(ytLeaderboardSig([null])).toBe(emptyRowSig);
    expect(ytLeaderboardSig([undefined])).toBe(emptyRowSig);
    expect(ytLeaderboardSig([3])).toBe(emptyRowSig);
    expect(ytLeaderboardSig(['作り物'])).toBe(emptyRowSig);
    expect(ytLeaderboardSig([true])).toBe(emptyRowSig);
    expect(ytLeaderboardSig([false])).toBe(emptyRowSig);
    expect(ytLeaderboardSig([{}])).toBe(emptyRowSig);
    expect(ytLeaderboardSig([null])).toBe(ytLeaderboardSig([{}]));
  });

  it('空の行が2つある場合は区切り文字で連結される', () => {
    expect(ytLeaderboardSig([{}, {}])).toBe(
      '\u00020\u0001\u00010\u0001\u00030\u0001\u00010\u0001',
    );
    expect(ytLeaderboardSig([{}, {}])).not.toBe(ytLeaderboardSig([{}]));
  });

  it('壊れた行が混ざっても投げず、前後の正常な行は保持される', () => {
    expect(() =>
      ytLeaderboardSig([null, undefined, 0, 'x', {}, { rank: 1, name: '作り物A', xp: 10, iconUrl: '' }]),
    ).not.toThrow();
    expect(
      ytLeaderboardSig([null, { rank: 1, name: '作り物A', xp: 10, iconUrl: '' }], ''),
    ).toBe('\u00020\u0001\u00010\u0001\u00031\u0001作り物A\u000110\u0001');
  });
});

describe('ytLeaderboardSig (extra) — rank / xp の数値変換', () => {
  it('数値文字列は数値として扱われる', () => {
    expect(ytLeaderboardSig([{ rank: '2', name: '作り物B', xp: '50', iconUrl: '' }])).toBe(
      '\u00022\u0001作り物B\u000150\u0001',
    );
    expect(ytLeaderboardSig([{ rank: '2', xp: '50' }])).toBe(
      ytLeaderboardSig([{ rank: 2, xp: 50 }]),
    );
  });

  it('数値化できない rank / xp、NaN、空文字は 0 になる', () => {
    const zeroSig = '\u00020\u0001\u00010\u0001';
    expect(ytLeaderboardSig([{ rank: 'x', xp: 'y' }])).toBe(zeroSig);
    expect(ytLeaderboardSig([{ rank: NaN, xp: NaN }])).toBe(zeroSig);
    expect(ytLeaderboardSig([{ rank: '', xp: '' }])).toBe(zeroSig);
    expect(ytLeaderboardSig([{ rank: null, xp: undefined }])).toBe(zeroSig);
    expect(ytLeaderboardSig([{ rank: '全角１２３', xp: '全角' }])).toBe(zeroSig);
  });

  it('0 は 0 のまま、負数と小数はそのまま残る', () => {
    expect(ytLeaderboardSig([{ rank: 0, xp: 0 }])).toBe('\u00020\u0001\u00010\u0001');
    expect(ytLeaderboardSig([{ rank: -1, xp: -5 }])).toBe('\u0002-1\u0001\u0001-5\u0001');
    expect(ytLeaderboardSig([{ rank: 1.5, xp: 99.9 }])).toBe('\u00021.5\u0001\u000199.9\u0001');
    expect(ytLeaderboardSig([{ rank: -0, xp: -0 }])).toBe('\u00020\u0001\u00010\u0001');
  });

  it('Infinity / -Infinity は 0 にならず文字列化される', () => {
    expect(ytLeaderboardSig([{ rank: Infinity, xp: Infinity }])).toBe(
      '\u0002Infinity\u0001\u0001Infinity\u0001',
    );
    expect(ytLeaderboardSig([{ rank: -Infinity, xp: -Infinity }])).toBe(
      '\u0002-Infinity\u0001\u0001-Infinity\u0001',
    );
  });

  it('真偽値は Number 変換される（true は 1、false は 0）', () => {
    expect(ytLeaderboardSig([{ rank: true, xp: true }])).toBe('\u00021\u0001\u00011\u0001');
    expect(ytLeaderboardSig([{ rank: false, xp: false }])).toBe('\u00020\u0001\u00010\u0001');
  });

  it('巨大な値は Number の文字列表現になる', () => {
    expect(ytLeaderboardSig([{ rank: 1, xp: 1e21 }])).toBe('\u00021\u0001\u00011e+21\u0001');
    expect(ytLeaderboardSig([{ xp: '999999999999999999999' }])).toBe(
      '\u00020\u0001\u00011e+21\u0001',
    );
    expect(ytLeaderboardSig([{ rank: Number("9007199254740993") }])).toBe(
      '\u00029007199254740992\u0001\u00010\u0001',
    );
  });
});

describe('ytLeaderboardSig (extra) — name / iconUrl の文字列変換', () => {
  it('通常の行は rank・name・xp・iconUrl の順で連結される', () => {
    expect(
      ytLeaderboardSig(
        [{ rank: 1, name: '作り物A', xp: 100, iconUrl: 'https://example.invalid/a.png' }],
        'MONTH',
      ),
    ).toBe('MONTH\u00021\u0001作り物A\u0001100\u0001https://example.invalid/a.png');
  });

  it('name / iconUrl が数値や真偽値なら文字列化される', () => {
    expect(ytLeaderboardSig([{ name: 123, xp: 1 }])).toBe('\u00020\u0001123\u00011\u0001');
    expect(ytLeaderboardSig([{ iconUrl: 456 }])).toBe('\u00020\u0001\u00010\u0001456');
    expect(ytLeaderboardSig([{ rank: 1, name: true, xp: 1, iconUrl: true }])).toBe(
      '\u00021\u0001true\u00011\u0001true',
    );
  });

  it('name / iconUrl の falsy 値（0 / false / null / undefined / 空文字）は空文字になる', () => {
    const emptySig = '\u00020\u0001\u00010\u0001';
    expect(ytLeaderboardSig([{ name: 0, iconUrl: 0 }])).toBe(emptySig);
    expect(ytLeaderboardSig([{ name: false, iconUrl: false }])).toBe(emptySig);
    expect(ytLeaderboardSig([{ name: null, iconUrl: null }])).toBe(emptySig);
    expect(ytLeaderboardSig([{ name: undefined, iconUrl: undefined }])).toBe(emptySig);
    expect(ytLeaderboardSig([{ name: '', iconUrl: '' }])).toBe(emptySig);
    expect(ytLeaderboardSig([{ name: 0 }])).toBe(ytLeaderboardSig([{ name: '' }]));
  });

  it('全角文字・絵文字・空白を含む名前と URL はそのまま残る', () => {
    expect(ytLeaderboardSig([{ rank: 1, name: '全角テスト', xp: 10, iconUrl: '' }])).toBe(
      '\u00021\u0001全角テスト\u000110\u0001',
    );
    expect(ytLeaderboardSig([{ rank: 1, name: '😀🎉', xp: 10, iconUrl: '' }])).toBe(
      '\u00021\u0001😀🎉\u000110\u0001',
    );
    expect(ytLeaderboardSig([{ rank: 1, name: ' 作り物 ', xp: 10, iconUrl: ' ' }])).toBe(
      '\u00021\u0001 作り物 \u000110\u0001 ',
    );
    expect(
      ytLeaderboardSig([
        { rank: 1, name: '作り物', xp: 10, iconUrl: 'https://example.invalid/顔😀.png' },
      ]),
    ).toBe('\u00021\u0001作り物\u000110\u0001https://example.invalid/顔😀.png');
  });

  it('区切り文字を含む名前もそのまま埋め込まれる', () => {
    expect(ytLeaderboardSig([{ rank: 1, name: 'A\u0001B', xp: 1, iconUrl: '' }])).toBe(
      '\u00021\u0001A\u0001B\u00011\u0001',
    );
  });

  it('対象外の追加フィールドは指紋に影響しない', () => {
    const withExtra = [{ rank: 1, name: '作り物A', xp: 100, iconUrl: 'https://example.invalid/a.png', extra: '作り物の追加情報', score: 999 }];
    const withoutExtra = [{ rank: 1, name: '作り物A', xp: 100, iconUrl: 'https://example.invalid/a.png' }];
    expect(ytLeaderboardSig(withExtra, 'MONTH')).toBe(ytLeaderboardSig(withoutExtra, 'MONTH'));
  });
});

describe('ytLeaderboardSig (extra) — 複数行と順序', () => {
  it('空配列と1行だけでは指紋が異なる', () => {
    expect(ytLeaderboardSig([])).not.toBe(ytLeaderboardSig([{}]));
    expect(ytLeaderboardSig([], 'WEEK')).toBe('WEEK\u0002');
  });

  it('同じ行の重複は1行の場合と異なる', () => {
    const row = { rank: 1, name: '作り物A', xp: 100, iconUrl: '' };
    expect(ytLeaderboardSig([row, row])).toBe(
      '\u00021\u0001作り物A\u0001100\u0001\u00031\u0001作り物A\u0001100\u0001',
    );
    expect(ytLeaderboardSig([row, row])).not.toBe(ytLeaderboardSig([row]));
  });

  it('大量の行でも投げず、行数が違えば指紋も違う', () => {
    const many = Array.from({ length: 1000 }, (_, i) => ({
      rank: i + 1,
      name: `作り物${i + 1}`,
      xp: i,
      iconUrl: '',
    }));
    expect(() => ytLeaderboardSig(many, 'MONTH')).not.toThrow();
    expect(ytLeaderboardSig(many, 'MONTH')).not.toBe(ytLeaderboardSig(many.slice(0, 999), 'MONTH'));
    expect(ytLeaderboardSig(many, 'MONTH')).toBe(
      ytLeaderboardSig(many.map((r) => ({ ...r })), 'MONTH'),
    );
  });
});
