import {
  CHAT_PENDING_CHAR_LIMITS,
  CHAT_PENDING_KEY_PREFIX,
  buildChatPendingValues,
  chatPendingStorageKey,
  isChatPendingValueStale,
  parseChatPendingValue
} from '../../src/lib/platform/chatPendingSnapshot.js';

/**
 * 書けたと返っていないコメントの控えを、タブの sessionStorage に置く・読み込み直した後に読み戻す(形を整えるのは chatPendingSnapshot.js)。
 *   拡張が入れ替わると、この画面の読み取り役は記録係と話せなくなり、控えは画面のメモリにしか無い。
 *   そのあと配信タブが読み込み直される(background の reloadExistingYtWatchTabs・orphanTabAutoReload.js)と控えが消えていた。
 *   sessionStorage は拡張が入れ替わっても使える。置くのは変わってから少し後(続けて届いても書くのはこの間隔に1回)と、ページを離れるとき。
 *   読み戻すのは、同じ配信キーの束を初めて送るときだけ(別の配信の記録へは入れない)。枠が足りないときは新しい行だけに減らして置き直し、それも置けない・sessionStorage が使えないときは諦める。
 */

/** 控えが変わってから置くまでの待ち(ms) */
export const CHAT_PENDING_WRITE_DELAY_MS = 300;

/** 控えがこの行数を超えている間は、置く間隔をあける(数万行を0.3秒ごとに文字にすると配信ページが重くなる)。離れるときは必ず置く */
const MANY_ROWS = 2000;
const MANY_ROWS_WRITE_DELAY_MS = 5000;

/** @returns {Storage | null} */
function pageSessionStorage() {
  try {
    const s = /** @type {any} */ (globalThis).sessionStorage;
    return s && typeof s.getItem === 'function' && typeof s.setItem === 'function' ? s : null;
  } catch {
    return null; // サンドボックスの枠などでは触っただけで投げる
  }
}

/**
 * @param {{ pending: (videoId: string) => any[], pendingKeys: () => string[] }} source 書けたと返っていない行(chatItemsResend.js)
 * @param {{ storage?: Storage | null, now?: () => number, delayMs?: number }} [opts]
 */
export function createChatPendingSession(source, opts = {}) {
  const storage = opts.storage === undefined ? pageSessionStorage() : opts.storage;
  const now = typeof opts.now === 'function' ? opts.now : () => Date.now();
  const delayMs = Number(opts.delayMs) >= 0 && opts.delayMs != null ? Number(opts.delayMs) : CHAT_PENDING_WRITE_DELAY_MS;
  /** @type {Set<string>} この画面が置いた(または読み戻して引き受けた)配信キー */
  const owned = new Set();
  /** @type {Set<string>} 読み戻しを済ませた配信キー */
  const restored = new Set();
  /** @type {Map<string, string>} 最後に置いた値(同じなら置き直さない) */
  const lastValue = new Map();
  /** @type {any} */
  let timer = null;
  /** 前に置いたときの控えの行数 */
  let pendingRows = 0;

  // 古い・壊れた控えを片付ける(読み込み直しから30分たったものは読み戻さない)
  if (storage) {
    try {
      /** @type {string[]} */
      const stale = [];
      for (let i = 0; i < storage.length; i += 1) {
        const k = storage.key(i);
        if (k && k.startsWith(CHAT_PENDING_KEY_PREFIX) && isChatPendingValueStale(storage.getItem(k), now())) stale.push(k);
      }
      for (const k of stale) storage.removeItem(k);
    } catch {
      /* 片付けられなくても読み戻しのときに確かめる */
    }
  }

  /**
   * @param {string[]} keys
   * @param {Map<string, string>} values
   * @returns {boolean} false = 置けない配信があった(その配信の控えは外した)
   */
  const put = (keys, values) => {
    let ok = true;
    for (const key of keys) {
      const value = values.get(key);
      const k = chatPendingStorageKey(key);
      try {
        if (value) {
          // 時刻(savedAt)だけ違う同じ行は置き直さない
          const rowsPart = value.slice(value.indexOf('"rows":'));
          if (lastValue.get(key) !== rowsPart) storage?.setItem(k, value);
          lastValue.set(key, rowsPart);
          owned.add(key);
        } else {
          storage?.removeItem(k);
          lastValue.delete(key);
          owned.delete(key);
        }
      } catch {
        ok = false;
        lastValue.delete(key);
        // 枠が足りない: 古い控えを残すと書けた行まで送り直すので、その配信の控えは外す
        try {
          storage?.removeItem(k);
        } catch {
          /* 何もできない */
        }
        owned.delete(key);
      }
    }
    return ok;
  };

  const flush = () => {
    if (timer) clearTimeout(timer);
    timer = null;
    if (!storage) return;
    let keys = [];
    try {
      keys = [...new Set([...owned, ...source.pendingKeys()])];
    } catch {
      return;
    }
    if (!keys.length) return;
    /** @type {Array<{ key: string, rows: any[] }>} */
    let streams = [];
    try {
      streams = keys.map((key) => ({ key, rows: source.pending(key) }));
    } catch {
      return;
    }
    pendingRows = streams.reduce((n, s) => n + s.rows.length, 0);
    // 枠が足りなければ、小さい上限で作り直して新しい行だけでも置く
    for (const maxChars of CHAT_PENDING_CHAR_LIMITS) if (put(keys, buildChatPendingValues(streams, now(), { maxChars }))) return;
  };

  return {
    /** 控えが変わった(少し待ってから置く) */
    schedule() {
      if (!storage || timer) return;
      timer = setTimeout(flush, pendingRows > MANY_ROWS ? Math.max(delayMs, MANY_ROWS_WRITE_DELAY_MS) : delayMs);
    },
    /** すぐ置く(ページを離れるとき) */
    flush,
    /**
     * その配信の控えを読み戻す(配信ごとに1回だけ)。読み戻した行は引き受けて、次に置くときに今の控えで書き直す。
     * @param {string} videoId
     * @returns {any[]}
     */
    restore(videoId) {
      const key = String(videoId || '');
      if (!storage || !key || restored.has(key)) return [];
      restored.add(key);
      try {
        const rows = parseChatPendingValue(storage.getItem(chatPendingStorageKey(key)), key, now());
        if (rows.length) owned.add(key);
        return rows;
      } catch {
        return [];
      }
    }
  };
}
