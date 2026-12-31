// @ts-nocheck
/* global NL_BUILD_ID */
/**
 * 純Web版 応援ライブビュー（拡張なし・PC/スマホ共通）。
 *
 * ★方針（reference_liveview_popup_wholesale_copy.md）= 拡張内 応援ライブビュー
 *   （popup.html を iframe で丸ごと出す＝完璧）と「まったく同じ＝コピー」にする。
 *   セクションを1個ずつ独自に組み立てて足すのは【禁止・ユーザーが何度も否定】。
 *
 * このエントリは:
 *   1) `globalThis.chrome` を【本物 popup-entry を import する前に】シムとして設置する。
 *      - storage.local.get … 設定キーの既定値＋鏡キー（snapshot 由来）を返す（受動モード）。
 *      - runtime.getURL … `/app/<path>` へ（純Web配下のアセット）。
 *      - runtime.id … truthy（popup の hasExtensionContext() を満たす）。
 *      - storage.set/remove・onChanged・tabs/windows/scripting 等 … no-op スタブ。
 *   2) `?v=<token>` の snapshot を GET し、鏡（laneMirror/statCardsMirror/northStarMirror）を
 *      popup が読む storage キーに載せる。
 *   3) 本物 `popup-entry.js` を dynamic import で起動する（dock=liveview=受動ビュー：
 *      書かない/注入しない/外部 fetch しない）。popup.js 自身が初回ロード幕を外し・利用規約
 *      ゲートを隠し・hidden セクションを reveal する＝本物そっくりの骨格になる。
 *   4) popup が（生データ無しのため）空に描いた応援レーン/数字カード/北極星レーン/配信者カード/
 *      応援者ランキングを、本物の paint 関数で snapshot の鏡から塗り直す（似せて自作しない）。
 *   5) 60 秒ポーリングで snapshot を再取得し鏡を塗り直す（popup 本体は受動＝自律 refresh しない）。
 *
 * URL は popup と同じく `?inline=1&dock=liveview&lv=<lv>` 相当を満たす必要がある。
 *   実際の閲覧 URL は `/live-view?v=<token>`。lv は snapshot 由来で location に焼く（下記 seedLocationParams）。
 *
 * @module live-view-web
 */

// ── Sentryエラーレポータ(③専用・v0.1.1130) ──────────────────────────────
// ③は「他人のスマホ」で動く=状態速報のコピペを頼めない唯一の場所。未捕捉例外だけを Sentry へ送る。
// PIIはスクラビング構造で保証(URLのquery/hash全落とし=viewTokenを送らない・コメント本文は不収集)。
// DSN は公開値(secretではない)。空文字にすると全機能 no-op(=即時ロールバック)。
import { installLiveviewErrorReporter } from '../src/lib/liveviewErrorReport.js';
/** besttrust org / javascript-react プロジェクトの DSN(公開値・空文字にすると送信停止=ロールバック)。
 *  wire形式はローカル実弾で検証済み(2026-07-11 HTTP200・event受理・URLスクラブ確認)。 */
const LIVEVIEW_SENTRY_DSN =
  'https://5cc5bdbf4e19c6eaa68354a460d5be2e@o4510791371718656.ingest.us.sentry.io/4510791376699392';
installLiveviewErrorReporter({
  dsn: LIVEVIEW_SENTRY_DSN,
  // esbuild define(scripts/build.mjs)が注入するビルドID=どの版の③で起きたかを識別する。
  release: typeof NL_BUILD_ID === 'string' ? NL_BUILD_ID : 'unknown'
});

// ── 本物の描画関数（chrome 非依存・全て再利用＝似せて自作しない）─────────────
import { KEY_LANE_MIRROR } from '../src/lib/laneMirrorKey.js';
import { KEY_STAT_CARDS_MIRROR } from '../src/lib/statCardsMirrorKey.js';
import { KEY_NORTH_STAR_MIRROR } from '../src/lib/northStarMirrorKey.js';
import { restoreLaneMirrorBuckets } from '../src/lib/laneMirror.js';
import {
  paintStoryUserLaneDomFilled,
  paintStoryUserLaneDomEmptyGuides
} from '../src/extension/story/renderStoryUserLaneDom.js';
import { createSupportAvatarLoadGuard } from '../src/lib/supportGrowthAvatarLoad.js';
import {
  isHttpOrHttpsUrl,
  NICONICO_OFFICIAL_DEFAULT_USERICON_HTTPS
} from '../src/lib/supportGrowthTileSrc.js';
import { storyTileUsesYukkuriTvStyle } from '../src/lib/storyTileTvStyle.js';
import {
  applyStoryAvatarTvFallbackClass,
  removeStoryAvatarTvFallbackClass
} from '../src/lib/storyAvatarTvFallbackClass.js';
import { paintStatCardsMirrorValues } from '../src/lib/statCardsMirrorDom.js';
import { paintLiveStatCardsAtmosphere } from '../src/lib/atmosphereBalanceRender.js';
import { buildStatCardsMirrorSignature } from '../src/lib/statCardsMirror.js';
import { buildChikuranCardModel } from '../src/lib/chikuranCard.js';
import { extrapolateLiveForDisplay } from '../src/lib/liveElapsedExtrapolate.js';
import { phoneFetchErrorText, PHONE_BAD_DATA_TEXT } from '../src/lib/phoneFetchErrorText.js';
import { createResponseOrder } from '../src/lib/responseOrder.js';
import { buildChikuranHeaderDom } from '../src/lib/chikuranHeaderDom.js';
import { anonymousIdenticonDataUrl } from '../src/lib/anonymousIdenticon.js';
// 公式値レーン(ギフト貢献度ランキング/広告ランキング)を本物の strip 描画で出す。popup と同じ lib を再利用(似せて自作しない)。
import { officialDomRankingRowsToStripRooms } from '../src/lib/officialDomRankingRowsToStripRooms.js';
import { renderTopSupportRankStripInto } from '../src/lib/paintTopSupportRankStyleIntoElement.js';
import { buildNorthStarAdRankingStatsHtml } from '../src/lib/buildNorthStarAdRankingStatsHtml.js';
import { restoreNorthStarMirrorRows } from '../src/lib/northStarMirror.js';
// 第2段(council/liveview-wholesale-root-SYNTHESIS.md): コメントタイムライン鏡(最新N件)を純Webで描いて
//   「コメントが進む動き」を出す。popup と同じ本物 lib を再利用(似せて自作しない)。
import { restoreCommentTimelineRows, restoreTimelineItemsForHtml } from '../src/lib/commentTimelineMirror.js';
import { pickTickerHighlightEntry, tickerArgsFromMirrorRow, tickerHighlightKey } from '../src/lib/pickTickerHighlight.js';
import { buildCommentTickerLatestHtml } from '../src/lib/commentTickerLatestHtml.js';
// ③WEB応援タイムライン丸写し(第1号・reference_web_mirror_parity_SYNTHESIS.md A-4)。
//   ①拡張と同じ本物 lib(似せて自作しない)で #supportTimelineBody に複数行のタイムラインを描く。
//   データは既存の commentTimelineMirror(jsonBlob 同梱済み)を再利用=新規送信ゼロ。
import { buildSupportTimelineBodyHtml } from '../src/lib/supportTimelineHtml.js';
import { watchMarkedFaces } from '../src/lib/faceOnError.js';
import { summarizeTimelineGifts } from '../src/lib/supportActivityTimeline.js';
// ③WEB投げ一覧丸写し(第2号・reference_full_mirror_SYNTHESIS.md B2-7)。①拡張の北極星 giftHistory レーンと
//   同じ本物 lib(似せて自作しない)で、貢献者 strip(#northStarLaneBody-giftHistory)+投げ明細テーブル
//   (#northStarLaneThrows-giftHistory)を描く。データは giftHistoryMirror(jsonBlob 同梱)を再利用。
import { restoreGiftHistoryMirror } from '../src/lib/giftHistoryMirror.js';
import { buildGiftThrowLedgerTableSectionHtml } from '../src/lib/giftThrowLedgerTableHtml.js';
// ③WEB室温丸写し(第4号・reference_full_mirror_SYNTHESIS.md M3)。①拡張の renderRoomHeatSummary と全く同じ描画で
//   #roomHeatSummary(直近5分の応援増加=件数/人数/熱度バー/文言)を純Web③にも描く。data は roomHeatMirror(jsonBlob 同梱)。
import { restoreRoomHeatMirror } from '../src/lib/roomHeatMirror.js';
// ③WEB記録サマリ推移丸写し(第5号・reference_full_mirror_SYNTHESIS.md M5)。①拡張の renderSessionSummaryComparePanel と
//   同じ本物 lib(似せて自作しない)で #sessionSummaryCompareMount に記録サマリ推移テーブルを描く。
//   データは sessionSummaryMirror(jsonBlob 同梱)を再利用=新規送信ゼロ。R-1: HTML は③内で lib が組む。
import { restoreSessionSummaryMirror } from '../src/lib/sessionSummaryMirror.js';
import { buildSessionSummaryCompareTableHtml } from '../src/lib/sessionSummaryCompareTableHtml.js';
// 第1段(council/liveview-wholesale-root-SYNTHESIS.md): スナップショット丸ごと1枚の鮮度を【1回だけ】判定し、
//   全レーンを一斉に出す/一斉に「古い」とする。per-section の個別鮮度ドロップ(=レーンがバラバラに消える)を廃止。
// 2026-10-21: スマホは1配信だけ映す。映す配信=鏡が指す配信(PC で最後に操作した配信)。
import { isLiveSwitched, pickLiveForCard, pickSnapshotLiveId } from '../src/lib/liveviewCurrentLive.js';
// v0.1.1734: スマホから生放送にコメントを届ける(PC の拡張が中継)。入力欄は本物 popup のまま・帯と印だけ足す。
import { createPhonePostClient, mountPhonePostUi, takePostKey } from './live-view-post.js';
// v0.1.1737: ギフトの効果音(右下の 🔇/🔊・既定は音なし)。拡張の会場モードと同じ音を、増えたギフトの金額帯で選ぶ。
import { createPhoneSoundPlayer, mountPhoneSoundUi } from './live-view-sound.js';
import { createPhoneVenue, mountPhoneVenueUi } from './live-view-venue.js';
import { phoneVenueSupportersFromSnapshot } from '../src/lib/phoneVenueModel.js';
import { createPhoneVoice, mountPhoneVoiceUi } from './live-view-voice.js';
import { createPhoneRealtime } from './live-view-realtime.js';
// iPhone アプリ(mobile/)の中だけ: ギフトの通知・振動・共有・画面を閉じても続く読み上げ(アプリの外では何もしない)。
import { createPhoneNative, mountPhoneNativeUi } from './live-view-native.js';
import { mountAppUpdateNotice } from './app-update-notice.js';
import { mountPhoneBackLink } from './live-view-dock.js';
import { createNativeSpeechVoice } from './live-view-native-voice.js';
import { createDemoDeviceVoice } from './live-view-demo-voice.js';
// PC が無くても試せるデモ(/live-view?v=demo)。作り物の配信を端末の中だけで流す(サーバーに取りに行かない)。
import { createDemoSource, isDemoToken } from './live-view-demo.js';
import { applyStoredMoodPrefs, KEY_MOOD_LIGHT_NEGATIVE, KEY_MOOD_SHOW_NEGATIVE_COMMENTS } from '../src/lib/moodPrefs.js';
import { shownTimelineMirror } from '../src/lib/negativeVisibility.js';
// iPhone アプリの「🚩 見たくない人を隠す・報告する」(審査 1.2)。隠すのはこの端末の画面だけ。
import { mountPhoneBlockUi, openPhoneBlockSheet, readBlocklist } from './live-view-block.js';
import { COMMENT_AUTHOR_MEMORY_MAX, applyPhoneBlocklist, isBlockedCommentNo, isUnknownAuthorCommentNo, rememberCommentAuthors } from '../src/lib/phoneBlocklist.js';
import { mergeLiveRowsIntoMirror } from '../src/lib/liveEvents.js';
import { pickSpokenTickerRow } from '../src/lib/phoneVoice.js';
import { mountPhoneFit } from './live-view-phone-fit.js';
import { mountWideLayout } from './live-view-wide.js';
import {
  evaluateSnapshotFreshness,
  formatSnapshotStalenessBanner
} from '../src/lib/liveviewSnapshotFreshness.js';

// ★v0.1.1729(スマホ化 第1段): 60秒→15秒。中身が変わっていなければサーバーは本文なしの 304 を返す
//   (ETag・api/status.js)ので、短くしても通信量はほぼ増えない。
// ★v0.1.1736(第2段): 15秒→5秒。取りに来ること自体が「いま開いている」の目印になり、PC はその間だけ5秒で送る。
//   画面が裏にある間は取りに行かない(visibilitychange)=目印も30秒で消え、PC はふだんの間隔に戻る。
const POLL_INTERVAL_MS = 5_000;

watchMarkedFaces(document);
/** 最後に受け取った版の ETag。次の取得で If-None-Match に載せる(同じなら 304=本文なし)。 */
let _lastEtag = '';
/** 2026-10-21: いま映している配信の lv(起動時に決める)。まとめの配信が変わったら取り直す。 */
let _shownLiveId = '';
/** 表に戻ったときの即時取得を1回だけ配線したか。 */
let _visibilityRefreshWired = false;
/** fetchSnapshot の戻り値: サーバーの中身が前回から変わっていない(304)。 */
const SNAPSHOT_NOT_MODIFIED = Symbol('not-modified');
/** v0.1.1734: スマホからコメントする口(URL の #pk= の鍵があるときだけ)。無ければ null=見るだけ。 */
let _postClient = null;
/** v0.1.1737: ギフトの効果音。 */
const _soundPlayer = createPhoneSoundPlayer();
/** v0.1.1739: かんたん会場モード(🎪)。 */
const _venue = createPhoneVenue();
/** v0.1.1740: PC の VOICEVOX の声で読み上げ(🗣)。トークンが決まってから作る。 */
let _voice = null;
const _native = createPhoneNative();
/** @type {ReturnType<typeof createDemoSource>|null} */
let _demo = null;
/** 画面が裏にある間も取りに行くか(アプリの中で読み上げ中だけ true=読み上げと通知を止めない)。 */
function isPausedInBackground() {
  return typeof document !== 'undefined' && document.hidden && !_native.keepAliveInBackground();
}
/** 鏡の鮮度ガード（status-entry.js の MIRROR_FRESH_MS と同値＝3分）。 */
const MIRROR_FRESH_MS = 3 * 60 * 1000;

let _timerId = null;
let _bootStarted = false;
let _lastStatCardsSig = ' init';
let _lastLaneSig = ' init';
/** 直近 snapshot（popup boot 後の塗り直し・onChanged 橋渡しで使う）。 */
let _latestSnapshot = null;
/** シムの合成 storage（popup が get で読む）。鏡キーをここに載せる。 */
const _shimStore = Object.create(null);
/** onChanged リスナ（popup が登録。snapshot 更新時に発火させて受動再描画を促す）。 */
const _onChangedListeners = [];

/* ───────────────────────── chrome シム ───────────────────────── */

/**
 * popup の設定キー既定値（dock=liveview 受動ビューで読むだけ。書かない）。
 *   無いと undefined でも popup 側は normalize で既定に倒すが、明示で安定させる。
 *   ★ここは「設定の見た目」だけ＝鏡（実データ）は別途 _shimStore に載せる。
 */
const _CONFIG_DEFAULTS = {
  nls_recording_enabled: false,
  nls_anonymous_identicon_enabled_v1: true
};

/** get の3シグネチャ（string / array / object-defaults / null=全件）を満たして合成 storage を返す。 */
function shimStorageGet(keys) {
  const out = Object.create(null);
  const pick = (k) => {
    if (k in _shimStore) out[k] = _shimStore[k];
    else if (k in _CONFIG_DEFAULTS) out[k] = _CONFIG_DEFAULTS[k];
  };
  if (keys == null) {
    // get(null)=全件。合成 storage と既定をまとめて返す。
    for (const k of Object.keys(_CONFIG_DEFAULTS)) out[k] = _CONFIG_DEFAULTS[k];
    for (const k of Object.keys(_shimStore)) out[k] = _shimStore[k];
  } else if (typeof keys === 'string') {
    pick(keys);
  } else if (Array.isArray(keys)) {
    for (const k of keys) pick(k);
  } else if (typeof keys === 'object') {
    // object-defaults: 既定値を出発点に、合成 storage で上書き。
    for (const k of Object.keys(keys)) {
      out[k] = k in _shimStore ? _shimStore[k] : keys[k];
    }
  }
  return Promise.resolve(out);
}

/** chrome.runtime.getURL: 拡張内相対パス → 純Web `/app/<path>`。 */
function shimGetURL(path) {
  const rel = String(path || '').replace(/^[./]+/, '');
  return `/app/${rel}`;
}

/** 本物 popup-entry を import する【前に】グローバル chrome を設置する。 */
function installChromeShim() {
  const noop = () => {};
  const okPromise = () => Promise.resolve();
  const shim = {
    // hasExtensionContext() は runtime.id && storage.local を見る（popup-entry.js:2795）。
    runtime: {
      id: 'tsuioku-liveview-web',
      getURL: shimGetURL,
      getManifest: () => ({ version: '0.0.0-web' }),
      lastError: undefined,
      sendMessage: () => Promise.resolve(undefined),
      onMessage: { addListener: noop, removeListener: noop },
      connect: () => ({ postMessage: noop, onMessage: { addListener: noop }, disconnect: noop })
    },
    storage: {
      local: {
        get: (keys) => shimStorageGet(keys),
        set: okPromise, // 受動ビュー：呼ばれても no-op（INLINE_PASSIVE で基本呼ばれない）
        remove: okPromise,
        clear: okPromise
      },
      session: {
        get: () => Promise.resolve(Object.create(null)),
        set: okPromise,
        remove: okPromise
      },
      onChanged: {
        addListener: (fn) => { if (typeof fn === 'function') _onChangedListeners.push(fn); },
        removeListener: (fn) => {
          const i = _onChangedListeners.indexOf(fn);
          if (i >= 0) _onChangedListeners.splice(i, 1);
        }
      }
    },
    // 受動ビューでは触られない領域（INLINE_PASSIVE ガード）。万一呼ばれても落とさない no-op。
    tabs: {
      query: () => Promise.resolve([]),
      sendMessage: () => Promise.resolve(undefined),
      reload: okPromise,
      create: () => Promise.resolve({}),
      update: () => Promise.resolve({})
    },
    windows: {
      create: () => Promise.resolve({}),
      getCurrent: () => Promise.resolve({}),
      getLastFocused: () => Promise.resolve(null),
      update: () => Promise.resolve({}),
      remove: okPromise
    },
    scripting: { executeScript: () => Promise.resolve([]) },
    downloads: { download: () => Promise.resolve(0) },
    webNavigation: { getAllFrames: () => Promise.resolve([]) }
  };
  // ★Chrome ブラウザは通常ページでも `window.chrome`（runtime/storage 無しのスタブ）を生やす。
  //   そのため「未定義なら設置」だと素通りしてシムが入らず、popup が storage を読めない（全部 — のまま）。
  //   本物の拡張 context（runtime.id がある）でない限り、シムで上書きする。
  const existing = globalThis.chrome;
  const isRealExtensionContext = !!(existing && existing.runtime && existing.runtime.id && existing.storage && existing.storage.local);
  if (!isRealExtensionContext) {
    globalThis.chrome = shim;
  }
}

/**
 * popup が `?inline=1&dock=liveview&lv=<lv>` を読むので、閲覧 URL（`/live-view?v=token`）に
 *   不足パラメータを足す（history.replaceState＝リロードなし）。lv は snapshot から焼く。
 * @param {string} lv
 */
function seedLocationParams(lv) {
  try {
    const u = new URL(location.href);
    u.searchParams.set('inline', '1');
    u.searchParams.set('dock', 'liveview');
    if (lv) u.searchParams.set('lv', lv);
    if (u.href !== location.href) history.replaceState(null, '', u.href);
  } catch {
    /* no-op */
  }
}

/** snapshot の鏡を popup が読む storage キーに載せ、onChanged を発火（受動再描画を促す）。 */
function seedMirrorsIntoStore(jsonBlob) {
  const changes = Object.create(null);
  const put = (key, val) => {
    const oldValue = _shimStore[key];
    _shimStore[key] = val;
    changes[key] = { oldValue, newValue: val };
  };
  if (jsonBlob && jsonBlob.laneMirror) put(KEY_LANE_MIRROR, jsonBlob.laneMirror);
  if (jsonBlob && jsonBlob.statCardsMirror) put(KEY_STAT_CARDS_MIRROR, jsonBlob.statCardsMirror);
  if (jsonBlob && jsonBlob.northStarMirror) put(KEY_NORTH_STAR_MIRROR, jsonBlob.northStarMirror);
  // popup が登録済みの onChanged を発火（純Webでは本物 storage が無いので手動橋渡し）。
  if (Object.keys(changes).length && _onChangedListeners.length) {
    for (const fn of _onChangedListeners.slice()) {
      try { fn(changes, 'local'); } catch { /* no-op */ }
    }
  }
}

/* ───────────────── 鏡 → 本物 paint（popup の DOM へ）───────────────── */

const _laneDomIo = {
  storyAvatarLoadGuard: createSupportAvatarLoadGuard({
    fallbackSrc: NICONICO_OFFICIAL_DEFAULT_USERICON_HTTPS,
    onFallbackApplied: applyStoryAvatarTvFallbackClass,
    onRemoteSuccess: removeStoryAvatarTvFallbackClass
  }),
  isHttpOrHttpsUrl,
  storyTileUsesYukkuriTvStyle
  // upgradeAnonymousAvatarImage は chrome.runtime.getURL 依存＝純Webでは渡さない（匿名は identicon を直出し）。
};

/** 応援レーン案内（ガイド行）の顔。popup と同じ画像を /app/images/ から。 */
const _LANE_FACES = {
  faceLink: '/app/images/yukkuri-charactore-english/link/link-yukkuri-half-eyes-mouth-closed.thumb128.png',
  faceGift: '/app/images/yukkuri-charactore-english/konta/kitsune-yukkuri-half-eyes-mouth-closed.thumb128.png',
  faceAd: '/app/images/yukkuri-charactore-english/konta/kitsune-yukkuri-half-eyes-mouth-closed.thumb128.png',
  faceKonta: '/app/images/yukkuri-charactore-english/konta/kitsune-yukkuri-half-eyes-mouth-closed.thumb128.png',
  faceTanu: '/app/images/yukkuri-charactore-english/tanunee/tanuki-yukkuri-half-eyes-mouth-closed.thumb128.png'
};

/** 数字カード鏡: 本物 popup DOM の #liveStatCards 配下へ値を入れる（似せて自作しない）。
 *   ★第1段: 個別の鮮度ドロップは廃止(全レーンを揃えて出すため鮮度判定はスナップショット丸ごと1回に集約)。 */
function paintStatCardsMirror(snap) {
  if (!snap || typeof snap !== 'object') return;
  const sig = buildStatCardsMirrorSignature(snap);
  if (sig === _lastStatCardsSig) return;
  _lastStatCardsSig = sig;
  paintStatCardsMirrorValues(document, snap);
}

/** 応援レーン鏡: 本物 popup DOM の #sceneStoryUserLane* へ顔つきで描く（似せて自作しない）。 */
function paintLaneMirror(snap) {
  if (!snap || typeof snap !== 'object') return;
  const $id = (id) => document.getElementById(id);
  const els = {
    stack: $id('sceneStoryUserLaneStack'),
    laneLink: $id('sceneStoryUserLaneLink'),
    laneGift: $id('sceneStoryUserLaneGift'),
    laneAd: $id('sceneStoryUserLaneAd'),
    laneKonta: $id('sceneStoryUserLaneKonta'),
    laneTanu: $id('sceneStoryUserLaneTanu'),
    hintLink: $id('sceneStoryUserLaneLinkHint'),
    linkWrap: $id('sceneStoryUserLaneLinkWrap'),
    giftWrap: $id('sceneStoryUserLaneGiftWrap'),
    adWrap: $id('sceneStoryUserLaneAdWrap'),
    guideTop: $id('sceneStoryUserLaneGuideTop'),
    guideLinesTop: $id('sceneStoryUserLaneGuideLinesTop'),
    guideMidGift: $id('sceneStoryUserLaneGuideMidGift'),
    guideLinesMidGift: $id('sceneStoryUserLaneGuideLinesMidGift'),
    guideMidAd: $id('sceneStoryUserLaneGuideMidAd'),
    guideLinesMidAd: $id('sceneStoryUserLaneGuideLinesMidAd'),
    guideMidKonta: $id('sceneStoryUserLaneGuideMidKonta'),
    guideLinesMidKonta: $id('sceneStoryUserLaneGuideLinesMidKonta'),
    guideMidTanu: $id('sceneStoryUserLaneGuideMidTanu'),
    guideLinesMidTanu: $id('sceneStoryUserLaneGuideLinesMidTanu'),
    guideBottom: $id('sceneStoryUserLaneGuideBottom'),
    guideLinesBottom: $id('sceneStoryUserLaneGuideLinesBottom')
  };
  if (!els.stack || !els.laneLink || !els.laneGift || !els.laneKonta || !els.laneTanu) return;

  const buckets = restoreLaneMirrorBuckets(snap);
  const totalCells =
    buckets.link.length + buckets.gift.length + buckets.ad.length + buckets.konta.length + buckets.tanu.length;
  const pickedLength = Math.max(0, Math.floor(Number(snap.pickedLength) || 0) || totalCells);
  const totalCandidates = Math.max(0, Math.floor(Number(snap.totalCandidates) || 0));

  const sig =
    `${String(snap.liveId || '')}|${Number(snap.capturedAt) || 0}|` +
    `${buckets.link.length}|${buckets.gift.length}|${buckets.ad.length}|${buckets.konta.length}|${buckets.tanu.length}|` +
    `${pickedLength}|${totalCandidates}`;
  if (sig === _lastLaneSig) return;
  _lastLaneSig = sig;

  if (totalCells === 0) {
    paintStoryUserLaneDomEmptyGuides(els, _LANE_FACES);
    return;
  }
  paintStoryUserLaneDomFilled(els, _LANE_FACES, buckets, pickedLength, _laneDomIo, { totalCandidates });
}

/** 場の空気の帯: 本物の部品(paintLiveStatCardsAtmosphere)で #liveStatCards の数字の下へ。署名が同じなら DOM を触らない。 */
function paintAtmosphereMirror(snap) {
  if (!snap || typeof snap !== 'object') return;
  try { paintLiveStatCardsAtmosphere(document, snap); } catch { /* 帯の失敗で閲覧を止めない */ }
}

/** strip 描画(公式値レーン/応援者ランキング)の共通 IO。popup と同じ本物 lib に渡す。 */
const _STRIP_DEFAULT_THUMB = '/app/images/yukkuri-charactore-english/link/link-yukkuri-half-eyes-mouth-closed.png';
const _stripIo = {
  defaultThumbSrc: _STRIP_DEFAULT_THUMB,
  anonymousFallbackThumbSrc: NICONICO_OFFICIAL_DEFAULT_USERICON_HTTPS,
  anonymousIdenticonResolver: (uid) => anonymousIdenticonDataUrl(uid),
  avatarLoadGuard: _laneDomIo.storyAvatarLoadGuard
  // teardownWaitingUi/setLaneHidden/syncLaneGadget 等は lib 既定(no-op/安全動作)に委ねる(純Web相当)。
};

/**
 * 北極星レーン鏡（ギフト貢献度ランキング）。
 *   snapshot は `{ lanes: { contributionRanking: rows[] } }`。popup と同じ本物経路で描く＝似せて自作しない:
 *   rows → officialDomRankingRowsToStripRooms → renderTopSupportRankStripInto（popup の
 *   refreshNorthStarContributionRankingLaneAsync と同じ recipe）。host は popup.html コピーの
 *   #northStarLaneBody-contributionRanking。
 * @param {any} snap northStarMirror スナップショット
 */
function paintNorthStarContributionMirror(snap) {
  const body = document.getElementById('northStarLaneBody-contributionRanking');
  if (!body) return;
  const rows =
    restoreNorthStarMirrorRows(snap, 'contributionRanking').length
      ? restoreNorthStarMirrorRows(snap, 'contributionRanking')
      : (snap && Array.isArray(snap.contributionRanking) && snap.contributionRanking) || null;
  if (!rows || !rows.length) {
    // データ無し=popup の空状態のまま(死にリンクにしない)。載っていた人を全員隠したときだけ片づける。
    if (snap?.lanes?.allHidden?.includes('contributionRanking')) body.replaceChildren();
    return;
  }
  try {
    const rooms = officialDomRankingRowsToStripRooms(rows.slice(0, 10), { userKeyKind: 'contrib' });
    renderTopSupportRankStripInto(body, rooms, {
      noteText: '公式の貢献度ランキング（niconico の表示に準拠）',
      unitSuffix: '貢',
      ariaLabel: '貢献度ランキング',
      isNorthStarBody: true,
      ..._stripIo
    });
  } catch {
    /* no-op: 北極星レーンは best-effort(壊れても他レーンを巻き込まない) */
  }
}

/**
 * 北極星レーン鏡（ニコニ広告の貢献度ランキング）。
 *   snapshot は `{ lanes: { adRanking: rows[] } }`。popup の refreshNorthStarAdRankingLane の filled 経路と
 *   同じ recipe で描く＝似せて自作しない: rows → officialDomRankingRowsToStripRooms('ad') →
 *   renderTopSupportRankStripInto + buildNorthStarAdRankingStatsHtml の beforeNote。host は
 *   popup.html コピーの #northStarLaneBody-adRanking。
 *   ★累計pt(programAdPts)は鏡に持たないので null＝統計行は「—」表示（popup でも未取得時は同じ表示＝ズレない）。
 * @param {any} snap northStarMirror スナップショット
 */
function paintNorthStarAdMirror(snap) {
  const body = document.getElementById('northStarLaneBody-adRanking');
  if (!body) return;
  const rows = restoreNorthStarMirrorRows(snap, 'adRanking');
  if (!rows || !rows.length) {
    if (snap?.lanes?.allHidden?.includes('adRanking')) body.replaceChildren();
    return;
  }
  try {
    const adRows = rows.slice(0, 10);
    const rooms = officialDomRankingRowsToStripRooms(adRows, { userKeyKind: 'ad' });
    let rankingSum = 0;
    for (const row of adRows) {
      const c = Number(row?.contribution);
      if (Number.isFinite(c) && c > 0) rankingSum += c;
    }
    const beforeNoteHtml = buildNorthStarAdRankingStatsHtml({
      programAdPts: null, // 累計pt は鏡に無い＝popup の未取得時と同じ「—」
      rankingContributionSum: rankingSum,
      rankingRowCount: adRows.length
    });
    renderTopSupportRankStripInto(body, rooms, {
      noteText:
        'ニコニ広告の貢献度ランキング（公式ページ相当）。画面上部の累計ptなどと、各行の「貢」は指標や期間が異なり一致しないことがあります',
      unitSuffix: '貢',
      ariaLabel: '広告ランキング',
      beforeNoteHtml,
      isNorthStarBody: true,
      ..._stripIo
    });
  } catch {
    /* no-op: 北極星レーンは best-effort(壊れても他レーンを巻き込まない) */
  }
}

/**
 * 北極星レーン鏡を全レーン塗る（貢献度＋広告）。レーンは「キーを足すだけ」で増やす設計＝
 *   星野ロミ理論の丸ごと（拡張内プレビューと同じ全レーンを純Webにも出す）。
 * @param {any} snap northStarMirror スナップショット
 */
function paintNorthStarMirror(snap) {
  paintNorthStarContributionMirror(snap);
  paintNorthStarAdMirror(snap);
}

/** 配信者カード（ちくらん風ヘッダー）: 本物 buildChikuranHeaderDom で popup の配信者ヘッダーへ。 */
function paintBroadcasterCard(live) {
  const host =
    document.getElementById('broadcasterCardHost') ||
    document.querySelector('#casterBanner');
  if (!host) return;
  const model = buildChikuranCardModel(live);
  if (!model) return;
  // ★第1段: 個別の鮮度ドロップは廃止(鮮度判定はスナップショット丸ごと1回=paintAllMirrors 側で実施)。
  try {
    host.replaceChildren(buildChikuranHeaderDom(model));
    if (host.hidden) host.hidden = false;
    host.style.removeProperty('display');
  } catch {
    /* no-op */
  }
}

/** 応援者ランキング: popup の本物 host #topSupportRankStrip に、本物 strip 描画で🥇🥈🥉を顔つき表示。
 *   送信 rows {userId,name,count,avatarUrl,isAnonymous} を strip-room {userKey,nickname,count,avatarUrl} に
 *   変換して renderTopSupportRankStripInto（popup と同じ lib）で描く＝似せて自作しない。 */
function paintSupporterRanking(topSupporters) {
  const strip = document.getElementById('topSupportRankStrip');
  if (!strip) return;
  const rows = topSupporters && Array.isArray(topSupporters.rows) ? topSupporters.rows : null;
  if (!rows || !rows.length) {
    if (topSupporters?.allHidden) strip.replaceChildren(); // 載っていた人を全員隠した
    return;
  }
  try {
    const rooms = rows
      .map((r) => ({
        userKey: String(r.userId || r.userKey || ''),
        nickname: String(r.name || r.nickname || ''),
        count: Number(r.count) || 0,
        avatarUrl: String(r.avatarUrl || '')
      }))
      .filter((room) => room.userKey || room.nickname);
    if (!rooms.length) return;
    renderTopSupportRankStripInto(strip, rooms, {
      noteText: '記録した応援コメントをユーザー別に数えた件数の多い順',
      unitSuffix: '件',
      ariaLabel: '記録した応援コメントをユーザー別に数えた件数の多い順',
      ..._stripIo
    });
    strip.hidden = false;
    strip.removeAttribute('aria-hidden');
  } catch {
    /* no-op */
  }
}

/** 第2段: コメントタイムライン鏡の最新1件を本物 popup のティッカー DOM(#commentTickerSegA)に塗る。
 *   poll/onChanged のたびに最新行が変わる=純Webでも「コメントが進む動き」が見える。本物 lib
 *   buildCommentTickerLatestHtml を再利用(似せて自作しない)。 */
let _lastTimelineSig = ' init';
/** v0.1.1745: いま声で読んでいるコメント番号(鳴っていなければ '')。最新コメント欄を声にそろえる。 */
let _spokenNo = '';
/** @type {any} */
let _lastTimelineSnap = null;
function paintCommentTimelineMirror(snap) {
  _lastTimelineSnap = snap;
  const segA = document.getElementById('commentTickerSegA');
  const segB = document.getElementById('commentTickerSegB');
  const scroll = document.getElementById('commentTickerScroll');
  const viewport = document.getElementById('commentTickerViewport');
  if (!segA) return;
  const rows = restoreCommentTimelineRows(snap);
  if (!rows.length) {
    // データ無し=popup の空状態(placeholder)のまま。PC で「出さない」にして全部外れたときだけ、前のコメントを片づける
    if (snap?.allHidden && _lastTimelineSig !== 'hidden') { segA.textContent = ''; viewport?.classList.add('is-empty'); _lastTimelineSig = 'hidden'; }
    return;
  }
  // v0.1.1226: ①②と【同一の純関数】で選ぶ。バケット丸めが決定的なので、
  //   3画面が別タイミングで呼んでも同じ7秒窓なら同じ1件になる(鏡への新フィールド追加ゼロ)。
  const picked = pickTickerHighlightEntry(rows, Date.now());
  // v0.1.1745: 読み上げ中は、いま読んでいるコメントを出す(新着ごとに切り替わって声とずれていた)。
  const spoken = pickSpokenTickerRow(rows, _spokenNo);
  const latest = spoken || picked.entry || rows[rows.length - 1];
  const sig = `${String(snap?.liveId || '')}|${Number(snap?.capturedAt) || 0}|${rows.length}|${spoken ? `voice:${_spokenNo}` : tickerHighlightKey(picked)}`;
  if (sig === _lastTimelineSig) return;
  _lastTimelineSig = sig;
  try {
    if (scroll) scroll.classList.add('is-paused', 'is-latest-only');
    if (segB) segB.innerHTML = '';
    if (viewport) viewport.classList.remove('is-empty');
    // 匿名(a:)や数値IDのリンクは純Webでは付けない(referrer 露出を避ける)=span のまま。
    segA.innerHTML = buildCommentTickerLatestHtml(tickerArgsFromMirrorRow(latest, ''));
  } catch {
    /* no-op: ティッカーは best-effort(壊れても他レーンを巻き込まない) */
  }
}

/** ③WEB応援タイムライン丸写し(第1号): コメント鏡を「複数行の応援タイムライン」(#supportTimelineBody)に
 *   本物 lib(buildSupportTimelineBodyHtml)で描く。①拡張の refreshSupportActivityTimeline と同じ見た目。
 *   ★ティッカー(最新1件)とは別物=こちらは時系列リスト全体。データは同じ commentTimelineMirror を再利用。
 *   ★署名ガードは専用(_lastSupportTimelineSig)=既存 _lastTimelineSig を共用しない(diff-skip 機構は新設・既存不変)。 */
let _lastSupportTimelineSig = ' init';
function paintSupportTimelineMirror(snap) {
  const body = document.getElementById('supportTimelineBody');
  if (!body) return;
  const items = restoreTimelineItemsForHtml(snap); // 新しい順(desc)・空行除去済み
  if (!items.length) {
    // データ無し=popup の空文言 paint を上書きしない(死に画面回避・:465 と同流儀)。全部出さない設定になったときだけ空の文へ戻す
    if (snap?.allHidden && _lastSupportTimelineSig !== 'hidden') { body.innerHTML = buildSupportTimelineBodyHtml([], { now: Date.now() }); _lastSupportTimelineSig = 'hidden'; delete body.dataset.nlFromMirror; }
    // 全部出さないときは、前に出ていたギフトの合計も残さない。
    if (snap?.allHidden) {
      const meta = document.getElementById('supportTimelineGiftMeta');
      if (meta) meta.hidden = true;
    }
    return;
  }
  const sig = `${String(snap?.liveId || '')}|${Number(snap?.capturedAt) || 0}|${items.length}|${String(items[0]?.key || '')}`;
  if (sig === _lastSupportTimelineSig) return;
  _lastSupportTimelineSig = sig;
  try {
    const now = Date.now();
    body.innerHTML = buildSupportTimelineBodyHtml(items, { defaultAvatar: _STRIP_DEFAULT_THUMB, now });
    body.dataset.nlFromMirror = '1'; // popup の空の案内で上書きさせない(popup-entry.js の refreshSupportActivityTimeline が見る)
    // ギフト集計メタ(件数/pt/贈り主数)を出す。ギフトが無ければ hidden のまま。
    const meta = document.getElementById('supportTimelineGiftMeta');
    if (meta) {
      const g = summarizeTimelineGifts(items);
      if (g.giftCount > 0) {
        meta.textContent = `🎁 ${g.giftCount}件 / ${g.giftPoints.toLocaleString('ja-JP')}pt / ${g.giftSenders}人`;
        meta.hidden = false;
      } else {
        meta.hidden = true;
      }
    }
    // details を開ける状態にする(hidden 属性が付いていれば外す)。中身が出た=空の案内で誤解させない。
    const details = document.getElementById('supportTimelineDetails');
    if (details && details.hidden) details.hidden = false;
  } catch {
    /* no-op: タイムラインは best-effort(壊れても他レーンを巻き込まない) */
  }
}

/** ③WEB投げ一覧丸写し(第2号・B2-7): 北極星 giftHistory レーンを純Web③にも描く。
 *   ①拡張の refreshNorthStarGiftHistoryLaneAsync と同じ本物経路(似せて自作しない):
 *     - 貢献者 rooms → renderTopSupportRankStripInto を #northStarLaneBody-giftHistory へ(strip 描画)。
 *     - 投げ明細 ledgerRows → buildGiftThrowLedgerTableSectionHtml を #northStarLaneThrows-giftHistory へ(HTML は③内で組む=R-1 遵守)。
 *   ★専用署名ガード(_lastGiftHistorySig)=既存 sig と共用しない(diff-skip 機構は新設・既存不変)。
 *   ★rows も ledger も無ければ欄ごと畳む(popup の初めの状態と同じ)。 */
let _lastGiftHistorySig = ' init';
function paintGiftHistoryMirror(snap) {
  const body = document.getElementById('northStarLaneBody-giftHistory');
  if (!body) return;
  const lane = /** @type {HTMLElement|null} */ (body.closest('.nl-north-star-lane'));
  const throws = document.getElementById('northStarLaneThrows-giftHistory');
  const m = restoreGiftHistoryMirror(snap);
  // popup はこの欄を畳んだ状態で始める。データがあるときだけ開き、無い配信へ替わったら前の配信の投げ一覧ごと畳む。
  if (lane) lane.hidden = !m;
  if (throws) throws.hidden = !m?.ledgerRows.length;
  body.dataset.laneState = m ? 'ok' : 'no_event';
  if (!m) return;
  // 見出しの公式累計。鏡が値を持たない配信では、読めない「—pt」を出さずに隠す。
  const programPt = document.getElementById('giftHistoryProgramPt');
  if (programPt) {
    const pts = m.officialProgramGiftPts;
    programPt.hidden = !pts;
    programPt.classList.toggle('is-placeholder', !pts);
    const num = programPt.querySelector('.nl-north-star-lane__program-pt-num');
    if (num) num.textContent = pts.toLocaleString('en-US');
  }
  const sig = `${String(m.liveId || '')}|${Number(m.capturedAt) || 0}|${m.rooms.length}|${m.ledgerRows.length}`;
  if (sig === _lastGiftHistorySig) return;
  _lastGiftHistorySig = sig;
  try {
    // (a) 貢献者 rooms を strip 描画(①の paintTopSupportRankStyleIntoElement と同じ recipe)。
    if (m.rooms.length) {
      renderTopSupportRankStripInto(body, m.rooms, {
        noteText: m.noteText,
        unitSuffix: m.unitSuffix || 'pt',
        ariaLabel: m.ariaLabel || 'ギフト投げ一覧の送り主別集計',
        isNorthStarBody: true,
        pointsSumAll: m.pointsSumAll,
        pointsSumDisplayed: m.pointsSumDisplayed,
        officialProgramGiftPts: m.officialProgramGiftPts || null,
        ..._stripIo
      });
    } else if (snap?.allHidden?.includes('rooms')) body.replaceChildren();
    // (b) 投げ明細テーブルを ③内で組む(サーバー往復はデータのみ=R-1)。空なら host を触らない。
    if (throws && m.ledgerRows.length) {
      throws.innerHTML = buildGiftThrowLedgerTableSectionHtml(m.ledgerRows, {
        totalCount: m.ledgerTotalCount,
        shownCount: m.ledgerRows.length,
        payloadSource: m.payloadSource
      });
      // 読めないアイコンは公式の既定アイコンへ(インラインの onerror は使わない=CSP)。
      for (const img of throws.querySelectorAll('img[data-on-error-fallback="blank"]')) {
        img.addEventListener('error', () => { img.src = NICONICO_OFFICIAL_DEFAULT_USERICON_HTTPS; }, { once: true });
      }
    }
  } catch {
    /* no-op: 投げ一覧は best-effort(壊れても他レーンを巻き込まない) */
  }
}

/** ③WEB室温丸写し(第4号・M3): 室温パネル(直近5分の応援増加=件数/人数/熱度バー/文言)を純Web③にも描く。
 *   ①拡張の renderRoomHeatSummary(popup-entry.js)と【全く同じ描画】(似せて自作しない=文言も width 書式も一致):
 *     - #roomHeatSummary の hidden を外す(①と同じく summary.hidden=false)。
 *     - #roomHeatMeta   textContent = `直近5分 +${total}件 / ${active}人`
 *     - #roomHeatFill   style.width  = `${clamp(heatPercent).toFixed(2)}%`
 *     - #roomHeatNote   textContent = `${heatText}（この5分で増えた件数）`
 *   ★専用署名ガード(_lastRoomHeatSig)=既存 sig と共用しない(diff-skip 機構は新設・既存不変)。
 *   ★m=null(データ無し)なら host を触らない(popup passive の空状態を上書きしない=死に画面回避)。 */
let _lastRoomHeatSig = ' init';
function paintRoomHeatMirror(snap) {
  const m = restoreRoomHeatMirror(snap);
  if (!m) return; // データ無し=popup の空状態のまま(死に画面にしない)
  const summary = document.getElementById('roomHeatSummary');
  const meta = document.getElementById('roomHeatMeta');
  const fill = document.getElementById('roomHeatFill');
  const note = document.getElementById('roomHeatNote');
  if (!summary || !meta || !fill || !note) return;
  const sig = `${String(m.liveId || '')}|${Number(m.capturedAt) || 0}|${m.total}|${m.active}|${m.heatPercent}`;
  if (sig === _lastRoomHeatSig) return;
  _lastRoomHeatSig = sig;
  try {
    summary.hidden = false;
    meta.textContent = `直近5分 +${m.total}件 / ${m.active}人`;
    fill.style.width = `${Math.max(0, Math.min(100, Number(m.heatPercent) || 0)).toFixed(2)}%`;
    note.textContent = `${m.heatText}（この5分で増えた件数）`;
  } catch {
    /* no-op: 室温パネルは best-effort(壊れても他レーンを巻き込まない) */
  }
}

/** ③WEB記録サマリ推移丸写し(第5号・M5): 記録サマリの推移テーブル(この放送・最大24行)を純Web③にも描く。
 *   ①拡張の renderSessionSummaryComparePanel と同じ本物 lib(似せて自作しない):
 *     rows → buildSessionSummaryCompareTableHtml で HTML 化し #sessionSummaryCompareMount へ innerHTML(R-1: HTML は③内で組む)。
 *   ★m=null/rows 空なら host を触らない(popup passive の「まだサンプルがありません」空状態を上書きしない=死に画面回避)。
 *   ★専用署名ガード(_lastSessionSummarySig)=既存 sig と共用しない(diff-skip 機構は新設・既存不変)。 */
let _lastSessionSummarySig = ' init';
function paintSessionSummaryMirror(snap) {
  const m = restoreSessionSummaryMirror(snap);
  if (!m || !m.rows.length) return; // データ無し=popup の空状態のまま(死に画面にしない)
  const mount = document.getElementById('sessionSummaryCompareMount');
  if (!mount) return;
  const sig = `${String(m.liveId || '')}|${Number(m.capturedAt) || 0}|${m.rows.length}|${m.rows[0]?.capturedAt ?? ''}`;
  if (sig === _lastSessionSummarySig) return;
  _lastSessionSummarySig = sig;
  try {
    mount.innerHTML = buildSessionSummaryCompareTableHtml(m.rows);
  } catch {
    /* no-op: サマリ推移は best-effort(壊れても他レーンを巻き込まない) */
  }
}

/** スナップショット丸ごとの鮮度を判定し、古ければ1枚バナーで知らせる(304 で塗り直さないときも呼ぶ)。 */
function refreshStaleBanner(jsonBlob) {
  if (!jsonBlob || typeof jsonBlob !== 'object') return;
  const fresh = evaluateSnapshotFreshness(jsonBlob, Date.now(), MIRROR_FRESH_MS);
  const banner = formatSnapshotStalenessBanner(fresh);
  if (banner) showStaleBanner(banner);
  else hideStaleBanner();
}

/** snapshot の全鏡を本物 paint で popup DOM に塗る（signature ガード有効＝変化時のみ）。
 *   ★第1段(council/liveview-wholesale-root-SYNTHESIS.md): スナップショット丸ごとの鮮度を【1回だけ】判定し、
 *     新鮮なら全レーンを一斉に塗る・古ければ1枚バナーで知らせる(per-section でバラバラに消さない=全レーンが揃う)。 */
function paintAllMirrors(jsonBlob) {
  if (!jsonBlob || typeof jsonBlob !== 'object') return;
  refreshStaleBanner(jsonBlob);
  // 古くても「全レーンを揃えて」塗る(バラバラに消すより、古い旨を1枚で伝えた上で丸ごと見せる方が誠実)。
  paintBroadcasterCard(extrapolateLiveForDisplay(pickLiveForCard(jsonBlob), jsonBlob.generatedAt, Date.now()));
  paintStatCardsMirror(jsonBlob.statCardsMirror || null);
  paintLaneMirror(jsonBlob.laneMirror || null);
  // 2026-12-05: 場の空気の帯(気持ちごとの色)。PC の横の欄・会場と同じ部品で、レーンの鏡に載った計算済みの数
  //   (無ければ鏡のセルの最近の発言)から描く。PC の popup は横の欄のときだけ描く(INLINE_SIDE_PANEL)ので、スマホではここで描く。
  paintAtmosphereMirror(jsonBlob.laneMirror || null);
  paintNorthStarMirror(jsonBlob.northStarMirror || null);
  paintSupporterRanking(jsonBlob.topSupporters || null);
  paintCommentTimelineMirror(jsonBlob.commentTimelineMirror || null);
  // v0.1.1734: 自分が送ったコメントが放送に流れたら ✓✓(届いた)にする。
  if (_postClient) _postClient.updateSeen(restoreCommentTimelineRows(jsonBlob.commentTimelineMirror || null));
  // v0.1.1737: 増えたギフトがあれば効果音(音なしのときは覚えるだけ=ONにした瞬間に過去分は鳴らない)。
  try { _soundPlayer.onRows(restoreCommentTimelineRows(jsonBlob.commentTimelineMirror || null)); } catch { /* 音は閲覧を止めない */ }
  // v0.1.1739: かんたん会場モード(閉じている間も「見た」ことは覚える=開いた瞬間に一斉に吹き出さない)。
  try { _venue.onAtmosphere(jsonBlob.laneMirror || null); } catch { /* 帯は閲覧を止めない */ }
  try {
    _venue.onSupporters(phoneVenueSupportersFromSnapshot(jsonBlob));
    _venue.setInfo({ title: pickLiveForCard(jsonBlob)?.title, watchUrl: _demo || !_shownLiveId ? '' : `https://live.nicovideo.jp/watch/${_shownLiveId}` });
  } catch { /* 会場は閲覧を止めない */ }
  try { _venue.onRows(restoreCommentTimelineRows(jsonBlob.commentTimelineMirror || null)); } catch { /* 会場は閲覧を止めない */ }
  try { _native.onRows(restoreCommentTimelineRows(jsonBlob.commentTimelineMirror || null)); } catch { /* 通知は閲覧を止めない */ }
  if (_voice) _voice.onSnapshot(jsonBlob);
  try { if (_voice && 'onRows' in _voice) _voice.onRows(restoreCommentTimelineRows(jsonBlob.commentTimelineMirror || null)); } catch { /* 読み上げは閲覧を止めない */ }
  // ③WEB応援タイムライン丸写し(第1号): 同じ commentTimelineMirror を複数行リストにも描く(ティッカーと共存)。
  paintSupportTimelineMirror(jsonBlob.commentTimelineMirror || null);
  // ③WEB投げ一覧丸写し(第2号): 北極星 giftHistory レーン(貢献者 strip + 投げ明細テーブル)を描く。
  paintGiftHistoryMirror(jsonBlob.giftHistoryMirror || null);
  // ③WEB室温丸写し(第4号・M3): 室温パネル(直近5分の応援増加=件数/人数/熱度バー/文言)を描く。
  paintRoomHeatMirror(jsonBlob.roomHeatMirror || null);
  // ③WEB記録サマリ推移丸写し(第5号・M5): 記録サマリの推移テーブル(この放送・最大24行)を描く。
  paintSessionSummaryMirror(jsonBlob.sessionSummaryMirror || null);
  // 2026-06-29(HANDOFF-resume-0629 §3 (B)): ①POP と【全く同じフル状態速報】を③WEB でも出す。
  //   status が jsonBlob.statusReport に①の本文(buildAiShareFullText の結果)を同梱する=ここは貼るだけ。
  paintStatusReport(jsonBlob.statusReport || null);
}

/* ───────────────────────── 状態速報(①と同一本文) ───────────────────────── */

/** ③WEB に①と同一のフル状態速報を出す折りたたみパネル。無ければ動的に1つ用意(死に画面回避)。 */
function ensureStatusReportPanel() {
  let el = document.getElementById('lvWebStatusReport');
  if (!el) {
    el = document.createElement('details');
    el.id = 'lvWebStatusReport';
    el.style.cssText =
      'position:fixed;left:8px;right:8px;bottom:calc(var(--lv-dock-h,0px) + 8px);z-index:99997;max-width:920px;margin:0 auto;' +
      'border-radius:10px;background:#fbfbfe;color:#2a2a33;border:1px solid #d8d8e4;' +
      'font:12px/1.6 system-ui,sans-serif;box-shadow:0 4px 16px rgba(0,0,0,.10);overflow:hidden;';
    const sum = document.createElement('summary');
    sum.textContent = '🩺 状態速報(診断)を開く';
    sum.style.cssText =
      'cursor:pointer;padding:8px 12px;font-weight:600;color:#3a3a55;user-select:none;list-style:none;';
    const pre = document.createElement('pre');
    pre.id = 'lvWebStatusReportText';
    pre.style.cssText =
      'margin:0;padding:10px 12px;max-height:50vh;overflow:auto;white-space:pre-wrap;word-break:break-word;' +
      'border-top:1px solid #e6e6ef;background:#fff;font:12px/1.55 ui-monospace,SFMono-Regular,Menlo,monospace;';
    el.appendChild(sum);
    el.appendChild(pre);
    el.hidden = true;
    (document.body || document.documentElement).appendChild(el);
  }
  return el;
}

function paintStatusReport(reportText) {
  const text = typeof reportText === 'string' ? reportText.trim() : '';
  const el = ensureStatusReportPanel();
  if (!text) {
    el.hidden = true;
    return;
  }
  const pre = document.getElementById('lvWebStatusReportText');
  if (pre && pre.textContent !== text) pre.textContent = text;
  el.hidden = false;
}

/**
 * signature ガードを無視して全鏡を塗り直す。
 *   popup の空描画が私の paint を上書きした後だと、signature が同じため通常 paint は skip される。
 *   clobber に勝つには signature をリセットして強制再描画する必要がある（settle repaint / poll で使う）。
 */
function forcePaintAllMirrors() {
  _lastStatCardsSig = ' force';
  _lastLaneSig = ' force';
  _lastTimelineSig = ' force';
  _lastSupportTimelineSig = ' force'; // ③応援タイムライン丸写し(第1号)も clobber から自己修復させる
  _lastGiftHistorySig = ' force'; // ③投げ一覧丸写し(第2号)も clobber(passive の collapse)から自己修復させる
  _lastRoomHeatSig = ' force'; // ③室温丸写し(第4号)も clobber(passive の空描画上書き)から自己修復させる
  _lastSessionSummarySig = ' force'; // ③記録サマリ推移丸写し(第5号)も clobber(passive の空状態上書き)から自己修復させる
  const wasPainting = _painting;
  _painting = true; // 自分の paint 由来の mutation を observer に無視させる
  try {
    paintAllMirrors(_latestSnapshot);
  } finally {
    if (!wasPainting) setTimeout(() => { _painting = false; }, 0);
  }
}

/* ───────────────────────── データ取得 ───────────────────────── */

function liveIdFromSnapshot(jsonBlob) {
  return pickSnapshotLiveId(jsonBlob);
}

/**
 * v0.1.1910: コメント番号→書いた人(隠す前の行から覚える)。WEB版の読み上げは PC の声を番号だけで受け取るので、
 *   隠した人の声を鳴らさないためにここで引く。
 * @type {Map<string, string>}
 */
const _commentAuthors = new Map();
/** @param {string} no 声のコメント番号 */
function isHiddenPersonVoiceNo(no) {
  return isBlockedCommentNo(_commentAuthors, no, readBlocklist());
}
/** 2026-12-25: 声がコメント鏡より先に届き、書いた人がまだ分からない番号か(隠す人がいるときだけ)。 @param {string} no */
function isUnknownAuthorVoiceNo(no) {
  return isUnknownAuthorCommentNo(_commentAuthors, no, readBlocklist());
}
/** @param {any} jsonBlob 隠す前のまとめ */
function rememberAuthorsAndBlock(jsonBlob) {
  const off = jsonBlob?.commentTimelineMirror?.negativeHidden; // PC の「見守り機能」に合わせる
  applyStoredMoodPrefs({ [KEY_MOOD_SHOW_NEGATIVE_COMMENTS]: !off, [KEY_MOOD_LIGHT_NEGATIVE]: off?.lightNegative !== false });
  try { rememberCommentAuthors(_commentAuthors, jsonBlob?.commentTimelineMirror?.rows || [], COMMENT_AUTHOR_MEMORY_MAX, { keepNoAuthor: true }); } catch { /* 覚えられなくても表示は続ける */ }
  return applyPhoneBlocklist(jsonBlob, readBlocklist());
}

/** 5秒ごと・画面に戻ったとき・声の待ちの取得が重なっても、遅れて届いた古い鏡で前の配信へ戻さない。 */
const _snapshotOrder = createResponseOrder();

async function fetchSnapshot(token) {
  const no = _snapshotOrder.begin();
  if (_demo) return rememberAuthorsAndBlock(await _demo.snapshot());
  /** @type {Record<string, string>} */
  const headers = _lastEtag && _latestSnapshot ? { 'If-None-Match': _lastEtag } : {};
  const res = await fetch(`/api/status?v=${encodeURIComponent(token)}`, { cache: 'no-store', headers });
  const json = res.ok ? await res.json() : null;
  if (!_snapshotOrder.accept(no)) return null;
  if (res.status === 304) return SNAPSHOT_NOT_MODIFIED;
  if (res.status === 404) {
    showError('まだデータがありません。PC の拡張で「📱 スマホへ送信」を押してください。');
    return null;
  }
  if (!res.ok) {
    showError(phoneFetchErrorText(res.status));
    return null;
  }
  const data = json?.data;
  if (!data || typeof data !== 'object') {
    showError(PHONE_BAD_DATA_TEXT);
    return null;
  }
  _lastEtag = res.headers.get('ETag') || '';
  return rememberAuthorsAndBlock(data);
}

/** 初回: snapshot を取得→鏡を storage へ→lv を URL に焼く→本物 popup を起動。 */
async function bootWithSnapshot(token) {
  const jsonBlob = await fetchSnapshot(token);
  if (!jsonBlob) return;
  hideError();
  _latestSnapshot = jsonBlob;
  seedMirrorsIntoStore(jsonBlob);
  _shownLiveId = liveIdFromSnapshot(jsonBlob);
  seedLocationParams(_shownLiveId);

  if (!_bootStarted) {
    _bootStarted = true;
    // ★本物 popup-entry を起動（chrome シムは設置済み）。dock=liveview=受動ビュー。
    //   import 後、popup の initPopup が DOMContentLoaded で走り、初回ロード幕を外す。
    await import('../src/extension/popup-entry.js');
    // v0.1.1734: 本物の入力欄の上に「PC とつながっているか」の帯、下に自分のコメントの印を付ける。
    try { mountPhonePostUi(_postClient); } catch { /* 付けられなくても閲覧は続ける */ }
    try { mountPhoneSoundUi(_soundPlayer); } catch { /* 付けられなくても閲覧は続ける */ }
    try { mountPhoneVenueUi(_venue); } catch { /* 付けられなくても閲覧は続ける */ }
    try { if (_voice) mountPhoneVoiceUi(_voice); } catch { /* 付けられなくても閲覧は続ける */ }
    // v0.1.1741: スマホで働かない拡張専用のボタンを隠し、応援者アイコンはプロフィールを開く。
    try { mountPhoneFit(); } catch { /* 付けられなくても閲覧は続ける */ }
    try { mountWideLayout(_venue); } catch { /* 付けられなくても閲覧は続ける */ }
    try {
      if (_native.isNative()) {
        const block = {
          getRows: () => restoreCommentTimelineRows((_latestSnapshot && _latestSnapshot.commentTimelineMirror) || null),
          // 隠す人が変わったら、取り直して塗り直す(同じ版でも 304 にしない)。
          onChange: () => {
            _lastEtag = '';
            _realtimeRows = [];
            // 圏外でもその場で消す。取り直しは、隠すのをやめた人を戻すために要る。
            _latestSnapshot = applyPhoneBlocklist(_latestSnapshot, readBlocklist());
            forcePaintAllMirrors();
            refresh(token).catch(() => {});
          }
        };
        mountPhoneBlockUi(block);
        _venue.setInfo({ onBlock: () => openPhoneBlockSheet(block) });
      }
    } catch { /* 付けられなくても閲覧は続ける */ }
    void mountAppUpdateNotice();
    try { mountPhoneNativeUi(_native, () => ({ title: '追憶のきらめきで見ている配信', url: _demo ? 'https://tsuioku-no-kirameki.com/' : `https://live.nicovideo.jp/watch/${_shownLiveId}` })); } catch { /* 付けられなくても閲覧は続ける */ }
    // ★popup は生コメントデータを持たないので、応援レーン/数字カードを「空」に塗り直す。
    //   その空描画が【私の鏡 paint を上書き（clobber）する】。clobber は (a) 初回 refresh と
    //   (b) ユーザーが <details> を開く等で起きる再描画、の両方で発生する。
    //   → MutationObserver で「popup がレーン/カードを触ったら鏡を塗り直す」自己修復に統一する
    //     （settle 窓だけだと、窓を過ぎた後のユーザー操作 clobber を取りこぼす）。
    startSelfHealingRepaint();
  } else {
    forcePaintAllMirrors();
  }
}

/** 自己修復 repaint の二重発火を抑える（自分の paint で observer が再発火するのを無視するフラグ）。 */
let _painting = false;
let _healScheduled = false;
let _observer = null;

/**
 * popup の再描画（初回 refresh・<details> 開閉など）でレーン/数字カードが空に戻されたら、鏡を塗り直す。
 *   - MutationObserver: 監視対象が変化したら、自分の paint 由来でなければ force 再描画を1回スケジュール。
 *   - _painting フラグ: 自分の paint 中の mutation は無視（無限ループ防止）。
 *   - 保険の低頻度 tick: observer が取りこぼしても 2.5 秒ごとに必ず塗り直す（passive popup は重くない）。
 */
function startSelfHealingRepaint() {
  const healNow = () => {
    _painting = true;
    try { forcePaintAllMirrors(); } catch { /* no-op */ }
    // microtask 後にフラグを下ろす（自分の DOM 変更が observer に拾われ終わってから）。
    setTimeout(() => { _painting = false; }, 0);
  };
  const scheduleHeal = () => {
    if (_healScheduled) return;
    _healScheduled = true;
    setTimeout(() => { _healScheduled = false; healNow(); }, 60);
  };

  // 監視対象: 応援レーンのスタックと数字カード（popup が空に塗り直す要素）。
  //   ★supportTimelineBody(③応援タイムライン丸写し・第1号): ユーザーが <details> を開くと popup 本物の
  //     refreshSupportActivityTimeline がシム storage にコメントが無いため空文言で clobber する。
  //     observer 自己修復が唯一の防御(配線3点セットの3点目)。
  //   ★northStarLaneBody-giftHistory(③投げ一覧丸写し・第2号): passive popup は
  //     collapseNorthStarGiftHistoryLaneForPassive がこのレーンを意図的に畳む=clobber が設計上確定。
  //     observer 自己修復が唯一の防御(配線3点セットの3点目)。
  //   ★roomHeatSummary(③室温丸写し・第4号): passive popup の renderUserRooms→renderRoomHeatSummary が
  //     シム storage に生コメントが無いため「直近5分 +0件 / 0人」で summary を clobber する。
  //     observer 自己修復が唯一の防御(配線3点セットの3点目・安全側で必ず入れる)。
  //   ★sessionSummaryCompareMount(③記録サマリ推移丸写し・第5号): passive popup の
  //     renderSessionSummaryComparePanel はシム環境で IDB が空のため「まだサンプルがありません」で mount を
  //     clobber する。observer 自己修復が唯一の防御(配線3点セットの3点目)。
  const targets = ['sceneStoryUserLaneStack', 'liveStatCards', 'casterBanner', 'supportTimelineBody', 'northStarLaneBody-giftHistory', 'roomHeatSummary', 'sessionSummaryCompareMount']
    .map((id) => document.getElementById(id))
    .filter(Boolean);
  try {
    _observer = new MutationObserver(() => {
      if (_painting) return; // 自分の paint 由来は無視
      scheduleHeal();
    });
    for (const t of targets) {
      _observer.observe(t, { childList: true, subtree: true, characterData: true });
    }
  } catch {
    /* MutationObserver 不可環境: 低頻度 tick だけで担保 */
  }

  // 初回の settle（observer 登録前の描画も拾う）+ 保険の低頻度 tick。
  healNow();
  setInterval(() => {
    if (typeof document !== 'undefined' && document.hidden) return;
    healNow();
  }, 2500);
}

/**
 * v0.1.1758: Ably で届いた新着の行(映している配信の分だけ・最新60件)。ポーリングの鏡は PC で最短8秒ごとなので、
 *   届いた鏡がこれより古くても、足した行が消えて巻き戻らないように取っておいて足し直す。
 */
let _realtimeRows = [];
/** @param {any} jsonBlob */
function withRealtimeRows(jsonBlob) {
  if (!_realtimeRows.length || !jsonBlob || !_shownLiveId) return jsonBlob;
  const merged = mergeLiveRowsIntoMirror(jsonBlob.commentTimelineMirror || null, _realtimeRows, { liveId: _shownLiveId });
  return merged === jsonBlob.commentTimelineMirror ? jsonBlob : { ...jsonBlob, commentTimelineMirror: shownTimelineMirror(merged) }; // 設定を変える前に届いた分も外す
}
/** @param {string} liveId @param {any[]} rows */
function onRealtimeRows(liveId, rows) {
  if (!_latestSnapshot || !_shownLiveId || liveId !== _shownLiveId) return;
  try { rememberCommentAuthors(_commentAuthors, rows, COMMENT_AUTHOR_MEMORY_MAX, { keepNoAuthor: true }); } catch { /* 覚えられなくても表示は続ける */ }
  const blocked = new Set(readBlocklist());
  if (blocked.size) rows = rows.filter((r) => !blocked.has(String(r && r.userId || '')));
  _realtimeRows = [..._realtimeRows, ...rows].slice(-60);
  const next = withRealtimeRows(_latestSnapshot);
  if (next === _latestSnapshot) return;
  _latestSnapshot = next;
  // 変わったのはコメント鏡だけ=署名つきの通常の塗り(変化した欄だけ描き直す)。自分の塗りは自己修復に拾わせない。
  const wasPainting = _painting;
  _painting = true;
  try { paintAllMirrors(_latestSnapshot); } finally { if (!wasPainting) setTimeout(() => { _painting = false; }, 0); }
}

async function refresh(token) {
  // 最初の取得が失敗した(まだ送っていない・電波が無い)まま取り直しで届いたときは、ここで画面を起動する。
  //   放送を見ていない鏡だと配信の切り替え(読み直し)も起きず、読み込みの幕のまま止まっていた。
  if (!_bootStarted) return bootWithSnapshot(token);
  const jsonBlob = await fetchSnapshot(token);
  if (jsonBlob === SNAPSHOT_NOT_MODIFIED) {
    // 中身は同じ=塗り直さない。ただし「何秒前の状態か」のバナーだけは時間とともに進める(古さを隠さない)。
    refreshStaleBanner(_latestSnapshot);
    // v0.1.1738: PC は時刻だけの変化では送らない=「経過」は送った時刻からスマホ側で進めて描き直す。
    if (_latestSnapshot) paintBroadcasterCard(extrapolateLiveForDisplay(pickLiveForCard(_latestSnapshot), _latestSnapshot.generatedAt, Date.now()));
    return;
  }
  if (!jsonBlob) return;
  // ★2026-10-21: PC で映す配信が変わったら、URL の lv を新しい配信にして丸ごと起動し直す
  //   (受動ビューは起動時の lv で描くため、差分を足すだけでは古い配信のまま残る)。
  //   PC 側の送信は最短20秒間隔なので、タブを行き来しただけで何度も切り替わることはない。
  const nextLiveId = liveIdFromSnapshot(jsonBlob);
  // 起動時に配信が分からなかった(鏡がまだ無かった)ときも、分かった時点で一度だけ起動し直す。
  if (isLiveSwitched(_shownLiveId, nextLiveId) || (!_shownLiveId && nextLiveId)) {
    switchToLive(nextLiveId);
    return;
  }
  hideError();
  _latestSnapshot = withRealtimeRows(jsonBlob);
  seedMirrorsIntoStore(jsonBlob); // onChanged 橋渡しで popup の受動再描画も促す
  forcePaintAllMirrors(); // poll でも clobber を踏み消して鏡を確実に出す
}

/** 2026-10-21: 映す配信を切り替える(URL の lv を差し替えて読み直す)。 */
function switchToLive(lv) {
  try {
    const u = new URL(location.href);
    u.searchParams.set('lv', lv);
    location.replace(u.href);
  } catch {
    /* no-op: 切り替えられなければ次の取得で再試行 */
  }
}

function startPolling(token) {
  if (_timerId) clearInterval(_timerId);
  // ★v0.1.1729: 画面が裏にある間は下の周期が取りに行かない。表に戻ったら次の周期を待たずに即1回取る。
  if (!_visibilityRefreshWired && typeof document !== 'undefined') {
    _visibilityRefreshWired = true;
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) refresh(token).catch(() => {});
    });
  }
  _timerId = setInterval(() => {
    if (isPausedInBackground()) return;
    refresh(token).catch(() => {});
  }, POLL_INTERVAL_MS);
}

/* ───────────────────────── エラー表示 ───────────────────────── */

/** popup.html には専用 errorBox が無いので、無ければ動的に1つ用意（最小・死に画面回避）。 */
function ensureErrorBox() {
  let el = document.getElementById('lvWebErrorBox');
  if (!el) {
    el = document.createElement('div');
    el.id = 'lvWebErrorBox';
    el.setAttribute('role', 'alert');
    el.style.cssText =
      'position:fixed;left:50%;top:14px;transform:translateX(-50%);z-index:99999;max-width:90vw;' +
      'padding:10px 14px;border-radius:10px;background:#fff3f3;color:#9a2c2c;border:1px solid #f0c0c0;' +
      'font:13px/1.6 system-ui,sans-serif;box-shadow:0 4px 16px rgba(0,0,0,.12);';
    el.hidden = true;
    (document.body || document.documentElement).appendChild(el);
  }
  return el;
}

function showError(msg) {
  const el = ensureErrorBox();
  el.hidden = false;
  el.textContent = msg;
}

/** リンクの後ろが欠けているとき。読み込み中の幕を残さず、次の行き先を出す。 */
function showNoToken() {
  const note = document.createElement('p');
  note.textContent =
    'ここは、パソコンの拡張から「スマホへ送信」したリンクで開く画面です。拡張で出たリンクを、もう一度そのまま開いてください。';
  const link = document.createElement('a');
  link.href = '/phone';
  link.textContent = '配信の URL を貼って応援を見る';
  const box = document.createElement('main');
  box.style.cssText = 'max-width:32rem;margin:0 auto;padding:24px 16px;font:16px/1.8 system-ui,sans-serif;';
  box.append(note, link);
  document.body.replaceChildren(box);
}

function hideError() {
  const el = document.getElementById('lvWebErrorBox');
  if (el) el.hidden = true;
}

/** 「この画面は N 秒前の状態です」バナー(鮮度切れを1箇所で・エラーではないので穏やかな配色)。 */
function ensureStaleBanner() {
  let el = document.getElementById('lvWebStaleBox');
  if (!el) {
    el = document.createElement('div');
    el.id = 'lvWebStaleBox';
    el.setAttribute('role', 'status');
    el.style.cssText =
      'position:fixed;left:50%;top:14px;transform:translateX(-50%);z-index:99998;max-width:90vw;' +
      'padding:8px 14px;border-radius:10px;background:#fff8e8;color:#7a5a18;border:1px solid #f0dca0;' +
      'font:13px/1.6 system-ui,sans-serif;box-shadow:0 4px 16px rgba(0,0,0,.10);';
    el.hidden = true;
    (document.body || document.documentElement).appendChild(el);
  }
  return el;
}

function showStaleBanner(msg) {
  const el = ensureStaleBanner();
  el.hidden = false;
  el.textContent = msg;
}

function hideStaleBanner() {
  const el = document.getElementById('lvWebStaleBox');
  if (el) el.hidden = true;
}

/* ───────────────────────── 起動 ───────────────────────── */

function bootstrap() {
  // ★最優先: 本物 popup-entry を import する前に chrome シムを設置。
  installChromeShim();

  const token = new URLSearchParams(location.search).get('v') || '';
  if (!token) {
    showNoToken();
    return;
  }
  // v0.1.1734: 投稿用の鍵(#pk=)は popup を起動する【前に】口として置く(popup の送信ボタンがこれを使う)。
  if (isDemoToken(token)) _demo = createDemoSource();
  const postKey = _demo ? '' : takePostKey(token);
  if (postKey) {
    _postClient = createPhonePostClient({ token, postKey });
    globalThis.__nlsWebCommentRelay = _postClient;
    _postClient.start();
  }
  // v0.1.1763: iPhone アプリの中は iPhone 内蔵の声で読む(画面を閉じても続く・PC の VOICEVOX が無くても読める)。
  //   プラグインが無い古いアプリ・Safari・PC のブラウザは今までどおり PC の VOICEVOX の声。
  //   v0.1.1910: 🚩 で隠した人のコメントは読まない(skipNo。アプリの端末の声は隠した後の行から読むので元から読まない)。
  //   2026-12-25: 声が鏡より先に届いて書いた人が分からない間は、鏡を取り直して待つ(waitNo / onWait。隠す人がいるときだけ)。
  //   デモは PC の声が届かないので、この端末のブラウザの声でデモのコメントを読む(live-view-demo-voice.js)。
  _voice = createNativeSpeechVoice()
    || (_demo ? createDemoDeviceVoice() : null)
    || createPhoneVoice({ token, keepWhenHidden: () => _native.keepAliveInBackground(), skipNo: isHiddenPersonVoiceNo, waitNo: isUnknownAuthorVoiceNo, onWait: () => { refresh(token).catch(() => {}); }, ...(_demo ? { fetchImpl: _demo.voiceFetch } : {}) });
  _native.setVoiceOn(() => Boolean(_voice && _voice.isOn()));
  // v0.1.1742: 会場の吹き出しを読み上げの声に合わせる(声が鳴った瞬間に、その人の吹き出しを出す)。
  _venue.setVoiceActive(() => Boolean(_voice && _voice.isOn() && _voice.isReady() && _voice.pcState() === 'ok'));
  _voice.onPlay((no, ms) => _venue.onVoicePlay(no, ms));
  _venue.setInfo({ voice: _voice });
  // v0.1.1745: 最新コメント欄も、声が鳴っている間はそのコメントにする(声が終わったら従来の選び方)。
  let spokenTimer = 0;
  _voice.onPlay((no, ms) => {
    _spokenNo = String(no || '');
    clearTimeout(spokenTimer);
    spokenTimer = setTimeout(() => {
      _spokenNo = '';
      paintCommentTimelineMirror(_lastTimelineSnap);
    }, Math.max(1000, Number(ms) || 0) + 600);
    paintCommentTimelineMirror(_lastTimelineSnap);
    // v0.1.1751: 声が鏡より先に届いた(鏡は5秒ごと・声は3秒ごと)=その場で鏡を取り直す。
    //   PC は鏡を送ってから声を作るので、取り直せば必ず載っている(実機で欄の一致が17回中7回だった)。
    if (!pickSpokenTickerRow(restoreCommentTimelineRows(_lastTimelineSnap), _spokenNo)) refresh(token).catch(() => {});
  });
  // 「Failed to fetch」のような英語は出さない。取り直しは下の周期が続け、届けば幕が消える。
  mountPhoneBackLink(); // 取り込みの前に置く。取れないリンクを開いたときも戻れる
  bootWithSnapshot(token).catch(() => {
    if (_bootStarted) return; // 重なった取り直しが先に届いて、もう映っている
    showError('通信できませんでした。電波のよい所で少し待つと、自動で取り直します。');
  });
  startPolling(token);
  // v0.1.1758: サーバーに Ably のキーがあれば、新着を3秒ごとに受け取る(無ければ何もしない=ポーリングだけ)。
  if (!_demo) createPhoneRealtime({ token, onRows: onRealtimeRows, onLiveChanged: () => { refresh(token).catch(() => {}); }, isHidden: isPausedInBackground }).start();
}

if (typeof document !== 'undefined') {
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', bootstrap, { once: true });
  } else {
    bootstrap();
  }
}
