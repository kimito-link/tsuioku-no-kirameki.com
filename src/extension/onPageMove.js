// onPageMove.js — ページを読み直さずに URL が変わったら、すぐ知らせる(L1・視聴ページの入口が共通で使う)。
//   入口は 1 秒ごとの見回りを 2 分で止めていたので、トップを 2 分より長く見てから配信へ移ると会場が出なかった(2026-12-24 りんく)。
//   Navigation API の知らせはページの pushState でも届き、見回りのタイマーが要らない。

/** @param {() => void} fn URL が変わった直後に呼ぶ */
export function onPageMove(fn) {
  /** @type {any} */ (globalThis).navigation?.addEventListener('currententrychange', () => fn());
}
