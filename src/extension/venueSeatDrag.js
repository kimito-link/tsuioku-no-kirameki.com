// 席の上を押したまま動かすと会場が縦に送れる。判定は lib の venueDragScroll.js。
// 押した直後には掴まない。動いてから掴むので、短いタップは今までどおり詳細が開く。
import { beginVenueDrag, endVenueDrag, initVenueDragState, updateVenueDrag } from '../lib/venueDragScroll.js';

/**
 * @param {HTMLElement} seatsHost
 */
export function bindVenueSeatDrag(seatsHost) {
  let venueDrag = initVenueDragState();
  const VENUE_DRAG_SWALLOW_MS = 400;
  const venueDragMaxScroll = () => Math.max(0, seatsHost.scrollHeight - seatsHost.clientHeight);
  /*
   * v0.1.1646: ドラッグ直後の click を飲み込む仕掛けは、click が来ないと【残り続けて】次の正規クリックを1回食っていた
   *   (ボタンを会場の外で離す=pointerleave、pointercancel、タッチのネイティブスクロールで終わる場合は click が来ない)。
   *   ・寿命を持たせる: 飲み込みは短時間(VENUE_DRAG_SWALLOW_MS)だけ。click は pointerup の直後に来るので十分。
   *   ・次の pointerdown でも必ず外す。
   */
  /** @type {{ fn: (ev: Event) => void, timer: number }|null} */
  let venueSwallow = null;
  const clearVenueSwallow = () => {
    if (!venueSwallow) return;
    seatsHost.removeEventListener('click', venueSwallow.fn, true);
    window.clearTimeout(venueSwallow.timer);
    venueSwallow = null;
  };
  /** @type {number | null} */
  let venueDragPointerId = null;
  seatsHost.addEventListener('pointerdown', (e) => {
    // 左ボタンのみ。スクロールバー上のドラッグは OS に任せる(配信操作を邪魔しない)。
    if (e.button !== 0) return;
    clearVenueSwallow(); // 前のドラッグの飲み込みが残っていても、新しい操作の click は通す
    venueDrag = beginVenueDrag(e.clientY, seatsHost.scrollTop, e.pointerType);
    seatsHost.classList.add('nlsb-is-grabbing');
    // 押した直後には掴まない。掴むと click の対象が席から会場へ変わり、短いタップで詳細が開かない。
    venueDragPointerId = e.pointerId;
  });
  seatsHost.addEventListener('dragstart', (e) => { e.preventDefault(); });
  seatsHost.addEventListener('pointermove', (e) => {
    if (!venueDrag.active) return;
    const r = updateVenueDrag(venueDrag, e.clientY, venueDragMaxScroll());
    venueDrag = r.state;
    if (venueDrag.moved) {
      // 動いたあとだけ掴む。顔のリンクが標準ドラッグで pointermove を奪っても、席の外まで送れる。
      try { seatsHost.setPointerCapture(e.pointerId); } catch { /* 掴めない環境でも席の中では動く */ }
      seatsHost.scrollTop = r.scrollTop;
      // ドラッグ中はテキスト選択を避ける。
      if (typeof e.preventDefault === 'function') e.preventDefault();
    }
  });
  const endVenueDragHandler = () => {
    const { state, wasDrag } = endVenueDrag(venueDrag);
    venueDrag = state;
    seatsHost.classList.remove('nlsb-is-grabbing');
    if (venueDragPointerId != null) {
      const id = venueDragPointerId;
      venueDragPointerId = null;
      try { if (seatsHost.hasPointerCapture(id)) seatsHost.releasePointerCapture(id); } catch { /* もう放している */ }
    }
    if (wasDrag) {
      // 直後の click(席リンク)を1回だけ飲み込む(ドラッグで指を離した位置のリンクへ飛ばない)。
      clearVenueSwallow();
      /** @param {Event} ev */
      const swallow = (ev) => {
        ev.stopPropagation();
        if (typeof ev.preventDefault === 'function') ev.preventDefault();
        clearVenueSwallow();
      };
      venueSwallow = { fn: swallow, timer: window.setTimeout(clearVenueSwallow, VENUE_DRAG_SWALLOW_MS) };
      seatsHost.addEventListener('click', swallow, true);
    }
  };
  seatsHost.addEventListener('pointerup', endVenueDragHandler);
  seatsHost.addEventListener('pointercancel', endVenueDragHandler);
  seatsHost.addEventListener('lostpointercapture', endVenueDragHandler);
  seatsHost.addEventListener('pointerleave', () => {
    if (venueDragPointerId != null && seatsHost.hasPointerCapture(venueDragPointerId)) return;
    endVenueDragHandler();
  });
}
