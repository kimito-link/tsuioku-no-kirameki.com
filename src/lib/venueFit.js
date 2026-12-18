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
    /* 「全コメント集計・最大500席」の注記は狭い窓では出さない(席の場所を優先)。 */
    .nlsb-header .nlsb-note {
      display: none;
    }
    /* 数字の帯は1行にして横に流す(折り返すと席の場所を取る)。 */
    .nlsb-stat-strip {
      flex-wrap: nowrap;
      overflow-x: auto;
      scrollbar-width: thin;
    }
    .nlsb-stat {
      flex: none;
    }
    /* 読み上げの状態・案内は1行に収める(全文はマウスを乗せると出る)。 */
    .nlsb-voice-status,
    .nlsb-voice-gpu-tip {
      flex: 1 1 120px; /* 1行を占領せず、ボタンと同じ行に縮んで入る(長い案内で行が増えて席が見えなくなった) */
      min-width: 0;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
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
    /* 段の説明は1行に(段ごとに繰り返されるので、狭い窓では席の場所を優先する)。 */
    .nlsb-venue-lane-stack .nl-story-userlane-guide__text {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
  }
`;
