import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import {
  YT_DERIVED_CACHE_READ_CHUNK,
  YT_DERIVED_CACHE_READ_MAX_PER_PASS,
  pickYtDerivedCacheKeys,
  pruneYtDerivedCaches,
  staleYtDerivedCacheKeys,
  ytDerivedCacheReadWindow,
  ytVisibleDerivedKey,
} from './ytDerivedCachePrune.js';
import { DERIVED_CACHE_PRUNE_MAX_PER_PASS } from '../derivedCachePrune.js';
import { computePseudoLvForVideoId } from './ytPseudoLv.js';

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

describe('pruneYtDerivedCaches: 1回に読む上限(400)の外にある古いキーも、回を重ねればいつか消える', () => {
  /** 本物と同じ形のキー(本体に同梱した版の「ytm:」付き・疑似 lv) */
  const ytm = (prefix, videoId) => `ytm:${prefix}${computePseudoLvForVideoId(videoId)}`;
  /**
   * chrome.storage.local の代わり。getKeys は名前順で返す(今の Chrome の保存場所は名前順に並べて返すが、
   *   API は並びを約束していない。入れた順で返す偽物でも同じ結果になることを下で確かめる)。
   */
  function keyOrderedLocal(bag, order) {
    const local = fakeLocal(bag);
    local.getKeys = async () => (order === 'sorted' ? Object.keys(local.store).sort() : Object.keys(local.store));
    return local;
  }
  /** 新しい推移(7日まで残す)が 450 本、古い描画の計器が 30 本・今の配信の古い鏡が1本 */
  function heavyBag() {
    const bag = {};
    for (let i = 0; i < 450; i += 1) bag[ytm('nls_dm_tr:', `fresh${i}`)] = JSON.stringify([{ t: NOW - HOUR }]);
    for (let i = 0; i < 30; i += 1) bag[ytm('nls_perf_diag_', `old${i}`)] = { lastPaintAt: NOW - 2 * DAY };
    bag[ytm('nls_lane_mirror_v2_', 'live')] = mirror(3 * DAY);
    return bag;
  }
  const staleKeys = () => Array.from({ length: 30 }, (_, i) => ytm('nls_perf_diag_', `old${i}`));

  for (const order of ['sorted', 'insertion']) {
    it(`getKeys の並び(${order})に頼らず、古い計器は全部消え、新しいもの・今の配信は残る`, async () => {
      const local = keyOrderedLocal(heavyBag(), order);
      const sweep = {};
      const opts = { merged: true, nowMs: NOW, protectedLiveIds: [computePseudoLvForVideoId('live')], sweep };
      for (let run = 0; run < 5; run += 1) {
        const before = local.reads.length;
        await pruneYtDerivedCaches(local, opts);
        const readThisRun = local.reads.slice(before).reduce((a, b) => a + b, 0);
        expect(readThisRun).toBeLessThanOrEqual(YT_DERIVED_CACHE_READ_MAX_PER_PASS);
      }
      for (const k of staleKeys()) expect(local.store).not.toHaveProperty([k]);
      expect(Object.keys(local.store).filter((k) => k.startsWith('ytm:nls_dm_tr:')).length).toBe(450);
      expect(local.store).toHaveProperty([ytm('nls_lane_mirror_v2_', 'live')]);
      expect(Object.keys(local.store).length).toBe(451);
    });
  }

  it('裏方が起き直して続きを忘れても(sweep なし)、回を重ねれば古い計器は消える', async () => {
    const local = keyOrderedLocal(heavyBag(), 'sorted');
    for (let run = 0; run < 12; run += 1) {
      await pruneYtDerivedCaches(local, { merged: true, nowMs: NOW + run * 10 * 60 * 1000 + run * 7919, protectedLiveIds: [] });
    }
    for (const k of staleKeys()) expect(local.store).not.toHaveProperty([k]);
    expect(Object.keys(local.store).filter((k) => k.startsWith('ytm:nls_dm_tr:')).length).toBe(450);
  });
});

describe('ytDerivedCacheReadWindow: 名前順に並べ、前の回の続きから上限まで', () => {
  const keys = ['ytm:nls_perf_diag_lv3', 'ytm:nls_dm_tr:lv1', 'ytm:nls_lane_mirror_v2_lv2', 'ytm:nls_dm_tr:lv0'];
  it('上限以下なら全部(並び替えだけ)・続きは要らない', () => {
    expect(ytDerivedCacheReadWindow(keys, { nowMs: NOW })).toEqual({
      keys: ['ytm:nls_dm_tr:lv0', 'ytm:nls_dm_tr:lv1', 'ytm:nls_lane_mirror_v2_lv2', 'ytm:nls_perf_diag_lv3'],
      last: null,
    });
  });
  it('after の次から読み、末尾まで来たら先頭へ回る(after が消えていても次の名前から)', () => {
    expect(ytDerivedCacheReadWindow(keys, { after: 'ytm:nls_dm_tr:lv1', nowMs: NOW, max: 2 })).toEqual({
      keys: ['ytm:nls_lane_mirror_v2_lv2', 'ytm:nls_perf_diag_lv3'],
      last: 'ytm:nls_perf_diag_lv3',
    });
    expect(ytDerivedCacheReadWindow(keys, { after: 'ytm:nls_perf_diag_lv3', nowMs: NOW, max: 3 }).keys).toEqual([
      'ytm:nls_dm_tr:lv0',
      'ytm:nls_dm_tr:lv1',
      'ytm:nls_lane_mirror_v2_lv2',
    ]);
    expect(ytDerivedCacheReadWindow(keys, { after: 'ytm:nls_e', nowMs: NOW, max: 1 }).keys).toEqual(['ytm:nls_lane_mirror_v2_lv2']);
  });
  it('getKeys の並びが違っても同じ答え', () => {
    const a = ytDerivedCacheReadWindow(keys, { nowMs: NOW + 1234, max: 2 });
    const b = ytDerivedCacheReadWindow([...keys].reverse(), { nowMs: NOW + 1234, max: 2 });
    expect(a).toEqual(b);
  });
  it('消す上限で古いキーが残った回は続きを進めない(次の回に同じ所から読み直す)', async () => {
    const bag = {};
    for (let i = 0; i < 500; i += 1) bag[`nls_lane_mirror_v2_lv${String(i).padStart(3, '0')}`] = mirror(2 * DAY);
    const local = fakeLocal(bag);
    const sweep = { after: 'nls_lane_mirror_v2_lv099' };
    const removed = await pruneYtDerivedCaches(local, { merged: false, nowMs: NOW, sweep });
    expect(removed.length).toBe(DERIVED_CACHE_PRUNE_MAX_PER_PASS);
    expect(sweep.after).toBe('nls_lane_mirror_v2_lv099');
  });
});

describe('配線: YouTube 版の裏方が掃除を回す', () => {
  const bg = readFileSync(new URL('../../../extension-youtube/src/background-entry.js', import.meta.url), 'utf8');
  it('コメントが届く口から 10 分に1回・今の配信を守って呼ぶ', () => {
    expect(bg).toMatch(/import \{ pruneYtDerivedCaches \} from '..\/..\/src\/lib\/youtube\/ytDerivedCachePrune\.js'/);
    expect(bg).toMatch(/shouldRunDerivedCachePrune\(ytDerivedPruneAt, /);
    expect(bg).toMatch(/pruneYtDerivedCaches\(chrome\.storage\.local, \{ merged: YT_MERGED, protectedLiveIds/);
    // 続き(sweep)を回をまたいで持ち回る(上限の外の古いキーもいつか読む)
    expect(bg).toMatch(/const ytDerivedPruneSweep = \{ after: /);
    expect(bg).toMatch(/nowMs: now, sweep: ytDerivedPruneSweep \}\)/);
    const at = bg.indexOf("if (message.type === 'YT_CHAT_ITEMS')");
    expect(at).toBeGreaterThan(0);
    expect(bg.slice(at, at + 2500)).toMatch(/maybePruneYtDerivedCaches\(/);
  });
});
