import { describe, it, expect } from 'vitest';
import { decideOuenBanner } from './ouenBanner.js';

const hidden = { show: false };

describe('decideOuenBanner - raw が null / 非オブジェクト', () => {
  it('null は非表示', () => {
    expect(decideOuenBanner(null)).toEqual(hidden);
  });

  it('undefined は非表示', () => {
    expect(decideOuenBanner(undefined)).toEqual(hidden);
  });

  it('引数なし（undefined）は非表示', () => {
    expect(decideOuenBanner()).toEqual(hidden);
  });

  it('空文字列は非表示', () => {
    expect(decideOuenBanner('')).toEqual(hidden);
  });

  it('文字列は非表示', () => {
    expect(decideOuenBanner('https://example.com/')).toEqual(hidden);
  });

  it('数値 0 は非表示', () => {
    expect(decideOuenBanner(0)).toEqual(hidden);
  });

  it('数値 1 は非表示', () => {
    expect(decideOuenBanner(1)).toEqual(hidden);
  });

  it('NaN は非表示', () => {
    expect(decideOuenBanner(NaN)).toEqual(hidden);
  });

  it('boolean false は非表示', () => {
    expect(decideOuenBanner(false)).toEqual(hidden);
  });

  it('boolean true は非表示', () => {
    expect(decideOuenBanner(true)).toEqual(hidden);
  });

  it('関数は非表示', () => {
    expect(decideOuenBanner(() => {})).toEqual(hidden);
  });

  it('空オブジェクトは非表示', () => {
    expect(decideOuenBanner({})).toEqual(hidden);
  });

  it('空配列は非表示', () => {
    expect(decideOuenBanner([])).toEqual(hidden);
  });

  it('要素のある配列は show が true でないため非表示', () => {
    expect(decideOuenBanner(['syn-item-1', 'syn-item-2'])).toEqual(hidden);
  });

  it('show プロパティを持つ配列はオブジェクトとして扱われる', () => {
    const raw = [];
    raw.show = true;
    raw.title = '合成タイトルA';
    raw.url = 'https://example.com/syn-a';
    expect(decideOuenBanner(raw)).toEqual({
      show: true,
      title: '合成タイトルA',
      note: '',
      when: '',
      url: 'https://example.com/syn-a',
    });
  });

  it('Object.create(null) の有効な入力は表示される', () => {
    const raw = Object.create(null);
    raw.show = true;
    raw.title = '合成タイトルB';
    raw.url = 'https://example.com/syn-b';
    expect(decideOuenBanner(raw)).toEqual({
      show: true,
      title: '合成タイトルB',
      note: '',
      when: '',
      url: 'https://example.com/syn-b',
    });
  });
});

describe('decideOuenBanner - show の厳密な true チェック', () => {
  const base = { title: '合成タイトル', url: 'https://example.com/video/1' };

  it('show: false は非表示', () => {
    expect(decideOuenBanner({ ...base, show: false })).toEqual(hidden);
  });

  it("show: 'true'（文字列）は非表示", () => {
    expect(decideOuenBanner({ ...base, show: 'true' })).toEqual(hidden);
  });

  it("show: 'TRUE'（大文字文字列）は非表示", () => {
    expect(decideOuenBanner({ ...base, show: 'TRUE' })).toEqual(hidden);
  });

  it('show: 1 は非表示', () => {
    expect(decideOuenBanner({ ...base, show: 1 })).toEqual(hidden);
  });

  it('show: 0 は非表示', () => {
    expect(decideOuenBanner({ ...base, show: 0 })).toEqual(hidden);
  });

  it('show: null は非表示', () => {
    expect(decideOuenBanner({ ...base, show: null })).toEqual(hidden);
  });

  it('show: undefined は非表示', () => {
    expect(decideOuenBanner({ ...base, show: undefined })).toEqual(hidden);
  });

  it('show が欠落している場合は非表示', () => {
    expect(decideOuenBanner({ ...base })).toEqual(hidden);
  });

  it('show: {}（truthy なオブジェクト）は非表示', () => {
    expect(decideOuenBanner({ ...base, show: {} })).toEqual(hidden);
  });

  it('show: []（truthy な配列）は非表示', () => {
    expect(decideOuenBanner({ ...base, show: [] })).toEqual(hidden);
  });

  it('show: true は表示される', () => {
    expect(decideOuenBanner({ ...base, show: true })).toEqual({
      show: true,
      title: '合成タイトル',
      note: '',
      when: '',
      url: 'https://example.com/video/1',
    });
  });
});

describe('decideOuenBanner - 正常系と trim', () => {
  it('最小の有効な入力', () => {
    expect(
      decideOuenBanner({ show: true, title: 'a', url: 'https://example.com/' }),
    ).toEqual({
      show: true,
      title: 'a',
      note: '',
      when: '',
      url: 'https://example.com/',
    });
  });

  it('title / url / note / when の前後空白は trim される', () => {
    expect(
      decideOuenBanner({
        show: true,
        title: '  合成タイトル  ',
        url: '  https://example.com/syn  ',
        note: '  合成メモ  ',
        when: '  2026-01-01  ',
      }),
    ).toEqual({
      show: true,
      title: '合成タイトル',
      note: '合成メモ',
      when: '2026-01-01',
      url: 'https://example.com/syn',
    });
  });

  it('タブ・改行の trim', () => {
    expect(
      decideOuenBanner({
        show: true,
        title: '\t\n 合成タイトル \n\t',
        url: '\t https://example.com/tab \n',
        note: '\n合成メモ\t',
        when: '\t合成日時\n',
      }),
    ).toEqual({
      show: true,
      title: '合成タイトル',
      note: '合成メモ',
      when: '合成日時',
      url: 'https://example.com/tab',
    });
  });

  it('内部の空白は保持される', () => {
    expect(
      decideOuenBanner({
        show: true,
        title: '合成 タイトル A',
        url: 'https://example.com/a b',
      }).title,
    ).toBe('合成 タイトル A');
  });

  it('余分なプロパティは返却値に含まれない', () => {
    const result = decideOuenBanner({
      show: true,
      title: '合成タイトル',
      url: 'https://example.com/extra',
      note: '合成メモ',
      when: '合成日時',
      id: 'syn-id-999',
      extra: 'syn-extra',
    });
    expect(result).toEqual({
      show: true,
      title: '合成タイトル',
      note: '合成メモ',
      when: '合成日時',
      url: 'https://example.com/extra',
    });
    expect(Object.keys(result).sort()).toEqual(['note', 'show', 'title', 'url', 'when']);
  });

  it('非表示の返却値は show キーのみ', () => {
    expect(Object.keys(decideOuenBanner(null))).toEqual(['show']);
    expect(Object.keys(decideOuenBanner({ show: false }))).toEqual(['show']);
  });

  it('入力オブジェクトを変更しない', () => {
    const raw = {
      show: true,
      title: '  合成タイトル  ',
      url: '  https://example.com/immutable  ',
      note: '  合成メモ  ',
    };
    const snapshot = { ...raw };
    decideOuenBanner(raw);
    expect(raw).toEqual(snapshot);
  });
});

describe('decideOuenBanner - title の境界値・異常値', () => {
  const url = 'https://example.com/ok';

  it('title が空文字列は非表示', () => {
    expect(decideOuenBanner({ show: true, title: '', url })).toEqual(hidden);
  });

  it('title が空白だけ（半角スペース）は非表示', () => {
    expect(decideOuenBanner({ show: true, title: '   ', url })).toEqual(hidden);
  });

  it('title がタブ・改行だけは非表示', () => {
    expect(decideOuenBanner({ show: true, title: '\t\n\r ', url })).toEqual(hidden);
  });

  it('title が全角スペースだけは trim されて非表示', () => {
    expect(decideOuenBanner({ show: true, title: '　', url })).toEqual(hidden);
    expect(decideOuenBanner({ show: true, title: '　　　', url })).toEqual(hidden);
  });

  it('title の前後の全角スペースは trim される', () => {
    expect(decideOuenBanner({ show: true, title: '　合成タイトル　', url })).toEqual({
      show: true,
      title: '合成タイトル',
      note: '',
      when: '',
      url,
    });
  });

  it('title が欠落している場合は非表示', () => {
    expect(decideOuenBanner({ show: true, url })).toEqual(hidden);
  });

  it('title が null は非表示', () => {
    expect(decideOuenBanner({ show: true, title: null, url })).toEqual(hidden);
  });

  it('title が undefined は非表示', () => {
    expect(decideOuenBanner({ show: true, title: undefined, url })).toEqual(hidden);
  });

  it('title が数値は非表示', () => {
    expect(decideOuenBanner({ show: true, title: 123, url })).toEqual(hidden);
    expect(decideOuenBanner({ show: true, title: 0, url })).toEqual(hidden);
  });

  it('title が boolean は非表示', () => {
    expect(decideOuenBanner({ show: true, title: true, url })).toEqual(hidden);
  });

  it('title がオブジェクトは非表示', () => {
    expect(decideOuenBanner({ show: true, title: { toString: () => 'x' }, url })).toEqual(hidden);
  });

  it('title が配列は非表示', () => {
    expect(decideOuenBanner({ show: true, title: ['合成'], url })).toEqual(hidden);
  });

  it('title が 1 文字は表示される', () => {
    expect(decideOuenBanner({ show: true, title: 'あ', url }).show).toBe(true);
  });

  it('title が絵文字だけは表示される', () => {
    expect(decideOuenBanner({ show: true, title: '🎉', url })).toEqual({
      show: true,
      title: '🎉',
      note: '',
      when: '',
      url,
    });
  });

  it('title の全角文字・絵文字は保持される', () => {
    const title = 'ゼンカクＡＢＣ１２３ 🎉✨ 合成';
    expect(decideOuenBanner({ show: true, title, url }).title).toBe(title);
  });

  it('title が巨大な文字列でも表示される', () => {
    const title = '合'.repeat(10000);
    const result = decideOuenBanner({ show: true, title, url });
    expect(result.show).toBe(true);
    expect(result.title).toBe(title);
    expect(result.title.length).toBe(10000);
  });
});

describe('decideOuenBanner - url の境界値・異常値とスキーム', () => {
  const title = '合成タイトル';

  it('url が空文字列は非表示', () => {
    expect(decideOuenBanner({ show: true, title, url: '' })).toEqual(hidden);
  });

  it('url が空白だけは非表示', () => {
    expect(decideOuenBanner({ show: true, title, url: '   ' })).toEqual(hidden);
    expect(decideOuenBanner({ show: true, title, url: '　' })).toEqual(hidden);
    expect(decideOuenBanner({ show: true, title, url: '\t\n' })).toEqual(hidden);
  });

  it('url が欠落している場合は非表示', () => {
    expect(decideOuenBanner({ show: true, title })).toEqual(hidden);
  });

  it('url が null / undefined / 数値 / boolean / オブジェクト / 配列は非表示', () => {
    expect(decideOuenBanner({ show: true, title, url: null })).toEqual(hidden);
    expect(decideOuenBanner({ show: true, title, url: undefined })).toEqual(hidden);
    expect(decideOuenBanner({ show: true, title, url: 123 })).toEqual(hidden);
    expect(decideOuenBanner({ show: true, title, url: true })).toEqual(hidden);
    expect(decideOuenBanner({ show: true, title, url: {} })).toEqual(hidden);
    expect(decideOuenBanner({ show: true, title, url: ['https://example.com/'] })).toEqual(hidden);
  });

  it('http:// は非表示', () => {
    expect(decideOuenBanner({ show: true, title, url: 'http://example.com/' })).toEqual(hidden);
  });

  it('HTTP:// は非表示', () => {
    expect(decideOuenBanner({ show: true, title, url: 'HTTP://example.com/' })).toEqual(hidden);
  });

  it('https:// は表示される', () => {
    expect(decideOuenBanner({ show: true, title, url: 'https://example.com/' }).show).toBe(true);
  });

  it('大文字 HTTPS:// は表示され、元の表記が保持される', () => {
    expect(decideOuenBanner({ show: true, title, url: 'HTTPS://example.com/Syn' })).toEqual({
      show: true,
      title,
      note: '',
      when: '',
      url: 'HTTPS://example.com/Syn',
    });
  });

  it('混在表記 HtTpS:// は表示される', () => {
    expect(decideOuenBanner({ show: true, title, url: 'HtTpS://example.com/' }).show).toBe(true);
  });

  it('javascript: は非表示', () => {
    expect(decideOuenBanner({ show: true, title, url: 'javascript:alert(1)' })).toEqual(hidden);
    expect(decideOuenBanner({ show: true, title, url: 'JavaScript:alert(1)' })).toEqual(hidden);
    expect(decideOuenBanner({ show: true, title, url: '  javascript:alert(1)  ' })).toEqual(hidden);
  });

  it('その他のスキーム・形式は非表示', () => {
    expect(decideOuenBanner({ show: true, title, url: 'ftp://example.com/' })).toEqual(hidden);
    expect(decideOuenBanner({ show: true, title, url: 'data:text/html;base64,xxx' })).toEqual(hidden);
    expect(decideOuenBanner({ show: true, title, url: '//example.com/' })).toEqual(hidden);
    expect(decideOuenBanner({ show: true, title, url: 'example.com' })).toEqual(hidden);
    expect(decideOuenBanner({ show: true, title, url: 'https:/example.com/' })).toEqual(hidden);
    expect(decideOuenBanner({ show: true, title, url: 'https:example.com' })).toEqual(hidden);
    expect(decideOuenBanner({ show: true, title, url: 'https ://example.com/' })).toEqual(hidden);
    expect(decideOuenBanner({ show: true, title, url: 'xhttps://example.com/' })).toEqual(hidden);
  });

  it("境界値: url が 'https://' だけでも表示される", () => {
    expect(decideOuenBanner({ show: true, title, url: 'https://' })).toEqual({
      show: true,
      title,
      note: '',
      when: '',
      url: 'https://',
    });
  });

  it('url の前後空白は trim されてから判定される', () => {
    expect(decideOuenBanner({ show: true, title, url: '  https://example.com/trim  ' })).toEqual({
      show: true,
      title,
      note: '',
      when: '',
      url: 'https://example.com/trim',
    });
  });

  it('url の全角パス・絵文字は保持される', () => {
    const url = 'https://example.com/テスト/🎉?q=合成';
    expect(decideOuenBanner({ show: true, title, url }).url).toBe(url);
  });

  it('url が巨大な文字列でも表示される', () => {
    const url = 'https://example.com/' + 'a'.repeat(10000);
    const result = decideOuenBanner({ show: true, title, url });
    expect(result.show).toBe(true);
    expect(result.url).toBe(url);
  });
});

describe('decideOuenBanner - note / when のフォールバック', () => {
  const base = { show: true, title: '合成タイトル', url: 'https://example.com/note' };

  it('note / when が欠落している場合は空文字列', () => {
    expect(decideOuenBanner({ ...base })).toEqual({
      show: true,
      title: '合成タイトル',
      note: '',
      when: '',
      url: 'https://example.com/note',
    });
  });

  it('note / when が null / undefined は空文字列', () => {
    const result = decideOuenBanner({ ...base, note: null, when: undefined });
    expect(result.note).toBe('');
    expect(result.when).toBe('');
  });

  it('note / when が非文字列（数値・boolean・オブジェクト・配列）は空文字列', () => {
    const result = decideOuenBanner({ ...base, note: 123, when: true });
    expect(result.note).toBe('');
    expect(result.when).toBe('');
    const result2 = decideOuenBanner({ ...base, note: {}, when: [] });
    expect(result2.note).toBe('');
    expect(result2.when).toBe('');
    const result3 = decideOuenBanner({ ...base, note: 0, when: false });
    expect(result3.note).toBe('');
    expect(result3.when).toBe('');
  });

  it('note / when が空文字列・空白だけは空文字列', () => {
    const result = decideOuenBanner({ ...base, note: '', when: '   ' });
    expect(result.note).toBe('');
    expect(result.when).toBe('');
    const result2 = decideOuenBanner({ ...base, note: '　', when: '\t\n' });
    expect(result2.note).toBe('');
    expect(result2.when).toBe('');
  });

  it('note / when は trim され、全角・絵文字は保持される', () => {
    const result = decideOuenBanner({
      ...base,
      note: '　合成メモ🎉　',
      when: '  合成ニチジＡ  ',
    });
    expect(result.note).toBe('合成メモ🎉');
    expect(result.when).toBe('合成ニチジＡ');
  });

  it('note / when が巨大な文字列でも保持される', () => {
    const note = 'メ'.repeat(5000);
    const when = '時'.repeat(5000);
    const result = decideOuenBanner({ ...base, note, when });
    expect(result.note).toBe(note);
    expect(result.when).toBe(when);
  });

  it('note / when が異常でも title / url が有効なら表示は維持される', () => {
    expect(decideOuenBanner({ ...base, note: 999, when: null }).show).toBe(true);
  });
});