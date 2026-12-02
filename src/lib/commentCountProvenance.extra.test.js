import { describe, expect, it } from 'vitest';
import { buildCommentCountProvenance } from './commentCountProvenance.js';

describe('buildCommentCountProvenance: 未取得・判定境界・巨大件数', () => {
  it.each([null, undefined, {}, { recordedCount: '', officialCommentCount: null }, { recordedCount: '１２', officialCommentCount: '😀' }])('数値が取得できなければ出どころを作らない (%#)', input => {
    expect(buildCommentCountProvenance(input)).toBeNull();
  });
  it('既知の0件と片側だけの未取得を区別する', () => {
    expect(buildCommentCountProvenance({ recordedCount: 0, officialCommentCount: 0 })).toMatchObject({ recorded: { value: 0 }, official: { value: 0 }, ratePct: null, verdict: 'unknown' });
    expect(buildCommentCountProvenance({ recordedCount: 5, officialCommentCount: undefined })).toMatchObject({ recorded: { value: 5 }, official: { value: null }, ratePct: null, verdict: 'unknown' });
  });
  it.each([[60000, 'check'], [60001, 'normal']])('公式値の鮮度 %s ms の判定は %s', (age, verdict) => {
    expect(buildCommentCountProvenance({ lv: 'synthetic-😀', recordedCount: 130, officialCommentCount: 100, officialCommentStatsAgeMs: age })).toMatchObject({ lv: 'synthetic-😀', ratePct: 130, verdict, official: { ageLabel: '60秒前' } });
  });
  it.each([[1304, 130, 'normal'], [1305, 131, 'check']])('丸め後の130%%境界を確認する (%#)', (recordedCount, ratePct, verdict) => {
    expect(buildCommentCountProvenance({ recordedCount, officialCommentCount: 1000, officialCommentStatsAgeMs: 60001 })).toMatchObject({ ratePct, verdict });
  });
  it('公式統計の時刻がundefinedなら取り込み時刻へフォールバックする', () => {
    expect(buildCommentCountProvenance({ recordedCount: 101, officialCommentCount: 100, officialCommentStatsAgeMs: undefined, lastIngestAgoMs: 120000 })).toMatchObject({ ratePct: 101, verdict: 'normal', official: { ageLabel: '2分前' } });
  });
  it('巨大な同数の記録と公式値から100%を返し、入力を書き換えない', () => {
    const input = Object.freeze({ recordedCount: Number.MAX_SAFE_INTEGER, officialCommentCount: Number.MAX_SAFE_INTEGER });
    expect(buildCommentCountProvenance(input)).toMatchObject({ ratePct: 100, verdict: 'ok' });
  });
});
