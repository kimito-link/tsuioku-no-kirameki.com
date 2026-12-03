import { describe, it, expect } from 'vitest';
import {
  LIVE_ENDED_PREFIX,
  liveEndedStorageKey,
  buildLiveEndedFlag,
  isLiveEndedFlag,
} from './liveEndedFlag.js';

describe('LIVE_ENDED_PREFIX', () => {
  it('接頭辞は nls_live_ended_ である', () => {
    expect(LIVE_ENDED_PREFIX).toBe('nls_live_ended_');
  });
});

describe('liveEndedStorageKey', () => {
  it('通常の liveId に接頭辞を付ける', () => {
    expect(liveEndedStorageKey('lv123')).toBe('nls_live_ended_lv123');
    expect(liveEndedStorageKey('lv0001')).toBe('nls_live_ended_lv0001');
    expect(liveEndedStorageKey('syn-live-001')).toBe('nls_live_ended_syn-live-001');
  });

  it('大文字は小文字に正規化される（LV123 → lv123）', () => {
    expect(liveEndedStorageKey('LV123')).toBe('nls_live_ended_lv123');
    expect(liveEndedStorageKey('LvAbC')).toBe('nls_live_ended_lvabc');
    expect(liveEndedStorageKey('ABC')).toBe('nls_live_ended_abc');
  });

  it('前後の空白（半角スペース・タブ・改行）は trim される', () => {
    expect(liveEndedStorageKey('  lv123  ')).toBe('nls_live_ended_lv123');
    expect(liveEndedStorageKey('\tlv123\n')).toBe('nls_live_ended_lv123');
    expect(liveEndedStorageKey(' LV123 ')).toBe('nls_live_ended_lv123');
  });

  it('前後の全角スペースは trim される', () => {
    expect(liveEndedStorageKey('　lv123　')).toBe('nls_live_ended_lv123');
  });

  it('内部の空白は保持される', () => {
    expect(liveEndedStorageKey('lv 123')).toBe('nls_live_ended_lv 123');
  });

  it('空文字・空白のみは接頭辞だけになる', () => {
    expect(liveEndedStorageKey('')).toBe('nls_live_ended_');
    expect(liveEndedStorageKey('   ')).toBe('nls_live_ended_');
    expect(liveEndedStorageKey('　')).toBe('nls_live_ended_');
  });

  it('null / undefined は接頭辞だけになる', () => {
    expect(liveEndedStorageKey(null)).toBe('nls_live_ended_');
    expect(liveEndedStorageKey(undefined)).toBe('nls_live_ended_');
    expect(liveEndedStorageKey()).toBe('nls_live_ended_');
  });

  it('falsy な 0 / false は接頭辞だけになる', () => {
    expect(liveEndedStorageKey(0)).toBe('nls_live_ended_');
    expect(liveEndedStorageKey(false)).toBe('nls_live_ended_');
  });

  it('数値は文字列化される', () => {
    expect(liveEndedStorageKey(123)).toBe('nls_live_ended_123');
    expect(liveEndedStorageKey(123.5)).toBe('nls_live_ended_123.5');
    expect(liveEndedStorageKey(-1)).toBe('nls_live_ended_-1');
  });

  it('全角文字は小文字化のみで半角化はされない', () => {
    expect(liveEndedStorageKey('ＬＶ１２３')).toBe('nls_live_ended_ｌｖ１２３');
    expect(liveEndedStorageKey('テスト123')).toBe('nls_live_ended_テスト123');
  });

  it('絵文字はそのまま保持される', () => {
    expect(liveEndedStorageKey('lv123🔥')).toBe('nls_live_ended_lv123🔥');
    expect(liveEndedStorageKey('🎤LV999')).toBe('nls_live_ended_🎤lv999');
  });

  it('巨大な文字列でもそのまま連結される', () => {
    const huge = 'a'.repeat(10000);
    expect(liveEndedStorageKey(huge)).toBe(`nls_live_ended_${huge}`);
    expect(liveEndedStorageKey(huge)).toHaveLength(LIVE_ENDED_PREFIX.length + 10000);
  });
});

describe('buildLiveEndedFlag', () => {
  it('通常の入力をそのまま保持する', () => {
    expect(
      buildLiveEndedFlag({ liveId: 'lv123', endedAt: 1700000000000, elapsedSecAtEnd: 3600 }),
    ).toEqual({ liveId: 'lv123', endedAt: 1700000000000, elapsedSecAtEnd: 3600 });
  });

  it('opts 省略 / undefined / 空オブジェクトではデフォルトになる', () => {
    const expected = { liveId: '', endedAt: 0, elapsedSecAtEnd: null };
    expect(buildLiveEndedFlag()).toEqual(expected);
    expect(buildLiveEndedFlag(undefined)).toEqual(expected);
    expect(buildLiveEndedFlag({})).toEqual(expected);
  });

  it('liveId は trim と小文字化がされる', () => {
    expect(buildLiveEndedFlag({ liveId: '  LV123  ' })).toEqual({
      liveId: 'lv123',
      endedAt: 0,
      elapsedSecAtEnd: null,
    });
    expect(buildLiveEndedFlag({ liveId: '\tLvAbC\n' }).liveId).toBe('lvabc');
    expect(buildLiveEndedFlag({ liveId: '　LV999　' }).liveId).toBe('lv999');
  });

  it('liveId が null / undefined / 空文字 / 空白のみでは空文字になる', () => {
    expect(buildLiveEndedFlag({ liveId: null }).liveId).toBe('');
    expect(buildLiveEndedFlag({ liveId: undefined }).liveId).toBe('');
    expect(buildLiveEndedFlag({ liveId: '' }).liveId).toBe('');
    expect(buildLiveEndedFlag({ liveId: '   ' }).liveId).toBe('');
  });

  it('liveId が数値の場合は文字列化され、0 は空文字になる', () => {
    expect(buildLiveEndedFlag({ liveId: 12345 }).liveId).toBe('12345');
    expect(buildLiveEndedFlag({ liveId: 0 }).liveId).toBe('');
    expect(buildLiveEndedFlag({ liveId: -7 }).liveId).toBe('-7');
  });

  it('liveId の全角文字・絵文字は保持される（半角化はされない）', () => {
    expect(buildLiveEndedFlag({ liveId: 'ＬＶ１２３' }).liveId).toBe('ｌｖ１２３');
    expect(buildLiveEndedFlag({ liveId: 'LV123🔥' }).liveId).toBe('lv123🔥');
    expect(buildLiveEndedFlag({ liveId: 'テストID' }).liveId).toBe('テストid');
  });

  it('liveId が巨大な文字列でも保持される', () => {
    const huge = 'B'.repeat(5000);
    expect(buildLiveEndedFlag({ liveId: huge }).liveId).toBe('b'.repeat(5000));
  });

  it('endedAt が 0 / 負 / 未指定 / null では 0 になる', () => {
    expect(buildLiveEndedFlag({ endedAt: 0 }).endedAt).toBe(0);
    expect(buildLiveEndedFlag({ endedAt: -1 }).endedAt).toBe(0);
    expect(buildLiveEndedFlag({ endedAt: -1700000000000 }).endedAt).toBe(0);
    expect(buildLiveEndedFlag({ endedAt: undefined }).endedAt).toBe(0);
    expect(buildLiveEndedFlag({ endedAt: null }).endedAt).toBe(0);
    expect(buildLiveEndedFlag({ endedAt: '' }).endedAt).toBe(0);
  });

  it('endedAt の小数は切り捨てられる', () => {
    expect(buildLiveEndedFlag({ endedAt: 100.9 }).endedAt).toBe(100);
    expect(buildLiveEndedFlag({ endedAt: 100.1 }).endedAt).toBe(100);
    expect(buildLiveEndedFlag({ endedAt: 0.9 }).endedAt).toBe(0);
    expect(buildLiveEndedFlag({ endedAt: 1.999 }).endedAt).toBe(1);
  });

  it('endedAt が NaN / Infinity / -Infinity / 非数値文字列では 0 になる', () => {
    expect(buildLiveEndedFlag({ endedAt: NaN }).endedAt).toBe(0);
    expect(buildLiveEndedFlag({ endedAt: Infinity }).endedAt).toBe(0);
    expect(buildLiveEndedFlag({ endedAt: -Infinity }).endedAt).toBe(0);
    expect(buildLiveEndedFlag({ endedAt: 'abc' }).endedAt).toBe(0);
    expect(buildLiveEndedFlag({ endedAt: '🔥' }).endedAt).toBe(0);
  });

  it('endedAt の文字列数値は数値として扱われる', () => {
    expect(buildLiveEndedFlag({ endedAt: '1700000000000' }).endedAt).toBe(1700000000000);
    expect(buildLiveEndedFlag({ endedAt: '123.9' }).endedAt).toBe(123);
    expect(buildLiveEndedFlag({ endedAt: '  456  ' }).endedAt).toBe(456);
    expect(buildLiveEndedFlag({ endedAt: '0' }).endedAt).toBe(0);
    expect(buildLiveEndedFlag({ endedAt: '-5' }).endedAt).toBe(0);
  });

  it('endedAt の真偽値・巨大な値は Number 変換に従う', () => {
    expect(buildLiveEndedFlag({ endedAt: true }).endedAt).toBe(1);
    expect(buildLiveEndedFlag({ endedAt: false }).endedAt).toBe(0);
    expect(buildLiveEndedFlag({ endedAt: Number.MAX_SAFE_INTEGER }).endedAt).toBe(
      Number.MAX_SAFE_INTEGER,
    );
    expect(buildLiveEndedFlag({ endedAt: 1e21 }).endedAt).toBe(1e21);
  });

  it('elapsedSecAtEnd が 0 のときは null ではなく 0 を保つ', () => {
    expect(buildLiveEndedFlag({ elapsedSecAtEnd: 0 }).elapsedSecAtEnd).toBe(0);
    expect(buildLiveEndedFlag({ elapsedSecAtEnd: 0.9 }).elapsedSecAtEnd).toBe(0);
    expect(buildLiveEndedFlag({ elapsedSecAtEnd: '0' }).elapsedSecAtEnd).toBe(0);
  });

  it('elapsedSecAtEnd が負 / 未指定 / null では null になる', () => {
    expect(buildLiveEndedFlag({ elapsedSecAtEnd: -1 }).elapsedSecAtEnd).toBeNull();
    expect(buildLiveEndedFlag({ elapsedSecAtEnd: -0.5 }).elapsedSecAtEnd).toBeNull();
    expect(buildLiveEndedFlag({ elapsedSecAtEnd: undefined }).elapsedSecAtEnd).toBeNull();
    expect(buildLiveEndedFlag({}).elapsedSecAtEnd).toBeNull();
    // Number(null) は 0 で >= 0 を満たすため null ではなく 0 になる
    expect(buildLiveEndedFlag({ elapsedSecAtEnd: null }).elapsedSecAtEnd).toBe(0);
    // Number('') は 0 で >= 0 を満たすため null ではなく 0 になる
    expect(buildLiveEndedFlag({ elapsedSecAtEnd: '' }).elapsedSecAtEnd).toBe(0);
  });

  it('elapsedSecAtEnd の小数は切り捨てられる', () => {
    expect(buildLiveEndedFlag({ elapsedSecAtEnd: 3661.9 }).elapsedSecAtEnd).toBe(3661);
    expect(buildLiveEndedFlag({ elapsedSecAtEnd: 59.999 }).elapsedSecAtEnd).toBe(59);
  });

  it('elapsedSecAtEnd が NaN / Infinity / 非数値文字列では null になる', () => {
    expect(buildLiveEndedFlag({ elapsedSecAtEnd: NaN }).elapsedSecAtEnd).toBeNull();
    expect(buildLiveEndedFlag({ elapsedSecAtEnd: Infinity }).elapsedSecAtEnd).toBeNull();
    expect(buildLiveEndedFlag({ elapsedSecAtEnd: -Infinity }).elapsedSecAtEnd).toBeNull();
    expect(buildLiveEndedFlag({ elapsedSecAtEnd: 'abc' }).elapsedSecAtEnd).toBeNull();
    expect(buildLiveEndedFlag({ elapsedSecAtEnd: '🎤' }).elapsedSecAtEnd).toBeNull();
  });

  it('elapsedSecAtEnd の文字列数値・巨大な値は数値として扱われる', () => {
    expect(buildLiveEndedFlag({ elapsedSecAtEnd: '3600' }).elapsedSecAtEnd).toBe(3600);
    expect(buildLiveEndedFlag({ elapsedSecAtEnd: '3600.9' }).elapsedSecAtEnd).toBe(3600);
    expect(buildLiveEndedFlag({ elapsedSecAtEnd: Number.MAX_SAFE_INTEGER }).elapsedSecAtEnd).toBe(
      Number.MAX_SAFE_INTEGER,
    );
  });

  it('余分なプロパティは結果に含まれない', () => {
    expect(
      buildLiveEndedFlag({
        liveId: 'lv1',
        endedAt: 100,
        elapsedSecAtEnd: 10,
        extra: 'syn-extra',
        another: 999,
      }),
    ).toEqual({ liveId: 'lv1', endedAt: 100, elapsedSecAtEnd: 10 });
  });

  it('opts に null を渡すと例外になる（デフォルトは undefined のみ）', () => {
    expect(() => buildLiveEndedFlag(null)).toThrow(TypeError);
  });

  it('opts に文字列・数値を渡してもデフォルト相当になる', () => {
    const expected = { liveId: '', endedAt: 0, elapsedSecAtEnd: null };
    expect(buildLiveEndedFlag('lv123')).toEqual(expected);
    expect(buildLiveEndedFlag(123)).toEqual(expected);
  });

  it('入力オブジェクトは変更されない', () => {
    const opts = { liveId: ' LV123 ', endedAt: 100.9, elapsedSecAtEnd: 10.9 };
    buildLiveEndedFlag(opts);
    expect(opts).toEqual({ liveId: ' LV123 ', endedAt: 100.9, elapsedSecAtEnd: 10.9 });
  });
});

describe('isLiveEndedFlag', () => {
  it('buildLiveEndedFlag の正常な出力は true になる', () => {
    expect(
      isLiveEndedFlag(
        buildLiveEndedFlag({ liveId: 'lv123', endedAt: 1700000000000, elapsedSecAtEnd: 60 }),
      ),
    ).toBe(true);
    expect(isLiveEndedFlag({ liveId: 'lv123', endedAt: 1 })).toBe(true);
    expect(isLiveEndedFlag({ liveId: 'lv123', endedAt: 0.5 })).toBe(true);
  });

  it('buildLiveEndedFlag の endedAt が 0 の出力は false になる', () => {
    expect(isLiveEndedFlag(buildLiveEndedFlag({ liveId: 'lv123' }))).toBe(false);
    expect(isLiveEndedFlag(buildLiveEndedFlag())).toBe(false);
    expect(isLiveEndedFlag(buildLiveEndedFlag({ liveId: 'lv123', endedAt: 0 }))).toBe(false);
  });

  it('null / undefined / プリミティブは false になる', () => {
    expect(isLiveEndedFlag(null)).toBe(false);
    expect(isLiveEndedFlag(undefined)).toBe(false);
    expect(isLiveEndedFlag()).toBe(false);
    expect(isLiveEndedFlag('lv123')).toBe(false);
    expect(isLiveEndedFlag(123)).toBe(false);
    expect(isLiveEndedFlag(0)).toBe(false);
    expect(isLiveEndedFlag(true)).toBe(false);
    expect(isLiveEndedFlag('')).toBe(false);
  });

  it('配列は false になる', () => {
    expect(isLiveEndedFlag([])).toBe(false);
    expect(isLiveEndedFlag([{ liveId: 'lv123', endedAt: 1 }])).toBe(false);
    expect(isLiveEndedFlag(['lv123', 1])).toBe(false);
  });

  it('空オブジェクト・プロパティ不足は false になる', () => {
    expect(isLiveEndedFlag({})).toBe(false);
    expect(isLiveEndedFlag({ liveId: 'lv123' })).toBe(false);
    expect(isLiveEndedFlag({ endedAt: 100 })).toBe(false);
    expect(isLiveEndedFlag({ liveId: 'lv123', elapsedSecAtEnd: 10 })).toBe(false);
  });

  it('endedAt が 0 / 負 / NaN では false になる', () => {
    expect(isLiveEndedFlag({ liveId: 'lv123', endedAt: 0 })).toBe(false);
    expect(isLiveEndedFlag({ liveId: 'lv123', endedAt: -1 })).toBe(false);
    expect(isLiveEndedFlag({ liveId: 'lv123', endedAt: NaN })).toBe(false);
  });

  it('endedAt が文字列では false になる（数値文字列でも）', () => {
    expect(isLiveEndedFlag({ liveId: 'lv123', endedAt: '1700000000000' })).toBe(false);
    expect(isLiveEndedFlag({ liveId: 'lv123', endedAt: '1' })).toBe(false);
    expect(isLiveEndedFlag({ liveId: 'lv123', endedAt: null })).toBe(false);
    expect(isLiveEndedFlag({ liveId: 'lv123', endedAt: undefined })).toBe(false);
    expect(isLiveEndedFlag({ liveId: 'lv123', endedAt: true })).toBe(false);
  });

  it('liveId が文字列でない場合は false になる', () => {
    expect(isLiveEndedFlag({ liveId: 123, endedAt: 100 })).toBe(false);
    expect(isLiveEndedFlag({ liveId: null, endedAt: 100 })).toBe(false);
    expect(isLiveEndedFlag({ liveId: undefined, endedAt: 100 })).toBe(false);
    expect(isLiveEndedFlag({ liveId: ['lv123'], endedAt: 100 })).toBe(false);
    expect(isLiveEndedFlag({ liveId: { id: 'lv123' }, endedAt: 100 })).toBe(false);
  });

  it('liveId が空文字でも endedAt が正なら true になる', () => {
    expect(isLiveEndedFlag({ liveId: '', endedAt: 100 })).toBe(true);
  });

  it('elapsedSecAtEnd は判定に影響しない', () => {
    expect(isLiveEndedFlag({ liveId: 'lv123', endedAt: 100, elapsedSecAtEnd: null })).toBe(true);
    expect(isLiveEndedFlag({ liveId: 'lv123', endedAt: 100, elapsedSecAtEnd: 0 })).toBe(true);
    expect(isLiveEndedFlag({ liveId: 'lv123', endedAt: 100, elapsedSecAtEnd: 'abc' })).toBe(true);
    expect(isLiveEndedFlag({ liveId: 'lv123', endedAt: 100 })).toBe(true);
  });

  it('endedAt が Infinity でも typeof が number で正なら true になる', () => {
    expect(isLiveEndedFlag({ liveId: 'lv123', endedAt: Infinity })).toBe(true);
  });

  it('余分なプロパティがあっても true になる', () => {
    expect(
      isLiveEndedFlag({ liveId: 'syn-live-777', endedAt: 999, extra: '🔥', nested: { a: 1 } }),
    ).toBe(true);
  });

  it('liveId に全角文字・絵文字が含まれていても true になる', () => {
    expect(isLiveEndedFlag({ liveId: 'ｌｖ１２３', endedAt: 100 })).toBe(true);
    expect(isLiveEndedFlag({ liveId: 'lv123🔥', endedAt: 100 })).toBe(true);
  });
});