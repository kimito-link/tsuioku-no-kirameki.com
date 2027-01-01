// @vitest-environment happy-dom
import { describe, it, expect, vi } from 'vitest';
import { createPhonePostClient } from '../../app/live-view-post.js';

const KEY = 'k'.repeat(40);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

describe('repro duplicate rows', () => {
  it('overlapping polls do not add the same unsure post twice', async () => {
    const release = [];
    let postId = '';
    let holdGet = false;
    globalThis.fetch = vi.fn(async (url, init) => {
      if (init && init.method === 'POST') {
        postId = JSON.parse(init.body).id;
        throw new TypeError('Failed to fetch');
      }
      const body = { now: Date.now(), pcSeenAt: Date.now(), states: postId ? { [postId]: 'queued' } : {} };
      if (!holdGet) return { status: 200, ok: true, json: async () => body };
      return await new Promise((resolve) => {
        release.push(() => resolve({ status: 200, ok: true, json: async () => body }));
      });
    });
    const c = createPhonePostClient({ token: 'tokdup', postKey: KEY });
    c.start();
    await sleep(30);
    holdGet = true;
    const p = c.post('こんにちは', 'lv1');
    const result = await p;
    c.setComposing(true);
    await sleep(30);
    const held = release.length;
    release.splice(0).forEach((f) => f());
    await sleep(40);
    const ids = c.posts().map((x) => x.id);
    console.log('RESULT', JSON.stringify({ result, held, ids, postId }));
    expect(held).toBeGreaterThanOrEqual(2);
    expect(ids.filter((id) => id === postId).length).toBe(1);
  }, 20000);
});
