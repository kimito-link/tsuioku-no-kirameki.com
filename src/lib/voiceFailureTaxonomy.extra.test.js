import { describe, expect, it } from 'vitest';
import {
  canonicalLabel,
  fromAliveFailure,
  fromSynthFailure
} from './voiceFailureTaxonomy.js';

const UNKNOWN_PROBE = { cause: 'unknown', stage: 'probe' };
const UNKNOWN_SYNTH = { cause: 'unknown', stage: 'synth' };
const HUGE_TOKEN = 'x'.repeat(10000);
const HUGE_TIMEOUT_LIKE = 'timeout'.repeat(2000);

describe('fromAliveFailure 異常・境界入力', () => {
  it('null / undefined は空文字キーとして扱われ null を返す', () => {
    expect(fromAliveFailure(null)).toBeNull();
    expect(fromAliveFailure(undefined)).toBeNull();
  });

  it('空配列・nullのみの配列は String 化で空文字になり null を返す', () => {
    expect(fromAliveFailure([])).toBeNull();
    expect(fromAliveFailure([null])).toBeNull();
    expect(fromAliveFailure([undefined])).toBeNull();
  });

  it.each([
    'unknown',
    'TIMEOUT',
    'Timeout',
    'No-Fetch',
    'NO-FETCH',
    'REFUSED',
    'Http-Error',
    ' timeout',
    'timeout ',
    ' timeout ',
    '\ttimeout',
    'timeout\n',
    'no_fetch',
    'no fetch',
    'http_error',
    'http error',
    'ｔｉｍｅｏｕｔ',
    'ｎｏ－ｆｅｔｃｈ',
    'タイムアウト',
    '接続不能',
    '⏰',
    '😀',
    'timeout⏰',
    '⏰timeout',
    'ｔimeout',
    'null',
    'undefined',
    'NaN',
    'Infinity',
    'true',
    'false',
    '0',
    '-1',
    '[object Object]',
    '__proto__',
    'constructor',
    'toString',
    'hasOwnProperty',
    'valueOf'
  ])('未知・大文字小文字違い・空白付き・全角・絵文字トークン %j は unknown/probe になる', (token) => {
    expect(fromAliveFailure(token)).toEqual(UNKNOWN_PROBE);
  });

  it('巨大な文字列は unknown/probe になる', () => {
    expect(fromAliveFailure(HUGE_TOKEN)).toEqual(UNKNOWN_PROBE);
    expect(fromAliveFailure(HUGE_TIMEOUT_LIKE)).toEqual(UNKNOWN_PROBE);
    expect(fromAliveFailure(' '.repeat(5000))).toEqual(UNKNOWN_PROBE);
    expect(fromAliveFailure('あ'.repeat(5000))).toEqual(UNKNOWN_PROBE);
    expect(fromAliveFailure('😀'.repeat(2000))).toEqual(UNKNOWN_PROBE);
  });

  it.each([
    0,
    -0,
    1,
    -1,
    123,
    1.5,
    NaN,
    Infinity,
    -Infinity,
    true,
    false,
    10n
  ])('数値・真偽値・BigInt %s は unknown/probe になる', (token) => {
    expect(fromAliveFailure(token)).toEqual(UNKNOWN_PROBE);
  });

  it('オブジェクト・配列・Symbol は String 化されて unknown/probe になる', () => {
    expect(fromAliveFailure({})).toEqual(UNKNOWN_PROBE);
    expect(fromAliveFailure({ token: 'timeout' })).toEqual(UNKNOWN_PROBE);
    expect(fromAliveFailure(['unknown'])).toEqual(UNKNOWN_PROBE);
    expect(fromAliveFailure(['timeout', 'refused'])).toEqual(UNKNOWN_PROBE);
    expect(fromAliveFailure(Symbol('timeout'))).toEqual(UNKNOWN_PROBE);
    expect(fromAliveFailure(Symbol())).toEqual(UNKNOWN_PROBE);
  });

  it('未知トークンで返るオブジェクトは凍結され、呼び出しごとに別参照になる', () => {
    const a = fromAliveFailure('__synthetic_unknown_a__');
    const b = fromAliveFailure('__synthetic_unknown_b__');
    expect(a).toEqual(UNKNOWN_PROBE);
    expect(b).toEqual(UNKNOWN_PROBE);
    expect(a).not.toBe(b);
    expect(Object.isFrozen(a)).toBe(true);
    expect(Object.isFrozen(b)).toBe(true);
  });
});

describe('fromSynthFailure 異常・境界入力', () => {
  it.each([null, undefined, '', [], [null], [undefined]])(
    'null / undefined / 空文字相当 %j は unknown/synth になる',
    (token) => {
      expect(fromSynthFailure(token)).toEqual(UNKNOWN_SYNTH);
    }
  );

  it.each([
    'TIMEOUT',
    'Timeout',
    'QUERY_TIMEOUT',
    'Query_Timeout',
    'UNREACHABLE',
    ' timeout',
    'timeout ',
    ' query_timeout ',
    '\tquery_http',
    'synth_http\n',
    'query-timeout',
    'query timeout',
    'synth http',
    'unknown ',
    ' unknown',
    'ｔｉｍｅｏｕｔ',
    'ｑｕｅｒｙ＿ｔｉｍｅｏｕｔ',
    'タイムアウト',
    '不明',
    '⏰',
    '😀',
    'synth_http😀',
    'null',
    'undefined',
    'NaN',
    'true',
    'false',
    '0',
    '[object Object]'
  ])('未知・大文字小文字違い・空白付き・全角・絵文字トークン %j は unknown/synth になる', (token) => {
    expect(fromSynthFailure(token)).toEqual(UNKNOWN_SYNTH);
  });

  it('巨大な文字列は unknown/synth になる', () => {
    expect(fromSynthFailure(HUGE_TOKEN)).toEqual(UNKNOWN_SYNTH);
    expect(fromSynthFailure(HUGE_TIMEOUT_LIKE)).toEqual(UNKNOWN_SYNTH);
    expect(fromSynthFailure(' '.repeat(5000))).toEqual(UNKNOWN_SYNTH);
    expect(fromSynthFailure('あ'.repeat(5000))).toEqual(UNKNOWN_SYNTH);
    expect(fromSynthFailure('😀'.repeat(2000))).toEqual(UNKNOWN_SYNTH);
  });

  it.each([
    0,
    -0,
    1,
    -1,
    500,
    503,
    1.5,
    NaN,
    Infinity,
    -Infinity,
    true,
    false,
    10n
  ])('数値・真偽値・BigInt %s は unknown/synth になる', (token) => {
    expect(fromSynthFailure(token)).toEqual(UNKNOWN_SYNTH);
  });

  it('通常のオブジェクト・配列・Symbol は unknown/synth になる', () => {
    expect(fromSynthFailure({})).toEqual(UNKNOWN_SYNTH);
    expect(fromSynthFailure({ token: 'synth_http' })).toEqual(UNKNOWN_SYNTH);
    expect(fromSynthFailure(['unknown', 'extra'])).toEqual(UNKNOWN_SYNTH);
    expect(fromSynthFailure(Symbol('synth_http'))).toEqual(UNKNOWN_SYNTH);
  });

  it('未知トークンでは常に同じ凍結済み unknown オブジェクトが返る', () => {
    const a = fromSynthFailure('__synthetic_unknown_a__');
    const b = fromSynthFailure('__synthetic_unknown_b__');
    expect(a).toEqual(UNKNOWN_SYNTH);
    expect(a).toBe(b);
    expect(Object.isFrozen(a)).toBe(true);
  });

  it('プロトタイプ継承プロパティ名は hasOwnProperty ガードが無いため継承値が返る', () => {
    expect(fromSynthFailure('toString')).toBe(Object.prototype.toString);
    expect(fromSynthFailure('hasOwnProperty')).toBe(Object.prototype.hasOwnProperty);
    expect(fromSynthFailure('constructor')).toBe(Object);
    expect(fromSynthFailure('__proto__')).toBe(Object.prototype);
  });

  it('alive 側のプロトタイプ名は継承値ではなく unknown/probe になる対比', () => {
    expect(fromAliveFailure('toString')).toEqual(UNKNOWN_PROBE);
    expect(fromAliveFailure('__proto__')).toEqual(UNKNOWN_PROBE);
  });
});

describe('canonicalLabel 未カバーの cause/stage 組み合わせ', () => {
  it.each([null, undefined, false, 0, '', NaN])(
    'falsy な failure %j は空文字を返す',
    (failure) => {
      expect(canonicalLabel(failure)).toBe('');
    }
  );

  it('probe + payload は接続確認応答不正のラベルになる', () => {
    expect(canonicalLabel({ cause: 'payload', stage: 'probe' })).toBe('VOICEVOXの接続確認応答が不正');
  });

  it.each(['unknown', 'something-else', '', 'TIMEOUT', 'ｔｉｍｅｏｕｔ', '⏰'])(
    'probe + 未知 cause %j は接続確認の理由不明ラベルになる',
    (cause) => {
      expect(canonicalLabel({ cause, stage: 'probe' })).toBe('VOICEVOXの接続確認に失敗(理由不明)');
    }
  );

  it('probe で cause が欠けている場合は理由不明ラベルになる', () => {
    expect(canonicalLabel({ stage: 'probe' })).toBe('VOICEVOXの接続確認に失敗(理由不明)');
    expect(canonicalLabel({ cause: null, stage: 'probe' })).toBe('VOICEVOXの接続確認に失敗(理由不明)');
    expect(canonicalLabel({ cause: 0, stage: 'probe' })).toBe('VOICEVOXの接続確認に失敗(理由不明)');
  });

  it('query + down / not_wired / 未知 cause のラベル', () => {
    expect(canonicalLabel({ cause: 'down', stage: 'query' })).toBe('音声解析時にVOICEVOXへ接続できない');
    expect(canonicalLabel({ cause: 'not_wired', stage: 'query' })).toBe('音声解析の通信経路が切れている');
    expect(canonicalLabel({ cause: 'unknown', stage: 'query' })).toBe('音声解析に失敗(理由不明)');
    expect(canonicalLabel({ cause: 'something-else', stage: 'query' })).toBe('音声解析に失敗(理由不明)');
    expect(canonicalLabel({ stage: 'query' })).toBe('音声解析に失敗(理由不明)');
  });

  it('synth + not_wired は通信経路のラベルになる', () => {
    expect(canonicalLabel({ cause: 'not_wired', stage: 'synth' })).toBe('音声合成の通信経路が切れている');
  });

  it('余分なプロパティはラベル判定に影響しない', () => {
    expect(
      canonicalLabel({ cause: 'payload', stage: 'probe', extra: 'synthetic', id: 'sample-001' })
    ).toBe('VOICEVOXの接続確認応答が不正');
    expect(
      canonicalLabel({ cause: 'not_wired', stage: 'synth', note: 'ｻﾝﾌﾟﾙ😀' })
    ).toBe('音声合成の通信経路が切れている');
  });
});

describe('canonicalLabel 異常な cause/stage', () => {
  it.each([
    {},
    { cause: '', stage: '' },
    { cause: null, stage: null },
    { cause: undefined, stage: undefined },
    { cause: 'timeout' },
    { stage: 'unknown-stage' },
    { cause: 'timeout', stage: '' },
    { cause: 'timeout', stage: 'PROBE' },
    { cause: 'timeout', stage: 'Probe' },
    { cause: 'timeout', stage: ' probe' },
    { cause: 'timeout', stage: 'probe ' },
    { cause: 'timeout', stage: 'ｐｒｏｂｅ' },
    { cause: 'timeout', stage: '⏰' },
    { cause: 'down', stage: 'QUERY' },
    { cause: 'http', stage: 'SYNTH' }
  ])('未知・空・大文字違いの stage を持つ %j は汎用の理由不明ラベルになる', (failure) => {
    expect(canonicalLabel(failure)).toBe('読み上げ失敗(理由不明)');
  });

  it('数値 cause/stage は文字列化されても既知値と一致しなければ汎用ラベルになる', () => {
    expect(canonicalLabel({ cause: 123, stage: 456 })).toBe('読み上げ失敗(理由不明)');
    expect(canonicalLabel({ cause: 0, stage: 0 })).toBe('読み上げ失敗(理由不明)');
  });

  it('数値 cause を probe と組み合わせると probe の理由不明ラベルになる', () => {
    expect(canonicalLabel({ cause: 123, stage: 'probe' })).toBe('VOICEVOXの接続確認に失敗(理由不明)');
    expect(canonicalLabel({ cause: true, stage: 'probe' })).toBe('VOICEVOXの接続確認に失敗(理由不明)');
  });

  it('巨大・全角・絵文字の cause でも stage 側の理由不明ラベルになる', () => {
    expect(canonicalLabel({ cause: HUGE_TOKEN, stage: 'probe' })).toBe('VOICEVOXの接続確認に失敗(理由不明)');
    expect(canonicalLabel({ cause: '😀'.repeat(1000), stage: 'query' })).toBe('音声解析に失敗(理由不明)');
    expect(canonicalLabel({ cause: 'ｄｏｗｎ', stage: 'query' })).toBe('音声解析に失敗(理由不明)');
  });

  it('巨大な stage は汎用の理由不明ラベルになる', () => {
    expect(canonicalLabel({ cause: 'timeout', stage: HUGE_TOKEN })).toBe('読み上げ失敗(理由不明)');
    expect(canonicalLabel({ cause: 'timeout', stage: 'あ'.repeat(5000) })).toBe('読み上げ失敗(理由不明)');
  });

  it('真偽値やオブジェクトをプロパティに持つ場合は文字列化結果で判定される', () => {
    expect(canonicalLabel({ cause: {}, stage: 'probe' })).toBe('VOICEVOXの接続確認に失敗(理由不明)');
    expect(canonicalLabel({ cause: 'timeout', stage: {} })).toBe('読み上げ失敗(理由不明)');
    expect(canonicalLabel({ cause: [], stage: [] })).toBe('読み上げ失敗(理由不明)');
  });

  it('文字列化で既知値になるカスタム toString を持つ cause はその値として判定される', () => {
    const cause = { toString: () => 'payload' };
    expect(canonicalLabel({ cause, stage: 'probe' })).toBe('VOICEVOXの接続確認応答が不正');
  });
});