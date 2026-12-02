import { describe, expect, it } from 'vitest';
import { DEEP_HARVEST_REASONS, isKnownDeepHarvestReason } from './deepHarvestReason.js';

describe('DEEP_HARVEST_REASONS (extra)', () => {
  it('キーは camelCase、値は kebab-case で固定されている', () => {
    expect(Object.keys(DEEP_HARVEST_REASONS)).toEqual([
      'startup',
      'recordingOn',
      'liveIdChange',
      'tabVisible',
    ]);
    expect(Object.values(DEEP_HARVEST_REASONS)).toEqual([
      'startup',
      'recording-on',
      'live-id-change',
      'tab-visible',
    ]);
  });

  it('余分なキーは含まれない', () => {
    expect(DEEP_HARVEST_REASONS).not.toHaveProperty('unknown');
    expect(DEEP_HARVEST_REASONS).not.toHaveProperty('tab_visible');
    expect(DEEP_HARVEST_REASONS).not.toHaveProperty('recording-on');
  });
});

describe('isKnownDeepHarvestReason (extra) — null / undefined / falsy', () => {
  it('undefined / 引数なしは false', () => {
    expect(isKnownDeepHarvestReason(undefined)).toBe(false);
    expect(isKnownDeepHarvestReason()).toBe(false);
  });

  it('false / 0 / -0 / NaN / 0n は false', () => {
    expect(isKnownDeepHarvestReason(false)).toBe(false);
    expect(isKnownDeepHarvestReason(0)).toBe(false);
    expect(isKnownDeepHarvestReason(-0)).toBe(false);
    expect(isKnownDeepHarvestReason(NaN)).toBe(false);
    expect(isKnownDeepHarvestReason(0n)).toBe(false);
  });

  it('空文字・空白だけの文字列は false', () => {
    expect(isKnownDeepHarvestReason(' ')).toBe(false);
    expect(isKnownDeepHarvestReason('   ')).toBe(false);
    expect(isKnownDeepHarvestReason('\t')).toBe(false);
    expect(isKnownDeepHarvestReason('\n')).toBe(false);
    expect(isKnownDeepHarvestReason(' \t\r\n ')).toBe(false);
    expect(isKnownDeepHarvestReason('　')).toBe(false);
  });
});

describe('isKnownDeepHarvestReason (extra) — 前後の空白は trim される', () => {
  it('前後の半角空白・タブ・改行を除けば既知の reason は true', () => {
    expect(isKnownDeepHarvestReason(' startup')).toBe(true);
    expect(isKnownDeepHarvestReason('startup ')).toBe(true);
    expect(isKnownDeepHarvestReason('  startup  ')).toBe(true);
    expect(isKnownDeepHarvestReason('\tstartup\n')).toBe(true);
    expect(isKnownDeepHarvestReason('\r\n recording-on \t')).toBe(true);
    expect(isKnownDeepHarvestReason(' live-id-change ')).toBe(true);
    expect(isKnownDeepHarvestReason('\ttab-visible\n')).toBe(true);
    expect(isKnownDeepHarvestReason('recording-on ')).toBe(true);
    expect(isKnownDeepHarvestReason(' recording-on')).toBe(true);
    expect(isKnownDeepHarvestReason('tab-visible\t')).toBe(true);
  });

  it('前後の BOM は trim されるが、ゼロ幅スペースは除かれない', () => {
    expect(isKnownDeepHarvestReason('﻿startup')).toBe(true);
    expect(isKnownDeepHarvestReason('startup﻿')).toBe(true);
    expect(isKnownDeepHarvestReason('​startup')).toBe(false);
    expect(isKnownDeepHarvestReason('startup​')).toBe(false);
  });

  it('途中の空白・改行は除かれない', () => {
    expect(isKnownDeepHarvestReason('start up')).toBe(false);
    expect(isKnownDeepHarvestReason('startup tab-visible')).toBe(false);
    expect(isKnownDeepHarvestReason('startup\n tab-visible')).toBe(false);
    expect(isKnownDeepHarvestReason('recording -on')).toBe(false);
  });

  it('前後に大量の空白があっても trim されれば true', () => {
    expect(isKnownDeepHarvestReason(`${' '.repeat(10000)}startup`)).toBe(true);
    expect(isKnownDeepHarvestReason(`startup${' '.repeat(10000)}`)).toBe(true);
  });
});

describe('isKnownDeepHarvestReason (extra) — 大文字小文字とキー名', () => {
  it('大文字・混在ケースは false（完全一致）', () => {
    expect(isKnownDeepHarvestReason('STARTUP')).toBe(false);
    expect(isKnownDeepHarvestReason('Startup')).toBe(false);
    expect(isKnownDeepHarvestReason('sTartup')).toBe(false);
    expect(isKnownDeepHarvestReason('RECORDING-ON')).toBe(false);
    expect(isKnownDeepHarvestReason('Tab-Visible')).toBe(false);
  });

  it('キー名（camelCase）は値ではないので false', () => {
    expect(isKnownDeepHarvestReason('recordingOn')).toBe(false);
    expect(isKnownDeepHarvestReason('liveIdChange')).toBe(false);
    expect(isKnownDeepHarvestReason('tabVisible')).toBe(false);
  });

  it('snake_case やハイフンの誤りは false', () => {
    expect(isKnownDeepHarvestReason('recording_on')).toBe(false);
    expect(isKnownDeepHarvestReason('live_id_change')).toBe(false);
    expect(isKnownDeepHarvestReason('tab_visible')).toBe(false);
    expect(isKnownDeepHarvestReason('recording--on')).toBe(false);
    expect(isKnownDeepHarvestReason('tab--visible')).toBe(false);
  });

  it('部分一致・前後への文字追加は false', () => {
    expect(isKnownDeepHarvestReason('start')).toBe(false);
    expect(isKnownDeepHarvestReason('startup2')).toBe(false);
    expect(isKnownDeepHarvestReason('2startup')).toBe(false);
    expect(isKnownDeepHarvestReason('live-id-changee')).toBe(false);
    expect(isKnownDeepHarvestReason('startup,tab-visible')).toBe(false);
    expect(isKnownDeepHarvestReason('startup\0')).toBe(false);
    expect(isKnownDeepHarvestReason('\0startup')).toBe(false);
  });
});

describe('isKnownDeepHarvestReason (extra) — 文字列以外の型', () => {
  it('数値・真偽値・BigInt は false', () => {
    expect(isKnownDeepHarvestReason(1)).toBe(false);
    expect(isKnownDeepHarvestReason(123)).toBe(false);
    expect(isKnownDeepHarvestReason(-1)).toBe(false);
    expect(isKnownDeepHarvestReason(Infinity)).toBe(false);
    expect(isKnownDeepHarvestReason(-Infinity)).toBe(false);
    expect(isKnownDeepHarvestReason(true)).toBe(false);
    expect(isKnownDeepHarvestReason(10n)).toBe(false);
  });

  it('通常のオブジェクトは "[object Object]" になるので false', () => {
    expect(isKnownDeepHarvestReason({})).toBe(false);
    expect(isKnownDeepHarvestReason({ reason: 'startup' })).toBe(false);
  });

  it('String() で既知の値になるオブジェクトは true', () => {
    expect(isKnownDeepHarvestReason({ toString: () => 'startup' })).toBe(true);
    expect(isKnownDeepHarvestReason({ toString: () => ' tab-visible ' })).toBe(true);
    expect(isKnownDeepHarvestReason({ toString: () => 'unknown' })).toBe(false);
    expect(isKnownDeepHarvestReason(new String('startup'))).toBe(true);
    expect(isKnownDeepHarvestReason(new String(' startup '))).toBe(true);
  });

  it('配列は String() 変換の結果で判定される', () => {
    expect(isKnownDeepHarvestReason([])).toBe(false);
    expect(isKnownDeepHarvestReason(['startup'])).toBe(true);
    expect(isKnownDeepHarvestReason([' startup '])).toBe(true);
    expect(isKnownDeepHarvestReason(['tab-visible'])).toBe(true);
    expect(isKnownDeepHarvestReason(['startup', 'tab-visible'])).toBe(false);
    expect(isKnownDeepHarvestReason([null])).toBe(false);
    expect(isKnownDeepHarvestReason([undefined])).toBe(false);
  });

  it('Symbol は文字列化されても既知の値にはならない', () => {
    expect(isKnownDeepHarvestReason(Symbol('startup'))).toBe(false);
    expect(isKnownDeepHarvestReason(Symbol())).toBe(false);
  });
});

describe('isKnownDeepHarvestReason (extra) — 全角文字・日本語・絵文字・巨大な値', () => {
  it('全角英字・全角ハイフンは false', () => {
    expect(isKnownDeepHarvestReason('ｓｔａｒｔｕｐ')).toBe(false);
    expect(isKnownDeepHarvestReason('ｔａｂ－ｖｉｓｉｂｌｅ')).toBe(false);
  });

  it('日本語の説明文は false', () => {
    expect(isKnownDeepHarvestReason('スタートアップ')).toBe(false);
    expect(isKnownDeepHarvestReason('起動')).toBe(false);
    expect(isKnownDeepHarvestReason('記録ON')).toBe(false);
    expect(isKnownDeepHarvestReason('配信切替')).toBe(false);
    expect(isKnownDeepHarvestReason('タブ可視')).toBe(false);
  });

  it('絵文字単体・絵文字付きは false', () => {
    expect(isKnownDeepHarvestReason('😀')).toBe(false);
    expect(isKnownDeepHarvestReason('startup😀')).toBe(false);
    expect(isKnownDeepHarvestReason('😀startup')).toBe(false);
    expect(isKnownDeepHarvestReason('😀 startup')).toBe(false);
    expect(isKnownDeepHarvestReason('🎥')).toBe(false);
  });

  it('巨大な文字列は false', () => {
    expect(isKnownDeepHarvestReason('a'.repeat(10000))).toBe(false);
    expect(isKnownDeepHarvestReason(`startup${'a'.repeat(10000)}`)).toBe(false);
    expect(isKnownDeepHarvestReason('startup'.repeat(1000))).toBe(false);
  });
});
