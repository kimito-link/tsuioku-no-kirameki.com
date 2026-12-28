// charaDockCarry.js — 会場の箱をつかんで動かしている間、箱の上に立つ3人の顔も一緒に運ぶ。
//   普段はアンカー配置で箱に付いているが、動いている箱を追わせると毎コマ層の組み直しが走る(dragCarry.js)。
//   つかんだ時に今の場所へ止め、離すまでは箱と同じ分だけ運ぶ。
import { createDragCarry } from '../lib/dragCarry.js';

/** @param {HTMLElement} root 3人の顔(.nlcl-stage) */
export function createCharaDockCarry(root) {
  const carry = createDragCarry(root);
  let held = false;
  return {
    /** @param {{ dx: number, dy: number } | null} by つかんでから動いた分。離したら null。最初の1回は、箱が動く前に呼ぶ */
    follow(by) {
      if (by && root.dataset.over === 'dock') {
        if (!held && root.offsetParent) {
          const area = root.offsetParent.getBoundingClientRect();
          const box = root.getBoundingClientRect();
          root.style.right = `${area.right - box.right}px`;
          root.style.bottom = `${area.bottom - box.bottom}px`;
          root.style.top = 'auto';
          root.style.positionTryFallbacks = 'none';
          held = true;
        }
        if (held) carry.to(by.dx, by.dy);
      } else if (held) {
        held = false;
        carry.end();
        for (const p of ['right', 'bottom', 'top', 'position-try-fallbacks']) root.style.removeProperty(p);
      }
    }
  };
}
