// ownCommentEcho.js — 自分が送ったコメントを、サービスが受信に返す場合も返さない場合も1件だけ記録するための照合。
//   TikTok は送った本人の接続へコメントを返さず、ページが自分で画面に足している(2026-12-23 本物のページの JS で確認)。
//   返ってくる場合に備え、同じ人・同じ文を windowMs のあいだ1対1で突き合わせる。
// @layer L0 — 純粋計算

/** @param {{ windowMs?: number }} [opts] */
export function createOwnCommentEcho({ windowMs = 15_000 } = {}) {
  /** @type {{ key: string, at: number }[]} 自分で足したが、受信ではまだ見ていない分 */
  let added = [];
  /** @type {{ key: string, at: number }[]} 受信で見た分 */
  let received = [];
  const keyOf = (/** @type {string} */ who, /** @type {string} */ text) => `${who}\n${text}`;
  /** @param {{ key: string, at: number }[]} list @param {string} key */
  const take = (list, key) => {
    const i = list.findIndex((x) => x.key === key);
    if (i < 0) return false;
    list.splice(i, 1);
    return true;
  };
  const prune = (/** @type {number} */ now) => {
    added = added.filter((x) => now - x.at <= windowMs);
    received = received.filter((x) => now - x.at <= windowMs);
  };
  return {
    /**
     * 受信したコメント。もう自分で足した分なら true(記録しない)。
     * @param {string} who @param {string} text @param {number} now
     */
    isEcho(who, text, now) {
      prune(now);
      const key = keyOf(who, text);
      if (take(added, key)) return true;
      received.push({ key, at: now });
      return false;
    },
    /**
     * 送信が受け付けられたコメント。まだ受信で来ていなければ true(記録に足す)。
     * @param {string} who @param {string} text @param {number} now
     */
    shouldAdd(who, text, now) {
      prune(now);
      const key = keyOf(who, text);
      if (take(received, key)) return false;
      added.push({ key, at: now });
      return true;
    },
  };
}
