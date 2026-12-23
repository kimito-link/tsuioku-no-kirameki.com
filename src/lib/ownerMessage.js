// ownerMessage.js — 「書き手は裏方1人」の控えへ、画面から頼みを送る共通の送り方。
//   すぐ失敗したときだけ間をあけて送り直す(同じ頼みを2回当てても結果が同じ作りにしておくこと)。
//   返事が来ないときは timeoutMs であきらめる。裏方が pending(同意前など)と答えたら送り直さない。
// @layer L1 — 渡された sendMessage を呼ぶだけ

/** 裏方が起き直している途中などで受け取れなかったとき、送り直すまでの間(ms)。 */
export const OWNER_RETRY_DELAYS_MS = Object.freeze([250, 1000]);

/** 裏方が返事をしないとき、あきらめるまでの時間(ms)。 */
export const OWNER_TIMEOUT_MS = 5000;

/**
 * 投げない。
 * @template {{ type: string }} M
 * @param {(msg: M) => Promise<unknown> | unknown} sendMessage
 * @param {M} msg
 * @param {readonly number[]} [retryDelaysMs]
 * @param {number} [timeoutMs]
 * @returns {Promise<boolean>} 裏方が受け取ったら true
 */
export async function sendToOwner(sendMessage, msg, retryDelaysMs = OWNER_RETRY_DELAYS_MS, timeoutMs = OWNER_TIMEOUT_MS) {
  for (let attempt = 0; ; attempt += 1) {
    /** @type {ReturnType<typeof setTimeout> | undefined} */
    let timer;
    try {
      const res = await Promise.race([
        Promise.resolve().then(() => sendMessage(msg)),
        new Promise((resolve) => { timer = setTimeout(() => resolve(null), timeoutMs); }),
      ]);
      const r = res && typeof res === 'object' ? /** @type {{ ok?: unknown, pending?: unknown }} */ (res) : null;
      if (r?.ok) return true;
      if (r?.pending) return false;
    } catch {
      /* 裏方の起き直し・更新直後 */
    } finally {
      clearTimeout(timer);
    }
    if (attempt >= retryDelaysMs.length) return false;
    await new Promise((resolve) => setTimeout(resolve, retryDelaysMs[attempt]));
  }
}
