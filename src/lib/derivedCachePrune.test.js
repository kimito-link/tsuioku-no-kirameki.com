import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  DERIVED_CACHE_PRUNE_RULES,
  DERIVED_CACHE_PRUNE_MAX_PER_PASS,
  DERIVED_CACHE_PRUNE_INTERVAL_MS,
  newestTrendPointAt,
  pickDerivedCacheKeys,
  staleDerivedCacheKeys,
  shouldRunDerivedCachePrune,
  pruneDerivedCaches
} from './derivedCachePrune.js';
import { laneMirrorKeyFor, laneReceiptKeyFor } from './laneMirrorKey.js';
import { iframeOfficialDomStorageKey } from './officialContributionRankingResolver.js';
import { perfDiagStorageKey } from './perfDiag.js';
import { devMonitorTrendStorageKey } from './storageKeys.js';

const NOW = 1_800_000_000_000;
const H = 60 * 60 * 1000;
const D = 24 * H;

describe('規則表のキーは本物の書き手のキーと揃っている', () => {
  it('各書き手のキーがどれかの規則に当たる', () => {
    const keys = [
      laneMirrorKeyFor('lv1'),
      laneReceiptKeyFor('lv1'),
      'nls_nicoad_ranking_lv1',
      iframeOfficialDomStorageKey('lv1'),
      'nls_mcp_live_snapshot_v1_lv1',
      perfDiagStorageKey('lv1'),
      devMonitorTrendStorageKey('lv1'),
      'nls_diag_gift_panel:live.nicovideo.jp/watch/lv1'
    ];
    expect(pickDerivedCacheKeys(keys)).toEqual(keys);
    expect(DERIVED_CACHE_PRUNE_RULES.length).toBe(8);
  });
  it('★記録(ユーザーの持ち物)と共通キー・別物の鏡は拾わない', () => {
    expect(
      pickDerivedCacheKeys([
        'nls_comments_lv1',
        'nls_cchunk_lv1_0',
        'nls_gift_users_lv1',
        'nls_gift_history_throws_lv1',
        'nls_broadcaster_profile_lv1',
        'nls_commenter_follow_live_lv1',
        'nls_ad_obs_lv1',
        'nls_speech_lv1',
        'nls_lane_mirror_v1',
        'nls_nicoad_api_ranking_lv1',
        'nls_mcp_live_latest_v1'
      ])
    ).toEqual([]);
  });
  it('重複は除き入力順を保つ・空は空配列', () => {
    expect(pickDerivedCacheKeys(['nls_perf_diag_lv2', 'nls_perf_diag_lv1', 'nls_perf_diag_lv2'])).toEqual([
      'nls_perf_diag_lv2',
      'nls_perf_diag_lv1'
    ]);
    expect(pickDerivedCacheKeys(null)).toEqual([]);
  });
});

describe('staleDerivedCacheKeys: 値の中の時刻で古さを測る', () => {
  it('capturedAt の鏡・受領証・広告の写し・サイドバーの写しは 24h で消す', () => {
    const bag = {
      nls_lane_mirror_v2_lv1: { capturedAt: NOW - D - 1 },
      nls_lane_mirror_v2_lv2: { capturedAt: NOW - H },
      nls_lane_receipt_v1_lv1: { capturedAt: NOW - 2 * D },
      nls_nicoad_ranking_lv1: { capturedAt: NOW - D },
      nls_nicoad_ranking_lv2: { capturedAt: NOW - 5 },
      nls_iframe_official_dom_lv1: { capturedAt: NOW - 3 * D }
    };
    expect(staleDerivedCacheKeys(bag, 'lv99', NOW).sort()).toEqual(
      ['nls_iframe_official_dom_lv1', 'nls_lane_mirror_v2_lv1', 'nls_lane_receipt_v1_lv1', 'nls_nicoad_ranking_lv1'].sort()
    );
  });
  it('MCP スナップショットは meta.exportedAt、描画の計器は lastPaintAt、ギフト欄の計器は at で測る', () => {
    const bag = {
      nls_mcp_live_snapshot_v1_lv1: { meta: { exportedAt: NOW - D - 1 } },
      nls_mcp_live_snapshot_v1_lv2: { meta: { exportedAt: NOW - H } },
      nls_perf_diag_lv1: { lastPaintAt: NOW - 2 * D },
      nls_perf_diag_lv2: { lastPaintAt: NOW - H },
      'nls_diag_gift_panel:live.nicovideo.jp/watch/lv1': { at: NOW - 2 * D },
      'nls_diag_gift_panel:live.nicovideo.jp/watch/lv2': { at: NOW - H }
    };
    expect(staleDerivedCacheKeys(bag, '', NOW).sort()).toEqual(
      ['nls_diag_gift_panel:live.nicovideo.jp/watch/lv1', 'nls_mcp_live_snapshot_v1_lv1', 'nls_perf_diag_lv1'].sort()
    );
  });
  it('取得率の推移(JSON 文字列)は一番新しい点が7日より古いときだけ消す', () => {
    const bag = {
      'nls_dm_tr:lv1': JSON.stringify([{ t: NOW - 9 * D }, { t: NOW - 8 * D }]),
      'nls_dm_tr:lv2': JSON.stringify([{ t: NOW - 9 * D }, { t: NOW - 6 * D }]),
      'nls_dm_tr:lv3': 'not json'
    };
    expect(staleDerivedCacheKeys(bag, '', NOW).sort()).toEqual(['nls_dm_tr:lv1', 'nls_dm_tr:lv3']);
    expect(newestTrendPointAt([{ t: 5 }, { t: 9 }, { t: 7 }])).toBe(9);
    expect(newestTrendPointAt(null)).toBe(0);
  });
  it('時刻が無い・壊れた値は古い扱いで消す', () => {
    const bag = {
      nls_lane_mirror_v2_lv1: null,
      nls_perf_diag_lv1: { lastPaintAt: null },
      nls_mcp_live_snapshot_v1_lv1: { meta: 'x' },
      nls_nicoad_ranking_lv1: [1, 2]
    };
    expect(staleDerivedCacheKeys(bag, '', NOW).length).toBe(4);
  });
  it('★今見ている配信のキーは古くても消さない(大文字小文字・ギフト欄の path 末尾も)', () => {
    const bag = {
      nls_lane_mirror_v2_lv7: { capturedAt: 1 },
      nls_perf_diag_lv7: { lastPaintAt: 1 },
      'nls_dm_tr:LV7': JSON.stringify([{ t: 1 }]),
      'nls_diag_gift_panel:live.nicovideo.jp/watch/lv7': { at: 1 },
      nls_iframe_official_dom_ch7: { capturedAt: 1 },
      nls_lane_mirror_v2_lv8: { capturedAt: 1 }
    };
    expect(staleDerivedCacheKeys(bag, 'LV7', NOW)).toEqual(['nls_iframe_official_dom_ch7', 'nls_lane_mirror_v2_lv8']);
    expect(staleDerivedCacheKeys({ nls_iframe_official_dom_ch7: { capturedAt: 1 } }, 'ch7', NOW)).toEqual([]);
  });
  it('★規則に当たらないキー(記録)は値が古くても返さない', () => {
    const bag = {
      nls_comments_lv1: [{ capturedAt: 1 }],
      nls_broadcaster_profile_lv1: { capturedAt: 1 },
      nls_commenter_follow_live_lv1: { capturedAt: 1 },
      nls_lane_mirror_v2_: { capturedAt: 1 }
    };
    expect(staleDerivedCacheKeys(bag, '', NOW)).toEqual([]);
  });
  it('1回に消すのは古い順に上限まで', () => {
    /** @type {Record<string, unknown>} */
    const bag = {};
    for (let i = 0; i < DERIVED_CACHE_PRUNE_MAX_PER_PASS + 50; i += 1) {
      bag[`nls_perf_diag_lv${i}`] = { lastPaintAt: NOW - 2 * D - i };
    }
    const out = staleDerivedCacheKeys(bag, '', NOW);
    expect(out.length).toBe(DERIVED_CACHE_PRUNE_MAX_PER_PASS);
    expect(out[0]).toBe(`nls_perf_diag_lv${DERIVED_CACHE_PRUNE_MAX_PER_PASS + 49}`);
    expect(staleDerivedCacheKeys(bag, '', NOW, 3)).toEqual(['nls_perf_diag_lv249', 'nls_perf_diag_lv248', 'nls_perf_diag_lv247']);
  });
  it('入力が不正なら空配列', () => {
    expect(staleDerivedCacheKeys(null, 'lv1', NOW)).toEqual([]);
    expect(staleDerivedCacheKeys({ nls_perf_diag_lv1: {} }, 'lv2', NaN)).toEqual([]);
  });
});

describe('shouldRunDerivedCachePrune: 10分に1回', () => {
  it('初回は走る・間隔内は走らない・間隔を過ぎたら走る・時計が戻ったら走る', () => {
    expect(shouldRunDerivedCachePrune(0, NOW)).toBe(true);
    expect(shouldRunDerivedCachePrune(NOW - 1000, NOW)).toBe(false);
    expect(shouldRunDerivedCachePrune(NOW - DERIVED_CACHE_PRUNE_INTERVAL_MS, NOW)).toBe(true);
    expect(shouldRunDerivedCachePrune(NOW + 1000, NOW)).toBe(true);
  });
});

describe('pruneDerivedCaches: キー名だけ先に取り、当たる値だけ読んで消す', () => {
  it('getKeys があれば規則に当たるキーだけ get し、古いものを remove する', async () => {
    const store = {
      nls_comments_lv1: [1, 2, 3],
      nls_lane_mirror_v2_lv1: { capturedAt: NOW - 2 * D },
      nls_lane_mirror_v2_lv2: { capturedAt: NOW - H },
      nls_lane_mirror_v2_lv9: { capturedAt: 1 }
    };
    /** @type {unknown[]} */
    const gets = [];
    /** @type {string[]} */
    const removed = [];
    const local = {
      getKeys: async () => Object.keys(store),
      get: async (/** @type {string[]|null} */ ks) => {
        gets.push(ks);
        /** @type {Record<string, unknown>} */
        const o = {};
        for (const k of ks || []) o[k] = /** @type {any} */ (store)[k];
        return o;
      },
      remove: async (/** @type {string[]} */ ks) => {
        removed.push(...ks);
      }
    };
    const out = await pruneDerivedCaches(local, 'lv9', NOW);
    expect(out).toEqual(['nls_lane_mirror_v2_lv1']);
    expect(removed).toEqual(['nls_lane_mirror_v2_lv1']);
    expect(gets).toEqual([['nls_lane_mirror_v2_lv1', 'nls_lane_mirror_v2_lv2', 'nls_lane_mirror_v2_lv9']]);
  });
  it('当たるキーが無ければ値を読まない・消さない', async () => {
    let called = 0;
    const local = {
      getKeys: async () => ['nls_comments_lv1'],
      get: async () => {
        called += 1;
        return {};
      },
      remove: async () => {
        called += 1;
      }
    };
    expect(await pruneDerivedCaches(local, 'lv1', NOW)).toEqual([]);
    expect(called).toBe(0);
  });
  it('getKeys が無い古い Chrome では何もしない(全件読みを増やさない)', async () => {
    let called = 0;
    const local = {
      get: async () => {
        called += 1;
        return { nls_perf_diag_lv1: { lastPaintAt: 1 } };
      },
      remove: async () => {
        called += 1;
      }
    };
    expect(await pruneDerivedCaches(local, 'lv2', NOW)).toEqual([]);
    expect(called).toBe(0);
  });
});

describe('配線: content の定期掃除から呼ばれている', () => {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const content = readFileSync(path.join(root, 'extension/content-entry.js'), 'utf8').replace(/\r\n/g, '\n');
  it('★derivedCachePrune を import している', () => {
    expect(content).toMatch(/import \{ pruneDerivedCaches, shouldRunDerivedCachePrune \} from '\.\.\/lib\/derivedCachePrune\.js';/);
  });
  it('★配信終了の印の掃除の隣で、10分に1回・今の配信(lid)を保護して呼ぶ', () => {
    const at = content.indexOf('const staleEnded = staleLiveEndedKeys(all, lid, Date.now());');
    expect(at).toBeGreaterThan(0);
    const after = content.slice(at, at + 1200);
    expect(after).toMatch(
      /if \(shouldRunDerivedCachePrune\(_derivedCachePruneAt, Date\.now\(\)\)\) \{\n\s+_derivedCachePruneAt = Date\.now\(\);\n\s+try \{ await pruneDerivedCaches\(chrome\.storage\.local, lid, Date\.now\(\)\); \} catch \{ \/\* best-effort \*\/ \}/
    );
  });
});
