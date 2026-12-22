/**
 * 【層】L0 判定層(純粋関数・I/O禁止)
 * 【この箱に入るもの】横の欄(POP)と会場を両方出している間の分担(印の名前・CSS・判定)と連絡の名前
 * 【この箱に入らないもの】fetch / storage / chrome.*
 * 【書けるstorageキー】なし
 * 【正本宣言】両方出ている間に、どちらで何を出さないかはこのファイルのみ
 *
 * 2026-12-22 りんく「POPもひらいたとき、会場の実なども見やすさを調整したほうがいいかも?」:
 *   POP を開くと会場は幅も減るのに、記録・視聴者数・高評価・場の空気が両方に出て、席は1段しか残らなかった。
 *   POP に出ているものは会場で繰り返さず、その分を席に回す。POP を閉じれば元に戻る。
 * 同日 りんく「なにか1つにまとめたほうがスペースもデータのずれもなくなるのかも」:
 *   会場 = 応援者トップ・席・発言欄 / POP = 数字・空気・公式の順位・分析。片方だけのときは、どちらも全部出す。
 *   ★POP の「マーケHTML」(有料の入り口)・書き出しの進み具合・応援マスは、会場に無いのでしまわない。
 */

/** 横の欄 → 前に出ているタブの会場。つながっている間が「開いている」。 */
export const PANEL_PRESENCE_PORT = 'nls-panel-presence';
/** 会場 → 横の欄。「このタブに会場ができた」。 */
export const PANEL_PRESENCE_HELLO = 'NLS_PANEL_PRESENCE_HELLO';
/** 横の欄の外枠(sidepanel.html) → 中の POP。会場の様子(VenuePresence)を渡す。 */
export const VENUE_PRESENCE_MESSAGE = 'NLS_VENUE_PRESENCE';
/** 中の POP → 外枠。「会場とは別の配信を出している」か。 */
export const POP_OTHER_LIVE_MESSAGE = 'NLS_POP_OTHER_LIVE';
/** 開いている間 .nlsb-root に付く印。 */
export const PANEL_OPEN_CLASS = 'nlsb-panel-open';

export const VENUE_PANEL_OPEN_CSS = `
  .${PANEL_OPEN_CLASS} .nlsb-seating > .nlsb-atm,
  .${PANEL_OPEN_CLASS} .nlsb-seating > .nlsb-header > .nlsb-stat-strip,
  .${PANEL_OPEN_CLASS} .nlsb-seating > .nlsb-header > .nlsb-note,
  .${PANEL_OPEN_CLASS} .nlsb-topbar-official {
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
  /* 数字がどこへ行ったかを、公式の順位が空けた場所に少しの間だけ出す(席の高さは変えない)。 */
  .nlsb-panel-note {
    flex: none;
    margin-left: auto;
    color: #cfe6ff;
    font-size: 12px;
  }
`;

/** @typedef {{ open: boolean, live: string, compose: boolean }} VenuePresence 会場が見えているか・どの配信か・発言欄があるか */

/** @type {VenuePresence} */
export const VENUE_ABSENT = Object.freeze({ open: false, live: '', compose: false });

/** 会場と POP が別の配信か。どちらかがまだ分からない間は同じとみなす。 @param {unknown} venueLive @param {unknown} popLive */
export function isOtherLive(venueLive, popLive) {
  const a = String(venueLive || '').trim().toLowerCase();
  const b = String(popLive || '').trim().toLowerCase();
  return a !== '' && b !== '' && a !== b;
}

/** POP の html に付く印。 */
export const POP_SPLIT_CLASS = 'nl-venue-split';
export const POP_SPLIT_COMPOSE_CLASS = 'nl-venue-split-compose';
export const POP_SPLIT_ROW_ID = 'nlVenueSplitRow';

// 動画のページでは、POP のコメント一覧(返信・いいね)が会場の席に無い情報なので分担しない。
const LIVE_POP = `html.${POP_SPLIT_CLASS}:not([data-nl-video-watch="1"])`;
const LIVE_POP_COMPOSE = `html.${POP_SPLIT_CLASS}.${POP_SPLIT_COMPOSE_CLASS}:not([data-nl-video-watch="1"])`;
// 書きかけの文がある間は、発言欄を消さない。
const NO_DRAFT = ':has(#commentInput:placeholder-shown)';

export const POP_SPLIT_CSS = `
  ${LIVE_POP} :is(#topSupportRankStrip, #sceneStoryUserLaneGuideTop, #sceneStoryUserLaneStack, #sceneStoryUserLaneGuideBottom),
  ${LIVE_POP_COMPOSE} .nl-comment-compose--primary${NO_DRAFT} :is(.nl-comment-compose__field, .nl-cheer-palette-wrapper, #postCommentBtn),
  ${LIVE_POP_COMPOSE}${NO_DRAFT} #composeQuickOpenBtn {
    display: none !important;
  }
  /* 鉛筆が無い間、「TOPへ」は右下の角へ。 */
  ${LIVE_POP_COMPOSE}${NO_DRAFT} .nl-pop-top {
    bottom: calc(var(--lv-dock-h, 0px) + 16px);
  }
  #${POP_SPLIT_ROW_ID} {
    grid-column: 1 / -1;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    padding: 6px 10px;
    border: 1px solid var(--nl-border, #cbdde8);
    border-radius: 8px;
    font-size: 12px;
  }
  #${POP_SPLIT_ROW_ID}[hidden],
  html[data-nl-video-watch="1"] #${POP_SPLIT_ROW_ID} {
    display: none;
  }
  #${POP_SPLIT_ROW_ID} button {
    flex: none;
    min-height: 30px;
    padding: 4px 10px;
    border: 1px solid var(--nl-border, #cbdde8);
    border-radius: 8px;
    background: var(--nl-bg-soft, #fff);
    color: var(--nl-text, inherit);
    font-size: 12px;
    font-weight: 700;
    cursor: pointer;
  }
`;
