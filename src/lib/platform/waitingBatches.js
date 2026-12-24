/**
 * 顔を聞いている間、手元に持っているコメントの束の台帳(Twitch・Kick)。
 *
 * 初めて書いた人の顔は少し待ってから記録へ送る。待っている間にタブを閉じると、
 * その束はページごと消えて記録に残らなかった(#1094)。離れるときは sendAllNow で顔なしのまま送る。
 *
 * @template T
 * @param {(batch: T) => void} send 束を記録へ送る。待たずにその場で送り終える関数
 */
export function createWaitingBatches(send) {
  /** @type {Set<T>} */
  const waiting = new Set();
  /** 1つの束は1回だけ送る @param {T} batch */
  const sendOnce = (batch) => {
    if (waiting.delete(batch)) send(batch);
  };
  return {
    /** wait が終わったら(失敗しても)送る @param {T} batch @param {Promise<unknown>} wait */
    async sendAfter(batch, wait) {
      waiting.add(batch);
      try {
        await wait;
      } catch {
        /* 顔が取れなくてもコメントは送る */
      }
      sendOnce(batch);
    },
    /** 待っている束を、書かれた順に全部いま送る */
    sendAllNow() {
      for (const batch of [...waiting]) sendOnce(batch);
    },
  };
}
