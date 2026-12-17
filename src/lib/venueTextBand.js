// venueTextBand.js — 動画の上で半透明の会場の文字を読ませる「文字の後ろの暗い帯」。
// 2026-12-17 りんく会議: 半透明は残し(動画が見える)、明るい画面でも暗い画面でも読めるように、
//   文字の後ろにだけ暗い帯を敷く。感情の吹き出しの色(明るい札)は変えない。全サービス共通。

/** 帯の濃さ(0〜1)。数字の段・発言欄は少し薄く、名前や見出しは濃く。 */
export const VENUE_TEXT_BAND_ALPHA = Object.freeze({ label: 0.86, bar: 0.74 });

/** 会場の style に足す。地(.nlsb-seating)の濃さは変えない。 */
export const VENUE_TEXT_BAND_CSS = `
  .nlsb-seating .nlsb-title,
  .nlsb-seating .nlsb-vgrid-caption,
  .nlsb-seating .nlsb-vgrid-feed,
  .nlsb-seating .nlsb-note,
  .nlsb-seating .nlsb-vgrid-mood-label,
  .nlsb-seating .nlsb-atm-slim__voice {
    background: rgb(9 13 19 / ${Math.round(VENUE_TEXT_BAND_ALPHA.label * 100)}%);
    border-radius: 6px;
    padding: 1px 6px;
    color: #f2f6fb;
  }
  .nlsb-toprow .nlsb-topbar-cell .nl-story-userlane-meta {
    background: rgb(9 13 19 / ${Math.round(VENUE_TEXT_BAND_ALPHA.label * 100)}%);
  }
  .nlsb-seating > .nlsb-header,
  .nlsb-seating > .nlsb-compose,
  .nlsb-seating > .nlsb-foldbar {
    background: rgb(9 13 19 / ${Math.round(VENUE_TEXT_BAND_ALPHA.bar * 100)}%);
  }
`;
