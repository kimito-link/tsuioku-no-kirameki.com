// @vitest-environment happy-dom
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { runInNewContext } from 'node:vm';
import { describe, expect, it, vi } from 'vitest';
import { pickCountToShow, recordedCountPaintValue } from './pickCountToShow.js';
import { shouldKeepStoryUserLaneTilesOnEmpty } from '../extension/story/renderStoryUserLaneDom.js';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

const missing = { summaryRecordedCount: null, commentReadState: 'missing', heavySettled: false, knownRecordedCount: null, fetchInflight: false };
const paint = (rows, state = missing) => recordedCountPaintValue(pickCountToShow(state.summaryRecordedCount, rows.length), state);

describe('読み込みがまだのときに 0 を出さない（全サービス共通）', () => {
  it('未取得の空配列は 0 ではなく「読み込み中」を出し、完了後に件数へ移る', async () => {
    let finish;
    const read = new Promise((resolve) => { finish = resolve; });
    const shown = [paint([])];
    finish([{}, {}, {}]);
    const rows = await read;
    shown.push(paint(rows, { ...missing, commentReadState: 'storage_ok', heavySettled: true }));
    expect(shown).toEqual(['読み込み中', 3]);
  });

  it('サマリが 0 のまま・または fetchInflight / 初回猶予 / スナップショット未着 / 公式件数ありの空配列でも 0 を出さない', () => {
    expect(paint([], { ...missing, summaryRecordedCount: 0, commentReadState: 'summary', heavySettled: false })).toBe('読み込み中');
    expect(paint([], { ...missing, summaryRecordedCount: 0, commentReadState: 'storage_ok', heavySettled: true, fetchInflight: true })).toBe('読み込み中');
    expect(paint([], { ...missing, summaryRecordedCount: 0, commentReadState: 'storage_ok', heavySettled: true, settlingGraceActive: true })).toBe('読み込み中');
    expect(paint([], { ...missing, commentReadState: 'storage_ok', heavySettled: true, hasSnapshot: false })).toBe('読み込み中');
    expect(paint([], { ...missing, commentReadState: 'storage_ok', heavySettled: true, hasSnapshot: true, officialCommentCount: 120 })).toBe('読み込み中');
  });

  it('本当に 0 件の動画（スナップショットあり・公式件数なし/0・猶予経過後）は正しく 0 を出す', () => {
    expect(paint([], { ...missing, commentReadState: 'storage_ok', heavySettled: true, hasSnapshot: true, officialCommentCount: 0, settlingGraceActive: false })).toBe(0);
    expect(paint([], { ...missing, commentReadState: 'storage_ok', heavySettled: true, hasSnapshot: true, officialCommentCount: null, settlingGraceActive: false })).toBe(0);
  });

  it('タブ/窓切替で同じ配信に戻ったときは、既知件数（前の値）を維持して 0 にも読み込み中にも落とさない', () => {
    expect(paint([], { ...missing, knownRecordedCount: 42 })).toBe(42);
    expect(paint([], { ...missing, summaryRecordedCount: 0, knownRecordedCount: 42 })).toBe(42);
  });

  it('取得が完了した空配列は正しく 0 件を出す', () => {
    expect(paint([], { ...missing, commentReadState: 'storage_ok', heavySettled: true, fetchInflight: false })).toBe(0);
  });

  it('別動画へ移ったときに前の動画の件数を持ち越さない（knownRecordedCount が null なら読み込み中）', () => {
    expect(paint([{}, {}])).toBe(2);
    expect(paint([], { ...missing, knownRecordedCount: null })).toBe('読み込み中');
  });

  it('正のサマリ件数やキャッシュ件数は待たせずそのまま出す', () => {
    expect(paint([{}, {}], { ...missing, commentReadState: 'fallback_cached' })).toBe(2);
    expect(paint([], { ...missing, summaryRecordedCount: 50 })).toBe(50);
  });
});

describe('古い非同期読み取りが新しい画面を上書きしない', () => {
  const src = readFileSync(path.join(REPO_ROOT, 'src/extension/popup-entry.js'), 'utf8');
  const start = src.indexOf('async function applyLastBroadcastReviewToEmptyState(');
  const fn = src.slice(start, src.indexOf('\n/**', start));

  it('古い世代で始まった applyLastBroadcastReviewToEmptyState は何も変更しない', async () => {
    const open = vi.fn();
    const run = runInNewContext(`(${fn})`, { watchPopupRefreshGeneration: 2, openBroadcastSessionSummaryDb: open });
    await run(1);
    expect(open).not.toHaveBeenCalled();
    expect(src.match(/applyLastBroadcastReviewToEmptyState\(refreshGen\)/g)).toHaveLength(4);
  });

  it.each(['open', 'read', 'reject'])('%s待機中に世代が進んだら古い結果を描かず DB を閉じる', async (phase) => {
    let release;
    const waiting = new Promise((resolve, reject) => { release = phase === 'reject' ? reject : resolve; });
    let entered;
    const reading = new Promise((resolve) => { entered = resolve; });
    const close = vi.fn();
    const build = vi.fn(() => null);
    const addClass = vi.fn();
    const context = {
      watchPopupRefreshGeneration: 1,
      document: { documentElement: { classList: { add: addClass } } },
      $: () => null, indexedDB: {}, console,
      openBroadcastSessionSummaryDb: () => (phase === 'open' ? waiting : Promise.resolve({ close })),
      loadLastBroadcastSummary: () => { entered(); return waiting; },
      buildLastBroadcastReviewView: build,
      resizePopupWindowForState: vi.fn(),
    };
    const run = runInNewContext(`(${fn})`, context);
    const done = run();
    if (phase === 'open') await Promise.resolve();
    else await reading;
    context.watchPopupRefreshGeneration = 2;
    if (phase === 'open') release({ close });
    else if (phase === 'reject') release(new Error('synthetic read failure'));
    else release({ commentStorageCount: 0 });
    await done;
    expect(build).not.toHaveBeenCalled();
    expect(addClass.mock.calls).toEqual([['nl-empty-state']]);
    expect(close).toHaveBeenCalledOnce();
  });

  it('metricsFromContentPromise / applyLightweightPanelSummaryCards も世代・正の件数ガードを持つ', () => {
    expect(src).toContain('if (reqGen !== watchPopupRefreshGeneration) return;');
    expect(src).toContain('if (recorded > 0) setCountDisplay(recorded, snapForCards, undefined, { breakdownFollowsRecord: true });');
  });
});

describe('会場・応援レーンの人数が読み込み中に一瞬 0（空）にならない', () => {
  function makeElsWithTiles(n) {
    const laneTanu = document.createElement('div');
    for (let i = 0; i < n; i++) laneTanu.appendChild(document.createElement('div'));
    return { laneLink: null, laneGift: null, laneAd: null, laneKonta: null, laneTanu };
  }

  it('別動画へ移動直後の読み込み中（provisional=true）は既存タイルを保持し、完了後（provisional=false）に畳む', () => {
    const els = makeElsWithTiles(5);
    expect(shouldKeepStoryUserLaneTilesOnEmpty(els, 'lv2', 'lv1', true)).toBe(true);
    expect(shouldKeepStoryUserLaneTilesOnEmpty(els, 'lv2', 'lv1', false)).toBe(false);
  });
});
