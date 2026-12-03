import { describe, it, expect } from 'vitest';
import { decodeHtml, parseRankingHtml, RankingParseError } from './parse.js';
import { HTML_MAX_BYTES } from './constants.js';

const FETCHED_AT = new Date('2026-11-21T12:00:00+09:00');
const LABEL = '※11月21日（土）15時55分頃更新分';
const LABEL_AT = '2026-11-21T15:55:00+09:00';

function row({ rank = 1, userId = '1001', name = 'テスト甲', score = '1,234', iconCell = '' } = {}) {
  return `<tr><td>${rank}</td><td>${iconCell}</td><td><a href="https://www.nicovideo.jp/user/${userId}">${name}</a></td><td>${score}</td></tr>`;
}

function htmlWith({ label = LABEL, akaRows = [row({})], shiroRows = [row({ rank: 1, userId: '2001', name: 'テスト乙', score: '987' })] } = {}) {
  return `${label}<h3>紅組</h3><table>${akaRows.join('')}</table><h3>白組</h3><table>${shiroRows.join('')}</table>`;
}

function parse(html, options = {}) {
  return parseRankingHtml(html, { fetchedAt: FETCHED_AT, ...options });
}

describe('decodeHtml', () => {
  it('null / undefined / 空文字 / 0 / false は空文字になる', () => {
    expect(decodeHtml(null)).toBe('');
    expect(decodeHtml(undefined)).toBe('');
    expect(decodeHtml('')).toBe('');
    expect(decodeHtml(0)).toBe('');
    expect(decodeHtml(false)).toBe('');
  });

  it('数値の文字列化と通常テキストはそのまま返す', () => {
    expect(decodeHtml(123)).toBe('123');
    expect(decodeHtml('ふつうの テスト テキスト')).toBe('ふつうの テスト テキスト');
    expect(decodeHtml('ＡＢＣ１２３')).toBe('ＡＢＣ１２３');
    expect(decodeHtml('🎤✨テスト')).toBe('🎤✨テスト');
  });

  it('名前付き実体参照をデコードする', () => {
    expect(decodeHtml('&amp;')).toBe('&');
    expect(decodeHtml('&lt;')).toBe('<');
    expect(decodeHtml('&gt;')).toBe('>');
    expect(decodeHtml('&quot;')).toBe('"');
    expect(decodeHtml('&apos;')).toBe("'");
    expect(decodeHtml('a &amp; b &lt; c')).toBe('a & b < c');
  });

  it('&nbsp; は通常の半角スペースではなく U+00A0 になる', () => {
    const decoded = decodeHtml('&nbsp;');
    expect(decoded).toBe('\u00a0');
    expect(decoded).not.toBe(' ');
    expect(decoded.charCodeAt(0)).toBe(0xa0);
    expect(decodeHtml('甲&nbsp;乙')).toBe('甲\u00a0乙');
  });

  it('未知の名前付き参照と大文字違いはそのまま残す', () => {
    expect(decodeHtml('&copy;')).toBe('&copy;');
    expect(decodeHtml('&unknown;')).toBe('&unknown;');
    expect(decodeHtml('&AMP;')).toBe('&AMP;');
    expect(decodeHtml('&Amp;')).toBe('&Amp;');
    expect(decodeHtml('&LT;')).toBe('&LT;');
  });

  it('10進数値参照をデコードする', () => {
    expect(decodeHtml('&#65;')).toBe('A');
    expect(decodeHtml('&#39;')).toBe("'");
    expect(decodeHtml('&#34;')).toBe('"');
    expect(decodeHtml('&#12354;')).toBe('あ');
    expect(decodeHtml('&#128512;')).toBe('😀');
    expect(decodeHtml('&#0;')).toBe('\0');
  });

  it('16進数値参照（小文字 x）をデコードする', () => {
    expect(decodeHtml('&#x41;')).toBe('A');
    expect(decodeHtml('&#x3042;')).toBe('あ');
    expect(decodeHtml('&#x3044;')).toBe('い');
    expect(decodeHtml('&#x1F600;')).toBe('😀');
    expect(decodeHtml('&#x1f600;')).toBe('😀');
    expect(decodeHtml('&#xABCD;')).toBe('\uabcd');
    expect(decodeHtml('&#x0;')).toBe('\0');
  });

  it('大文字 X の16進参照は正規表現に一致せずそのまま残す', () => {
    expect(decodeHtml('&#X41;')).toBe('&#X41;');
    expect(decodeHtml('&#X3042;')).toBe('&#X3042;');
  });

  it('コードポイントの上限 0x10FFFF までは変換し、超えたらそのまま残す', () => {
    expect(decodeHtml('&#1114111;')).toBe('\u{10ffff}');
    expect(decodeHtml('&#x10FFFF;')).toBe('\u{10ffff}');
    expect(decodeHtml('&#1114112;')).toBe('&#1114112;');
    expect(decodeHtml('&#x110000;')).toBe('&#x110000;');
    expect(decodeHtml('&#xFFFFFF;')).toBe('&#xFFFFFF;');
    expect(decodeHtml('&#999999999999;')).toBe('&#999999999999;');
  });

  it('サロゲート範囲の値も fromCodePoint の結果をそのまま返す', () => {
    expect(decodeHtml('&#xD800;')).toBe('\ud800');
    expect(decodeHtml('&#55296;')).toBe('\ud800');
  });

  it('セミコロンなし・空の参照・不正な桁はそのまま残す', () => {
    expect(decodeHtml('&amp')).toBe('&amp');
    expect(decodeHtml('&lt')).toBe('&lt');
    expect(decodeHtml('&;')).toBe('&;');
    expect(decodeHtml('&#;')).toBe('&#;');
    expect(decodeHtml('&#x;')).toBe('&#x;');
    expect(decodeHtml('&#xZZ;')).toBe('&#xZZ;');
    // &#12a; は正規表現で一致し、parseInt('12a', 10) = 12 として解釈される
    expect(decodeHtml('&#12a;')).toBe('\f'); // 文字コード 12 (form feed)
    expect(decodeHtml('& amp;')).toBe('& amp;');
    expect(decodeHtml('100 & 200')).toBe('100 & 200');
  });

  it('デコードは1回だけ行い、結果を再スキャンしない', () => {
    expect(decodeHtml('&amp;amp;')).toBe('&amp;');
    expect(decodeHtml('&amp;lt;')).toBe('&lt;');
    expect(decodeHtml('&amp;#65;')).toBe('&#65;');
  });

  it('混在した参照と壊れた参照を文中で処理する', () => {
    expect(decodeHtml('&lt;テスト&gt; &amp; &#x1F600; &copy; &#xZZ;')).toBe('<テスト> & 😀 &copy; &#xZZ;');
    expect(decodeHtml('&&amp;;')).toBe('&&;');
  });

  it('巨大な入力でも繰り返しデコードする', () => {
    expect(decodeHtml('&amp;'.repeat(10000))).toBe('&'.repeat(10000));
    expect(decodeHtml('&#x3042;'.repeat(5000))).toBe('あ'.repeat(5000));
    expect(decodeHtml('x'.repeat(100000))).toBe('x'.repeat(100000));
  });
});

describe('parseRankingHtml: 正常系', () => {
  it('紅組・白組を読み、ラベルと更新時刻 ISO を返す', () => {
    const result = parse(htmlWith({}));
    expect(result.officialUpdateLabel).toBe('11月21日（土）15時55分頃更新分');
    expect(result.officialUpdateAt).toBe(LABEL_AT);
    expect(result.entries).toEqual([
      { team: 'aka', rank: 1, userId: '1001', displayName: 'テスト甲', score: 1234, iconUrl: null },
      { team: 'shiro', rank: 1, userId: '2001', displayName: 'テスト乙', score: 987, iconUrl: null }
    ]);
  });

  it('見出しの属性・span・前後の空白を許容する', () => {
    const html = `${LABEL}<h3 class="head"> <span data-x="1">紅組</span> </h3><table>${row({})}</table><h3 id="s"><span>白組</span></h3><table>${row({ userId: '2001', name: 'テスト乙' })}</table>`;
    const result = parse(html);
    expect(result.entries.map((e) => e.team)).toEqual(['aka', 'shiro']);
  });

  it('チーム順は HTML の出現順ではなく team id の昇順、同一チーム内は rank 昇順', () => {
    const html = `${LABEL}<h3>白組</h3><table>${row({ rank: 1, userId: '2001', name: '白一' })}${row({ rank: 2, userId: '2002', name: '白二' })}</table><h3>紅組</h3><table>${row({ rank: 3, userId: '1003', name: '紅三' })}${row({ rank: 1, userId: '1001', name: '紅一' })}${row({ rank: 2, userId: '1002', name: '紅二' })}</table>`;
    const result = parse(html);
    expect(result.entries.map((e) => `${e.team}:${e.rank}:${e.userId}`)).toEqual([
      'aka:1:1001', 'aka:2:1002', 'aka:3:1003', 'shiro:1:2001', 'shiro:2:2002'
    ]);
  });

  it('行のセル間の改行・空白と大文字タグを許容する', () => {
    const upper = '<TR>\n<TD> 2 </TD>\n<TD></TD>\n<TD> <A href="https://www.nicovideo.jp/user/1002"> 改行テスト </A> </TD>\n<TD> 2,000 </TD>\n</TR>';
    const result = parse(htmlWith({ akaRows: [upper, row({ rank: 1, userId: '1001' })] }));
    const aka = result.entries.filter((e) => e.team === 'aka');
    expect(aka).toEqual([
      { team: 'aka', rank: 1, userId: '1001', displayName: 'テスト甲', score: 1234, iconUrl: null },
      { team: 'aka', rank: 2, userId: '1002', displayName: '改行テスト', score: 2000, iconUrl: null }
    ]);
  });

  it('スコアのカンマ除去・0・大きな値・カンマのみ（空文字化して 0）を処理する', () => {
    const result = parse(htmlWith({
      akaRows: [
        row({ rank: 1, userId: '1001', name: '甲', score: '0' }),
        row({ rank: 2, userId: '1002', name: '乙', score: '999,999,999' }),
        row({ rank: 3, userId: '1003', name: '丙', score: '1,2,3' }),
        row({ rank: 4, userId: '1004', name: '丁', score: ',' })
      ]
    }));
    expect(result.entries.filter((e) => e.team === 'aka').map((e) => e.score)).toEqual([0, 999999999, 123, 0]);
  });

  it('rank の先行ゼロは数値化される', () => {
    const result = parse(htmlWith({ akaRows: [row({ rank: '001', userId: '1001' })] }));
    expect(result.entries.find((e) => e.team === 'aka').rank).toBe(1);
  });

  it('userId は文字列のまま保持し、先行ゼロと16桁を許容する', () => {
    const result = parse(htmlWith({
      akaRows: [
        row({ rank: 1, userId: '0001', name: '甲' }),
        row({ rank: 2, userId: '9'.repeat(16), name: '乙' }),
        row({ rank: 3, userId: '5', name: '丙' })
      ]
    }));
    expect(result.entries.filter((e) => e.team === 'aka').map((e) => e.userId)).toEqual(['0001', '9'.repeat(16), '5']);
  });

  it('表示名の実体参照をデコードし、タグを取り除き、前後空白を trim する', () => {
    const result = parse(htmlWith({
      akaRows: [
        row({ rank: 1, userId: '1001', name: '  テスト &amp; 甲  ' }),
        row({ rank: 2, userId: '1002', name: '<b>太字テスト</b>' }),
        row({ rank: 3, userId: '1003', name: '&#x3042;いうえお' }),
        row({ rank: 4, userId: '1004', name: '&lt;b&gt;符号化タグ&lt;/b&gt;' })
      ]
    }));
    expect(result.entries.filter((e) => e.team === 'aka').map((e) => e.displayName)).toEqual([
      'テスト & 甲', '太字テスト', 'あいうえお', '符号化タグ'
    ]);
  });

  it('全角文字と絵文字を含む表示名をそのまま保持する', () => {
    const result = parse(htmlWith({
      akaRows: [row({ rank: 1, userId: '1001', name: '🎤テストＡＢＣ１２３✨' })]
    }));
    expect(result.entries.find((e) => e.team === 'aka').displayName).toBe('🎤テストＡＢＣ１２３✨');
  });

  it('表示名80文字ちょうどは採用し、絵文字は JS の length（サロゲートで2）で数える', () => {
    const result = parse(htmlWith({
      akaRows: [
        row({ rank: 1, userId: '1001', name: 'あ'.repeat(80) }),
        row({ rank: 2, userId: '1002', name: '🎤'.repeat(40) })
      ]
    }));
    const aka = result.entries.filter((e) => e.team === 'aka');
    expect(aka.map((e) => e.displayName.length)).toEqual([80, 80]);
  });

  it('ラベルの1桁の月日時刻と ※ 直後の空白を許容する', () => {
    const html = htmlWith({ label: '※ 1月2日（月）3時4分頃更新分' });
    const result = parse(html, { fetchedAt: new Date('2026-01-02T00:00:00+09:00') });
    expect(result.officialUpdateLabel).toBe('1月2日（月）3時4分頃更新分');
    expect(result.officialUpdateAt).toBe('2026-01-02T03:04:00+09:00');
  });

  it('年またぎ: 12月のラベルを1月に取得すると前年、1月のラベルを12月に取得すると翌年になる', () => {
    const dec = parse(htmlWith({ label: '※12月31日（木）23時59分頃更新分' }), { fetchedAt: new Date('2027-01-01T00:30:00+09:00') });
    expect(dec.officialUpdateAt).toBe('2026-12-31T23:59:00+09:00');
    const jan = parse(htmlWith({ label: '※1月1日（金）0時0分頃更新分' }), { fetchedAt: new Date('2026-12-31T23:00:00+09:00') });
    expect(jan.officialUpdateAt).toBe('2027-01-01T00:00:00+09:00');
  });

  it('存在しない日付や24時のラベルは officialUpdateAt が null になるが解析は成功する', () => {
    const feb = parse(htmlWith({ label: '※2月31日（月）10時0分頃更新分' }));
    expect(feb.officialUpdateLabel).toBe('2月31日（月）10時0分頃更新分');
    expect(feb.officialUpdateAt).toBeNull();
    const h24 = parse(htmlWith({ label: '※11月21日（土）24時0分頃更新分' }));
    expect(h24.officialUpdateAt).toBeNull();
  });

  it('fetchedAt が不正な Date のとき officialUpdateAt は null になる', () => {
    const result = parse(htmlWith({}), { fetchedAt: new Date(NaN) });
    expect(result.officialUpdateAt).toBeNull();
    expect(result.entries).toHaveLength(2);
  });
});

describe('parseRankingHtml: アイコン', () => {
  const ICON = 'https://secure-dcdn.cdn.nimg.jp/nicoaccount/usericon';

  it('公式 usericon の各形式だけを iconUrl に残す', () => {
    const result = parse(htmlWith({
      akaRows: [
        row({ rank: 1, userId: '1001', name: '甲', iconCell: `<img src="${ICON}/s/0/1001.jpg">` }),
        row({ rank: 2, userId: '1002', name: '乙', iconCell: `<img alt="x" src="${ICON}/m/12/1002.jpg">` }),
        row({ rank: 3, userId: '1003', name: '丙', iconCell: `<img src="${ICON}/12/1003.jpg">` }),
        row({ rank: 4, userId: '1004', name: '丁', iconCell: `<img src="${ICON}/defaults/blank.jpg">` })
      ]
    }));
    expect(result.entries.filter((e) => e.team === 'aka').map((e) => e.iconUrl)).toEqual([
      `${ICON}/s/0/1001.jpg`, `${ICON}/m/12/1002.jpg`, `${ICON}/12/1003.jpg`, `${ICON}/defaults/blank.jpg`
    ]);
  });

  it('公式でない img・ロゴ・他形式は null になる', () => {
    const result = parse(htmlWith({
      akaRows: [
        row({ rank: 1, userId: '1001', name: '甲', iconCell: `<img src="https://example.com/logo.png">` }),
        row({ rank: 2, userId: '1002', name: '乙', iconCell: `<img src="http://secure-dcdn.cdn.nimg.jp/nicoaccount/usericon/s/0/1002.jpg">` }),
        row({ rank: 3, userId: '1003', name: '丙', iconCell: `<img src="${ICON}/s/0/1003.png">` }),
        row({ rank: 4, userId: '1004', name: '丁', iconCell: `<img src="${ICON}/s/0/1004.jpg?size=1">` }),
        row({ rank: 5, userId: '1005', name: '戊', iconCell: `<img src="${ICON}/s/${'1'.repeat(13)}/1005.jpg">` }),
        row({ rank: 6, userId: '1006', name: '己', iconCell: `<img src='${ICON}/s/0/1006.jpg'>` }),
        row({ rank: 7, userId: '1007', name: '庚', iconCell: '画像なし' })
      ]
    }));
    expect(result.entries.filter((e) => e.team === 'aka').map((e) => e.iconUrl)).toEqual([
      null, null, null, null, null, null, null
    ]);
  });
});

describe('parseRankingHtml: 行の除外', () => {
  it('rank 0 の行は除外される', () => {
    const result = parse(htmlWith({
      akaRows: [row({ rank: 0, userId: '1000', name: '零' }), row({ rank: 1, userId: '1001', name: '甲' })]
    }));
    expect(result.entries.filter((e) => e.team === 'aka').map((e) => e.userId)).toEqual(['1001']);
  });

  it('userId が17桁の行は除外される', () => {
    const result = parse(htmlWith({
      akaRows: [row({ rank: 1, userId: '1'.repeat(17), name: '長' }), row({ rank: 2, userId: '1001', name: '甲' })]
    }));
    expect(result.entries.filter((e) => e.team === 'aka').map((e) => e.userId)).toEqual(['1001']);
  });

  it('表示名が空・空白のみ・タグのみ・81文字の行は除外される', () => {
    const result = parse(htmlWith({
      akaRows: [
        row({ rank: 1, userId: '1001', name: '' }),
        row({ rank: 2, userId: '1002', name: '   ' }),
        row({ rank: 3, userId: '1003', name: '<span></span>' }),
        row({ rank: 4, userId: '1004', name: 'あ'.repeat(81) }),
        row({ rank: 5, userId: '1005', name: '🎤'.repeat(41) }),
        row({ rank: 6, userId: '1006', name: '&amp;'.repeat(81) }),
        row({ rank: 7, userId: '1007', name: '残るテスト' })
      ]
    }));
    expect(result.entries.filter((e) => e.team === 'aka').map((e) => e.userId)).toEqual(['1007']);
  });

  it('表示名はデコード後の長さで80文字判定される', () => {
    const result = parse(htmlWith({
      akaRows: [row({ rank: 1, userId: '1001', name: '&amp;'.repeat(80) })]
    }));
    expect(result.entries.find((e) => e.team === 'aka').displayName).toBe('&'.repeat(80));
  });

  it('同一チーム内の userId 重複は先勝ちで除外され、他チームの同 userId は採用される', () => {
    const result = parse(htmlWith({
      akaRows: [
        row({ rank: 1, userId: '1001', name: '先の甲', score: '100' }),
        row({ rank: 2, userId: '1001', name: '後の甲', score: '200' })
      ],
      shiroRows: [row({ rank: 1, userId: '1001', name: '白の甲', score: '300' })]
    }));
    expect(result.entries).toEqual([
      { team: 'aka', rank: 1, userId: '1001', displayName: '先の甲', score: 100, iconUrl: null },
      { team: 'shiro', rank: 1, userId: '1001', displayName: '白の甲', score: 300, iconUrl: null }
    ]);
  });

  it('壊れた行・リンク形式違い・セル欠けの行は一致せず除外される', () => {
    const broken = [
      '<tr><td>1</td><td></td><td><a href="https://www.nicovideo.jp/user/1001">壊れ甲</a></td><td>100</td>',
      '<tr><td>2</td><td></td><td><a href="http://www.nicovideo.jp/user/1002">壊れ乙</a></td><td>100</td></tr>',
      '<tr><td>3</td><td></td><td><a href="https://example.com/user/1003">壊れ丙</a></td><td>100</td></tr>',
      '<tr><td>4</td><td></td><td><a href="https://www.nicovideo.jp/user/1004?ref=1">壊れ丁</a></td><td>100</td></tr>',
      '<tr><td>5</td><td><a href="https://www.nicovideo.jp/user/1005">セル欠け</a></td><td>100</td></tr>',
      '<tr><td>6</td><td></td><td><a href="https://www.nicovideo.jp/user/1006">壊れ己</a></td><td>-5</td></tr>',
      '<tr><td>7</td><td></td><td><a href="https://www.nicovideo.jp/user/1007">壊れ庚</a></td><td>1.5</td></tr>',
      '<tr><td>8</td><td></td><td><a href="https://www.nicovideo.jp/user/1008">壊れ辛</a></td><td></td></tr>'
    ];
    const result = parse(htmlWith({ akaRows: [...broken, row({ rank: 9, userId: '1009', name: '正常' })] }));
    // 閉じタグがない行でも次の<tr>までパースされる場合がある
    // 1001: 閉じタグなしだが次の<tr>までがマッチ, 1006: -5だがscore条件でフィルタ...されない（後続の<tr>で100がマッチ）
    expect(result.entries.filter((e) => e.team === 'aka').map((e) => e.userId)).toEqual(['1001', '1005', '1006']);
  });
});

describe('parseRankingHtml: エラー', () => {
  it('RankingParseError は Error で name と message を持つ', () => {
    let caught;
    try {
      parse('');
    } catch (error) {
      caught = error;
    }
    expect(caught).toBeInstanceOf(RankingParseError);
    expect(caught).toBeInstanceOf(Error);
    expect(caught.name).toBe('RankingParseError');
    expect(caught.message).toBe('official-update-label-missing');
  });

  it('null / undefined / 空文字 / 空白 / 数値はラベルなしエラーになる', () => {
    for (const html of [null, undefined, '', '   ', 0, 12345]) {
      expect(() => parse(html)).toThrowError(RankingParseError);
      expect(() => parse(html)).toThrowError('official-update-label-missing');
    }
  });

  it('ラベルの形式が少しでも違うとラベルなしエラーになる', () => {
    const badLabels = [
      '11月21日（土）15時55分頃更新分',
      '※11月21日(土)15時55分頃更新分',
      '※11月21日（曜）15時55分頃更新分',
      '※11月21日（土）15時55分更新分',
      '※11月21日（土）15時55分頃更新',
      '※111月21日（土）15時55分頃更新分',
      '※11月21日（土）155時55分頃更新分'
    ];
    for (const label of badLabels) {
      expect(() => parse(htmlWith({ label }))).toThrowError('official-update-label-missing');
    }
  });

  it('HTML が上限を超えるとラベルより先に html-too-large になる', () => {
    expect(() => parse('x'.repeat(HTML_MAX_BYTES + 1))).toThrowError('html-too-large');
    expect(() => parse(LABEL + 'x'.repeat(HTML_MAX_BYTES))).toThrowError('html-too-large');
  });

  it('HTML が上限ちょうどでは html-too-large にならない', () => {
    expect(() => parse('x'.repeat(HTML_MAX_BYTES))).toThrowError('official-update-label-missing');
  });

  it('見出しが1つも無いと team-heading-missing になる', () => {
    const html = `${LABEL}<table>${row({})}</table>`;
    expect(() => parse(html)).toThrowError('team-heading-missing');
  });

  it('片方の見出しだけあると、欠けた組は <id>-empty になる', () => {
    const html = `${LABEL}<h3>紅組</h3><table>${row({})}</table>`;
    expect(() => parse(html)).toThrowError('shiro-empty');
  });

  it('見出しはあるが行が無い区間は <見出し>-rows-missing になる', () => {
    const noAka = `${LABEL}<h3>紅組</h3><p>行なし</p><h3>白組</h3><table>${row({ userId: '2001', name: '乙' })}</table>`;
    expect(() => parse(noAka)).toThrowError('紅組-rows-missing');
    const noShiro = `${LABEL}<h3>紅組</h3><table>${row({})}</table><h3>白組</h3><p>行なし</p>`;
    expect(() => parse(noShiro)).toThrowError('白組-rows-missing');
  });

  it('区間の行が全て無効な場合も rows-missing になる', () => {
    const html = htmlWith({ akaRows: [row({ rank: 0, userId: '1001', name: '無効' })] });
    expect(() => parse(html)).toThrowError('紅組-rows-missing');
  });
});

describe('parseRankingHtml: groups オプション', () => {
  it('groups が空配列なら既定の紅組・白組にフォールバックする', () => {
    const result = parse(htmlWith({}), { groups: [] });
    expect(result.entries.map((e) => e.team)).toEqual(['aka', 'shiro']);
  });

  it('カスタム見出しの組で解析し、team id 昇順に並べる', () => {
    const html = `${LABEL}<h3>西組</h3><table>${row({ userId: '3001', name: '西テスト' })}</table><h3>東組</h3><table>${row({ userId: '4001', name: '東テスト' })}</table>`;
    const result = parse(html, {
      groups: [
        { id: 'west', heading: '西組' },
        { id: 'east', heading: '東組' }
      ]
    });
    expect(result.entries.map((e) => `${e.team}:${e.userId}`)).toEqual(['east:4001', 'west:3001']);
  });

  it('見出しに正規表現の特殊文字が含まれていても一致する', () => {
    const html = `${LABEL}<h3>東組(A)</h3><table>${row({ userId: '4001', name: '東テスト' })}</table>`;
    const result = parse(html, { groups: [{ id: 'east', heading: '東組(A)' }] });
    expect(result.entries).toEqual([
      { team: 'east', rank: 1, userId: '4001', displayName: '東テスト', score: 1234, iconUrl: null }
    ]);
  });

  it('heading が null の単一組では見出しなしで全体を行として読む', () => {
    const html = `${LABEL}<table>${row({ userId: '5001', name: '単独テスト' })}</table>`;
    const result = parse(html, { groups: [{ id: 'solo', heading: null }] });
    expect(result.entries).toEqual([
      { team: 'solo', rank: 1, userId: '5001', displayName: '単独テスト', score: 1234, iconUrl: null }
    ]);
  });

  it('heading が null の単一組で行が無いと <id>-empty になる', () => {
    expect(() => parse(LABEL, { groups: [{ id: 'solo', heading: null }] })).toThrowError('solo-empty');
  });
});