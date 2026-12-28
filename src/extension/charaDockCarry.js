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

/** PICK UP の吹き出しのしっぽ */
const PICKUP_TAIL_PX = 20;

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

/** 立ち位置ごとの左の端 */
const spotLefts = (/** @type {{ left: number, right: number }} */ box, /** @type {{ width: number }} */ faces) => ({
  center: (box.left + box.right - faces.width) / 2,
  left: box.left + 12,
  right: box.right - 12 - faces.width
});
/** 箱の上に立てなければ下 */
const spotTop = (/** @type {{ top: number, bottom: number }} */ box, /** @type {{ height: number }} */ faces) => (
  box.top - 4 - faces.height >= 0 ? box.top - 4 - faces.height : box.bottom + 4
);

/**
 * 重なりが一番少ない立ち位置。同じなら中央、次に左(右はチャット欄が流れていて、空いて見えてもすぐ埋まる)。
 * @param {{ left: number, right: number, top: number, bottom: number }} box 会場の箱
 * @param {{ width: number, height: number }} faces
 * @param {{ height: number, covered: (x: number, y: number) => boolean }} page
 * @returns {string} 立てる所が無ければ空
 */
export function pickFaceSpot(box, faces, { height, covered }) {
  const top = spotTop(box, faces);
  if (top + faces.height > height) return '';
  const count = (/** @type {number} */ left) => {
    let hits = 0;
    for (let x = left + STEP / 2; x < left + faces.width; x += STEP) {
      for (let y = top + STEP / 2; y < top + faces.height; y += STEP) if (covered(x, y)) hits += 1;
    }
    return hits;
  };
  let best = '';
  let least = Infinity;
  for (const [spot, left] of Object.entries(spotLefts(box, faces))) {
    const hits = count(left);
    if (hits < least) [best, least] = [spot, hits];
    if (!least) break;
  }
  return best;
}

/**
 * 立ち位置と、箱の下へ回るか。PICK UP は顔より前に出るので、箱の横幅いっぱいに重なるときは、PICK UP の無い側(箱の下か、PICK UP のさらに下)へ回る。
 * @param {{ left: number, right: number, top: number, bottom: number }} box 会場の箱
 * @param {{ width: number, height: number }} faces
 * @param {{ height: number, covered: (x: number, y: number) => boolean }} page
 * @param {{ left: number, right: number, top: number, bottom: number } | undefined} pickup 出ていなければ大きさ 0 か undefined
 * @returns {{ spot: string, under: boolean }}
 */
export function placeFaces(box, faces, { height, covered }, pickup) {
  const inPickup = (/** @type {number} */ x, /** @type {number} */ y) => !!pickup && x > pickup.left && x < pickup.right && y > pickup.top && y < pickup.bottom;
  const page = { height, covered: (/** @type {number} */ x, /** @type {number} */ y) => inPickup(x, y) || covered(x, y) };
  const spot = /** @type {'' | 'center' | 'left' | 'right'} */ (pickFaceSpot(box, faces, page));
  if (!spot || !pickup) return { spot, under: false };
  const [left, top] = [spotLefts(box, faces)[spot], spotTop(box, faces)];
  const hidden = left < pickup.right && left + faces.width > pickup.left && top < pickup.bottom && top + faces.height > pickup.top;
  const below = hidden && pickFaceSpot({ ...box, top: 0, bottom: Math.max(box.bottom, pickup.bottom + PICKUP_TAIL_PX) }, faces, page);
  return below ? { spot: below, under: true } : { spot, under: false };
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
    const pickup = own?.querySelector('.nlsb-pickup');
    if (pickup && !pickupSize) (pickupSize = new ResizeObserver(onPickupSize)).observe(pickup);
    const { spot, under } = placeFaces(box.getBoundingClientRect(), { width: root.offsetWidth, height: root.offsetHeight }, {
      height: innerHeight,
      covered: (x, y) => isPressableAt(x, y, own)
    }, pickup?.getBoundingClientRect());
    if (spot) root.dataset.spot = spot;
    root.toggleAttribute('data-under', under);
  };
  /** @type {ResizeObserver | undefined} */
  let pickupSize;
  /** PICK UP が後から出た・消えた・伸びたとき。発言のたびに呼ばれるので、顔に掛かったときと消えたときだけ選び直す */
  const onPickupSize = (/** @type {ResizeObserverEntry[]} */ [{ target }]) => {
    if (held || !onDock()) return;
    const [p, f] = [target.getBoundingClientRect(), root.getBoundingClientRect()];
    if (p.height ? p.left < f.right && p.right > f.left && p.top < f.bottom && p.bottom > f.top : root.hasAttribute('data-under')) settleSoon();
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
