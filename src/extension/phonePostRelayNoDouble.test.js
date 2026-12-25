import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { postMessageNeverArrived, tabsSendMessageWithRetry } from '../lib/commentPostRetriable.js';
import { postCommentToLiveTab, startPhonePostRelay } from './phonePostRelay.js';

// スマホからのコメント: 同じ放送を PC で2つのタブに開いていると、1つめのタブで送信ボタンを押したあと
// 「確かめられなかった」が返ると、2つめのタブでも同じ文を送り、放送に同じコメントが2回流れていた。
// PC の「コメント送信」(requestPostCommentToOpenTab)は押したあとの失敗で送り直さない(commentPostMayHaveLanded)。
const UNCONFIRMED =
  'コメント送信を確認できませんでした。watchページを前面に出し、必要なら再読み込みしてから再試行してください。';

/**
 * @param {(tabId: number) => unknown} answer
 * @param {(tabId: number) => unknown} [ping] 省略時はどのタブも即答(score 10)
 */
function stubChrome(answer, ping = () => ({ score: 10 })) {
  const posted = [];
  globalThis.chrome = /** @type {any} */ ({
    storage: { local: { get: async () => ({}) } },
    tabs: {
      query: async () => [
        { id: 11, url: 'https://live.nicovideo.jp/watch/lv345678901', active: true, audible: true, lastAccessed: 2 },
        { id: 22, url: 'https://live.nicovideo.jp/watch/lv345678901', active: false, audible: false, lastAccessed: 1 }
      ],
      sendMessage: vi.fn(async (tabId, msg) => {
        if (msg.type === 'NLS_PING_COMMENT_FRAME') return ping(tabId);
        posted.push({ tabId, text: msg.text });
        return answer(tabId);
      })
    },
    webNavigation: { getAllFrames: async () => [{ frameId: 0 }] }
  });
  return posted;
}

afterEach(() => {
  delete (/** @type {any} */ (globalThis).chrome);
});

describe('スマホのコメントを PC の放送タブへ: 押したあとの失敗では別のタブで送り直さない', () => {
  it('★1つめのタブで押したが確かめられなかった=2つめのタブには送らない', async () => {
    const posted = stubChrome(() => ({ ok: false, error: UNCONFIRMED }));
    const r = await postCommentToLiveTab('こんにちは🎉\n2行目', 'lv345678901');
    expect(posted).toEqual([{ tabId: 11, text: 'こんにちは🎉\n2行目' }]);
    expect(r).toEqual({ ok: false, error: UNCONFIRMED });
  });

  it('★返事の前に通路が閉じた(押したあとかもしれない)=次のタブには送らない。受け手がいなかったときは送る', async () => {
    const run = async (message) => {
      const posted = stubChrome((tabId) => (tabId === 11 ? Promise.reject(new Error(message)) : { ok: true }));
      await postCommentToLiveTab('こんにちは', 'lv345678901');
      return posted.map((p) => p.tabId);
    };
    expect(await run('The message port closed before a response was received.')).toEqual([11]);
    expect(await run('Could not establish connection. Receiving end does not exist.')).toEqual([11, 22]);
  });

  it('コメント欄の無いフレームだった(押していない)ときは、次のタブで送る', async () => {
    const posted = stubChrome((tabId) =>
      tabId === 11 ? { ok: false, error: 'このフレームにはコメント欄がありません。' } : { ok: true }
    );
    const r = await postCommentToLiveTab('こんにちは', 'lv345678901');
    expect(posted.map((p) => p.tabId)).toEqual([11, 22]);
    expect(r).toEqual({ ok: true, error: '' });
  });
});

// 背景のタブは requestAnimationFrame が止まるため、content script は文字を入れたまま待ち、
// タブが前に出てから送信ボタンを押すことがある。送信係の10秒の時間切れで次のタブへ送ると、同じ文が2回流れる。
describe('スマホのコメントを PC の放送タブへ: 時間切れでも別のタブで送り直さない', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('★1つめのタブの返事が10秒を過ぎてから届く(実は送れていた)=2つめのタブには送らない', async () => {
    vi.useFakeTimers();
    const posted = stubChrome((tabId) =>
      tabId === 11 ? new Promise((resolve) => setTimeout(() => resolve({ ok: true }), 15_000)) : { ok: true }
    );
    const pending = postCommentToLiveTab('おつかれさま', 'lv345678901');
    await vi.advanceTimersByTimeAsync(20_000);
    const r = await pending;
    expect(posted.map((p) => p.tabId)).toEqual([11]);
    // スマホには今までどおり「届かなかった」を返す(放送に流れていれば ✓✓ に変わる)
    expect(r).toEqual({ ok: false, error: 'timeout' });
  });

  it('1つめのタブに送信係がいない(届かなかった)ときは、次のタブで送る', async () => {
    const posted = stubChrome((tabId) => {
      if (tabId === 11) throw new Error('Could not establish connection. Receiving end does not exist.');
      return { ok: true };
    });
    const r = await postCommentToLiveTab('こんにちは', 'lv345678901');
    expect(posted.map((p) => p.tabId)).toEqual([11, 22]);
    expect(r).toEqual({ ok: true, error: '' });
  });
});

// 固まったタブ(背景で凍結・重くて返事できない)はコメント欄の問い合わせにも返事をしない。
// 問い合わせに時間の上限が無いと、送信係はそこで止まったまま=スマホのコメントは流れず、あとのコメントも全部止まる。
// 問い合わせに答えない=そのタブにはコメント欄が無い扱い(まだ何も送っていないので、次のタブで送っても2回流れない)。
describe('スマホのコメントを PC の放送タブへ: 固まったタブで止まらない', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  const neverAnswers = () => new Promise(() => {});

  it('★1つめのタブが問い合わせに答えない=そのタブには送らず、2つめのタブで送る', async () => {
    vi.useFakeTimers();
    const posted = stubChrome(() => ({ ok: true }), (tabId) => (tabId === 11 ? neverAnswers() : { score: 10 }));
    let settled = false;
    const pending = postCommentToLiveTab('わこつ', 'lv345678901').then((r) => {
      settled = true;
      return r;
    });
    await vi.advanceTimersByTimeAsync(60_000);
    expect(settled).toBe(true);
    expect(posted).toEqual([{ tabId: 22, text: 'わこつ' }]);
    expect(await pending).toEqual({ ok: true, error: '' });
  });

  it('★固まったタブがあっても、預かった2件とも投稿して結果を返す(あとのコメントが止まらない)', async () => {
    vi.useFakeTimers();
    const posted = stubChrome(() => ({ ok: true }), (tabId) => (tabId === 11 ? neverAnswers() : { score: 10 }));
    const acks = [];
    const fetchImpl = vi.fn(async (url, init) => {
      if (String(url).endsWith('?action=pull')) {
        return {
          ok: true,
          json: async () => ({
            ok: true,
            active: false,
            items: [
              { id: 'phone0001', text: '1件目', lv: 'lv345678901', at: Date.now() },
              { id: 'phone0002', text: '2件目', lv: 'lv345678901', at: Date.now() }
            ]
          })
        };
      }
      acks.push(JSON.parse(init.body));
      return { ok: true, json: async () => ({ ok: true }) };
    });
    const relay = startPhonePostRelay({
      getCreds: () => ({ mode: 'device', viewToken: 'tok12345', appOrigin: 'https://app.example', headers: {} }),
      isOptedIn: () => true,
      readPostKey: async () => 'k'.repeat(43),
      fetchImpl,
      setTimer: () => {}
    });
    let settled = false;
    void relay.tickNow().then(() => {
      settled = true;
    });
    await vi.advanceTimersByTimeAsync(120_000);
    expect(settled).toBe(true);
    expect(posted.map((p) => p.text)).toEqual(['1件目', '2件目']);
    expect(acks).toEqual([
      { id: 'phone0001', state: 'sent' },
      { id: 'phone0002', state: 'sent' }
    ]);
  });

  it('どのタブも問い合わせに答えない=どこにも送らず「届かなかった」を返す(固まったまま待たない)', async () => {
    vi.useFakeTimers();
    const posted = stubChrome(() => ({ ok: true }), neverAnswers);
    let settled = false;
    const pending = postCommentToLiveTab('わこつ', 'lv345678901').then((r) => {
      settled = true;
      return r;
    });
    await vi.advanceTimersByTimeAsync(60_000);
    expect(settled).toBe(true);
    expect(posted).toEqual([]);
    expect((await pending).ok).toBe(false);
  });
});

describe('横の欄からページへの送り直し', () => {
  const failing = (/** @type {string} */ message) => {
    const sendMessage = vi.fn(async () => { throw new Error(message); });
    globalThis.chrome = /** @type {any} */ ({ tabs: { sendMessage } });
    return sendMessage;
  };

  it('★コメントの送信は、受け手が押したかもしれない失敗では送り直さない', async () => {
    const calls = failing('The message port closed before a response was received.');
    await expect(tabsSendMessageWithRetry(1, {}, { maxAttempts: 3, delayMs: 0, retryIf: postMessageNeverArrived, tabsSendMessageWithRetry })).rejects.toThrow(/port closed/);
    expect(calls).toHaveBeenCalledTimes(1);
  });
  it('受け手がまだいない失敗では送り直す', async () => {
    const calls = failing('Could not establish connection. Receiving end does not exist.');
    await expect(tabsSendMessageWithRetry(1, {}, { maxAttempts: 3, delayMs: 0, retryIf: postMessageNeverArrived })).rejects.toThrow();
    expect(calls).toHaveBeenCalledTimes(3);
  });
  it('コメントの送信の口がこの条件を渡している', () => {
    expect(readFileSync(new URL('./popup-entry.js', import.meta.url), 'utf8')).toContain('retryIf: postMessageNeverArrived');
  });
});
