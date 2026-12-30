// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { mountVenueFirstHint } from './venueFirstHint.js';
import { KEY_CONSENT_HINT_CLOSED, KEY_RECORDING, KEY_RECORDING_CONSENT as K, KEY_VENUE_FIRST_HINT_SEEN } from '../lib/storageKeys.js';

afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); document.body.replaceChildren(); });

async function start() {
  window.happyDOM.setURL('https://example.com/live');
  vi.useFakeTimers();
  const bag = { [K]: 'pending', [KEY_RECORDING]: false };
  const listeners = [];
  const local = {
    async get(keys) { return Object.fromEntries([].concat(keys).filter((k) => k in bag).map((k) => [k, bag[k]])); },
    async set(items) {
      const changes = Object.fromEntries(Object.entries(items).map(([k, v]) => [k, { oldValue: bag[k], newValue: v }]));
      Object.assign(bag, items);
      for (const l of listeners) l(changes, 'local');
    }
  };
  vi.stubGlobal('chrome', { storage: { local, onChanged: { addListener: (l) => listeners.push(l) } } });
  const toggle = document.createElement('button');
  document.body.append(toggle);
  mountVenueFirstHint(toggle, { storage: local });
  await vi.advanceTimersByTimeAsync(1600);
  return { bag, local };
}

describe('配信ページの吹き出しは、この側の記録に合わせる', () => {
  it('別のサービスのスイッチで同意したら、この側では「記録しています」と言わず、見た印も付けない', async () => {
    const { bag, local } = await start();
    expect(document.getElementById('nlsb-first-hint')?.textContent).toContain('同意して始める');
    await local.set({ [K]: 'agreed' });
    await vi.advanceTimersByTimeAsync(10);
    expect(document.body.textContent).not.toContain('応援コメントを記録しています');
    expect(bag[KEY_VENUE_FIRST_HINT_SEEN]).toBeUndefined();
    expect(bag[KEY_CONSENT_HINT_CLOSED]).toBeUndefined();
  });

  it('この側の記録が始まったら「記録しています」に替える', async () => {
    const { bag, local } = await start();
    await local.set({ [K]: 'agreed', [KEY_RECORDING]: true });
    await vi.advanceTimersByTimeAsync(10);
    expect(document.body.textContent).toContain('応援コメントを記録しています');
    expect(bag[KEY_VENUE_FIRST_HINT_SEEN]).toBe(true);
  });
});
