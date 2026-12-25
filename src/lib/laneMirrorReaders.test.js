import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { KEY_LANE_MIRROR_SEEN, announceLaneMirrorReader, watchLaneMirrorReaders } from './laneMirrorReaders.js';
import { KEY_VENUE_LIVE_OPEN, buildVenueLiveOpenValue } from './venueLiveOpenFlag.js';

/** @param {Record<string, unknown>} data */
function fakeStorage(data) {
  /** @type {Array<(changes: any, area: string) => void>} */
  const fns = [];
  return {
    onChanged: { addListener: (/** @type {any} */ fn) => fns.push(fn) },
    storage: {
      get: async (/** @type {string[]} */ keys) => Object.fromEntries(keys.filter((k) => k in data).map((k) => [k, data[k]])),
      set: async (/** @type {Record<string, unknown>} */ o) => {
        Object.assign(data, o);
        const changes = Object.fromEntries(Object.entries(o).map(([k, v]) => [k, { newValue: v }]));
        for (const fn of fns) fn(changes, 'local');
      },
    },
  };
}
const settle = () => new Promise((r) => setTimeout(r, 0));

describe('応援レーンの鏡を見ている画面があるか', () => {
  it('会場が開いたら知らせ、閉じるか90秒押し直されなければ「無い」に戻る', async () => {
    let clock = 1_000_000;
    let opened = 0;
    const { storage, onChanged } = fakeStorage({});
    const has = watchLaneMirrorReaders({ storage, onChanged, now: () => clock, onOpen: () => { opened += 1; } });
    expect(has()).toBe(true); // 読み終えるまでは今までどおり書く
    await settle();
    expect(has()).toBe(false);
    await storage.set({ [KEY_VENUE_LIVE_OPEN]: buildVenueLiveOpenValue(true, clock) });
    expect([has(), opened]).toEqual([true, 1]);
    clock += 30_000;
    await storage.set({ [KEY_VENUE_LIVE_OPEN]: buildVenueLiveOpenValue(true, clock) });
    expect(opened).toBe(1);
    clock += 90_001;
    expect(has()).toBe(false);
    await storage.set({ [KEY_VENUE_LIVE_OPEN]: buildVenueLiveOpenValue(true, clock) });
    await storage.set({ [KEY_VENUE_LIVE_OPEN]: buildVenueLiveOpenValue(false, clock) });
    expect([has(), opened]).toEqual([false, 2]);
  });

  it('応援プレビューと状態ページは、見えているあいだだけ印を押す', async () => {
    const data = {};
    const { storage, onChanged } = fakeStorage(data);
    let clock = 5;
    let visible = () => {};
    let tick = () => {};
    const doc = { hidden: true, addEventListener: (/** @type {string} */ _n, /** @type {() => void} */ fn) => { visible = fn; } };
    const has = watchLaneMirrorReaders({ storage, onChanged, now: () => clock, onOpen: () => {} });
    await settle();
    announceLaneMirrorReader({ storage, doc, now: () => clock, every: (fn) => { tick = fn; } });
    expect(data[KEY_LANE_MIRROR_SEEN]).toBeUndefined();
    doc.hidden = false;
    visible();
    expect(has()).toBe(true);
    clock = 30_005;
    tick();
    expect(data[KEY_LANE_MIRROR_SEEN]).toEqual({ open: true, at: 30_005 });
  });

  it('読めないときは「ある」とする', async () => {
    const has = watchLaneMirrorReaders({ storage: { get: async () => { throw new Error('x'); } }, onChanged: { addListener() {} }, onOpen: () => {} });
    await settle();
    expect(has()).toBe(true);
  });

  it('鏡を読む画面は、どれかの印を押す', () => {
    const read = (/** @type {string} */ f) => readFileSync(new URL(`../extension/${f}`, import.meta.url), 'utf8');
    expect(read('popup-entry.js')).toContain('if (INLINE_PASSIVE) announceLaneMirrorReader();');
    expect(read('status-entry.js')).toContain('announceLaneMirrorReader();');
    expect(read('venueBar.js')).toContain('[KEY_VENUE_LIVE_OPEN]: buildVenueLiveOpenValue(open');
  });
});
