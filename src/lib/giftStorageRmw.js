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
  /**
   * 時間切れのまま決着していない書き込み。token は、その書き込みと同じ set に入れた印。
   * 印が保存先にあれば、返事が無くてもその書き込みは着いている。
   * @type {Map<string, Array<{ token: string, steps: Array<(existing: any[]) => any>, report?: (err: unknown) => void, settled: boolean, failed: boolean }>>}
   */
  const pendingLateWrites = new Map();
  /** @type {Map<string, Array<{ seq: number, step: (existing: any[]) => any }>>} まだ保存先に残ると確かめきれていない更新 */
  const journals = new Map();
  /** @type {Map<string, string>} このキーで最後に出した書き込みの印 */
  const latestToken = new Map();
  /** @type {Set<string>} 前の書き込みの終わりを待ちきれないと、一度だけ知らせたキー */
  const stallNotified = new Set();
  /** @type {Map<string, any>} 決着しない書き込みのあと、印を見に行く予約 */
  const watchTimers = new Map();
  let stepSeq = 0;
  let tokenSeq = 0;

  const tokenKeyFor = (storageKey) => `nls_gift_wtoken_${storageKey}`;

  const journalOf = (storageKey) => {
    const list = journals.get(storageKey);
    if (list) return list;
    const created = [];
    journals.set(storageKey, created);
    return created;
  };

  const pendingOf = (storageKey) => pendingLateWrites.get(storageKey) || [];

  const unsettledPending = (storageKey) => pendingOf(storageKey).filter((w) => !w.settled);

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

  const readToken = async (storageKey) => {
    const key = tokenKeyFor(storageKey);
    const bag = await readWithRetry(key);
    const token = bag?.[key];
    return typeof token === 'string' ? token : '';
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

  const scheduleRetry = (storageKey, attempt, err) => {
    const entry = unwritten.get(storageKey);
    if (!entry) return;
    if (entry.timer) clearTimeout(entry.timer);
    if (isContextInvalidatedError(err)) return;
    const wait = Math.max(0, Number(unwrittenDelays[Math.min(attempt, unwrittenDelays.length - 1)]) || 0);
    entry.timer = setTimeout(() => {
      entry.timer = null;
      if (unwritten.get(storageKey) === entry) void giftStorageRmw(storageKey, null, undefined);
    }, wait);
  };

  /**
   * 書けなかった更新を覚え、次のギフトを待たずに書き直す予約をする。
   */
  const keepUnwritten = (storageKey, steps, onError, attempt, err) => {
    if (!steps.length) return;
    const prev = unwritten.get(storageKey);
    const entry = { steps, onError: onError || prev?.onError, attempt, timer: /** @type {any} */ (null) };
    unwritten.set(storageKey, entry);
    scheduleRetry(storageKey, attempt, err);
  };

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

  const waitUnsettled = async (storageKey) => {
    const pending = unsettledPending(storageKey);
    if (!pending.length) return true;
    const all = Promise.allSettled(pending.map((w) => w.op));
    try {
      await runStorageOpWithTimeout(() => all, deps.timeoutMs);
      return unsettledPending(storageKey).length === 0;
    } catch (err) {
      if (err === STORAGE_OP_TIMED_OUT) return false;
      return true;
    }
  };

  const scheduleWatch = (storageKey) => {
    if (watchTimers.has(storageKey)) return;
    const wait = Math.max(0, Number(unwrittenDelays[0]) || 0);
    const timer = setTimeout(() => {
      watchTimers.delete(storageKey);
      void giftStorageRmw(storageKey, null, undefined);
    }, wait);
    watchTimers.set(storageKey, timer);
  };

  /**
   * 保存先の印から、どの書き込みまで残っているかを見て、足りない更新を返す。
   * 印が読めないときは、二重にしないため足し直さない。
   */
  const missingSteps = (storageKey, landedToken, heldSteps) => {
    const journal = journalOf(storageKey);
    const writes = pendingOf(storageKey);
    const landed = writes.find((w) => w.token === landedToken);
    if (landedToken && landed) {
      const included = new Set(landed.steps);
      return journal.filter((row) => !included.has(row.step)).map((row) => row.step);
    }
    if (landedToken && latestToken.get(storageKey) === landedToken) {
      const done = writes.find((w) => w.token === landedToken);
      if (!done) return journal.map((row) => row.step);
      const included = new Set(done.steps);
      return journal.filter((row) => !included.has(row.step)).map((row) => row.step);
    }
    if (!landedToken) {
      const anyLanded = writes.some((w) => w.settled && !w.failed);
      if (!anyLanded && !latestToken.has(storageKey)) return heldSteps;
      if (!anyLanded) return journal.map((row) => row.step);
    }
    return heldSteps;
  };

  const dropDurable = (storageKey, landedToken) => {
    if (unsettledPending(storageKey).length) return;
    const latest = latestToken.get(storageKey);
    if (!latest || landedToken !== latest) return;
    journals.delete(storageKey);
    pendingLateWrites.delete(storageKey);
    stallNotified.delete(storageKey);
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
    const incoming = (held ? held.steps : []).concat(mergeFn ? [mergeFn] : []);
    const report = typeof onError === 'function' ? onError : held?.onError;
    const journal = journalOf(storageKey);
    for (const step of incoming) {
      if (!journal.some((row) => row.step === step)) {
        stepSeq += typeof (/** @type {any} */ (step)).tnkcSeq === 'number' ? 0 : 1;
        journal.push({ seq: typeof (/** @type {any} */ (step)).tnkcSeq === 'number' ? (/** @type {any} */ (step)).tnkcSeq : stepSeq, step });
      }
    }
    journal.sort((a, b) => a.seq - b.seq);
    if (!incoming.length && !journal.length && !unsettledPending(storageKey).length) return;

    try {
      const waited = await waitUnsettled(storageKey);
      if (!waited && unsettledPending(storageKey).length) {
        if (!stallNotified.has(storageKey)) {
          stallNotified.add(storageKey);
          if (typeof report === 'function') report(new Error('前の書き込みがまだ終わっていません'));
        }
        scheduleWatch(storageKey);
      }

      let landedToken = '';
      let bag = {};
      if (pendingOf(storageKey).length) {
        for (let snap = 0; snap < 3; snap += 1) {
          try {
            landedToken = await readToken(storageKey);
          } catch (err) {
            if (err === STORAGE_OP_TIMED_OUT) throw err;
            landedToken = '';
          }
          bag = await readWithRetry(storageKey);
          const landedWrite = pendingOf(storageKey).find((w) => w.token === landedToken);
          if (!landedWrite) break;
          const same = JSON.stringify(bag?.[storageKey] ?? null) === JSON.stringify(landedWrite.items?.[storageKey] ?? null);
          if (same) break;
          // 印と中身が食い違う=読んでいる間に別の書き込みが着いた。読み直す
        }
      } else {
        bag = await readWithRetry(storageKey);
      }
      const existing = Array.isArray(bag?.[storageKey]) ? bag[storageKey] : [];
      let steps = missingSteps(storageKey, landedToken, incoming);
      // 返事待ちの書き込みだけがあり、今回の更新も失敗の書き直しも無いときは、まだ着いていない分を書き直さない
      //   (あとで着くと二重になる)。あとで断られたときと、次のギフトが来たときは書く
      if (!incoming.length && unsettledPending(storageKey).length && !pendingOf(storageKey).some((w) => w.failed)) {
        const newer = latestToken.get(storageKey);
        const overwritten = Boolean(landedToken && newer && landedToken !== newer && pendingOf(storageKey).some((w) => w.token === landedToken));
        if (!overwritten) {
          scheduleWatch(storageKey);
          return;
        }
      }
      if (!steps.length && incoming.length && !landedToken && !pendingOf(storageKey).length) steps = incoming;
      if (!steps.length) {
        dropDurable(storageKey, landedToken);
        if (unsettledPending(storageKey).length) scheduleWatch(storageKey);
        return;
      }
      const { next, storageTouched, overflow } = applySteps(/** @type {any[]} */ (existing), steps, (err) => {
        if (typeof report === 'function') report(err);
      });
      if (!storageTouched) {
        dropDurable(storageKey, landedToken);
        return;
      }
      const items = await withArchive(storageKey, next, overflow);
      tokenSeq += 1;
      const token = `${tokenSeq}`;
      items[tokenKeyFor(storageKey)] = token;
      latestToken.set(storageKey, token);
      const writing = startStorageOpWithTimeout(() => deps.set(items), deps.timeoutMs);
      const record = { token, steps: steps.slice(), items, report, settled: false, failed: false, op: writing.op };
      const listNow = pendingLateWrites.get(storageKey) ?? [];
      listNow.push(record);
      pendingLateWrites.set(storageKey, listNow);
      try {
        await writing.race;
        record.settled = true;
        dropDurable(storageKey, token);
      } catch (err) {
        if (err !== STORAGE_OP_TIMED_OUT) {
          record.settled = true;
          record.failed = true;
          throw err;
        }
        writing.op.then(
          () => {
            record.settled = true;
            void giftStorageRmw(storageKey, null, undefined);
          },
          (lateErr) => {
            record.settled = true;
            record.failed = true;
            if (lateErr === STORAGE_OP_TIMED_OUT) return;
            if (typeof report === 'function') report(lateErr);
            keepUnwritten(storageKey, steps, report, 0, lateErr);
          }
        );
        scheduleWatch(storageKey);
      }
    } catch (err) {
      if (err === STORAGE_OP_TIMED_OUT) return;
      keepUnwritten(storageKey, incoming.length ? incoming : journal.map((row) => row.step), report, held ? held.attempt + 1 : 0, err);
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
