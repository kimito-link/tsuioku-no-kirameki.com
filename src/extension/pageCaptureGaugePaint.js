/**
 * 詳しい状況の取り込み計器を、既存の再描画の中で描く(新しいタイマーなし)。
 */
import { KEY_NICO_VIDEO_WATCH_CARD, KEY_VOD_VIDEO_WATCH_CARD, KEY_YT_VIDEO_WATCH_CARD } from '../lib/storageKeys.js';
import { buildPageCaptureGauge, collectPageCaptureGaugeInput, pageCaptureGaugeInnerHtml } from '../lib/pageCaptureGauge.js';

/**
 * @param {any} p
 * @param {{ getEl?: (id: string) => HTMLElement|null }} [opts]
 */
export function renderPageCaptureGauge(p, opts = {}) {
  const getEl = opts.getEl || ((/** @type {string} */ id) => (typeof document !== 'undefined' ? document.getElementById(id) : null));
  const el = getEl('pageCaptureGauge');
  if (!el) return;
  const paint = (/** @type {any} */ wrap) => {
    const gauge = buildPageCaptureGauge(collectPageCaptureGaugeInput(p, wrap));
    if (el.getAttribute('data-sig') === gauge.sig) return;
    el.setAttribute('data-sig', gauge.sig);
    el.hidden = false;
    el.innerHTML = pageCaptureGaugeInnerHtml(gauge);
  };
  paint(null);
  const chromeApi = /** @type {any} */ (typeof globalThis !== 'undefined' ? globalThis.chrome : null);
  if (!chromeApi?.storage?.local?.get) return;
  try {
    void chromeApi.storage.local.get([KEY_YT_VIDEO_WATCH_CARD, KEY_NICO_VIDEO_WATCH_CARD, KEY_VOD_VIDEO_WATCH_CARD]).then((/** @type {any} */ bag) => {
      const wrap = bag?.[KEY_YT_VIDEO_WATCH_CARD] || bag?.[KEY_NICO_VIDEO_WATCH_CARD] || bag?.[KEY_VOD_VIDEO_WATCH_CARD] || null;
      paint(wrap);
    });
  } catch {
    /* 診断が書けなくても視聴は続く */
  }
}
