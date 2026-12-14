import { describe, expect, it } from 'vitest';
import {
  CH_PROGRAM_ALIAS_CLOCK_SKEW_MS,
  CH_PROGRAM_ALIAS_FRESH_MS,
  CH_PROGRAM_ALIAS_PROGRAM_MAX_AGE_MS,
  CH_PROGRAM_ALIAS_PROGRAM_MAX_LEAD_MS,
  canonicalBroadcastId,
  isFreshChProgramAlias
} from './broadcastUrl.js';

/**
 * チャンネル放送(watch/ch…)の保存 ID を今の番組(lv…)に引き直す共通部品。
 * ch… は毎週別の番組を指すので、対応(nls_ch_program_alias_v1)が新しいときだけ lv… に引き直し、
 * 古い・無い・壊れた対応では ch… のまま返す(前の週の番組へ誤って寄せない)。
 */
const NOW = Date.UTC(2026, 11, 14, 12, 0, 0);
const MIN = 60 * 1000;
const HOUR = 60 * MIN;

/** @param {Record<string, unknown>} [over] */
const entry = (over = {}) => ({ lv: 'lv349000099', beginAtMs: NOW - 1 * HOUR, at: NOW - 10 * MIN, ...over });

describe('canonicalBroadcastId', () => {
  it('新しい対応があれば ch… を今の番組の lv… に引き直す', () => {
    expect(canonicalBroadcastId('ch2646436', { ch2646436: entry() }, NOW)).toBe('lv349000099');
  });

  it('lv… はそのまま(対応表に何があっても)', () => {
    expect(canonicalBroadcastId('lv123', { ch2646436: entry() }, NOW)).toBe('lv123');
    expect(canonicalBroadcastId('lv123', { lv123: entry({ lv: 'lv999' }) }, NOW)).toBe('lv123');
  });

  it('大文字・前後の空白は小文字に整えてから引く', () => {
    expect(canonicalBroadcastId('  CH2646436 ', { ch2646436: entry() }, NOW)).toBe('lv349000099');
    expect(canonicalBroadcastId('LV123', {}, NOW)).toBe('lv123');
  });

  it('対応の lv が大文字でも小文字で返す', () => {
    expect(canonicalBroadcastId('ch1', { ch1: entry({ lv: 'LV77' }) }, NOW)).toBe('lv77');
  });

  it('別のチャンネルの対応は使わない', () => {
    expect(canonicalBroadcastId('ch1', { ch2646436: entry() }, NOW)).toBe('ch1');
  });

  it('対応が無い・対応表が無い/壊れている → ch… のまま', () => {
    expect(canonicalBroadcastId('ch2646436', {}, NOW)).toBe('ch2646436');
    expect(canonicalBroadcastId('ch2646436', null, NOW)).toBe('ch2646436');
    expect(canonicalBroadcastId('ch2646436', undefined, NOW)).toBe('ch2646436');
    expect(canonicalBroadcastId('ch2646436', 'lv1', NOW)).toBe('ch2646436');
    expect(canonicalBroadcastId('ch2646436', ['lv1'], NOW)).toBe('ch2646436');
    expect(canonicalBroadcastId('ch2646436', { ch2646436: null }, NOW)).toBe('ch2646436');
    expect(canonicalBroadcastId('ch2646436', { ch2646436: 'lv349000099' }, NOW)).toBe('ch2646436');
  });

  it('対応表の大文字キーは使わない(書く側は小文字だけ)', () => {
    expect(canonicalBroadcastId('ch2646436', { CH2646436: entry() }, NOW)).toBe('ch2646436');
  });

  it('プロトタイプの名前で引っかからない', () => {
    expect(canonicalBroadcastId('ch1', Object.create({ ch1: entry() }), NOW)).toBe('ch1');
  });

  it('古い対応(先週の番組など)は使わない', () => {
    const stale = { ch2646436: entry({ at: NOW - 7 * 24 * HOUR, beginAtMs: NOW - 7 * 24 * HOUR - HOUR }) };
    expect(canonicalBroadcastId('ch2646436', stale, NOW)).toBe('ch2646436');
  });

  it('壊れた対応(lv が ch・lv でない・at が無い)は使わない', () => {
    expect(canonicalBroadcastId('ch1', { ch1: entry({ lv: 'ch1' }) }, NOW)).toBe('ch1');
    expect(canonicalBroadcastId('ch1', { ch1: entry({ lv: 'co123' }) }, NOW)).toBe('ch1');
    expect(canonicalBroadcastId('ch1', { ch1: entry({ lv: '' }) }, NOW)).toBe('ch1');
    expect(canonicalBroadcastId('ch1', { ch1: entry({ at: undefined }) }, NOW)).toBe('ch1');
    expect(canonicalBroadcastId('ch1', { ch1: entry({ at: '123' }) }, NOW)).toBe('ch1');
  });

  it('今の時刻が分からなければ引き直さない', () => {
    expect(canonicalBroadcastId('ch2646436', { ch2646436: entry() }, NaN)).toBe('ch2646436');
    expect(canonicalBroadcastId('ch2646436', { ch2646436: entry() }, /** @type {any} */ (undefined))).toBe('ch2646436');
  });

  it('放送 ID でない値は空白だけ落として返す(引き直さない)', () => {
    expect(canonicalBroadcastId(null, {}, NOW)).toBe('');
    expect(canonicalBroadcastId(undefined, {}, NOW)).toBe('');
    expect(canonicalBroadcastId('  ', {}, NOW)).toBe('');
    expect(canonicalBroadcastId(' co123 ', { co123: entry() }, NOW)).toBe('co123');
    expect(canonicalBroadcastId('ch', { ch: entry() }, NOW)).toBe('ch');
    expect(canonicalBroadcastId('https://live.nicovideo.jp/watch/ch1', { ch1: entry() }, NOW)).toBe(
      'https://live.nicovideo.jp/watch/ch1'
    );
  });
});

describe('isFreshChProgramAlias(今も使える対応か)', () => {
  it('書いてから 12 時間以内なら使える・過ぎたら使えない', () => {
    expect(isFreshChProgramAlias(entry({ at: NOW - CH_PROGRAM_ALIAS_FRESH_MS }), NOW)).toBe(true);
    expect(isFreshChProgramAlias(entry({ at: NOW - CH_PROGRAM_ALIAS_FRESH_MS - 1 }), NOW)).toBe(false);
  });

  it('at が未来すぎる値は壊れた値(時計のずれ 10 分までは許す)', () => {
    expect(isFreshChProgramAlias(entry({ at: NOW + CH_PROGRAM_ALIAS_CLOCK_SKEW_MS }), NOW)).toBe(true);
    expect(isFreshChProgramAlias(entry({ at: NOW + CH_PROGRAM_ALIAS_CLOCK_SKEW_MS + 1 }), NOW)).toBe(false);
  });

  it('at が 0 以下・数値でない・NaN は使えない', () => {
    for (const at of [0, -1, NaN, Infinity, '1', null]) {
      expect(isFreshChProgramAlias(entry({ at }), NOW), String(at)).toBe(false);
    }
  });

  it('beginAtMs は無くてよい(null / 項目なし)', () => {
    expect(isFreshChProgramAlias(entry({ beginAtMs: null }), NOW)).toBe(true);
    const noBegin = entry();
    delete noBegin.beginAtMs;
    expect(isFreshChProgramAlias(noBegin, NOW)).toBe(true);
  });

  it('beginAtMs があるなら数値で、開始が 3 日以内前〜24 時間以内先', () => {
    expect(isFreshChProgramAlias(entry({ beginAtMs: NOW - CH_PROGRAM_ALIAS_PROGRAM_MAX_AGE_MS }), NOW)).toBe(true);
    expect(isFreshChProgramAlias(entry({ beginAtMs: NOW - CH_PROGRAM_ALIAS_PROGRAM_MAX_AGE_MS - 1 }), NOW)).toBe(false);
    expect(isFreshChProgramAlias(entry({ beginAtMs: NOW + CH_PROGRAM_ALIAS_PROGRAM_MAX_LEAD_MS }), NOW)).toBe(true);
    expect(isFreshChProgramAlias(entry({ beginAtMs: NOW + CH_PROGRAM_ALIAS_PROGRAM_MAX_LEAD_MS + 1 }), NOW)).toBe(false);
    for (const b of [0, -5, NaN, '2026-12-14T00:00:00Z']) {
      expect(isFreshChProgramAlias(entry({ beginAtMs: b }), NOW), String(b)).toBe(false);
    }
  });

  it('値が物でない・lv が番組 ID でない → 使えない', () => {
    for (const v of [null, undefined, 1, 'lv1', true]) {
      expect(isFreshChProgramAlias(v, NOW), String(v)).toBe(false);
    }
    expect(isFreshChProgramAlias(entry({ lv: 'ch5' }), NOW)).toBe(false);
    expect(isFreshChProgramAlias(entry({ lv: 'lv' }), NOW)).toBe(false);
    expect(isFreshChProgramAlias(entry({ lv: 'lv1x' }), NOW)).toBe(false);
  });
});
