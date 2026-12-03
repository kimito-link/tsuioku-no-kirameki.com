import { describe, it, expect } from 'vitest';
import {
  pagePath,
  sharePageUrl,
  buildShareText,
  lineShareUrl,
  buildShareLinks
} from './share.js';

const SITE = 'https://example.com';

function makeEntry(overrides = {}) {
  return {
    userId: 'test-user-1',
    displayName: 'テスト配信者Ａ',
    team: 'aka',
    rank: 2,
    score: 12345,
    gapToNext: 300,
    nextRank: 1,
    scoreDelta: 150,
    ...overrides
  };
}

describe('pagePath', () => {
  it('デフォルトでは kouhaku-2026 の個人ページになる', () => {
    expect(pagePath('test-user-1')).toBe('/live/event/kouhaku-2026/u/test-user-1/');
  });

  it('eventId に kouhaku-2026 を明示しても同じになる', () => {
    expect(pagePath('test-user-1', 'kouhaku-2026')).toBe(
      '/live/event/kouhaku-2026/u/test-user-1/'
    );
  });

  it('登録されていないが形式が正しい eventId は kouhaku-2026 にフォールバックする', () => {
    expect(pagePath('test-user-1', 'other-2027')).toBe(
      '/live/event/kouhaku-2026/u/test-user-1/'
    );
    expect(pagePath('test-user-1', 'a')).toBe('/live/event/kouhaku-2026/u/test-user-1/');
  });

  it('形式が不正な eventId は kouhaku-2026 にフォールバックする', () => {
    expect(pagePath('test-user-1', 'KOUHAKU-2026')).toBe(
      '/live/event/kouhaku-2026/u/test-user-1/'
    );
    expect(pagePath('test-user-1', 'kouhaku_2026')).toBe(
      '/live/event/kouhaku-2026/u/test-user-1/'
    );
    expect(pagePath('test-user-1', 'kouhaku--2026')).toBe(
      '/live/event/kouhaku-2026/u/test-user-1/'
    );
    expect(pagePath('test-user-1', '-kouhaku-2026')).toBe(
      '/live/event/kouhaku-2026/u/test-user-1/'
    );
    expect(pagePath('test-user-1', 'kouhaku-2026-')).toBe(
      '/live/event/kouhaku-2026/u/test-user-1/'
    );
    expect(pagePath('test-user-1', 'kouhaku 2026')).toBe(
      '/live/event/kouhaku-2026/u/test-user-1/'
    );
  });

  it('eventId が空文字 / null のときも kouhaku-2026 にフォールバックする', () => {
    expect(pagePath('test-user-1', '')).toBe('/live/event/kouhaku-2026/u/test-user-1/');
    expect(pagePath('test-user-1', null)).toBe('/live/event/kouhaku-2026/u/test-user-1/');
  });

  it('eventId が undefined のときはデフォルト値が使われる', () => {
    expect(pagePath('test-user-1', undefined)).toBe(
      '/live/event/kouhaku-2026/u/test-user-1/'
    );
  });

  it('userId が空文字なら u の後ろが空になる', () => {
    expect(pagePath('')).toBe('/live/event/kouhaku-2026/u//');
  });

  it('userId が null / undefined なら文字列化されて入る', () => {
    expect(pagePath(null)).toBe('/live/event/kouhaku-2026/u/null/');
    expect(pagePath(undefined)).toBe('/live/event/kouhaku-2026/u/undefined/');
  });

  it('userId が数値なら文字列化されて入る', () => {
    expect(pagePath(0)).toBe('/live/event/kouhaku-2026/u/0/');
    expect(pagePath(123)).toBe('/live/event/kouhaku-2026/u/123/');
  });

  it('userId の空白・スラッシュ・記号はエンコードされずそのまま入る', () => {
    expect(pagePath('a b')).toBe('/live/event/kouhaku-2026/u/a b/');
    expect(pagePath('a/b')).toBe('/live/event/kouhaku-2026/u/a/b/');
    expect(pagePath('a&b=c')).toBe('/live/event/kouhaku-2026/u/a&b=c/');
    expect(pagePath('a?b#c')).toBe('/live/event/kouhaku-2026/u/a?b#c/');
  });

  it('全角文字と絵文字はそのまま入る', () => {
    expect(pagePath('ユーザー１２３')).toBe('/live/event/kouhaku-2026/u/ユーザー１２３/');
    expect(pagePath('🎤✨')).toBe('/live/event/kouhaku-2026/u/🎤✨/');
    expect(pagePath('ＡＢＣａｂｃ')).toBe('/live/event/kouhaku-2026/u/ＡＢＣａｂｃ/');
  });

  it('巨大な userId でも切り捨てられない', () => {
    const longId = 'a'.repeat(5000);
    expect(pagePath(longId)).toBe(`/live/event/kouhaku-2026/u/${longId}/`);
    const longJa = 'あ'.repeat(2000);
    expect(pagePath(longJa)).toBe(`/live/event/kouhaku-2026/u/${longJa}/`);
  });
});

describe('sharePageUrl', () => {
  it('末尾スラッシュなしの siteUrl にパスと openExternalBrowser=1 が付く', () => {
    expect(sharePageUrl(SITE, 'test-user-1')).toBe(
      'https://example.com/live/event/kouhaku-2026/u/test-user-1/?openExternalBrowser=1'
    );
  });

  it('siteUrl の末尾スラッシュは1つ取り除かれ結果は同じになる', () => {
    expect(sharePageUrl('https://example.com/', 'test-user-1')).toBe(
      'https://example.com/live/event/kouhaku-2026/u/test-user-1/?openExternalBrowser=1'
    );
  });

  it('siteUrl にパスがある場合はその後ろにパスが続く', () => {
    expect(sharePageUrl('https://example.com/base', 'test-user-1')).toBe(
      'https://example.com/base/live/event/kouhaku-2026/u/test-user-1/?openExternalBrowser=1'
    );
    expect(sharePageUrl('https://example.com/base/', 'test-user-1')).toBe(
      'https://example.com/base/live/event/kouhaku-2026/u/test-user-1/?openExternalBrowser=1'
    );
  });

  it('http の siteUrl もそのまま使われる', () => {
    expect(sharePageUrl('http://example.com', 'test-user-1')).toBe(
      'http://example.com/live/event/kouhaku-2026/u/test-user-1/?openExternalBrowser=1'
    );
  });

  it('大文字のスキームとホストは URL として正規化される', () => {
    expect(sharePageUrl('HTTPS://EXAMPLE.COM', 'test-user-1')).toBe(
      'https://example.com/live/event/kouhaku-2026/u/test-user-1/?openExternalBrowser=1'
    );
  });

  it('eventId を渡しても登録外なら kouhaku-2026 のパスになる', () => {
    expect(sharePageUrl(SITE, 'test-user-1', 'other-2027')).toBe(
      'https://example.com/live/event/kouhaku-2026/u/test-user-1/?openExternalBrowser=1'
    );
    expect(sharePageUrl(SITE, 'test-user-1', 'kouhaku-2026')).toBe(
      'https://example.com/live/event/kouhaku-2026/u/test-user-1/?openExternalBrowser=1'
    );
  });

  it('userId が空文字なら u の後ろが空の URL になる', () => {
    expect(sharePageUrl(SITE, '')).toBe(
      'https://example.com/live/event/kouhaku-2026/u//?openExternalBrowser=1'
    );
  });

  it('userId の空白は %20 にエンコードされる', () => {
    expect(sharePageUrl(SITE, 'a b')).toBe(
      'https://example.com/live/event/kouhaku-2026/u/a%20b/?openExternalBrowser=1'
    );
  });

  it('userId の日本語と絵文字はパーセントエンコードされる', () => {
    expect(sharePageUrl(SITE, 'あ')).toBe(
      'https://example.com/live/event/kouhaku-2026/u/%E3%81%82/?openExternalBrowser=1'
    );
    expect(sharePageUrl(SITE, '🎤')).toBe(
      'https://example.com/live/event/kouhaku-2026/u/%F0%9F%8E%A4/?openExternalBrowser=1'
    );
  });

  it('userId のスラッシュはパス区切りとして残る', () => {
    expect(sharePageUrl(SITE, 'a/b')).toBe(
      'https://example.com/live/event/kouhaku-2026/u/a/b/?openExternalBrowser=1'
    );
  });

  it('返り値は URL として読め openExternalBrowser は 1 である', () => {
    const parsed = new URL(sharePageUrl(SITE, 'test-user-1'));
    expect(parsed.searchParams.get('openExternalBrowser')).toBe('1');
    expect(parsed.pathname).toBe('/live/event/kouhaku-2026/u/test-user-1/');
  });

  it('siteUrl が空 / null / undefined / URLでない場合は TypeError を投げる', () => {
    expect(() => sharePageUrl('', 'test-user-1')).toThrow(TypeError);
    expect(() => sharePageUrl(null, 'test-user-1')).toThrow(TypeError);
    expect(() => sharePageUrl(undefined, 'test-user-1')).toThrow(TypeError);
    expect(() => sharePageUrl('example', 'test-user-1')).toThrow(TypeError);
    expect(() => sharePageUrl('/relative/path', 'test-user-1')).toThrow(TypeError);
    expect(() => sharePageUrl('://example.com', 'test-user-1')).toThrow(TypeError);
  });

  it('巨大な userId でも URL が組み立てられる', () => {
    const longId = 'a'.repeat(2000);
    expect(sharePageUrl(SITE, longId)).toBe(
      `https://example.com/live/event/kouhaku-2026/u/${longId}/?openExternalBrowser=1`
    );
  });
});

describe('buildShareText', () => {
  it('基本形は5行＋公式更新行になる', () => {
    expect(buildShareText(makeEntry(), '2026年11月21日更新分')).toBe(
      [
        '紅白歌枠合戦2026 紅組 2位',
        'テスト配信者Ａ',
        '公式スコア 12,345pt',
        '1位まであと 300 pt',
        '前回の公式更新から +150pt',
        '公式更新: 2026年11月21日更新分',
        '公式の順位を元にした応援ページ'
      ].join('\n')
    );
  });

  it('公式更新ラベルが空ならその行は入らない', () => {
    const expected = [
      '紅白歌枠合戦2026 紅組 2位',
      'テスト配信者Ａ',
      '公式スコア 12,345pt',
      '1位まであと 300 pt',
      '前回の公式更新から +150pt',
      '公式の順位を元にした応援ページ'
    ].join('\n');
    expect(buildShareText(makeEntry(), '')).toBe(expected);
    expect(buildShareText(makeEntry(), null)).toBe(expected);
    expect(buildShareText(makeEntry(), undefined)).toBe(expected);
  });

  it('公式更新ラベルが空白1文字でも真値として行が入る', () => {
    expect(buildShareText(makeEntry({ scoreDelta: null }), ' ')).toContain('\n公式更新:  \n');
  });

  it('末尾に改行は付かない', () => {
    expect(buildShareText(makeEntry(), 'x').endsWith('\n')).toBe(false);
  });

  it('1位なら差分行は「首位」になる', () => {
    expect(buildShareText(makeEntry({ rank: 1, gapToNext: 999, nextRank: 2 }), '')).toContain(
      '\n首位\n'
    );
  });

  it('gapToNext が null なら順位にかかわらず「首位」になる', () => {
    expect(
      buildShareText(makeEntry({ rank: 5, gapToNext: null, nextRank: 4 }), '')
    ).toContain('\n首位\n');
  });

  it('nextRank が null なら「首位」になる', () => {
    expect(
      buildShareText(makeEntry({ rank: 5, gapToNext: 100, nextRank: null }), '')
    ).toContain('\n首位\n');
  });

  it('gapToNext が 0 なら同点の文になる', () => {
    expect(
      buildShareText(makeEntry({ rank: 2, gapToNext: 0, nextRank: 1 }), '')
    ).toContain('\n1位と同点\n');
  });

  it('gapToNext は桁区切りされる', () => {
    expect(
      buildShareText(makeEntry({ rank: 3, gapToNext: 1234567, nextRank: 2 }), '')
    ).toContain('\n2位まであと 1,234,567 pt\n');
  });

  it('gapToNext / nextRank が undefined なら null 扱いにはならずそのまま文が作られる', () => {
    expect(
      buildShareText(
        makeEntry({ rank: 2, gapToNext: undefined, nextRank: undefined, scoreDelta: null }),
        ''
      )
    ).toContain('\nundefined位まであと 0 pt\n');
  });

  it('scoreDelta が null のときだけ伸びの行が入らない', () => {
    expect(buildShareText(makeEntry({ scoreDelta: null }), '')).not.toContain(
      '前回の公式更新から'
    );
  });

  it('scoreDelta が 0 なら ±0pt の行が入る', () => {
    expect(buildShareText(makeEntry({ scoreDelta: 0 }), '')).toContain(
      '\n前回の公式更新から ±0pt\n'
    );
  });

  it('scoreDelta が負なら全角マイナス記号で表示される', () => {
    expect(buildShareText(makeEntry({ scoreDelta: -250 }), '')).toContain(
      '\n前回の公式更新から −250pt\n'
    );
    expect(buildShareText(makeEntry({ scoreDelta: -12345 }), '')).toContain(
      '\n前回の公式更新から −12,345pt\n'
    );
  });

  it('scoreDelta が undefined なら null ではないので ±0pt の行が入る', () => {
    expect(buildShareText(makeEntry({ scoreDelta: undefined }), '')).toContain(
      '\n前回の公式更新から ±0pt\n'
    );
  });

  it('score の桁区切りと境界値', () => {
    expect(buildShareText(makeEntry({ score: 0 }), '')).toContain('\n公式スコア 0pt\n');
    expect(buildShareText(makeEntry({ score: 999 }), '')).toContain('\n公式スコア 999pt\n');
    expect(buildShareText(makeEntry({ score: 1000 }), '')).toContain(
      '\n公式スコア 1,000pt\n'
    );
    expect(buildShareText(makeEntry({ score: 1000000 }), '')).toContain(
      '\n公式スコア 1,000,000pt\n'
    );
    expect(buildShareText(makeEntry({ score: -1000 }), '')).toContain(
      '\n公式スコア -1,000pt\n'
    );
  });

  it('score が数でない場合は 0 として表示される', () => {
    expect(buildShareText(makeEntry({ score: null }), '')).toContain('\n公式スコア 0pt\n');
    expect(buildShareText(makeEntry({ score: undefined }), '')).toContain(
      '\n公式スコア 0pt\n'
    );
    expect(buildShareText(makeEntry({ score: NaN }), '')).toContain('\n公式スコア 0pt\n');
    expect(buildShareText(makeEntry({ score: '5000' }), '')).toContain(
      '\n公式スコア 5,000pt\n'
    );
  });

  it('team が shiro なら白組になる', () => {
    expect(buildShareText(makeEntry({ team: 'shiro' }), '')).toContain(
      '紅白歌枠合戦2026 白組 2位'
    );
  });

  it('未知の team / 空 / null は白組に倒れる', () => {
    expect(buildShareText(makeEntry({ team: 'green' }), '')).toContain(
      '紅白歌枠合戦2026 白組 2位'
    );
    expect(buildShareText(makeEntry({ team: '' }), '')).toContain(
      '紅白歌枠合戦2026 白組 2位'
    );
    expect(buildShareText(makeEntry({ team: null }), '')).toContain(
      '紅白歌枠合戦2026 白組 2位'
    );
    expect(buildShareText(makeEntry({ team: undefined }), '')).toContain(
      '紅白歌枠合戦2026 白組 2位'
    );
  });

  it('rank の境界値はそのまま「位」に付く', () => {
    expect(buildShareText(makeEntry({ rank: 0 }), '')).toContain('紅白歌枠合戦2026 紅組 0位');
    expect(buildShareText(makeEntry({ rank: -1 }), '')).toContain(
      '紅白歌枠合戦2026 紅組 -1位'
    );
    expect(buildShareText(makeEntry({ rank: undefined }), '')).toContain(
      '紅白歌枠合戦2026 紅組 undefined位'
    );
  });

  it('displayName が空 / null / undefined なら2行目は空行になる', () => {
    expect(buildShareText(makeEntry({ displayName: '' }), '').split('\n')[1]).toBe('');
    expect(buildShareText(makeEntry({ displayName: null }), '').split('\n')[1]).toBe('');
    expect(buildShareText(makeEntry({ displayName: undefined }), '').split('\n')[1]).toBe('');
  });

  it('displayName の絵文字・改行はそのまま含まれる', () => {
    expect(buildShareText(makeEntry({ displayName: '🎤テスト✨' }), '')).toContain(
      '\n🎤テスト✨\n'
    );
    expect(buildShareText(makeEntry({ displayName: '1行目\n2行目' }), '')).toContain(
      '\n1行目\n2行目\n'
    );
  });

  it('巨大な displayName でも切り捨てられない', () => {
    const longName = 'あ'.repeat(10000);
    expect(buildShareText(makeEntry({ displayName: longName }), '')).toContain(longName);
  });

  it('カスタム event の name と groups のラベルが使われる', () => {
    const event = {
      id: 'custom-2027',
      name: 'カスタムイベント2027',
      groups: [
        { id: 'aka', label: '赤チーム' },
        { id: 'shiro', label: '白チーム' }
      ]
    };
    expect(buildShareText(makeEntry({ team: 'aka' }), '', event)).toContain(
      'カスタムイベント2027 赤チーム 2位'
    );
    expect(buildShareText(makeEntry({ team: 'shiro' }), '', event)).toContain(
      'カスタムイベント2027 白チーム 2位'
    );
    expect(buildShareText(makeEntry({ team: 'blue' }), '', event)).toContain(
      'カスタムイベント2027 白組 2位'
    );
  });

  it('カスタム event の name が空ならイベント名はデフォルトになるがラベルはカスタムが使われる', () => {
    const event = {
      id: 'custom-2027',
      name: '',
      groups: [{ id: 'aka', label: '赤チーム' }]
    };
    expect(buildShareText(makeEntry({ team: 'aka' }), '', event)).toContain(
      '紅白歌枠合戦2026 赤チーム 2位'
    );
  });

  it('event が文字列や数値なら無視されデフォルトのイベントになる', () => {
    expect(buildShareText(makeEntry(), '', 'kouhaku-2026')).toContain(
      '紅白歌枠合戦2026 紅組 2位'
    );
    expect(buildShareText(makeEntry(), '', 42)).toContain('紅白歌枠合戦2026 紅組 2位');
    expect(buildShareText(makeEntry(), '', null)).toContain('紅白歌枠合戦2026 紅組 2位');
  });

  it('groups を持たないオブジェクトを event に渡すと TypeError を投げる', () => {
    expect(() => buildShareText(makeEntry(), '', { name: '名前だけのイベント' })).toThrow(
      TypeError
    );
  });

  it('entry が null / undefined なら TypeError を投げる', () => {
    expect(() => buildShareText(null, '')).toThrow(TypeError);
    expect(() => buildShareText(undefined, '')).toThrow(TypeError);
  });
});

describe('lineShareUrl', () => {
  it('pageUrl が encodeURIComponent されて url パラメータになる', () => {
    expect(lineShareUrl('https://example.com/a?x=1&y=2')).toBe(
      'https://social-plugins.line.me/lineit/share?url=https%3A%2F%2Fexample.com%2Fa%3Fx%3D1%26y%3D2'
    );
  });

  it('クエリのない URL でもコロンとスラッシュはエンコードされる', () => {
    expect(lineShareUrl('https://example.com/')).toBe(
      'https://social-plugins.line.me/lineit/share?url=https%3A%2F%2Fexample.com%2F'
    );
  });

  it('空文字なら url パラメータは空になる', () => {
    expect(lineShareUrl('')).toBe('https://social-plugins.line.me/lineit/share?url=');
  });

  it('null / undefined は文字列化されてエンコードされる', () => {
    expect(lineShareUrl(null)).toBe(
      'https://social-plugins.line.me/lineit/share?url=null'
    );
    expect(lineShareUrl(undefined)).toBe(
      'https://social-plugins.line.me/lineit/share?url=undefined'
    );
  });

  it('空白と改行は %20 と %0A になる', () => {
    expect(lineShareUrl('a b\nc\rd')).toBe(
      'https://social-plugins.line.me/lineit/share?url=a%20b%0Ac%0Dd'
    );
  });

  it('日本語・全角・絵文字はパーセントエンコードされる', () => {
    expect(lineShareUrl('あ')).toBe(
      'https://social-plugins.line.me/lineit/share?url=%E3%81%82'
    );
    expect(lineShareUrl('Ａ')).toBe(
      'https://social-plugins.line.me/lineit/share?url=%EF%BC%A1'
    );
    expect(lineShareUrl('🎤')).toBe(
      'https://social-plugins.line.me/lineit/share?url=%F0%9F%8E%A4'
    );
  });

  it('エンコード済みの文字列は二重にエンコードされる', () => {
    expect(lineShareUrl('a%20b')).toBe(
      'https://social-plugins.line.me/lineit/share?url=a%2520b'
    );
    expect(lineShareUrl('#fragment')).toBe(
      'https://social-plugins.line.me/lineit/share?url=%23fragment'
    );
  });

  it('巨大な文字列でも切り捨てられない', () => {
    const long = 'a'.repeat(10000);
    expect(lineShareUrl(long)).toBe(
      `https://social-plugins.line.me/lineit/share?url=${long}`
    );
  });
});

describe('buildShareLinks', () => {
  it('text / pageUrl / xUrl / lineUrl の4つを返す', () => {
    const entry = makeEntry();
    const links = buildShareLinks(entry, SITE, '2026年11月21日更新分');
    const expectedText = [
      '紅白歌枠合戦2026 紅組 2位',
      'テスト配信者Ａ',
      '公式スコア 12,345pt',
      '1位まであと 300 pt',
      '前回の公式更新から +150pt',
      '公式更新: 2026年11月21日更新分',
      '公式の順位を元にした応援ページ'
    ].join('\n');
    const expectedPageUrl =
      'https://example.com/live/event/kouhaku-2026/u/test-user-1/?openExternalBrowser=1';
    expect(Object.keys(links)).toEqual(['text', 'pageUrl', 'xUrl', 'lineUrl']);
    expect(links.text).toBe(expectedText);
    expect(links.pageUrl).toBe(expectedPageUrl);
    expect(links.lineUrl).toBe(
      `https://social-plugins.line.me/lineit/share?url=${encodeURIComponent(expectedPageUrl)}`
    );
    expect(links.xUrl).toBe(
      `https://x.com/intent/post?text=${encodeURIComponent(expectedText)}&url=${encodeURIComponent(expectedPageUrl)}`
    );
  });

  it('xUrl は text が先で url が後という順序になる', () => {
    const links = buildShareLinks(makeEntry(), SITE, '');
    expect(links.xUrl.startsWith('https://x.com/intent/post?text=')).toBe(true);
    expect(links.xUrl).toContain(`&url=${encodeURIComponent(links.pageUrl)}`);
    expect(links.xUrl).toContain('%0A');
  });

  it('event が null なら pageUrl はデフォルトイベントで作られる', () => {
    const links = buildShareLinks(makeEntry(), SITE, '', null);
    expect(links.pageUrl).toBe(
      'https://example.com/live/event/kouhaku-2026/u/test-user-1/?openExternalBrowser=1'
    );
  });

  it('カスタム event は text に反映されるが pageUrl は登録済みイベントにフォールバックする', () => {
    const event = {
      id: 'custom-2027',
      name: 'カスタムイベント2027',
      groups: [
        { id: 'aka', label: '赤チーム' },
        { id: 'shiro', label: '白チーム' }
      ]
    };
    const links = buildShareLinks(makeEntry(), SITE, '', event);
    expect(links.text).toContain('カスタムイベント2027 赤チーム 2位');
    expect(links.pageUrl).toBe(
      'https://example.com/live/event/kouhaku-2026/u/test-user-1/?openExternalBrowser=1'
    );
  });

  it('event に id が無い場合はデフォルトイベントの pageUrl になる', () => {
    const event = {
      name: '名前だけのイベント',
      groups: [{ id: 'aka', label: '赤チーム' }]
    };
    const links = buildShareLinks(makeEntry(), SITE, '', event);
    expect(links.pageUrl).toBe(
      'https://example.com/live/event/kouhaku-2026/u/test-user-1/?openExternalBrowser=1'
    );
    expect(links.text).toContain('名前だけのイベント 赤チーム 2位');
  });

  it('siteUrl の末尾スラッシュがあっても pageUrl は同じになる', () => {
    expect(buildShareLinks(makeEntry(), 'https://example.com/', '').pageUrl).toBe(
      buildShareLinks(makeEntry(), SITE, '').pageUrl
    );
  });

  it('絵文字の userId は pageUrl でエンコードされ xUrl / lineUrl ではさらにエンコードされる', () => {
    const links = buildShareLinks(makeEntry({ userId: '🎤' }), SITE, '');
    expect(links.pageUrl).toBe(
      'https://example.com/live/event/kouhaku-2026/u/%F0%9F%8E%A4/?openExternalBrowser=1'
    );
    expect(links.lineUrl).toBe(
      `https://social-plugins.line.me/lineit/share?url=${encodeURIComponent(links.pageUrl)}`
    );
    expect(links.lineUrl).toContain('%25F0%259F%258E%25A4');
    expect(links.xUrl).toContain(`url=${encodeURIComponent(links.pageUrl)}`);
  });

  it('scoreDelta が null の場合は text に伸びの行が入らない', () => {
    const links = buildShareLinks(makeEntry({ scoreDelta: null }), SITE, '');
    expect(links.text).not.toContain('前回の公式更新から');
    expect(links.text.split('\n')).toHaveLength(5);
  });

  it('不正な siteUrl では TypeError を投げる', () => {
    expect(() => buildShareLinks(makeEntry(), '', '')).toThrow(TypeError);
    expect(() => buildShareLinks(makeEntry(), null, '')).toThrow(TypeError);
    expect(() => buildShareLinks(makeEntry(), 'not-a-url', '')).toThrow(TypeError);
  });

  it('entry が null なら TypeError を投げる', () => {
    expect(() => buildShareLinks(null, SITE, '')).toThrow(TypeError);
    expect(() => buildShareLinks(undefined, SITE, '')).toThrow(TypeError);
  });

  it('巨大な displayName でも text と xUrl が組み立てられる', () => {
    const longName = 'あ'.repeat(5000);
    const links = buildShareLinks(makeEntry({ displayName: longName }), SITE, '');
    expect(links.text).toContain(longName);
    expect(links.xUrl).toContain(encodeURIComponent(longName));
    expect(links.lineUrl).toBe(lineShareUrl(links.pageUrl));
  });
});