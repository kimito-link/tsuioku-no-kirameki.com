import { createChatItemsResend } from '../../src/lib/platform/chatItemsResend.js';
import { createChatPendingSession } from './chatPendingSession.js';

/**
 * コメントの束(YT_CHAT_ITEMS)を記録係へ送る口(YouTube・Twitch・Kick・TikTok・SHOWROOM・ツイキャス・ふわっち・ミクチャ・ABEMA の読み取り役の共通部品)。
 *   裏方が ok:true を返すまで束を手元に持ち、届かなかった・書けなかったときは送り直す(chatItemsResend.js)。
 *   裏方が作り直されている最中は、返事の代わりに lastError が立つ・約束が拒まれる・その場で投げる。どれも「届かなかった」として扱う。
 *   手元の控えはタブの sessionStorage にも置き、拡張の入れ替えでタブが読み込み直されたら、同じ配信の最初の束の先頭に足して送る(chatPendingSession.js)。
 * @param {{ onGone?: () => void, sessionStorage?: Storage | null }} [opts] onGone: 拡張が入れ替わって話せないと分かったとき
 */
export function createChatItemsSender(opts = {}) {
  /** @type {ReturnType<typeof createChatPendingSession> | null} */
  let session = null;
  const resend = createChatItemsResend(
    (payload, done) => {
      try {
        if (!chrome?.runtime?.id) {
          if (typeof opts.onGone === 'function') opts.onGone();
          done(undefined);
          return;
        }
        const p = /** @type {any} */ (chrome.runtime.sendMessage)({ type: 'YT_CHAT_ITEMS', payload }, (/** @type {any} */ res) => {
          const failed = Boolean(chrome.runtime.lastError);
          done(failed ? undefined : res);
        });
        if (p && typeof p.then === 'function') p.then(done, () => done(undefined));
      } catch {
        done(undefined); // 拡張が入れ替わった直後
      }
    },
    { onPendingChange: () => session?.schedule() }
  );
  const pendingSession = createChatPendingSession(resend, { storage: opts.sessionStorage });
  session = pendingSession;
  try {
    const w = /** @type {any} */ (globalThis).window || globalThis;
    w.addEventListener?.('pagehide', () => pendingSession.flush());
  } catch {
    /* 離れるときに置けなくても、変わってから少し後には置いている */
  }
  return {
    ...resend,
    /**
     * @param {import('../../src/lib/platform/chatItemsResend.js').ChatItemsPayload} payload
     * @param {(res: unknown) => void} [onDone]
     */
    send(payload, onDone) {
      const back = pendingSession.restore(String(payload?.videoId || ''));
      const items = Array.isArray(payload?.items) ? payload.items : [];
      resend.send(back.length ? { ...payload, items: back.concat(items) } : payload, onDone);
    }
  };
}
