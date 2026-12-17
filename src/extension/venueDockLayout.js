// タイトルと応援者を席の上、操作と発言欄を箱の下に置く。
// 箱の高さの上限は venueFit.js のまま。しまうボタンは .nlsb-header に残す。

export const VENUE_DOCK_LAYOUT_CSS = `
  .nlsb-toprow {
    grid-area: top;
    display: flex;
    align-items: center;
    min-width: 0;
    box-sizing: border-box;
    border-bottom: 1px solid rgb(255 255 255 / 8%);
    background: rgb(14 19 27 / 55%);
  }
  .nlsb-toprow > .nlsb-title {
    flex: 0 1 180px;
    padding: 4px 8px 4px 14px;
    min-width: 0;
  }
  .nlsb-toprow > .nlsb-topbar {
    flex: 1 1 auto;
    min-width: 0;
    border-bottom: 0;
    background: transparent;
  }
  .nlsb-seating > .nlsb-compose {
    grid-area: compose;
    width: 100%;
    box-sizing: border-box;
    padding: 2px 14px 4px;
    border-top: 1px solid rgb(255 255 255 / 8%);
  }
  .nlsb-seating > .nlsb-seats-top-btn { grid-area: seats; }
  /* 2026-12-17: どの大きさ(小・普通・大・特大)でも、コメントの所の縦スクロールバーの場所を空けて見えるようにする */
  .nlsb-seats {
    scrollbar-gutter: stable;
  }
  .nlsb-seating > .nlsb-seats-hint {
    grid-area: seats;
    align-self: end;
    justify-self: start;
    width: auto;
    pointer-events: none;
  }
`;

/**
 * @param {{
 *   seating: HTMLElement,
 *   title: Node,
 *   topBar: Node,
 *   seatsHost: Node,
 *   scrollBits: Node[],
 *   header: Node,
 *   composeBox: Node | null
 * }} parts
 */
export function placeVenueDock(parts) {
  const toprow = parts.seating.ownerDocument.createElement('div');
  toprow.className = 'nlsb-toprow';
  toprow.append(parts.title, parts.topBar);
  parts.seating.append(toprow, parts.seatsHost, ...parts.scrollBits, parts.header, ...(parts.composeBox ? [parts.composeBox] : []));
}
