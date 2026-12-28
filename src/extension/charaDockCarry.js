// charaDockCarry.js — 会場の箱に付いて立つ3人の顔の、立ち位置と運び。
//   普段はアンカー配置で箱に付いているが、動いている箱を追わせると毎コマ層の組み直しが走る(dragCarry.js)。
//   つかんだ時に今の場所へ止め、離すまでは箱と同じ分だけ運ぶ。
//   止まったら、中央・左・右のうち、ページのボタンやリンクに一番重ならない所を選ぶ。箱の上と下のどちらに立つかは CSS(charaLiveStage.js)が決める。
import { createDragCarry } from '../lib/dragCarry.js';
import { CHARA_LIVE_COMPACT_SIZE_PX } from '../lib/charaLiveStage.js';

const PRESSABLE = 'a[href], button, input, textarea, select, summary, [role="button"], [contenteditable="true"]';
const STEP = 12;
/** これより高い物は動画や写真の面。端に顔が乗っても、何のボタンか分からなくはならない */
const SURFACE_PX = 96;
/** 会場を開いた後は、箱に人が並び、ページのチャット欄も遅れて出るので、少しの間は見直す */
const RECHECK_MS = [0, 1000, 4000, 10_000];
/** 画面の右上に立つ顔の下の端(CSS の top 4px + 顔の大きさ)に、少しの空きを足した高さ */
const CORNER_BOTTOM_PX = 4 + CHARA_LIVE_COMPACT_SIZE_PX + 8;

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
 * 重なりが一番少ない立ち位置。同じなら中央、次に左(右はチャット欄が流れていて、空いて見えてもすぐ埋まる)。
 * @param {{ left: number, right: number, top: number, bottom: number }} box 会場の箱
 * @param {{ width: number, height: number }} faces
 * @param {{ height: number, covered: (x: number, y: number) => boolean }} page
 * @returns {string} 立てる所が無ければ空
 */
export function pickFaceSpot(box, faces, { height, covered }) {
  const lefts = {
    center: (box.left + box.right - faces.width) / 2,
    left: box.left + 12,
    right: box.right - 12 - faces.width
  };
  const fits = (/** @type {number} */ top) => top >= 0 && top + faces.height <= height;
  const over = box.top - 4 - faces.height;
  const under = box.bottom + 4;
  if (!fits(over) && !fits(under)) return '';
  const top = fits(over) ? over : under;
  const count = (/** @type {number} */ left) => {
    let hits = 0;
    for (let x = left + STEP / 2; x < left + faces.width; x += STEP) {
      for (let y = top + STEP / 2; y < top + faces.height; y += STEP) if (covered(x, y)) hits += 1;
    }
    return hits;
  };
  let best = '';
  let least = Infinity;
  for (const [spot, left] of Object.entries(lefts)) {
    const hits = count(left);
    if (hits < least) [best, least] = [spot, hits];
    if (!least) break;
  }
  return best;
}

/**
 * @param {HTMLElement} root 3人の顔(.nlcl-stage)
 * @param {HTMLElement} box 会場の箱
 * @param {{ corner?: boolean }} [at] corner=ふだんは画面の右上に立つ(ニコ生)。箱がそこまで上がってきた間だけ、箱に付いて立つ
 */
export function createCharaDockCarry(root, box, { corner = false } = {}) {
  const carry = createDragCarry(root);
  const onDock = () => root.dataset.over === 'dock';
  let held = false;
  let respelled = false;
  const settle = () => {
    if (held || !root.offsetWidth) return;
    if (corner) {
      const { top, right } = box.getBoundingClientRect();
      if (top < CORNER_BOTTOM_PX && right > innerWidth - 12 - root.offsetWidth) root.dataset.over = 'dock';
      else delete root.dataset.over;
    }
    if (!onDock()) return;
    const own = root.closest('.nlsb-root');
    const at = pickFaceSpot(box.getBoundingClientRect(), { width: root.offsetWidth, height: root.offsetHeight }, {
      height: innerHeight,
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
      if (by) {
        if (!onDock()) return;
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
        return;
      }
      if (held) {
        held = false;
        carry.end();
        for (const p of ['right', 'bottom', 'top', 'left', 'position-try-fallbacks']) root.style.removeProperty(p);
        // ブラウザは前に立った側を覚えていて、つかんで離すまでが1コマに収まると、箱を下ろしても顔が下に残る。
        // 指定の値が前と変われば忘れるので、離すたびに同じ意味の別の書き方へ替える
        respelled = !respelled;
        if (respelled) root.style.positionTryFallbacks = '--nlcl-under-dock, --nlcl-under-dock';
      }
      settleSoon();
    }
  };
}
