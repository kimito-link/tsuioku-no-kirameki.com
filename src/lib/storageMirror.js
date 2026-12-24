/**
 * 【層】L0 判定層(純粋関数・I/O禁止)
 * 【この箱に入るもの】storage の小さい設定を手元に控え、変化の知らせで直す決まり
 * 【この箱に入らないもの】chrome.*(読み取りは呼び出し側が渡す)・大きい値(コメントの記録・顔の一覧)
 * 【書けるstorageキー】なし
 *
 * storageMirror.js — コメントの保存は IndexedDB に書くだけなのに、束ごとに chrome.storage の設定を読み直していた。
 *   配信を7本開くと service worker の chrome.storage が返ってこなくなり、保存の列がその待ちで止まった
 *   (2026-12-25 PC 実測・配信のページを全部閉じても戻らない)。
 *   最初の1回だけ読み、あとは変化の知らせで直す。最初の1回も返ってこなければ、待つのをやめて先へ進む。
 */

/** 最初の読み取りを待つ上限。過ぎたら分からないまま(既定の値で)先へ進む。 */
export const STORAGE_MIRROR_WAIT_MS = 3000;

/**
 * 返ってこないかもしれない約束を、決めた時間だけ待つ。失敗も時間切れも undefined。
 * @template T
 * @param {Promise<T>} work
 * @param {number} ms
 * @returns {Promise<T | undefined>}
 */
export function waitAtMost(work, ms) {
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(undefined), ms);
    work.then(
      (v) => { clearTimeout(timer); resolve(v); },
      () => { clearTimeout(timer); resolve(undefined); },
    );
  });
}

/**
 * @param {string[]} keys
 * @param {(keys: string[]) => Promise<Record<string, any> | undefined>} read chrome.storage.local.get
 * @param {number} [waitMs]
 */
export function createStorageMirror(keys, read, waitMs = STORAGE_MIRROR_WAIT_MS) {
  /** @type {Record<string, any>} */
  const bag = {};
  /** 知らせで届いたキー。後から返ってきた古い読み取りで戻さない @type {Set<string>} */
  const told = new Set();
  /** @type {Promise<void> | null} */
  let reading = null;
  let loaded = false;
  let gaveUp = false;
  const load = () => {
    reading = read(keys).then(
      (got) => {
        for (const k of keys) if (!told.has(k) && got && k in got) bag[k] = got[k];
        loaded = true;
      },
      () => {
        reading = null; // 次に聞かれたときに読み直す
      },
    );
    return reading;
  };
  return {
    /** いま分かっている値。まだ読めていないキーは入っていない。 @returns {Promise<Record<string, any>>} */
    async get() {
      if (loaded) return bag;
      const work = reading || load();
      if (!gaveUp) {
        await waitAtMost(work, waitMs);
        if (!loaded && reading) gaveUp = true; // 返ってこない。次からは待たない(返ってきたら使う)
      }
      return bag;
    },
    /** chrome.storage.onChanged の中身を渡す。 @param {Record<string, { newValue?: any }> | undefined} changes */
    apply(changes) {
      for (const k of keys) {
        if (!changes || !Object.prototype.hasOwnProperty.call(changes, k)) continue;
        told.add(k);
        if (changes[k].newValue === undefined) delete bag[k];
        else bag[k] = changes[k].newValue;
      }
    },
  };
}
