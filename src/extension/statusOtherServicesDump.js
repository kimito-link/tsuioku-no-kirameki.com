// @ts-nocheck — status.html の JSON ダウンロード時にニコ生以外のサービス計器・タブをオンデマンド取得する補助。
import {
  OTHER_SERVICE_DIAG_KEYS,
  OTHER_SERVICE_WATCH_TAB_PATTERNS,
  summarizeOtherServiceTabs,
  pickOtherServiceDiags
} from '../lib/mcpDiagDumpServices.js';

/**
 * ニコ生以外のサービス計器・視聴タブをオンデマンドで軽量取得する（失敗時は空）。
 * @param {{ safeStorageLocalGet: Function, runStorageOpWithTimeout: Function, timeoutMs: number, timedOutToken: unknown }} opts
 * @returns {Promise<{ otherServiceTabs: Array<object>, otherServiceDiags: Record<string, unknown> }>}
 */
export async function collectOtherServicesDump(opts) {
  let otherServiceDiags = {};
  let otherServiceTabs = [];
  try {
    const res = await opts.runStorageOpWithTimeout(
      () => opts.safeStorageLocalGet(OTHER_SERVICE_DIAG_KEYS),
      opts.timeoutMs
    );
    if (res && res !== opts.timedOutToken) {
      otherServiceDiags = pickOtherServiceDiags(res);
    }
  } catch {
    otherServiceDiags = {};
  }
  try {
    if (typeof chrome !== 'undefined' && chrome.tabs && typeof chrome.tabs.query === 'function') {
      const svcTabs = await chrome.tabs.query({ url: OTHER_SERVICE_WATCH_TAB_PATTERNS });
      otherServiceTabs = summarizeOtherServiceTabs(svcTabs);
    }
  } catch {
    otherServiceTabs = [];
  }
  return { otherServiceTabs, otherServiceDiags };
}

/** ニコ生以外の配信のタブ(前回の問い合わせ結果)。状態画面の配信ごとの数字はニコ生の分だけなので、
 *  ほかのサービスを開いているときに「ニコ生を開いて」と警告しないために使う(2026-12-05 TikTok PC 実測)。 */
let otherServiceTabsCache = [];
let otherServiceTabsSig = '';

/** @returns {Array<{ service: string, target: string }>} */
export function otherServiceTabsNow() {
  return otherServiceTabsCache;
}

/**
 * タブを問い合わせ直し、前回と変わったときだけ onChange を呼ぶ(非同期・失敗したら前回のまま)。
 * @param {(tabs: Array<{ service: string, target: string }>) => void} onChange
 */
export function refreshOtherServiceTabs(onChange) {
  try {
    if (typeof chrome === 'undefined' || !chrome.tabs || typeof chrome.tabs.query !== 'function') return;
    chrome.tabs.query({ url: [...OTHER_SERVICE_WATCH_TAB_PATTERNS] }).then((tabs) => {
      const list = summarizeOtherServiceTabs(tabs);
      const sig = list.map((t) => `${t.service}:${t.target}`).join('|');
      if (sig === otherServiceTabsSig) return;
      otherServiceTabsSig = sig;
      otherServiceTabsCache = list;
      onChange(list);
    }).catch(() => { /* no-op */ });
  } catch {
    /* no-op */
  }
}

/**
 * 前回のタブで今すぐ描き、タブが変わったら同じ描き方でもう一度描く。
 * @param {(tabs: Array<{ service: string, target: string }>) => void} render
 */
export function withOtherServiceTabs(render) {
  render(otherServiceTabsNow());
  refreshOtherServiceTabs(render);
}
