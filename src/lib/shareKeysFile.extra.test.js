import { describe, it, expect } from 'vitest';
import { parseShareKeysFile, shareKeysFingerprint } from './shareKeysFile.js';

describe('parseShareKeysFile', () => {
  describe('JSON として読めない入力', () => {
    it('undefined は JSON エラーになる', () => {
      expect(parseShareKeysFile(undefined)).toEqual({
        ok: false,
        error: 'JSON として読めません',
      });
    });

    it('null は JSON エラーになる', () => {
      expect(parseShareKeysFile(null)).toEqual({
        ok: false,
        error: 'JSON として読めません',
      });
    });

    it('空文字は JSON エラーになる', () => {
      expect(parseShareKeysFile('')).toEqual({
        ok: false,
        error: 'JSON として読めません',
      });
    });

    it('空白だけは JSON エラーになる', () => {
      expect(parseShareKeysFile('   \n\t ')).toEqual({
        ok: false,
        error: 'JSON として読めません',
      });
    });

    it('閉じていない波括弧は JSON エラーになる', () => {
      expect(parseShareKeysFile('{')).toEqual({
        ok: false,
        error: 'JSON として読めません',
      });
    });

    it('途中で切れた JSON は JSON エラーになる', () => {
      expect(parseShareKeysFile('{"ingestKey":"k1",')).toEqual({
        ok: false,
        error: 'JSON として読めません',
      });
    });

    it('JSON でない素の文字列は JSON エラーになる', () => {
      expect(parseShareKeysFile('k1-t1')).toEqual({
        ok: false,
        error: 'JSON として読めません',
      });
    });

    it('シングルクォートのオブジェクト風文字列は JSON エラーになる', () => {
      expect(parseShareKeysFile("{'ingestKey':'k1','viewToken':'t1'}")).toEqual({
        ok: false,
        error: 'JSON として読めません',
      });
    });

    it('末尾に余分な文字がある JSON は JSON エラーになる', () => {
      expect(parseShareKeysFile('{"ingestKey":"k1","viewToken":"t1"}x')).toEqual({
        ok: false,
        error: 'JSON として読めません',
      });
    });

    it('オブジェクトを直接渡すと文字列化されて JSON エラーになる', () => {
      expect(parseShareKeysFile({ ingestKey: 'k1', viewToken: 't1' })).toEqual({
        ok: false,
        error: 'JSON として読めません',
      });
    });

    it('絵文字だけの文字列は JSON エラーになる', () => {
      expect(parseShareKeysFile('🔑🎫')).toEqual({
        ok: false,
        error: 'JSON として読めません',
      });
    });
  });

  describe('形が違う JSON', () => {
    it('JSON の null は形違いになる', () => {
      expect(parseShareKeysFile('null')).toEqual({ ok: false, error: '形が違います' });
    });

    it('JSON の空配列は形違いになる', () => {
      expect(parseShareKeysFile('[]')).toEqual({ ok: false, error: '形が違います' });
    });

    it('鍵を並べただけの配列は形違いになる', () => {
      expect(parseShareKeysFile('["k1","t1"]')).toEqual({ ok: false, error: '形が違います' });
    });

    it('JSON の数値は形違いになる', () => {
      expect(parseShareKeysFile('42')).toEqual({ ok: false, error: '形が違います' });
    });

    it('JSON の 0 は形違いになる', () => {
      expect(parseShareKeysFile('0')).toEqual({ ok: false, error: '形が違います' });
    });

    it('JSON の文字列は形違いになる', () => {
      expect(parseShareKeysFile('"k1"')).toEqual({ ok: false, error: '形が違います' });
    });

    it('JSON の true は形違いになる', () => {
      expect(parseShareKeysFile('true')).toEqual({ ok: false, error: '形が違います' });
    });

    it('JSON の false は形違いになる', () => {
      expect(parseShareKeysFile('false')).toEqual({ ok: false, error: '形が違います' });
    });

    it('数値を直接渡しても形違いになる', () => {
      expect(parseShareKeysFile(123)).toEqual({ ok: false, error: '形が違います' });
    });

    it('真偽値を直接渡しても形違いになる', () => {
      expect(parseShareKeysFile(true)).toEqual({ ok: false, error: '形が違います' });
    });
  });

  describe('必須キーの欠落と型違い', () => {
    it('空オブジェクトは必須不足になる', () => {
      expect(parseShareKeysFile('{}')).toEqual({
        ok: false,
        error: 'ingestKey と viewToken が必要です',
      });
    });

    it('ingestKey だけでは必須不足になる', () => {
      expect(parseShareKeysFile('{"ingestKey":"k1"}')).toEqual({
        ok: false,
        error: 'ingestKey と viewToken が必要です',
      });
    });

    it('viewToken だけでは必須不足になる', () => {
      expect(parseShareKeysFile('{"viewToken":"t1"}')).toEqual({
        ok: false,
        error: 'ingestKey と viewToken が必要です',
      });
    });

    it('ingestKey が空文字なら必須不足になる', () => {
      expect(parseShareKeysFile('{"ingestKey":"","viewToken":"t1"}')).toEqual({
        ok: false,
        error: 'ingestKey と viewToken が必要です',
      });
    });

    it('viewToken が空白だけなら trim されて必須不足になる', () => {
      expect(parseShareKeysFile('{"ingestKey":"k1","viewToken":"   "}')).toEqual({
        ok: false,
        error: 'ingestKey と viewToken が必要です',
      });
    });

    it('ingestKey が全角空白だけなら trim されて必須不足になる', () => {
      expect(parseShareKeysFile('{"ingestKey":"　","viewToken":"t1"}')).toEqual({
        ok: false,
        error: 'ingestKey と viewToken が必要です',
      });
    });

    it('ingestKey が数値なら文字列として使われず必須不足になる', () => {
      expect(parseShareKeysFile('{"ingestKey":123,"viewToken":"t1"}')).toEqual({
        ok: false,
        error: 'ingestKey と viewToken が必要です',
      });
    });

    it('viewToken が数値なら文字列として使われず必須不足になる', () => {
      expect(parseShareKeysFile('{"ingestKey":"k1","viewToken":456}')).toEqual({
        ok: false,
        error: 'ingestKey と viewToken が必要です',
      });
    });

    it('ingestKey が null なら必須不足になる', () => {
      expect(parseShareKeysFile('{"ingestKey":null,"viewToken":"t1"}')).toEqual({
        ok: false,
        error: 'ingestKey と viewToken が必要です',
      });
    });

    it('viewToken が true なら必須不足になる', () => {
      expect(parseShareKeysFile('{"ingestKey":"k1","viewToken":true}')).toEqual({
        ok: false,
        error: 'ingestKey と viewToken が必要です',
      });
    });

    it('ingestKey が配列なら必須不足になる', () => {
      expect(parseShareKeysFile('{"ingestKey":["k1"],"viewToken":"t1"}')).toEqual({
        ok: false,
        error: 'ingestKey と viewToken が必要です',
      });
    });

    it('viewToken がオブジェクトなら必須不足になる', () => {
      expect(parseShareKeysFile('{"ingestKey":"k1","viewToken":{"v":"t1"}}')).toEqual({
        ok: false,
        error: 'ingestKey と viewToken が必要です',
      });
    });

    it('必須不足は長さ超過より先に判定される', () => {
      const text = JSON.stringify({ ingestKey: '', viewToken: 't'.repeat(301) });
      expect(parseShareKeysFile(text)).toEqual({
        ok: false,
        error: 'ingestKey と viewToken が必要です',
      });
    });
  });

  describe('成功ケースと trim', () => {
    it('最小構成で成功し appOrigin は空文字・同意は false になる', () => {
      expect(parseShareKeysFile('{"ingestKey":"k1","viewToken":"t1"}')).toEqual({
        ok: true,
        ingestKey: 'k1',
        viewToken: 't1',
        appOrigin: '',
        autoPublishConsent: false,
      });
    });

    it('前後の空白は trim される', () => {
      expect(parseShareKeysFile('{"ingestKey":" k1 ","viewToken":"\\tt1\\n"}')).toEqual({
        ok: true,
        ingestKey: 'k1',
        viewToken: 't1',
        appOrigin: '',
        autoPublishConsent: false,
      });
    });

    it('全角空白で囲まれた値も trim される', () => {
      expect(parseShareKeysFile('{"ingestKey":"　k1　","viewToken":"　t1　"}')).toEqual({
        ok: true,
        ingestKey: 'k1',
        viewToken: 't1',
        appOrigin: '',
        autoPublishConsent: false,
      });
    });

    it('値の内側の空白は保持される', () => {
      expect(parseShareKeysFile('{"ingestKey":"k 1","viewToken":"t 1"}')).toEqual({
        ok: true,
        ingestKey: 'k 1',
        viewToken: 't 1',
        appOrigin: '',
        autoPublishConsent: false,
      });
    });

    it('全角文字の値はそのまま通る', () => {
      expect(parseShareKeysFile('{"ingestKey":"ｋ１","viewToken":"ｔ１"}')).toEqual({
        ok: true,
        ingestKey: 'ｋ１',
        viewToken: 'ｔ１',
        appOrigin: '',
        autoPublishConsent: false,
      });
    });

    it('日本語混じりの値はそのまま通る', () => {
      expect(parseShareKeysFile('{"ingestKey":"鍵k1","viewToken":"票t1"}')).toEqual({
        ok: true,
        ingestKey: '鍵k1',
        viewToken: '票t1',
        appOrigin: '',
        autoPublishConsent: false,
      });
    });

    it('絵文字混じりの値はそのまま通る', () => {
      expect(parseShareKeysFile('{"ingestKey":"🔑k1","viewToken":"🎫t1"}')).toEqual({
        ok: true,
        ingestKey: '🔑k1',
        viewToken: '🎫t1',
        appOrigin: '',
        autoPublishConsent: false,
      });
    });

    it('未知の余分なフィールドは無視される', () => {
      expect(
        parseShareKeysFile('{"ingestKey":"k1","viewToken":"t1","extra":"x1","other":42}'),
      ).toEqual({
        ok: true,
        ingestKey: 'k1',
        viewToken: 't1',
        appOrigin: '',
        autoPublishConsent: false,
      });
    });

    it('JSON 全体の前後の空白は許容される', () => {
      expect(parseShareKeysFile('  \n {"ingestKey":"k1","viewToken":"t1"} \n ')).toEqual({
        ok: true,
        ingestKey: 'k1',
        viewToken: 't1',
        appOrigin: '',
        autoPublishConsent: false,
      });
    });

    it('appOrigin が数値なら空文字として扱われる', () => {
      expect(parseShareKeysFile('{"ingestKey":"k1","viewToken":"t1","appOrigin":8443}')).toEqual({
        ok: true,
        ingestKey: 'k1',
        viewToken: 't1',
        appOrigin: '',
        autoPublishConsent: false,
      });
    });

    it('appOrigin が null なら空文字として扱われる', () => {
      expect(parseShareKeysFile('{"ingestKey":"k1","viewToken":"t1","appOrigin":null}')).toEqual({
        ok: true,
        ingestKey: 'k1',
        viewToken: 't1',
        appOrigin: '',
        autoPublishConsent: false,
      });
    });

    it('appOrigin が空白だけなら trim されて空文字になる', () => {
      expect(parseShareKeysFile('{"ingestKey":"k1","viewToken":"t1","appOrigin":"  "}')).toEqual({
        ok: true,
        ingestKey: 'k1',
        viewToken: 't1',
        appOrigin: '',
        autoPublishConsent: false,
      });
    });
  });

  describe('autoPublishConsent の解釈', () => {
    it('真偽値 true のときだけ true になる', () => {
      expect(
        parseShareKeysFile('{"ingestKey":"k1","viewToken":"t1","autoPublishConsent":true}'),
      ).toEqual({
        ok: true,
        ingestKey: 'k1',
        viewToken: 't1',
        appOrigin: '',
        autoPublishConsent: true,
      });
    });

    it('真偽値 false は false になる', () => {
      expect(
        parseShareKeysFile('{"ingestKey":"k1","viewToken":"t1","autoPublishConsent":false}'),
      ).toEqual({
        ok: true,
        ingestKey: 'k1',
        viewToken: 't1',
        appOrigin: '',
        autoPublishConsent: false,
      });
    });

    it('文字列 "true" は false になる', () => {
      expect(
        parseShareKeysFile('{"ingestKey":" k1 ","viewToken":"t1","autoPublishConsent":"true"}'),
      ).toEqual({
        ok: true,
        ingestKey: 'k1',
        viewToken: 't1',
        appOrigin: '',
        autoPublishConsent: false,
      });
    });

    it('数値 1 は false になる', () => {
      expect(
        parseShareKeysFile('{"ingestKey":"k1","viewToken":"t1","autoPublishConsent":1}'),
      ).toEqual({
        ok: true,
        ingestKey: 'k1',
        viewToken: 't1',
        appOrigin: '',
        autoPublishConsent: false,
      });
    });

    it('数値 0 は false になる', () => {
      const r = parseShareKeysFile(
        '{"ingestKey":"k1","viewToken":"t1","autoPublishConsent":0}',
      );
      expect(r).toEqual({
        ok: true,
        ingestKey: 'k1',
        viewToken: 't1',
        appOrigin: '',
        autoPublishConsent: false,
      });
    });

    it('null は false になる', () => {
      const r = parseShareKeysFile(
        '{"ingestKey":"k1","viewToken":"t1","autoPublishConsent":null}',
      );
      expect(r).toEqual({
        ok: true,
        ingestKey: 'k1',
        viewToken: 't1',
        appOrigin: '',
        autoPublishConsent: false,
      });
    });

    it('配列やオブジェクトは false になる', () => {
      expect(
        parseShareKeysFile('{"ingestKey":"k1","viewToken":"t1","autoPublishConsent":[true]}'),
      ).toMatchObject({ ok: true, autoPublishConsent: false });
      expect(
        parseShareKeysFile('{"ingestKey":"k1","viewToken":"t1","autoPublishConsent":{"v":true}}'),
      ).toMatchObject({ ok: true, autoPublishConsent: false });
    });
  });

  describe('長さの境界値（300 ちょうどは通る）', () => {
    it('ingestKey が 300 文字ちょうどなら通る', () => {
      const k = 'k'.repeat(300);
      const r = parseShareKeysFile(JSON.stringify({ ingestKey: k, viewToken: 't1' }));
      expect(r).toEqual({
        ok: true,
        ingestKey: k,
        viewToken: 't1',
        appOrigin: '',
        autoPublishConsent: false,
      });
    });

    it('ingestKey が 301 文字なら長すぎる', () => {
      const text = JSON.stringify({ ingestKey: 'k'.repeat(301), viewToken: 't1' });
      expect(parseShareKeysFile(text)).toEqual({ ok: false, error: '値が長すぎます' });
    });

    it('viewToken が 300 文字ちょうどなら通る', () => {
      const t = 't'.repeat(300);
      const r = parseShareKeysFile(JSON.stringify({ ingestKey: 'k1', viewToken: t }));
      expect(r).toEqual({
        ok: true,
        ingestKey: 'k1',
        viewToken: t,
        appOrigin: '',
        autoPublishConsent: false,
      });
    });

    it('viewToken が 301 文字なら長すぎる', () => {
      const text = JSON.stringify({ ingestKey: 'k1', viewToken: 't'.repeat(301) });
      expect(parseShareKeysFile(text)).toEqual({ ok: false, error: '値が長すぎます' });
    });

    it('appOrigin が 300 文字ちょうどなら通る', () => {
      const origin = 'https://' + 'a'.repeat(292);
      expect(origin.length).toBe(300);
      const r = parseShareKeysFile(
        JSON.stringify({ ingestKey: 'k1', viewToken: 't1', appOrigin: origin }),
      );
      expect(r).toEqual({
        ok: true,
        ingestKey: 'k1',
        viewToken: 't1',
        appOrigin: origin,
        autoPublishConsent: false,
      });
    });

    it('appOrigin が 301 文字なら形が正しくても長すぎる', () => {
      const origin = 'https://' + 'a'.repeat(293);
      expect(origin.length).toBe(301);
      const text = JSON.stringify({ ingestKey: 'k1', viewToken: 't1', appOrigin: origin });
      expect(parseShareKeysFile(text)).toEqual({ ok: false, error: '値が長すぎます' });
    });

    it('長さは trim 後の文字数で数える', () => {
      const k = 'k'.repeat(300);
      const r = parseShareKeysFile(
        JSON.stringify({ ingestKey: '  ' + k + '  ', viewToken: 't1' }),
      );
      expect(r).toEqual({
        ok: true,
        ingestKey: k,
        viewToken: 't1',
        appOrigin: '',
        autoPublishConsent: false,
      });
    });

    it('巨大な ingestKey は長すぎる', () => {
      const text = JSON.stringify({ ingestKey: 'k'.repeat(10000), viewToken: 't1' });
      expect(parseShareKeysFile(text)).toEqual({ ok: false, error: '値が長すぎます' });
    });

    it('巨大な viewToken は長すぎる', () => {
      const text = JSON.stringify({ ingestKey: 'k1', viewToken: 't'.repeat(10000) });
      expect(parseShareKeysFile(text)).toEqual({ ok: false, error: '値が長すぎます' });
    });

    it('長さ超過は appOrigin の形チェックより先に判定される', () => {
      const text = JSON.stringify({
        ingestKey: 'k1',
        viewToken: 't1',
        appOrigin: 'http://' + 'a'.repeat(400),
      });
      expect(parseShareKeysFile(text)).toEqual({ ok: false, error: '値が長すぎます' });
    });

    it('絵文字 151 個は UTF-16 で 302 単位となり長すぎる', () => {
      const text = JSON.stringify({ ingestKey: '🔑'.repeat(151), viewToken: 't1' });
      expect(parseShareKeysFile(text)).toEqual({ ok: false, error: '値が長すぎます' });
    });

    it('絵文字 150 個は UTF-16 で 300 単位となり通る', () => {
      const k = '🔑'.repeat(150);
      const r = parseShareKeysFile(JSON.stringify({ ingestKey: k, viewToken: 't1' }));
      expect(r).toEqual({
        ok: true,
        ingestKey: k,
        viewToken: 't1',
        appOrigin: '',
        autoPublishConsent: false,
      });
    });
  });

  describe('appOrigin の形チェック', () => {
    const okOrigin = (appOrigin) =>
      parseShareKeysFile(JSON.stringify({ ingestKey: 'k1', viewToken: 't1', appOrigin }));

    it('ポートなしの https ホスト名は通る', () => {
      expect(okOrigin('https://app.example.invalid')).toEqual({
        ok: true,
        ingestKey: 'k1',
        viewToken: 't1',
        appOrigin: 'https://app.example.invalid',
        autoPublishConsent: false,
      });
    });

    it('ポート付きの https ホスト名は通る', () => {
      expect(okOrigin('https://app.example.invalid:8443')).toEqual({
        ok: true,
        ingestKey: 'k1',
        viewToken: 't1',
        appOrigin: 'https://app.example.invalid:8443',
        autoPublishConsent: false,
      });
    });

    it('ポート 0 も通る', () => {
      expect(okOrigin('https://app.example.invalid:0')).toMatchObject({
        ok: true,
        appOrigin: 'https://app.example.invalid:0',
      });
    });

    it('ハイフンと数字を含むホスト名は通る', () => {
      expect(okOrigin('https://app-1.example2.invalid')).toMatchObject({
        ok: true,
        appOrigin: 'https://app-1.example2.invalid',
      });
    });

    it('大文字のホスト名は通る', () => {
      expect(okOrigin('https://APP.EXAMPLE.INVALID')).toMatchObject({
        ok: true,
        appOrigin: 'https://APP.EXAMPLE.INVALID',
      });
    });

    it('前後の空白は trim されてから判定される', () => {
      expect(okOrigin('  https://app.example.invalid:8443  ')).toEqual({
        ok: true,
        ingestKey: 'k1',
        viewToken: 't1',
        appOrigin: 'https://app.example.invalid:8443',
        autoPublishConsent: false,
      });
    });

    it.each([
      'http://app.example.invalid',
      'https://app.example.invalid/',
      'https://app.example.invalid:8443/',
      'https://app.example.invalid/path',
      'https://app.example.invalid?x=1',
      'https://app.example.invalid#frag',
      'https://',
      'https://:8443',
      'https://app.example.invalid:',
      'https://app.example.invalid:abc',
      'https://app.example.invalid:8443:9',
      'https://app_example.invalid',
      'https://app example.invalid',
      'HTTPS://app.example.invalid',
      'app.example.invalid',
      '//app.example.invalid',
      'ftp://app.example.invalid',
      'https://app.example.invalid/path/to',
      'https://ユーザー.example.invalid',
      'https://app.example.invalid。',
    ])('形が違う appOrigin は弾かれる: %s', (appOrigin) => {
      expect(okOrigin(appOrigin)).toEqual({
        ok: false,
        error: 'appOrigin は https://ホスト名 の形にしてください',
      });
    });
  });
});

describe('shareKeysFingerprint', () => {
  const base = { ingestKey: 'a', viewToken: 'b', appOrigin: '', autoPublishConsent: true };

  it('既知の入力では既知の指紋になる', () => {
    expect(shareKeysFingerprint(base)).toBe('fp1:m7mfxy:6');
  });

  it('同意が false だと最後の要素が変わり指紋も変わる', () => {
    expect(shareKeysFingerprint({ ...base, autoPublishConsent: false })).toBe('fp1:m7mfxz:6');
  });

  it('すべて空で同意なしの指紋は既知の値になる', () => {
    expect(
      shareKeysFingerprint({ ingestKey: '', viewToken: '', appOrigin: '', autoPublishConsent: false }),
    ).toBe('fp1:yi7mgk:4');
  });

  it('通常の作り物キーの指紋は既知の値になる', () => {
    expect(
      shareKeysFingerprint({ ingestKey: 'k1', viewToken: 't1', appOrigin: '', autoPublishConsent: false }),
    ).toBe('fp1:28wrcb:8');
    expect(
      shareKeysFingerprint({ ingestKey: 'k1', viewToken: 't1', appOrigin: '', autoPublishConsent: true }),
    ).toBe('fp1:28wrca:8');
  });

  it('appOrigin を含む指紋は既知の値になる', () => {
    expect(
      shareKeysFingerprint({
        ingestKey: 'k1',
        viewToken: 't1',
        appOrigin: 'https://app.example.invalid',
        autoPublishConsent: false,
      }),
    ).toBe('fp1:pyd3ya:35');
  });

  it('絵文字は UTF-16 の 2 単位として長さに数えられる', () => {
    expect(
      shareKeysFingerprint({ ingestKey: '🔑', viewToken: 't1', appOrigin: '', autoPublishConsent: false }),
    ).toBe('fp1:yv2y3h:8');
  });

  it('同じ入力なら何度呼んでも同じ指紋になる', () => {
    const p = {
      ingestKey: 'k1',
      viewToken: 't1',
      appOrigin: 'https://app.example.invalid:8443',
      autoPublishConsent: true,
    };
    expect(shareKeysFingerprint(p)).toBe(shareKeysFingerprint(p));
    expect(shareKeysFingerprint(p)).toBe(shareKeysFingerprint({ ...p }));
  });

  it('指紋は fp1:<36進>:<長さ> の形をしている', () => {
    const fp = shareKeysFingerprint({
      ingestKey: 'k1',
      viewToken: 't1',
      appOrigin: '',
      autoPublishConsent: false,
    });
    expect(fp).toMatch(/^fp1:[0-9a-z]+:\d+$/);
  });

  it('末尾の数値は 4 要素を区切り 1 文字ずつでつないだ長さである', () => {
    // 'k1'(2) + 区切り(1) + 't1'(2) + 区切り(1) + ''(0) + 区切り(1) + '0'(1) = 8
    const fp = shareKeysFingerprint({
      ingestKey: 'k1',
      viewToken: 't1',
      appOrigin: '',
      autoPublishConsent: false,
    });
    expect(fp.endsWith(':8')).toBe(true);
  });

  it('ingestKey が 1 文字でも変わると指紋が変わる', () => {
    const a = shareKeysFingerprint(base);
    const b = shareKeysFingerprint({ ...base, ingestKey: 'c' });
    expect(b).not.toBe(a);
  });

  it('viewToken が 1 文字でも変わると指紋が変わる', () => {
    const a = shareKeysFingerprint(base);
    const b = shareKeysFingerprint({ ...base, viewToken: 'c' });
    expect(b).not.toBe(a);
  });

  it('appOrigin が変わると指紋が変わる', () => {
    const a = shareKeysFingerprint(base);
    const b = shareKeysFingerprint({ ...base, appOrigin: 'https://app.example.invalid' });
    expect(b).not.toBe(a);
  });

  it('autoPublishConsent だけが違っても指紋が変わる', () => {
    const a = shareKeysFingerprint({ ...base, autoPublishConsent: true });
    const b = shareKeysFingerprint({ ...base, autoPublishConsent: false });
    expect(a).not.toBe(b);
    // '1' と '0' はどちらも 1 文字なので長さ部分は同じになる
    expect(a.split(':')[2]).toBe(b.split(':')[2]);
  });

  it('値の長さが変われば末尾の長さも変わる', () => {
    const a = shareKeysFingerprint(base);
    const b = shareKeysFingerprint({ ...base, ingestKey: 'aa' });
    expect(b.endsWith(':7')).toBe(true);
    expect(b).not.toBe(a);
  });

  it('指紋に鍵の値そのものは含まれない', () => {
    const fp = shareKeysFingerprint({
      ingestKey: 'k1-secretvalue',
      viewToken: 't1-secretvalue',
      appOrigin: 'https://app.example.invalid',
      autoPublishConsent: true,
    });
    expect(fp).not.toContain('k1-secretvalue');
    expect(fp).not.toContain('t1-secretvalue');
    expect(fp).not.toContain('secretvalue');
    expect(fp).not.toContain('app.example.invalid');
    expect(fp).toMatch(/^fp1:[0-9a-z]+:\d+$/);
  });

  it('長い値でも指紋は短いまま値を含まない', () => {
    const longKey = 'k'.repeat(300);
    const longToken = 't'.repeat(300);
    const fp = shareKeysFingerprint({
      ingestKey: longKey,
      viewToken: longToken,
      appOrigin: '',
      autoPublishConsent: false,
    });
    expect(fp).not.toContain(longKey);
    expect(fp).not.toContain(longToken);
    expect(fp.length).toBeLessThan(32);
    // 300 + 1 + 300 + 1 + 0 + 1 + 1 = 604
    expect(fp.endsWith(':604')).toBe(true);
  });

  it('parseShareKeysFile の成功結果をそのまま渡せる', () => {
    const parsed = parseShareKeysFile(
      '{"ingestKey":"a","viewToken":"b","autoPublishConsent":true}',
    );
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(shareKeysFingerprint(parsed)).toBe('fp1:m7mfxy:6');
    }
  });
});