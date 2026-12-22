/**
 * 広い画面(iPad・Android のタブレット・開いた折りたたみ・横にしたスマホ)での WEB版の見せ方。
 *   アプリ(iOS / Android)もブラウザも同じページを開くので、広い画面用の決まりはここ1か所に置く。
 *
 * - 本体: 左に数字・場の空気・公式ランキング、右にコメント欄と応援者。1列の幅がスマホ1台ぶん以上になる幅から2列にする。
 * - 会場: 顔・名前・吹き出しを大きくし、席を中央に寄せる。席が最大の24人でも画面に収まる大きさのときだけ(横にしたスマホは対象外)。
 *
 * ★本体の条件に高さを入れない: Android は文字入力でキーボードのぶん窓が低くなり、打ち始めた瞬間に列が組み変わる。
 *
 * @module live-view-wide
 */

const STYLE = `
@media (width >= 740px){
  html #nlPopupPrimary{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));grid-template-rows:auto auto 1fr;column-gap:12px;align-items:start}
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
  html #lvWebVenue .v-seats{grid-template-columns:repeat(auto-fit,96px);max-height:none;justify-content:center;gap:64px 12px;padding-top:72px}
  html #lvWebVenue .v-seat img{width:80px;height:80px}
  html #lvWebVenue .v-seat .s-name{font-size:13px}
  html #lvWebVenue .v-bubble{max-width:280px;font-size:16px}
  html #lvWebVenue .v-title{font-size:17px}
  html #lvWebVenue .v-close{width:48px;height:48px;border-radius:24px}
}
`;

export function mountWideLayout() {
  if (document.getElementById('lvWebWideStyle')) return;
  const style = document.createElement('style');
  style.id = 'lvWebWideStyle';
  style.textContent = STYLE;
  document.head.appendChild(style);
}
