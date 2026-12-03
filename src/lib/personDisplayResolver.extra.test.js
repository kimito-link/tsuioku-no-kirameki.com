import { describe, it, expect, vi, afterEach } from 'vitest';
import {
  setPersonDisplayResolver,
  getPersonDisplayResolver,
  resolvePersonDisplay,
  stripInternalNumericId,
  isSafeForeignProfileUrl,
  foreignPersonDisplay,
  seatTitleFor,
  seatLinkFor,
  INTERNAL_UID_RE,
} from './personDisplayResolver.js';

const originalResolver = getPersonDisplayResolver();

afterEach(() => {
  setPersonDisplayResolver(originalResolver);
  INTERNAL_UID_RE.lastIndex = 0;
  vi.restoreAllMocks();
});

describe('INTERNAL_UID_RE', () => {
  it('8 から始まる 10 桁だけに一致する', () => {
    expect('8004919137'.match(INTERNAL_UID_RE)).toEqual(['8004919137']);
    expect('8999999999'.match(INTERNAL_UID_RE)).toEqual(['8999999999']);
    expect('8000000000'.match(INTERNAL_UID_RE)).toEqual(['8000000000']);
  });

  it('9 桁・11 桁・8 以外から始まる数字には一致しない', () => {
    expect('800491913'.match(INTERNAL_UID_RE)).toBeNull();
    expect('80049191370'.match(INTERNAL_UID_RE)).toBeNull();
    expect('9004919137'.match(INTERNAL_UID_RE)).toBeNull();
    expect('7004919137'.match(INTERNAL_UID_RE)).toBeNull();
  });

  it('前後に数字が続く場合は一致しない', () => {
    expect('18004919137'.match(INTERNAL_UID_RE)).toBeNull();
    expect('80049191371'.match(INTERNAL_UID_RE)).toBeNull();
    expect('1238004919137456'.match(INTERNAL_UID_RE)).toBeNull();
  });

  it('前後が数字以外なら文章中でも一致する', () => {
    expect('x8004919137y'.match(INTERNAL_UID_RE)).toEqual(['8004919137']);
    expect('（8004919137）'.match(INTERNAL_UID_RE)).toEqual(['8004919137']);
    expect(' 8004919137 '.match(INTERNAL_UID_RE)).toEqual(['8004919137']);
  });

  it('複数の内部 ID をすべて拾う', () => {
    expect('8000000000 と 8111111111'.match(INTERNAL_UID_RE)).toEqual([
      '8000000000',
      '8111111111',
    ]);
  });

  it('全角数字には一致しない', () => {
    expect('８００４９１９１３７'.match(INTERNAL_UID_RE)).toBeNull();
  });

  it('空文字・null 相当の文字列には一致しない', () => {
    expect(''.match(INTERNAL_UID_RE)).toBeNull();
    expect('null'.match(INTERNAL_UID_RE)).toBeNull();
    expect('undefined'.match(INTERNAL_UID_RE)).toBeNull();
  });

  it('g フラグ付きで source が想定どおりである', () => {
    expect(INTERNAL_UID_RE.flags).toContain('g');
    expect(INTERNAL_UID_RE.source).toBe('(?<!\\d)8\\d{9}(?!\\d)');
  });
});

describe('stripInternalNumericId', () => {
  it('括弧内の内部 ID を公開ラベルに置き換える', () => {
    expect(stripInternalNumericId('テスト名（8004919137）', '@test_handle')).toBe(
      'テスト名（@test_handle）',
    );
    expect(stripInternalNumericId('テスト名 (8004919137)', '@test_handle')).toBe(
      'テスト名（@test_handle）',
    );
    expect(stripInternalNumericId('テスト名（ 8004919137 ）', '@test_handle')).toBe(
      'テスト名（@test_handle）',
    );
    expect(stripInternalNumericId('テスト名(8004919137）', '@test_handle')).toBe(
      'テスト名（@test_handle）',
    );
  });

  it('ラベルが無ければ括弧ごと取り除く', () => {
    expect(stripInternalNumericId('テスト名（8004919137）')).toBe('テスト名');
    expect(stripInternalNumericId('テスト名（8004919137）', '')).toBe('テスト名');
    expect(stripInternalNumericId('テスト名 (8004919137)', '')).toBe('テスト名');
    expect(stripInternalNumericId('（8004919137）', '')).toBe('');
  });

  it('パイプ区切りの内部 ID はラベルがあっても付け足さず取り除く', () => {
    expect(stripInternalNumericId('テスト名 | 8004919137', '@test_handle')).toBe('テスト名');
    expect(stripInternalNumericId('テスト名|8004919137', '@test_handle')).toBe('テスト名');
    expect(stripInternalNumericId('テスト名 ｜ 8004919137', '@test_handle')).toBe('テスト名');
    expect(stripInternalNumericId('テスト名｜8004919137')).toBe('テスト名');
  });

  it('単独の内部 ID はラベルに置き換わり、ラベルが無ければ消える', () => {
    expect(stripInternalNumericId('8004919137', '@test_handle')).toBe('@test_handle');
    expect(stripInternalNumericId('8004919137')).toBe('');
    expect(stripInternalNumericId('8004919137', '')).toBe('');
  });

  it('ID: / ID： 付きはタグを残してラベルに置き換える', () => {
    expect(stripInternalNumericId('ID: 8004919137', '@test_handle')).toBe('ID: @test_handle');
    expect(stripInternalNumericId('ID:8004919137', '@test_handle')).toBe('ID:@test_handle');
    expect(stripInternalNumericId('ID：8004919137', '@test_handle')).toBe('ID：@test_handle');
    // スペースは保持される
    expect(stripInternalNumericId('ID： 8004919137', '@test_handle')).toBe('ID： @test_handle');
  });

  it('ID: 付きでラベルが無ければタグごと消える', () => {
    expect(stripInternalNumericId('ID: 8004919137')).toBe('');
    expect(stripInternalNumericId('ID：8004919137')).toBe('');
  });

  it('文章中の内部 ID を置き換え、前後の空白を詰める', () => {
    expect(stripInternalNumericId('前 8004919137 後', '@test_handle')).toBe('前 @test_handle 後');
    expect(stripInternalNumericId('前 8004919137 後')).toBe('前 後');
    expect(stripInternalNumericId('前  8004919137  後')).toBe('前 後');
  });

  it('複数の内部 ID をすべて処理する', () => {
    expect(stripInternalNumericId('8000000000 8111111111', '@test_handle')).toBe(
      '@test_handle @test_handle',
    );
    expect(
      stripInternalNumericId('テスト名（8000000000）（8111111111）', '@test_handle'),
    ).toBe('テスト名（@test_handle）（@test_handle）');
  });

  it('内部 ID でない数字はそのまま残す', () => {
    expect(stripInternalNumericId('テスト名（800491913）')).toBe('テスト名（800491913）');
    expect(stripInternalNumericId('テスト名（80049191370）')).toBe('テスト名（80049191370）');
    expect(stripInternalNumericId('テスト名（9004919137）')).toBe('テスト名（9004919137）');
    expect(stripInternalNumericId('番号 1234567890')).toBe('番号 1234567890');
    expect(stripInternalNumericId('18004919137')).toBe('18004919137');
  });

  it('null / undefined / 空文字は空文字になる', () => {
    expect(stripInternalNumericId(null)).toBe('');
    expect(stripInternalNumericId(undefined)).toBe('');
    expect(stripInternalNumericId('')).toBe('');
    expect(stripInternalNumericId(null, '@test_handle')).toBe('');
    expect(stripInternalNumericId(undefined, '@test_handle')).toBe('');
  });

  it('数値入力は文字列化してから処理する', () => {
    expect(stripInternalNumericId(8004919137, '@test_handle')).toBe('@test_handle');
    expect(stripInternalNumericId(8004919137)).toBe('');
    expect(stripInternalNumericId(0)).toBe('0');
    expect(stripInternalNumericId(123)).toBe('123');
  });

  it('ラベルの null / 数値も文字列化される', () => {
    expect(stripInternalNumericId('8004919137', null)).toBe('');
    expect(stripInternalNumericId('8004919137', undefined)).toBe('');
    expect(stripInternalNumericId('8004919137', 123)).toBe('123');
  });

  it('前後の空白を trim し、連続空白を 1 つに詰める', () => {
    expect(stripInternalNumericId('  テスト名  ')).toBe('テスト名');
    expect(stripInternalNumericId('テスト  名')).toBe('テスト 名');
    expect(stripInternalNumericId('   ')).toBe('');
  });

  it('全角文字・絵文字は保持される', () => {
    expect(stripInternalNumericId('テスト😀（8004919137）', '@handle😀')).toBe(
      'テスト😀（@handle😀）',
    );
    expect(stripInternalNumericId('全角テスト８００４９１９１３７')).toBe(
      '全角テスト８００４９１９１３７',
    );
    expect(stripInternalNumericId('😀😀😀')).toBe('😀😀😀');
  });

  it('巨大な文字列でも内部 ID だけを処理する', () => {
    const long = 'あ'.repeat(10000);
    expect(stripInternalNumericId(long)).toBe(long);
    expect(stripInternalNumericId(`${long}（8004919137）`, '@test_handle')).toBe(
      `${long}（@test_handle）`,
    );
    // 連続した数字は(?<!\d)と(?!\d)の条件で一致しないため、そのまま残る
    expect(stripInternalNumericId('8004919137'.repeat(100))).toBe('8004919137'.repeat(100));
  });

  it('内部 ID を含まない文字列はそのまま返す', () => {
    expect(stripInternalNumericId('普通のテスト名')).toBe('普通のテスト名');
    expect(stripInternalNumericId('@test_handle')).toBe('@test_handle');
  });
});

describe('isSafeForeignProfileUrl', () => {
  it('各サービスの正規ホストの https URL を許可する', () => {
    expect(isSafeForeignProfileUrl('https://www.youtube.com/@test_handle', 'youtube')).toBe(true);
    expect(isSafeForeignProfileUrl('https://youtube.com/@test_handle', 'youtube')).toBe(true);
    expect(isSafeForeignProfileUrl('https://m.youtube.com/@test_handle', 'youtube')).toBe(true);
    expect(isSafeForeignProfileUrl('https://www.twitch.tv/test_handle', 'twitch')).toBe(true);
    expect(isSafeForeignProfileUrl('https://twitch.tv/test_handle', 'twitch')).toBe(true);
    expect(isSafeForeignProfileUrl('https://kick.com/test_handle', 'kick')).toBe(true);
    expect(isSafeForeignProfileUrl('https://www.kick.com/test_handle', 'kick')).toBe(true);
    expect(isSafeForeignProfileUrl('https://twitcasting.tv/test_handle', 'twitcasting')).toBe(true);
    expect(isSafeForeignProfileUrl('https://whowatch.tv/test_handle', 'whowatch')).toBe(true);
    expect(isSafeForeignProfileUrl('https://mixch.tv/test_handle', 'mixch')).toBe(true);
    expect(isSafeForeignProfileUrl('https://www.tiktok.com/@test_handle', 'tiktok')).toBe(true);
    expect(isSafeForeignProfileUrl('https://abema.tv/test_handle', 'abema')).toBe(true);
  });

  it('前後の空白は trim して判定する', () => {
    expect(isSafeForeignProfileUrl('  https://www.youtube.com/@test_handle  ', 'youtube')).toBe(
      true,
    );
    expect(isSafeForeignProfileUrl('\nhttps://twitch.tv/test_handle\t', 'twitch')).toBe(true);
  });

  it('http は許可しない', () => {
    expect(isSafeForeignProfileUrl('http://www.youtube.com/@test_handle', 'youtube')).toBe(false);
    expect(isSafeForeignProfileUrl('http://twitch.tv/test_handle', 'twitch')).toBe(false);
  });

  it('javascript: / data: / その他スキームは許可しない', () => {
    expect(isSafeForeignProfileUrl('javascript:alert(1)', 'youtube')).toBe(false);
    expect(isSafeForeignProfileUrl('data:text/html;base64,PHNjcmlwdD4=', 'youtube')).toBe(false);
    expect(isSafeForeignProfileUrl('ftp://www.youtube.com/@test_handle', 'youtube')).toBe(false);
    expect(isSafeForeignProfileUrl('//www.youtube.com/@test_handle', 'youtube')).toBe(false);
  });

  it('相対パス・ホストなし・壊れた URL は許可しない', () => {
    expect(isSafeForeignProfileUrl('/@test_handle', 'youtube')).toBe(false);
    expect(isSafeForeignProfileUrl('@test_handle', 'youtube')).toBe(false);
    expect(isSafeForeignProfileUrl('www.youtube.com/@test_handle', 'youtube')).toBe(false);
    expect(isSafeForeignProfileUrl('https://', 'youtube')).toBe(false);
    expect(isSafeForeignProfileUrl('https://www.youtube.com/@test handle', 'youtube')).toBe(true);
  });

  it('空白入り・空白のみ・空文字・null・undefined は許可しない', () => {
    expect(isSafeForeignProfileUrl('', 'youtube')).toBe(false);
    expect(isSafeForeignProfileUrl('   ', 'youtube')).toBe(false);
    expect(isSafeForeignProfileUrl(null, 'youtube')).toBe(false);
    expect(isSafeForeignProfileUrl(undefined, 'youtube')).toBe(false);
    expect(isSafeForeignProfileUrl(0, 'youtube')).toBe(false);
    expect(isSafeForeignProfileUrl(12345, 'youtube')).toBe(false);
  });

  it('他サービスのホストは許可しない', () => {
    expect(isSafeForeignProfileUrl('https://twitch.tv/test_handle', 'youtube')).toBe(false);
    expect(isSafeForeignProfileUrl('https://www.youtube.com/@test_handle', 'twitch')).toBe(false);
    expect(isSafeForeignProfileUrl('https://www.nicovideo.jp/user/123456', 'youtube')).toBe(false);
    expect(isSafeForeignProfileUrl('https://www.nicovideo.jp/user/123456', 'niconico')).toBe(false);
  });

  it('似せたホスト・サブドメイン詐称は許可しない', () => {
    expect(isSafeForeignProfileUrl('https://www.youtube.com.evil.example/@x', 'youtube')).toBe(
      false,
    );
    expect(isSafeForeignProfileUrl('https://evil-youtube.com/@x', 'youtube')).toBe(false);
    expect(isSafeForeignProfileUrl('https://sub.www.youtube.com/@x', 'youtube')).toBe(false);
  });

  it('資格情報つき URL は許可しない', () => {
    expect(isSafeForeignProfileUrl('https://user:pass@www.youtube.com/@x', 'youtube')).toBe(false);
    expect(isSafeForeignProfileUrl('https://user@www.youtube.com/@x', 'youtube')).toBe(false);
    expect(isSafeForeignProfileUrl('https://:pass@twitch.tv/x', 'twitch')).toBe(false);
  });

  it('SHOWROOM は常に許可しない', () => {
    expect(isSafeForeignProfileUrl('https://www.showroom-live.com/test_room', 'showroom')).toBe(
      false,
    );
    expect(isSafeForeignProfileUrl('https://www.youtube.com/@x', 'showroom')).toBe(false);
  });

  it('未知・空・大文字違いの platformId は許可しない', () => {
    expect(isSafeForeignProfileUrl('https://www.youtube.com/@x', 'unknown')).toBe(false);
    expect(isSafeForeignProfileUrl('https://www.youtube.com/@x', '')).toBe(false);
    expect(isSafeForeignProfileUrl('https://www.youtube.com/@x', undefined)).toBe(false);
    expect(isSafeForeignProfileUrl('https://www.youtube.com/@x', null)).toBe(false);
    expect(isSafeForeignProfileUrl('https://www.youtube.com/@x', 'YouTube')).toBe(false);
    expect(isSafeForeignProfileUrl('https://www.youtube.com/@x', 'YOUTUBE')).toBe(false);
  });

  it('ホスト名の大文字・ポート・クエリ・フラグメントはホスト判定に影響しない', () => {
    expect(isSafeForeignProfileUrl('https://WWW.YOUTUBE.COM/@x', 'youtube')).toBe(true);
    expect(isSafeForeignProfileUrl('https://www.youtube.com:443/@x', 'youtube')).toBe(true);
    expect(isSafeForeignProfileUrl('https://www.youtube.com/@x?foo=bar#frag', 'youtube')).toBe(
      true,
    );
  });

  it('巨大な URL でもホストが合えば許可し、合わなければ拒否する', () => {
    const longPath = 'a'.repeat(5000);
    expect(isSafeForeignProfileUrl(`https://www.youtube.com/${longPath}`, 'youtube')).toBe(true);
    expect(isSafeForeignProfileUrl(`https://example.com/${longPath}`, 'youtube')).toBe(false);
  });
});

describe('foreignPersonDisplay', () => {
  it('内部 ID の人は名前と公開ラベルを入れ替えて出す', () => {
    expect(
      foreignPersonDisplay({
        uid: '8004919137',
        title: 'テスト名（8004919137）',
        idLine: 'ID: 8004919137',
        nameLine: 'テスト名',
        url: 'https://www.youtube.com/@test_handle',
        publicLabel: '@test_handle',
        platformId: 'youtube',
      }),
    ).toEqual({
      title: 'テスト名（@test_handle）',
      href: 'https://www.youtube.com/@test_handle',
      idLine: 'テスト名',
      nameLine: '@test_handle',
    });
  });

  it('名前が分からない場合は入れ替えず、idLine をラベルに置き換える', () => {
    expect(
      foreignPersonDisplay({
        uid: '8004919137',
        title: '',
        idLine: 'ID: 8004919137',
        nameLine: '',
        url: 'https://twitch.tv/test_handle',
        publicLabel: '@test_handle',
        platformId: 'twitch',
      }),
    ).toEqual({
      title: '名前未取得',
      href: 'https://twitch.tv/test_handle',
      idLine: '@test_handle',
      nameLine: '',
    });
  });

  it('ラベルが無ければ idLine の内部 ID を消す', () => {
    expect(
      foreignPersonDisplay({
        uid: '8004919137',
        title: 'テスト名（8004919137）',
        idLine: 'ID: 8004919137',
        nameLine: 'テスト名',
        url: '',
        publicLabel: '',
        platformId: 'youtube',
      }),
    ).toEqual({
      title: 'テスト名',
      href: '',
      idLine: '',
      nameLine: 'テスト名',
    });
  });

  it('名前とラベルが同じ場合は入れ替えない', () => {
    expect(
      foreignPersonDisplay({
        uid: '8004919137',
        title: '',
        idLine: '8004919137',
        nameLine: '@test_handle',
        url: '',
        publicLabel: '@test_handle',
        platformId: 'youtube',
      }),
    ).toEqual({
      title: '@test_handle',
      href: '',
      idLine: '@test_handle',
      nameLine: '@test_handle',
    });
  });

  it('idLine に内部 ID が無ければ idLine はそのまま残る', () => {
    expect(
      foreignPersonDisplay({
        uid: 'abc123',
        title: 'テスト名',
        idLine: '@public_id',
        nameLine: 'テスト名',
        url: 'https://kick.com/test_handle',
        publicLabel: '@test_handle',
        platformId: 'kick',
      }),
    ).toEqual({
      title: 'テスト名',
      href: 'https://kick.com/test_handle',
      idLine: '@public_id',
      nameLine: 'テスト名',
    });
  });

  it('title が空なら nameLine を title にし、両方空なら「名前未取得」', () => {
    expect(
      foreignPersonDisplay({
        uid: '8004919137',
        title: '',
        idLine: '',
        nameLine: 'テスト名',
        url: '',
        publicLabel: '',
        platformId: '',
      }).title,
    ).toBe('テスト名');
    expect(
      foreignPersonDisplay({
        uid: '8004919137',
        title: '',
        idLine: '',
        nameLine: '',
        url: '',
        publicLabel: '',
        platformId: '',
      }),
    ).toEqual({ title: '名前未取得', href: '', idLine: '', nameLine: '' });
  });

  it('空オブジェクトでも落ちずに「名前未取得」を返す', () => {
    expect(foreignPersonDisplay({})).toEqual({
      title: '名前未取得',
      href: '',
      idLine: '',
      nameLine: '',
    });
  });

  it('title の空括弧は取り除く', () => {
    expect(
      foreignPersonDisplay({
        uid: 'x1',
        title: 'テスト名（）',
        idLine: '',
        nameLine: 'テスト名',
        url: '',
        publicLabel: '',
        platformId: '',
      }).title,
    ).toBe('テスト名');
    expect(
      foreignPersonDisplay({
        uid: 'x1',
        title: 'テスト名( )',
        idLine: '',
        nameLine: 'テスト名',
        url: '',
        publicLabel: '',
        platformId: '',
      }).title,
    ).toBe('テスト名');
  });

  it('title のパイプ区切り内部 ID は付け足さず取り除く', () => {
    expect(
      foreignPersonDisplay({
        uid: '8004919137',
        title: 'テスト名 | 8004919137',
        idLine: '',
        nameLine: 'テスト名',
        url: '',
        publicLabel: '@test_handle',
        platformId: 'youtube',
      }).title,
    ).toBe('テスト名');
  });

  it('安全でない URL は href を空にする', () => {
    const base = {
      uid: '8004919137',
      title: 'テスト名',
      idLine: '',
      nameLine: 'テスト名',
      publicLabel: '@test_handle',
      platformId: 'youtube',
    };
    expect(foreignPersonDisplay({ ...base, url: 'http://www.youtube.com/@x' }).href).toBe('');
    expect(foreignPersonDisplay({ ...base, url: 'javascript:alert(1)' }).href).toBe('');
    expect(foreignPersonDisplay({ ...base, url: 'data:text/html,hi' }).href).toBe('');
    expect(foreignPersonDisplay({ ...base, url: '/@test_handle' }).href).toBe('');
    expect(foreignPersonDisplay({ ...base, url: 'https://www.nicovideo.jp/user/1' }).href).toBe('');
    expect(foreignPersonDisplay({ ...base, url: 'https://user:pass@www.youtube.com/@x' }).href).toBe(
      '',
    );
    expect(foreignPersonDisplay({ ...base, url: undefined }).href).toBe('');
    expect(foreignPersonDisplay({ ...base, url: null }).href).toBe('');
  });

  it('安全な URL は前後の空白を trim して href に入れる', () => {
    expect(
      foreignPersonDisplay({
        uid: '8004919137',
        title: 'テスト名',
        idLine: '',
        nameLine: 'テスト名',
        url: '  https://www.twitch.tv/test_handle  ',
        publicLabel: '@test_handle',
        platformId: 'twitch',
      }).href,
    ).toBe('https://www.twitch.tv/test_handle');
  });

  it('SHOWROOM は URL があっても href を空にする', () => {
    expect(
      foreignPersonDisplay({
        uid: '8004919137',
        title: 'テスト名',
        idLine: '',
        nameLine: 'テスト名',
        url: 'https://www.showroom-live.com/test_room',
        publicLabel: '@test_handle',
        platformId: 'showroom',
      }).href,
    ).toBe('');
  });

  it('nameLine 内の内部 ID もラベルに置き換わる（入れ替えが起きない場合）', () => {
    expect(
      foreignPersonDisplay({
        uid: '8004919137',
        title: 'テスト名',
        idLine: '通常のID行',
        nameLine: 'テスト名（8004919137）',
        url: '',
        publicLabel: '@test_handle',
        platformId: 'youtube',
      }).nameLine,
    ).toBe('テスト名（@test_handle）');
  });

  it('絵文字・全角文字を含む名前を保持する', () => {
    expect(
      foreignPersonDisplay({
        uid: '8004919137',
        title: 'テスト😀（8004919137）',
        idLine: 'ID: 8004919137',
        nameLine: 'テスト😀',
        url: 'https://www.youtube.com/@test_handle',
        publicLabel: '@test_handle',
        platformId: 'youtube',
      }),
    ).toEqual({
      title: 'テスト😀（@test_handle）',
      href: 'https://www.youtube.com/@test_handle',
      idLine: 'テスト😀',
      nameLine: '@test_handle',
    });
  });

  it('idLine が null / undefined の場合は空文字として扱う', () => {
    expect(
      foreignPersonDisplay({
        uid: 'x1',
        title: 'テスト名',
        idLine: null,
        nameLine: 'テスト名',
        url: '',
        publicLabel: '',
        platformId: '',
      }).idLine,
    ).toBe('');
    expect(
      foreignPersonDisplay({
        uid: 'x1',
        title: 'テスト名',
        nameLine: 'テスト名',
        url: '',
        publicLabel: '',
        platformId: '',
      }).idLine,
    ).toBe('');
  });
});

describe('resolvePersonDisplay / setPersonDisplayResolver', () => {
  it('未登録のときは null を返す', () => {
    setPersonDisplayResolver(null);
    expect(getPersonDisplayResolver()).toBeNull();
    expect(resolvePersonDisplay('8004919137', { title: 'テスト名' })).toBeNull();
  });

  it('関数でない値を登録すると未登録になる', () => {
    setPersonDisplayResolver('function');
    expect(getPersonDisplayResolver()).toBeNull();
    setPersonDisplayResolver(123);
    expect(getPersonDisplayResolver()).toBeNull();
    setPersonDisplayResolver({});
    expect(getPersonDisplayResolver()).toBeNull();
    setPersonDisplayResolver(undefined);
    expect(getPersonDisplayResolver()).toBeNull();
    setPersonDisplayResolver(null);
    expect(getPersonDisplayResolver()).toBeNull();
  });

  it('登録した決め手が呼ばれ、その返り値を返す', () => {
    const fn = vi.fn(() => ({
      title: '決め手タイトル',
      href: 'https://www.youtube.com/@test_handle',
      idLine: 'テスト名',
      nameLine: '@test_handle',
    }));
    setPersonDisplayResolver(fn);
    expect(getPersonDisplayResolver()).toBe(fn);
    expect(
      resolvePersonDisplay('8004919137', {
        title: '元のタイトル',
        idLine: 'ID: 8004919137',
        nameLine: 'テスト名',
      }),
    ).toEqual({
      title: '決め手タイトル',
      href: 'https://www.youtube.com/@test_handle',
      idLine: 'テスト名',
      nameLine: '@test_handle',
    });
    expect(fn).toHaveBeenCalledWith('8004919137', {
      title: '元のタイトル',
      idLine: 'ID: 8004919137',
      nameLine: 'テスト名',
    });
  });

  it('uid は trim され、数値 uid は文字列化される', () => {
    const fn = vi.fn(() => null);
    setPersonDisplayResolver(fn);
    resolvePersonDisplay('  8004919137  ', {});
    expect(fn).toHaveBeenCalledWith('8004919137', { title: '', idLine: '', nameLine: '' });
    fn.mockClear();
    resolvePersonDisplay(8004919137, {});
    expect(fn).toHaveBeenCalledWith('8004919137', { title: '', idLine: '', nameLine: '' });
  });

  it('uid が空・空白・null・undefined・0 のときは決め手を呼ばず null', () => {
    const fn = vi.fn(() => ({ title: 'x', href: '', idLine: '', nameLine: '' }));
    setPersonDisplayResolver(fn);
    expect(resolvePersonDisplay('')).toBeNull();
    expect(resolvePersonDisplay('   ')).toBeNull();
    expect(resolvePersonDisplay(null)).toBeNull();
    expect(resolvePersonDisplay(undefined)).toBeNull();
    expect(resolvePersonDisplay(0)).toBeNull();
    expect(fn).not.toHaveBeenCalled();
  });

  it('ctx が無い・null・欠けている場合は空文字で補う', () => {
    const fn = vi.fn(() => null);
    setPersonDisplayResolver(fn);
    resolvePersonDisplay('8004919137');
    expect(fn).toHaveBeenLastCalledWith('8004919137', { title: '', idLine: '', nameLine: '' });
    resolvePersonDisplay('8004919137', null);
    expect(fn).toHaveBeenLastCalledWith('8004919137', { title: '', idLine: '', nameLine: '' });
    resolvePersonDisplay('8004919137', { title: 'タイトルのみ' });
    expect(fn).toHaveBeenLastCalledWith('8004919137', {
      title: 'タイトルのみ',
      idLine: '',
      nameLine: '',
    });
  });

  it('ctx の値は文字列化され、null / undefined は空文字になる', () => {
    const fn = vi.fn(() => null);
    setPersonDisplayResolver(fn);
    resolvePersonDisplay('8004919137', { title: 123, idLine: null, nameLine: undefined });
    expect(fn).toHaveBeenCalledWith('8004919137', { title: '123', idLine: '', nameLine: '' });
  });

  it('決め手が falsy を返したら null になる', () => {
    setPersonDisplayResolver(() => undefined);
    expect(resolvePersonDisplay('8004919137', {})).toBeNull();
    setPersonDisplayResolver(() => null);
    expect(resolvePersonDisplay('8004919137', {})).toBeNull();
    setPersonDisplayResolver(() => '');
    expect(resolvePersonDisplay('8004919137', {})).toBeNull();
    setPersonDisplayResolver(() => 0);
    expect(resolvePersonDisplay('8004919137', {})).toBeNull();
  });

  it('決め手が例外を投げても null を返して落ちない', () => {
    setPersonDisplayResolver(() => {
      throw new Error('test failure');
    });
    expect(resolvePersonDisplay('8004919137', { title: 'テスト名' })).toBeNull();
  });

  it('afterEach で元の登録状態に戻る', () => {
    expect(getPersonDisplayResolver()).toBe(originalResolver);
  });
});

describe('seatTitleFor', () => {
  it('未登録のときは渡された名前をそのまま返す', () => {
    setPersonDisplayResolver(null);
    expect(seatTitleFor('8004919137', 'テスト名')).toBe('テスト名');
    expect(seatTitleFor('123', '')).toBe('');
    expect(seatTitleFor(null, 'テスト名')).toBe('テスト名');
  });

  it('決め手があるときはその title を返す', () => {
    setPersonDisplayResolver(() => ({
      title: '決め手タイトル',
      href: '',
      idLine: '',
      nameLine: '',
    }));
    expect(seatTitleFor('8004919137', 'テスト名')).toBe('決め手タイトル');
  });

  it('決め手の title が空文字なら空文字を返す（名前へ戻さない）', () => {
    setPersonDisplayResolver(() => ({ title: '', href: '', idLine: '', nameLine: '' }));
    expect(seatTitleFor('8004919137', 'テスト名')).toBe('');
  });

  it('決め手が null を返す・例外を投げる場合は名前をそのまま返す', () => {
    setPersonDisplayResolver(() => null);
    expect(seatTitleFor('8004919137', 'テスト名')).toBe('テスト名');
    setPersonDisplayResolver(() => {
      throw new Error('test failure');
    });
    expect(seatTitleFor('8004919137', 'テスト名')).toBe('テスト名');
  });

  it('uid が空の場合は決め手を使わず名前を返す', () => {
    setPersonDisplayResolver(() => ({
      title: '決め手タイトル',
      href: '',
      idLine: '',
      nameLine: '',
    }));
    expect(seatTitleFor('', 'テスト名')).toBe('テスト名');
    expect(seatTitleFor('   ', 'テスト名')).toBe('テスト名');
    expect(seatTitleFor(undefined, 'テスト名😀')).toBe('テスト名😀');
  });
});

describe('seatLinkFor', () => {
  it('未登録のときは legacyLink をそのまま返す', () => {
    setPersonDisplayResolver(null);
    expect(seatLinkFor('8004919137', true)).toBe(true);
    expect(seatLinkFor('8004919137', false)).toBe(false);
    expect(seatLinkFor(null, true)).toBe(true);
  });

  it('決め手に href があれば legacyLink によらず true', () => {
    setPersonDisplayResolver(() => ({
      title: 'テスト名',
      href: 'https://www.youtube.com/@test_handle',
      idLine: '',
      nameLine: '',
    }));
    expect(seatLinkFor('8004919137', false)).toBe(true);
    expect(seatLinkFor('8004919137', true)).toBe(true);
  });

  it('決め手の href が空なら legacyLink によらず false', () => {
    setPersonDisplayResolver(() => ({ title: 'テスト名', href: '', idLine: '', nameLine: '' }));
    expect(seatLinkFor('8004919137', true)).toBe(false);
    expect(seatLinkFor('8004919137', false)).toBe(false);
  });

  it('決め手が null を返す・例外を投げる場合は legacyLink を返す', () => {
    setPersonDisplayResolver(() => null);
    expect(seatLinkFor('8004919137', true)).toBe(true);
    expect(seatLinkFor('8004919137', false)).toBe(false);
    setPersonDisplayResolver(() => {
      throw new Error('test failure');
    });
    expect(seatLinkFor('8004919137', true)).toBe(true);
  });

  it('uid が空の場合は決め手を使わず legacyLink を返す', () => {
    setPersonDisplayResolver(() => ({
      title: 'テスト名',
      href: 'https://www.youtube.com/@test_handle',
      idLine: '',
      nameLine: '',
    }));
    expect(seatLinkFor('', true)).toBe(true);
    expect(seatLinkFor('   ', false)).toBe(false);
    expect(seatLinkFor(undefined, true)).toBe(true);
  });
});