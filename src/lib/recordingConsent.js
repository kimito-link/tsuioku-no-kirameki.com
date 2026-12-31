/**
 * recordingConsent.js — 記録を始める前の説明と同意(Chrome ウェブストアの User Data Policy・2026-08-01 施行)。
 *
 * 状態(chrome.storage.local の KEY_RECORDING_CONSENT。ニコ生版と他サービス版で共有する1つのキー):
 *   'pending' … 新しく入れて、まだ同意していない。記録は止まっている
 *   'notice'  … 前から使っている人に、記録するものが増えたことをまだ知らせていない。記録は止めない
 *   'agreed'  … 同意した・知らせを読んだ
 *   なし      … 開発版など、案内の対象でない
 *
 * 同意が起きた場所(「同意して始める」ボタン、または同意待ちのときのスイッチ ON)が、同意済みとスイッチの状態を同じ1回の書き込みで書く。
 */
import { KEY_RECORDING, KEY_RECORDING_CONSENT } from './storageKeys.js';
import { ytMergedStorageKey } from './youtube/ytMergedIsolation.js';

/** 記録のスイッチ。ニコ生版と、同梱した他サービス版の2つある。 */
export const RECORDING_KEYS = Object.freeze([KEY_RECORDING, ytMergedStorageKey(KEY_RECORDING)]);

/** 画面に出す文。はじめにページと横の欄で同じものを使う。 */
export const RECORDING_CONSENT_TEXT = Object.freeze({
  pending: {
    title: '記録を始める前に',
    body: [
      '開いた配信や動画のコメント・ギフトと、コメントした人の公開の名前・ID・アイコン・フォロワー数を、このPCの中だけに記録します。応援してくれた人を順位や会場で見せるためです。',
      '画面を出すために、見ている配信サービスから公開の情報を読みます。',
      'このほかに、スマホで見る・音声の文字起こしなどを自分で使ったときに、このPCの外へ送ります。同意したあとは、公式イベントの順位を調べるために公開のイベント番号を送り、新しい版があるときは紹介ページから更新の案内を読みます。通信のときは、相手に IP アドレスとブラウザの種類が渡ります。',
      '記録は横の欄のスイッチでいつでも止められます。'
    ],
    button: '同意して始める'
  },
  notice: {
    title: '記録するものが増えました',
    body: ['コメントした人の公開のフォロワー数も、このPCの中に記録するようになりました。顔の横に出すためで、外へは送りません。'],
    button: 'わかりました'
  }
});

/** 拡張の画面と裏方で共有する鍵。配信ページの中からは、この鍵を使える裏方へ頼む。 */
export const RECORDING_CONSENT_LOCK = 'nls-recording-consent-write';
export const RECORDING_CONSENT_MSG = 'NLS_RECORDING_CONSENT_WRITE';
export const RECORDING_CONSENT_TIMEOUT_MS = 5000;
const QUEUE_TIMEOUT_MS = 15000;
const STOP_READ_TIMEOUT_MS = 1500;
const MESSAGE_TIMEOUT_MS = 20000;
const BOTH_SYMBOL = Symbol.for('nls.agreeRecordingBoth');

/** @param {string} code */
function failure(code) {
  return new Error(code);
}

let fallbackTail = Promise.resolve();

/** 配信ページや外部のウェブページの中か。そこの Web Locks は拡張の鍵とは別物。 */
export function isOutsideExtension() {
  const protocol = globalThis.location?.protocol;
  if (!protocol) return false;
  return protocol !== 'chrome-extension:' && protocol !== 'moz-extension:' && protocol !== 'extension:';
}

/**
 * @typedef {{ check: () => void, write: (set: (items: any) => any, items: Record<string, any>) => Promise<void> }} ConsentTx
 */

/**
 * 同じ鍵の中で 読む → 決める → 書く を順に行う。
 * Web Locks が無い環境では、記録を始める操作は断る。止める操作だけ、この画面の中で順番に行う。
 * @template T
 * @param {(tx: ConsentTx) => Promise<T>} fn
 * @param {{ allowWithoutLock?: boolean, expiresAt?: number }} [opts]
 * @returns {Promise<T>}
 */
function withRecordingConsentLock(fn, opts = {}) {
  if (isOutsideExtension()) return Promise.reject(failure('recording_consent_outside_extension'));
  /** @type {any} */
  const locks = globalThis.navigator?.locks;
  const hasLocks = !!locks && typeof locks.request === 'function';
  if (!hasLocks && !opts.allowWithoutLock) return Promise.reject(failure('recording_consent_locks_unavailable'));

  return new Promise((resolve, reject) => {
    let expired = false;
    let finished = false;
    /** @type {any} */
    let timer = null;
    /** @type {() => void} */
    let release = () => {};
    const held = new Promise((r) => { release = () => r(undefined); });
    const controller = new AbortController();

    /** @param {boolean} ok @param {any} value */
    const finish = (ok, value) => {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      release();
      if (ok) resolve(value);
      else reject(value);
    };
    const check = () => {
      if (expired || finished) throw failure('recording_consent_timeout');
      if (opts.expiresAt && Date.now() > opts.expiresAt) throw failure('recording_consent_timeout');
    };
    const expire = () => {
      expired = true;
      finish(false, failure('recording_consent_timeout'));
      controller.abort();
    };
    const remaining = (/** @type {number} */ ms) => opts.expiresAt ? Math.max(0, Math.min(ms, opts.expiresAt - Date.now())) : ms;
    timer = setTimeout(expire, remaining(QUEUE_TIMEOUT_MS));

    /** @type {ConsentTx} */
    const tx = {
      check,
      async write(set, items) {
        // 書く直前に確かめる。時間切れのあとに読み出しが返っても、ここでは書かない
        check();
        /** @type {Promise<any>} */
        const pending = Promise.resolve(set(items));
        // Chrome へすでに頼んだ書き込みは取り消せない。時間切れのあとに ON が届いたら、同じ鍵の中で OFF に戻す
        pending.then(() => {
          if (!expired) return;
          const off = Object.fromEntries(RECORDING_KEYS.filter((k) => items[k] === true).map((k) => [k, false]));
          if (!Object.keys(off).length) return;
          void withRecordingConsentLock(async (inner) => { await inner.write(set, off); }, { allowWithoutLock: true }).catch(() => {});
        }, () => {});
        await pending;
        check();
      }
    };

    const run = async () => {
      if (expired) return;
      clearTimeout(timer);
      timer = setTimeout(expire, remaining(RECORDING_CONSENT_TIMEOUT_MS));
      // 読み書きが返らなくても、時間切れなら鍵を放す
      void (async () => {
        try {
          check();
          const value = await fn(tx);
          finish(true, value);
        } catch (e) {
          finish(false, e);
        }
      })();
      await held;
    };

    if (hasLocks) {
      try {
        Promise.resolve(locks.request(RECORDING_CONSENT_LOCK, { mode: 'exclusive', signal: controller.signal }, run))
          .catch((/** @type {any} */ e) => finish(false, e));
      } catch (e) {
        finish(false, e);
      }
    } else {
      const next = fallbackTail.then(run);
      fallbackTail = next.catch(() => {});
    }
  });
}

/**
 * @typedef {{ get: (keys: string[]) => Promise<any>, set: (items: Record<string, any>) => Promise<any> | any, raw?: any }} ConsentStorage
 */

/**
 * 裏方へ頼む。期限を過ぎた頼みは、裏方でもまだ書いていなければ書かない。
 * @param {Record<string, any>} request
 * @returns {Promise<boolean>}
 */
export function requestRecordingConsentWrite(request) {
  return new Promise((resolve, reject) => {
    const runtime = globalThis.chrome?.runtime;
    if (!runtime || typeof runtime.sendMessage !== 'function') {
      reject(failure('recording_consent_background_unavailable'));
      return;
    }
    const expiresAt = Date.now() + MESSAGE_TIMEOUT_MS;
    const timer = setTimeout(() => reject(failure('recording_consent_timeout')), MESSAGE_TIMEOUT_MS);
    let sent;
    try {
      sent = runtime.sendMessage({ ...request, type: RECORDING_CONSENT_MSG, expiresAt });
    } catch (e) {
      clearTimeout(timer);
      reject(e);
      return;
    }
    Promise.resolve(sent).then((res) => {
      clearTimeout(timer);
      if (res && res.ok === true) resolve(true);
      else reject(failure(res?.error || 'recording_consent_background_unavailable'));
    }, (e) => {
      clearTimeout(timer);
      reject(e);
    });
  });
}

/** @param {ConsentStorage} storage */
function bothWriter(storage) {
  const both = storage.raw?.[BOTH_SYMBOL];
  return typeof both === 'function' ? both : null;
}

/**
 * 「同意して始める」または「わかりました」。
 * @param {ConsentStorage} storage
 * @param {{ expiresAt?: number }} [opts]
 */
export function commitRecordingAgree(storage, opts = {}) {
  if (isOutsideExtension()) return requestRecordingConsentWrite({ action: 'agree' });
  return withRecordingConsentLock(async (tx) => {
    let bag = null;
    try {
      bag = await storage.get([KEY_RECORDING_CONSENT]);
    } catch {
      bag = null;
    }
    tx.check();
    if (!bag || typeof bag !== 'object') return false;
    if (bag[KEY_RECORDING_CONSENT] === 'pending') {
      const items = { [KEY_RECORDING_CONSENT]: 'agreed', ...Object.fromEntries(RECORDING_KEYS.map((k) => [k, true])) };
      const both = bothWriter(storage);
      await tx.write(both || ((/** @type {any} */ v) => storage.set(v)), items);
    } else {
      // 同意済み・知らせを読んだ人のスイッチは変えない
      await tx.write((v) => storage.set(v), { [KEY_RECORDING_CONSENT]: 'agreed' });
    }
    return true;
  }, opts);
}

/**
 * 止めるための読み出し。返らなくても、少し待ったら止める書き込みへ進む。
 * @param {ConsentStorage} storage
 * @param {string[]} keys
 */
async function readBeforeStop(storage, keys) {
  /** @type {any} */
  let timer;
  try {
    return await Promise.race([
      Promise.resolve().then(() => storage.get(keys)).catch(/** @returns {null} */ () => null),
      new Promise((resolve) => { timer = setTimeout(resolve, STOP_READ_TIMEOUT_MS, null); })
    ]);
  } finally {
    clearTimeout(timer);
  }
}

/**
 * 横の欄の記録スイッチ ON / OFF。OFF も同じ列に入る。
 * @param {ConsentStorage} storage
 * @param {string} key
 * @param {boolean} next
 * @param {{ expiresAt?: number }} [opts]
 */
export function commitRecordingSwitch(storage, key, next, opts = {}) {
  if (!RECORDING_KEYS.includes(/** @type {any} */ (key))) return Promise.reject(failure('recording_consent_bad_key'));
  const on = next === true;
  if (isOutsideExtension()) {
    const actual = bothWriter(storage) ? ytMergedStorageKey(key) : key;
    return requestRecordingConsentWrite({ action: 'switch', key: actual, next: on });
  }
  return withRecordingConsentLock(async (tx) => {
    /** @type {any} */
    let bag = null;
    if (on) {
      try {
        bag = await storage.get([KEY_RECORDING_CONSENT, key]);
      } catch {
        bag = null;
      }
    } else {
      await readBeforeStop(storage, [KEY_RECORDING_CONSENT, key]);
    }
    tx.check();
    if (!on) {
      await tx.write((v) => storage.set(v), { [key]: false });
      return true;
    }
    // 読めなかったときはスイッチだけを書く(同意待ちなら同意の関門で記録は止まったまま)
    const items = bag && typeof bag === 'object' && bag[KEY_RECORDING_CONSENT] === 'pending'
      ? { [KEY_RECORDING_CONSENT]: 'agreed', [key]: true }
      : { [key]: true };
    await tx.write((v) => storage.set(v), items);
    return true;
  }, { ...opts, allowWithoutLock: !on });
}

/**
 * 裏方(service worker)用。
 * @param {ConsentStorage} storage
 */
export function createRecordingConsentOwner(storage) {
  return {
    /** 新しく入れたとき: 同意まで記録を止める */
    begin: () => withRecordingConsentLock(async (tx) => {
      await readBeforeStop(storage, [KEY_RECORDING_CONSENT, ...RECORDING_KEYS]);
      tx.check();
      await tx.write((v) => storage.set(v), {
        [KEY_RECORDING_CONSENT]: 'pending',
        ...Object.fromEntries(RECORDING_KEYS.map((k) => [k, false]))
      });
    }, { allowWithoutLock: true }),
    /** 同意の値が保存にあるか */
    isWritten: async () => (await storage.get([KEY_RECORDING_CONSENT]))[KEY_RECORDING_CONSENT] !== undefined,
    /** 更新したとき: まだ何も知らせていない人に一度だけ知らせる */
    async noticeOnUpdate() {
      await withRecordingConsentLock(async (tx) => {
        const bag = await storage.get([KEY_RECORDING_CONSENT]);
        tx.check();
        if (bag && typeof bag === 'object' && bag[KEY_RECORDING_CONSENT] === undefined) {
          await tx.write((v) => storage.set(v), { [KEY_RECORDING_CONSENT]: 'notice' });
        }
      });
    },
    /** 配信ページなどからの頼み。裏方の保存場所で、同じ鍵を使って書く。 @param {any} msg */
    async handleMessage(msg) {
      try {
        const expiresAt = Number(msg?.expiresAt);
        if (!Number.isFinite(expiresAt) || Date.now() > expiresAt) throw failure('recording_consent_timeout');
        const deadline = Math.min(expiresAt, Date.now() + MESSAGE_TIMEOUT_MS);
        if (msg.action === 'agree') {
          const ok = await commitRecordingAgree(storage, { expiresAt: deadline });
          return ok ? { ok: true } : { ok: false, error: 'recording_consent_read_failed' };
        }
        if (msg.action === 'switch' && typeof msg.next === 'boolean') {
          await commitRecordingSwitch(storage, msg.key, msg.next, { expiresAt: deadline });
          return { ok: true };
        }
        throw failure('recording_consent_bad_request');
      } catch (e) {
        return { ok: false, error: e instanceof Error ? e.message : String(e) };
      }
    },
    /** storage.onChanged。スイッチは書き換えない。 */
    async onChanged() {}
  };
}
