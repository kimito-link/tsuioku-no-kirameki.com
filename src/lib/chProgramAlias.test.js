import { describe, expect, it } from 'vitest';
import {
  CH_PROGRAM_ALIAS_MAX_CHANNELS,
  CH_PROGRAM_ALIAS_PRUNE_MS,
  CH_PROGRAM_ALIAS_REWRITE_MS,
  buildChProgramAliasEntry,
  mergeChProgramAlias,
  pruneChProgramAliasBag,
  shouldWriteChProgramAlias
} from './chProgramAlias.js';
import { canonicalBroadcastId } from './broadcastUrl.js';
import { KEY_CH_PROGRAM_ALIAS } from './storageKeys.js';
import { pickPrunableStorageKeys } from './prunableStorageKeys.js';

const NOW = Date.UTC(2026, 11, 14, 12, 0, 0);
const HOUR = 60 * 60 * 1000;

describe('KEY_CH_PROGRAM_ALIAS', () => {
  it('キー名は nls_ch_program_alias_v1', () => {
    expect(KEY_CH_PROGRAM_ALIAS).toBe('nls_ch_program_alias_v1');
  });
  it('1 キーの中で自分で掃除するので、配信ごとキー向けの定期巡回(prefix)には当たらない', () => {
    expect(pickPrunableStorageKeys([KEY_CH_PROGRAM_ALIAS])).toEqual([]);
  });
});

describe('buildChProgramAliasEntry', () => {
  it('lv・開始・書いた時刻を持つ 1 件を作る(lv は小文字)', () => {
    expect(buildChProgramAliasEntry({ lv: 'LV349000099', beginAtMs: NOW - HOUR, nowMs: NOW })).toEqual({
      lv: 'lv349000099',
      beginAtMs: NOW - HOUR,
      at: NOW
    });
  });
  it('開始が分からなければ null', () => {
    expect(buildChProgramAliasEntry({ lv: 'lv1', beginAtMs: undefined, nowMs: NOW })?.beginAtMs).toBeNull();
    expect(buildChProgramAliasEntry({ lv: 'lv1', beginAtMs: NaN, nowMs: NOW })?.beginAtMs).toBeNull();
    expect(buildChProgramAliasEntry({ lv: 'lv1', beginAtMs: 0, nowMs: NOW })?.beginAtMs).toBeNull();
  });
  it('lv が番組 ID でない(ch… や空)・時刻が無ければ作らない', () => {
    expect(buildChProgramAliasEntry({ lv: 'ch1', nowMs: NOW })).toBeNull();
    expect(buildChProgramAliasEntry({ lv: '', nowMs: NOW })).toBeNull();
    expect(buildChProgramAliasEntry({ lv: 'lv1', nowMs: NaN })).toBeNull();
    expect(buildChProgramAliasEntry({ lv: 'lv1' })).toBeNull();
  });
});

describe('mergeChProgramAlias', () => {
  it('空の表に足すと、読む側の共通部品で ch… が lv… に引き直せる', () => {
    const bag = mergeChProgramAlias(undefined, 'ch2646436', { lv: 'lv349000099', beginAtMs: NOW - HOUR }, NOW);
    expect(bag).toEqual({ ch2646436: { lv: 'lv349000099', beginAtMs: NOW - HOUR, at: NOW } });
    expect(canonicalBroadcastId('ch2646436', bag, NOW + HOUR)).toBe('lv349000099');
  });

  it('同じチャンネルは置き換える(来週の番組で先週の番組を上書き)', () => {
    const week1 = mergeChProgramAlias({}, 'ch1', { lv: 'lv100' }, NOW - 7 * 24 * HOUR);
    const week2 = mergeChProgramAlias(week1, 'ch1', { lv: 'lv200' }, NOW);
    expect(week2).toEqual({ ch1: { lv: 'lv200', beginAtMs: null, at: NOW } });
  });

  it('他のチャンネルは残す・入力は変えない', () => {
    const before = { ch1: { lv: 'lv100', beginAtMs: null, at: NOW - HOUR } };
    const copy = JSON.parse(JSON.stringify(before));
    const after = mergeChProgramAlias(before, 'CH2', { lv: 'lv200' }, NOW);
    expect(Object.keys(after).sort()).toEqual(['ch1', 'ch2']);
    expect(before).toEqual(copy);
  });

  it('ch / lv が不正なら足さない(掃除だけ)', () => {
    const before = { ch1: { lv: 'lv100', beginAtMs: null, at: NOW - HOUR }, junk: 1 };
    expect(mergeChProgramAlias(before, 'lv5', { lv: 'lv200' }, NOW)).toEqual({ ch1: before.ch1 });
    expect(mergeChProgramAlias(before, 'ch5', { lv: 'ch6' }, NOW)).toEqual({ ch1: before.ch1 });
  });
});

describe('pruneChProgramAliasBag(大きさの上限)', () => {
  it(`新しい ${CH_PROGRAM_ALIAS_MAX_CHANNELS} チャンネルだけ残す`, () => {
    /** @type {Record<string, unknown>} */
    const bag = {};
    for (let i = 0; i < CH_PROGRAM_ALIAS_MAX_CHANNELS + 8; i += 1) {
      bag[`ch${i + 1}`] = { lv: `lv${i + 1}`, beginAtMs: null, at: NOW - (i + 1) * 60_000 };
    }
    const out = pruneChProgramAliasBag(bag, NOW);
    expect(Object.keys(out)).toHaveLength(CH_PROGRAM_ALIAS_MAX_CHANNELS);
    expect(out.ch1).toBeDefined();
    expect(out[`ch${CH_PROGRAM_ALIAS_MAX_CHANNELS}`]).toBeDefined();
    expect(out[`ch${CH_PROGRAM_ALIAS_MAX_CHANNELS + 1}`]).toBeUndefined();
  });

  it('3 日より古い行・未来すぎる行は消す', () => {
    const out = pruneChProgramAliasBag(
      {
        ch1: { lv: 'lv1', beginAtMs: null, at: NOW - CH_PROGRAM_ALIAS_PRUNE_MS },
        ch2: { lv: 'lv2', beginAtMs: null, at: NOW - CH_PROGRAM_ALIAS_PRUNE_MS - 1 },
        ch3: { lv: 'lv3', beginAtMs: null, at: NOW + CH_PROGRAM_ALIAS_PRUNE_MS + 1 }
      },
      NOW
    );
    expect(Object.keys(out)).toEqual(['ch1']);
  });

  it('壊れた行・ch でないキー・大文字キーは消す', () => {
    const out = pruneChProgramAliasBag(
      {
        ch1: { lv: 'lv1', beginAtMs: null, at: NOW },
        ch2: null,
        ch3: 'lv3',
        ch4: { lv: 'ch4', at: NOW },
        ch5: { lv: 'lv5' },
        lv6: { lv: 'lv6', at: NOW },
        CH7: { lv: 'lv7', at: NOW },
        ch8: { lv: 'lv8', beginAtMs: 'x', at: NOW }
      },
      NOW
    );
    expect(out).toEqual({ ch1: { lv: 'lv1', beginAtMs: null, at: NOW }, ch8: { lv: 'lv8', beginAtMs: null, at: NOW } });
  });

  it('値が物でなければ空の表', () => {
    for (const v of [null, undefined, 'x', 1, ['ch1']]) {
      expect(pruneChProgramAliasBag(v, NOW)).toEqual({});
    }
    expect(pruneChProgramAliasBag({ ch1: { lv: 'lv1', at: NOW } }, NaN)).toEqual({});
  });
});

describe('shouldWriteChProgramAlias(毎回の見回りで書かない)', () => {
  const base = { ch: 'ch1', lv: 'lv100', nowMs: NOW };
  it('初めて・番組が変わったら書く', () => {
    expect(shouldWriteChProgramAlias({ ...base, lastWrittenFor: '', lastWrittenAt: 0 })).toBe(true);
    expect(shouldWriteChProgramAlias({ ...base, lastWrittenFor: 'ch1|lv99', lastWrittenAt: NOW - 1000 })).toBe(true);
    expect(shouldWriteChProgramAlias({ ...base, lastWrittenFor: 'ch2|lv100', lastWrittenAt: NOW - 1000 })).toBe(true);
  });
  it('同じ番組なら 6 時間は書かない・過ぎたら書き直す', () => {
    expect(shouldWriteChProgramAlias({ ...base, lastWrittenFor: 'ch1|lv100', lastWrittenAt: NOW - 1000 })).toBe(false);
    expect(
      shouldWriteChProgramAlias({ ...base, lastWrittenFor: 'ch1|lv100', lastWrittenAt: NOW - CH_PROGRAM_ALIAS_REWRITE_MS + 1 })
    ).toBe(false);
    expect(
      shouldWriteChProgramAlias({ ...base, lastWrittenFor: 'ch1|lv100', lastWrittenAt: NOW - CH_PROGRAM_ALIAS_REWRITE_MS })
    ).toBe(true);
  });
  it('大文字で渡されても同じ番組とみなす', () => {
    expect(shouldWriteChProgramAlias({ ch: 'CH1', lv: 'LV100', nowMs: NOW, lastWrittenFor: 'ch1|lv100', lastWrittenAt: NOW })).toBe(false);
  });
  it('ch でない・lv でない・時刻が無ければ書かない', () => {
    expect(shouldWriteChProgramAlias({ ...base, ch: 'lv1' })).toBe(false);
    expect(shouldWriteChProgramAlias({ ...base, lv: 'ch2' })).toBe(false);
    expect(shouldWriteChProgramAlias({ ...base, nowMs: NaN })).toBe(false);
  });
  it('書き直しの間隔は読む側の 12 時間の期限より短い(長時間放送の途中で切れない)', async () => {
    const { CH_PROGRAM_ALIAS_FRESH_MS } = await import('./broadcastUrl.js');
    expect(CH_PROGRAM_ALIAS_REWRITE_MS).toBeLessThan(CH_PROGRAM_ALIAS_FRESH_MS);
  });
});
