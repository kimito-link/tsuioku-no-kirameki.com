/**
 * v0.1.1739: スマホの「かんたん会場モード」。右下の 🎪 を押すと全画面の会場になる。
 *   最近コメントした人の顔が客席に並び、新しいコメントはその人の顔の上に吹き出しで出る。
 *   ギフトは「誰が・何を・何pt」を大きく出す(金額が大きいほど大きく・長く)。
 *   2026-12-22: 拡張の会場と同じ並びにした。上から、場の空気・応援者トップ(顔の横並び。順位は届くたびに動く)・
 *     PICK UP(いま読んでいるコメント)・席・操作の帯。顔を押すと、その人の発言が出る。
 *     使う所は2つ: PC とつなぐライブビュー(app/live-view.js)と、アプリが直接受け取る /live(app/live-app.js)。
 *     席は枠に入る人数だけ(横にも縦にも動かさない)。コメントの一覧は、タブレットでは席の横か下、狭い画面では席と入れ替え。
 *   ★中身(誰が座るか・何が新しいか)は src/lib/phoneVenueModel.js(純関数)。ここは描くだけ。
 *   ★文字はすべて textContent(届いたデータをそのまま HTML にしない)。顔が読めなければ既定の顔(§3.6)。
 *   ★開いている間は画面が暗くならないようにする(Wake Lock・使えない端末では何もしない)。
 *
 * @module live-view-venue
 */
import {
  buildPhoneVenueSeats, diffPhoneVenueEvents, keepPhoneVenueSeats, phoneVenueAvatar, phoneVenueBubbleWaitMs, phoneVenueFallbackFace,
  phoneVenuePersonKey, phoneVenueRowKey, phoneVenueSeatCapacity, PHONE_VENUE_BUBBLE_QUEUE_MAX, PHONE_VENUE_MAX_SEATS
} from '../src/lib/phoneVenueModel.js';
import { nicoUserPageUrl } from '../src/lib/nicoUserPage.js';
import { buildVenuePresenceNote } from '../src/lib/venuePresenceNote.js';
import { formatVenueHoverRelativeTime } from '../src/lib/venueHoverCard.js';
import { tierFromPoints } from '../src/lib/giftThrowProjectile.js';
import { chooseBubblePlacement, coveredBubbleIndexes, seatObstacles } from '../src/lib/bubblePlacement.js';
import { applyEmotionTone } from '../src/lib/commentEmotionHeatmap.js';
import { ATMOSPHERE_HOST_ATTR, ensureAtmosphereCompactStyle, paintAtmosphereHost, paintTopicsHost } from '../src/lib/atmosphereBalanceRender.js';
import { readBlocklist } from './live-view-block.js';
import { addToPhoneDock, PHONE_DOCK_ORDER } from './live-view-dock.js';

const DEFAULT_FACE = '/app/images/yukkuri-charactore-english/link/link-yukkuri-half-eyes-mouth-closed.thumb128.png';
const BUBBLE_MS = 4500;
/** v0.1.1743: 声が終わってから吹き出しを消すまでの余韻。 */
const VOICE_TAIL_MS = 600;
/** v0.1.1742: 読み上げ中、声を待つ最長(PC の合成→送信→スマホの取得で ふつう数秒)。過ぎたら声なしで吹き出しを出す。 */
const VOICE_WAIT_MAX_MS = 15_000;
/** この人数までは、席を大きくして真ん中に置く。 */
const FEW_SEATS = 4;
/** 吹き出しに出す文字数(2行ぶん)。続きは PICK UP と新着コメントで読める。 */
const BUBBLE_CHARS = 28;
/** @type {Record<string, number>} */
const GIFT_MS = { small: 2500, medium: 3500, large: 5000, mega: 7000 };
/** 同時に出す吹き出しの数(スマホ / 広い画面)。 */
const BUBBLES_NARROW = 3;
const BUBBLES_WIDE = 5;
/** 新着コメントの欄に残す件数。 */
const FEED_MAX = 40;
/** 応援者トップの列。合計はしない(ギフトの pt・広告の pt・コメント数は別の数)。 */
const BOARDS = /** @type {const} */ ([['gift', 'ギフト', 'pt'], ['comment', 'コメント', '件'], ['ad', '広告', 'pt']]);
/** PICK UP を読める最短の時間(読み上げていないとき)。 */
const PICK_MS = 3000;

/** 席とコメントの一覧を同時に出せる広さ(横にしたスマホは高さが足りないので、スマホと同じく入れ替える)。 */
const ROOMY = '(width >= 740px) and (height >= 500px)';

const STYLE = `
#lvWebVenueBtn{width:44px;height:44px;border-radius:22px;border:1px solid rgba(0,0,0,.15);background:#fff;
  font:20px/1 system-ui,sans-serif;box-shadow:0 2px 8px rgba(0,0,0,.18)}
@media (prefers-color-scheme: dark){#lvWebVenueBtn{background:#2a2a30;border-color:#444}}
#lvWebVenue{position:fixed;inset:0;z-index:99999;display:flex;flex-direction:column;
  background:#10151e;color:#fff;
  font:14px/1.4 system-ui,-apple-system,"Hiragino Sans",sans-serif;overflow:hidden}
#lvWebVenue[hidden]{display:none}
#lvWebVenue .v-head{display:flex;align-items:center;gap:8px;padding:calc(8px + env(safe-area-inset-top,0px)) 12px 8px}
#lvWebVenue .v-head{flex-wrap:wrap}
#lvWebVenue .v-head>.nlsb-atm{flex:1 0 100%;min-width:0;margin:0}
#lvWebVenue .v-head>.nlsb-atm--slim{flex-wrap:wrap;row-gap:5px}
#lvWebVenue .v-head>.nlsb-atm--slim .nlsb-atm-slim__voice{flex:1 1 0;white-space:normal;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical}
#lvWebVenue .v-head>.nlsb-atm--slim .nlsb-atm__thermo{flex:1 0 100%;width:100%}
#lvWebVenue .v-title{flex:1;min-width:0;font-weight:700}
#lvWebVenue .v-title>div{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
#lvWebVenue .v-status{font-size:12px;font-weight:400;opacity:.8}
#lvWebVenue .v-close{flex:none;height:44px;padding:0 14px;border-radius:10px;border:0;background:#e9eef5;color:#17202c;font:inherit;font-weight:700}
#lvWebVenue .v-boards{display:grid;grid-template-columns:repeat(auto-fit,minmax(250px,1fr));gap:0 12px;padding:6px 12px 0}
#lvWebVenue .v-board{display:flex;align-items:center;gap:8px;min-width:0}
#lvWebVenue .v-board h2{flex:0 0 56px;margin:0;color:#f3d27a;font-size:12px;line-height:1.3;white-space:pre}
#lvWebVenue ol{list-style:none;margin:0;padding:0}
#lvWebVenue .v-top{flex:1;min-width:0;display:flex;flex-wrap:wrap;gap:0 4px;height:74px;overflow:hidden}
#lvWebVenue .v-top button{position:relative;width:60px;height:74px;padding:0;border:0;background:none;color:inherit;font:inherit;font-size:11px;line-height:14px}
#lvWebVenue .v-top img{display:block;width:40px;height:40px;margin:2px auto;box-sizing:border-box;border-radius:50%;object-fit:cover;background:#2a3140;border:2px solid rgb(255 255 255 / 25%)}
#lvWebVenue .v-top span{display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
#lvWebVenue .v-top .t-rank{position:absolute;top:0;right:6px;width:18px;height:18px;border-radius:50%;background:#3b4456;font-weight:700;line-height:18px}
#lvWebVenue .v-top [data-rank="1"]{--medal:#ffcf4a}
#lvWebVenue .v-top [data-rank="2"]{--medal:#cfd6e0}
#lvWebVenue .v-top [data-rank="3"]{--medal:#e0a070}
#lvWebVenue .v-top :is([data-rank="1"],[data-rank="2"],[data-rank="3"]) :is(img,.t-rank){border-color:var(--medal);background-color:var(--medal);color:#222}
#lvWebVenue .v-top .t-point{color:#f3d27a;font-variant-numeric:tabular-nums}
#lvWebVenue .v-top .v-empty{padding:0;line-height:74px}
#lvWebVenue .v-pick{display:flex;align-items:center;gap:10px;height:60px;margin:6px 12px 8px;padding:0 14px;box-sizing:border-box;border:2px solid #ffb03e;border-radius:20px;background:#fffdf8;color:#1f2328;text-align:left;font:inherit}
#lvWebVenue .v-pick[data-empty]{visibility:hidden}
#lvWebVenue .v-pick .p-badge{flex:none;padding:2px 6px;border-radius:999px;background:#ffb03e;font-size:10px;font-weight:700}
#lvWebVenue .v-pick img{flex:none;width:40px;height:40px;border-radius:50%;object-fit:cover}
#lvWebVenue .v-pick .p-words{min-width:0}
#lvWebVenue .v-pick .p-name{color:#56687d;font-size:12px;line-height:16px}
#lvWebVenue .v-pick .p-text{font-size:17px;font-weight:700;line-height:22px}
#lvWebVenue .v-pick :is(.p-name,.p-text){display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
#lvWebVenue .v-body{flex:1;min-height:0;display:grid;grid-template:minmax(0,1fr) / minmax(0,1fr);gap:12px;padding:0 12px}
#lvWebVenue .v-feedbox{display:none;flex-direction:column;min-width:0;min-height:0;padding:0 12px;border-radius:14px;background:#f6f8fb;color:#243244}
#lvWebVenue[data-feed] .v-feedbox{display:flex}
#lvWebVenue[data-feed] .v-seats{display:none}
#lvWebVenue .v-feedbox h2{margin:0;color:inherit;font-size:14px;line-height:40px}
#lvWebVenue .v-feed{flex:1;min-height:0;overflow-y:auto;overscroll-behavior:contain}
#lvWebVenue .v-feed li{display:flex;gap:8px;padding:6px 0;overflow-wrap:anywhere}
#lvWebVenue .v-feed img{flex:none;width:32px;height:32px;border-radius:50%;object-fit:cover}
#lvWebVenue .v-feed .f-name{font-size:12px;color:#56687d}
#lvWebVenue .f-gift{color:#b3245a;font-weight:700}
#lvWebVenue .v-empty{opacity:.7;margin:0;padding:12px 0}
#lvWebVenue .v-seats>.v-empty{grid-column:1 / -1;text-align:center}
#lvWebVenue .v-credit{margin:0;padding:4px 12px 0;font-size:11px;opacity:.7}
#lvWebVenue .v-bar{display:flex;align-items:center;gap:8px;padding:8px 12px calc(8px + env(safe-area-inset-bottom,0px))}
#lvWebVenue .v-bar>:is(a,button){flex:1 1 auto;min-height:44px;display:flex;align-items:center;justify-content:center;box-sizing:border-box;padding:0 4px;
  border:1px solid rgb(255 255 255 / 30%);border-radius:10px;background:none;color:inherit;font:inherit;font-size:14px;font-weight:600;white-space:nowrap;text-decoration:none}
#lvWebVenue .v-bar>button[aria-pressed="true"]{background:#fff;color:#16121f}
#lvWebVenue .v-bar>.v-tip{display:none}
#lvWebVenue [hidden]{display:none!important}
#lvWebVenue .v-gift{position:absolute;z-index:3;left:50%;top:65%;transform:translate(-50%,-50%) scale(.6);opacity:0;
  width:max-content;max-width:90%;box-sizing:border-box;text-align:center;padding:14px 20px;border-radius:18px;background:rgba(232,97,140,.92);
  box-shadow:0 0 40px rgba(255,180,210,.6);transition:transform .35s cubic-bezier(.2,1.4,.4,1),opacity .35s;pointer-events:none}
#lvWebVenue .v-gift.show{opacity:1;transform:translate(-50%,-50%) scale(1)}
#lvWebVenue .v-gift .g-item{font-size:22px;font-weight:800}
#lvWebVenue .v-gift[data-tier="large"] .g-item{font-size:28px}
#lvWebVenue .v-gift[data-tier="mega"]{background:linear-gradient(135deg,#f6c343,#e8618c);}
#lvWebVenue .v-gift[data-tier="mega"] .g-item{font-size:34px}
#lvWebVenue .v-seats{display:grid;grid-template-columns:repeat(auto-fill,minmax(64px,1fr));gap:44px 4px;
  align-content:space-evenly;min-height:0;padding:48px 6px 8px;border-radius:14px;background:#f6f8fb;color:#243244}
#lvWebVenue .v-seat{position:relative;display:flex;flex-direction:column;align-items:center;min-width:0;padding:0;border:0;background:none;color:inherit;font:inherit;line-height:1.3}
#lvWebVenue .v-seat img{width:52px;height:52px;box-sizing:border-box;border-radius:50%;object-fit:cover;background:#e4eaf2;border:3px solid var(--tone,#cbd5e1)}
#lvWebVenue .v-seat .s-sub{min-height:1.3em;font-size:11px;color:#8a5a00;font-variant-numeric:tabular-nums}
#lvWebVenue .v-seat .s-name{max-width:100%;font-size:11px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
#lvWebVenue .v-seats[data-few]{grid-template-columns:repeat(auto-fit,minmax(130px,1fr));align-content:center;gap:64px 8px}
#lvWebVenue .v-seats[data-few] img{width:96px;height:96px}
#lvWebVenue .v-seats[data-few] :is(.s-name,.s-sub){font-size:14px}
#lvWebVenue .v-seat.bounce img{animation:lvVenueBounce .5s ease}
@keyframes lvVenueBounce{0%,100%{transform:translateY(0)}40%{transform:translateY(-10px)}}
#lvWebVenue .v-bubble{position:absolute;left:0;top:0;z-index:2;
  width:max-content;max-width:min(60vw,220px);padding:4px 10px;border-radius:12px;background:#fff;color:#222;
  font-size:13px;line-height:1.25;text-align:left;box-shadow:0 2px 8px rgb(20 40 70 / 30%);word-break:break-word;
  animation:lvVenuePop .25s ease-out;transition:opacity .3s}
#lvWebVenue .v-bubble.leaving{opacity:0}
#lvWebVenue .v-bubble::after{content:"";position:absolute;top:100%;left:var(--tail,50%);margin-left:-6px;border:6px solid transparent;border-top-color:#fff}
#lvWebVenue .v-bubble[data-side="bottom"]::after{top:auto;bottom:100%;border-top-color:transparent;border-bottom-color:#fff}
#lvWebVenue .v-bubble[data-side="right"]::after,#lvWebVenue .v-bubble[data-side="left"]::after{left:auto;top:var(--tail,50%);margin:-6px 0 0;border-top-color:transparent}
#lvWebVenue .v-bubble[data-side="right"]::after{right:100%;border-right-color:#fff}
#lvWebVenue .v-bubble[data-side="left"]::after{left:100%;border-left-color:#fff}
#lvWebVenue .v-bubble[data-emotion]{border:2px solid var(--tone);background:color-mix(in srgb,var(--tone) 18%,#fffdf8)}
#lvWebVenue .v-bubble[data-emotion].v-bubble--has-ico{padding-left:26px}
#lvWebVenue .v-bubble__ico{position:absolute;left:6px;top:4px;width:15px;height:15px;border-radius:4px;font-size:9px;font-weight:900;line-height:15px;text-align:center;color:#fff;background:var(--tone)}
#lvWebVenue .v-bubble.light .v-bubble__ico{color:#3a2a10}
#lvWebVenue .v-bubble[data-emotion]::after{border-top-color:var(--tone)}
#lvWebVenue .v-bubble[data-emotion][data-side="bottom"]::after{border-top-color:transparent;border-bottom-color:var(--tone)}
#lvWebVenue .v-bubble[data-emotion][data-side="right"]::after{border-top-color:transparent;border-right-color:var(--tone)}
#lvWebVenue .v-bubble[data-emotion][data-side="left"]::after{border-top-color:transparent;border-left-color:var(--tone)}
@keyframes lvVenuePop{from{opacity:0;transform:translateY(6px)}to{opacity:1;transform:none}}
@media (width <= 360px){
  #lvWebVenue .v-bar{gap:4px;padding-inline:8px}
  #lvWebVenue .v-bar>:is(a,button){padding:0;font-size:12px}
}
@media (width >= 740px){
  #lvWebVenue .v-bar>:is(a,button){flex:0 1 180px}
}
@media ${ROOMY}{
  #lvWebVenue .v-bar>.v-tip{display:block;font-size:12px;opacity:.7}
  #lvWebVenue .v-bar>.v-list{display:none}
  #lvWebVenue .v-body{grid-template:minmax(0,1fr) 240px / minmax(0,1fr)}
  #lvWebVenue .v-feedbox{display:flex}
  #lvWebVenue[data-feed] .v-seats{display:grid}
}
@media ${ROOMY} and (orientation: landscape){
  #lvWebVenue .v-body{grid-template:minmax(0,1fr) / minmax(0,1fr) 320px}
}
@media (width >= 740px) and (height < 500px){
  #lvWebVenue .v-head{flex-wrap:nowrap;padding-bottom:0}
  #lvWebVenue .v-title{flex:0 1 200px}
  #lvWebVenue .v-head>.nlsb-atm{flex:1 1 0;order:1}
  #lvWebVenue .v-close{margin-left:auto;order:2}
  #lvWebVenue .v-pick{display:none}
  #lvWebVenue .v-body{padding-top:4px}
}
@media (height < 740px) and (width < 740px){
  #lvWebVenue .v-board[data-kind="ad"]{display:none}
}
@media (height < 600px) and (width < 740px){
  #lvWebVenue .v-pick{height:44px}
  #lvWebVenue .v-pick .p-name{display:none}
}
/* 数字の箱(info.numbers)がある会場。拡張の会場(venueDockLayout.js)と同じく、場の空気は一番上・数字は席の下か横。
   会場=場の空気・順位・席・発言 / 数字の箱=数字・いまの話題・公式の順位。
   スマホ縦 = 下の1行を押すと板が上がる。小さいスマホ = 会場と数字の2タブ。幅600px以上 = いつも並べる。 */
#lvWebVenue :is(.v-strip,.v-tabs){display:none}
#lvWebVenue[data-with-numbers] .v-head>.nlsb-atm{flex-wrap:nowrap;min-height:0;padding:0;border:0;background:none}
#lvWebVenue[data-with-numbers] .v-head>.nlsb-atm .nlsb-atm__thermo{flex:1 1 0;width:auto}
#lvWebVenue[data-with-numbers] .v-head>.nlsb-atm :is(.nlsb-atm-slim__tag,.nlsb-atm-slim__voice){display:none}
#lvWebVenue .v-numbers{display:none;flex-direction:column;min-width:0;min-height:0;overflow:hidden;border-radius:14px;background:#fffaf4;color:#1a1208}
#lvWebVenue .v-numbers header{flex:none;display:flex;align-items:center;justify-content:space-between;padding:8px 12px 4px 16px}
#lvWebVenue .v-numbers header h2{margin:0;font-size:16px}
#lvWebVenue .v-numbers header button{min-height:44px;padding:0 14px;border:1px solid #cbd5e1;border-radius:10px;background:#fff;color:inherit;font:inherit;font-weight:600}
#lvWebVenue .v-numbers>:last-child{flex:1;min-height:0;overflow-y:auto;overscroll-behavior:contain}
#lvWebVenue[data-numbers] .v-numbers{display:flex}
@media (width < 600px){
  #lvWebVenue[data-with-numbers] .v-strip{display:flex;align-items:center;gap:8px;height:44px;margin:8px 12px 0;padding:0 12px;border:1px solid rgb(255 255 255 / 30%);border-radius:10px;background:#1c2433;color:inherit;font:inherit;white-space:nowrap}
  #lvWebVenue[data-with-numbers] .v-board[data-kind="ad"]{display:none}
  #lvWebVenue .v-strip .st-parts{flex:1;min-width:0;height:20px;display:flex;flex-wrap:wrap;gap:0 12px;overflow:hidden;font-size:13px;line-height:20px;text-align:left}
  #lvWebVenue .v-strip b{margin-left:4px;font-variant-numeric:tabular-nums}
  #lvWebVenue .v-strip .st-open{flex:none;font-weight:600}
  #lvWebVenue[data-numbers] .v-numbers{position:absolute;inset:42% 0 0;z-index:4;padding-bottom:env(safe-area-inset-bottom,0px);border-radius:16px 16px 0 0;box-shadow:0 -4px 20px rgb(0 0 0 / 40%)}
}
/* 数字の板を上げても、鳴っている声のクレジットは板の下に残す(VOICEVOX の利用規約)。 */
@media (360px <= width < 600px) and (height >= 640px){
  #lvWebVenue[data-numbers]:has(.v-credit:not([hidden])) .v-numbers{padding-bottom:calc(40px + env(safe-area-inset-bottom,0px))}
  #lvWebVenue[data-numbers] .v-credit{position:absolute;inset:auto 0 0;z-index:5;padding:4px 12px calc(4px + env(safe-area-inset-bottom,0px));background:#fffaf4;color:#1a1208;line-height:16px;opacity:1}
}
@media (width < 360px), (width < 600px) and (height < 640px){
  #lvWebVenue[data-with-numbers] .v-strip{display:none}
  #lvWebVenue[data-with-numbers] .v-tabs{display:flex;margin:8px 12px 0;border:1px solid rgb(255 255 255 / 30%);border-radius:10px;overflow:hidden}
  #lvWebVenue .v-tabs button{flex:1;min-height:44px;border:0;background:none;color:inherit;font:inherit;font-weight:600}
  #lvWebVenue .v-tabs button[aria-pressed="true"]{background:#fff;color:#16121f}
  #lvWebVenue[data-numbers] .v-numbers{position:static;padding:0;border-radius:14px;box-shadow:none}
  #lvWebVenue[data-numbers] :is(.v-numbers header,.v-boards,.v-pick,.v-seats,.v-feedbox){display:none}
}
@media (width >= 600px){
  #lvWebVenue[data-with-numbers] .v-head{flex-wrap:nowrap}
  #lvWebVenue[data-with-numbers] .v-title{flex:0 1 auto}
  #lvWebVenue[data-with-numbers] .v-head>.nlsb-atm{flex:1 0 240px;order:1;max-width:420px;margin-left:auto}
  #lvWebVenue[data-with-numbers] .v-close{order:2;margin-left:8px}
  #lvWebVenue[data-with-numbers] .v-numbers{display:flex}
  #lvWebVenue .v-numbers header{display:none}
  #lvWebVenue[data-with-numbers] .v-body{grid-template:minmax(0,1fr) / minmax(0,1fr) 240px}
}
@media (width >= 600px) and (height < 640px){
  #lvWebVenue[data-with-numbers]:not([data-feed]) .v-feedbox,#lvWebVenue[data-with-numbers][data-feed] .v-seats{display:none}
  #lvWebVenue[data-with-numbers] .v-bar>.v-list{display:flex}
}
@media (width >= 600px) and (height < 500px){
  #lvWebVenue[data-with-numbers] .v-head{padding-bottom:0}
  #lvWebVenue[data-with-numbers] .v-pick{display:none}
  #lvWebVenue[data-with-numbers] .v-body{padding-top:4px}
}
@media (width >= 600px) and (height >= 640px){
  #lvWebVenue[data-with-numbers] .v-body{grid-template:"seats seats" minmax(0,1fr) "numbers feed" 38vh / minmax(0,1fr) minmax(0,1fr)}
  #lvWebVenue[data-with-numbers] .v-seats{display:grid;grid-area:seats}
  #lvWebVenue[data-with-numbers] .v-feedbox{display:flex;grid-area:feed}
  #lvWebVenue[data-with-numbers] .v-numbers{grid-area:numbers}
  #lvWebVenue[data-with-numbers] .v-bar>.v-list{display:none}
}
@media (width >= 900px) and (height >= 640px){
  #lvWebVenue[data-with-numbers] .v-body{grid-template:"seats numbers" minmax(0,3fr) "seats feed" minmax(0,2fr) / minmax(0,7fr) minmax(0,3fr)}
}
#lvWebVenue dialog{width:min(480px,calc(100vw - 24px));max-height:80vh;padding:0;box-sizing:border-box;border:0;border-radius:16px;background:#fff;color:#243244}
#lvWebVenue dialog::backdrop{background:rgb(0 0 0 / 50%)}
#lvWebVenue dialog[open]{display:flex;flex-direction:column}
#lvWebVenue dialog header{display:flex;align-items:center;gap:12px;padding:12px}
#lvWebVenue dialog header img{flex:none;width:56px;height:56px;border-radius:50%;object-fit:cover}
#lvWebVenue dialog header div{flex:1;min-width:0;overflow-wrap:anywhere}
#lvWebVenue dialog h2{margin:0;font-size:17px;line-height:1.4}
#lvWebVenue dialog h2 a{color:inherit}
#lvWebVenue dialog header p{margin:0;color:#56687d;font-size:13px}
#lvWebVenue dialog button{min-width:44px;min-height:44px;padding:0 12px;border:1px solid #cbd5e1;border-radius:10px;background:#fff;color:inherit;font:inherit}
#lvWebVenue dialog button[aria-pressed="true"]{background:#243244;color:#fff}
#lvWebVenue dialog .d-voice{display:flex;flex-wrap:wrap;gap:8px;padding:0 12px 12px}
#lvWebVenue dialog ol{flex:1;min-height:0;overflow-y:auto;overscroll-behavior:contain;padding:0 12px 12px}
#lvWebVenue dialog li{display:flex;gap:12px;justify-content:space-between;padding:8px 0;border-top:1px solid #e4eaf2;overflow-wrap:anywhere}
#lvWebVenue dialog time{flex:none;color:#56687d;font-size:12px;line-height:20px}
`;

function ensureStyle() {
  if (document.getElementById('lvWebVenueStyle')) return;
  const style = document.createElement('style');
  style.id = 'lvWebVenueStyle';
  style.textContent = STYLE;
  document.head.appendChild(style);
}

/**
 * v0.1.1747: 顔が無い・読めないときは、その人ごとのゆっくり顔(PC の会場と同じ)。それも作れないときだけ既定の顔。
 * @param {HTMLImageElement} img @param {string} src @param {{ userId?: string, key?: string }} seat
 */
function setFace(img, src, seat) {
  const fallback = () => phoneVenueFallbackFace(src, seat) || DEFAULT_FACE;
  img.onerror = () => {
    img.onerror = () => {
      img.onerror = null;
      img.src = DEFAULT_FACE;
    };
    img.src = fallback();
  };
  img.src = src || fallback();
}

/**
 * 題・映像の URL・操作。onClose = 会場だけのページで、閉じたら行く先(無ければ会場を隠すだけ)。
 * numbers = 会場の中に置く数字の箱(el)・いまの話題を出す場所(topics)・下の1行に出す数字。
 * @typedef {{ title?: string, watchUrl?: string, onBlock?: () => void,
 *   giftSound?: (tier: string) => void,
 *   onClose?: () => void,
 *   numbers?: { el: HTMLElement, topics: HTMLElement, summary: () => [label: string, value: string][] },
 *   voice?: { isOn: () => boolean, toggle: () => unknown, onChange: (f: () => void) => void, credit?: () => string,
 *     tryVoice?: (uid: string) => void, changeVoice?: (uid: string) => void, isMuted?: (uid: string) => boolean, setMuted?: (uid: string, muted: boolean) => void } | null }} VenueInfo
 * つながり具合。waiting = コメントがまだ無いときに出す文。
 * @typedef {{ text: string, waiting: string, onRetry?: (() => void)|null }} VenueStatus
 * 応援者の表。undefined = その数を持っていない(列を出さない。広告は、居ないときも出さない)・null = 取りに行っている途中。
 * @typedef {{ gift?: any[]|null, ad?: any[]|null, comment?: any[]|null }} VenueSupporters
 * 顔を押したときに出す人。
 * @typedef {{ key: string, uid: string, name: string, avatar: string }} VenueWho
 */

/**
 * 顔の画像。
 * @param {string} src @param {{ userId?: string, key?: string }} person
 */
function createFace(src, person) {
  const img = document.createElement('img');
  img.alt = '';
  img.referrerPolicy = 'no-referrer';
  setFace(img, src, person);
  return img;
}

/** @param {string} tag @param {string} text */
function emptyNote(tag, text) {
  const node = document.createElement(tag);
  node.className = 'v-empty';
  node.textContent = text;
  return node;
}

/** @param {string} tag @param {string} className @param {string} text */
function textEl(tag, className, text) {
  const node = document.createElement(tag);
  node.className = className;
  node.textContent = text;
  return node;
}

/** @param {string} text @param {() => void} act */
function barButton(text, act) {
  const b = document.createElement('button');
  b.type = 'button';
  b.textContent = text;
  b.addEventListener('click', act);
  return b;
}

/** 応援者トップの札の動き。動きを減らす設定の人には、すぐ置く。 */
const MOVE = matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : { duration: 500, easing: 'ease-out' };

const ptText = (/** @type {number} */ pt) => `${pt.toLocaleString('ja-JP')}pt`;

/** @param {{ count: number, pt: number }} p */
const personCounts = (p) => [p.count ? `コメント ${p.count}件` : '', p.pt ? `ギフト ${ptText(p.pt)}` : ''].filter(Boolean).join('・');

/** 発言1行の文字(ギフトは品名と pt)。 @param {any} row */
const rowText = (row) => (row.kind === 'gift' ? textEl('div', 'f-gift', `${row.itemName || 'ギフト'}${giftPoint(row.point)}`) : textEl('div', '', row.text));

/** @param {unknown} point */
const giftPoint = (point) => (Number(point) > 0 ? ` (${Number(point).toLocaleString('ja-JP')}pt)` : '');

export function createPhoneVenue() {
  /** @type {Set<string>|null} */
  let seen = null;
  /** @type {any[]} */
  let lastRows = [];
  /** @type {HTMLElement|null} */
  let root = null;
  /** @type {HTMLElement|null} */
  let seatsEl = null;
  /** @type {HTMLElement|null} */
  let giftEl = null;
  /** @type {any} */
  let wakeLock = null;
  /** @type {Map<string, HTMLElement>} */
  const seatByKey = new Map();
  /** @type {{ item: string, who: string, tier: string }[]} */
  const giftQueue = [];
  let giftBusy = false;
  let seatsSig = '';
  let feedSig = '';
  let stripSig = '';
  /** 席順(居る人の席は動かさない=keepPhoneVenueSeats)。 */
  /** @type {ReturnType<typeof buildPhoneVenueSeats>} */
  let seats = [];
  /** @type {Record<string, HTMLElement>} */
  const el = {};
  /** 順番を待っている吹き出し(まとめて届いても読める間で出す)。 @type {{ personKey: string, text: string }[]} */
  const bubbleQueue = [];
  let bubbleTimer = 0;
  /** @type {VenueSupporters} */
  let supporters = {};
  /** 応援者トップの列ごとの、いま出ている人(人のキー → 札)。順位が変わったら札を動かす。 @type {Map<string, Map<string, HTMLElement>>} */
  const topCells = new Map(BOARDS.map(([kind]) => [kind, new Map()]));
  /** 人ごとのコメント数とギフト(数えている形だけ)。 @type {Map<string, import('../src/lib/phoneVenueModel.js').VenuePerson>|null} */
  let people = null;
  /** 席・応援者の札 → 描いた名前と顔。 @type {WeakMap<Element, string>} */
  const faceOf = new WeakMap();
  /** 顔を押せる部品 → その人。 @type {WeakMap<Element, VenueWho>} */
  const whoOf = new WeakMap();
  let pickedAt = 0;
  /** @type {VenueInfo} */
  let info = {};
  /** @type {VenueStatus} */
  let status = { text: '', waiting: 'コメントを待っています' };
  /** 2026-12-05: 場の空気の帯(PC の会場と同じ部品)。見出しの中に置く=吹き出しが帯を避ける(placeBubble の .v-head)。 */
  /** @type {HTMLElement|null} */
  let atmEl = null;
  /** @type {unknown} */
  let lastAtmosphere = null;
  /** v0.1.1742: 読み上げ(🗣)が鳴っているか。鳴っている間はコメントの吹き出しを声に合わせる。 */
  /** @type {() => boolean} */
  let voiceActive = () => false;
  let voiceWaitMs = VOICE_WAIT_MAX_MS;
  /**
   * v0.1.1751: 声がコメント鏡より先に届いた番号(番号 → 声が終わる時刻)。スマホは声を3秒ごと・鏡を5秒ごとに
   *   取るので、声が先に鳴ることがある。そのとき吹き出しを15秒待たせず、鏡に来た瞬間に出す(実機で6個が一度に出ていた)。
   * @type {Map<string, number>}
   */
  const playedEarly = new Map();
  /** 声を待っている吹き出し(コメント番号 → 出す内容と、声が来なかったときの保険のタイマー)。 */
  /** @type {Map<string, { personKey: string, text: string, timer: any }>} */
  const waitingVoice = new Map();

  const isOpen = () => !!root && !root.hidden;
  /** 開いた・閉じたの知らせ先(広い画面で数字の画面と並べる live-view-wide.js)。 */
  /** @type {(open: boolean) => void} */
  let onToggle = () => {};
  /** @param {(row: any) => boolean} test */
  const latestRow = (test) => lastRows.slice().reverse().find(test);

  /** いまの枠に座れる人数。席がまだ無いときは、見えない席を1つ置いて大きさを測る。 */
  function seatCapacity() {
    if (!seatsEl || !seatsEl.clientHeight) return PHONE_VENUE_MAX_SEATS;
    const real = seatsEl.querySelector('.v-seat');
    const probe = real || seatsEl.appendChild(createSeat({ key: '', name: '席', userId: '', avatarUrl: DEFAULT_FACE }));
    const css = getComputedStyle(seatsEl);
    const capacity = phoneVenueSeatCapacity({
      height: seatsEl.clientHeight,
      padTop: parseFloat(css.paddingTop),
      padBottom: parseFloat(css.paddingBottom),
      cols: css.gridTemplateColumns.split(' ').length,
      seatH: /** @type {HTMLElement} */ (probe).offsetHeight,
      gapY: parseFloat(css.rowGap)
    });
    if (!real) probe.remove();
    return capacity;
  }

  /** 名前と顔が前と同じなら、その札か席。違えば無し。 @param {HTMLElement|undefined} node @param {string} name @param {string} avatar */
  const sameFace = (node, name, avatar) => (node && faceOf.get(node) === `${name}|${avatar}` ? node : undefined);

  /** @param {{ key: string, name: string, userId: string, avatarUrl: string }} seat */
  function createSeat(seat) {
    const node = document.createElement('button');
    node.type = 'button';
    node.className = 'v-seat';
    node.append(document.createElement('img'), textEl('span', 's-name', ''), textEl('span', 's-sub', ''));
    paintSeatFace(node, seat);
    return node;
  }

  /** 席の名前と顔。あとから本名や顔が届いたら、出ている吹き出しは残して、名前と顔だけ替える。 @param {HTMLElement} node @param {{ key: string, name: string, userId: string, avatarUrl: string }} seat */
  function paintSeatFace(node, seat) {
    if (sameFace(node, seat.name, seat.avatarUrl)) return;
    faceOf.set(node, `${seat.name}|${seat.avatarUrl}`);
    whoOf.set(node, { key: seat.key, uid: seat.userId, name: seat.name, avatar: seat.avatarUrl });
    /** @type {HTMLElement} */ (node.querySelector('img')).replaceWith(createFace(seat.avatarUrl, seat));
    /** @type {HTMLElement} */ (node.querySelector('.s-name')).textContent = seat.name || '名無し';
  }

  /** 席の下の数(ギフトをした人は pt、していない人はコメント数)。届くたびに書き換える。 */
  function paintSeatCounts() {
    if (!people) return;
    for (const [key, node] of seatByKey) {
      const p = people.get(key);
      const text = p?.pt ? ptText(p.pt) : `${p?.count || 0}件`;
      const sub = /** @type {HTMLElement} */ (node.querySelector('.s-sub'));
      if (sub.textContent !== text) sub.textContent = text;
    }
  }

  /** 席を描く。同じ人の席は使い回す(描き直しが何度来ても、出ている吹き出しを消さない)。 */
  function paintSeats() {
    if (!seatsEl) return;
    seatsEl.toggleAttribute('data-few', buildPhoneVenueSeats(lastRows, FEW_SEATS + 1).length <= FEW_SEATS);
    seats = keepPhoneVenueSeats(seats, buildPhoneVenueSeats(lastRows, seatCapacity()));
    const sig = seats.map((x) => `${x.key}|${x.avatarUrl}|${x.name}`).join('\n') || `empty|${status.waiting}`;
    if (sig === seatsSig) return;
    seatsSig = sig;
    const old = new Map(seatByKey);
    seatByKey.clear();
    if (!seats.length) {
      seatsEl.replaceChildren(emptyNote('p', status.waiting));
      return;
    }
    const nodes = seats.map((seat) => {
      const node = old.get(seat.key) || createSeat(seat);
      paintSeatFace(node, seat);
      seatByKey.set(seat.key, node);
      return node;
    });
    seatsEl.replaceChildren(...nodes);
    relayoutBubbles();
  }

  /** 応援者トップ。順位が変わった人の札は、前の場所から新しい場所へ動く。隠した人(🚩)は出さない。 */
  function paintSupporters() {
    if (!root) return;
    const hidden = new Set(readBlocklist());
    for (const [kind, , unit] of BOARDS) {
      const board = el[kind];
      board.hidden = supporters[kind] === undefined || (kind === 'ad' && !supporters.ad?.length);
      if (board.hidden) continue;
      const list = /** @type {HTMLElement} */ (board.querySelector('ol'));
      const cells = /** @type {Map<string, HTMLElement>} */ (topCells.get(kind));
      const rows = supporters[kind]?.filter((r) => !hidden.has(String(r.uid || '')));
      const before = new Map([...cells].map(([key, li]) => [key, { left: li.offsetLeft, top: li.offsetTop }]));
      const next = new Map();
      for (const r of rows || []) {
        // ID の無い「名無し」は何人もいる。まとめると1位が消えるので、2人目からは別の札にする。
        const who = phoneVenuePersonKey({ userId: r.uid, name: r.name });
        let key = who;
        for (let n = 2; next.has(key); n += 1) key = `${who}#${n}`;
        next.set(key, updateTopCell(sameFace(cells.get(key), r.name, topAvatar(r)) || createTopCell(key, r), r, unit));
      }
      topCells.set(kind, next);
      if (!next.size) {
        list.replaceChildren(emptyNote('li', rows ? 'まだいません' : '取得中…'));
        continue;
      }
      const nodes = [...next.values()];
      if (nodes.some((li, i) => list.children[i] !== li) || list.children.length !== nodes.length) list.replaceChildren(...nodes);
      if (!before.size) continue;
      for (const [key, li] of next) {
        const old = before.get(key);
        if (!old) li.animate([{ opacity: 0, transform: 'scale(.6)' }, { opacity: 1, transform: 'none' }], MOVE);
        else if (old.left !== li.offsetLeft || old.top !== li.offsetTop) {
          li.animate([{ transform: `translate(${old.left - li.offsetLeft}px,${old.top - li.offsetTop}px)` }, { transform: 'none' }], MOVE);
        }
      }
    }
  }

  /** @param {any} r */
  const topAvatar = (r) => r.avatar || phoneVenueAvatar({ userId: r.uid });

  /** @param {string} key @param {any} r */
  function createTopCell(key, r) {
    const li = document.createElement('li');
    const b = document.createElement('button');
    b.type = 'button';
    const avatar = topAvatar(r);
    faceOf.set(li, `${r.name}|${avatar}`);
    whoOf.set(b, { key, uid: r.uid || '', name: r.name, avatar });
    b.append(createFace(avatar, { userId: r.uid, key }), textEl('span', 't-rank', ''), textEl('span', 't-name', r.name || '名無し'), textEl('span', 't-point', ''));
    li.append(b);
    return li;
  }

  /** @param {HTMLElement} li @param {any} r @param {string} unit */
  function updateTopCell(li, r, unit) {
    const b = /** @type {HTMLElement} */ (li.firstElementChild);
    b.dataset.rank = String(r.rank);
    /** @type {HTMLElement} */ (b.querySelector('.t-rank')).textContent = String(r.rank);
    const point = /** @type {HTMLElement} */ (b.querySelector('.t-point'));
    const text = `${Number(r.point).toLocaleString('ja-JP')}${unit}`;
    if (point.textContent !== text) {
      if (point.textContent) b.querySelector('img')?.animate([{ transform: 'none' }, { transform: 'scale(1.2)' }, { transform: 'none' }], MOVE);
      point.textContent = text;
    }
    return li;
  }

  /**
   * PICK UP。読み上げているコメントを大きく出す。読み上げていないときは、吹き出しに出たコメントを読める間だけ置く。
   * @param {string} personKey @param {string} text @param {boolean} [spoken]
   */
  function pick(personKey, text, spoken = false) {
    const row = latestRow((r) => phoneVenuePersonKey(r) === personKey);
    const now = Date.now();
    if (!row || (!spoken && now - pickedAt < PICK_MS)) return;
    pickedAt = now;
    const avatar = phoneVenueAvatar(row);
    whoOf.set(el.pick, { key: personKey, uid: row.userId || '', name: row.name, avatar });
    el.pick.removeAttribute('data-empty');
    const words = document.createElement('span');
    words.className = 'p-words';
    words.append(textEl('span', 'p-name', row.name || '名無し'), textEl('span', 'p-text', text));
    el.pick.replaceChildren(textEl('span', 'p-badge', 'PICK UP'), createFace(avatar, { userId: row.userId, key: personKey }), words);
  }

  /** 顔を押した人の発言(拡張の会場の発言パネルと同じ中身)。 @param {VenueWho} who */
  function openPerson(who) {
    const rows = lastRows.filter((r) => phoneVenuePersonKey(r) === who.key).reverse();
    const p = people?.get(who.key);
    const now = Date.now();
    const head = document.createElement('header');
    const title = document.createElement('h2');
    const href = nicoUserPageUrl(who.uid);
    if (href) {
      const a = textEl('a', '', who.name || who.uid);
      Object.assign(a, { href, target: '_blank', rel: 'noopener' });
      title.append(a);
    } else title.textContent = who.name || '名無し';
    const words = document.createElement('div');
    words.append(title);
    if (p) {
      words.append(textEl('p', '', personCounts(p)), textEl('p', '', buildVenuePresenceNote({ count: p.count, giftCount: null, lastAt: p.lastAt, nowMs: now })));
    }
    const close = barButton('✕', () => /** @type {HTMLDialogElement} */ (el.person).close());
    close.setAttribute('aria-label', '閉じる');
    head.append(createFace(who.avatar, { userId: who.uid, key: who.key }), words, close);
    const list = document.createElement('ol');
    list.append(...rows.map((r) => {
      const li = document.createElement('li');
      li.append(rowText(r), textEl('time', '', formatVenueHoverRelativeTime(r.at, now)));
      return li;
    }));
    if (!rows.length) list.append(emptyNote('li', 'この端末に届いた発言は、まだありません'));
    el.person.replaceChildren(head, ...personVoice(who.uid), list);
    /** @type {HTMLDialogElement} */ (el.person).showModal();
  }

  /** その人の声(端末の声で読むときだけ)。 @param {string} uid @returns {HTMLElement[]} */
  function personVoice(uid) {
    const { voice } = info;
    if (!uid || !voice?.changeVoice) return [];
    const box = document.createElement('div');
    box.className = 'd-voice';
    const mute = barButton('読まない', () => {
      const muted = !voice.isMuted?.(uid);
      voice.setMuted?.(uid, muted);
      mute.setAttribute('aria-pressed', String(muted));
    });
    mute.setAttribute('aria-pressed', String(Boolean(voice.isMuted?.(uid))));
    const other = barButton('別の声にする', () => {
      voice.changeVoice?.(uid);
      mute.setAttribute('aria-pressed', 'false');
    });
    box.append(barButton('声を聞く', () => voice.tryVoice?.(uid)), other, mute);
    return [box];
  }

  /** 新着コメント(新しい順)。前からある行は使い回し、読み返している途中なら見ている位置を保つ。 */
  function paintFeed() {
    if (!root) return;
    const rows = lastRows.slice(-FEED_MAX).reverse();
    const sig = `${status.waiting}\n${rows.map(phoneVenueRowKey).join('\n')}`;
    if (sig === feedSig) return;
    feedSig = sig;
    const old = new Map(Array.from(el.feed.children, (li) => [/** @type {HTMLElement} */ (li).dataset.key, li]));
    const { scrollTop, scrollHeight } = el.feed;
    const items = rows.map((row) => old.get(phoneVenueRowKey(row)) || feedItem(row));
    el.feed.replaceChildren(...(items.length ? items : [emptyNote('li', status.waiting)]));
    if (scrollTop > 0) el.feed.scrollTop = scrollTop + el.feed.scrollHeight - scrollHeight;
  }

  /** @param {any} row */
  function feedItem(row) {
    const li = document.createElement('li');
    li.dataset.key = phoneVenueRowKey(row);
    const avatar = phoneVenueAvatar(row);
    const key = phoneVenuePersonKey(row);
    if (key) whoOf.set(li, { key, uid: row.userId || '', name: row.name, avatar });
    const words = document.createElement('div');
    words.append(textEl('div', 'f-name', row.name || '名無し'), rowText(row));
    li.append(createFace(avatar, row), words);
    return li;
  }

  /** 題・つながり具合・操作の帯。 */
  function paintInfo() {
    if (!root) return;
    el.name.textContent = info.title || '会場';
    el.status.textContent = [people?.size ? `会場参加者 ${people.size}人` : '', status.text].filter(Boolean).join('・');
    el.list.setAttribute('aria-pressed', String(root.hasAttribute('data-feed')));
    const { voice, watchUrl, onBlock, onClose } = info;
    el.close.setAttribute('aria-label', onClose ? '開始画面へ戻る' : '会場を閉じる');
    el.watch.hidden = !watchUrl;
    el.tip.hidden = !watchUrl;
    if (watchUrl) el.watch.setAttribute('href', watchUrl);
    el.voice.hidden = !voice;
    el.voice.textContent = voice?.isOn() ? '読み上げ中' : '読み上げ';
    el.voice.setAttribute('aria-pressed', String(Boolean(voice?.isOn())));
    const credit = voice?.credit?.() || '';
    el.credit.hidden = !credit;
    el.credit.textContent = `声: ${credit}`;
    el.block.hidden = !onBlock;
    el.retry.hidden = !status.onRetry;
  }

  /** 数字の板(小さいスマホではタブ)を開け閉めする。幅600px以上ではいつも出ている。 @param {boolean} open */
  function showNumbers(open) {
    root?.toggleAttribute('data-numbers', open);
    el.venueTab.setAttribute('aria-pressed', String(!open));
    el.numbersTab.setAttribute('aria-pressed', String(open));
  }

  /** 下の1行。数字は箱に出ている値をそのまま写す(2か所で違う数を出さない)。 */
  function paintStrip() {
    if (!info.numbers || !isOpen()) return;
    const parts = info.numbers.summary();
    const sig = parts.join();
    if (sig === stripSig) return;
    stripSig = sig;
    const shown = textEl('span', 'st-parts', '');
    shown.append(...parts.map(([label, value]) => {
      const part = textEl('span', '', label);
      part.append(textEl('b', '', value));
      return part;
    }));
    el.strip.replaceChildren(shown, textEl('span', 'st-open', '数字を見る'));
  }

  /**
   * コメントの吹き出しを順番に出す。直接受信は数秒ぶんがまとめて届くので、出る数と間を決めておく。
   * @param {string} personKey @param {string} text
   */
  function queueBubble(personKey, text) {
    bubbleQueue.push({ personKey, text });
    if (bubbleQueue.length > PHONE_VENUE_BUBBLE_QUEUE_MAX) bubbleQueue.shift();
    pumpBubbles();
  }

  function pumpBubbles() {
    clearTimeout(bubbleTimer);
    if (!bubbleQueue.length) return;
    const live = bubblesByAge();
    const max = matchMedia('(width >= 740px)').matches ? BUBBLES_WIDE : BUBBLES_NARROW;
    const wait = phoneVenueBubbleWaitMs({ bornAt: live.map((x) => Number(x.dataset.born)), max, nowMs: Date.now() });
    if (!wait) {
      if (live.length >= max) fadeOut(live[0]);
      const next = /** @type {{ personKey: string, text: string }} */ (bubbleQueue.shift());
      bubble(next.personKey, next.text);
    }
    if (bubbleQueue.length) bubbleTimer = window.setTimeout(pumpBubbles, wait || 1);
  }

  /**
   * v0.1.1760: 吹き出しを「他の吹き出し・見出し・ギフトの札」に被らない向き(上/下/横)へ置く(判定は lib の bubblePlacement.js)。
   *   置き場が無く古い吹き出しを隠したら、隠れた方を先に消す(重なった文字は読めない=新しい発言が主役)。
   * @param {string} personKey @param {string} text @param {number} [ms] 出しておく長さ(声の長さに合わせるとき)
   */
  function bubble(personKey, text, ms = BUBBLE_MS) {
    const seat = seatByKey.get(personKey);
    if (!text) return;
    if (!voiceActive()) pick(personKey, text);
    if (!seat || !seat.offsetWidth) return;
    seat.querySelector('.v-bubble')?.remove();
    const words = [...text];
    const short = words.length > BUBBLE_CHARS ? `${words.slice(0, BUBBLE_CHARS).join('')}…` : text;
    const b = document.createElement('div');
    b.className = 'v-bubble';
    const emotion = applyEmotionTone(b, text);
    applyEmotionTone(seat, text, { emotion });
    if (emotion && emotion.icon) {
      b.classList.add('v-bubble--has-ico');
      const ico = document.createElement('span');
      ico.className = 'v-bubble__ico';
      ico.setAttribute('aria-hidden', 'true');
      ico.textContent = emotion.icon;
      b.append(ico, document.createTextNode(short));
    } else {
      b.textContent = short;
    }
    b.dataset.born = String(Date.now());
    seat.appendChild(b);
    const others = liveBubbles().filter((x) => x !== b);
    const box = placeBubble(b, others);
    const otherBoxes = others.map((x) => x.getBoundingClientRect());
    for (const i of coveredBubbleIndexes(box, otherBoxes, 0.05)) fadeOut(others[i]);
    bounce(personKey);
    setTimeout(() => fadeOut(b), ms);
  }

  const liveBubbles = () => /** @type {HTMLElement[]} */ (Array.from(root?.querySelectorAll('.v-bubble:not(.leaving)') || []));

  /**
   * 吹き出し1つを、その席の近くの被らない場所へ置く(席の中の絶対配置)。戻り値=置いた箱(画面座標)。
   * @param {HTMLElement} b @param {HTMLElement[]} others 避ける吹き出し
   */
  function placeBubble(b, others) {
    const seat = /** @type {HTMLElement} */ (b.parentElement);
    // 2026-12-05: 席(顔+名前)ごとを基準にする=下に出すときは自分の名前の下へ(顔の直下だと自分と隣の名前を隠していた)。
    const s = seat.getBoundingClientRect();
    // 混んで置き場が無いときは、ほかの人の顔や名前より、古い吹き出しに重ねる(重なった方は先に消える)。
    const obstacles = others.map((x) => {
      const r = x.getBoundingClientRect();
      return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, weight: 1.5 };
    });
    // 2026-12-05: ほかの人の名前・顔も避ける(2段目の吹き出しが1段目の名前を隠していた)。
    const seatRects = [];
    for (const other of seatByKey.values()) {
      if (other === seat) continue;
      seatRects.push({ face: other.querySelector('img')?.getBoundingClientRect(), name: other.querySelector('.s-name')?.getBoundingClientRect() });
    }
    obstacles.push(...seatObstacles(seatRects));
    for (const part of root?.querySelectorAll('.v-head,.v-boards,.v-pick,.v-feedbox,.v-numbers,.v-strip,.v-tabs,.v-credit,.v-bar') || []) {
      const r = part.getBoundingClientRect();
      if (r.height) obstacles.push({ left: r.left, top: r.top, right: r.right, bottom: r.bottom, weight: 3 });
    }
    if (giftEl?.classList.contains('show')) {
      const g = giftEl.getBoundingClientRect();
      obstacles.push({ left: g.left, top: g.top, right: g.right, bottom: g.bottom, weight: 2 });
    }
    const area = /** @type {HTMLElement} */ (seatsEl).getBoundingClientRect();
    const page = /** @type {HTMLElement} */ (root).getBoundingClientRect(); // 数字の画面と並ぶ間は、画面全体より小さい
    const w = b.offsetWidth || 120;
    const h = b.offsetHeight || 30;
    const pl = chooseBubblePlacement({
      anchor: s,
      size: { w, h },
      bounds: { left: area.left + 4, top: page.top + 6, right: area.right - 4, bottom: page.bottom - 6 },
      obstacles,
      gap: 5,
      prefer: /** @type {any} */ (b.dataset.side) || null
    });
    b.dataset.side = pl.side;
    b.style.left = `${pl.left - s.left}px`;
    b.style.top = `${pl.top - s.top}px`;
    b.style.setProperty('--tail', `${pl.tail}px`);
    return { left: pl.left, top: pl.top, right: pl.left + w, bottom: pl.top + h };
  }

  const bubblesByAge = () => liveBubbles().sort((a, b) => Number(a.dataset.born) - Number(b.dataset.born));

  /** 席の並びが変わったら、出ている吹き出しを古い順に置き直す(席と一緒に動いて画面の外へはみ出さないように)。 */
  function relayoutBubbles() {
    const all = bubblesByAge();
    all.forEach((b, i) => placeBubble(b, all.slice(0, i)));
  }

  /** @param {Element} b */
  function fadeOut(b) {
    if (b.classList.contains('leaving')) return;
    b.classList.add('leaving');
    setTimeout(() => b.remove(), 300);
  }

  /** @param {string} personKey */
  function bounce(personKey) {
    const seat = seatByKey.get(personKey);
    if (!seat) return;
    seat.classList.remove('bounce');
    void seat.offsetWidth;
    seat.classList.add('bounce');
  }

  function nextGift() {
    if (!giftEl || giftBusy) return;
    const g = giftQueue.shift();
    if (!g) return;
    giftBusy = true;
    giftEl.dataset.tier = g.tier;
    const item = document.createElement('div');
    item.className = 'g-item';
    item.textContent = `🎁 ${g.item}`;
    const who = document.createElement('div');
    who.textContent = g.who;
    giftEl.replaceChildren(item, who);
    giftEl.classList.add('show');
    info.giftSound?.(g.tier);
    setTimeout(() => {
      giftEl?.classList.remove('show');
      setTimeout(() => {
        giftBusy = false;
        nextGift();
      }, 400);
    }, GIFT_MS[g.tier] || GIFT_MS.small);
  }

  /** @param {boolean} on */
  async function holdScreen(on) {
    try {
      if (on && !wakeLock && /** @type {any} */ (navigator).wakeLock) {
        wakeLock = await /** @type {any} */ (navigator).wakeLock.request('screen');
      } else if (!on && wakeLock) {
        await wakeLock.release();
        wakeLock = null;
      }
    } catch {
      wakeLock = null; // 使えない端末・電池節約中は何もしない
    }
  }

  /** 署名が同じなら触らない(paintAtmosphereHost)。元が無いときは隠す。 */
  function paintAtmosphere() {
    if (!atmEl) return;
    if (!lastAtmosphere) { atmEl.hidden = true; return; }
    // 会場の一番上にゲージ、数字の箱に話題や質問(拡張の会場・POP と同じ分け方)。
    try {
      paintAtmosphereHost(atmEl, lastAtmosphere, { slim: true, theme: 'dark' });
      if (info.numbers) paintTopicsHost(info.numbers.topics, lastAtmosphere);
    } catch { atmEl.hidden = true; }
  }

  function build() {
    ensureStyle();
    root = document.createElement('div');
    root.id = 'lvWebVenue';
    root.hidden = true;
    root.setAttribute('role', 'dialog');
    root.setAttribute('aria-label', 'かんたん会場モード');
    const head = document.createElement('div');
    head.className = 'v-head';
    const title = document.createElement('div');
    title.className = 'v-title';
    el.name = document.createElement('div');
    el.status = document.createElement('div');
    el.status.className = 'v-status';
    title.append(el.name, el.status);
    const close = document.createElement('button');
    close.type = 'button';
    close.className = 'v-close';
    close.textContent = '✕ 閉じる';
    close.addEventListener('click', () => (info.onClose || api.close)());
    el.close = close;
    head.append(title, close);
    ensureAtmosphereCompactStyle(document);
    atmEl = document.createElement('div');
    atmEl.className = 'nlsb-atm';
    atmEl.hidden = true;
    atmEl.setAttribute(ATMOSPHERE_HOST_ATTR, '1');
    atmEl.setAttribute('role', 'group');
    atmEl.setAttribute('aria-label', '場の空気バランス');
    head.appendChild(atmEl);
    giftEl = document.createElement('div');
    giftEl.className = 'v-gift';
    seatsEl = document.createElement('div');
    seatsEl.className = 'v-seats';
    const body = document.createElement('div');
    body.className = 'v-body';
    body.append(seatsEl, buildFeed());
    if (info.numbers) body.append(buildNumbers(info.numbers.el));
    el.pick = barButton('', () => {});
    el.pick.className = 'v-pick';
    el.pick.dataset.empty = '';
    el.person = document.createElement('dialog');
    el.person.addEventListener('click', (ev) => { if (ev.target === el.person) /** @type {HTMLDialogElement} */ (el.person).close(); });
    el.credit = textEl('p', 'v-credit', '');
    root.append(head, buildBoards(), el.pick, body, ...(info.numbers ? [el.strip, el.tabs] : []), el.credit, buildBar(), giftEl, el.person);
    root.addEventListener('click', (ev) => {
      for (let node = /** @type {Element|null} */ (ev.target); node && node !== root; node = node.parentElement) {
        const who = whoOf.get(node);
        if (who) return openPerson(who);
      }
    });
    document.body.appendChild(root);
    // 回転・画面分割・場の空気の行数で席の枠が変わったら、座れる人数を数え直す。
    new ResizeObserver(() => {
      if (!isOpen()) return;
      paintSeats();
      relayoutBubbles();
    }).observe(seatsEl);
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible' && isOpen()) void holdScreen(true);
    });
  }

  function buildBoards() {
    const boards = document.createElement('section');
    boards.className = 'v-boards';
    boards.setAttribute('aria-label', '応援者トップ');
    for (const [kind, label] of BOARDS) {
      const board = document.createElement('div');
      board.className = 'v-board';
      board.dataset.kind = kind;
      const list = document.createElement('ol');
      list.className = 'v-top';
      board.append(textEl('h2', '', `${label}\nトップ`), list);
      el[kind] = board;
      boards.append(board);
    }
    return boards;
  }

  /** 数字の箱と、それを出す下の1行・タブ。 @param {HTMLElement} numbers */
  function buildNumbers(numbers) {
    const box = document.createElement('section');
    box.className = 'v-numbers';
    const h = document.createElement('header');
    h.append(textEl('h2', '', '数字と順位'), barButton('閉じる', () => showNumbers(false)));
    box.append(h, numbers);
    el.strip = barButton('', () => showNumbers(true));
    el.strip.className = 'v-strip';
    el.tabs = document.createElement('div');
    el.tabs.className = 'v-tabs';
    el.venueTab = barButton('会場', () => showNumbers(false));
    el.numbersTab = barButton('数字', () => showNumbers(true));
    el.tabs.append(el.venueTab, el.numbersTab);
    root?.setAttribute('data-with-numbers', '');
    showNumbers(false);
    setInterval(paintStrip, 1000);
    return box;
  }

  function buildFeed() {
    const box = document.createElement('section');
    box.className = 'v-feedbox';
    const h = document.createElement('h2');
    h.textContent = '新着コメント';
    el.feed = document.createElement('ol');
    el.feed.className = 'v-feed';
    box.append(h, el.feed);
    return box;
  }

  function buildBar() {
    const bar = document.createElement('div');
    bar.className = 'v-bar';
    el.watch = document.createElement('a');
    el.watch.textContent = '映像を開く';
    Object.assign(el.watch, { target: '_blank', rel: 'noopener' });
    el.tip = document.createElement('span');
    el.tip.className = 'v-tip';
    el.tip.textContent = '画面分割で映像と会場を並べられます';
    el.list = barButton('コメント一覧', () => {
      root?.toggleAttribute('data-feed');
      paintInfo();
    });
    el.list.className = 'v-list';
    el.retry = barButton('つなぎ直す', () => status.onRetry?.());
    el.voice = barButton('読み上げ', () => { info.voice?.toggle(); paintInfo(); });
    el.block = barButton('隠す・報告', () => info.onBlock?.());
    bar.append(el.watch, el.list, el.retry, el.voice, el.block, el.tip);
    return bar;
  }

  /** 開いている間だけ、届いている物を全部描く。 */
  function paintAll() {
    paintInfo();
    paintAtmosphere();
    paintStrip();
    paintSupporters();
    paintFeed();
    paintSeats();
    paintSeatCounts();
  }

  const api = {
    isOpen,
    open() {
      if (!root) build();
      if (!root) return;
      root.hidden = false;
      onToggle(true); // 席を描く前に会場の大きさを決める
      paintAll();
      void holdScreen(true);
    },
    close() {
      if (root) root.hidden = true;
      onToggle(false);
      giftQueue.length = 0;
      bubbleQueue.length = 0;
      clearTimeout(bubbleTimer);
      for (const w of waitingVoice.values()) clearTimeout(w.timer);
      waitingVoice.clear();
      playedEarly.clear();
      void holdScreen(false);
    },
    /** @param {(open: boolean) => void} fn */
    setOnToggle(fn) {
      onToggle = fn;
    },
    /** 題・映像の URL・読み上げ・隠す操作。渡した項目だけ差し替える。無い操作のボタンは出さない。 @param {VenueInfo} next */
    setInfo(next) {
      if (next.voice && next.voice !== info.voice) next.voice.onChange(paintInfo);
      info = { ...info, ...next };
      paintInfo();
    },
    /** つながり具合(見出しの下)と、コメントが無いときの文。 @param {VenueStatus} next */
    setStatus(next) {
      status = next;
      if (isOpen()) paintAll();
    },
    /** 応援者の表。渡した欄だけ差し替える。行は { rank, name, point, avatar, url, uid }。 @param {VenueSupporters} next */
    onSupporters(next) {
      supporters = { ...supporters, ...next };
      if (isOpen()) paintSupporters();
    },
    /** 人ごとのコメント数とギフト。席の下の数・参加者の人数・発言の画面に使う。onRows の前に渡す。 @param {NonNullable<typeof people>} next */
    onPeople(next) {
      people = next;
      if (isOpen()) paintInfo();
    },
    /** v0.1.1742: 読み上げが鳴っているかを教える口。waitMs = 吹き出しが声を待つ最長。 @param {() => boolean} fn @param {number} [waitMs] */
    setVoiceActive(fn, waitMs = VOICE_WAIT_MAX_MS) {
      voiceActive = typeof fn === 'function' ? fn : () => false;
      voiceWaitMs = waitMs;
    },
    /**
     * v0.1.1742: そのコメントの声が鳴り始めた=待たせていた吹き出しを出す。
     * v0.1.1743: 声が終わるまで出しておく(長い声の途中で吹き出しが消えていた)。
     * @param {string} no @param {number} [durationMs]
     */
    onVoicePlay(no, durationMs = 0) {
      const row = latestRow((r) => String(r.no) === String(no));
      if (row && isOpen()) pick(phoneVenuePersonKey(row), row.text, true);
      const w = waitingVoice.get(String(no));
      if (!w && row) return; // 吹き出しは待ちきれずに先に出した
      if (!w) {
        // 鏡にまだ無い番号=声が先に来た。鏡に来たら残りの長さで出す。
        playedEarly.set(String(no), Date.now() + Math.max(0, Number(durationMs) || 0));
        while (playedEarly.size > 50) playedEarly.delete(/** @type {string} */ (playedEarly.keys().next().value));
        return;
      }
      clearTimeout(w.timer);
      waitingVoice.delete(String(no));
      if (isOpen()) bubble(w.personKey, w.text, Math.max(BUBBLE_MS, (Number(durationMs) || 0) + VOICE_TAIL_MS));
    },
    /**
     * 場の空気の帯の元(レーンの鏡=計算済みの数、無ければ鏡のセルの最近の発言)。閉じている間は覚えるだけ。
     * @param {unknown} source
     */
    onAtmosphere(source) {
      lastAtmosphere = source && typeof source === 'object' ? source : null;
      if (isOpen()) paintAtmosphere();
    },
    /** 鏡の行(古→新)が届くたびに呼ぶ。閉じている間も「見た」ことは覚える(開いた瞬間に一斉に出さない)。 past = 開く前の分が届いた(席にだけ入れる)。 @param {any[]} rows @param {{ past?: boolean }} [opts] */
    onRows(rows, { past = false } = {}) {
      lastRows = Array.isArray(rows) ? rows : [];
      const r = diffPhoneVenueEvents({ rows: lastRows, seen });
      seen = r.seen;
      if (!isOpen()) return;
      paintSeats();
      paintSeatCounts();
      paintFeed();
      if (past) return;
      for (const ev of r.events) {
        if (ev.type === 'gift') {
          giftQueue.push({ item: ev.itemName || 'ギフト', who: `${ev.name || '名無し'} さんから${giftPoint(ev.point)}`, tier: tierFromPoints(ev.point) });
          bounce(ev.personKey); // 品名は真ん中に大きく出すので、席は跳ねるだけ(吹き出しを重ねない)
        } else if (ev.no && playedEarly.has(ev.no)) {
          // 声はもう鳴った(鳴っている)=待たずに出す。声が残っていればその分まで残す。
          const left = /** @type {number} */ (playedEarly.get(ev.no)) - Date.now();
          playedEarly.delete(ev.no);
          pick(ev.personKey, ev.text, true);
          bubble(ev.personKey, ev.text, Math.max(BUBBLE_MS, left + VOICE_TAIL_MS));
        } else if (ev.no && voiceActive()) {
          // 声は PC が作って届くまで数秒遅れる=吹き出しは声が鳴った瞬間に出す。声が来なければ保険で出す。
          const timer = setTimeout(() => {
            waitingVoice.delete(ev.no);
            queueBubble(ev.personKey, ev.text);
          }, voiceWaitMs);
          waitingVoice.set(ev.no, { personKey: ev.personKey, text: ev.text, timer });
        } else {
          queueBubble(ev.personKey, ev.text);
        }
      }
      while (giftQueue.length > 5) giftQueue.shift();
      nextGift();
    }
  };
  return api;
}

/** @param {ReturnType<typeof createPhoneVenue>} venue */
export function mountPhoneVenueUi(venue) {
  if (document.getElementById('lvWebVenueBtn')) return;
  ensureStyle();
  const btn = document.createElement('button');
  btn.id = 'lvWebVenueBtn';
  btn.type = 'button';
  btn.textContent = '🎪';
  btn.setAttribute('aria-label', 'かんたん会場モードを開く');
  btn.addEventListener('click', (ev) => {
    ev.stopPropagation();
    venue.open();
  });
  addToPhoneDock(btn, PHONE_DOCK_ORDER.venue);
}
