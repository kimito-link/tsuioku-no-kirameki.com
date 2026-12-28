// charaDockCarry.js — 会場の箱に付いて立つ3人の顔の、立ち位置と運び。
//   普段はアンカー配置で箱に付いているが、動いている箱を追わせると毎コマ層の組み直しが走る(dragCarry.js)。
//   つかんだ時に今の場所へ止め、離すまでは箱と同じ分だけ運ぶ。
//   止まったら、右・中央・左のうち、ページのボタンやリンクに一番重ならない所を選ぶ。箱の上と下のどちらに立つかは CSS(charaLiveStage.js)が決める。
import { createDragCarry } from '../lib/dragCarry.js';

const PRESSABLE = 'a[href], button, input, textarea, select, summary, [role="button"], [contenteditable="true"]';
const STEP = 12;
/** これより高い物は動画や写真の面。端に顔が乗っても、何のボタンか分からなくはならない */
const SURFACE_PX = 96;
/** 会場を開いた後は、箱に人が並び、ページのチャット欄も遅れて出るので、少しの間は見直す */
const RECHECK_MS = [0, 1000, 4000, 10_000];

/** @param {Element | null | undefined} el */
const isSmallPressable = (el) => {
  const target = el?.closest(PRESSABLE);
  return !!target && target.getBoundingClientRect().height <= SURFACE_PX;
};

/**
 * その点でページに小さな押せる物(ボタン・文字のリンク)があるか。会場の物は飛ばし、同じサイトの枠(YouTube のチャット欄)は中も見る。
 * @param {number} x @param {number} y @param {Element | null} own 会場の一番外
 */
export function isPressableAt(x, y, own, doc = document) {
  const el = doc.elementsFromPoint(x, y).find((e) => !own?.contains(e));
  if (el?.tagName !== 'IFRAME') return isSmallPressable(el);
  const inner = /** @type {HTMLIFrameElement} */ (el).contentDocument;
  const at = el.getBoundingClientRect();
  return isSmallPressable(inner?.elementFromPoint(x - at.left, y - at.top));
}

/**
 * 重なりが一番少ない立ち位置。同じなら今の所のまま、次に first、次に並び順。
 * @param {{ left: number, right: number, top: number, bottom: number }} box 会場の箱
 * @param {{ width: number, height: number }} faces
 * @param {{ height: number, now: string, first: string, covered: (x: number, y: number) => boolean }} page
 * @returns {string} 立てる所が無ければ空
 */
export function pickFaceSpot(box, faces, { height, now, first, covered }) {
  const lefts = {
    right: box.right - 12 - faces.width,
    center: (box.left + box.right - faces.width) / 2,
    left: box.left + 12
  };
  const fits = (/** @type {number} */ top) => top >= 0 && top + faces.height <= height;
  const over = box.top - 4 - faces.height;
  const under = box.bottom + 4;
  if (!fits(over) && !fits(under)) return '';
  const top = fits(over) ? over : under;
  const spots = Object.entries(lefts);
  const count = (/** @type {number} */ left) => {
    let hits = 0;
    for (let x = left + STEP / 2; x < left + faces.width; x += STEP) {
      for (let y = top + STEP / 2; y < top + faces.height; y += STEP) if (covered(x, y)) hits += 1;
    }
    return hits;
  };
  const rank = (/** @type {string} */ spot) => (spot === now ? 0 : spot === first ? 1 : 2);
  spots.sort((a, b) => rank(a[0]) - rank(b[0]));
  let best = '';
  let least = Infinity;
  for (const [spot, left] of spots) {
    const hits = count(left);
    if (hits < least) [best, least] = [spot, hits];
    if (!least) break;
  }
  return best;
}

/**
 * @param {HTMLElement} root 3人の顔(.nlcl-stage)
 * @param {HTMLElement} box 会場の箱
 */
export function createCharaDockCarry(root, box) {
  const carry = createDragCarry(root);
  const onDock = () => root.dataset.over === 'dock';
  let held = false;
  const settle = () => {
    if (held || !onDock() || !root.offsetWidth) return;
    const own = root.closest('.nlsb-root');
    const { spot = '', platform } = root.dataset;
    const at = pickFaceSpot(box.getBoundingClientRect(), { width: root.offsetWidth, height: root.offsetHeight }, {
      height: innerHeight,
      now: spot,
      first: platform === 'instagram' ? 'center' : 'right',
      covered: (x, y) => isPressableAt(x, y, own)
    });
    if (at) root.dataset.spot = at;
  };
  /** @type {ReturnType<typeof setTimeout>[]} */
  let timers = [];
  const settleSoon = () => {
    timers.forEach(clearTimeout);
    timers = RECHECK_MS.map((ms) => setTimeout(settle, ms));
  };
  addEventListener('resize', settleSoon);
  return {
    settleSoon,
    /** @param {{ dx: number, dy: number } | null} by つかんでから動いた分。離したら null。最初の1回は、箱が動く前に呼ぶ */
    follow(by) {
      if (by && onDock()) {
        if (!held && root.offsetParent) {
          const area = root.offsetParent.getBoundingClientRect();
          const face = root.getBoundingClientRect();
          root.style.right = `${area.right - face.right}px`;
          root.style.bottom = `${area.bottom - face.bottom}px`;
          root.style.top = 'auto';
          root.style.left = 'auto';
          root.style.positionTryFallbacks = 'none';
          held = true;
        }
        if (held) carry.to(by.dx, by.dy);
      } else if (held) {
        held = false;
        carry.end();
        for (const p of ['right', 'bottom', 'top', 'left', 'position-try-fallbacks']) root.style.removeProperty(p);
        settleSoon();
      }
    }
  };
}
