// @vitest-environment happy-dom
import { describe, it, expect, vi } from 'vitest';
import { createPhonePostClient } from '../../app/live-view-post.js';

const KEY = 'k'.repeat(40);
const flush = () => new Promise((r) => setTimeout(r, 0));

/** PC とつながっている返事を返し、POST は渡された順に答える。 */
function stubFetch(postAnswers) {
  const posts = [...postAnswers];
  globalThis.fetch = vi.fn(async (url, init) => {
    if (init && init.method === 'POST') return posts.shift();
    return { status: 200, ok: true, json: async () => ({ now: Date.now(), pcSeenAt: Date.now(), states: {} }) };
  });
}

// スマホからのコメント: 送れなかったときに「もう一度送ってね」と出すのに、すぐ押すと
// 「続けて送るときは、3秒ほどあけてね。」と断られていた(失敗した送信も間隔に数えていた)。
describe('スマホのコメントは、送れなかった直後にもう一度送れる', () => {
  it('サーバーの失敗のあと、すぐ送り直せる', async () => {
    stubFetch([
      { status: 500, ok: false, json: async () => ({ error: 'server' }) },
      { status: 200, ok: true, json: async () => ({ ok: true }) }
    ]);
    const c = createPhonePostClient({ token: 'tok', postKey: KEY });
    c.start();
    await flush();
    expect(c.canSend()).toBe(true);
    const first = await c.post('こんにちは', 'lv1');
    expect(first.ok).toBe(false);
    expect(first.error).toMatch(/もう一度送ってね/);
    const second = await c.post('こんにちは', 'lv1');
    expect(second).toEqual({ ok: true, queued: true });
  });

  it('サーバーが「送りすぎ」と言ったときは、間を空けてもらう', async () => {
    stubFetch([{ status: 429, ok: false, json: async () => ({ error: 'too_fast' }) }]);
    const c = createPhonePostClient({ token: 'tok2', postKey: KEY });
    c.start();
    await flush();
    await c.post('こんにちは', 'lv1');
    const again = await c.post('こんにちは', 'lv1');
    expect(again.ok).toBe(false);
    expect(again.error).toMatch(/3秒ほどあけて/);
  });
});
