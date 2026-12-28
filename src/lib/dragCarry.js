// dragCarry.js — つかんでいる間だけ、要素をポインタの所へ運ぶ(会場の箱・吹き出しの層・PICK UP 共通)。
//   style の translate / transform を書くと、will-change を付けていても、ページ全体の層の組み直し(Layerize)が毎コマ走る。
//   層の多い YouTube では1回 30ms ほどかかり、動かしている間だけ毎秒 22〜41 コマに落ちた(2026-12-27 会社PC)。
//   アニメーションの値として書けば、その組み直しが起きない(試験用の重いページで1コマ 15ms → 0.002ms)。

/**
 * @param {HTMLElement} el
 * @returns {{ to: (dx: number, dy: number) => void, end: () => void }}
 *   to=translate をこの値にする(要素に書いてある translate は上書きされる) / end=元の style へ戻す。離した場所は呼ぶ側が書く
 */
export function createDragCarry(el) {
  /** @type {Animation | null} */
  let anim = null;
  return {
    to(dx, dy) {
      const at = { translate: `${dx}px ${dy}px` };
      anim ||= el.animate(null, { duration: 1e9 });
      /** @type {KeyframeEffect} */ (anim.effect).setKeyframes([at, at]);
    },
    end() {
      anim?.cancel();
      anim = null;
    },
  };
}
