// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
const ID = 'UCaaaaaaaaaaaaaaaaaaaaaa';
const KEY = 'nls_influence_v1';
let listeners;
let resolveRead;
const cache = (count) => ({ [`yt:${ID}`]: { count, at: Date.now() } });
async function mount() {
  const { buildViewerBehaviorBoard, viewerBehaviorBoardInnerHtml } = await import('../lib/viewerBehavior.js');
  const { hydrateViewerBehaviorLiveLayout } = await import('./viewerBehaviorLiveLayout.js');
  const board = buildViewerBehaviorBoard({ nowMs: Date.now(), historyReady: true, platform: 'youtube', contentKind: 'video', visiblePeople: [{ id: ID, name: '@example', commentCount: 1 }] });
  const host = document.createElement('div');
  host.innerHTML = viewerBehaviorBoardInnerHtml(board);
  document.body.append(host);
  hydrateViewerBehaviorLiveLayout(host, board, { document });
  return host;
}
const label = (host) => host.querySelector('.nl-influence-tag')?.textContent;
const flush = async () => { for (let i = 0; i < 8; i++) await Promise.resolve(); };
beforeEach(() => {
  vi.resetModules(); vi.useFakeTimers(); listeners = [];
  globalThis.chrome = { storage: { local: { get: vi.fn(() => new Promise((resolve) => { resolveRead = resolve; })) }, onChanged: { addListener: (fn) => listeners.push(fn) } } };
});
afterEach(() => { document.body.replaceChildren(); vi.useRealTimers(); vi.unstubAllGlobals(); delete globalThis.chrome; });
describe('動画レーンの人数キャッシュ', () => {
  it('初回の非同期保存読込後に既存タイマーで数字を描く', async () => {
    const host = await mount(); expect(label(host)).toBeUndefined();
    resolveRead({ [KEY]: cache(1234) }); await flush(); await vi.advanceTimersByTimeAsync(1200);
    expect(label(host)).toBe('1234'); expect(listeners).toHaveLength(1);
  });
  it('空の初回保存からの更新で数字を描く', async () => {
    const host = await mount(); resolveRead({ [KEY]: {} }); await flush();
    listeners.forEach((fn) => fn({ [KEY]: { newValue: cache(4321) } }, 'local'));
    await vi.advanceTimersByTimeAsync(1200); expect(label(host)).toBe('4321'); expect(listeners).toHaveLength(1);
  });
  it('初回readより先の保存変更を古いreadで戻さない', async () => {
    const host = await mount();
    listeners.forEach((fn) => fn({ [KEY]: { newValue: cache(5678) } }, 'local'));
    resolveRead({ [KEY]: cache(1234) }); await flush(); await vi.advanceTimersByTimeAsync(1200);
    expect(label(host)).toBe('5678');
  });
  it.each(['nico:123', `yt:${ID}`, 'tw:@example', 'ww:123', 'sr:123', 'mx:123', 'kk:123', 'kk:@example'])('共通更新は本人キー%sを維持する', async (key) => {
    const { updateStoryLaneInfluenceCache, stampStoryLaneInfluence } = await import('./popup/influenceLane.js');
    updateStoryLaneInfluenceCache({ [key]: { count: 3333, at: Date.now() } });
    const people = [{ entry: { channelId: key } }];
    stampStoryLaneInfluence(people, ''); expect(people[0].influenceLabel).toBe('3333');
    resolveRead({ [KEY]: {} }); await flush();
  });

  it('鏡なしライブ会場経路でも他サービスの本人IDを維持しニコニコ仮数字へ誤爆しない', async () => {
    const { normalizeComeviewRow } = await import('../lib/comeviewRows.js');
    const { collectVenueParticipants } = await import('../lib/venueSeats.js');
    const { venueSeatEntryToLaneItem } = await import('../lib/venueLaneBuckets.js');
    const { influenceKeysForPerson } = await import('../lib/influentialViewer.js');
    const raw = normalizeComeviewRow({
      id: 'k1', userId: '888888', ytChannelId: 'kk:77001', login: 'kickfan', ytPlatform: 'kick', ytKind: 'text', nickname: 'KK人', text: 'テスト', capturedAt: 1000,
    });
    const participants = collectVenueParticipants([raw]);
    const item = venueSeatEntryToLaneItem({ seatIndex: 0, participant: participants[0] });
    expect(influenceKeysForPerson(item.entry)).toEqual(['kk:77001', 'kk:@kickfan']);
  });
});
