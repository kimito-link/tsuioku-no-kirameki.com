/**
 * 【層】L0 判定層(純粋関数・I/O禁止)
 * 【この箱に入るもの】別ウィンドウの会場の映像(どのサービスなら出せるか・埋め込みの住所)と、映像の有無で変わる並びの CSS
 * 【この箱に入らないもの】fetch / storage / DOM / chrome.*
 * 【書けるstorageキー】なし(保存は呼び出し側)
 * 【正本宣言】別ウィンドウの会場に映像を出せるサービスと、その並びはこのファイルのみ
 *
 * 2026-12-24 りんく「映像もってこれないの？ なら スペースとるのでこの部分じゃまじゃない？」。会社PC で実測(ライブ中の配信・各20秒):
 *   YouTube     拡張の画面に直接=エラー153(参照元が無い)。自分のサイトの中継ページを挟むと再生できた(動画もライブも)
 *   Kick・ツイキャス  公式の埋め込みがそのまま再生できた
 *   Twitch      一番外が拡張の画面だと断られる(frame-ancestors)。中継を挟んでも同じ
 *   ニコ生      公式の埋め込みは番組の案内カードだけで、映像が無い
 * 映像が無いとき(出せない・出していない)は場所を取らず、席と数字を窓いっぱいに広げる。
 */
import { platformOfStreamKey } from './platform/streamPlatform.js';
import { isYoutubeVideoId } from './youtube/youtubeThumbnailUrl.js';

export const YOUTUBE_PLAYER_PAGE = 'https://app.tsuioku-no-kirameki.com/app/youtube-player.html';

/**
 * @typedef {{ src: string, reports: boolean }} VenueVideoEmbed reports: 再生できたか・断られたかを知らせてくる枠(YouTube の中継ページ)
 */

/**
 * 配信キーから、埋め込む枠の住所。出せないサービス・録画の鍵は null。
 * YouTube の動画の番号は # のうしろに付ける(自分のサイトのサーバーへは送られない)。
 * @param {string} key
 * @returns {VenueVideoEmbed | null}
 */
export function venueVideoEmbed(key) {
  const platform = platformOfStreamKey(key);
  if (!platform) return isYoutubeVideoId(key) ? { src: `${YOUTUBE_PLAYER_PAGE}#v=${key}`, reports: true } : null;
  const login = encodeURIComponent(platform.loginOfStreamKey(key));
  if (platform.id === 'kick') return { src: `https://player.kick.com/${login}?autoplay=true&muted=true`, reports: false };
  if (platform.id === 'twitcasting') return { src: `https://twitcasting.tv/${login}/embeddedplayer/live?auto_play=true&default_mute=true`, reports: false };
  return null;
}

/** 別ウィンドウの会場の土台に付ける印。 */
export const VENUE_OWN_WINDOW_CLASS = 'nlsb-own-window';
/** 映像を出している間だけ付ける印。 */
export const VENUE_WINDOW_VIDEO_CLASS = 'nlsb-has-video';

const OWN = `.nlsb-root.${VENUE_OWN_WINDOW_CLASS}:not(.nlsb-is-maximized)`;
const WITH_VIDEO = `${OWN}.${VENUE_WINDOW_VIDEO_CLASS}`;

/**
 * 上から PICK UP と3キャラの段・映像(出しているときだけ)・会場の箱。
 * YouTube の決まり(再生の枠に何も重ねない・200px より小さくしない)に合わせ、PICK UP は映像の上の段に置き、吹き出しと投げ物は映像の所で切り抜く。
 */
export const VENUE_WINDOW_VIDEO_CSS = `
  ${OWN} .nlsb-stage {
    --nlsb-top: 8px;
    --nlsb-side: clamp(10px, 3vw, 44px);
    padding: var(--nlsb-top) var(--nlsb-side) 16px;
  }
  ${OWN} .nlsb-stage-layout {
    grid-template-rows: 120px minmax(0, 1fr);
    grid-template-areas: "pickup" "seating";
    gap: 8px;
  }
  ${OWN} .nlsb-pickup-slot {
    grid-area: pickup;
    margin-right: 220px;
  }
  ${OWN} .nlsb-seating {
    align-self: stretch;
    height: 100%;
    max-height: 100%;
  }
  .nlsb-root.${VENUE_OWN_WINDOW_CLASS}:not(.${VENUE_WINDOW_VIDEO_CLASS}) .nlsb-safe-area { display: none; }
  ${WITH_VIDEO} .nlsb-stage {
    --nlsb-video-w: min(100vw - 2 * var(--nlsb-side), max(356px, (100vh - 540px) * 16 / 9));
  }
  ${WITH_VIDEO} .nlsb-stage-layout {
    grid-template-rows: 120px auto minmax(0, 1fr);
    grid-template-areas: "pickup" "safe" "seating";
  }
  ${WITH_VIDEO} .nlsb-safe-area {
    justify-self: center;
    width: var(--nlsb-video-w);
    aspect-ratio: 16 / 9;
  }
  .nlsb-window-video {
    display: block;
    width: 100%;
    height: 100%;
    border: 0;
    background: #000;
    pointer-events: auto;
  }
  ${WITH_VIDEO} .nlsb-bubble-layer {
    --x1: calc(50% - var(--nlsb-video-w) / 2);
    --x2: calc(50% + var(--nlsb-video-w) / 2);
    --y1: calc(var(--nlsb-top) + 128px);
    --y2: calc(var(--y1) + var(--nlsb-video-w) * 9 / 16);
    clip-path: polygon(evenodd, 0 0, 100% 0, 100% 100%, 0 100%, 0 0,
      var(--x1) var(--y1), var(--x2) var(--y1), var(--x2) var(--y2), var(--x1) var(--y2), var(--x1) var(--y1));
  }
  @media (width <= 800px) {
    ${OWN} .nlsb-stage { --nlsb-top: 72px; }
    ${OWN} .nlsb-pickup-slot { margin-right: 0; }
  }
`;
