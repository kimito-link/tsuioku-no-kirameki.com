// 窓のボタンと応援者を席の上、数字と発言欄を箱の下に置く。
// 箱の高さの上限は venueFit.js、ボタンと数字のうち「メニュー」に入れるものは venueMenu.js。
import { mountWatchOverChoice } from './watchOverUi.js';

export const VENUE_DOCK_LAYOUT_CSS = `
  /* 一番上の細い1行: 動かす・参加者・場の空気・窓のボタン(閉じるは右端) */
  .nlsb-bar {
    grid-area: bar;
    display: flex;
    align-items: center;
    gap: 8px;
    min-width: 0;
    padding: 3px 8px 3px 12px;
    border-bottom: 1px solid rgb(255 255 255 / 8%);
    background: rgb(14 19 27 / 80%);
  }
  .nlsb-bar > .nlsb-title {
    flex: 0 1 auto;
    min-width: 0;
    font-size: 12px;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  /* 「場の空気」のゲージ(ライブも動画も同じ部品)。折り返さず、言葉の方を縮める */
  .nlsb-bar > .nlsb-atm {
    flex: 1 1 0;
    display: flex;
    flex-wrap: nowrap;
    align-items: center;
    gap: 8px;
    order: 0;
    overflow: hidden;
    margin: 0;
    padding: 0;
    border: 0;
    background: transparent;
  }
  .nlsb-bar .nlsb-atm__thermo {
    flex: 0 1 120px;
    min-width: 90px;
  }
  .nlsb-bar .nlsb-atm > :not(.nlsb-atm__thermo) {
    flex: 0 1 auto;
    overflow: hidden;
    font-size: 10px;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  /* 固定の名前と今の空気は縮めず、長い話題の文だけを省略する */
  .nlsb-seating[data-controls='wide'] .nlsb-bar .nlsb-atm > :is(.nlsb-atm-slim__tag, .nlsb-atm__temp) {
    flex: 0 0 auto;
  }
  .nlsb-seating[data-controls='wide'] .nlsb-bar .nlsb-atm > .nlsb-atm-slim__voice {
    flex: 1 1 0;
    min-width: 0;
  }
  .nlsb-bar .nlsb-atm--neutral-bar { height: 6px; border-radius: 3px; background: #a3acb8; }
  /* 狭い会場では、針だけでは何の印か分からないので、今の言葉(ポジティブなど)だけは残す */
  .nlsb-seating:not([data-controls='wide']) .nlsb-bar .nlsb-atm > :not(.nlsb-atm__thermo, .nlsb-atm__temp) { display: none; }
  .nlsb-seating:not([data-controls='wide']) .nlsb-bar .nlsb-atm {
    flex-direction: column;
    align-items: stretch;
    justify-content: center;
    gap: 0;
    > .nlsb-atm__temp { order: -1; font-size: 10px; line-height: 1.1; text-align: center; }
    > .nlsb-atm__thermo { flex: none; min-width: 0; height: 18px; }
  }
  .nlsb-toprow {
    grid-area: top;
    display: flex;
    align-items: center;
    min-width: 0;
    box-sizing: border-box;
    border-bottom: 1px solid rgb(255 255 255 / 8%);
    background: rgb(14 19 27 / 55%);
  }
  /* 使い始めの選択(watchOverUi.js)は、応援者トップの上に1行取る */
  .nlsb-toprow:has(> .nl-watch-over-choice:not([hidden])) { flex-wrap: wrap; }
  .nlsb-toprow > .nl-watch-over-choice { flex: 0 0 calc(100% - 16px); margin: 6px 8px; }
  /* 低い窓・狭い窓では席の場所が無くなるので会場では聞かない(横の欄とメニューで選べる) */
  @media (height < 600px) or (width < 480px) or ((width < 600px) and (height < 700px)) { .nlsb-toprow > .nl-watch-over-choice { display: none; } }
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
  /* 席を下に送ったときだけ、席の右下に浮かせて出す(POP の「TOPへ」と同じ) */
  .nlsb-seating > .nlsb-seats-top-btn { grid-area: seats; }
  .nlsb-seating {
    grid-template-areas:
      "bar"
      "top"
      "seats"
      "dock"
      "compose";
    grid-template-rows: auto auto minmax(0, 1fr) auto auto;
  }
  /* 動画の席の案内と読み込みの様子は「メニュー」の中 */
  .nlsb-vgrid-meta { padding: 4px 11px; }
  .nlsb-vgrid-meta[hidden] { display: none; }
  .nlsb-vgrid-meta > :is(.nlsb-vgrid-caption, .nlsb-vgrid-feed) {
    padding: 2px 0;
    background: transparent;
  }
  .nlsb-vgrid-meta .nlsb-vgrid-feed {
    flex-flow: row wrap;
    align-items: center;
    gap: 2px 8px;
    font-size: 12px;
  }
  .nlsb-vgrid-meta .nlsb-feed-progress__bar { flex: 0 0 72px; height: 4px; }
  .nlsb-vgrid-meta .nlsb-feed-progress__actions { gap: 4px; }
  .nlsb-vgrid-meta .nlsb-vgrid-feed button { min-height: 24px; padding: 2px 10px; font-size: 11px; }
  /* 2026-12-17: どの大きさ(小・普通・大・特大)でも、コメントの所の縦スクロールバーの場所を空けて見えるようにする */
  .nlsb-seats {
    scrollbar-gutter: stable;
  }
  /* 2026-12-17 りんく: 顔の段の下の名前が小さい青の下線付きで読みにくい。白い字・下線なし・暗い札の上に少し大きく */
  .nlsb-toprow .nlsb-topbar-cell .nl-story-userlane-cell,
  .nlsb-toprow .nlsb-topbar-cell .nl-story-userlane-cell:link,
  .nlsb-toprow .nlsb-topbar-cell .nl-story-userlane-cell:visited {
    color: #f2f6fb;
    text-decoration: none;
  }
  .nlsb-toprow .nlsb-topbar-cell .nl-story-userlane-meta {
    box-sizing: border-box;
    width: 100%;
    max-width: 58px;
    padding: 1px 3px;
    border-radius: 4px;
    background: rgb(9 13 19 / 92%);
    color: #f2f6fb;
    font-size: 10px;
    font-weight: 700;
    line-height: 1.3;
  }
  .nlsb-toprow .nlsb-topbar-cell .nl-story-userlane-meta__id,
  .nlsb-toprow .nlsb-topbar-cell .nl-story-userlane-meta__name {
    display: block;
    max-width: 100%;
    overflow: hidden;
    color: #f2f6fb;
    text-decoration: none;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .nlsb-seating > .nlsb-compose {
    display: flex;
    align-items: center;
    gap: 8px;
  }
  .nlsb-seating > .nlsb-compose > .nlsb-compose-field { flex: 1 1 auto; }
  /* 広い窓で送信ボタンが入力欄と同じ幅まで伸びていた */
  .nlsb-seating > .nlsb-compose > .nlsb-compose-send { flex: none; min-width: 72px; }
  /* 狭い窓では道具のボタンを発言欄から出す。数字の行の右に置いて段を増やさない(段を増やすと席の顔が隠れた) */
  @media (480px <= width <= 660px) {
    .nlsb-seating:has(> .nlsb-compose > .nlsb-tools) { grid-template-rows: auto auto minmax(0, 1fr) minmax(40px, auto) auto; }
    .nlsb-seating > .nlsb-compose { position: relative; }
    .nlsb-seating > .nlsb-compose > .nlsb-tools { position: absolute; z-index: 1; right: 14px; bottom: calc(100% + 3px); }
    .nlsb-seating:has(> .nlsb-compose > .nlsb-tools) > .nlsb-header { padding-right: 330px; }
  }
  @media (width < 480px) {
    .nlsb-seating > .nlsb-compose { flex-wrap: wrap; }
    .nlsb-seating > .nlsb-compose > .nlsb-compose-field { flex-basis: calc(100% - 80px); }
  }
  /* スマホの幅では「PICK UP を前へ」が増えると「閉じる」が切れるので、その間は場の空気と参加者を譲る */
  @media (width < 480px) {
    .nlsb-bar:has(.nlsb-pickup-front-btn:not([hidden])) {
      gap: 4px;
      padding-inline: 4px;
      > :is(.nlsb-atm, .nlsb-title) { display: none; }
      > .nlsb-move-grip { margin-inline: 0; }
    }
  }
  /* 発言欄の無いページ(ニコ動の動画など)では、ボタンだけが下の端に並ぶ */
  .nlsb-seating > .nlsb-tools {
    grid-area: compose;
    justify-content: flex-end;
    padding: 4px 14px;
    border-top: 1px solid rgb(255 255 255 / 8%);
  }
  /* 数字は1行ぶんの高さ。入らない数字は折り返して隠れ、「メニュー」に並ぶ(venueMenu.js) */
  .nlsb-seating > .nlsb-header { min-height: 0; padding-block: 4px; }
  .nlsb-seating > .nlsb-header:not(:has(.nlsb-stat:not([hidden]))) { display: none; }
  .nlsb-seating > .nlsb-header > .nlsb-stat-strip {
    flex: 1 1 auto;
    height: 24px;
    overflow: hidden;
  }
  :is(.nlsb-stat--records, .nlsb-stat--concurrent, .nlsb-stat--visitor) { order: -2; }
  .nlsb-stat--streamAge { order: -1; }
  /* 段の説明は人数と段の区切りとして、どの窓でも細い1行(全文は POP の同じ段にある) */
  .nlsb-seating .nlsb-seats { padding-block: 4px; }
  .nlsb-venue-lane-stack .nl-story-userlane-guide { margin-bottom: 0; }
  .nlsb-venue-lane-stack .nl-story-userlane-guide__line { padding: 1px 8px; }
  .nlsb-venue-lane-stack .nl-story-userlane-guide__face { width: 18px; height: 18px; }
  .nlsb-venue-lane-stack .nl-story-userlane-guide__text {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  /* 数字の行の右端。席の上に置くと、コメントの吹き出しが重なって読めなかった */
  .nlsb-seating > .nlsb-seats-hint {
    grid-area: dock;
    align-self: center;
    justify-self: end;
    width: auto;
    pointer-events: none;
  }
`;

/**
 * 上から バー(窓のボタン・場の空気)・応援者トップ・席・数字の1行・発言欄(右にボタン)。
 * @param {{
 *   seating: HTMLElement,
 *   title: HTMLElement,
 *   topBar: HTMLElement,
 *   seatsHost: HTMLElement,
 *   scrollBits: HTMLElement[],
 *   header: HTMLElement,
 *   composeBox: HTMLElement | null,
 *   controls: { windowHost: HTMLElement, toolsHost: HTMLElement }
 * }} parts
 */
export function placeVenueDock(parts) {
  const doc = parts.seating.ownerDocument;
  const bar = doc.createElement('div');
  bar.className = 'nlsb-bar';
  bar.append(parts.title, parts.controls.windowHost);
  const toprow = doc.createElement('div');
  toprow.className = 'nlsb-toprow';
  const choice = doc.createElement('section');
  mountWatchOverChoice(choice);
  toprow.append(choice, parts.topBar);
  parts.composeBox?.append(parts.controls.toolsHost);
  parts.seating.append(bar, toprow, parts.seatsHost, ...parts.scrollBits, parts.header, parts.composeBox || parts.controls.toolsHost);
  keepMoodInBar(bar, parts.header);
}

/**
 * 動画の会場: 案内と読み込みの様子を「メニュー」へ移す(席の上に重ねない)。
 * @param {HTMLElement} host 動画の席の箱(.nlsb-vgrid)
 */
export function placeVideoGridChrome(host) {
  const root = host.closest('.nlsb-root');
  const menu = root?.querySelector('.nlsb-menu');
  const caption = host.querySelector(':scope > .nlsb-vgrid-caption');
  const feed = host.querySelector(':scope > .nlsb-vgrid-feed');
  if (!root || !menu || !caption || !feed) return;
  const meta = host.ownerDocument.createElement('div');
  meta.className = 'nlsb-vgrid-meta nlsb-vgrid';
  meta.append(feed, caption);
  menu.append(meta);
  const sync = () => { meta.hidden = !root.classList.contains('nlsb-vgrid-on'); };
  sync();
  new MutationObserver(sync).observe(root, { attributes: true, attributeFilter: ['class'] });
}

/**
 * 「場の空気」は一番上のバーに1つだけ。数字の帯(venueStatStrip.js)が作った本物が来るまでは「まだコメントなし」を出す。
 * @param {HTMLElement} bar
 * @param {HTMLElement} header
 */
function keepMoodInBar(bar, header) {
  const waiting = bar.ownerDocument.createElement('div');
  waiting.className = 'nlsb-atm nlsb-atm--slim nlsb-atm--neutral';
  waiting.setAttribute('role', 'group');
  waiting.setAttribute('aria-label', '場の空気バランス');
  waiting.innerHTML = '<span class="nlsb-atm-slim__tag">場の空気</span><span class="nlsb-atm__thermo nlsb-atm--neutral-bar"></span><span class="nlsb-atm-slim__voice">まだコメントなし</span>';
  bar.lastElementChild?.before(waiting);
  const sync = () => {
    const made = header.querySelector('.nlsb-atm');
    if (made) bar.querySelector(':scope > .nlsb-atm')?.replaceWith(made);
    const mood = /** @type {HTMLElement | null} */ (bar.querySelector(':scope > .nlsb-atm'));
    if (mood?.hidden) mood.hidden = false;
  };
  sync();
  new MutationObserver(sync).observe(header, { childList: true });
  new MutationObserver(sync).observe(bar, { subtree: true, attributes: true, attributeFilter: ['hidden'] });
}
