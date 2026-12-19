// 会場の席の顔(<img>)を小さな箱で包み、顔画像が届くたび・顔の見た目が切り替わるたびに会場全体が組み直されるのを止める
// (2026-12-05 遅い PC)。
//
// なぜ: 席のタイル(.nl-story-userlane-cell)は横並び(flex)。
//   (1) flex の子の <img> は、CSS で 44px に固定していても、画像の元の大きさが分かった瞬間に組み直しを求める
//       (Chromium: flex の子の画像は元の大きさを使う)。
//   (2) 顔の読み込み結果で付け外しする代わりの顔の印(nl-avatar--tv-fallback・余白が変わる)も組み直しを求める。
//   組み直しは「親が区切り(大きさが中身に左右されない・自分の層を持つ・flex の子でない)」になるまで祖先へさかのぼる。
//   flex の子は区切りになれないため、文書全体(約1万要素)を毎回組み直していた
//   (CPU 4倍遅く・約1100人: 50ms 超の組み直しが 60秒に約65回・1回 最長 約500ms)。
// どうする: cell > 外箱(flex の子) > 内箱(区切り: 大きさ固定・contain: size layout・position: relative) > <img>。
//   内箱の大きさは顔と同じ CSS 変数で決める(会場の段の顔の大きさの規則と同じ条件で並べる)。
//   見た目は変えない: 画像の CSS(大きさ・丸み・枠・影・アニメ)は画像に残る。contain に paint を入れない=影やふくらみを切らない。
// タイル本体の正本(personTileDom.js)は触らない(凍結)。会場が席を包むとき(wrapTileEl)にだけ使う。

export const VENUE_SEAT_FACE_BOX_CLASS = 'nlsb-face-box';

/** 会場の CSS に足す規則。内箱の大きさは .nlsb-venue-lane-stack の顔の大きさの規則(width/height)と同じ条件・同じ変数。 */
export const VENUE_SEAT_FACE_BOX_CSS = `
  .${VENUE_SEAT_FACE_BOX_CLASS} {
    display: block;
    flex: 0 0 auto;
    line-height: 0;
  }
  .${VENUE_SEAT_FACE_BOX_CLASS}__in {
    display: block;
    position: relative;
    contain: size layout style;
    width: var(--nl-lane-avatar);
    height: var(--nl-lane-avatar);
  }
  .nlsb-venue-lane-stack .nl-story-userlane-cell[data-thumb="0"] .${VENUE_SEAT_FACE_BOX_CLASS}__in {
    width: var(--nl-lane-avatar-anon);
    height: var(--nl-lane-avatar-anon);
  }
  .${VENUE_SEAT_FACE_BOX_CLASS}__in > .nl-story-userlane-avatar {
    display: block;
  }
  .${VENUE_SEAT_FACE_BOX_CLASS}__in > .nl-influence-face {
    display: block;
    position: relative;
    width: 100%;
    height: 100%;
  }
  .${VENUE_SEAT_FACE_BOX_CLASS}__in > .nl-influence-face > .nl-story-userlane-avatar {
    display: block;
  }
  /* 応援者トップの顔も同じ札(顔の右下に重ねる。名前の行を押し出さない) */
  .nlsb-topbar-cell .nl-influence-face {
    display: inline-block;
    position: relative;
    line-height: 0;
  }
  :is(.${VENUE_SEAT_FACE_BOX_CLASS}__in, .nlsb-topbar-cell) .nl-influence-tag {
    position: absolute;
    right: 0;
    bottom: 0;
    padding: 0 2px;
    border-radius: 3px;
    background: #8a6410;
    color: #fff8e6;
    font-size: 9px;
    line-height: 1.2;
    font-weight: 700;
    max-width: 100%;
    overflow: hidden;
    white-space: nowrap;
    pointer-events: none;
  }
  :is(.${VENUE_SEAT_FACE_BOX_CLASS}__in, .nlsb-topbar-cell) .nl-influence-tag.is-quiet {
    background: #3c4450;
    color: #f4f6f8;
    font-weight: 500;
  }
`;

/**
 * タイルの直下にある顔を箱で包む。もう包んであれば何もしない(使い回したタイルで毎回呼んでよい)。
 * 人数の印(.nl-influence-face)が顔を包んでいるときは、印ごと箱の中へ移す。
 * 印のまま flex の子に残すと、画像が届くたびに会場全体の組み直しが戻る。
 * 同じ要素を動かすだけ=読み込み中の画像・失敗時の代わりの顔への差し替え(load/error)はそのまま効く。
 * @param {Element|null|undefined} tileEl
 * @returns {void}
 */
export function boxVenueSeatFace(tileEl) {
  const first = tileEl && tileEl.firstElementChild;
  if (!first || first.classList.contains(VENUE_SEAT_FACE_BOX_CLASS)) return;
  const face = first.classList.contains('nl-influence-face') ? first : null;
  const img = face
    ? Array.from(face.children).find((el) => el.tagName === 'IMG' && el.classList.contains('nl-story-userlane-avatar'))
    : first;
  if (!img || img.tagName !== 'IMG' || !img.classList.contains('nl-story-userlane-avatar')) return;
  const node = face || img;
  const doc = tileEl.ownerDocument;
  const box = doc.createElement('span');
  box.className = VENUE_SEAT_FACE_BOX_CLASS;
  const inner = doc.createElement('span');
  inner.className = `${VENUE_SEAT_FACE_BOX_CLASS}__in`;
  tileEl.insertBefore(box, node);
  box.appendChild(inner);
  inner.appendChild(node);
}
