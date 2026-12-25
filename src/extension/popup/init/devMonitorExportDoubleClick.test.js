/** @vitest-environment happy-dom */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * 遅い PC で「保存」ボタンを続けて押したとき(ダブルクリック・連打)、
 * 1 回目の保存がまだ終わっていないうちの 2 回目・3 回目で、保存ダイアログが
 * 何枚も開かないことを、本物の配線(wireDevMonitorExport)で確かめる。
 */

vi.mock('../../../lib/broadcastSessionSummaryDb.js', () => ({
  openBroadcastSessionSummaryDb: vi.fn(async () => ({ close: () => {} })),
  listBroadcastSessionSummaryForLive: vi.fn(async () => [{ at: 1 }])
}));

const { wireDevMonitorExport } = await import('./devMonitorExport.js');

/** @type {Array<(v: number) => void>} */
let pendingDownloads = [];

beforeEach(() => {
  pendingDownloads = [];
  globalThis.chrome = /** @type {any} */ ({
    storage: {
      local: {
        get: vi.fn(async () => ({
          nls_concurrent_calibration_ring_v1: {
            v: 1,
            items: [{ ts: 1, liveId: 'lv1', estimated: 10 }]
          },
          nls_mcp_live_latest_v1: { liveId: 'lv1', snapshot: { a: 1 } }
        })),
        set: vi.fn(async () => {})
      }
    },
    // 保存ダイアログが閉じるまで終わらない(遅い PC で待たされている間)を再現する
    downloads: {
      download: vi.fn(
        () =>
          new Promise((resolve) => {
            pendingDownloads.push(resolve);
          })
      )
    }
  });
  globalThis.URL.createObjectURL = vi.fn(() => 'blob:x');
  if (typeof globalThis.indexedDB === 'undefined') {
    vi.stubGlobal('indexedDB', {});
  }
  document.body.innerHTML = '';
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const settle = async () => {
  for (let i = 0; i < 10; i += 1) await Promise.resolve();
};

/** @param {string[]} ids */
const wire = (ids) => {
  /** @type {Map<string, HTMLButtonElement>} */
  const els = new Map();
  for (const id of ids) {
    const b = document.createElement('button');
    b.type = 'button';
    b.id = id;
    document.body.appendChild(b);
    els.set(id, b);
  }
  wireDevMonitorExport({
    getEl: (id) => els.get(id) || null,
    objectUrlRevokeQueue: { enqueue: vi.fn() },
    refreshAutopatrolStatusLine: () => {},
    getExportLiveId: () => 'lv1',
    isExportBusy: () => false
  });
  return els;
};

describe.each([
  ['calibrationExportJsonBtn'],
  ['calibrationExportCsvBtn'],
  ['exportSessionSummaryJsonBtn'],
  ['exportMcpSnapshotJsonBtn']
])('%s を続けて押す', (id) => {
  it('★保存中に 3 回押しても、保存は 1 回だけ', async () => {
    const btn = /** @type {HTMLButtonElement} */ (wire([id]).get(id));
    btn.click();
    btn.click();
    btn.click();
    await settle();
    expect(chrome.downloads.download).toHaveBeenCalledTimes(1);
    pendingDownloads.forEach((r) => r(1));
    await settle();
    expect(chrome.downloads.download).toHaveBeenCalledTimes(1);
  });

  it('★1 回押しは今まで通り 1 回保存し、終わったあとにもう 1 回押せば、また保存できる', async () => {
    const btn = /** @type {HTMLButtonElement} */ (wire([id]).get(id));
    btn.click();
    await settle();
    expect(chrome.downloads.download).toHaveBeenCalledTimes(1);
    pendingDownloads.forEach((r) => r(1));
    await settle();
    btn.click();
    await settle();
    expect(chrome.downloads.download).toHaveBeenCalledTimes(2);
    expect(btn.disabled).toBe(false);
  });
});

it('★JSON 保存の途中でも、CSV 保存は別の操作なので押せる', async () => {
  const els = wire(['calibrationExportJsonBtn', 'calibrationExportCsvBtn']);
  els.get('calibrationExportJsonBtn')?.click();
  els.get('calibrationExportCsvBtn')?.click();
  await settle();
  expect(chrome.downloads.download).toHaveBeenCalledTimes(2);
  const names = chrome.downloads.download.mock.calls.map((c) => String(c[0].filename));
  expect(names.some((n) => n.endsWith('.json'))).toBe(true);
  expect(names.some((n) => n.endsWith('.csv'))).toBe(true);
});
