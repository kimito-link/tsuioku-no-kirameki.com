/**
 * 【層】L2 送信層
 * 【この箱に入るもの】読み取ったコメントの束を裏方へ渡し、保存できたと返事が来るまで送り直す
 * 【この箱に入らないもの】コメントの読み取り・保存そのもの・DOM
 * 【書けるstorageキー】なし
 *
 * sendChatItems.js — ページ側は「もう読んだ」印を先に付けるので、裏方が起き直した・保存に失敗した束を
 *   そのまま捨てると、そのコメントは二度と記録されない。同じ id の行は保存側で1件になるので、送り直しても増えない。
 */

/** 送り直すまでの間(ms)。保存が詰まっているときに追い打ちしないよう、だんだん空ける。 */
export const CHAT_ITEMS_RETRY_MS = [2_000, 10_000, 30_000];

/**
 * @param {{ videoId: string, chatFilterLabel: string, items: any[], claimActive?: boolean }} payload
 * @param {{ onDone?: () => void, onGone?: () => void }} [on] onDone: 保存できた(またはあきらめた)。onGone: 拡張が入れ替わって話せない
 */
export function sendChatItems(payload, { onDone = () => {}, onGone = () => {} } = {}) {
  let tries = 0;
  const attempt = () => {
    try {
      if (!chrome.runtime?.id) {
        onGone();
        return onDone();
      }
      chrome.runtime.sendMessage({ type: 'YT_CHAT_ITEMS', payload }, (/** @type {any} */ res) => {
        void chrome.runtime.lastError;
        const wait = CHAT_ITEMS_RETRY_MS[tries++];
        if (res?.ok === true || !payload.items.length || wait === undefined) return onDone();
        setTimeout(attempt, wait);
      });
    } catch {
      onDone(); // 拡張が入れ替わった直後
    }
  };
  attempt();
}
