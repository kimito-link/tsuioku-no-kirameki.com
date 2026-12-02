import { describe, it, expect } from 'vitest';
import { maskLabelForShare } from './privacyDisplay.js';

describe('maskLabelForShare (extra) — null / undefined / 異常な型', () => {
  it('null / undefined / 0 / false / NaN は空文字になる', () => {
    expect(maskLabelForShare(null)).toBe('');
    expect(maskLabelForShare(undefined)).toBe('');
    expect(maskLabelForShare()).toBe('');
    expect(maskLabelForShare(0)).toBe('');
    expect(maskLabelForShare(false)).toBe('');
    expect(maskLabelForShare(NaN)).toBe('');
  });

  it('数値は文字列化されてから長さで判定される', () => {
    expect(maskLabelForShare(1)).toBe('••');
    expect(maskLabelForShare(12)).toBe('••');
    expect(maskLabelForShare(123)).toBe('1•••');
    expect(maskLabelForShare(12345)).toBe('1•••');
    expect(maskLabelForShare(123456)).toBe('12•••56');
    expect(maskLabelForShare(1000000)).toBe('10•••00');
    expect(maskLabelForShare(-1)).toBe('••');
    expect(maskLabelForShare(-1234)).toBe('-•••');
  });

  it('真偽値・配列・オブジェクトは String 化された結果で判定される', () => {
    expect(maskLabelForShare(true)).toBe('t•••');
    expect(maskLabelForShare([])).toBe('');
    expect(maskLabelForShare(['a'])).toBe('••');
    expect(maskLabelForShare(['ab', 'cd'])).toBe('a•••');
    expect(maskLabelForShare({})).toBe('[o•••t]');
  });
});

describe('maskLabelForShare (extra) — 空文字・空白・trim', () => {
  it('空白だけの文字列は trim されて空文字になる', () => {
    expect(maskLabelForShare(' ')).toBe('');
    expect(maskLabelForShare('   ')).toBe('');
    expect(maskLabelForShare('\t')).toBe('');
    expect(maskLabelForShare('\n\r\n')).toBe('');
    expect(maskLabelForShare(' \t\n ')).toBe('');
    expect(maskLabelForShare('　')).toBe('');
    expect(maskLabelForShare('　　')).toBe('');
  });

  it('前後の空白は長さに数えられない', () => {
    expect(maskLabelForShare('  ab  ')).toBe('••');
    expect(maskLabelForShare('  abc  ')).toBe('a•••');
    expect(maskLabelForShare('  abcdef  ')).toBe('ab•••ef');
    expect(maskLabelForShare('\t\n xyz \n')).toBe('x•••');
    expect(maskLabelForShare('　あいうえおか　')).toBe('あい•••おか');
  });

  it('前後の空白を除いて「—」1文字ならそのまま', () => {
    expect(maskLabelForShare(' — ')).toBe('—');
    expect(maskLabelForShare('  —')).toBe('—');
    expect(maskLabelForShare('—  ')).toBe('—');
  });

  it('中の空白は長さに数えられる', () => {
    expect(maskLabelForShare('a b')).toBe('a•••');
    expect(maskLabelForShare('ab cd')).toBe('a•••');
    expect(maskLabelForShare('ab cde')).toBe('ab•••de');
    expect(maskLabelForShare(' a b c ')).toBe('a•••');
  });
});

describe('maskLabelForShare (extra) — 長さの境界値', () => {
  it('長さ 1 / 2 は伏せ字のみ', () => {
    expect(maskLabelForShare('a')).toBe('••');
    expect(maskLabelForShare('z')).toBe('••');
    expect(maskLabelForShare('xy')).toBe('••');
    expect(maskLabelForShare('99')).toBe('••');
  });

  it('長さ 3 / 4 / 5 は先頭1文字だけ残る', () => {
    expect(maskLabelForShare('xyz')).toBe('x•••');
    expect(maskLabelForShare('wxyz')).toBe('w•••');
    expect(maskLabelForShare('vwxyz')).toBe('v•••');
  });

  it('長さ 6 から先頭2＋末尾2になる', () => {
    expect(maskLabelForShare('vwxyz1')).toBe('vw•••z1');
    expect(maskLabelForShare('abcdefg')).toBe('ab•••fg');
    expect(maskLabelForShare('abcdefgh')).toBe('ab•••gh');
  });

  it('ダッシュは完全一致の「—」だけがそのまま', () => {
    expect(maskLabelForShare('——')).toBe('••');
    expect(maskLabelForShare('———')).toBe('—•••');
    expect(maskLabelForShare('—ab')).toBe('—•••');
    expect(maskLabelForShare('ab—')).toBe('a•••');
    expect(maskLabelForShare('-')).toBe('••');
    expect(maskLabelForShare('--')).toBe('••');
    expect(maskLabelForShare('----')).toBe('-•••');
    expect(maskLabelForShare('------')).toBe('--•••--');
  });
});

describe('maskLabelForShare (extra) — 全角文字', () => {
  it('ひらがなは1文字ずつ数えられる', () => {
    expect(maskLabelForShare('あ')).toBe('••');
    expect(maskLabelForShare('あい')).toBe('••');
    expect(maskLabelForShare('あいう')).toBe('あ•••');
    expect(maskLabelForShare('あいうえ')).toBe('あ•••');
    expect(maskLabelForShare('あいうえお')).toBe('あ•••');
    expect(maskLabelForShare('あいうえおか')).toBe('あい•••おか');
  });

  it('漢字・カタカナ・全角英字も同じ規則', () => {
    expect(maskLabelForShare('漢字')).toBe('••');
    expect(maskLabelForShare('漢字テスト文字列')).toBe('漢字•••字列');
    expect(maskLabelForShare('テスト')).toBe('テ•••');
    expect(maskLabelForShare('Ａ')).toBe('••');
    expect(maskLabelForShare('ＡＢＣ')).toBe('Ａ•••');
    expect(maskLabelForShare('ＡＢＣＤＥ')).toBe('Ａ•••');
    expect(maskLabelForShare('ＡＢＣＤＥＦ')).toBe('ＡＢ•••ＥＦ');
  });

  it('半角と全角の混在', () => {
    expect(maskLabelForShare('aあい')).toBe('a•••');
    expect(maskLabelForShare('aあいうえ')).toBe('a•••');
    expect(maskLabelForShare('aあいうえお')).toBe('aあ•••えお');
  });
});

describe('maskLabelForShare (extra) — 絵文字・サロゲートペア', () => {
  it('絵文字1つは長さ2として数えられ伏せ字のみになる', () => {
    expect(maskLabelForShare('😀')).toBe('••');
    expect(maskLabelForShare('🔥')).toBe('••');
  });

  it('絵文字＋英字で長さ3〜5のときは先頭のコード単位だけが残る', () => {
    expect(maskLabelForShare('a😀b')).toBe('a•••');
    expect(maskLabelForShare('😀a')).toBe('\uD83D•••');
    expect(maskLabelForShare('😀😀')).toBe('\uD83D•••');
  });

  it('長さ6以上では先頭2＋末尾2のコード単位が残る', () => {
    expect(maskLabelForShare('😀😀😀')).toBe('😀•••😀');
    expect(maskLabelForShare('ab😀cd')).toBe('ab•••cd');
    expect(maskLabelForShare('😀abcde')).toBe('😀•••de');
    expect(maskLabelForShare('👨‍👩‍👧')).toBe('👨•••👧');
  });

  it('結合文字は分解されたまま数えられる', () => {
    expect(maskLabelForShare('é')).toBe('••');
    expect(maskLabelForShare('éx')).toBe('e•••');
  });
});

describe('maskLabelForShare (extra) — 巨大な値', () => {
  it('とても長い文字列でも先頭2＋末尾2だけが残る', () => {
    expect(maskLabelForShare('a'.repeat(1000))).toBe('aa•••aa');
    expect(maskLabelForShare('a'.repeat(10000))).toBe('aa•••aa');
    expect(maskLabelForShare('あ'.repeat(100))).toBe('ああ•••ああ');
    expect(maskLabelForShare('abcdefghij'.repeat(10))).toBe('ab•••ij');
    expect(maskLabelForShare('1234567890'.repeat(10))).toBe('12•••90');
  });

  it('巨大な数値も文字列化された長さで判定される', () => {
    expect(maskLabelForShare(1234567890)).toBe('12•••90');
  });
});
