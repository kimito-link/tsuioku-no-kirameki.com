/**
 * 【層】L0 判定層(I/O禁止・時計だけ使う)
 * 【この箱に入るもの】送った行が裏方に保存されるまで待つための控え
 * 【この箱に入らないもの】chrome.* / fetch / DOM
 * 【書けるstorageキー】なし
 *
 * saveAck.js — 過去のコメントのさかのぼりが、保存より速く次のページを取りに行くのを止める。
 *   取りに行くほうが速いと、保存しきれない行が裏方にたまり続ける。
 */

/** 裏方が作り直されて返事が来ないときも、これだけ待ったら続ける。配信8本では過去の分の保存に最大199秒かかった(PC 実測)。 */
export const SAVE_ACK_MAX_WAIT_MS = 300_000;

/** @param {number} [maxWaitMs] */
export function createSaveAck(maxWaitMs = SAVE_ACK_MAX_WAIT_MS) {
  /** @type {Array<() => void>} */
  let waiting = [];
  return {
    /** いま送る前の行が保存されるまで待つ。 @returns {Promise<void>} */
    wait() {
      return new Promise((resolve) => {
        const timer = setTimeout(resolve, maxWaitMs);
        waiting.push(() => {
          clearTimeout(timer);
          resolve();
        });
      });
    },
    /** 送る束を作るときに呼ぶ。返る関数を、保存の返事が来たら呼ぶ。 @returns {() => void} */
    take() {
      const mine = waiting;
      waiting = [];
      return () => mine.forEach((done) => done());
    }
  };
}
