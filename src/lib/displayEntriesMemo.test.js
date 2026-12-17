import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { canReuseDisplayEntriesMemo, displayEntriesTimeKey } from './displayEntriesMemo.js';
import { correctBeginBasedVposRowsForSnapshot } from './vposBase.js';
import { pickRowWallMs } from './commentTimelineMirror.js';

// 公式番組(実測 lv342383970): vposBaseTime は配信開始の 600 秒前。#1506 より前の行は 開始 + vpos×10ms で保存されている。
const LV = 'lv342383970';
const BEGIN_MS = 1695034800 * 1000;
const VPOS_BASE_MS = BEGIN_MS - 600_000;
const oldRow = (/** @type {number} */ no, /** @type {number} */ vpos) => ({
  commentNo: String(no), text: `old${no}`, userId: `u${no}`, liveId: LV, vpos, capturedAt: BEGIN_MS + vpos * 10
});

/** 最初の描画で使うスナップショット(パネルの要約から作った物など・vposBaseTime がまだ無い) */
const earlySnap = { liveId: LV, programStartAtMs: BEGIN_MS };
/** 後から届く視聴スナップショット */
const lateSnap = { liveId: LV, programStartAtMs: BEGIN_MS, vposBaseAtMs: VPOS_BASE_MS };

/**
 * popup-entry.js の paintWatchPopupUiBody と同じ手順(表示用の行は記憶を使い回すか、直して作り直す)。
 * @param {{ memo: any }} state
 * @param {unknown[]} arr
 * @param {any} snapshot watchMetaCache.snapshot
 */
function paint(state, arr, snapshot) {
  const timeKey = displayEntriesTimeKey(snapshot, LV);
  if (canReuseDisplayEntriesMemo(state.memo, arr, LV, timeKey)) return state.memo.displayEntries;
  const displayEntries = correctBeginBasedVposRowsForSnapshot(arr, snapshot, LV);
  state.memo = { arr, lv: LV, displayEntries, timeKey };
  return displayEntries;
}

describe('表示用の行の記憶: 視聴スナップショットが後から届いたとき', () => {
  it('配列が変わらなくても、届いた後の描画で時刻が直る(開始ちょうどのコメントが +10 分で居座らない)', () => {
    const arr = [oldRow(1, 60000), oldRow(2, 66000)];
    const state = { memo: null };
    const first = paint(state, arr, earlySnap);
    expect(pickRowWallMs(first[0]) - BEGIN_MS).toBe(600_000); // まだ直す材料が無い
    const second = paint(state, arr, lateSnap); // 終わったタイムシフト: 新しいコメントは来ない=arr は同じ物
    expect(pickRowWallMs(second[0]) - BEGIN_MS).toBe(0);
    expect(pickRowWallMs(second[1]) - BEGIN_MS).toBe(60_000);
  });

  it('同じ配列・同じスナップショットなら作り直さない(同じ物を返す)', () => {
    const arr = [oldRow(1, 60000)];
    const state = { memo: null };
    const a = paint(state, arr, lateSnap);
    expect(paint(state, arr, { ...lateSnap })).toBe(a);
  });

  it('直す材料が無いまま(ユーザー番組など)なら、スナップショットが変わっても使い回す', () => {
    const arr = [oldRow(1, 60000)];
    const state = { memo: null };
    const a = paint(state, arr, earlySnap);
    expect(paint(state, arr, { ...earlySnap, title: 'x' })).toBe(a);
    expect(paint(state, arr, { liveId: LV, programStartAtMs: BEGIN_MS, vposBaseAtMs: BEGIN_MS })).toBe(a);
  });

  it('displayEntriesTimeKey: 別の番組・スナップショット無しは空', () => {
    expect(displayEntriesTimeKey(lateSnap, LV)).not.toBe('');
    expect(displayEntriesTimeKey(lateSnap, 'lv1')).toBe('');
    expect(displayEntriesTimeKey(null, LV)).toBe('');
  });
});

describe('popup-entry.js の配線', () => {
  const here = path.dirname(fileURLToPath(import.meta.url));
  const src = fs.readFileSync(path.join(here, '../extension/popup-entry.js'), 'utf8');
  it('表示用の行の記憶は、直す材料の印も比べる(buildDisplayCommentEntries と同じ watchMetaCache.snapshot から)', () => {
    expect(src).toContain('const _dispTimeKey = displayEntriesTimeKey(watchMetaCache.snapshot, lv);');
    expect(src).toContain('if (canReuseDisplayEntriesMemo(_displayEntriesMemo, arr, lv, _dispTimeKey)) {');
    expect(src).toMatch(/_displayEntriesMemo = \{\s*arr,\s*lv,\s*timeKey: _dispTimeKey,/);
    expect(src).not.toContain('_displayEntriesMemo.arr === arr');
  });
});
