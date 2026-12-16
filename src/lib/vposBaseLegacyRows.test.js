import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  beginBasedVposFixFromSnapshot,
  correctBeginBasedVposRows,
  correctBeginBasedVposRowsForSnapshot
} from './vposBase.js';
import { readAllCommentsForLive, readCommentsForExport } from './readAllCommentsForLive.js';
import { commentsStorageKey, watchSnapshotStorageKey } from './storageKeys.js';
import { pickRowWallMs } from './commentTimelineMirror.js';

// #1506 より前は、vpos(1/100 秒)を配信開始(beginTime)に足して保存していた。公式番組は vposBaseTime が
// 開始より 600 秒前(実測 lv342383970: beginTime=1695034800・vposBaseTime=1695034200)なので、
// その頃に保存した行は 10 分遅い。保存は書き換えず、読むときだけ直す。

const LV = 'lv342383970';
const BEGIN_MS = 1695034800 * 1000;
const VPOS_BASE_MS = BEGIN_MS - 600_000;
const NOW = BEGIN_MS + 3 * 24 * 3600_000;

/** 開始ちょうどに書かれたコメント(vpos は vposBaseTime から 600 秒) */
const VPOS_AT_BEGIN = 60000;

/** 公式番組の視聴スナップショット(nls_watch_snapshot_<lv> の必要なキーだけ) */
const officialSnap = { liveId: LV, programStartAtMs: BEGIN_MS, vposBaseAtMs: VPOS_BASE_MS };

/** #1506 より前の式(配信開始 + vpos×10ms)で保存された行 */
const oldRow = (/** @type {number} */ no, /** @type {number} */ vpos) => ({
  commentNo: String(no), text: `old${no}`, userId: `u${no}`, liveId: LV, vpos, capturedAt: BEGIN_MS + vpos * 10
});
/** 今の式(vposBaseTime + vpos×10ms)で保存された行 */
const newRow = (/** @type {number} */ no, /** @type {number} */ vpos) => ({
  commentNo: String(no), text: `new${no}`, userId: `u${no}`, liveId: LV, vpos, capturedAt: VPOS_BASE_MS + vpos * 10
});

describe('今の画面は昔の行を 10 分遅く出している(直す前の確認)', () => {
  it('開始ちょうどのコメントが、時刻の欄では開始 +10 分', () => {
    expect(pickRowWallMs(oldRow(1, VPOS_AT_BEGIN)) - BEGIN_MS).toBe(600_000);
    expect(pickRowWallMs(newRow(2, VPOS_AT_BEGIN)) - BEGIN_MS).toBe(0);
  });
});

describe('beginBasedVposFixFromSnapshot', () => {
  it('公式番組: 開始と vposBaseTime が違えば直す材料を返す', () => {
    expect(beginBasedVposFixFromSnapshot(officialSnap, LV)).toMatchObject({ vposBaseMs: VPOS_BASE_MS, beginMsList: [BEGIN_MS] });
  });
  it('タイムシフトの証拠(nicoTimeshift)だけでも読む', () => {
    const snap = { liveId: LV, nicoTimeshift: { beginAtMs: BEGIN_MS, vposBaseAtMs: VPOS_BASE_MS } };
    expect(beginBasedVposFixFromSnapshot(snap, LV)).toMatchObject({ vposBaseMs: VPOS_BASE_MS, beginMsList: [BEGIN_MS] });
  });
  it('ユーザー番組(基準 = 開始)・vposBaseTime 不明(古いスナップショット)・別の番組 → 直さない(null)', () => {
    expect(beginBasedVposFixFromSnapshot({ liveId: LV, programStartAtMs: BEGIN_MS, vposBaseAtMs: BEGIN_MS }, LV)).toBeNull();
    expect(beginBasedVposFixFromSnapshot({ liveId: LV, programStartAtMs: BEGIN_MS }, LV)).toBeNull();
    expect(beginBasedVposFixFromSnapshot({ ...officialSnap, liveId: 'lv1' }, LV)).toBeNull();
    expect(beginBasedVposFixFromSnapshot(null, LV)).toBeNull();
  });
});

describe('correctBeginBasedVposRowsForSnapshot(読むときだけ直す)', () => {
  it('昔の行は vposBaseTime 基準へ、新しい行・vpos の無い行はそのまま', () => {
    const domRow = { commentNo: '9', text: 'dom', liveId: LV, capturedAt: BEGIN_MS + 600_000 };
    const rows = [oldRow(1, VPOS_AT_BEGIN), newRow(2, VPOS_AT_BEGIN), domRow];
    const out = correctBeginBasedVposRowsForSnapshot(rows, officialSnap, LV);
    expect(out[0].capturedAt).toBe(BEGIN_MS);
    expect(out[1]).toBe(rows[1]);
    expect(out[2]).toBe(domRow);
  });
  it('二重に直さない(直した行をもう一度通しても同じ)', () => {
    const once = correctBeginBasedVposRowsForSnapshot([oldRow(1, 123456)], officialSnap, LV);
    const twice = correctBeginBasedVposRowsForSnapshot(once, officialSnap, LV);
    expect(twice).toBe(once);
    expect(twice[0].capturedAt).toBe(VPOS_BASE_MS + 1234560);
  });
  it('ユーザー番組の行は何も変わらない(同じ配列)', () => {
    const userSnap = { liveId: LV, programStartAtMs: BEGIN_MS, vposBaseAtMs: BEGIN_MS };
    const rows = [oldRow(1, VPOS_AT_BEGIN)];
    expect(correctBeginBasedVposRowsForSnapshot(rows, userSnap, LV)).toBe(rows);
  });
  it('入力を書き換えない・同じ行は毎回同じ直した行(参照の比べを壊さない)', () => {
    const rows = [oldRow(1, VPOS_AT_BEGIN)];
    const a = correctBeginBasedVposRowsForSnapshot(rows, officialSnap, LV);
    const b = correctBeginBasedVposRowsForSnapshot(rows, officialSnap, LV);
    expect(rows[0].capturedAt).toBe(BEGIN_MS + 600_000);
    expect(a).not.toBe(rows);
    expect(a[0]).toBe(b[0]);
  });
  it('直す材料が無ければ同じ配列', () => {
    const rows = [oldRow(1, VPOS_AT_BEGIN)];
    expect(correctBeginBasedVposRows(rows, null)).toBe(rows);
  });
});

/** chrome.storage.local の代わり(読むだけ・書いたら数える) */
function storageWith(/** @type {Record<string, unknown>} */ init) {
  const bag = new Map(Object.entries(JSON.parse(JSON.stringify(init))));
  return {
    bag,
    getMany: async (/** @type {string[]} */ keys) => {
      /** @type {Record<string, unknown>} */
      const out = {};
      for (const k of keys) if (bag.has(k)) out[k] = JSON.parse(JSON.stringify(bag.get(k)));
      return out;
    }
  };
}

describe('共有の読み(サイドパネルの応援タイムライン・HTML レポート・マーケの時間グラフが使う)', () => {
  const stored = [oldRow(1, VPOS_AT_BEGIN), newRow(2, VPOS_AT_BEGIN + 100)];
  const init = { [commentsStorageKey(LV)]: stored, [watchSnapshotStorageKey(LV)]: officialSnap };

  for (const [name, read] of /** @type {const} */ ([['readAllCommentsForLive', readAllCommentsForLive], ['readCommentsForExport', readCommentsForExport]])) {
    it(`${name}: 昔の行は開始ちょうど・新しい行はそのまま・保存は書き換えない`, async () => {
      const s = storageWith(init);
      const out = /** @type {any[]} */ (await read(LV, { readAllFromCommentDb: async () => null, getMany: s.getMany, nowMs: NOW }));
      const byNo = Object.fromEntries(out.map((r) => [r.commentNo, r.capturedAt]));
      expect(byNo['1']).toBe(BEGIN_MS);
      expect(byNo['2']).toBe(BEGIN_MS + 1000);
      expect(/** @type {any[]} */ (s.bag.get(commentsStorageKey(LV)))[0].capturedAt).toBe(BEGIN_MS + 600_000);
    });
    it(`${name}: IndexedDB の行も同じに直す`, async () => {
      const s = storageWith({ [watchSnapshotStorageKey(LV)]: officialSnap });
      const out = /** @type {any[]} */ (await read(LV, { readAllFromCommentDb: async () => [oldRow(1, VPOS_AT_BEGIN)], getMany: s.getMany, nowMs: NOW }));
      expect(out[0].capturedAt).toBe(BEGIN_MS);
    });
    it(`${name}: スナップショットが無い・ユーザー番組なら今までどおり`, async () => {
      const s = storageWith({ [commentsStorageKey(LV)]: stored, [watchSnapshotStorageKey(LV)]: { ...officialSnap, vposBaseAtMs: BEGIN_MS } });
      const out = /** @type {any[]} */ (await read(LV, { readAllFromCommentDb: async () => null, getMany: s.getMany, nowMs: NOW }));
      expect(out.find((r) => r.commentNo === '1').capturedAt).toBe(BEGIN_MS + 600_000);
    });
  }
});

describe('配線: サイドパネルとコメビュも同じ入口を通る', () => {
  const here = path.dirname(fileURLToPath(import.meta.url));
  const read = (/** @type {string} */ p) => fs.readFileSync(path.join(here, '..', 'extension', p), 'utf8');
  it('サイドパネル: 保存の行を表示の行にする所(buildDisplayCommentEntries)で直す', () => {
    const popup = read('popup-entry.js');
    const start = popup.indexOf('function buildDisplayCommentEntries(');
    expect(start).toBeGreaterThan(0);
    expect(popup.slice(start, start + 600)).toMatch(/correctBeginBasedVposRowsForSnapshot\(entries, watchMetaCache\.snapshot, liveId\)/);
  });
  it('コメビュ: 正本の読みで、その番組のスナップショットで直す', () => {
    const cv = read('comeview-entry.js');
    expect(cv).toMatch(/chrome\.storage\.local\.get\(\[tKey, snapKey\]\)/);
    expect(cv).toMatch(/rows = correctBeginBasedVposRowsForSnapshot\(rows, bag\[snapKey\], lv\);/);
  });
});
