/**
 * 同じ配信への storage 書き込みを、この実行環境の中で1本に並べる。
 *
 * chrome.storage には「読んだ値のままなら書く」命令が無い。取り置き(nls_swbf_staged_<lv>)は
 * 読んで足して丸ごと書くので、二つの書き手が同時に読むと、後の書き込みが先のコメントを消す。
 * タブと Service Worker は実行環境が別々なので、取り置きを書くのは Service Worker のこの1本だけにする。
 *
 * @returns {(lid: string, task: () => Promise<unknown>) => Promise<unknown>}
 */
export function createLiveWriteChain() {
  /** @type {Map<string, Promise<unknown>>} */
  const tails = new Map();
  return function enqueue(lid, task) {
    const id = String(lid || '').trim().toLowerCase();
    const prev = tails.get(id) || Promise.resolve();
    const run = prev.then(() => task(), () => task());
    const tail = run.then(() => {}, () => {}).then(() => {
      if (tails.get(id) === tail) tails.delete(id);
    });
    tails.set(id, tail);
    return run;
  };
}
