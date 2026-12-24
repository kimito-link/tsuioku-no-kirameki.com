import { afterEach, describe, expect, it, vi } from 'vitest';
import { postCommentToLiveTab } from './phonePostRelay.js';

// スマホからのコメント: 同じ放送を PC で2つのタブに開いていると、1つめのタブで送信ボタンを押したあと
// 「確かめられなかった」が返ると、2つめのタブでも同じ文を送り、放送に同じコメントが2回流れていた。
// PC の「コメント送信」(requestPostCommentToOpenTab)は押したあとの失敗で送り直さない(commentPostMayHaveLanded)。
const UNCONFIRMED =
  'コメント送信を確認できませんでした。watchページを前面に出し、必要なら再読み込みしてから再試行してください。';

/** @param {(tabId: number) => unknown} answer */
function stubChrome(answer) {
  const posted = [];
  globalThis.chrome = /** @type {any} */ ({
    storage: { local: { get: async () => ({}) } },
    tabs: {
      query: async () => [
        { id: 11, url: 'https://live.nicovideo.jp/watch/lv345678901', active: true, audible: true, lastAccessed: 2 },
        { id: 22, url: 'https://live.nicovideo.jp/watch/lv345678901', active: false, audible: false, lastAccessed: 1 }
      ],
      sendMessage: vi.fn(async (tabId, msg) => {
        if (msg.type === 'NLS_PING_COMMENT_FRAME') return { score: 10 };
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

  it('コメント欄の無いフレームだった(押していない)ときは、次のタブで送る', async () => {
    const posted = stubChrome((tabId) =>
      tabId === 11 ? { ok: false, error: 'このフレームにはコメント欄がありません。' } : { ok: true }
    );
    const r = await postCommentToLiveTab('こんにちは', 'lv345678901');
    expect(posted.map((p) => p.tabId)).toEqual([11, 22]);
    expect(r).toEqual({ ok: true, error: '' });
  });
});
