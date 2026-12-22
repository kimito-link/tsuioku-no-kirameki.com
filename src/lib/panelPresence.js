/**
 * 【層】L0 判定層(純粋関数・I/O禁止)
 * 【この箱に入るもの】横の欄(POP)が開いている間の、会場側の見せ方(印の名前・CSS)と連絡の名前
 * 【この箱に入らないもの】fetch / storage / chrome.*
 * 【書けるstorageキー】なし
 * 【正本宣言】POP が開いている間に会場で何を出さないかはこのファイルのみ
 *
 * 2026-12-22 りんく「POPもひらいたとき、会場の実なども見やすさを調整したほうがいいかも?」:
 *   POP を開くと会場は幅も減るのに、記録・視聴者数・高評価・場の空気が両方に出て、席は1段しか残らなかった。
 *   POP に出ているものは会場で繰り返さず、その分を席に回す。POP を閉じれば元に戻る。
 */

/** 横の欄 → 前に出ているタブの会場。つながっている間が「開いている」。 */
export const PANEL_PRESENCE_PORT = 'nls-panel-presence';
/** 会場 → 横の欄。「このタブに会場ができた」。 */
export const PANEL_PRESENCE_HELLO = 'NLS_PANEL_PRESENCE_HELLO';
/** 開いている間 .nlsb-root に付く印。 */
export const PANEL_OPEN_CLASS = 'nlsb-panel-open';

export const VENUE_PANEL_OPEN_CSS = `
  .${PANEL_OPEN_CLASS} .nlsb-seating > .nlsb-atm,
  .${PANEL_OPEN_CLASS} .nlsb-seating > .nlsb-header > .nlsb-stat-strip,
  .${PANEL_OPEN_CLASS} .nlsb-seating > .nlsb-header > .nlsb-note {
    display: none;
  }
  /* 場の空気の行が抜けると、応援者トップと席の間のすき間から映像の操作ボタンがのぞく。 */
  .${PANEL_OPEN_CLASS} .nlsb-seats {
    padding-block: 4px;
  }
  /* 段の説明は人数と段の区切りとして残し、細い1行にする(全文は POP の同じ段にある)。 */
  .${PANEL_OPEN_CLASS} .nlsb-venue-lane-stack .nl-story-userlane-guide__line {
    padding: 1px 8px;
  }
  .${PANEL_OPEN_CLASS} .nlsb-venue-lane-stack .nl-story-userlane-guide__face {
    width: 18px;
    height: 18px;
  }
  .${PANEL_OPEN_CLASS} .nlsb-venue-lane-stack .nl-story-userlane-guide__text {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
`;
