/**
 * 本物の src/extension/page-intercept-entry.js を試験の中で読み込むときの、後片付けの共通の手順。
 *
 * page-intercept は読み込むと、ページが閉じるまで続く見回りを張る:
 *   ・fiber の探索(2 秒後から 1.5 秒ごと、最大 200 回)
 *   ・統計の取り直し(8 秒後と 30 秒ごと)・URL の見回り(10 秒ごと)・embedded-data の待ち(0.5 秒ごと)
 *   ・まとめ送り(80ms・150ms)
 * あわせて window.fetch・WebSocket・XMLHttpRequest(open/send)・EventSource・history.pushState/replaceState を包む。
 * ページではタブを閉じれば全部消えるが、試験ではファイルが終わって happy-dom が片付いた(document が消えた)あとも
 * タイマーが残り、fiberTick が document を触って「ReferenceError: document is not defined」の受け手の無い失敗に
 * なることがあった(#2071 の CI test-and-build。タイマーが鳴る時刻と片付けの時刻の競争なので、たまにしか落ちない)。
 *
 * 使い方:
 *   const intercept = pageInterceptHarness();
 *   読み込む手前で intercept.begin()(試験が fetch などを差し替える前)、読み込みは intercept.load(() => import(...))、
 *   afterEach で await intercept.end()。end は、読み込んでから張られたまだ鳴っていないタイマーを全部止め、
 *   包まれた口を読み込む前のものへ戻し、読み込みの中で足された受け手を外す。
 */

/** @typedef {{ target: object, key: string, had: boolean, value: unknown }} PropSnapshot */

/**
 * @param {object} target
 * @param {string} key
 * @returns {PropSnapshot}
 */
function snapshotOwn(target, key) {
  const had = Object.prototype.hasOwnProperty.call(target, key);
  return { target, key, had, value: had ? /** @type {any} */ (target)[key] : undefined };
}

/** @param {PropSnapshot} s */
function restoreOwn(s) {
  if (s.had) /** @type {any} */ (s.target)[s.key] = s.value;
  else delete (/** @type {any} */ (s.target)[s.key]);
}

const GLOBAL_KEYS = ['fetch', 'WebSocket', 'XMLHttpRequest', 'EventSource'];

export function pageInterceptHarness() {
  const g = /** @type {any} */ (globalThis);
  /** @type {Set<unknown>} まだ鳴っていない(止められていない)タイマー */
  const live = new Set();
  /** @type {PropSnapshot[]} */
  let props = [];
  /** @type {{ target: any, type: string, fn: any, opts: any }[]} 読み込みの中で page-intercept が足した受け手 */
  let listeners = [];
  /** @type {null | { setTimeout: any, setInterval: any, clearTimeout: any, clearInterval: any }} */
  let orig = null;

  function installTimerTracking() {
    if (orig) return;
    orig = {
      setTimeout: g.setTimeout,
      setInterval: g.setInterval,
      clearTimeout: g.clearTimeout,
      clearInterval: g.clearInterval
    };
    const o = orig;
    g.setTimeout = function (fn, ms, ...args) {
      if (typeof fn !== 'function') return o.setTimeout.call(this, fn, ms, ...args);
      const id = o.setTimeout.call(
        this,
        (...a) => {
          live.delete(id);
          return fn(...a);
        },
        ms,
        ...args
      );
      live.add(id);
      return id;
    };
    g.setInterval = function (fn, ms, ...args) {
      const id = o.setInterval.call(this, fn, ms, ...args);
      live.add(id);
      return id;
    };
    g.clearTimeout = function (id) {
      live.delete(id);
      return o.clearTimeout.call(this, id);
    };
    g.clearInterval = function (id) {
      live.delete(id);
      return o.clearInterval.call(this, id);
    };
  }

  return {
    /** 試験が口を差し替える前に呼ぶ。今の口を覚え、タイマーを数え始める。 */
    begin() {
      if (orig) return; // 1 つの試験で 2 回読み込んでも、戻す先は最初の begin() の前
      props = [
        ...GLOBAL_KEYS.map((k) => snapshotOwn(g, k)),
        snapshotOwn(g.history, 'pushState'),
        snapshotOwn(g.history, 'replaceState')
      ];
      installTimerTracking();
    },
    /**
     * page-intercept を読み込む。包まれる XMLHttpRequest.prototype の open/send は、読み込む直前の
     * XMLHttpRequest(試験が模型へ差し替えていればその模型)のものを覚えて戻す。
     * @template T
     * @param {() => Promise<T>} importer
     * @returns {Promise<T>}
     */
    async load(importer) {
      if (!orig) throw new Error('pageInterceptHarness: load() の前に begin() を呼ぶ');
      const proto = g.XMLHttpRequest?.prototype;
      if (proto) props.push(snapshotOwn(proto, 'open'), snapshotOwn(proto, 'send'));
      // 読み込みの中で window・document に足された受け手(popstate・message・DOMContentLoaded)を覚え、end() で外す。
      //   残すと、次の試験で読み込んだ page-intercept と並んで前の試験の page-intercept も動き続ける。
      const targets = [g, g.document].filter((t) => t && typeof t.addEventListener === 'function');
      const added = targets.map((t) => snapshotOwn(t, 'addEventListener'));
      for (const t of targets) {
        const native = t.addEventListener;
        t.addEventListener = function (type, fn, opts) {
          listeners.push({ target: t, type, fn, opts });
          return native.call(this, type, fn, opts);
        };
      }
      try {
        return await importer();
      } finally {
        for (const s of added) restoreOwn(s);
      }
    },
    /** afterEach で await する。残ったタイマーを止め、包まれた口と差し替えた口を begin() の前へ戻す。 */
    async end() {
      if (!orig) return;
      const o = orig;
      // 試験の最後に届いた本文の続き(Promise の続き)を、片付ける前に流しきる。
      await new Promise((r) => o.setTimeout(r, 0));
      for (const id of live) o.clearTimeout(id); // Node では setInterval の id も clearTimeout で止まる
      live.clear();
      g.setTimeout = o.setTimeout;
      g.setInterval = o.setInterval;
      g.clearTimeout = o.clearTimeout;
      g.clearInterval = o.clearInterval;
      orig = null;
      for (const s of props.reverse()) restoreOwn(s);
      props = [];
      for (const l of listeners) l.target.removeEventListener(l.type, l.fn, l.opts);
      listeners = [];
    },
    /** まだ鳴っていないタイマーの数(後片付けの確かめ用)。 */
    pendingTimerCount() {
      return live.size;
    }
  };
}
