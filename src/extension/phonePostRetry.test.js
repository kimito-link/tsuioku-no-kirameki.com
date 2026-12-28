// @vitest-environment happy-dom
import { afterEach, describe, it, expect, vi } from 'vitest';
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

// 電波が切れると、サーバーが預かったのに答えだけ届かないことがある。新しい番号で送り直すと放送に2回流れる。
//   サーバー(api/post.js)と同じく、同じ番号は1回だけ預かる。
describe('通信が切れたコメントは、同じ番号で送り直す', () => {
  afterEach(() => { vi.useRealTimers(); });

  /** @param {(n: number) => 'ok' | 'lost' | 'offline'} plan n回目の POST: 届く / 預かるが答えが届かない / 届かない */
  async function connect(plan) {
    vi.useFakeTimers();
    const server = { kept: new Map(), ids: [], states: {}, polledIds: [] };
    globalThis.fetch = vi.fn(async (url, init) => {
      if (init && init.method === 'POST') {
        const { id, text } = JSON.parse(init.body);
        server.ids.push(id);
        const how = plan(server.ids.length);
        if (how === 'offline') throw new TypeError('Failed to fetch');
        if (!server.kept.has(id)) { server.kept.set(id, text); server.states[id] = 'queued'; }
        if (how === 'lost') throw new TypeError('Failed to fetch');
        return { status: 200, ok: true, json: async () => ({ ok: true }) };
      }
      const asked = new URL(url, 'https://example.invalid').searchParams.get('ids')?.split(',') || [];
      server.polledIds.push(...asked);
      const states = Object.fromEntries(asked.filter((id) => server.states[id]).map((id) => [id, server.states[id]]));
      return { status: 200, ok: true, json: async () => ({ now: Date.now(), pcSeenAt: Date.now(), states }) };
    });
    const c = createPhonePostClient({ token: 'tok3', postKey: KEY });
    c.start();
    await vi.advanceTimersByTimeAsync(0);
    /** 送って、送り直しの待ち時間を進める。 */
    const send = async (text) => {
      const p = c.post(text, 'lv1');
      await vi.advanceTimersByTimeAsync(5_000);
      return p;
    };
    return { c, server, send };
  }

  it('預かられたのに答えが届かなくても、自動の送り直しで1件だけ預かる', async () => {
    const { c, server, send } = await connect((n) => (n === 1 ? 'lost' : 'ok'));
    expect(await send('こんにちは')).toEqual({ ok: true, queued: true });
    expect(server.ids).toHaveLength(2);
    expect(server.kept.size).toBe(1);
    expect(c.posts()).toHaveLength(1);
  });

  it('全部失敗しても、届いていたと分かれば自分のコメントに出し、もう一度押しても2件にならない', async () => {
    const { c, server, send } = await connect(() => 'lost');
    const first = await send('こんにちは');
    expect(first.ok).toBe(false);
    expect(server.ids).toHaveLength(3);
    expect(c.posts().map((p) => p.text)).toEqual(['こんにちは']);
    expect(c.canSend()).toBe(true);
    expect(await send('こんにちは')).toEqual({ ok: true, queued: true });
    expect(server.kept.size).toBe(1);
    expect(c.posts()).toHaveLength(1);
    // その次に同じ文を送るのは、新しいコメント
    await send('こんにちは');
    expect(server.kept.size).toBe(2);
  });

  it('届いていなかったコメントを押し直すと、同じ番号で送る。別の文は新しい番号', async () => {
    const { server, send } = await connect((n) => (n <= 3 ? 'offline' : 'ok'));
    await send('こんにちは');
    expect(await send('こんにちは')).toEqual({ ok: true, queued: true });
    expect(new Set(server.ids).size).toBe(1);
    await send('別の文');
    expect(new Set(server.ids).size).toBe(2);
  });

  it('答えが来ないまま待たされても、8秒で切って送り直す', async () => {
    const { server } = await connect(() => 'ok');
    const normal = globalThis.fetch;
    let first = true;
    globalThis.fetch = vi.fn((url, init) => {
      if (init?.method !== 'POST' || !first) return normal(url, init);
      first = false;
      return new Promise((_, no) => { init.signal.addEventListener('abort', () => no(init.signal.reason)); });
    });
    const timeout = vi.spyOn(AbortSignal, 'timeout').mockImplementation((ms) => {
      const a = new AbortController();
      setTimeout(() => a.abort(new Error('timeout')), ms);
      return a.signal;
    });
    const c = createPhonePostClient({ token: 'tok4', postKey: KEY });
    c.start();
    await vi.advanceTimersByTimeAsync(0);
    const p = c.post('こんにちは', 'lv1');
    await vi.advanceTimersByTimeAsync(10_000);
    expect(await p).toEqual({ ok: true, queued: true });
    expect(server.kept.size).toBe(1);
    timeout.mockRestore();
  });
});
