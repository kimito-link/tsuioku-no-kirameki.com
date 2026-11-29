/**
 * 詳しい状況の取り込み計器を、既存の再描画の中で描く(新しいタイマーなし)。
 */
import { KEY_NICO_VIDEO_WATCH_CARD, KEY_VOD_VIDEO_WATCH_CARD, KEY_YT_VIDEO_WATCH_CARD, KEY_VIEWER_BEHAVIOR_BOARD } from '../lib/storageKeys.js';
import { KEY_VENUE_SEATS_DIAG } from '../lib/venueSeatsDiagKey.js';
import {
  buildPageCaptureGauge,
  collectPageCaptureGaugeInput,
  pageCaptureGaugeInnerHtml,
  pageCaptureSubjectKey,
  selectPageCaptureCard,
} from '../lib/pageCaptureGauge.js';
import { emotionHeatmapLegendInnerHtml } from '../lib/commentEmotionHeatmap.js';

let paintGen = 0;

/**
 * @param {any} p
 * @param {{ getEl?: (id: string) => HTMLElement|null }} [opts]
 */
export function renderPageCaptureGauge(p, opts = {}) {
  const getEl = opts.getEl || ((/** @type {string} */ id) => (typeof document !== 'undefined' ? document.getElementById(id) : null));
  const el = getEl('pageCaptureGauge');
  if (!el) return;
  const gen = ++paintGen;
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
  paint(null, null, null);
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
