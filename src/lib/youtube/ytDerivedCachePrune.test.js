import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import {
  YT_DERIVED_CACHE_READ_CHUNK,
  YT_DERIVED_CACHE_READ_MAX_PER_PASS,
  pickYtDerivedCacheKeys,
  pruneYtDerivedCaches,
  staleYtDerivedCacheKeys,
  ytVisibleDerivedKey,
} from './ytDerivedCachePrune.js';
import { DERIVED_CACHE_PRUNE_MAX_PER_PASS } from '../derivedCachePrune.js';

const NOW = Date.UTC(2026, 11, 15, 12, 0, 0);
const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
const mirror = (ageMs) => ({ capturedAt: NOW - ageMs, liveId: 'x', buckets: { a: ['x'.repeat(64)] } });

/** chrome.storage.local の代わり(読んだキーと消したキーを覚える) */
function fakeLocal(bag) {
  const store = { ...bag };
  const reads = [];
  return {
    store,
    reads,
    getKeys: async () => Object.keys(store),
    get: async (keys) => {
      reads.push(keys.length);
      const out = {};
      for (const k of keys) if (k in store) out[k] = store[k];
      return out;
    },
    remove: async (keys) => {
      for (const k of keys) delete store[k];
    },
  };
}

describe('ytVisibleDerivedKey: 本体に同梱した版は「ytm:」付きだけを見る', () => {
  it('merged: ytm: を外す・素のキー(ニコ生版のもの)は見ない', () => {
    expect(ytVisibleDerivedKey('ytm:nls_lane_mirror_v2_lv123', true)).toBe('nls_lane_mirror_v2_lv123');
    expect(ytVisibleDerivedKey('nls_lane_mirror_v2_lv123', true)).toBeNull();
  });
  it('単体の版: 素のキーそのまま', () => {
    expect(ytVisibleDerivedKey('nls_lane_mirror_v2_lv123', false)).toBe('nls_lane_mirror_v2_lv123');
    expect(ytVisibleDerivedKey('ytm:nls_lane_mirror_v2_lv123', false)).toBeNull();
  });
});

describe('pickYtDerivedCacheKeys', () => {
  const keys = [
    'ytm:nls_lane_mirror_v2_lv1',
    'ytm:nls_lane_receipt_v1_lv1',
    'ytm:nls_perf_diag_lv1',
    'ytm:nls_dm_tr:lv1',
    'ytm:nls_highlight_ledger_v1_lv1',
    'ytm:nls_highlight_ledger_v1', // 最後に書いた台帳のコピー(配信ごとではない)
    'nls_lane_mirror_v2_lv999', // ニコ生版の素のキー
    'ytm:nls_comeview_pin_lv1', // 利用者が選んだもの
    'ytm:nls_recording_enabled',
    'yt_leaderboard_abc', // トップファンの順位(記録)
    'yt_board_sub_tw:abc',
    'yt_stream_summaries',
  ];
  it('merged: YouTube 版の写し・計器だけ(記録・設定・ニコ生版のキーは入れない)', () => {
    expect(pickYtDerivedCacheKeys(keys, true)).toEqual([
      'ytm:nls_lane_mirror_v2_lv1',
      'ytm:nls_lane_receipt_v1_lv1',
      'ytm:nls_perf_diag_lv1',
      'ytm:nls_dm_tr:lv1',
      'ytm:nls_highlight_ledger_v1_lv1',
    ]);
  });
  it('単体の版: 素のキーの写し・計器だけ', () => {
    expect(pickYtDerivedCacheKeys(keys, false)).toEqual(['nls_lane_mirror_v2_lv999']);
  });
});

describe('staleYtDerivedCacheKeys', () => {
  it('24h を過ぎた鏡・受領証・台帳と 7 日を過ぎた推移を、古い順に返す', () => {
    const bag = {
      'ytm:nls_lane_mirror_v2_lv1': mirror(2 * DAY),
      'ytm:nls_lane_receipt_v1_lv1': { capturedAt: NOW - 3 * DAY },
      'ytm:nls_highlight_ledger_v1_lv1': { capturedAt: NOW - 25 * HOUR, rows: [] },
      'ytm:nls_lane_mirror_v2_lv2': mirror(HOUR), // 新しい
      'ytm:nls_dm_tr:lv1': JSON.stringify([{ t: NOW - 8 * DAY }]),
      'ytm:nls_dm_tr:lv2': JSON.stringify([{ t: NOW - 2 * DAY }]), // 推移は7日まで残す
      'ytm:nls_perf_diag_lv3': { lastPaintAt: NOW - 2 * DAY },
    };
    expect(staleYtDerivedCacheKeys(bag, { merged: true, nowMs: NOW })).toEqual([
      'ytm:nls_dm_tr:lv1',
      'ytm:nls_lane_receipt_v1_lv1',
      'ytm:nls_lane_mirror_v2_lv1',
      'ytm:nls_perf_diag_lv3',
      'ytm:nls_highlight_ledger_v1_lv1',
    ]);
  });

  it('時刻が無い・壊れた値は古い扱い', () => {
    const bag = { 'ytm:nls_lane_mirror_v2_lv1': { liveId: 'lv1' }, 'ytm:nls_lane_receipt_v1_lv1': 'broken' };
    expect(staleYtDerivedCacheKeys(bag, { merged: true, nowMs: NOW }).sort()).toEqual([
      'ytm:nls_lane_mirror_v2_lv1',
      'ytm:nls_lane_receipt_v1_lv1',
    ]);
  });

  it('今見ている配信(いくつでも)の分は、古くても消さない', () => {
    const bag = {
      'ytm:nls_lane_mirror_v2_lv1': mirror(5 * DAY),
      'ytm:nls_lane_mirror_v2_lv2': mirror(5 * DAY),
      'ytm:nls_lane_mirror_v2_lv3': mirror(5 * DAY),
    };
    expect(staleYtDerivedCacheKeys(bag, { merged: true, nowMs: NOW, protectedLiveIds: ['LV1', 'lv3', ''] })).toEqual([
      'ytm:nls_lane_mirror_v2_lv2',
    ]);
  });

  it('1回に消すのは古い順に上限まで', () => {
    const bag = {};
    for (let i = 0; i < 250; i += 1) bag[`ytm:nls_lane_mirror_v2_lv${i}`] = mirror(2 * DAY + i * 1000);
    const out = staleYtDerivedCacheKeys(bag, { merged: true, nowMs: NOW });
    expect(out.length).toBe(DERIVED_CACHE_PRUNE_MAX_PER_PASS);
    expect(out[0]).toBe('ytm:nls_lane_mirror_v2_lv249');
  });

  it('本体に同梱した版はニコ生版の素のキーを、古くても返さない', () => {
    const bag = { 'nls_lane_mirror_v2_lv1': mirror(5 * DAY), 'ytm:nls_lane_mirror_v2_lv1': mirror(5 * DAY) };
    expect(staleYtDerivedCacheKeys(bag, { merged: true, nowMs: NOW })).toEqual(['ytm:nls_lane_mirror_v2_lv1']);
  });
});

describe('pruneYtDerivedCaches', () => {
  it('古い写しだけ消し、記録・設定・今の配信・ニコ生版のキーは残す', async () => {
    const local = fakeLocal({
      'ytm:nls_lane_mirror_v2_lvold': mirror(3 * DAY),
      'ytm:nls_lane_receipt_v1_lvold': { capturedAt: NOW - 3 * DAY },
      'ytm:nls_lane_mirror_v2_lvnow': mirror(3 * DAY),
      'ytm:nls_lane_mirror_v2_lvfresh': mirror(HOUR),
      'nls_lane_mirror_v2_lv999': mirror(9 * DAY),
      'yt_leaderboard_abc': { capturedAt: NOW - 300 * DAY, rows: [] },
      'ytm:nls_comeview_pin_lvold': { at: NOW - 300 * DAY },
    });
    const removed = await pruneYtDerivedCaches(local, { merged: true, nowMs: NOW, protectedLiveIds: ['lvnow'] });
    expect(removed.sort()).toEqual(['ytm:nls_lane_mirror_v2_lvold', 'ytm:nls_lane_receipt_v1_lvold']);
    expect(Object.keys(local.store).sort()).toEqual([
      'nls_lane_mirror_v2_lv999',
      'yt_leaderboard_abc',
      'ytm:nls_comeview_pin_lvold',
      'ytm:nls_lane_mirror_v2_lvfresh',
      'ytm:nls_lane_mirror_v2_lvnow',
    ]);
  });

  it('値は小分けに読み、1回に読むのは上限まで(溜まった分は次の回)', async () => {
    const bag = {};
    for (let i = 0; i < 1000; i += 1) bag[`nls_lane_mirror_v2_lv${i}`] = mirror(2 * DAY);
    const local = fakeLocal(bag);
    await pruneYtDerivedCaches(local, { merged: false, nowMs: NOW });
    expect(Math.max(...local.reads)).toBeLessThanOrEqual(YT_DERIVED_CACHE_READ_CHUNK);
    expect(local.reads.reduce((a, b) => a + b, 0)).toBe(YT_DERIVED_CACHE_READ_MAX_PER_PASS);
    expect(Object.keys(local.store).length).toBe(1000 - DERIVED_CACHE_PRUNE_MAX_PER_PASS);
  });

  it('getKeys が無い古い Chrome では何もしない(全件読みはしない)', async () => {
    const local = fakeLocal({ 'nls_lane_mirror_v2_lv1': mirror(3 * DAY) });
    delete local.getKeys;
    expect(await pruneYtDerivedCaches(local, { merged: false, nowMs: NOW })).toEqual([]);
    expect(local.reads).toEqual([]);
  });

  it('全件読み(get(null))をしない', () => {
    const src = readFileSync(new URL('./ytDerivedCachePrune.js', import.meta.url), 'utf8');
    expect(src).not.toMatch(/\.get\(\s*null\s*\)/);
  });
});

describe('配線: YouTube 版の裏方が掃除を回す', () => {
  const bg = readFileSync(new URL('../../../extension-youtube/src/background-entry.js', import.meta.url), 'utf8');
  it('コメントが届く口から 10 分に1回・今の配信を守って呼ぶ', () => {
    expect(bg).toMatch(/import \{ pruneYtDerivedCaches \} from '..\/..\/src\/lib\/youtube\/ytDerivedCachePrune\.js'/);
    expect(bg).toMatch(/shouldRunDerivedCachePrune\(ytDerivedPruneAt, /);
    expect(bg).toMatch(/pruneYtDerivedCaches\(chrome\.storage\.local, \{ merged: YT_MERGED, protectedLiveIds/);
    const at = bg.indexOf("if (message.type === 'YT_CHAT_ITEMS')");
    expect(at).toBeGreaterThan(0);
    expect(bg.slice(at, at + 2500)).toMatch(/maybePruneYtDerivedCaches\(/);
  });
});
