import { STORAGE_OP_TIMED_OUT, runStorageOpWithTimeout, startStorageOpWithTimeout } from './storageOpTimeout.js';
import { appendGiftEventsArchive, giftEventsArchiveKeyForEventsKey } from './giftEventsArchive.js';
import { appendGiftUsersArchive, giftUsersArchiveKeyForUsersKey } from './giftUsersArchive.js';
import { isContextInvalidatedError } from './reportSilentError.js';

/** あふれた分の置き場: 鍵ごとに置き場の鍵と足し方(個別ギフト 500 件・送り主一覧 2,000 人)。 */
const ARCHIVES = [
  { keyFor: giftEventsArchiveKeyForEventsKey, append: appendGiftEventsArchive },
  { keyFor: giftUsersArchiveKeyForUsersKey, append: appendGiftUsersArchive }
];

/** 読み込みが timeout したときに読み直すまでの待ち(ms)。長さ = 読み直す回数。 */
export const GIFT_READ_RETRY_DELAYS_MS = Object.freeze([1000, 3000]);

/** 書けなかったギフトを、次のギフトを待たずに書き直すまでの待ち(ms)。最後の値で書けるまで繰り返す。 */
export const GIFT_UNWRITTEN_RETRY_DELAYS_MS = Object.freeze([5000, 15000, 60000]);

/**
 * ギフトの storage 更新(get→merge→set)を有界化する共通ヘルパー(content-entry から移設)。
 *
 * v0.1.786 の真因: ギフトの read-modify-write は3経路(コメント由来 nls_gift_events / NDGR
 *   nls_gift_events / NDGR nls_gift_users)とも生の chrome.storage.local.get/set で、共有 storage が
 *   stall すると await が永久 pending 化してスロットを握り続け、記録 persist / 会場 / status を巻き込んで
 *   止めていた。get と set の両方を runStorageOpWithTimeout で有界化し、timeout したら静かに諦める
 *   (ギフトは記録本体より優先度が低い・次のギフトで再試行される)。
 *
 * 2026-12-16: 読み込み(get)の timeout だけは諦めずに読み直す。get が間に合わなければ merge も set も
 *   していない=そのギフトはどこにも書かれていない。「次のギフトで再試行される」は誤りで、次のギフトは
 *   自分の分しか足さないので、詰まった数秒に届いたギフトが記録から跡形もなく消えていた。
 *   読み直しは readRetryDelaysMs の回数だけ(既定 2 回)。それでも読めなければ onError に知らせる
 *   (ポップアップの「保存に失敗しました」に出る)。set の timeout は従来どおり静かに諦める
 *   (chrome.storage の set は timeout しても取り消されず、たいてい後で書かれる。やり直すと二重になり得る)。
 *
 * 同じキーへの更新は1本の Promise 列で順番に流す: NDGR の構造化ギフトとコメント本文のギフトは同じ
 *   nls_gift_events_<lv> を更新し、コメント1バッチに複数ギフトがあるとその数だけ同時に走る。順番が
 *   無いと全員が同じ古い配列を読み、最後に set した1件以外が上書きで消えていた。前の更新が timeout・
 *   失敗しても列は止めない(各段は有界化済みなので列が永久に詰まることもない)。
 *
 * 2026-12-16: 個別ギフト(nls_gift_events_<lv>)の 500 件からあふれた古い分(mergeFn の overflow)は、
 *   置き場(nls_giftev_old_<lv>・giftEventsArchive.js)へ移して同じ set で書く(以前は黙って捨てていた)。
 *   置き場が読めなければ新しい側を削らずに書く(次にあふれたとき、まとめて移す)。
 *   送り主一覧(nls_gift_users_<lv>)の 2,000 人からあふれた古い人も同じく置き場(nls_giftusr_old_<lv>・
 *   giftUsersArchive.js)へ移す。
 *
 * 2026-12-24: 書き込みが失敗した(容量切れ「Resource::kQuotaBytes quota exceeded」等で set が断られた・読み込みが
 *   時間切れのまま)ギフトは、以前は onError に知らせるだけで二度と書かなかった(NDGR は同じ番号を二度送らない=
 *   失敗している間のギフトは跡形もなく消えた)。断られた set は何も書いていないので、その更新(mergeFn)をキーごとに
 *   覚えておき、次にそのキーを書くときに先に足し直す。次のギフトが来なくても unwrittenRetryDelaysMs の間隔で
 *   書き直す(書けるまで・捨てない)。足し直しは appendGiftEvents / mergeGiftUsers を通すので、番号(messageId)・
 *   通知の回(noticeKey)・送り主の鍵で二重にならない。set の timeout は持ち越さない(後で書かれ得る・上の理由)。
 *
 * @param {{
 *   get: (key: string) => Promise<Record<string, unknown>>,
 *   set: (items: Record<string, unknown>) => Promise<void>,
 *   timeoutMs: number,
 *   readRetryDelaysMs?: number[],
 *   unwrittenRetryDelaysMs?: number[]
 * }} deps
 * @returns {(storageKey: string, mergeFn: (existing: any[]) => { next: any[], storageTouched: boolean, overflow?: any[] }, onError?: (err: unknown) => void) => Promise<void>}
 */
export function createGiftStorageRmw(deps) {
  /** @type {Map<string, Promise<void>>} キーごとの列の末尾 */
  const tails = new Map();
  const retryDelays = Array.isArray(deps.readRetryDelaysMs) ? deps.readRetryDelaysMs : GIFT_READ_RETRY_DELAYS_MS;
  const unwrittenDelays = Array.isArray(deps.unwrittenRetryDelaysMs) && deps.unwrittenRetryDelaysMs.length
    ? deps.unwrittenRetryDelaysMs
    : GIFT_UNWRITTEN_RETRY_DELAYS_MS;
  /** @type {Map<string, { steps: Array<(existing: any[]) => any>, onError?: (err: unknown) => void, attempt: number, timer: any }>} キーごとの書けなかった更新 */
  const unwritten = new Map();
  /** @type {Map<string, Map<Promise<unknown>, Record<string, unknown>>>} キーごとに、時間切れになったがあとで書かれるかもしれない書き込みと、その書き込みの中身 */
  const pendingLateWrites = new Map();
  let stepSeq = 0;

  /** 更新に届いた順の番号を付ける(遅れて失敗した分を、覚えている分と正しい順に並べる) */
  const seqOf = (/** @type {any} */ step) => (typeof step?.tnkcSeq === 'number' ? step.tnkcSeq : 0);
  const bySeq = (/** @type {any[]} */ a, /** @type {any[]} */ b) =>
    [...a.map((step) => ({ step, seq: seqOf(step) })), ...b.map((step) => ({ step, seq: seqOf(step) }))]
      .sort((x, y) => x.seq - y.seq)
      .map((x) => x.step);

  /**
   * 同じキーで、時間切れのまま終わっていない書き込みがあれば、終わるまで待つ(上限つき)。
   * 終わらないうちに読むと、その書き込みが持っている古い配列のまま次を書くことになり、
   * あとでその書き込みが着くと、間に書いた分が上書きで消える。
   * @param {string} storageKey @returns {Promise<boolean>} 全部終わっていれば true
   */
  const sameStored = (a, b) => {
    try {
      return JSON.stringify(a) === JSON.stringify(b);
    } catch {
      return false;
    }
  };

  /**
   * 時間切れの書き込みが、返事をしないまま実際には書けていたかを、保存先を読んで確かめる。
   * 書けていた書き込みはもう終わったものとして外す(返事が永久に来なくても、次の書き込みを見送らない)。
   */
  const dropLandedLateWrites = async (storageKey) => {
    const map = pendingLateWrites.get(storageKey);
    if (!map || !map.size) return;
    let bag;
    try {
      bag = await runStorageOpWithTimeout(() => deps.get(storageKey), deps.timeoutMs);
    } catch {
      return;
    }
    for (const [op, items] of [...map]) {
      const landed = Object.keys(items).every((k) => sameStored(bag?.[k], items[k]));
      if (landed) map.delete(op);
    }
    if (!map.size && pendingLateWrites.get(storageKey) === map) pendingLateWrites.delete(storageKey);
  };

  const waitPendingLateWrites = async (storageKey) => {
    const set = pendingLateWrites.get(storageKey);
    if (!set || !set.size) return true;
    const all = Promise.allSettled([...set.keys()]);
    try {
      await runStorageOpWithTimeout(() => all, deps.timeoutMs);
      return true;
    } catch (err) {
      if (err === STORAGE_OP_TIMED_OUT) return false;
      return true;
    }
  };

  /** @param {string} storageKey @returns {Promise<Record<string, unknown>>} */
  const readWithRetry = async (storageKey) => {
    for (let attempt = 0; ; attempt += 1) {
      try {
        return await runStorageOpWithTimeout(() => deps.get(storageKey), deps.timeoutMs);
      } catch (err) {
        if (err !== STORAGE_OP_TIMED_OUT) throw err;
        if (attempt >= retryDelays.length) {
          throw new Error(`ギフトの記録を読み込めず保存できませんでした(${attempt + 1}回とも時間切れ)`);
        }
        const wait = Math.max(0, Number(retryDelays[attempt]) || 0);
        await new Promise((r) => setTimeout(r, wait));
      }
    }
  };

  /**
   * あふれた分を置き場へ足した書き込みを作る。置き場が読めなければ新しい側を削らない(捨てない)。
   * @param {string} storageKey @param {any[]} next @param {any[]|undefined} overflow
   * @returns {Promise<Record<string, unknown>>}
   */
  const withArchive = async (storageKey, next, overflow) => {
    if (!Array.isArray(overflow) || !overflow.length) return { [storageKey]: next };
    const archive = ARCHIVES.find((a) => a.keyFor(storageKey));
    if (!archive) return { [storageKey]: overflow.concat(next) };
    const archiveKey = archive.keyFor(storageKey);
    try {
      const bag = await readWithRetry(archiveKey);
      return { [storageKey]: next, [archiveKey]: archive.append(bag?.[archiveKey], overflow) };
    } catch {
      return { [storageKey]: overflow.concat(next) };
    }
  };

  /**
   * 書けなかった更新を覚え、次のギフトを待たずに書き直す予約をする(同じキーの更新は1本の列なので、覚えている分は runOnce の始めに必ず取り出し済み)。
   * @param {string} storageKey @param {Array<(existing: any[]) => any>} steps @param {((err: unknown) => void)|undefined} onError
   * @param {number} attempt @param {unknown} err
   */
  const keepUnwritten = (storageKey, steps, onError, attempt, err) => {
    if (!steps.length) return;
    const entry = { steps, onError, attempt, timer: /** @type {any} */ (null) };
    unwritten.set(storageKey, entry);
    // 拡張が入れ替わった古いタブでは何度やっても書けない(覚えておくだけで書き直しは予約しない)
    if (isContextInvalidatedError(err)) return;
    const wait = Math.max(0, Number(unwrittenDelays[Math.min(attempt, unwrittenDelays.length - 1)]) || 0);
    entry.timer = setTimeout(() => {
      entry.timer = null;
      if (unwritten.get(storageKey) === entry) void giftStorageRmw(storageKey, null, undefined);
    }, wait);
  };

  /**
   * 覚えていた更新と今回の更新を、読んだ配列へ順に足す。あふれた分は順につなぐ。
   * @param {any[]} existing @param {Array<(existing: any[]) => any>} steps @param {(err: unknown) => void} report
   * @returns {{ next: any[], storageTouched: boolean, overflow?: any[] }}
   */
  const applySteps = (existing, steps, report) => {
    let next = existing;
    let storageTouched = false;
    /** @type {any[]} */
    let overflow = [];
    for (const step of steps) {
      try {
        const r = step(next);
        next = r.next;
        if (r.storageTouched) storageTouched = true;
        if (Array.isArray(r.overflow) && r.overflow.length) overflow = overflow.concat(r.overflow);
      } catch (err) {
        report(err);
      }
    }
    return overflow.length ? { next, storageTouched, overflow } : { next, storageTouched };
  };

  /** @type {(storageKey: string, mergeFn: ((existing: any[]) => { next: any[], storageTouched: boolean, overflow?: any[] }) | null, onError?: (err: unknown) => void) => Promise<void>} */
  const runOnce = async (storageKey, mergeFn, onError) => {
    const held = unwritten.get(storageKey);
    unwritten.delete(storageKey);
    if (held?.timer) clearTimeout(held.timer);
    if (mergeFn && typeof (/** @type {any} */ (mergeFn)).tnkcSeq !== 'number') {
      stepSeq += 1;
      /** @type {any} */ (mergeFn).tnkcSeq = stepSeq;
    }
    const steps = (held ? held.steps : []).concat(mergeFn ? [mergeFn] : []);
    const report = typeof onError === 'function' ? onError : held?.onError;
    if (!steps.length) return;
    try {
      let pendingDone = await waitPendingLateWrites(storageKey);
      if (!pendingDone) {
        await dropLandedLateWrites(storageKey);
        const left = pendingLateWrites.get(storageKey);
        pendingDone = !left || !left.size;
      }
      if (!pendingDone) {
        // 前の書き込みがまだ終わっていない。いま書くと、あとで着いた前の書き込みに上書きされ得るので、覚えてあとで書く。
        //   待つのは上限つき。呼び出しと書き込みの列はここで戻る。前の書き込みが終われば(書けた・断られた・返事をしないまま書けていた)、書き直しで一緒に書く
        keepUnwritten(storageKey, steps, report, held ? held.attempt + 1 : 0, new Error('前の書き込みがまだ終わっていません'));
        return;
      }
      const bag = await readWithRetry(storageKey);
      const existing = Array.isArray(bag?.[storageKey]) ? bag[storageKey] : [];
      const { next, storageTouched, overflow } = applySteps(/** @type {any[]} */ (existing), steps, (err) => {
        if (typeof report === 'function') report(err);
      });
      if (!storageTouched) return;
      const items = await withArchive(storageKey, next, overflow);
      const writing = startStorageOpWithTimeout(() => deps.set(items), deps.timeoutMs);
      try {
        await writing.race;
      } catch (err) {
        if (err !== STORAGE_OP_TIMED_OUT) throw err;
        // 時間切れの時点では、あとで書かれるかもしれないので何もしない(従来どおり)。
        //   ただし、あとで断られた(容量切れ等)と分かったら何も書かれていないので、覚えておいて書き直す。
        const lateSet = pendingLateWrites.get(storageKey) ?? new Map();
        lateSet.set(writing.op, items);
        pendingLateWrites.set(storageKey, lateSet);
        const forgetLate = () => {
          lateSet.delete(writing.op);
          if (!lateSet.size && pendingLateWrites.get(storageKey) === lateSet) pendingLateWrites.delete(storageKey);
        };
        writing.op.then(forgetLate, forgetLate);
        writing.op.then(
          () => {},
          (lateErr) => {
            if (lateErr === STORAGE_OP_TIMED_OUT) return;
            const again = (tails.get(storageKey) ?? Promise.resolve()).catch(() => {}).then(() => {
              if (unwritten.has(storageKey)) {
                // もう覚えている更新がある=その書き直しが、この分も読んだ配列へ足し直す。届いた順に並べる
                const heldNow = unwritten.get(storageKey);
                heldNow.steps = bySeq(steps, heldNow.steps);
                if (typeof report === 'function') report(lateErr);
                return;
              }
              keepUnwritten(storageKey, steps, report, 0, lateErr);
              if (typeof report === 'function') report(lateErr);
            });
            tails.set(storageKey, again);
            void again.finally(() => {
              if (tails.get(storageKey) === again) tails.delete(storageKey);
            }).catch(() => {});
          }
        );
        return;
      }
    } catch (err) {
      if (err === STORAGE_OP_TIMED_OUT) return;
      // 読めなかった・断られた=何も書いていない。消さずに覚えておき、次に書けたときに書く。
      keepUnwritten(storageKey, steps, report, held ? held.attempt + 1 : 0, err);
      if (typeof report === 'function') report(err);
    }
  };

  /** @type {(storageKey: string, mergeFn: ((existing: any[]) => { next: any[], storageTouched: boolean, overflow?: any[] }) | null, onError?: (err: unknown) => void) => Promise<void>} */
  const giftStorageRmw = (storageKey, mergeFn, onError) => {
    const prev = tails.get(storageKey) ?? Promise.resolve();
    const run = prev.catch(() => {}).then(() => runOnce(storageKey, mergeFn, onError));
    tails.set(storageKey, run);
    void run
      .finally(() => {
        if (tails.get(storageKey) === run) tails.delete(storageKey);
      })
      .catch(() => {});
    return run;
  };

  return /** @type {(storageKey: string, mergeFn: (existing: any[]) => { next: any[], storageTouched: boolean, overflow?: any[] }, onError?: (err: unknown) => void) => Promise<void>} */ (giftStorageRmw);
}
