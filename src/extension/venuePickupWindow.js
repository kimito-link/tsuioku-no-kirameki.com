// venuePickupWindow.js — PICK UP だけの別ウィンドウ(pickup.html)の、会場側の口。全サービス共通。
//   選ぶのも消すのも会場の枠1つ。窓は、枠が変わるたびに同じ中身を受け取って写すだけ。
//   窓とは会場のタブに直接つながる。どちらかが閉じれば切れて、窓が閉じるか、枠がページへ戻る。
import { readNameInfluenceBadge } from '../lib/influenceBadge.js';
import { venuePickupShownView } from '../lib/venuePickupBanner.js';
import { OPEN_PICKUP_WINDOW_MSG, PICKUP_WINDOW_PORT } from '../lib/venueWindowGeometry.js';

/**
 * @param {{ root: HTMLElement, meta: HTMLElement }} els 会場の PICK UP の枠
 * @param {() => void} onChange 窓へ出た・戻った
 */
export function createVenuePickupWindow(els, onChange) {
  const { root, meta } = els;
  const runtime = globalThis.chrome?.runtime;
  /** @type {chrome.runtime.Port | null} */
  let port = null;
  /** @type {((who: any) => void) | undefined} */
  let openWho;
  const send = () => port?.postMessage({ view: venuePickupShownView(root), mark: readNameInfluenceBadge(meta) });
  const observer = new MutationObserver(send);
  const disconnect = () => {
    port?.disconnect();
    port = null;
    observer.disconnect();
    root.removeAttribute('data-out');
    onChange();
  };
  runtime?.onConnect?.addListener((next) => {
    if (next.name !== PICKUP_WINDOW_PORT) return;
    port?.disconnect(); // 出しておく窓は1つ
    port = next;
    root.setAttribute('data-out', '1');
    observer.observe(root, { childList: true, subtree: true, attributeFilter: ['data-nl-pickup-key', 'data-nl-pickup-avatar'] });
    next.onMessage.addListener((msg) => { if (msg.who) openWho?.(msg.who); });
    next.onDisconnect.addListener(() => { if (port === next) disconnect(); });
    send();
    onChange();
  });
  /** @param {object} [extra] つかんだまま運ぶときの位置(carryVenueWindow) */
  const request = async (extra) => runtime?.sendMessage({ type: OPEN_PICKUP_WINDOW_MSG, ...extra });
  return {
    /** 窓で顔や名前を押したとき、会場に開くもの。 @param {((who: any) => void) | undefined} fn */
    onWho: (fn) => { openWho = fn; },
    request,
    open: () => { request().catch(() => {}); }, // 開けなかったら枠はページに出たまま
    isOut: () => !!port,
    close: () => { if (port) disconnect(); }
  };
}
