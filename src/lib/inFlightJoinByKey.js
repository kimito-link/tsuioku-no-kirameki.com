/**
 * 同じ key の非同期処理が走っている間は新しく始めず、走っている Promise に合流させる(純関数コア)。
 *
 * singleFlightByKey.js は「進行中は 1 本だけ(別 key が来たら置き換え)」なので、別 key が挟まると
 * 元の key の 2 回目が合流できない。こちらは key ごとに持つ(例: マーケ分析タブを開く処理を URL ごとに)。
 * 終わったら(reject でも)その key を外すので、次の呼び出しはまた新しく始まる。
 *
 * @module inFlightJoinByKey
 */

/**
 * @template T
 * @returns {(key: string, fn: () => Promise<T>) => Promise<T>}
 */
export function createInFlightJoinByKey() {
  /** @type {Map<string, Promise<T>>} */
  const running = new Map();
  return (key, fn) => {
    const cur = running.get(key);
    if (cur) return cur;
    const p = Promise.resolve()
      .then(fn)
      .finally(() => {
        if (running.get(key) === p) running.delete(key);
      });
    running.set(key, p);
    return p;
  };
}
