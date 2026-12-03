import { describe, it, expect } from 'vitest';
import { compactLaneAvatarUrl } from './compactLaneAvatarUrl.js';

describe('compactLaneAvatarUrl (extra) — null / undefined / 非文字列', () => {
  it('undefined / 引数なしは空文字になる', () => {
    expect(compactLaneAvatarUrl(undefined)).toBe('');
    expect(compactLaneAvatarUrl()).toBe('');
  });

  it('数値・真偽値は文字列化され、URL として解釈できなければそのまま返る', () => {
    expect(compactLaneAvatarUrl(0)).toBe('0');
    expect(compactLaneAvatarUrl(123)).toBe('123');
    expect(compactLaneAvatarUrl(-1)).toBe('-1');
    expect(compactLaneAvatarUrl(false)).toBe('false');
    expect(compactLaneAvatarUrl(true)).toBe('true');
    expect(compactLaneAvatarUrl(NaN)).toBe('NaN');
    expect(compactLaneAvatarUrl(Infinity)).toBe('Infinity');
  });

  it('配列は文字列化され、対象 URL になれば変換される', () => {
    expect(compactLaneAvatarUrl(['https://yt3.ggpht.com/dummy=s88'])).toBe(
      'https://yt3.ggpht.com/dummy=s40',
    );
    expect(compactLaneAvatarUrl([])).toBe('');
  });

  it('toString を持つオブジェクトは文字列化されてから判定される', () => {
    const obj = { toString: () => 'https://yt3.ggpht.com/dummy=s88' };
    expect(compactLaneAvatarUrl(obj)).toBe('https://yt3.ggpht.com/dummy=s40');
    expect(compactLaneAvatarUrl({})).toBe('[object Object]');
  });

  it('空白のみ・改行タブのみ・全角空白のみはそのまま返る', () => {
    expect(compactLaneAvatarUrl(' ')).toBe(' ');
    expect(compactLaneAvatarUrl('   ')).toBe('   ');
    expect(compactLaneAvatarUrl('\n\t')).toBe('\n\t');
    expect(compactLaneAvatarUrl('\r\n')).toBe('\r\n');
    expect(compactLaneAvatarUrl('　')).toBe('　');
  });
});

describe('compactLaneAvatarUrl (extra) — data: / blob: の早期リターン', () => {
  it('大文字・混在ケースでも data: / blob: は触らない', () => {
    expect(compactLaneAvatarUrl('DATA:image/png;base64,abc')).toBe('DATA:image/png;base64,abc');
    expect(compactLaneAvatarUrl('Data:image/png;base64,abc')).toBe('Data:image/png;base64,abc');
    expect(compactLaneAvatarUrl('Blob:https://example.invalid/dummy=s88')).toBe(
      'Blob:https://example.invalid/dummy=s88',
    );
    expect(compactLaneAvatarUrl('BLOB:dummy=s176')).toBe('BLOB:dummy=s176');
  });

  it('data: / blob: だけでもそのまま返る', () => {
    expect(compactLaneAvatarUrl('data:')).toBe('data:');
    expect(compactLaneAvatarUrl('blob:')).toBe('blob:');
  });

  it('対象ホスト風の文字列を含んでも data: は変換されない', () => {
    const data = 'data:image/png;base64,https://yt3.ggpht.com/dummy=s88';
    expect(compactLaneAvatarUrl(data)).toBe(data);
  });

  it('先頭に空白がある data: は早期リターンせず、結果としてそのまま返る', () => {
    expect(compactLaneAvatarUrl(' data:image/png;base64,abc')).toBe(' data:image/png;base64,abc');
  });
});

describe('compactLaneAvatarUrl (extra) — ホスト判定', () => {
  it('プロトコル相対 URL でも対象ホストなら変換される', () => {
    expect(compactLaneAvatarUrl('//yt3.ggpht.com/dummy=s88')).toBe('//yt3.ggpht.com/dummy=s40');
    expect(compactLaneAvatarUrl('//yt3.ggpht.com/dummy=s88-c-k')).toBe(
      '//yt3.ggpht.com/dummy=s40-c-k',
    );
    expect(compactLaneAvatarUrl('//example.invalid/dummy=s88')).toBe(
      '//example.invalid/dummy=s88',
    );
  });

  it('スキーム・ホストが大文字でも変換される（文字列自体のケースは保持）', () => {
    expect(compactLaneAvatarUrl('HTTPS://YT3.GGPHT.COM/dummy=s88')).toBe(
      'HTTPS://YT3.GGPHT.COM/dummy=s40',
    );
    expect(compactLaneAvatarUrl('https://Yt3.GgPhT.CoM/dummy=s176')).toBe(
      'https://Yt3.GgPhT.CoM/dummy=s40',
    );
  });

  it('裸ドメインと各サブドメインが対象になる', () => {
    expect(compactLaneAvatarUrl('https://ggpht.com/dummy=s88')).toBe('https://ggpht.com/dummy=s40');
    expect(compactLaneAvatarUrl('https://googleusercontent.com/dummy=s100')).toBe(
      'https://googleusercontent.com/dummy=s40',
    );
    expect(compactLaneAvatarUrl('https://lh3.googleusercontent.com/dummy=s100')).toBe(
      'https://lh3.googleusercontent.com/dummy=s40',
    );
    expect(compactLaneAvatarUrl('https://i.ytimg.com/dummy=s100')).toBe(
      'https://i.ytimg.com/dummy=s40',
    );
    expect(compactLaneAvatarUrl('https://a.b.ggpht.com/dummy=s88')).toBe(
      'https://a.b.ggpht.com/dummy=s40',
    );
  });

  it('似たホスト・偽装ホストは対象外', () => {
    expect(compactLaneAvatarUrl('https://fake-ggpht.com/dummy=s88')).toBe(
      'https://fake-ggpht.com/dummy=s88',
    );
    expect(compactLaneAvatarUrl('https://notggpht.com/dummy=s88')).toBe(
      'https://notggpht.com/dummy=s88',
    );
    expect(compactLaneAvatarUrl('https://evilggpht.com/dummy=s88')).toBe(
      'https://evilggpht.com/dummy=s88',
    );
    expect(compactLaneAvatarUrl('https://ggpht.com.evil.example/dummy=s88')).toBe(
      'https://ggpht.com.evil.example/dummy=s88',
    );
    expect(compactLaneAvatarUrl('https://googleusercontent.com.evil.example/dummy=s88')).toBe(
      'https://googleusercontent.com.evil.example/dummy=s88',
    );
    expect(compactLaneAvatarUrl('https://ytimg.com.evil.example/dummy=s88')).toBe(
      'https://ytimg.com.evil.example/dummy=s88',
    );
    expect(compactLaneAvatarUrl('https://mygoogleusercontent.com/dummy=s88')).toBe(
      'https://mygoogleusercontent.com/dummy=s88',
    );
  });

  it('末尾ドット付きホストは対象外', () => {
    expect(compactLaneAvatarUrl('https://yt3.ggpht.com./dummy=s88')).toBe(
      'https://yt3.ggpht.com./dummy=s88',
    );
  });

  it('https 以外のスキームでもホストが対象なら変換される', () => {
    expect(compactLaneAvatarUrl('ftp://yt3.ggpht.com/dummy=s88')).toBe(
      'ftp://yt3.ggpht.com/dummy=s40',
    );
    expect(compactLaneAvatarUrl('http://yt3.ggpht.com/dummy=s88')).toBe(
      'http://yt3.ggpht.com/dummy=s40',
    );
  });

  it('認証情報付き URL でもホスト判定で変換される', () => {
    expect(compactLaneAvatarUrl('https://dummy:dummy@yt3.ggpht.com/dummy=s88')).toBe(
      'https://dummy:dummy@yt3.ggpht.com/dummy=s40',
    );
  });
});

describe('compactLaneAvatarUrl (extra) — URL として解釈できない入力', () => {
  it('相対パス・相対文字列はそのまま返る', () => {
    expect(compactLaneAvatarUrl('/dummy=s88')).toBe('/dummy=s88');
    expect(compactLaneAvatarUrl('dummy=s88')).toBe('dummy=s88');
    expect(compactLaneAvatarUrl('./dummy=s88')).toBe('./dummy=s88');
  });

  it('壊れた URL はそのまま返る', () => {
    expect(compactLaneAvatarUrl('https://')).toBe('https://');
    expect(compactLaneAvatarUrl('://yt3.ggpht.com/dummy=s88')).toBe('://yt3.ggpht.com/dummy=s88');
    expect(compactLaneAvatarUrl('https://yt3.ggpht.com dummy=s88')).toBe(
      'https://yt3.ggpht.com dummy=s88',
    );
  });
});

describe('compactLaneAvatarUrl (extra) — =s サイズ部分の境界', () => {
  it('桁数の境界: 1桁と5桁以上は変換されず、2〜4桁は対象になる', () => {
    expect(compactLaneAvatarUrl('https://yt3.ggpht.com/dummy=s8')).toBe(
      'https://yt3.ggpht.com/dummy=s8',
    );
    expect(compactLaneAvatarUrl('https://yt3.ggpht.com/dummy=s88')).toBe(
      'https://yt3.ggpht.com/dummy=s40',
    );
    expect(compactLaneAvatarUrl('https://yt3.ggpht.com/dummy=s999')).toBe(
      'https://yt3.ggpht.com/dummy=s40',
    );
    expect(compactLaneAvatarUrl('https://yt3.ggpht.com/dummy=s9999')).toBe(
      'https://yt3.ggpht.com/dummy=s40',
    );
    expect(compactLaneAvatarUrl('https://yt3.ggpht.com/dummy=s12345')).toBe(
      'https://yt3.ggpht.com/dummy=s12345',
    );
  });

  it('既定サイズとの境界: 39/40 は据え置き、41 から下がる', () => {
    expect(compactLaneAvatarUrl('https://yt3.ggpht.com/dummy=s39')).toBe(
      'https://yt3.ggpht.com/dummy=s39',
    );
    expect(compactLaneAvatarUrl('https://yt3.ggpht.com/dummy=s40')).toBe(
      'https://yt3.ggpht.com/dummy=s40',
    );
    expect(compactLaneAvatarUrl('https://yt3.ggpht.com/dummy=s41')).toBe(
      'https://yt3.ggpht.com/dummy=s40',
    );
  });

  it('先行ゼロ付きは数値として比較される', () => {
    expect(compactLaneAvatarUrl('https://yt3.ggpht.com/dummy=s088')).toBe(
      'https://yt3.ggpht.com/dummy=s40',
    );
    expect(compactLaneAvatarUrl('https://yt3.ggpht.com/dummy=s0040')).toBe(
      'https://yt3.ggpht.com/dummy=s0040',
    );
    expect(compactLaneAvatarUrl('https://yt3.ggpht.com/dummy=s0041')).toBe(
      'https://yt3.ggpht.com/dummy=s40',
    );
  });

  it('後続がハイフンか末尾のときだけ変換される', () => {
    expect(compactLaneAvatarUrl('https://yt3.ggpht.com/dummy=s88x')).toBe(
      'https://yt3.ggpht.com/dummy=s88x',
    );
    expect(compactLaneAvatarUrl('https://yt3.ggpht.com/dummy=s88_c')).toBe(
      'https://yt3.ggpht.com/dummy=s88_c',
    );
    expect(compactLaneAvatarUrl('https://yt3.ggpht.com/dummy=s88#frag')).toBe(
      'https://yt3.ggpht.com/dummy=s88#frag',
    );
    expect(compactLaneAvatarUrl('https://yt3.ggpht.com/dummy=s88?q=1')).toBe(
      'https://yt3.ggpht.com/dummy=s88?q=1',
    );
    expect(compactLaneAvatarUrl('https://yt3.ggpht.com/dummy=s88-')).toBe(
      'https://yt3.ggpht.com/dummy=s40-',
    );
  });

  it('大文字の =S や全角数字は変換されない', () => {
    expect(compactLaneAvatarUrl('https://yt3.ggpht.com/dummy=S88')).toBe(
      'https://yt3.ggpht.com/dummy=S88',
    );
    expect(compactLaneAvatarUrl('https://yt3.ggpht.com/dummy=s８８')).toBe(
      'https://yt3.ggpht.com/dummy=s８８',
    );
  });

  it('=s が複数ある場合は、条件に合う最初のマッチだけが置換される', () => {
    expect(compactLaneAvatarUrl('https://yt3.ggpht.com/dummy=s88=s176')).toBe(
      'https://yt3.ggpht.com/dummy=s88=s40',
    );
    expect(compactLaneAvatarUrl('https://yt3.ggpht.com/dummy=s32=s176')).toBe(
      'https://yt3.ggpht.com/dummy=s32=s40',
    );
    // =s176 の直後が = なので正規表現 (?=-|$) に合わず、末尾の =s88 だけが対象になる
    expect(compactLaneAvatarUrl('https://yt3.ggpht.com/dummy=s176=s88')).toBe(
      'https://yt3.ggpht.com/dummy=s176=s40',
    );
  });

  it('=s が無い URL はそのまま返る', () => {
    expect(compactLaneAvatarUrl('https://yt3.ggpht.com/dummy')).toBe('https://yt3.ggpht.com/dummy');
    expect(compactLaneAvatarUrl('https://yt3.ggpht.com/dummy=s')).toBe(
      'https://yt3.ggpht.com/dummy=s',
    );
    expect(compactLaneAvatarUrl('https://yt3.ggpht.com/dummy=88')).toBe(
      'https://yt3.ggpht.com/dummy=88',
    );
  });
});

describe('compactLaneAvatarUrl (extra) — sizePx の境界', () => {
  const base = 'https://yt3.ggpht.com/dummy=s88';

  it('0 / 負数 / NaN / Infinity は既定の 40 にフォールバックする', () => {
    expect(compactLaneAvatarUrl(base, 0)).toBe('https://yt3.ggpht.com/dummy=s40');
    expect(compactLaneAvatarUrl(base, -10)).toBe('https://yt3.ggpht.com/dummy=s40');
    expect(compactLaneAvatarUrl(base, NaN)).toBe('https://yt3.ggpht.com/dummy=s40');
    expect(compactLaneAvatarUrl(base, Infinity)).toBe('https://yt3.ggpht.com/dummy=s40');
    expect(compactLaneAvatarUrl(base, -Infinity)).toBe('https://yt3.ggpht.com/dummy=s40');
  });

  it('null / undefined / 空文字 / 非数値文字列も既定の 40 になる', () => {
    expect(compactLaneAvatarUrl(base, null)).toBe('https://yt3.ggpht.com/dummy=s40');
    expect(compactLaneAvatarUrl(base, undefined)).toBe('https://yt3.ggpht.com/dummy=s40');
    expect(compactLaneAvatarUrl(base, '')).toBe('https://yt3.ggpht.com/dummy=s40');
    expect(compactLaneAvatarUrl(base, 'abc')).toBe('https://yt3.ggpht.com/dummy=s40');
    expect(compactLaneAvatarUrl(base, {})).toBe('https://yt3.ggpht.com/dummy=s40');
    expect(compactLaneAvatarUrl(base, [])).toBe('https://yt3.ggpht.com/dummy=s40');
  });

  it('数値文字列は数値として使われる', () => {
    expect(compactLaneAvatarUrl('https://yt3.ggpht.com/dummy=s176', '80')).toBe(
      'https://yt3.ggpht.com/dummy=s80',
    );
    expect(compactLaneAvatarUrl('https://yt3.ggpht.com/dummy=s88', '80')).toBe(
      'https://yt3.ggpht.com/dummy=s80',
    );
    expect(compactLaneAvatarUrl('https://yt3.ggpht.com/dummy=s88', ' 80 ')).toBe(
      'https://yt3.ggpht.com/dummy=s80',
    );
  });

  it('小数は切り捨てられる', () => {
    expect(compactLaneAvatarUrl(base, 40.9)).toBe('https://yt3.ggpht.com/dummy=s40');
    expect(compactLaneAvatarUrl(base, 100.5)).toBe('https://yt3.ggpht.com/dummy=s88');
    expect(compactLaneAvatarUrl('https://yt3.ggpht.com/dummy=s176', 100.5)).toBe(
      'https://yt3.ggpht.com/dummy=s100',
    );
  });

  it('1 未満の正数は切り捨てで 0 になり、=s0 になる', () => {
    expect(compactLaneAvatarUrl(base, 0.5)).toBe('https://yt3.ggpht.com/dummy=s0');
    expect(compactLaneAvatarUrl(base, 0.9)).toBe('https://yt3.ggpht.com/dummy=s0');
  });

  it('小さいサイズ・真偽値由来のサイズもそのまま使われる', () => {
    expect(compactLaneAvatarUrl(base, 1)).toBe('https://yt3.ggpht.com/dummy=s1');
    expect(compactLaneAvatarUrl(base, true)).toBe('https://yt3.ggpht.com/dummy=s1');
    expect(compactLaneAvatarUrl(base, false)).toBe('https://yt3.ggpht.com/dummy=s40');
  });

  it('指定サイズ以上は下がらず、巨大なサイズでは何も変わらない', () => {
    expect(compactLaneAvatarUrl(base, 88)).toBe('https://yt3.ggpht.com/dummy=s88');
    expect(compactLaneAvatarUrl(base, 89)).toBe('https://yt3.ggpht.com/dummy=s88');
    expect(compactLaneAvatarUrl(base, 1e9)).toBe('https://yt3.ggpht.com/dummy=s88');
    expect(compactLaneAvatarUrl('https://yt3.ggpht.com/dummy=s9999', 10000)).toBe(
      'https://yt3.ggpht.com/dummy=s9999',
    );
  });

  it('カスタムサイズでも対象外ホストや data: は触らない', () => {
    expect(compactLaneAvatarUrl('https://example.invalid/dummy=s88', 10)).toBe(
      'https://example.invalid/dummy=s88',
    );
    expect(compactLaneAvatarUrl('data:image/png;base64,abc', 10)).toBe('data:image/png;base64,abc');
  });
});

describe('compactLaneAvatarUrl (extra) — 全角文字・絵文字・巨大な値', () => {
  it('パスに全角文字や絵文字があっても対象ホストなら変換される', () => {
    expect(compactLaneAvatarUrl('https://yt3.ggpht.com/あいうえお=s88')).toBe(
      'https://yt3.ggpht.com/あいうえお=s40',
    );
    expect(compactLaneAvatarUrl('https://yt3.ggpht.com/😀ダミー=s176')).toBe(
      'https://yt3.ggpht.com/😀ダミー=s40',
    );
    expect(compactLaneAvatarUrl('https://yt3.ggpht.com/ダミー🎉=s41-c')).toBe(
      'https://yt3.ggpht.com/ダミー🎉=s40-c',
    );
  });

  it('非常に長いパスでも末尾の =s だけが変換される', () => {
    const longPath = 'a'.repeat(5000);
    expect(compactLaneAvatarUrl(`https://yt3.ggpht.com/${longPath}=s88`)).toBe(
      `https://yt3.ggpht.com/${longPath}=s40`,
    );
  });

  it('非常に長い対象外文字列はそのまま返る', () => {
    const longText = 'ダミー'.repeat(2000);
    expect(compactLaneAvatarUrl(longText)).toBe(longText);
  });

});
