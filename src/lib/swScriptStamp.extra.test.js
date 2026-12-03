// src/lib/swScriptStamp.extra.test.js
// stampSwScript の境界値・異常系テスト(合成データのみ)
import { describe, it, expect } from 'vitest';
import { stampSwScript, SW_STAMP_PREFIX } from './swScriptStamp.js';

const PREFIX = '// nls-sw-fingerprint: ';

function countStampLines(s) {
  return s.split('\n').filter((l) => l.replace(/\r$/, '').startsWith(PREFIX)).length;
}

describe('SW_STAMP_PREFIX', () => {
  it('接頭辞は固定文字列である', () => {
    expect(SW_STAMP_PREFIX).toBe('// nls-sw-fingerprint: ');
  });
});

describe('指紋が空になる場合は本文をそのまま返す', () => {
  const src = 'syntheticCode();';

  it('空文字の指紋では変更しない', () => {
    expect(stampSwScript(src, '')).toBe(src);
  });

  it('null の指紋では変更しない', () => {
    expect(stampSwScript(src, null)).toBe(src);
  });

  it('undefined の指紋では変更しない', () => {
    expect(stampSwScript(src, undefined)).toBe(src);
  });

  it('空白だけの指紋では変更しない', () => {
    expect(stampSwScript(src, '   ')).toBe(src);
    expect(stampSwScript(src, '\t\n ')).toBe(src);
  });

  it('記号だけの指紋では元の文字列のまま返す', () => {
    expect(stampSwScript(src, '!!!---___...')).toBe(src);
    expect(stampSwScript(src, '@#$%^&*()_+-=[]{};:,.<>?/')).toBe(src);
    expect(stampSwScript(src, '-')).toBe(src);
    expect(stampSwScript(src, '_')).toBe(src);
  });

  it('日本語だけの指紋では変更しない(英数字以外は除去される)', () => {
    expect(stampSwScript(src, 'あいうえお')).toBe(src);
    expect(stampSwScript(src, '合成指紋')).toBe(src);
    expect(stampSwScript(src, '　')).toBe(src);
  });

  it('全角英数字だけの指紋では変更しない(ASCII英数字ではない)', () => {
    expect(stampSwScript(src, 'ＡＢＣａｂｃ１２３')).toBe(src);
    expect(stampSwScript(src, 'ＦＰ０１')).toBe(src);
  });

  it('絵文字だけの指紋では変更しない', () => {
    expect(stampSwScript(src, '🍣🍺✨')).toBe(src);
    expect(stampSwScript(src, '🧪🔬')).toBe(src);
  });

  it('数値の 0 は falsy なので指紋なしとして扱う', () => {
    expect(stampSwScript(src, 0)).toBe(src);
  });

  it('指紋が空のときは既存の指紋行も置き換えない', () => {
    const stamped = '// nls-sw-fingerprint: old123\nsyntheticCode();';
    expect(stampSwScript(stamped, '')).toBe(stamped);
    expect(stampSwScript(stamped, '!!!')).toBe(stamped);
    expect(stampSwScript(stamped, null)).toBe(stamped);
  });

  it('指紋が空で本文も空なら空文字を返す', () => {
    expect(stampSwScript('', '')).toBe('');
    expect(stampSwScript(null, '')).toBe('');
    expect(stampSwScript(undefined, null)).toBe('');
    expect(stampSwScript(null, undefined)).toBe('');
    expect(stampSwScript('', '!!!')).toBe('');
  });
});

describe('指紋の正規化(英数字以外を取り除く)', () => {
  it('ハイフン・アンダースコア・ドット・空白を取り除く', () => {
    expect(stampSwScript('code();', 'ab-cd_ef.gh ij')).toBe(
      '// nls-sw-fingerprint: abcdefghij\ncode();',
    );
  });

  it('記号が混ざっても英数字だけを順序そのままに残す', () => {
    expect(stampSwScript('code();', '!a@1#b$2%c^3&')).toBe(
      '// nls-sw-fingerprint: a1b2c3\ncode();',
    );
  });

  it('大文字は小文字化されずそのまま残る', () => {
    expect(stampSwScript('code();', 'AbC9xY')).toBe(
      '// nls-sw-fingerprint: AbC9xY\ncode();',
    );
    expect(stampSwScript('code();', 'ABCDEF')).toBe(
      '// nls-sw-fingerprint: ABCDEF\ncode();',
    );
  });

  it('全角文字が混ざると全角部分だけが取り除かれる', () => {
    expect(stampSwScript('code();', 'aＡbＢ1１')).toBe(
      '// nls-sw-fingerprint: ab1\ncode();',
    );
    expect(stampSwScript('code();', 'ｆp０1')).toBe(
      '// nls-sw-fingerprint: p1\ncode();',
    );
  });

  it('絵文字が混ざると絵文字だけが取り除かれる', () => {
    expect(stampSwScript('code();', 'a🍣b✨c')).toBe(
      '// nls-sw-fingerprint: abc\ncode();',
    );
    expect(stampSwScript('code();', '🧪ab12🧪')).toBe(
      '// nls-sw-fingerprint: ab12\ncode();',
    );
  });

  it('文字列の "0" は有効な指紋として刻む', () => {
    expect(stampSwScript('code();', '0')).toBe(
      '// nls-sw-fingerprint: 0\ncode();',
    );
  });

  it('数値の指紋は文字列化して刻む', () => {
    expect(stampSwScript('code();', 12345)).toBe(
      '// nls-sw-fingerprint: 12345\ncode();',
    );
  });
});

describe('指紋の長さ(16文字で切る)', () => {
  it('15文字はそのまま使う', () => {
    expect(stampSwScript('code();', '1234567890abcde')).toBe(
      '// nls-sw-fingerprint: 1234567890abcde\ncode();',
    );
  });

  it('ちょうど16文字はそのまま使う', () => {
    expect(stampSwScript('code();', '1234567890abcdef')).toBe(
      '// nls-sw-fingerprint: 1234567890abcdef\ncode();',
    );
  });

  it('17文字は16文字に切る', () => {
    expect(stampSwScript('code();', '1234567890abcdefg')).toBe(
      '// nls-sw-fingerprint: 1234567890abcdef\ncode();',
    );
    expect(stampSwScript('code();', 'abcdefghijklmnopq')).toBe(
      '// nls-sw-fingerprint: abcdefghijklmnop\ncode();',
    );
  });

  it('除去してから切る(記号は長さに数えない)', () => {
    expect(stampSwScript('code();', 'ab-cd-ef-gh-ij-kl-mn-op-qr')).toBe(
      '// nls-sw-fingerprint: abcdefghijklmnop\ncode();',
    );
  });

  it('巨大な指紋でも16文字に切る', () => {
    expect(stampSwScript('code();', 'z'.repeat(10000))).toBe(
      `// nls-sw-fingerprint: ${'z'.repeat(16)}\ncode();`,
    );
    expect(stampSwScript('code();', 'a1'.repeat(5000))).toBe(
      '// nls-sw-fingerprint: a1a1a1a1a1a1a1a1\ncode();',
    );
  });
});

describe('本文が空・null・undefined の場合', () => {
  const onlyLine = '// nls-sw-fingerprint: abc123\n';

  it('空文字の本文には指紋行と改行だけを返す', () => {
    expect(stampSwScript('', 'abc123')).toBe(onlyLine);
  });

  it('null の本文は空文字として扱う', () => {
    expect(stampSwScript(null, 'abc123')).toBe(onlyLine);
  });

  it('undefined の本文は空文字として扱う', () => {
    expect(stampSwScript(undefined, 'abc123')).toBe(onlyLine);
  });
});

describe('先頭コメント(/** … */)の直後に入れる場合', () => {
  it('/** … */ で始まると直後に1行入れる', () => {
    expect(stampSwScript('/** header */\ncode();', 'fp01')).toBe(
      '/** header */\n// nls-sw-fingerprint: fp01\ncode();',
    );
  });

  it('複数行の /** … */ でも閉じ括弧の直後に入れる', () => {
    const src = '/**\n * synthetic\n * comment\n */\ncode();';
    expect(stampSwScript(src, 'fp01')).toBe(
      '/**\n * synthetic\n * comment\n */\n// nls-sw-fingerprint: fp01\ncode();',
    );
  });

  it('閉じ括弧の直後に改行が無ければ、行は後続にそのまま続く(前に入る改行は1つだけ)', () => {
    expect(stampSwScript('/** header */code();', 'fp01')).toBe(
      '/** header */\n// nls-sw-fingerprint: fp01code();',
    );
  });

  it('本文が /** … */ だけなら末尾に改行と指紋行が付く', () => {
    expect(stampSwScript('/** header */', 'fp01')).toBe(
      '/** header */\n// nls-sw-fingerprint: fp01',
    );
    expect(stampSwScript('/**/', 'fp01')).toBe(
      '/**/\n// nls-sw-fingerprint: fp01',
    );
    expect(stampSwScript('/***/', 'fp01')).toBe(
      '/***/\n// nls-sw-fingerprint: fp01',
    );
  });

  it('コメント内に * があっても最初の */ を終端とする', () => {
    expect(stampSwScript('/** a * b */ code();', 'fp01')).toBe(
      '/** a * b */\n// nls-sw-fingerprint: fp01 code();',
    );
  });

  it('コメント内に全角文字や絵文字があっても本文は変えず直後に入れる', () => {
    expect(stampSwScript('/** 合成説明🍣 */\ncode();', 'fp01')).toBe(
      '/** 合成説明🍣 */\n// nls-sw-fingerprint: fp01\ncode();',
    );
  });
});

describe('先頭に入れる場合', () => {
  it('/** で始まらなければ先頭に入れる', () => {
    expect(stampSwScript('code();', 'fp01')).toBe(
      '// nls-sw-fingerprint: fp01\ncode();',
    );
  });

  it('/*(星1つ)で始まる場合は先頭に入れる', () => {
    expect(stampSwScript('/* single */\ncode();', 'fp01')).toBe(
      '// nls-sw-fingerprint: fp01\n/* single */\ncode();',
    );
  });

  it('行コメントが先頭にある場合はその前にいれる', () => {
    expect(stampSwScript('// note\n/** doc */\ncode();', 'fp01')).toBe(
      '// nls-sw-fingerprint: fp01\n// note\n/** doc */\ncode();',
    );
  });

  it('先頭に空白や改行がある場合は /** 始まりとみなさず先頭に入れる', () => {
    expect(stampSwScript(' /** doc */\ncode();', 'fp01')).toBe(
      '// nls-sw-fingerprint: fp01\n /** doc */\ncode();',
    );
    expect(stampSwScript('\n/** doc */\ncode();', 'fp01')).toBe(
      '// nls-sw-fingerprint: fp01\n\n/** doc */\ncode();',
    );
  });

  it('途中に */ があっても /** 始まりでなければ先頭に入れる', () => {
    expect(stampSwScript('a */ b', 'fp01')).toBe(
      '// nls-sw-fingerprint: fp01\na */ b',
    );
  });

  it('空白だけの本文でも先頭に入れ、元の空白は保持する', () => {
    expect(stampSwScript('   ', 'fp01')).toBe(
      '// nls-sw-fingerprint: fp01\n   ',
    );
    expect(stampSwScript('\n\n', 'fp01')).toBe(
      '// nls-sw-fingerprint: fp01\n\n\n',
    );
  });

  it('全角文字・絵文字を含む本文はそのまま保持して先頭に入れる', () => {
    expect(stampSwScript('全角テスト🍣\ncode();', 'fp01')).toBe(
      '// nls-sw-fingerprint: fp01\n全角テスト🍣\ncode();',
    );
  });

  it('巨大な本文でも先頭に入れる', () => {
    const big = 'x'.repeat(20000);
    const out = stampSwScript(big, 'abc123');
    expect(out).toBe(`// nls-sw-fingerprint: abc123\n${big}`);
    expect(out.length).toBe(big.length + '// nls-sw-fingerprint: abc123\n'.length);
  });
});

describe('/** はあるが */ が無い場合', () => {
  it('閉じていない先頭コメントは先頭挿入として扱う', () => {
    expect(stampSwScript('/** unclosed\ncode();', 'fp01')).toBe(
      '// nls-sw-fingerprint: fp01\n/** unclosed\ncode();',
    );
  });

  it('/** だけの本文も先頭挿入として扱う', () => {
    expect(stampSwScript('/**', 'fp01')).toBe(
      '// nls-sw-fingerprint: fp01\n/**',
    );
    expect(stampSwScript('/** unclosed comment', 'fp01')).toBe(
      '// nls-sw-fingerprint: fp01\n/** unclosed comment',
    );
  });
});

describe('すでに指紋の行がある場合は置き換える', () => {
  it('先頭の既存行を新しい指紋で置き換える', () => {
    expect(
      stampSwScript('// nls-sw-fingerprint: old999\ncode();', 'new111'),
    ).toBe('// nls-sw-fingerprint: new111\ncode();');
  });

  it('途中にある既存行を置き換え、前後は変えない', () => {
    expect(
      stampSwScript('foo();\n// nls-sw-fingerprint: old999\nbar();', 'new111'),
    ).toBe('foo();\n// nls-sw-fingerprint: new111\nbar();');
  });

  it('末尾にある既存行(末尾改行なし)を置き換える', () => {
    expect(
      stampSwScript('code();\n// nls-sw-fingerprint: old999', 'new111'),
    ).toBe('code();\n// nls-sw-fingerprint: new111');
  });

  it('/** … */ より前に既存行があれば挿入せず置き換える', () => {
    expect(
      stampSwScript('// nls-sw-fingerprint: old999\n/** doc */\ncode();', 'new111'),
    ).toBe('// nls-sw-fingerprint: new111\n/** doc */\ncode();');
  });

  it('/** … */ の直後にある既存行を置き換える(行は増えない)', () => {
    const src = '/** doc */\n// nls-sw-fingerprint: old999\ncode();';
    const out = stampSwScript(src, 'new111');
    expect(out).toBe('/** doc */\n// nls-sw-fingerprint: new111\ncode();');
    expect(countStampLines(out)).toBe(1);
  });

  it('既存行の指紋が大文字でも置き換える(照合は大文字小文字を区別しない)', () => {
    expect(
      stampSwScript('// nls-sw-fingerprint: ABC123\ncode();', 'xyz789'),
    ).toBe('// nls-sw-fingerprint: xyz789\ncode();');
  });

  it('既存行の指紋部分が空(末尾スペースのみ)でも置き換える', () => {
    expect(
      stampSwScript('// nls-sw-fingerprint: \ncode();', 'abc123'),
    ).toBe('// nls-sw-fingerprint: abc123\ncode();');
  });

  it('既存行が複数ある場合は最初の1行だけを置き換える', () => {
    const src =
      '// nls-sw-fingerprint: aaa111\n// nls-sw-fingerprint: bbb222\ncode();';
    expect(stampSwScript(src, 'ccc333')).toBe(
      '// nls-sw-fingerprint: ccc333\n// nls-sw-fingerprint: bbb222\ncode();',
    );
  });

  it('ハイフンを含む既存行は正規の指紋行とみなさず、先頭に新しい行を足す', () => {
    const src = '// nls-sw-fingerprint: old-999\ncode();';
    expect(stampSwScript(src, 'new111')).toBe(
      '// nls-sw-fingerprint: new111\n// nls-sw-fingerprint: old-999\ncode();',
    );
  });

  it('同じ指紋なら元と同じ文字列を返す(冪等)', () => {
    const stamped = '// nls-sw-fingerprint: abc123\ncode();';
    expect(stampSwScript(stamped, 'abc123')).toBe(stamped);

    const withHeader = '/** doc */\n// nls-sw-fingerprint: abc123\ncode();';
    expect(stampSwScript(withHeader, 'abc123')).toBe(withHeader);
  });

  it('正規化後の指紋が同じなら冪等(記号付きで刻み直しても同じ)', () => {
    const stamped = '// nls-sw-fingerprint: abc123\ncode();';
    expect(stampSwScript(stamped, 'abc-123')).toBe(stamped);
    expect(stampSwScript(stamped, ' abc123 ')).toBe(stamped);
  });

  it('2回刻んでも行は増えない', () => {
    const src = '/** doc */\ncode();';
    const once = stampSwScript(src, 'aaa111');
    const twice = stampSwScript(once, 'aaa111');
    expect(twice).toBe(once);
    expect(countStampLines(twice)).toBe(1);

    const changed = stampSwScript(once, 'bbb222');
    expect(changed).toBe(stampSwScript(src, 'bbb222'));
    expect(countStampLines(changed)).toBe(1);
  });

  it('コメント無し本文に2回刻んでも行は増えない', () => {
    const once = stampSwScript('code();', 'aaa111');
    expect(stampSwScript(once, 'bbb222')).toBe(
      '// nls-sw-fingerprint: bbb222\ncode();',
    );
    expect(countStampLines(stampSwScript(once, 'bbb222'))).toBe(1);
  });
});

describe('改行が CRLF の場合', () => {
  it('ヘッダコメント直後への挿入で、挿入改行は LF で既存の CRLF は保持する', () => {
    const src = '/** head */\r\ncode();\r\n';
    expect(stampSwScript(src, 'abc123')).toBe(
      '/** head */\n// nls-sw-fingerprint: abc123\r\ncode();\r\n',
    );
  });

  it('先頭挿入で既存の CRLF は保持する', () => {
    const src = 'one\r\ntwo\r\n';
    expect(stampSwScript(src, 'abc123')).toBe(
      '// nls-sw-fingerprint: abc123\none\r\ntwo\r\n',
    );
  });

  it('CRLF 本文の既存行を置き換えても CRLF は保持する', () => {
    const src = '// nls-sw-fingerprint: old123\r\ncode();\r\n';
    expect(stampSwScript(src, 'new456')).toBe(
      '// nls-sw-fingerprint: new456\r\ncode();\r\n',
    );
  });

  it('CRLF でも同じ指紋なら冪等である', () => {
    const src = '/** head */\r\ncode();\r\n';
    const once = stampSwScript(src, 'abc123');
    expect(stampSwScript(once, 'abc123')).toBe(once);
    expect(countStampLines(once)).toBe(1);
  });

  it('LF と CRLF が混在しても既存の改行は変えない', () => {
    const src = 'one\ntwo\r\nthree\n';
    expect(stampSwScript(src, 'abc123')).toBe(
      '// nls-sw-fingerprint: abc123\none\ntwo\r\nthree\n',
    );
  });
});