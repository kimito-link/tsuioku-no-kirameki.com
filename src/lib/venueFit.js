/**
 * 【層】L0 判定層(純粋関数・I/O禁止)
 * 【この箱に入るもの】会場を窓の大きさに合わせる決まり(しきい値・CSS・重なりの判定)
 * 【この箱に入らないもの】fetch / storage / DOM / chrome.*
 * 【書けるstorageキー】なし
 * 【正本宣言】会場の中身を窓の大きさで詰めるかどうかの判断根拠はこのファイルのみ
 */
// venueFit.js — 会場(ページの上に重ねる会場モード)を窓の大きさに合わせる決まりの正本(全サービス共通)。
//
// 2026-12-10 りんく(ツイキャスを横の欄を開いた狭い窓で見たスクショ)「会場モードに位置とかたかさを
//   ウィンドサイズでちょうせいしたほうがいいかも?」。実測(幅 580px・高さ 1100px の窓)で分かったこと:
//   - 会場の箱の高さは 48vh(映像を守る決まり・venueViewport.js)のまま正しく効いていた。
//   - 窮屈の正体は箱の中身。ヘッダー(発言欄・ボタン・数字の帯・案内)が折り返して箱の半分(271/528px)を取り、
//     席は 183px しか残らなかった。
//   - 「応援者トップ」の顔の列は、はみ出した分が右の公式ランキングの下へ潜って重なっていた
//     (列が自分で横に流れず、外側の帯がまとめて流れる作りだったため)。
//
// 決まり:
//   1. 箱は下端に固定・高さは 48vh(映像を守る決まり・正本は venueViewport.js)。ただし低い窓では
//      48vh だとヘッダーと応援者トップだけで埋まり席が見えない(高さ 600px の窓で席 24px)。
//      そこで「460px より低くはしない(窓の 66% まで)」の床を足す(12/13 に 400 から上げた)。高さ 959px 以上の窓では 48vh のまま。
//   2. 狭い窓・低い窓では中身を詰める(compact)。判定は会場の土台(.nlsb-root・窓と同じ大きさ)の
//      コンテナクエリ=CSS だけで決まる。JS の見張り・計測は足さない(遅い PC 基準)。
//   3. 応援者トップの顔の列は自分の幅の中だけで横に流す。公式ランキングとは重ならない(窓の大きさによらず)。
//
// 窓の大きさから compact かどうかを返す純関数は、計器(tests/e2e/venue-fit.spec.js)が
// 「この大きさなら詰めた形になっているはず」を確かめるために使う。CSS と同じ数を使う。

import { VENUE_MAX_HEIGHT_VH } from './venueViewport.js';

/**
 * 会場の箱の高さの床(px)。ヘッダー+応援者トップ(72px)+席1段以上が入る高さ。
 * 2026-12-13: 400 → 460。Twitch の実ページ(数字の帯・読み上げの案内が長い)では 400px だと
 * 高さ 800px 以下の窓で席の欄に説明1行(51px)しか見えず、顔が1つも出なかった(1280×800 でも1段目の上半分)。
 * 増やした分は窓の下の余白(64px→16px・下の CSS)から取るので、箱の上端はほとんど上がらない。
 */
export const VENUE_FIT_MIN_BOX_PX = 460;
/** 詰めた形のときの舞台の下の余白(px)。広い窓は 64px のまま。 */
export const VENUE_FIT_COMPACT_BOTTOM_GAP_PX = 16;
/** 床を窓の何 % までに抑えるか(とても低い窓で映像が全部隠れないように)。 */
export const VENUE_FIT_MIN_BOX_MAX_VH = 66;

/**
 * 会場の箱の最大の高さ(CSS の式)。stage の --nlsb-venue-max-h に入れる。
 * @param {number} [baseVh] 映像を守る高さ(vh・既定は venueViewport.js の 48)
 * @returns {string}
 */
export function venueBoxMaxHeightCss(baseVh = VENUE_MAX_HEIGHT_VH) {
  return `max(${baseVh}vh, min(${VENUE_FIT_MIN_BOX_PX}px, ${VENUE_FIT_MIN_BOX_MAX_VH}vh))`;
}

/**
 * {@link venueBoxMaxHeightCss} と同じ決まりを px で返す(計器・試験用)。
 * @param {number} viewportHeight 窓の内側の高さ(px)
 * @param {number} [baseVh]
 */
export function resolveVenueBoxMaxHeightPx(viewportHeight, baseVh = VENUE_MAX_HEIGHT_VH) {
  const h = Math.max(0, Number(viewportHeight) || 0);
  return Math.max((h * baseVh) / 100, Math.min(VENUE_FIT_MIN_BOX_PX, (h * VENUE_FIT_MIN_BOX_MAX_VH) / 100));
}

/** これ以下の幅(px・窓の幅)なら詰めた形。 */
export const VENUE_FIT_COMPACT_MAX_WIDTH_PX = 800;
/** 応援者トップの帯に3つ並べられない幅(スマホ) */
export const VENUE_FIT_PHONE_MAX_WIDTH_PX = 460;
/** これ以下の高さ(px・窓の高さ)なら詰めた形。 */
export const VENUE_FIT_COMPACT_MAX_HEIGHT_PX = 720;

/**
 * @param {{ width: number, height: number }} viewport 窓の内側の大きさ(px)
 * @returns {'compact' | 'roomy'}
 */
export function resolveVenueFit(viewport) {
  const w = Number(viewport?.width) || 0;
  const h = Number(viewport?.height) || 0;
  return w <= VENUE_FIT_COMPACT_MAX_WIDTH_PX || h <= VENUE_FIT_COMPACT_MAX_HEIGHT_PX ? 'compact' : 'roomy';
}

/**
 * @typedef {{ name: string, rect: { x: number, y: number, width: number, height: number } }} VenueFitBox
 */

/**
 * 互いに重なってはいけない箱の組から、重なっている組を返す(計器用)。
 * 1px 以下の接し方は重なりとみなさない(縁の丸め)。
 * @param {VenueFitBox[]} boxes
 * @param {number} [tolerancePx=1]
 * @returns {{ a: string, b: string, overlapPx: number }[]}
 */
export function findVenueOverlaps(boxes, tolerancePx = 1) {
  const list = Array.isArray(boxes) ? boxes.filter((b) => b && b.rect && b.rect.width > 0 && b.rect.height > 0) : [];
  const out = [];
  for (let i = 0; i < list.length; i += 1) {
    for (let j = i + 1; j < list.length; j += 1) {
      const a = list[i].rect;
      const b = list[j].rect;
      const ow = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x);
      const oh = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y);
      if (ow > tolerancePx && oh > tolerancePx) {
        out.push({ a: list[i].name, b: list[j].name, overlapPx: Math.round(ow * oh) });
      }
    }
  }
  return out;
}

/**
 * @typedef {{ name: string, rect: { x: number, y: number, width: number, height: number }, containerRect?: { x: number, y: number, width: number, height: number }, scrollHeight?: number, clientHeight?: number }} VenueClipTarget
 */

/**
 * 親枠から上下にはみ出して切れている要素、または overflow:hidden で中身が縦に溢れている要素を返す(計器用)。
 * 1px 以下の丸め誤差は見切れとみなさない。
 * @param {VenueClipTarget[]} items
 * @param {number} [tolerancePx=1]
 * @returns {{ name: string, clippedTop: number, clippedBottom: number, selfOverflowY: number }[]}
 */
export function findVenueClippings(items, tolerancePx = 1) {
  const list = Array.isArray(items) ? items : [];
  const out = [];
  for (const item of list) {
    if (!item || !item.rect || item.rect.width <= 0 || item.rect.height <= 0) continue;
    let clippedTop = 0;
    let clippedBottom = 0;
    if (
      item.containerRect &&
      Number.isFinite(item.containerRect.y) &&
      Number.isFinite(item.containerRect.height) &&
      item.containerRect.height >= 0
    ) {
      clippedTop = Math.max(0, item.containerRect.y - item.rect.y);
      clippedBottom = Math.max(0, (item.rect.y + item.rect.height) - (item.containerRect.y + item.containerRect.height));
    }
    const selfOverflowY =
      typeof item.scrollHeight === 'number' && typeof item.clientHeight === 'number'
        ? Math.max(0, item.scrollHeight - item.clientHeight)
        : 0;
    if (clippedTop > tolerancePx || clippedBottom > tolerancePx || selfOverflowY > tolerancePx) {
      out.push({
        name: item.name,
        clippedTop: Math.round(clippedTop * 10) / 10,
        clippedBottom: Math.round(clippedBottom * 10) / 10,
        selfOverflowY: Math.round(selfOverflowY * 10) / 10
      });
    }
  }
  return out;
}

export const VENUE_TOPBAR_CSS = `/* 2026-07-01 会議(venue-role-separation フェーズ2): ひな壇上部「応援者トップNバー」。
     密集会場でも上位が必ず大きく見える。2026-12-18: 固定 height:72px + content-box で 2行目やメダルが
     切れていたため、box-sizing:border-box と min-height による自然高さ(折り返し・ズーム・横スクロールバーでも見切れない)へ統一。 */
  .nlsb-topbar,
  .nlsb-topbar *,
  .nlsb-topbar *::before,
  .nlsb-topbar *::after {
    box-sizing: border-box;
  }
  .nlsb-topbar {
    grid-area: topbar;
    display: flex;
    align-items: center;
    gap: 10px;
    box-sizing: border-box;
    min-height: 84px;
    padding: 6px 14px;
    overflow-x: auto;
    overflow-y: hidden;
    background: linear-gradient(180deg, rgb(255 210 110 / 10%), rgb(14 19 27 / 0%));
    border-bottom: 1px solid rgb(255 255 255 / 6%);
    scrollbar-width: thin;
  }
  .nlsb-topbar[hidden] { display: none; }
  .nlsb-topbar-label {
    flex: 0 0 auto;
    display: flex;
    flex-direction: column;
    gap: 4px;
    font-size: 11px;
    font-weight: 700;
    color: #ffd88a;
    line-height: 1.2;
  }
  .nlsb-topbar-mode {
    padding: 3px 6px;
    border: 1px solid rgb(255 216 138 / 35%);
    border-radius: 4px;
    background: none;
    color: inherit;
    font: inherit;
    white-space: nowrap;
    cursor: pointer;
    opacity: 0.55;
  }
  .nlsb-topbar-mode[aria-pressed="true"] {
    background: rgb(255 216 138 / 15%);
    opacity: 1;
  }
  .nlsb-topbar-empty {
    margin: 0;
    font-size: 12px;
    color: rgb(255 255 255 / 70%);
  }
  .nlsb-topbar-list {
    display: flex;
    align-items: center;
    gap: 10px;
    flex: 1 1 auto;
    min-width: 0;
    padding: 2px 2px 4px;
    /* 狭い窓では右の公式の貢献度の下へ顔がもぐっていた。入りきらない顔は右端で薄くして切る */
    overflow: hidden;
    mask-image: linear-gradient(to right, #000 calc(100% - 24px), transparent);
  }
  .nlsb-topbar-cell {
    position: relative;
    flex: 0 0 auto;
    width: 58px;
  }
  /* トップバーのアバターは席より大きく主役感を出す(顔=買った本物タイル buildPersonTileEl 流用)。 */
  .nlsb-topbar-cell .nl-story-userlane-cell {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 2px;
    width: 100%;
  }
  .nlsb-topbar-cell .nl-story-userlane-avatar {
    width: 44px;
    height: 44px;
    border-radius: 50%;
    object-fit: cover;
    border: 2px solid rgb(255 255 255 / 25%);
  }
  .nlsb-topbar-cell .nl-story-userlane-meta {
    max-width: 58px;
    overflow: hidden;
    font-size: 10px;
    line-height: 1.15;
    text-align: center;
    white-space: nowrap;
    text-overflow: ellipsis;
  }
  /* 影響力の数字は顔の右下に重ねる(席と同じ札)。包みに大きさが無いと数字が顔の下へ落ちて並びが崩れる。 */
  .nlsb-topbar-cell .nl-influence-face {
    position: relative;
    display: block;
    width: 44px;
    height: 44px;
  }
  .nlsb-topbar-cell .nl-influence-tag {
    position: absolute;
    right: 0;
    bottom: 0;
    padding: 0 3px;
    border-radius: 3px;
    background: #8a6410;
    color: #fff8e6;
    font-size: 10px;
    line-height: 1.2;
    font-weight: 700;
    white-space: nowrap;
    pointer-events: none;
  }
  .nlsb-topbar-cell .nl-influence-tag.is-quiet {
    background: #3c4450;
    color: #f4f6f8;
    font-weight: 500;
  }
  /* いいねの順の数。影響力の数字と同じ顔の右下 */
  .nlsb-topbar-likes {
    position: absolute;
    top: 32px;
    right: 4px;
    padding: 0 3px;
    border-radius: 3px;
    background: #3c4450;
    color: #f4f6f8;
    font-size: 10px;
    line-height: 1.3;
    white-space: nowrap;
    pointer-events: none;
  }
  /* 上位3位は金・銀・銅の縁 + 順位バッジ(席と同じ🥇🥈🥉)。静的=ピカピカしない。 */
  .nlsb-topbar-cell[data-venue-rank] .nl-story-userlane-avatar { border-width: 3px; }
  .nlsb-topbar-cell[data-venue-rank='1'] .nl-story-userlane-avatar { border-color: #ffcf5a; }
  .nlsb-topbar-cell[data-venue-rank='2'] .nl-story-userlane-avatar { border-color: #d8dde6; }
  .nlsb-topbar-cell[data-venue-rank='3'] .nl-story-userlane-avatar { border-color: #e0a878; }
  .nlsb-topbar-cell[data-venue-rank]::after {
    position: absolute;
    top: 0;
    right: 0;
    z-index: 2;
    font-size: 14px;
    line-height: 1;
    text-shadow: 0 1px 2px rgb(0 0 0 / 55%);
    pointer-events: none;
  }
  .nlsb-topbar-cell[data-venue-rank='1']::after { content: '🥇'; }
  .nlsb-topbar-cell[data-venue-rank='2']::after { content: '🥈'; }
  .nlsb-topbar-cell[data-venue-rank='3']::after { content: '🥉'; }`;

export const VENUE_FIT_CSS = `
  /* 2026-12-10 venueFit.js: 会場を窓の大きさに合わせる(全サービス共通・正本は src/lib/venueFit.js)。 */
  /* 窓と同じ大きさの会場の土台(.nlsb-root・fixed で inset 0・余白なし)を物差しにする。
     舞台(.nlsb-stage)は余白を持つので、それを物差しにすると窓の大きさとずれる。 */
  .nlsb-root {
    container: nlsb-venue / size;
  }
  /* 箱の幅は窓で決める(中身の長さで横に広がらない)。横に流す行(数字の帯・顔の列)はこの幅の中で流れる。 */
  .nlsb-seating {
    grid-template-columns: minmax(0, 1fr);
  }
  /* 応援者トップの顔の列は自分の幅の中で横に流す。外側の帯が流れると、はみ出した顔が右の公式ランキングの下へ潜る。 */
  .nlsb-topbar {
    overflow: hidden;
  }
  .nlsb-topbar-list {
    align-self: center;
    overflow-x: auto;
    overflow-y: hidden;
    scrollbar-width: thin;
    scrollbar-color: rgb(255 255 255 / 30%) transparent;
  }
  /* 縦書きの見出し「応援者トップ」が帯で2列に折れないように。 */
  .nlsb-topbar-label {
    font-size: 10px;
    letter-spacing: 0;
  }
  @container nlsb-venue (width <= ${VENUE_FIT_COMPACT_MAX_WIDTH_PX}px) or (height <= ${VENUE_FIT_COMPACT_MAX_HEIGHT_PX}px) {
    /* 窓の下の余白を詰め、その分を席に回す(床を上げても箱の上端がほとんど上がらない)。 */
    .nlsb-stage {
      padding-bottom: ${VENUE_FIT_COMPACT_BOTTOM_GAP_PX}px;
    }
    .nlsb-header {
      padding: 5px 10px;
      gap: 8px;
      row-gap: 4px;
    }
    /* 動画の席の「新しい順です。N人」も出さない(人数は一番上の「会場参加者」にある)。 */
    .nlsb-vgrid .nl-story-userlane-tier-hint {
      display: none;
    }
    .nlsb-topbar {
      min-height: 80px;
      padding: 4px 8px;
      gap: 6px;
    }
    .nlsb-topbar-official {
      max-width: 42%;
      min-width: 0;
    }
  }
  /* 幅が足りないときのイベントの順位は、この配信の順位だけ(上位の一覧まで出すと応援者の顔が1つも残らない)。背の低い窓では一覧も出す。 */
  @container nlsb-venue (width <= ${VENUE_FIT_COMPACT_MAX_WIDTH_PX}px) {
    .nlsb-topbar-event {
      max-width: 34%;
      min-width: 0;
      overflow: hidden;
    }
    .nlsb-topbar-event-self:not([hidden]) + .nlsb-topbar-event-rows {
      display: none;
    }
    .nlsb-topbar-official:has(+ .nlsb-topbar-event:not([hidden])) {
      min-width: 150px; /* 順位・顔・数の札・点が枠に収まる幅(12/27 実ページ) */
      max-width: 32%;
    }
  }
  /* スマホの幅では3つ並べると点が枠からはみ出すので、イベントの順位は下の段に全幅で出す(名前まで読める)。 */
  @container nlsb-venue (width <= ${VENUE_FIT_PHONE_MAX_WIDTH_PX}px) {
    .nlsb-topbar {
      flex-wrap: wrap;
    }
    .nlsb-topbar-list {
      flex-basis: 0;
    }
    .nlsb-topbar-event {
      flex: 1 0 100%;
      max-width: none;
    }
    .nlsb-topbar-event-self {
      flex-direction: row;
      align-items: baseline;
      gap: 10px;
    }
    .nlsb-topbar-official:has(+ .nlsb-topbar-event:not([hidden])) {
      max-width: 42%;
    }
  }
`;
