// watchSnapshotAlignment.js — content からの応答(intercept/AI診断 等)が現在解決済の watch と同じ配信由来か判定し別 live の混入を防ぐ。
import {
  extractLiveIdFromUrl,
  isNicoLiveWatchUrl,
  sameBroadcastAcrossChAlias,
  watchPageUrlsMatchForSnapshot
} from './broadcastUrl.js';

/**
 * 2026-12-14(PR B1): チャンネル放送(watch/ch…)の対応表。渡すと、応答の liveId(番組の lv…)と watch URL の ch… を
 *   【両辺とも】引き直して比べる(片側だけ引き直すと全応答が「別の配信」になる)。渡さない・対応が無い/古いときは
 *   今までどおり ID をそのまま比べる。
 * @typedef {{ aliasBag?: unknown, nowMs?: number } | null | undefined} ChAliasCtx
 */

/**
 * @param {string} a
 * @param {string} b
 * @param {ChAliasCtx} ctx
 */
function same(a, b, ctx) {
  return a === b || sameBroadcastAcrossChAlias(a, b, ctx?.aliasBag, ctx?.nowMs);
}

/**
 * 0.1.178: content script からの応答（intercept cache export / AI 共有診断 等）が
 * 「現在解決済の watch URL」と同じ放送由来かを判定する。
 * 別 live のタブから誤って受け取ったデータの混入を防ぐ生成ガード。
 *
 * snapshot 専用の `snapshotLooksAlignedWithWatchUrl` を NLS_* 応答全般に拡張した
 * generic 版。応答に `liveId` または `frameHref` が含まれていれば
 * `extractLiveIdFromUrl`（`lv…` / `ch…`）で比較する。
 *
 * @param {{ liveId?: unknown, frameHref?: unknown } | null | undefined} response
 * @param {string | null | undefined} watchUrl
 * @param {ChAliasCtx} [aliasCtx]
 * @returns {boolean} true なら採用してよい、false なら破棄すべき
 */
export function responseAlignedWithWatchUrl(response, watchUrl, aliasCtx) {
  const watch = String(watchUrl || '').trim();
  if (!watch) return true;
  const expectedBv = extractLiveIdFromUrl(watch);
  if (!expectedBv) return true; // pathname から lv/ch が抽出できない場合は緩く通す
  if (!response || typeof response !== 'object') return true;
  const r = /** @type {{ liveId?: unknown, frameHref?: unknown }} */ (response);
  const respBv = extractLiveIdFromUrl(String(r.liveId || ''));
  const frameBv = extractLiveIdFromUrl(String(r.frameHref || ''));
  if (respBv && !same(respBv, expectedBv, aliasCtx)) return false;
  if (frameBv && !same(frameBv, expectedBv, aliasCtx)) return false;
  return true;
}

/**
 * snapshot が「解決済み watch URL」と同じ放送由来かを判定する。
 * - lv / ch が URL から取れる場合は放送 ID 優先で厳密判定
 * - 取れない場合は URL 緩一致にフォールバック
 *
 * @param {unknown} snapshot
 * @param {string | null | undefined} watchUrl
 * @param {string | null | undefined} [candidateTabUrl]
 * @param {ChAliasCtx} [aliasCtx]
 * @returns {boolean}
 */
export function snapshotLooksAlignedWithWatchUrl(
  snapshot,
  watchUrl,
  candidateTabUrl = '',
  aliasCtx = null
) {
  const watch = String(watchUrl || '').trim();
  if (!watch) return true;
  if (!snapshot || typeof snapshot !== 'object') return false;

  const expectedBv = extractLiveIdFromUrl(watch);
  const s = /** @type {Record<string, unknown>} */ (snapshot);
  const snapLiveId = extractLiveIdFromUrl(String(s.liveId || ''));
  const snapUrl = String(s.url || '').trim();
  const snapUrlBv = extractLiveIdFromUrl(snapUrl);
  const tabBv = extractLiveIdFromUrl(String(candidateTabUrl || ''));

  if (expectedBv) {
    if (snapLiveId && !same(snapLiveId, expectedBv, aliasCtx)) return false;
    if (snapUrlBv && !same(snapUrlBv, expectedBv, aliasCtx)) return false;
    if (tabBv && !same(tabBv, expectedBv, aliasCtx)) return false;

    if (snapLiveId && same(snapLiveId, expectedBv, aliasCtx)) return true;
    if (snapUrlBv && same(snapUrlBv, expectedBv, aliasCtx)) return true;

    if (snapUrl) {
      return watchPageUrlsMatchForSnapshot(snapUrl, watch);
    }
    // タブ URL だけ一致で snapshot に lv/url 証拠が無い「同タブ別 iframe」の
    // 空応答を誤採用しない（popup が数値「—」固定になる原因になりうる）。
    return false;
  }

  if (snapUrl && isNicoLiveWatchUrl(snapUrl) && isNicoLiveWatchUrl(watch)) {
    return watchPageUrlsMatchForSnapshot(snapUrl, watch);
  }
  return true;
}
