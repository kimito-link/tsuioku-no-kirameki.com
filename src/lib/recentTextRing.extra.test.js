import { describe, it, expect } from 'vitest';
import {
  RECENT_TEXT_KEEP,
  pushRecentText,
  mergeRecentTexts,
  formatRecentTexts,
} from './recentTextRing.js';

describe('RECENT_TEXT_KEEP', () => {
  it('既定の保持件数は 5 である', () => {
    expect(RECENT_TEXT_KEEP).toBe(5);
  });
});

describe('pushRecentText', () => {
  it('新しい本文を先頭に足す', () => {
    expect(pushRecentText(['b', 'a'], 'c')).toEqual(['c', 'b', 'a']);
    expect(pushRecentText([], 'a')).toEqual(['a']);
    expect(pushRecentText(null, 'a')).toEqual(['a']);
    expect(pushRecentText(undefined, 'a')).toEqual(['a']);
  });

  it('text の空白の並び（改行・タブ含む）を半角スペース1つにして trim する', () => {
    expect(pushRecentText(['b', '', 3, 'a'], '  c\n d ', 2)).toEqual(['c d', 'b']);
    expect(pushRecentText([], '\t a \r\n\t b \t')).toEqual(['a b']);
    expect(pushRecentText([], 'a　　b')).toEqual(['a b']);
    expect(pushRecentText([], '　a　')).toEqual(['a']);
  });

  it('空になる text は足さず、既存リストを cap で切っただけを返す', () => {
    expect(pushRecentText(null, '')).toEqual([]);
    expect(pushRecentText(undefined, undefined)).toEqual([]);
    expect(pushRecentText(['a', 'b'], '')).toEqual(['a', 'b']);
    expect(pushRecentText(['a', 'b'], '   \n\t  ')).toEqual(['a', 'b']);
    expect(pushRecentText(['a', 'b', 'c'], null, 2)).toEqual(['a', 'b']);
    expect(pushRecentText(['a', 'b', 'c'], undefined, 1)).toEqual(['a']);
  });

  it('list が配列でなければ空リストとして扱う', () => {
    expect(pushRecentText('a', 'b')).toEqual(['b']);
    expect(pushRecentText(123, 'b')).toEqual(['b']);
    expect(pushRecentText({}, 'b')).toEqual(['b']);
    expect(pushRecentText(true, 'b')).toEqual(['b']);
  });

  it('list の要素は文字列でないものと空文字を捨てる（正規化はしない）', () => {
    expect(pushRecentText(['b', '', 3, null, undefined, false, 'a'], 'c', 10)).toEqual([
      'c',
      'b',
      'a',
    ]);
    // 空白だけの文字列は truthy なので prev には残る
    expect(pushRecentText([' ', 'a'], 'b')).toEqual(['b', ' ', 'a']);
    // prev の要素は trim / 空白正規化されない
    expect(pushRecentText(['  a  '], 'b')).toEqual(['b', '  a  ']);
  });

  it('直前（先頭）とまったく同じ本文は足さない', () => {
    expect(pushRecentText(['x'], ' x ')).toEqual(['x']);
    expect(pushRecentText(['a', 'b'], 'a')).toEqual(['a', 'b']);
    // 同一判定は正規化後の新本文と、保存済み先頭の生文字列。空白が違うと別本文
    expect(pushRecentText(['a  b'], 'a b')).toEqual(['a b', 'a  b']);
  });

  it('2件目以降と同じ本文なら足す', () => {
    expect(pushRecentText(['a', 'b'], 'b')).toEqual(['b', 'a', 'b']);
    expect(pushRecentText(['a', 'b', 'c'], 'c')).toEqual(['c', 'a', 'b', 'c']);
  });

  it('text は String(text ?? "") で文字列化される', () => {
    expect(pushRecentText([], 123)).toEqual(['123']);
    expect(pushRecentText([], 0)).toEqual(['0']);
    expect(pushRecentText([], false)).toEqual(['false']);
    expect(pushRecentText([], true)).toEqual(['true']);
  });

  it('keep が 0・NaN・未指定・null のときは RECENT_TEXT_KEEP(5) 扱いになる', () => {
    const list = ['a', 'b', 'c', 'd', 'e', 'f'];
    expect(pushRecentText(['a', 'b'], 'c', 0)).toEqual(['c', 'a', 'b']);
    expect(pushRecentText(list, 'z', 0)).toEqual(['z', 'a', 'b', 'c', 'd']);
    expect(pushRecentText(list, 'z', NaN)).toEqual(['z', 'a', 'b', 'c', 'd']);
    expect(pushRecentText(list, 'z')).toEqual(['z', 'a', 'b', 'c', 'd']);
    expect(pushRecentText(list, 'z', undefined)).toEqual(['z', 'a', 'b', 'c', 'd']);
    expect(pushRecentText(list, 'z', null)).toEqual(['z', 'a', 'b', 'c', 'd']);
    expect(pushRecentText(list, 'z', '')).toEqual(['z', 'a', 'b', 'c', 'd']);
  });

  it('keep は Number→floor され、最低1になる', () => {
    expect(pushRecentText(['a', 'b', 'c'], 'z', 2)).toEqual(['z', 'a']);
    expect(pushRecentText(['a', 'b', 'c'], 'z', 2.9)).toEqual(['z', 'a']);
    expect(pushRecentText(['a', 'b', 'c'], 'z', '2')).toEqual(['z', 'a']);
    expect(pushRecentText(['a', 'b', 'c'], 'z', -3)).toEqual(['z']);
    expect(pushRecentText(['a', 'b', 'c'], 'z', 0.5)).toEqual(['z']);
    expect(pushRecentText(['a', 'b'], 'z', 1)).toEqual(['z']);
  });

  it('keep が巨大なら全件残る', () => {
    expect(pushRecentText(['a', 'b'], 'c', 1000)).toEqual(['c', 'a', 'b']);
    expect(pushRecentText(['a', 'b'], 'c', Infinity)).toEqual(['c', 'a', 'b']);
  });

  it('全角文字と絵文字はそのまま保持される', () => {
    expect(pushRecentText(['あいう'], 'かきく')).toEqual(['かきく', 'あいう']);
    expect(pushRecentText(['😀'], '😀😀')).toEqual(['😀😀', '😀']);
    expect(pushRecentText([], 'ＡＢＣ　１２３')).toEqual(['ＡＢＣ １２３']);
  });

  it('巨大な text でもそのまま足される', () => {
    const big = 'a'.repeat(10000);
    expect(pushRecentText([], big)).toEqual([big]);
    expect(pushRecentText([], `  ${'b '.repeat(5000)}`)).toEqual([
      Array(5000).fill('b').join(' '),
    ]);
  });

  it('入力配列を破壊せず、新しい配列を返す', () => {
    const list = ['a', 'b'];
    const out = pushRecentText(list, 'c');
    expect(list).toEqual(['a', 'b']);
    expect(out).not.toBe(list);
    const out2 = pushRecentText(list, '');
    expect(out2).toEqual(['a', 'b']);
    expect(out2).not.toBe(list);
  });
});

describe('mergeRecentTexts', () => {
  it('newer の後ろに older を続け、境目の同一本文を畳んで cap で切る', () => {
    expect(mergeRecentTexts(['a', 'b'], ['b', 'c', 'd'], 3)).toEqual(['a', 'b', 'c']);
    expect(mergeRecentTexts(['a', 'b'], ['c', 'd'])).toEqual(['a', 'b', 'c', 'd']);
    expect(mergeRecentTexts([], [])).toEqual([]);
  });

  it('各要素を空白正規化し、空を捨てる', () => {
    expect(mergeRecentTexts(['  a\n b ', '', '   '], ['\tc\t', null, undefined])).toEqual([
      'a b',
      'c',
    ]);
    expect(mergeRecentTexts(['a　　b'], [])).toEqual(['a b']);
  });

  it('連続する同一本文だけを畳み、離れた同一本文は残す', () => {
    expect(mergeRecentTexts(['a', 'a', 'b', 'b'], ['b', 'c'])).toEqual(['a', 'b', 'c']);
    expect(mergeRecentTexts(['a', 'b'], ['a', 'b'])).toEqual(['a', 'b', 'a', 'b']);
    expect(mergeRecentTexts(['a'], ['a', 'a', 'b'])).toEqual(['a', 'b']);
  });

  it('配列でない側は無視する', () => {
    expect(mergeRecentTexts(null, ['a'])).toEqual(['a']);
    expect(mergeRecentTexts(['a'], undefined)).toEqual(['a']);
    expect(mergeRecentTexts(null, null)).toEqual([]);
    expect(mergeRecentTexts('a', 'b')).toEqual([]);
    expect(mergeRecentTexts(123, {})).toEqual([]);
  });

  it('要素は String(raw ?? "") で文字列化される（数値なども残る）', () => {
    expect(mergeRecentTexts([123, 0, false], [true])).toEqual(['123', '0', 'false', 'true']);
    expect(mergeRecentTexts([null, undefined, ''], [])).toEqual([]);
  });

  it('keep が 0・NaN・未指定は 5 扱い、負数は最低1、小数は floor される', () => {
    const newer = ['a', 'b', 'c'];
    const older = ['d', 'e', 'f', 'g'];
    expect(mergeRecentTexts(newer, older, 0)).toEqual(['a', 'b', 'c', 'd', 'e']);
    expect(mergeRecentTexts(newer, older, NaN)).toEqual(['a', 'b', 'c', 'd', 'e']);
    expect(mergeRecentTexts(newer, older)).toEqual(['a', 'b', 'c', 'd', 'e']);
    expect(mergeRecentTexts(newer, older, -2)).toEqual(['a']);
    expect(mergeRecentTexts(newer, older, 2.9)).toEqual(['a', 'b']);
    expect(mergeRecentTexts(newer, older, '3')).toEqual(['a', 'b', 'c']);
    expect(mergeRecentTexts(newer, older, 1000)).toEqual(['a', 'b', 'c', 'd', 'e', 'f', 'g']);
    expect(mergeRecentTexts(newer, older, Infinity)).toEqual(['a', 'b', 'c', 'd', 'e', 'f', 'g']);
  });

  it('cap に達したら older の途中でも打ち切る', () => {
    expect(mergeRecentTexts(['a'], ['b', 'c', 'd'], 2)).toEqual(['a', 'b']);
    expect(mergeRecentTexts(['a', 'b', 'c'], ['d'], 2)).toEqual(['a', 'b']);
  });

  it('全角文字と絵文字をそのまま扱い、同一判定も本文で行う', () => {
    expect(mergeRecentTexts(['あいう', '😀'], ['😀', 'かきく'])).toEqual(['あいう', '😀', 'かきく']);
    expect(mergeRecentTexts(['ＡＢ'], ['ＡＢ', 'Ｃ'])).toEqual(['ＡＢ', 'Ｃ']);
  });

  it('巨大な入力でも cap までで止まる', () => {
    const big = Array.from({ length: 1000 }, (_, i) => `t${i}`);
    expect(mergeRecentTexts(big, big, 5)).toEqual(['t0', 't1', 't2', 't3', 't4']);
    const longText = 'x'.repeat(10000);
    expect(mergeRecentTexts([longText], [])).toEqual([longText]);
  });

  it('入力配列を破壊しない', () => {
    const newer = ['a', 'b'];
    const older = ['b', 'c'];
    const out = mergeRecentTexts(newer, older);
    expect(newer).toEqual(['a', 'b']);
    expect(older).toEqual(['b', 'c']);
    expect(out).not.toBe(newer);
    expect(out).not.toBe(older);
  });
});

describe('formatRecentTexts', () => {
  it('max 件まで出し、maxChars を超えた本文は先頭 + … にする。空は飛ばす', () => {
    expect(formatRecentTexts(['あいうえお', '', ' x '], { max: 2, maxChars: 3 })).toEqual([
      'あいう…',
      'x',
    ]);
    expect(formatRecentTexts(['abcdef'], { maxChars: 3 })).toEqual(['abc…']);
    expect(formatRecentTexts(['abc'], { maxChars: 3 })).toEqual(['abc']);
    expect(formatRecentTexts(['abcd'], { maxChars: 3 })).toEqual(['abc…']);
  });

  it('max が 0・未指定のときは 5 件扱いになる', () => {
    expect(formatRecentTexts(['a'], { max: 0 })).toEqual(['a']);
    expect(formatRecentTexts(['a', 'b', 'c', 'd', 'e', 'f'], { max: 0 })).toEqual([
      'a',
      'b',
      'c',
      'd',
      'e',
    ]);
    expect(formatRecentTexts(['a', 'b', 'c', 'd', 'e', 'f'])).toEqual(['a', 'b', 'c', 'd', 'e']);
    expect(formatRecentTexts(['a', 'b', 'c', 'd', 'e', 'f'], {})).toEqual(['a', 'b', 'c', 'd', 'e']);
    expect(formatRecentTexts(['a', 'b', 'c', 'd', 'e', 'f'], { max: NaN })).toEqual([
      'a',
      'b',
      'c',
      'd',
      'e',
    ]);
  });

  it('max は floor され、負数では 0 件になる', () => {
    expect(formatRecentTexts(['a', 'b', 'c'], { max: 2.9 })).toEqual(['a', 'b']);
    expect(formatRecentTexts(['a', 'b'], { max: '2' })).toEqual(['a', 'b']);
    expect(formatRecentTexts(['a', 'b'], { max: -1 })).toEqual([]);
    expect(formatRecentTexts(['a', 'b'], { max: -100 })).toEqual([]);
  });

  it('maxChars の既定は 60 で、0 のときも 60 扱い、負数は最低1、小数は floor される', () => {
    const s61 = 'a'.repeat(61);
    const s60 = 'a'.repeat(60);
    expect(formatRecentTexts([s61])).toEqual([`${s60}…`]);
    expect(formatRecentTexts([s60])).toEqual([s60]);
    expect(formatRecentTexts([s61], { maxChars: 0 })).toEqual([`${s60}…`]);
    expect(formatRecentTexts(['abc'], { maxChars: -5 })).toEqual(['a…']);
    expect(formatRecentTexts(['abc'], { maxChars: 2.9 })).toEqual(['ab…']);
    expect(formatRecentTexts(['abc'], { maxChars: '2' })).toEqual(['ab…']);
    expect(formatRecentTexts(['abc'], { maxChars: 1 })).toEqual(['a…']);
  });

  it('list が配列でなければ空配列を返し、空要素は件数に数えない', () => {
    expect(formatRecentTexts(null)).toEqual([]);
    expect(formatRecentTexts(undefined)).toEqual([]);
    expect(formatRecentTexts('a')).toEqual([]);
    expect(formatRecentTexts(123)).toEqual([]);
    expect(formatRecentTexts([])).toEqual([]);
    expect(formatRecentTexts(['', '   ', null, undefined, 'a', 'b'], { max: 2 })).toEqual([
      'a',
      'b',
    ]);
  });

  it('要素は空白正規化され、文字列でない要素も文字列化される', () => {
    expect(formatRecentTexts(['  a\n\tb  ', 123, 0, false])).toEqual(['a b', '123', '0', 'false']);
    expect(formatRecentTexts(['a　　b'])).toEqual(['a b']);
  });

  it('opts に null を渡すと TypeError、undefined なら既定で動く', () => {
    expect(() => formatRecentTexts(['a'], null)).toThrow(TypeError);
    expect(formatRecentTexts(['a'], undefined)).toEqual(['a']);
    expect(formatRecentTexts(['a'])).toEqual(['a']);
  });

  it('切り詰めは UTF-16 単位なのでサロゲートペアが割れる（現状の挙動）', () => {
    expect(formatRecentTexts(['😀😀'], { maxChars: 1 })).toEqual(['\uD83D…']);
    expect(formatRecentTexts(['😀😀'], { maxChars: 2 })).toEqual(['😀…']);
    expect(formatRecentTexts(['😀'], { maxChars: 2 })).toEqual(['😀']);
  });

  it('全角文字は1文字として数える', () => {
    expect(formatRecentTexts(['あいうえお'], { maxChars: 5 })).toEqual(['あいうえお']);
    expect(formatRecentTexts(['あいうえおか'], { maxChars: 5 })).toEqual(['あいうえお…']);
    expect(formatRecentTexts(['ＡＢＣＤ'], { maxChars: 2 })).toEqual(['ＡＢ…']);
  });

  it('巨大な値でも max / maxChars で制限される', () => {
    const big = 'a'.repeat(10000);
    expect(formatRecentTexts([big], { maxChars: 60 })).toEqual([`${'a'.repeat(60)}…`]);
    const many = Array.from({ length: 1000 }, (_, i) => `t${i}`);
    expect(formatRecentTexts(many, { max: 1000 })).toHaveLength(1000);
    expect(formatRecentTexts(many)).toHaveLength(5);
    expect(formatRecentTexts(many, { max: Infinity })).toHaveLength(1000);
  });

  it('入力配列を破壊せず、新しい配列を返す', () => {
    const list = ['abcdef', 'x'];
    const out = formatRecentTexts(list, { maxChars: 3 });
    expect(list).toEqual(['abcdef', 'x']);
    expect(out).toEqual(['abc…', 'x']);
    expect(out).not.toBe(list);
  });
});
