import { describe, expect, it } from 'vitest';
import { buildCommentCountProvenance, formatCommentCountProvenanceLines, commentCountProvenanceToActionCards } from './commentCountProvenance.js';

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


describe('件数・統計時刻の異常値回帰（#816）', () => {
  it('有限な入力から比率があふれる場合は不明とし、Infinityを表示しない', () => {
    const input = { recordedCount: Number.MAX_VALUE, officialCommentCount: 1 };
    expect(buildCommentCountProvenance(input)).toMatchObject({ ratePct: null, verdict: 'unknown' });
    expect(formatCommentCountProvenanceLines([input]).join('\n')).not.toMatch(/Infinity|NaN|一致度:/);
    expect(commentCountProvenanceToActionCards([input])).toEqual([]);
  });
  it.each([null, '', '　'])('欠損した公式統計時刻は取り込み時刻へ戻す (%#)', officialCommentStatsAgeMs => {
    const input = { recordedCount: 101, officialCommentCount: 100, officialCommentStatsAgeMs, lastIngestAgoMs: 120000 };
    expect(buildCommentCountProvenance(input)).toMatchObject({ verdict: 'normal', official: { ageLabel: '2分前' } });
  });
  it('両方の時刻が無いときは0秒前という値を作らない', () => {
    expect(buildCommentCountProvenance({ recordedCount: 5, officialCommentCount: 5, officialCommentStatsAgeMs: null, lastIngestAgoMs: null })).toMatchObject({ official: { ageLabel: '' } });
  });
  it('既知の0msは欠損と混同しない', () => {
    expect(buildCommentCountProvenance({ recordedCount: 101, officialCommentCount: 100, officialCommentStatsAgeMs: 0, lastIngestAgoMs: 120000 })).toMatchObject({ verdict: 'check', official: { ageLabel: '0秒前' } });
  });
  it('数値へ変換できない値も未取得として処理する', () => {
    expect(buildCommentCountProvenance({ recordedCount: Symbol('synthetic'), officialCommentCount: 1 })).toMatchObject({ recorded: { value: null }, ratePct: null });
  });
});
