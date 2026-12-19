/**
 * 【層】L0 判定層(純粋関数・I/O禁止)
 * 【この箱に入るもの】会場の別ウィンドウを開くときの大きさと位置の決定
 * 【この箱に入らないもの】fetch / storage / DOM / chrome.*
 * 【書けるstorageキー】なし
 * 【正本宣言】会場の別ウィンドウの形の判断根拠はこのファイルのみ
 *
 * venueWindowGeometry.js — 会場の別ウィンドウの大きさと位置を覚える。
 */
// 2026-12-19 りんく「複数ウィンドウつかっている・おなじウィンドウしかうごかせない・とにかく自由度ふやしたい」。
//   会場の箱は開いたページの窓の中でしか動かせない。別ウィンドウにすれば別の画面やモニターへ置けるので、
//   置いた場所と大きさを覚えて、次に開いたときも同じ所に出す。
// ★extension/background.js(手書き・import 不可)に同じ判定の写しがある。直すときは両方。

export const KEY_VENUE_WINDOW_GEOMETRY = 'nls_venue_window_geometry_v1';
/** 覚えた形が無いときの大きさ(今までの決め打ち) */
export const VENUE_WINDOW_DEFAULT = Object.freeze({ width: 1000, height: 720 });
const MIN_W = 320;
const MIN_H = 240;
const MAX = 8000;

/** @param {unknown} v */
const int = (v) => (typeof v === 'number' && Number.isFinite(v) ? Math.round(v) : null);

/**
 * chrome.windows.create に渡す引数。覚えた形が壊れていれば今までの大きさで、位置は Chrome 任せ。
 * @param {string} url
 * @param {unknown} saved
 */
export function buildVenueWindowOptions(url, saved) {
  const o = saved && typeof saved === 'object' ? /** @type {Record<string, unknown>} */ (saved) : {};
  const w = int(o.width);
  const h = int(o.height);
  const left = int(o.left);
  const top = int(o.top);
  /** @type {{ url: string, type: 'popup', width: number, height: number, left?: number, top?: number }} */
  const opts = {
    url: String(url || ''),
    type: 'popup',
    width: w !== null && w >= MIN_W && w <= MAX ? w : VENUE_WINDOW_DEFAULT.width,
    height: h !== null && h >= MIN_H && h <= MAX ? h : VENUE_WINDOW_DEFAULT.height
  };
  if (left !== null && top !== null && Math.abs(left) < MAX && Math.abs(top) < MAX) {
    opts.left = left;
    opts.top = top;
  }
  return opts;
}

/**
 * 今の窓の形。覚える値として妥当でなければ null。
 * @param {{ outerWidth: number, outerHeight: number, screenX: number, screenY: number }} win
 */
export function readVenueWindowGeometry(win) {
  const g = { width: int(win.outerWidth), height: int(win.outerHeight), left: int(win.screenX), top: int(win.screenY) };
  if (g.width === null || g.height === null || g.width < MIN_W || g.height < MIN_H) return null;
  return g;
}
