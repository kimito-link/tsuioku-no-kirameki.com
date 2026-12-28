/**
 * HTML / マーケ分析のダウンロードファイル名（配信開始日 + liveId）。
 * chrome.downloads の filename に渡す。パス区切り・禁止文字は除去する。
 */

import { ytLvMetaForLv } from './youtube/ytLvKeyBridge.js';

const JST_TIME_ZONE = 'Asia/Tokyo';

/**
 * @param {unknown} value epoch ms
 * @returns {string} `YYYY-MM-DD`（JST）または `unknown-date`
 */
export function formatBroadcastDateYmdJst(value) {
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0) return 'unknown-date';
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: JST_TIME_ZONE,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit'
    }).formatToParts(new Date(n));
    const y = parts.find((p) => p.type === 'year')?.value;
    const m = parts.find((p) => p.type === 'month')?.value;
    const d = parts.find((p) => p.type === 'day')?.value;
    if (y && m && d) return `${y}-${m}-${d}`;
  } catch {
    /* fall through */
  }
  return 'unknown-date';
}

/**
 * @param {string} liveId
 * @returns {string}
 */
export function sanitizeLiveIdForFilename(liveId) {
  const raw = String(liveId || 'unknown').trim().toLowerCase();
  const safe = raw.replace(/[/\\:*?"<>|]/g, '').replace(/\.\./g, '').slice(0, 32);
  if (safe) return safe;
  return 'unknown';
}

/**
 * @param {{ capturedAt?: unknown }} c
 * @returns {number|null}
 */
function commentCapturedAtMs(c) {
  const at = Number(c?.capturedAt);
  return Number.isFinite(at) && at > 0 ? at : null;
}

/**
 * 配信開始の目安（記録コメントの最古 capturedAt を正本）。
 * @param {{
 *   comments?: Array<{ capturedAt?: unknown }>|null,
 *   snapshot?: { startAtMs?: unknown, programStartAtMs?: unknown }|null,
 *   nowMs?: number
 * }} input
 * @returns {number}
 */
export function resolveBroadcastStartMs(input = {}) {
  const comments = Array.isArray(input.comments) ? input.comments : [];
  /** @type {number|null} */
  let first = null;
  for (const c of comments) {
    const at = commentCapturedAtMs(c);
    if (at == null) continue;
    if (first == null || at < first) first = at;
  }
  if (first != null) return first;

  const snap = input.snapshot;
  if (snap && typeof snap === 'object') {
    for (const key of ['startAtMs', 'programStartAtMs']) {
      const v = Number(/** @type {Record<string, unknown>} */ (snap)[key]);
      if (Number.isFinite(v) && v > 0) return v;
    }
  }

  const now = Number(input.nowMs);
  return Number.isFinite(now) && now > 0 ? now : Date.now();
}

/**
 * ファイル名の「配信」の部分。ニコ生以外(YouTube・Twitch 等)は内部の番号(疑似 lv・lv9…)ではなく配信キー
 * (動画の ID・tw.配信者.番号)を使う。streamKey が無ければ、YouTube 版などの束が登録した 疑似 lv → 配信キー の引き方で探す
 * (ニコ生版の束は登録しないので、ニコ生の lv は今までと同じ名前)。
 * @param {unknown} liveId
 * @param {unknown} streamKey
 * @returns {string}
 */
function streamPartForFilename(liveId, streamKey) {
  const raw = String(streamKey || '') || String(ytLvMetaForLv(String(liveId || '').trim().toLowerCase())?.key || '');
  const key = raw.replace(/[^\w.-]+/g, '-').replace(/\.{2,}/g, '.').slice(0, 80);
  return key || sanitizeLiveIdForFilename(String(liveId || ''));
}

/**
 * @param {string} liveId
 * @param {{
 *   comments?: Array<{ capturedAt?: unknown }>|null,
 *   snapshot?: { startAtMs?: unknown, programStartAtMs?: unknown }|null,
 *   nowMs?: number,
 *   streamKey?: unknown
 * }} [opts] streamKey: ニコ生以外の配信の見分け。省くと疑似 lv から引く(streamPartForFilename)
 * @returns {string} 例: `2026-06-02_lv350663807.html` / YouTube: `2026-06-02_dQw4w9WgXcQ.html`
 */
export function buildHtmlReportDownloadFilename(liveId, opts = {}) {
  const lv = streamPartForFilename(liveId, opts.streamKey);
  const date = formatBroadcastDateYmdJst(resolveBroadcastStartMs(opts));
  return `${date}_${lv}.html`;
}

/**
 * @param {string} liveId
 * @param {{
 *   comments?: Array<{ capturedAt?: unknown }>|null,
 *   snapshot?: { startAtMs?: unknown, programStartAtMs?: unknown }|null,
 *   nowMs?: number,
 *   streamKey?: unknown
 * }} [opts] streamKey: ニコ生以外の配信の見分け(動画の ID・tw.配信者.番号)。内部の番号(疑似 lv)をファイル名に出さない
 * @returns {string} 例: `2026-06-02_lv350663807_marketing.html`
 */
export function buildMarketingReportDownloadFilename(liveId, opts = {}) {
  const lv = streamPartForFilename(liveId, opts.streamKey);
  const date = formatBroadcastDateYmdJst(resolveBroadcastStartMs(opts));
  return `${date}_${lv}_marketing.html`;
}
