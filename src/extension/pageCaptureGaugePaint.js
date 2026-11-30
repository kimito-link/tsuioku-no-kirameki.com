import { isConfirmedNicoTimeshift } from '../lib/niconico/nicoTimeshift.js';
/**
 * 詳しい状況の取り込み計器を、既存の再描画の中で描く(新しいタイマーなし)。
 */
import { KEY_NICO_VIDEO_WATCH_CARD, KEY_VOD_VIDEO_WATCH_CARD, KEY_YT_VIDEO_WATCH_CARD, KEY_VIEWER_BEHAVIOR_BOARD } from '../lib/storageKeys.js';
import { KEY_VENUE_SEATS_DIAG } from '../lib/venueSeatsDiagKey.js';
import {
  buildPageCaptureGauge,
  collectPageCaptureGaugeInput,
  pageCaptureGaugeInnerHtml,
  pageCaptureSubject,
  pageCaptureSubjectKey,
  selectPageCaptureCard,
} from '../lib/pageCaptureGauge.js';
import { emotionHeatmapLegendInnerHtml } from '../lib/commentEmotionHeatmap.js';
import { videoPageIdentityForSidePanel } from './viewerBehaviorBoardPaint.js';

/**
 * v0.1.2280: ニコ動の動画ページでは、パネルの集計(p)に配信の id も種類も無い(ライブ用の集計だけ)。
 *   横の欄が照合している前面の動画ページがニコ動の動画なら、そのページの身元を計器の対象にする(ほかのサービスは変えない)。
 * @param {any} p
 * @param {() => ({ service: string, key: string } | null)} [getIdentity]
 * @returns {any}
 */
export function withNicoVideoSubject(p, getIdentity = videoPageIdentityForSidePanel) {
  if (pageCaptureSubject(p).id) return p;
  const ident = getIdentity();
  if (!ident || ident.service !== 'niconico' || !ident.key) return p;
  return { ...(p && typeof p === 'object' ? p : {}), platform: 'niconico', contentKind: 'video', videoId: ident.key };
}

let paintGen = 0;

/**
 * @param {any} pIn
 * @param {{ getEl?: (id: string) => HTMLElement|null }} [opts]
 */
export function renderPageCaptureGauge(pIn, opts = {}) {
  const p = withNicoVideoSubject(pIn);
  const getEl = opts.getEl || ((/** @type {string} */ id) => (typeof document !== 'undefined' ? document.getElementById(id) : null));
  const el = getEl('pageCaptureGauge');
  if (!el) return;
  const gen = ++paintGen;
  if (isConfirmedNicoTimeshift(p?.snapshot, p?.liveId)) { el.hidden = true; el.removeAttribute('data-sig'); const legend = getEl('emotionHeatLegend'); if (legend) legend.hidden = true; return; }
  const subjectKey = pageCaptureSubjectKey(p);
  const paint = (/** @type {any} */ wrap, /** @type {any} */ seatsDiag, /** @type {any} */ liveBoard) => {
    if (gen !== paintGen) return;
    if (pageCaptureSubjectKey(p) !== subjectKey) return;
    const gauge = buildPageCaptureGauge(collectPageCaptureGaugeInput({ ...p, venueSeatsDiag: seatsDiag, liveBoard }, wrap));
    if (el.getAttribute('data-sig') === gauge.sig) return;
    el.setAttribute('data-sig', gauge.sig);
    el.hidden = false;
    el.innerHTML = pageCaptureGaugeInnerHtml(gauge);
    const legend = getEl('emotionHeatLegend');
    if (legend) {
      const show = gauge.contentKind === 'video';
      legend.hidden = !show;
      if (show) {
        if (legend.getAttribute('data-filled') !== '1') {
          legend.setAttribute('data-filled', '1');
          legend.innerHTML = emotionHeatmapLegendInnerHtml();
        }
      }
    }
  };
  // v0.1.2307: 材料なしの仮描きは、まだ何も描いていない最初の1回だけ。毎回描くと「材料なし→材料あり」の2つの sig を
  //   行き来して、数秒おきに中身が空と満杯で入れ替わっていた(90秒で約260回作り直し・ちらつきの元)。対象が変わったときは描く。
  if (!el.getAttribute('data-sig') || el.dataset.nlGaugeSubject !== subjectKey) {
    el.dataset.nlGaugeSubject = subjectKey; // 対象が変わったときも仮描きする(別の配信・動画へ移った)
    paint(null, null, null);
  }
  const chromeApi = /** @type {any} */ (typeof globalThis !== 'undefined' ? globalThis.chrome : null);
  if (!chromeApi?.storage?.local?.get) return;
  try {
    void chromeApi.storage.local.get([KEY_YT_VIDEO_WATCH_CARD, KEY_NICO_VIDEO_WATCH_CARD, KEY_VOD_VIDEO_WATCH_CARD, KEY_VENUE_SEATS_DIAG, KEY_VIEWER_BEHAVIOR_BOARD]).then((/** @type {any} */ bag) => {
      if (gen !== paintGen) return;
      if (pageCaptureSubjectKey(p) !== subjectKey) return;
      const seatsDiag = bag?.[KEY_VENUE_SEATS_DIAG] || null;
      const wrap = selectPageCaptureCard({
        youtube: bag?.[KEY_YT_VIDEO_WATCH_CARD],
        niconico: bag?.[KEY_NICO_VIDEO_WATCH_CARD],
        vod: bag?.[KEY_VOD_VIDEO_WATCH_CARD],
      }, p, seatsDiag);
      paint(wrap, seatsDiag, bag?.[KEY_VIEWER_BEHAVIOR_BOARD] || null);
    });
  } catch {
    /* 診断が書けなくても視聴は続く */
  }
}
