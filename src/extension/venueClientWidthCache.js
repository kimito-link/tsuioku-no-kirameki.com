// venueClientWidthCache.js — 要素の clientWidth を「大きさが変わったときだけ」測り直す(2026-12-06 遅い PC)。
//
// ★なぜ: 会場の席の作り直し(renderSeats)が毎回 seatsHost.clientWidth を読み、直前に書いた席の DOM の
//   レイアウトをその場でやらせていた(1倍で45秒 約0.37秒=作り直しの自分の時間のほぼ全部)。
//   幅は窓の大きさ・縦のスクロールバーの出入りでしか変わらないので、ResizeObserver(content-box=スクロールバーの
//   出入りでも知らせが来る)で控えを捨て、次に読むときだけ測る。ResizeObserver が無い環境は毎回測る=従来どおり。

/**
 * @param {{ ResizeObserverCtor?: any }} [deps]
 * @returns {{ width: (el: Element) => number, size: () => number }}
 */
export function createClientWidthCache(deps = {}) {
  const RO = deps.ResizeObserverCtor !== undefined ? deps.ResizeObserverCtor : (typeof ResizeObserver === 'function' ? ResizeObserver : null);
  /** @type {WeakMap<Element, number>} */
  const cache = new WeakMap();
  /** @type {WeakSet<Element>} */
  const observed = new WeakSet();
  let count = 0;
  /** @type {any} */
  let observer = null;
  return {
    width(el) {
      const hit = cache.get(el);
      if (hit !== undefined) return hit;
      const w = /** @type {any} */ (el).clientWidth || 0;
      if (!RO || w <= 0) return w; // 0(まだ並んでいない・隠れている)は控えない=次も測る
      try {
        if (!observer) observer = new RO((/** @type {any[]} */ entries) => { for (const e of entries) { if (cache.delete(e.target)) count -= 1; } });
        if (!observed.has(el)) { observed.add(el); observer.observe(el); }
        if (!cache.has(el)) count += 1;
        cache.set(el, w);
      } catch { /* 見張れなければ控えない=毎回測る */ }
      return w;
    },
    size: () => count,
  };
}
