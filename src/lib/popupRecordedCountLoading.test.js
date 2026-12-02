import { describe, it, expect, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { pickCountToShow, recordedCountPaintValue } from './pickCountToShow.js';

const missing = { summaryRecordedCount: null, commentReadState: 'missing', heavySettled: false };
const paint = (rows, state = missing) => recordedCountPaintValue(pickCountToShow(state.summaryRecordedCount, rows.length), state);

describe('タブ復帰直後の記録件数', () => {
  it('mixへ戻った初回の空配列を0件にせず、後続の全件を出す', async () => {
    let finish;
    const read = new Promise((resolve) => { finish = resolve; });
    const shown = [paint([])];
    finish([{}, {}, {}]);
    const rows = await read;
    shown.push(paint(rows, { ...missing, commentReadState: 'storage_ok', heavySettled: true }));
    expect(shown).toEqual(['読み込み中', 3]);
  });
  it('取得に失敗しても0件を作らない', () => {
    expect(paint([])).toBe('読み込み中');
    expect(paint([])).toBe('読み込み中');
  });
  it('取得が完了した空配列は正しく0件', () => {
    expect(paint([], { ...missing, commentReadState: 'storage_ok', heavySettled: true })).toBe(0);
  });
  it('別動画へ移ったときに前の動画の件数を持ち越さない', () => {
    expect(paint([{}, {}])).toBe(2);
    expect(paint([])).toBe('読み込み中');
  });
  it('キャッシュ・軽量サマリの件数は待たせない（ライブも同じ）', () => {
    expect(paint([{}, {}], { ...missing, commentReadState: 'fallback_cached' })).toBe(2);
    expect(paint([], { ...missing, summaryRecordedCount: 50 })).toBe(50);
    expect(paint([], { ...missing, summaryRecordedCount: 0 })).toBe(0);
  });
  it('popupの初回と後続の再描画で同じ判定を使い、未取得で内訳を空にしない', () => {
    const src = readFileSync(new URL('../extension/popup-entry.js', import.meta.url), 'utf8');
    expect(src).toContain('const countPaint = recordedCountPaintValue(countToShow, { summaryRecordedCount, commentReadState, heavySettled: watchPopupHeavyCommentsSettled });');
    expect(src).toContain("setCountDisplay(countPaint, snapForCards, countPaint === '読み込み中' ? undefined : recordedRows);");
    expect(src).toContain('watchPopupHeavyCommentsSettled = true;');
    expect(src).toContain('paintWatchPopupUi();');
  });
});

// 実際の非同期描画関数を、DBの待機だけを差し替えて実行する。
describe('別タブで始まった履歴の読み取りが復帰後の数字を上書きしない', () => {
  const src = readFileSync(new URL('../extension/popup-entry.js', import.meta.url), 'utf8');
  const start = src.indexOf('async function applyLastBroadcastReviewToEmptyState(');
  const fn = src.slice(start, src.indexOf('\n/**', start));
  it('古い呼び出し元が後から履歴表示を始めても何も変更しない', async () => {
    const open = vi.fn();
    const run = runInNewContext(`(${fn})`, { watchPopupRefreshGeneration: 2, openBroadcastSessionSummaryDb: open });
    await run(1);
    expect(open).not.toHaveBeenCalled();
    expect(src.match(/applyLastBroadcastReviewToEmptyState\(refreshGen\)/g)).toHaveLength(3);
  });
  it.each(['open', 'read', 'reject'])('%s待機中に画面が更新されたら古い結果を描かずDBを閉じる', async (phase) => {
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
      openBroadcastSessionSummaryDb: () => phase === 'open' ? waiting : Promise.resolve({ close }),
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
});
