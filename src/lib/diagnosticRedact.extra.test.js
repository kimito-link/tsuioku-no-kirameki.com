import { describe, it, expect } from 'vitest';
import {
  sanitizeUrlForDiagnostic,
  redactDiagnosticString,
  summarizeError,
  safeJsonForDiagnostic,
  coarseUserAgent
} from './diagnosticRedact.js';

describe('sanitizeUrlForDiagnostic', () => {
  it('空・null・undefined・空白のみは空文字を返す', () => {
    expect(sanitizeUrlForDiagnostic('')).toBe('');
    expect(sanitizeUrlForDiagnostic('   ')).toBe('');
    expect(sanitizeUrlForDiagnostic(null)).toBe('');
    expect(sanitizeUrlForDiagnostic(undefined)).toBe('');
  });

  it('falsy な数値・真偽値は空文字になる', () => {
    expect(sanitizeUrlForDiagnostic(0)).toBe('');
    expect(sanitizeUrlForDiagnostic(false)).toBe('');
  });

  it('数値は文字列化され、URL でなければそのまま返る', () => {
    expect(sanitizeUrlForDiagnostic(123)).toBe('123');
    expect(sanitizeUrlForDiagnostic(12.5)).toBe('12.5');
  });

  it('オブジェクトは文字列化されて返る', () => {
    expect(sanitizeUrlForDiagnostic({})).toBe('[object Object]');
  });

  it('query と hash を除去し origin + pathname のみ返す', () => {
    expect(
      sanitizeUrlForDiagnostic('https://example.com/a/b?token=abc123&x=1#frag')
    ).toBe('https://example.com/a/b');
  });

  it('ユーザー情報は origin に含まれない', () => {
    expect(
      sanitizeUrlForDiagnostic('https://user:pass@example.com/a/b?x=1#h')
    ).toBe('https://example.com/a/b');
  });

  it('ポートは origin に残る', () => {
    expect(sanitizeUrlForDiagnostic('https://example.com:8443/p?q=1')).toBe(
      'https://example.com:8443/p'
    );
  });

  it('パスが無い URL は末尾に / が付く', () => {
    expect(sanitizeUrlForDiagnostic('https://example.com')).toBe(
      'https://example.com/'
    );
    expect(sanitizeUrlForDiagnostic('https://example.com?q=1')).toBe(
      'https://example.com/'
    );
  });

  it('スキームとホストは小文字化され、パスの大文字は保たれる', () => {
    expect(sanitizeUrlForDiagnostic('HTTPS://EXAMPLE.COM/Path/ABC')).toBe(
      'https://example.com/Path/ABC'
    );
  });

  it('前後の空白は取り除かれる', () => {
    expect(sanitizeUrlForDiagnostic('  https://example.com/a  ')).toBe(
      'https://example.com/a'
    );
  });

  it('エンコード済みパスはそのまま保たれる', () => {
    expect(sanitizeUrlForDiagnostic('https://example.com/a%20b?q=1')).toBe(
      'https://example.com/a%20b'
    );
  });

  it('二重スラッシュのパスはそのまま保たれる', () => {
    expect(sanitizeUrlForDiagnostic('https://example.com//double')).toBe(
      'https://example.com//double'
    );
  });

  it('特殊スキームは origin が文字列 "null" になる', () => {
    expect(sanitizeUrlForDiagnostic('file:///tmp/synthetic.txt?x=1')).toBe(
      'null/tmp/synthetic.txt'
    );
    expect(sanitizeUrlForDiagnostic('mailto:test@example.com')).toBe(
      'nulltest@example.com'
    );
  });

  it('URL として解釈できない場合は query / hash を落として空白を畳む', () => {
    expect(sanitizeUrlForDiagnostic('not  a   url ?q=1#frag')).toBe('not a url');
    expect(sanitizeUrlForDiagnostic('a\t b\n c?x=1')).toBe('a b c');
    expect(sanitizeUrlForDiagnostic('/a/b?x=1#h')).toBe('/a/b');
    expect(sanitizeUrlForDiagnostic('foo?bar#baz')).toBe('foo');
    expect(sanitizeUrlForDiagnostic('foo#bar?baz')).toBe('foo');
  });

  it('フォールバック側でも全角文字・絵文字は保たれる', () => {
    expect(sanitizeUrlForDiagnostic('あいう  えお?x=1')).toBe('あいう えお');
    expect(sanitizeUrlForDiagnostic('😀 test ?x=1')).toBe('😀 test');
  });

  it('maxLen ちょうどは切り捨てない', () => {
    // 'https://example.com/ab' は 22 文字
    expect(sanitizeUrlForDiagnostic('https://example.com/ab', 22)).toBe(
      'https://example.com/ab'
    );
  });

  it('maxLen を 1 超えると maxLen までで切れる', () => {
    expect(sanitizeUrlForDiagnostic('https://example.com/ab', 21)).toBe(
      'https://example.com/a'
    );
  });

  it('maxLen = 0 は空文字を返す', () => {
    expect(sanitizeUrlForDiagnostic('https://example.com/ab', 0)).toBe('');
    expect(sanitizeUrlForDiagnostic('not-a-url', 0)).toBe('');
  });

  it('フォールバック側も maxLen で切れる', () => {
    expect(sanitizeUrlForDiagnostic('abcdefghij?x=1', 4)).toBe('abcd');
    expect(sanitizeUrlForDiagnostic('abcdefghij?x=1', 10)).toBe('abcdefghij');
  });

  it('既定の maxLen = 500 で巨大なパスが切れる', () => {
    const out = sanitizeUrlForDiagnostic(
      `https://example.com/${'a'.repeat(600)}`
    );
    expect(out).toHaveLength(500);
    expect(out.startsWith('https://example.com/aaaa')).toBe(true);
  });
});

describe('redactDiagnosticString', () => {
  it('null / undefined は空文字、他のプリミティブは文字列化される', () => {
    expect(redactDiagnosticString(null)).toBe('');
    expect(redactDiagnosticString(undefined)).toBe('');
    expect(redactDiagnosticString('')).toBe('');
    expect(redactDiagnosticString(0)).toBe('0');
    expect(redactDiagnosticString(123)).toBe('123');
    expect(redactDiagnosticString(false)).toBe('false');
    expect(redactDiagnosticString(true)).toBe('true');
  });

  it('通常の文字列はそのまま返す（空白は畳まない）', () => {
    expect(redactDiagnosticString('hello   world')).toBe('hello   world');
    expect(redactDiagnosticString('  padded  ')).toBe('  padded  ');
  });

  it('全角文字・絵文字はそのまま返す', () => {
    expect(redactDiagnosticString('全角テスト😀です')).toBe('全角テスト😀です');
    expect(redactDiagnosticString('テスト　スペース')).toBe('テスト　スペース');
  });

  it('access_token / refresh_token / id_token をマスクする', () => {
    expect(redactDiagnosticString('access_token=abc123')).toBe(
      'access_token=[redacted]'
    );
    expect(redactDiagnosticString('refresh_token=abc123')).toBe(
      'refresh_token=[redacted]'
    );
    expect(redactDiagnosticString('id_token=abc123')).toBe(
      'id_token=[redacted]'
    );
  });

  it('大文字のキーでもマスクされ、置換文字列は固定表記になる', () => {
    expect(redactDiagnosticString('ACCESS_TOKEN=ABC123')).toBe(
      'access_token=[redacted]'
    );
    expect(redactDiagnosticString('API_KEY=abc123')).toBe('api_key:[redacted]');
  });

  it('token は = でも : でもマスクされ、区切り文字で止まる', () => {
    expect(redactDiagnosticString('token=abc123')).toBe('token:[redacted]');
    expect(redactDiagnosticString('token: abc123, next')).toBe(
      'token:[redacted], next'
    );
    expect(redactDiagnosticString('{token:abc123}')).toBe(
      '{token:[redacted]}'
    );
    expect(redactDiagnosticString('[token:abc123]')).toBe('[token:[redacted]]');
  });

  it('Authorization: Bearer をマスクする（大文字小文字を問わない）', () => {
    expect(redactDiagnosticString('Authorization: Bearer abc123')).toBe(
      'Authorization: Bearer [redacted]'
    );
    expect(redactDiagnosticString('authorization: bearer abc123')).toBe(
      'Authorization: Bearer [redacted]'
    );
  });

  it('api_key の表記ゆれをすべて api_key に正規化してマスクする', () => {
    expect(redactDiagnosticString('apikey=abc123 api-key: xyz API_KEY=zzz')).toBe(
      'api_key:[redacted] api_key:[redacted] api_key:[redacted]'
    );
    expect(redactDiagnosticString('api_key: abc123')).toBe('api_key:[redacted]');
  });

  it('session_id と session= は別々にマスクされる', () => {
    expect(redactDiagnosticString('session_id=abc123 session=def456')).toBe(
      'session_id:[redacted] session=[redacted]'
    );
    expect(redactDiagnosticString('session-id: abc123')).toBe(
      'session_id:[redacted]'
    );
  });

  it('csrftoken をマスクする', () => {
    expect(redactDiagnosticString('csrftoken: abc123;')).toBe(
      'csrftoken:[redacted]'
    );
    expect(redactDiagnosticString('csrftoken=abc123')).toBe(
      'csrftoken:[redacted]'
    );
  });

  it('メールアドレスらしい断片を [email] に置換する', () => {
    expect(redactDiagnosticString('contact test.user+tag@example.com end')).toBe(
      'contact [email] end'
    );
    expect(redactDiagnosticString('a-b_c.d@sub.example.co.jp')).toBe('[email]');
  });

  it('TLD が 1 文字のアドレスはメールとして置換しない', () => {
    expect(redactDiagnosticString('a@b.c')).toBe('a@b.c');
    expect(redactDiagnosticString('not-an-email@')).toBe('not-an-email@');
    expect(redactDiagnosticString('@example.com')).toBe('@example.com');
  });

  it('複数の秘密情報を一度にマスクする', () => {
    expect(
      redactDiagnosticString('token=abc123 mail test@example.com session=zzz999')
    ).toBe('token:[redacted] mail [email] session=[redacted]');
  });

  it('マスク対象でないキー名は変更しない', () => {
    expect(redactDiagnosticString('monkey=abc123 donkey: xyz')).toBe(
      'monkey=abc123 donkey: xyz'
    );
  });

  it('maxLen ちょうどは切り捨てない', () => {
    expect(redactDiagnosticString('abcde', 5)).toBe('abcde');
    expect(redactDiagnosticString('a'.repeat(1000))).toBe('a'.repeat(1000));
  });

  it('maxLen を超えると末尾に …[truncated] が付く', () => {
    expect(redactDiagnosticString('abcdef', 5)).toBe('abcde…[truncated]');
    expect(redactDiagnosticString('a'.repeat(1001))).toBe(
      `${'a'.repeat(1000)}…[truncated]`
    );
    expect(redactDiagnosticString('a'.repeat(1001))).toHaveLength(1012);
  });

  it('maxLen = 0 で非空文字列はサフィックスのみになる', () => {
    expect(redactDiagnosticString('hello', 0)).toBe('…[truncated]');
    expect(redactDiagnosticString('', 0)).toBe('');
  });

  it('マスクは切り捨てより先に行われる', () => {
    // 'token:[redacted]' は 17 文字なので maxLen=20 では切れない
    expect(redactDiagnosticString('token=abc123', 20)).toBe('token:[redacted]');
    // 切れる場合も先にマスクされた文字列が切れる
    expect(redactDiagnosticString('token=abc123xyz', 10)).toBe(
      'token:[red…[truncated]'
    );
  });

  it('巨大な文字列でもマスクと切り捨てが効く', () => {
    const out = redactDiagnosticString(`start ${'x'.repeat(5000)}`);
    expect(out).toHaveLength(1012);
    expect(out.endsWith('…[truncated]')).toBe(true);
  });
});

describe('summarizeError', () => {
  it('通常の Error は name と message を返す', () => {
    expect(summarizeError(new Error('oops'))).toEqual({
      name: 'Error',
      message: 'oops'
    });
    expect(summarizeError(new Error(''))).toEqual({ name: 'Error', message: '' });
  });

  it('組み込みサブクラスの name を保つ', () => {
    expect(summarizeError(new TypeError('bad type'))).toEqual({
      name: 'TypeError',
      message: 'bad type'
    });
    expect(summarizeError(new RangeError('out of range'))).toEqual({
      name: 'RangeError',
      message: 'out of range'
    });
  });

  it('name を付け替えた Error はその name を返す', () => {
    const err = new Error('custom failure');
    err.name = 'CustomError';
    expect(summarizeError(err)).toEqual({
      name: 'CustomError',
      message: 'custom failure'
    });
  });

  it('プレーンオブジェクトの name / message を読む', () => {
    expect(summarizeError({ name: 'SyntheticError', message: 'broken' })).toEqual({
      name: 'SyntheticError',
      message: 'broken'
    });
    expect(summarizeError({ name: '', message: 'x' })).toEqual({
      name: '',
      message: 'x'
    });
  });

  it('name が文字列でない場合は Error にフォールバックする', () => {
    expect(summarizeError({ name: 123, message: 'x' })).toEqual({
      name: 'Error',
      message: 'x'
    });
    expect(summarizeError({ name: null, message: 'x' })).toEqual({
      name: 'Error',
      message: 'x'
    });
  });

  it('message が文字列でないオブジェクトは [object Object] になる', () => {
    expect(summarizeError({ message: 123 })).toEqual({
      name: 'Error',
      message: '[object Object]'
    });
    expect(summarizeError({ name: 'NamedOnly' })).toEqual({
      name: 'NamedOnly',
      message: '[object Object]'
    });
    expect(summarizeError({})).toEqual({
      name: 'Error',
      message: '[object Object]'
    });
  });

  it('文字列が投げられた場合はそれが message になる', () => {
    expect(summarizeError('plain failure')).toEqual({
      name: 'Error',
      message: 'plain failure'
    });
    expect(summarizeError('')).toEqual({ name: 'Error', message: '' });
  });

  it('null / undefined は空の message になる', () => {
    expect(summarizeError(null)).toEqual({ name: 'Error', message: '' });
    expect(summarizeError(undefined)).toEqual({ name: 'Error', message: '' });
  });

  it('Error 以外の throw 値も文字列化される', () => {
    expect(summarizeError(42)).toEqual({ name: 'Error', message: '42' });
    expect(summarizeError(0)).toEqual({ name: 'Error', message: '0' });
    expect(summarizeError(true)).toEqual({ name: 'Error', message: 'true' });
    expect(summarizeError(10n)).toEqual({ name: 'Error', message: '10' });
    expect(summarizeError(Symbol('synthetic'))).toEqual({
      name: 'Error',
      message: 'Symbol(synthetic)'
    });
    expect(summarizeError(['a', 'b'])).toEqual({
      name: 'Error',
      message: 'a,b'
    });
  });

  it('message 内の秘密情報はマスクされる', () => {
    expect(summarizeError(new Error('token=abc123 failed'))).toEqual({
      name: 'Error',
      message: 'token:[redacted] failed'
    });
    expect(summarizeError('sent to test@example.com')).toEqual({
      name: 'Error',
      message: 'sent to [email]'
    });
    expect(summarizeError({ name: 'E', message: 'api_key: abc123' })).toEqual({
      name: 'E',
      message: 'api_key:[redacted]'
    });
  });

  it('message は 800 文字で切り捨てられる（ちょうどは切れない）', () => {
    expect(summarizeError(new Error('e'.repeat(800))).message).toBe(
      'e'.repeat(800)
    );
    const out = summarizeError(new Error('e'.repeat(801)));
    expect(out.message).toBe(`${'e'.repeat(800)}…[truncated]`);
    expect(out.message).toHaveLength(812);
  });

  it('全角文字・絵文字の message はそのまま返る', () => {
    expect(summarizeError(new Error('失敗しました😀'))).toEqual({
      name: 'Error',
      message: '失敗しました😀'
    });
  });
});

describe('safeJsonForDiagnostic', () => {
  it('プリミティブを JSON 表記にする', () => {
    expect(safeJsonForDiagnostic(null)).toBe('null');
    expect(safeJsonForDiagnostic(0)).toBe('0');
    expect(safeJsonForDiagnostic(-0)).toBe('0');
    expect(safeJsonForDiagnostic(1.5)).toBe('1.5');
    expect(safeJsonForDiagnostic(-42)).toBe('-42');
    expect(safeJsonForDiagnostic(true)).toBe('true');
    expect(safeJsonForDiagnostic(false)).toBe('false');
    expect(safeJsonForDiagnostic('')).toBe('""');
    expect(safeJsonForDiagnostic('hello')).toBe('"hello"');
  });

  it('NaN / Infinity は null になる', () => {
    expect(safeJsonForDiagnostic(NaN)).toBe('null');
    expect(safeJsonForDiagnostic(Infinity)).toBe('null');
    expect(safeJsonForDiagnostic(-Infinity)).toBe('null');
  });

  it('トップレベルの undefined は safeJson error になる', () => {
    expect(safeJsonForDiagnostic(undefined)).toBe('"[safeJson error]"');
  });

  it('BigInt はプレフィックス付き文字列になり 40 文字で切れる', () => {
    expect(safeJsonForDiagnostic(123n)).toBe('"BigInt:123"');
    expect(safeJsonForDiagnostic(BigInt('1'.repeat(50)))).toBe(
      `"BigInt:${'1'.repeat(40)}"`
    );
  });

  it('Symbol は文字列化されてクォートされる', () => {
    expect(safeJsonForDiagnostic(Symbol('synthetic'))).toBe(
      '"Symbol(synthetic)"'
    );
  });

  it('文字列中の秘密情報はマスクされる', () => {
    expect(safeJsonForDiagnostic('token=abc123 and test@example.com')).toBe(
      '"token:[redacted] and [email]"'
    );
    expect(safeJsonForDiagnostic({ s: 'api_key: abc123' })).toBe(
      '{s:"api_key:[redacted]"}'
    );
  });

  it('文字列のクォート・改行は JSON エスケープされる', () => {
    expect(safeJsonForDiagnostic('a"b\nc')).toBe('"a\\"b\\nc"');
    expect(safeJsonForDiagnostic('back\\slash')).toBe('"back\\\\slash"');
  });

  it('全角文字・絵文字の文字列はそのまま含まれる', () => {
    expect(safeJsonForDiagnostic('😀全角テスト')).toBe('"😀全角テスト"');
  });

  it('空のオブジェクト・配列', () => {
    expect(safeJsonForDiagnostic({})).toBe('{}');
    expect(safeJsonForDiagnostic([])).toBe('[]');
    expect(safeJsonForDiagnostic([true, false, null])).toBe('[true,false,null]');
    expect(safeJsonForDiagnostic({ a: 1, b: 'x', c: [1, 2] })).toBe(
      '{a:1,b:"x",c:[1,2]}'
    );
  });

  it('undefined を含む配列・オブジェクト', () => {
    expect(safeJsonForDiagnostic([undefined, 1])).toBe('[,1]');
    expect(safeJsonForDiagnostic({ a: undefined })).toBe('{a:undefined}');
  });

  it('キーは識別子なら無クォート、それ以外は JSON クォートされる', () => {
    expect(
      safeJsonForDiagnostic({
        'a b': 1,
        'a-b': 2,
        '': 3,
        $ok: 4,
        _ok2: 5,
        '9lives': 6,
        plain: 7
      })
    ).toBe('{"a b":1,"a-b":2,"":3,$ok:4,_ok2:5,9lives:6,plain:7}');
    expect(safeJsonForDiagnostic({ '全角キー': 1 })).toBe('{"全角キー":1}');
  });

  it('列挙可能な独自プロパティの無いオブジェクトは {} になる', () => {
    expect(safeJsonForDiagnostic(new Date(0))).toBe('{}');
    expect(safeJsonForDiagnostic(/synthetic/)).toBe('{}');
    expect(safeJsonForDiagnostic(new Map([['a', 1]]))).toBe('{}');
    expect(safeJsonForDiagnostic(new Set([1]))).toBe('{}');
  });

  it('null プロトタイプのオブジェクトも読める', () => {
    const obj = Object.create(null);
    obj.a = 1;
    expect(safeJsonForDiagnostic(obj)).toBe('{a:1}');
  });

  it('循環参照は "[Circular]" になる', () => {
    const obj = { a: 1 };
    obj.self = obj;
    expect(safeJsonForDiagnostic(obj)).toBe('{a:1,self:"[Circular]"}');

    const arr = [1];
    arr.push(arr);
    expect(safeJsonForDiagnostic(arr)).toBe('[1,"[Circular]"]');
  });

  it('循環でない共有参照は 2 回とも展開される', () => {
    const shared = { x: 1 };
    expect(safeJsonForDiagnostic({ a: shared, b: shared })).toBe(
      '{a:{x:1},b:{x:1}}'
    );
  });

  it('maxDepth ちょうどの深さは展開され、超えると [maxDepth] になる', () => {
    expect(safeJsonForDiagnostic({ a: 1 }, 1)).toBe('{a:1}');
    expect(safeJsonForDiagnostic({ a: 1 }, 0)).toBe('{a:[maxDepth]}');
    expect(safeJsonForDiagnostic({ a: { b: { c: 1 } } }, 1)).toBe(
      '{a:{b:[maxDepth]}}'
    );
    expect(safeJsonForDiagnostic([[['x']]], 1)).toBe('[[[maxDepth]]]');
  });

  it('既定の maxDepth = 6 を超えるネストは [maxDepth] になる', () => {
    const deep = [[[[[[['x']]]]]]];
    expect(safeJsonForDiagnostic(deep)).toBe(
      `${'['.repeat(7)}[maxDepth]${']'.repeat(7)}`
    );
  });

  it('maxLength ちょうどは切り捨てず、超えると切れる', () => {
    // {a:"bc"} は 8 文字
    expect(safeJsonForDiagnostic({ a: 'bc' }, 6, 8)).toBe('{a:"bc"}');
    expect(safeJsonForDiagnostic({ a: 'bc' }, 6, 7)).toBe(
      '{a:"bc"…[truncated]'
    );
  });

  it('文字列は内部で 4000 文字までにマスク切り捨てされる', () => {
    expect(safeJsonForDiagnostic('x'.repeat(4005))).toBe(
      `"${'x'.repeat(4000)}…[truncated]"`
    );
    expect(safeJsonForDiagnostic('x'.repeat(4005))).toHaveLength(4014);
  });

  it('小さい maxLength は文字列の内部上限にも効き、その後全体でも切れる', () => {
    expect(safeJsonForDiagnostic('abcdefghij', 6, 5)).toBe(
      '"abcd…[truncated]'
    );
    expect(safeJsonForDiagnostic({ s: 'abcdefghij' }, 6, 5)).toBe(
      '{s:"a…[truncated]'
    );
  });

  it('配列は 200 要素で打ち切られ末尾に ,… が付く', () => {
    const exact = safeJsonForDiagnostic(Array.from({ length: 200 }, () => 0));
    expect(exact.endsWith(',…]')).toBe(false);

    const over = safeJsonForDiagnostic(Array.from({ length: 201 }, () => 0));
    expect(over).toHaveLength(403);
    expect(over.endsWith(',…]')).toBe(true);
  });

  it('オブジェクトは 120 キーで打ち切られ末尾に ,… が付く', () => {
    const obj = {};
    for (let i = 0; i < 121; i += 1) obj[`k${i}`] = 0;
    const out = safeJsonForDiagnostic(obj);
    expect(out.endsWith(',…}')).toBe(true);
    expect(out).toContain('k119:0');
    expect(out).not.toContain('k120');
  });

  it('getter が投げるオブジェクトは safeJson error になる', () => {
    const bad = {
      get boom() {
        throw new Error('synthetic');
      }
    };
    expect(safeJsonForDiagnostic(bad)).toBe('"[safeJson error]"');
  });

  it('巨大な文字列値を持つオブジェクトも全体の maxLength で切れる', () => {
    const out = safeJsonForDiagnostic({ s: 'y'.repeat(30000) });
    // 文字列は Math.min(maxLength, 4000) = 4000 で切られる
    expect(out).toHaveLength(4000 + '…[truncated]'.length + '{s:"'.length + '"}'.length);
    expect(out.endsWith('…[truncated]"}')).toBe(true);
  });
});

describe('coarseUserAgent', () => {
  it('空・null・undefined・falsy は unknown / null を返す', () => {
    expect(coarseUserAgent('')).toEqual({ chromeMajor: null, os: 'unknown' });
    expect(coarseUserAgent(null)).toEqual({ chromeMajor: null, os: 'unknown' });
    expect(coarseUserAgent(undefined)).toEqual({
      chromeMajor: null,
      os: 'unknown'
    });
    expect(coarseUserAgent(0)).toEqual({ chromeMajor: null, os: 'unknown' });
    expect(coarseUserAgent(false)).toEqual({
      chromeMajor: null,
      os: 'unknown'
    });
  });

  it('Windows + Chrome を判定する', () => {
    expect(
      coarseUserAgent(
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120.0.0.0 Safari/537.36'
      )
    ).toEqual({ chromeMajor: 120, os: 'Windows' });
  });

  it('macOS + Chrome を判定する', () => {
    expect(
      coarseUserAgent(
        'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/119.0.0.0 Safari/537.36'
      )
    ).toEqual({ chromeMajor: 119, os: 'macOS' });
  });

  it('Chrome の無い Safari は macOS のみ判定する', () => {
    expect(
      coarseUserAgent(
        'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Safari/605.1.15'
      )
    ).toEqual({ chromeMajor: null, os: 'macOS' });
  });

  it('Android は Linux より優先される', () => {
    expect(
      coarseUserAgent(
        'Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 Chrome/120.0.0.0 Mobile Safari/537.36'
      )
    ).toEqual({ chromeMajor: 120, os: 'Android' });
  });

  it('Linux + Firefox は Chrome なしで Linux と判定する', () => {
    expect(
      coarseUserAgent('Mozilla/5.0 (X11; Linux x86_64; rv:121.0) Gecko/20100101 Firefox/121.0')
    ).toEqual({ chromeMajor: null, os: 'Linux' });
  });

  it('iPhone の UA は "Mac OS X" を含むため macOS と判定される', () => {
    expect(
      coarseUserAgent(
        'Mozilla/5.0 (iPhone; CPU iPhone OS 16_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Safari/604.1'
      )
    ).toEqual({ chromeMajor: null, os: 'macOS' });
  });

  it('CriOS / Chromium は Chrome として数えない', () => {
    expect(coarseUserAgent('Mozilla/5.0 CriOS/120.0 Mobile Safari/604.1')).toEqual({
      chromeMajor: null,
      os: 'unknown'
    });
    expect(coarseUserAgent('Chromium/120.0 Windows')).toEqual({
      chromeMajor: null,
      os: 'Windows'
    });
  });

  it('Edge の UA では最初に現れる Chrome のメジャーを取る', () => {
    expect(coarseUserAgent('Mozilla/5.0 Edg/120.0 Chrome/118.0 Windows NT 10.0')).toEqual({
      chromeMajor: 118,
      os: 'Windows'
    });
    expect(coarseUserAgent('Chrome/100.0 Chrome/120.0 Windows')).toEqual({
      chromeMajor: 100,
      os: 'Windows'
    });
  });

  it('Chrome/0 は null になる', () => {
    expect(coarseUserAgent('Chrome/0 Windows')).toEqual({
      chromeMajor: null,
      os: 'Windows'
    });
  });

  it('小文字表記でも判定できる', () => {
    expect(coarseUserAgent('mozilla chrome/99.0 windows nt')).toEqual({
      chromeMajor: 99,
      os: 'Windows'
    });
    expect(coarseUserAgent('CHROME/88 LINUX')).toEqual({
      chromeMajor: 88,
      os: 'Linux'
    });
  });

  it('全角数字のバージョンは数として読まない', () => {
    expect(coarseUserAgent('Chrome/１２０ Windows')).toEqual({
      chromeMajor: null,
      os: 'Windows'
    });
  });

  it('どの OS にも当たらない場合は unknown', () => {
    expect(coarseUserAgent('Mozilla/5.0 (SyntheticDevice) Chrome/77.0')).toEqual({
      chromeMajor: 77,
      os: 'unknown'
    });
    expect(coarseUserAgent('😀 全角だけの文字列')).toEqual({
      chromeMajor: null,
      os: 'unknown'
    });
  });

  it('巨大な UA でも末尾の Chrome / OS を拾う（長さ制限なし）', () => {
    const ua = `${'x'.repeat(10000)} Chrome/123 Linux`;
    expect(coarseUserAgent(ua)).toEqual({ chromeMajor: 123, os: 'Linux' });
  });
});