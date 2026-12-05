import { describe, it, expect } from 'vitest';
import { PIPELINE_LOG_PREFIX, formatPipelinePhase } from './commentPipelineLog.js';

describe('PIPELINE_LOG_PREFIX', () => {
  it('接頭辞は [comment-pipeline] である', () => {
    expect(PIPELINE_LOG_PREFIX).toBe('[comment-pipeline]');
  });
});

describe('formatPipelinePhase - start', () => {
  it('通常値を整形する', () => {
    expect(formatPipelinePhase('start', { liveId: 'syn-live-001', existingCount: 3, incomingCount: 5 }))
      .toBe('[comment-pipeline] 開始: liveId=syn-live-001, existing=3, incoming=5');
  });

  it('件数が 0 の境界値を整形する', () => {
    expect(formatPipelinePhase('start', { liveId: 'syn-live-002', existingCount: 0, incomingCount: 0 }))
      .toBe('[comment-pipeline] 開始: liveId=syn-live-002, existing=0, incoming=0');
  });

  it('liveId が空文字でもそのまま入る', () => {
    expect(formatPipelinePhase('start', { liveId: '', existingCount: 1, incomingCount: 2 }))
      .toBe('[comment-pipeline] 開始: liveId=, existing=1, incoming=2');
  });

  it('項目が無いと undefined がそのまま入る', () => {
    expect(formatPipelinePhase('start', {}))
      .toBe('[comment-pipeline] 開始: liveId=undefined, existing=undefined, incoming=undefined');
  });

  it('data が undefined だと TypeError になる', () => {
    expect(() => formatPipelinePhase('start', undefined)).toThrow(TypeError);
  });

  it('data が null だと TypeError になる', () => {
    expect(() => formatPipelinePhase('start', null)).toThrow(TypeError);
  });

  it('null / undefined の項目はそのまま文字列化される', () => {
    expect(formatPipelinePhase('start', { liveId: null, existingCount: undefined, incomingCount: null }))
      .toBe('[comment-pipeline] 開始: liveId=null, existing=undefined, incoming=null');
  });

  it('巨大な件数をそのまま文字列化する', () => {
    expect(formatPipelinePhase('start', { liveId: 'syn-live-big', existingCount: 9007199254740991, incomingCount: 9007199254740991 }))
      .toBe('[comment-pipeline] 開始: liveId=syn-live-big, existing=9007199254740991, incoming=9007199254740991');
  });

  it('負数・NaN・Infinity もそのまま文字列化する', () => {
    expect(formatPipelinePhase('start', { liveId: 'syn-live-neg', existingCount: -1, incomingCount: -100 }))
      .toBe('[comment-pipeline] 開始: liveId=syn-live-neg, existing=-1, incoming=-100');
    expect(formatPipelinePhase('start', { liveId: 'syn-live-nan', existingCount: NaN, incomingCount: Infinity }))
      .toBe('[comment-pipeline] 開始: liveId=syn-live-nan, existing=NaN, incoming=Infinity');
  });

  it('全角文字と絵文字を含む liveId がそのまま入る', () => {
    expect(formatPipelinePhase('start', { liveId: '合成ライブＡＢＣ🎬', existingCount: 2, incomingCount: 4 }))
      .toBe('[comment-pipeline] 開始: liveId=合成ライブＡＢＣ🎬, existing=2, incoming=4');
  });

  it('数値型 liveId も文字列化される', () => {
    expect(formatPipelinePhase('start', { liveId: 12345, existingCount: 0, incomingCount: 1 }))
      .toBe('[comment-pipeline] 開始: liveId=12345, existing=0, incoming=1');
  });
});

describe('formatPipelinePhase - merge', () => {
  it('通常値を整形する', () => {
    expect(formatPipelinePhase('merge', { added: 7, storageTouched: true }))
      .toBe('[comment-pipeline] マージ: +7件追加, touched=true');
  });

  it('added が 0 で touched が false の境界値を整形する', () => {
    expect(formatPipelinePhase('merge', { added: 0, storageTouched: false }))
      .toBe('[comment-pipeline] マージ: +0件追加, touched=false');
  });

  it('項目が無いと undefined がそのまま入る', () => {
    expect(formatPipelinePhase('merge', {}))
      .toBe('[comment-pipeline] マージ: +undefined件追加, touched=undefined');
  });

  it('data が null だと TypeError になる', () => {
    expect(() => formatPipelinePhase('merge', null)).toThrow(TypeError);
  });

  it('負の added と文字列の touched がそのまま入る', () => {
    expect(formatPipelinePhase('merge', { added: -3, storageTouched: 'syn-flag' }))
      .toBe('[comment-pipeline] マージ: +-3件追加, touched=syn-flag');
  });

  it('巨大な added をそのまま文字列化する', () => {
    expect(formatPipelinePhase('merge', { added: 1e21, storageTouched: 1 }))
      .toBe('[comment-pipeline] マージ: +1e+21件追加, touched=1');
  });
});

describe('formatPipelinePhase - commit', () => {
  it('通常値を整形する', () => {
    expect(formatPipelinePhase('commit', { keysWritten: 4 }))
      .toBe('[comment-pipeline] 保存: 4キー');
  });

  it('keysWritten が 0 の境界値を整形する', () => {
    expect(formatPipelinePhase('commit', { keysWritten: 0 }))
      .toBe('[comment-pipeline] 保存: 0キー');
  });

  it('項目が無いと undefined がそのまま入る', () => {
    expect(formatPipelinePhase('commit', {}))
      .toBe('[comment-pipeline] 保存: undefinedキー');
  });

  it('data が null だと TypeError になる', () => {
    expect(() => formatPipelinePhase('commit', null)).toThrow(TypeError);
  });

  it('負数と巨大な値をそのまま文字列化する', () => {
    expect(formatPipelinePhase('commit', { keysWritten: -2 }))
      .toBe('[comment-pipeline] 保存: -2キー');
    expect(formatPipelinePhase('commit', { keysWritten: 9007199254740991 }))
      .toBe('[comment-pipeline] 保存: 9007199254740991キー');
  });

  it('文字列の keysWritten がそのまま入る', () => {
    expect(formatPipelinePhase('commit', { keysWritten: '３' }))
      .toBe('[comment-pipeline] 保存: ３キー');
  });
});

describe('formatPipelinePhase - done', () => {
  it('通常値を整形する', () => {
    expect(formatPipelinePhase('done', { totalCount: 42, elapsedMs: 128 }))
      .toBe('[comment-pipeline] 完了: 合計42件 (128ms)');
  });

  it('0 件 0ms の境界値を整形する', () => {
    expect(formatPipelinePhase('done', { totalCount: 0, elapsedMs: 0 }))
      .toBe('[comment-pipeline] 完了: 合計0件 (0ms)');
  });

  it('項目が無いと undefined がそのまま入る', () => {
    expect(formatPipelinePhase('done', {}))
      .toBe('[comment-pipeline] 完了: 合計undefined件 (undefinedms)');
  });

  it('data が null だと TypeError になる', () => {
    expect(() => formatPipelinePhase('done', null)).toThrow(TypeError);
  });

  it('小数・負数・巨大な elapsedMs がそのまま入る', () => {
    expect(formatPipelinePhase('done', { totalCount: 1, elapsedMs: 12.5 }))
      .toBe('[comment-pipeline] 完了: 合計1件 (12.5ms)');
    expect(formatPipelinePhase('done', { totalCount: 9007199254740991, elapsedMs: -5 }))
      .toBe('[comment-pipeline] 完了: 合計9007199254740991件 (-5ms)');
  });

  it('-0 は 0 と文字列化される', () => {
    expect(formatPipelinePhase('done', { totalCount: -0, elapsedMs: -0 }))
      .toBe('[comment-pipeline] 完了: 合計0件 (0ms)');
  });
});

describe('formatPipelinePhase - skip', () => {
  it('通常の理由を整形する', () => {
    expect(formatPipelinePhase('skip', { reason: 'syn-reason-empty' }))
      .toBe('[comment-pipeline] スキップ: syn-reason-empty');
  });

  it('reason が空文字でもそのまま入る', () => {
    expect(formatPipelinePhase('skip', { reason: '' }))
      .toBe('[comment-pipeline] スキップ: ');
  });

  it('項目が無いと undefined がそのまま入る', () => {
    expect(formatPipelinePhase('skip', {}))
      .toBe('[comment-pipeline] スキップ: undefined');
  });

  it('reason が null だと null がそのまま入る', () => {
    expect(formatPipelinePhase('skip', { reason: null }))
      .toBe('[comment-pipeline] スキップ: null');
  });

  it('data が null だと TypeError になる', () => {
    expect(() => formatPipelinePhase('skip', null)).toThrow(TypeError);
  });

  it('全角文字の理由がそのまま入る', () => {
    expect(formatPipelinePhase('skip', { reason: '合成理由：対象なし' }))
      .toBe('[comment-pipeline] スキップ: 合成理由：対象なし');
  });

  it('絵文字を含む理由がそのまま入る', () => {
    expect(formatPipelinePhase('skip', { reason: 'syn ⏭️ スキップ 🎬✨' }))
      .toBe('[comment-pipeline] スキップ: syn ⏭️ スキップ 🎬✨');
  });

  it('改行や長い理由もそのまま入る', () => {
    expect(formatPipelinePhase('skip', { reason: 'line1\nline2' }))
      .toBe('[comment-pipeline] スキップ: line1\nline2');
    const longReason = 'あ'.repeat(1000);
    expect(formatPipelinePhase('skip', { reason: longReason }))
      .toBe(`[comment-pipeline] スキップ: ${longReason}`);
  });

  it('数値の理由も文字列化される', () => {
    expect(formatPipelinePhase('skip', { reason: 0 }))
      .toBe('[comment-pipeline] スキップ: 0');
  });
});

describe('formatPipelinePhase - 未知の phase (default)', () => {
  it('未知の文字列は JSON.stringify で整形する', () => {
    expect(formatPipelinePhase('unknown-phase', { a: 1, b: 'syn' }))
      .toBe('[comment-pipeline] unknown-phase: {"a":1,"b":"syn"}');
  });

  it('大文字の START は start とは別扱いで default になる', () => {
    expect(formatPipelinePhase('START', { liveId: 'syn-live-001', existingCount: 1, incomingCount: 2 }))
      .toBe('[comment-pipeline] START: {"liveId":"syn-live-001","existingCount":1,"incomingCount":2}');
  });

  it('前後に空白がある phase は default になる', () => {
    expect(formatPipelinePhase(' start', { x: 1 }))
      .toBe('[comment-pipeline]  start: {"x":1}');
    expect(formatPipelinePhase('done ', { x: 1 }))
      .toBe('[comment-pipeline] done : {"x":1}');
  });

  it('空文字の phase は default になる', () => {
    expect(formatPipelinePhase('', { x: 1 }))
      .toBe('[comment-pipeline] : {"x":1}');
    expect(formatPipelinePhase('', {}))
      .toBe('[comment-pipeline] : {}');
  });

  it('data が null なら null と入る', () => {
    expect(formatPipelinePhase('other', null))
      .toBe('[comment-pipeline] other: null');
  });

  it('data が undefined なら undefined と入る', () => {
    expect(formatPipelinePhase('other', undefined))
      .toBe('[comment-pipeline] other: undefined');
  });

  it('data が空オブジェクトなら {} と入る', () => {
    expect(formatPipelinePhase('other', {}))
      .toBe('[comment-pipeline] other: {}');
  });

  it('data が配列なら JSON 配列になる', () => {
    expect(formatPipelinePhase('other', [1, 'syn', null]))
      .toBe('[comment-pipeline] other: [1,"syn",null]');
  });

  it('phase が null / undefined でも default で文字列化される', () => {
    expect(formatPipelinePhase(null, { x: 1 }))
      .toBe('[comment-pipeline] null: {"x":1}');
    expect(formatPipelinePhase(undefined, { x: 1 }))
      .toBe('[comment-pipeline] undefined: {"x":1}');
  });

  it('phase が数値でも default で文字列化される', () => {
    expect(formatPipelinePhase(123, { x: 1 }))
      .toBe('[comment-pipeline] 123: {"x":1}');
  });

  it('全角文字・絵文字を含む phase と data がそのまま JSON 化される', () => {
    expect(formatPipelinePhase('合成フェーズ🎬', { reason: '合成🎬', n: 1 }))
      .toBe('[comment-pipeline] 合成フェーズ🎬: {"reason":"合成🎬","n":1}');
  });

  it('JSON 化で NaN と Infinity は null になる', () => {
    expect(formatPipelinePhase('other', { a: NaN, b: Infinity }))
      .toBe('[comment-pipeline] other: {"a":null,"b":null}');
  });

  it('巨大な値を含む data が JSON 化される', () => {
    expect(formatPipelinePhase('other', { n: 9007199254740991 }))
      .toBe('[comment-pipeline] other: {"n":9007199254740991}');
  });

  it('循環参照の data では JSON.stringify が TypeError を投げる', () => {
    const circular = { name: 'syn-circular' };
    circular.self = circular;
    expect(() => formatPipelinePhase('other', circular)).toThrow(TypeError);
  });
});