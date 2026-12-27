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
/** 別ウィンドウの左上から持ち手までのおおよその距離(離した点の下に持ち手が来るように) */
export const VENUE_WINDOW_GRAB = Object.freeze({ x: 120, y: 90 });
const MAX = 8000;
/** 会場の別ウィンドウの、既定の大きさと、これより小さければ覚えた値を信じない下限 */
export const VENUE_WINDOW_SHAPE = Object.freeze({ ...VENUE_WINDOW_DEFAULT, minWidth: 320, minHeight: 240 });
/** PICK UP だけの別ウィンドウ。横長の小さい窓で使うので下限も小さい */
export const KEY_PICKUP_WINDOW_GEOMETRY = 'nls_pickup_window_geometry_v1';
/** PICK UP の窓を開く・運ぶ裏方への頼み */
export const OPEN_PICKUP_WINDOW_MSG = 'NLS_OPEN_PICKUP';
/** PICK UP の窓が会場のタブへつなぐときの名前 */
export const PICKUP_WINDOW_PORT = 'nls-pickup-window';
export const PICKUP_WINDOW_SHAPE = Object.freeze({ width: 560, height: 220, minWidth: 240, minHeight: 100 });

/** @param {unknown} v */
const int = (v) => (typeof v === 'number' && Number.isFinite(v) ? Math.round(v) : null);

/**
 * chrome.windows.create に渡す引数。覚えた形が壊れていれば今までの大きさで、位置は Chrome 任せ。
 * at(会場を窓の外へ引っぱって離した画面上の点)があれば、持ち手がその点の下に来る位置に開く(別のモニターでも)。
 * @param {string} url
 * @param {unknown} saved
 * @param {unknown} [at] { x, y }(画面の座標)
 * @param {typeof VENUE_WINDOW_SHAPE} [shape]
 */
export function buildVenueWindowOptions(url, saved, at, shape = VENUE_WINDOW_SHAPE) {
  const o = saved && typeof saved === 'object' ? /** @type {Record<string, unknown>} */ (saved) : {};
  const p = at && typeof at === 'object' ? /** @type {Record<string, unknown>} */ (at) : {};
  const w = int(o.width);
  const h = int(o.height);
  const atX = int(p.x);
  const atY = int(p.y);
  const dropped = atX !== null && atY !== null;
  const left = dropped ? atX - VENUE_WINDOW_GRAB.x : int(o.left);
  const top = dropped ? atY - VENUE_WINDOW_GRAB.y : int(o.top);
  /** @type {{ url: string, type: 'popup', width: number, height: number, left?: number, top?: number }} */
  const opts = {
    url: String(url || ''),
    type: 'popup',
    width: w !== null && w >= shape.minWidth && w <= MAX ? w : shape.width,
    height: h !== null && h >= shape.minHeight && h <= MAX ? h : shape.height
  };
  if (left !== null && top !== null && Math.abs(left) < MAX && Math.abs(top) < MAX) {
    opts.left = left;
    opts.top = top;
  }
  return opts;
}

/**
 * 離した点に開くときの置き方の候補(先頭から試す)。Chrome は窓の半分以上が画面に入らない位置を断るので、
 * そのときは点を真ん中にし、それでもだめなら小さくする。どれも同じ点の上=ほかのモニターで離したのに元のモニターへ開かない。
 * @param {ReturnType<typeof buildVenueWindowOptions>} opts
 * @param {unknown} [at] { x, y }(画面の座標)
 */
export function venueWindowPlacements(opts, at) {
  const p = at && typeof at === 'object' ? /** @type {Record<string, unknown>} */ (at) : {};
  const x = int(p.x);
  const y = int(p.y);
  const free = { ...opts };
  delete free.left;
  delete free.top;
  if (opts.left === undefined) return [free];
  if (x === null || y === null) return [opts, free];
  const centered = (/** @type {number} */ width, /** @type {number} */ height) => ({ ...free, width, height, left: Math.round(x - width / 2), top: Math.round(y - height / 2) });
  return [opts, centered(opts.width, opts.height), centered(Math.min(opts.width, 480), Math.min(opts.height, 360)), free];
}

/**
 * 今の窓の形。覚える値として妥当でなければ null。
 * @param {{ outerWidth: number, outerHeight: number, screenX: number, screenY: number }} win
 * @param {{ minWidth: number, minHeight: number }} [shape]
 */
export function readVenueWindowGeometry(win, shape = VENUE_WINDOW_SHAPE) {
  const g = { width: int(win.outerWidth), height: int(win.outerHeight), left: int(win.screenX), top: int(win.screenY) };
  if (g.width === null || g.height === null || g.width < shape.minWidth || g.height < shape.minHeight) return null;
  return g;
}

/** ページの横のふちをこれだけ越えたら、横の欄の上とみなす。窓の枠(8px ほど)と、ふちへ寄せただけの手の行き過ぎは数えない */
const BESIDE_PAGE_PX = 40;

/**
 * 画面上の点が窓(ブラウザのウィンドウ)の外か。会場を窓の外まで引っぱったかの判定。
 * 同じモニターの下や右のタスクバーの上は外に数えない(最大化した窓で会場を下へ寄せただけで別の窓にしない)。
 * 横の欄(サイドパネル)の上は、窓の内側でもページの外なので外に数える。ページの絵は横の欄の裏に隠れて、そこで止まってしまう。
 * @param {{ x: number, y: number, pageX?: number }} pt screenX / screenY と、ページの中での横の位置(clientX)
 * @param {{ innerWidth?: number, outerWidth: number, outerHeight: number, screenX: number, screenY: number, screen?: { width: number, height: number, availWidth: number, availHeight: number, availLeft?: number, availTop?: number } }} win
 */
export function isOutsideVenueWindow(pt, win) {
  const x = Number(pt?.x);
  const y = Number(pt?.y);
  if (!Number.isFinite(x) || !Number.isFinite(y)) return false;
  const s = win.screen;
  if (s) {
    const dx = x - (s.availLeft ?? 0);
    const dy = y - (s.availTop ?? 0);
    const onScreen = dx >= 0 && dy >= 0 && dx < s.width && dy < s.height;
    if (onScreen && (dx >= s.availWidth || dy >= s.availHeight)) return false;
  }
  const over = Math.max(-Number(pt.pageX), Number(pt.pageX) - Number(win.innerWidth)); // 数が無ければ NaN=数えない
  if (over > BESIDE_PAGE_PX) return true;
  return x < win.screenX || y < win.screenY || x >= win.screenX + win.outerWidth || y >= win.screenY + win.outerHeight;
}

/**
 * 別ウィンドウを持ち手で動かしている間の窓の位置。つかんだ時の窓の位置に、ポインタの動いた分を足す。
 * @param {{ left: number, top: number, x: number, y: number }} start つかんだ時の窓の位置と画面上のポインタ
 * @param {{ x: number, y: number }} now 今の画面上のポインタ
 */
export function venueWindowDragPosition(start, now) {
  return { left: Math.round(start.left + now.x - start.x), top: Math.round(start.top + now.y - start.y) };
}

/** 窓を離してから、表示倍率による大きさの変化を見張る時間。 */
export const VENUE_WINDOW_SETTLE_MS = 1500;

/**
 * 表示倍率の違うモニターへ移って、窓の大きさが変わったか。倍率の違いは一番小さい組(150%と175%)でも約17%で、縦横が同じ割合で変わる。
 * background.js に同じ判定の写しがある。
 * @param {{ width: number, height: number }} size 運んでいた窓の大きさ
 * @param {{ width: number, height: number }} now
 */
export function isVenueWindowRescaled(size, now) {
  const wide = now.width / size.width;
  return Math.abs(wide - 1) > 0.1 && Math.abs(wide - now.height / size.height) < 0.05;
}
