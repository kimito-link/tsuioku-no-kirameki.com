/**
 * 広い画面(iPad・Android のタブレット・開いた折りたたみ・横にしたスマホ)での WEB版の見せ方。
 *   アプリ(iOS / Android)もブラウザも同じページを開くので、広い画面用の決まりはここ1か所に置く。
 *
 * - 本体: 左に数字・場の空気・公式ランキング、右にコメント欄と応援者。1列の幅がスマホ1台ぶん以上になる幅から2列にする。
 * - 会場: 顔・名前・吹き出しを大きくし、席を中央に寄せる。横にしたスマホは対象外。何人座れるかは会場が枠から数える。
 * - 会場を開いている間: 会場と数字の画面(=本体のページ)を並べる。横は左に会場・右に数字、縦は上に会場・下に数字。
 *   何をどちらに出すかは拡張と同じ(正本 src/lib/panelPresence.js)。会場にある応援者トップ・席は、数字の側でしまう。
 *
 * ★本体の条件に高さを入れない: Android は文字入力でキーボードのぶん窓が低くなり、打ち始めた瞬間に列が組み変わる。
 *
 * @module live-view-wide
 */

import { POP_SPLIT_CLASS, POP_SPLIT_CSS } from '../src/lib/panelPresence.js';

/** 会場と数字を並べる画面。横にしたスマホ(低い)と、iPad の画面分割・スマホ縦(狭い)は並べない。 */
export const SIDE_BY_SIDE_MEDIA = '(width >= 600px) and (height >= 640px)';
/** 並んでいる間だけ html に付く印。 */
export const SIDE_BY_SIDE_CLASS = 'nl-lv-side-by-side';

const STYLE = `
@media (width >= 740px){
  html:not(.${SIDE_BY_SIDE_CLASS}) #nlPopupPrimary{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));grid-template-rows:auto auto 1fr;column-gap:12px;align-items:start}
  html #casterBanner{grid-column:1 / -1}
  html #liveStatCards{grid-column:1;grid-row:2 / span 2}
  html #nlPopupPrimary>.nl-comment-compose--primary{grid-column:2;grid-row:2}
  html #nlPopupPrimary>.nl-stats{grid-column:2;grid-row:3}
  /* 横に何も出ていない順位表は、右の空き(92px)を取らずに札を並べる */
  html #northStarLanes .nl-north-star-lane__shell:not(:has(>.nl-north-star-lane__rail:not([hidden]),>.nl-north-star-lane__gadget--summary:not([hidden]))){grid-template-columns:minmax(0,1fr)}
  /* 「1時間0分」を2行に折らない */
  html .nl-official-nico-stats__row{grid-template-columns:repeat(5,minmax(auto,1fr))}
  html #officialStatNicoStreamAge{white-space:nowrap}
}
@media ((width >= 740px) and (height >= 800px)) or ((width >= 1000px) and (height >= 680px)){
  html #lvWebVenue .v-seats{grid-template-columns:repeat(auto-fit,96px);justify-content:center;gap:48px 12px;padding-top:52px}
  html #lvWebVenue .v-seat img{width:72px;height:72px}
  html #lvWebVenue .v-seat :is(.s-name,.s-sub){font-size:13px}
  html #lvWebVenue .v-seats[data-few]{grid-template-columns:repeat(auto-fit,160px);gap:72px 24px}
  html #lvWebVenue .v-seats[data-few] img{width:128px;height:128px}
  html #lvWebVenue .v-seats[data-few] :is(.s-name,.s-sub){font-size:16px}
  html #lvWebVenue .v-top,html #lvWebVenue .v-top button{height:88px}
  html #lvWebVenue .v-top button{width:68px;font-size:12px}
  html #lvWebVenue .v-top img{width:52px;height:52px}
  html #lvWebVenue .v-pick{height:60px}
  html #lvWebVenue .v-pick .p-text{font-size:20px;line-height:28px}
  html #lvWebVenue .v-bubble{max-width:280px;font-size:14px}
  html #lvWebVenue .v-title{font-size:17px}
  html #lvWebVenue .v-close{width:48px;height:48px;border-radius:24px}
}
html.${SIDE_BY_SIDE_CLASS}{--lv-num-w:100vw;--lv-num-h:40dvh}
html.${SIDE_BY_SIDE_CLASS} body{position:fixed;inset:auto 0 0 auto;width:var(--lv-num-w);min-width:0;max-width:none;height:var(--lv-num-h);max-height:none;margin:0}
html.${SIDE_BY_SIDE_CLASS} #lvWebVenue{inset:0 0 var(--lv-num-h) 0}
html.${SIDE_BY_SIDE_CLASS} #lvWebDock{left:auto;width:var(--lv-num-w)}
html.${SIDE_BY_SIDE_CLASS} :is(#lvWebVenueBtn,#lvWebVenue :is(.nlsb-atm,.v-feedbox,.v-list)){display:none}
html.${SIDE_BY_SIDE_CLASS} #lvWebVenue .v-body{grid-template:minmax(0,1fr) / minmax(0,1fr)}
html.${SIDE_BY_SIDE_CLASS} #lvWebVenue .v-seats{display:grid}
@media (width >= 900px) and (orientation: landscape){
  html.${SIDE_BY_SIDE_CLASS}{--lv-num-w:max(30vw,340px);--lv-num-h:100dvh}
  html.${SIDE_BY_SIDE_CLASS} #lvWebVenue{inset:0 var(--lv-num-w) 0 0}
}
${POP_SPLIT_CSS}
`;

/**
 * @param {{ setOnToggle: (fn: (open: boolean) => void) => void }} [venue] 渡すと、会場を開いている間このページと並べる
 */
export function mountWideLayout(venue) {
  if (document.getElementById('lvWebWideStyle')) return;
  const style = document.createElement('style');
  style.id = 'lvWebWideStyle';
  style.textContent = STYLE;
  document.head.appendChild(style);

  if (!venue) return;
  const media = matchMedia(SIDE_BY_SIDE_MEDIA);
  let venueOpen = false;
  const apply = () => {
    // Android は文字入力でキーボードのぶん窓が低くなる。書いている間は並びを変えない(書く欄が会場の下に隠れる)。
    if (venueOpen && document.activeElement?.matches('input,textarea')) return;
    const on = venueOpen && media.matches;
    document.documentElement.classList.toggle(SIDE_BY_SIDE_CLASS, on);
    document.documentElement.classList.toggle(POP_SPLIT_CLASS, on);
  };
  media.addEventListener('change', apply);
  document.addEventListener('focusout', () => setTimeout(apply)); // 書き終わってから見直す
  venue.setOnToggle((open) => {
    venueOpen = open;
    apply();
  });
}
