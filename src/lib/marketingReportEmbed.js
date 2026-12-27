/**
 * マーケ分析 HTML に埋め込む JSON（表計算・ツール連携用）。
 * @typedef {import('./marketingAggregate.js').MarketingReport} MarketingReport
 */

import { maskLabelForShare } from './privacyDisplay.js';
import { buildCommenterFollowCsvRows } from './commenterFollowAnalytics.js';

/**
 * 埋め込み用にレポートをクローン（共有伏せ字時は topUsers をマスク）。
 * @param {MarketingReport} report
 * @param {boolean} maskShareLabels
 * @returns {MarketingReport}
 */
export function cloneReportForJsonEmbed(report, maskShareLabels) {
  const r = /** @type {MarketingReport} */ (JSON.parse(JSON.stringify(report)));
  // アイコン付きユーザー一覧の候補(種別ごと 60 名・集計で選んだ人)は画面を組み立てる材料。JSON には入れない(上位の人は topUsers にある)
  delete r.thumbGridUsers;
  // 人ごとのフォロー一覧と、集計に出す人の名前の表も、画面を組み立てる材料。伏せ字の設定に関係なく JSON に入れない
  const follow = /** @type {{ commenterFollowingListCache?: unknown, commonFolloweeProfiles?: unknown }} */ (r);
  delete follow.commenterFollowingListCache;
  delete follow.commonFolloweeProfiles;
  if (!maskShareLabels) return r;
  /** @param {import('./marketingAggregate.js').UserCommentProfile} u */
  const maskUser = (u) => ({
    ...u,
    nickname: maskLabelForShare(String(u.nickname || '')),
    userId: maskLabelForShare(String(u.userId || '')),
    avatarUrl: ''
  });
  r.topUsers = r.topUsers.map(maskUser);
  if (Array.isArray(r.allNumericCommenters)) {
    r.allNumericCommenters = r.allNumericCommenters.map(maskUser);
  }
  // YouTube など他サービスの応援の行(スパチャ・ギフト等)。名前・ID・アイコンを伏せる(本文と金額は残す)
  const rr = /** @type {{ supportRows?: Array<Record<string, unknown>> }} */ (/** @type {unknown} */ (r));
  if (Array.isArray(rr.supportRows)) {
    rr.supportRows = rr.supportRows.map((row) => {
      /** @type {Record<string, unknown>} */
      const out = { ...row };
      for (const k of ['nickname', 'name', 'userId', 'channelId', 'ytChannelId', 'login']) {
        if (typeof out[k] === 'string' && out[k]) out[k] = maskLabelForShare(String(out[k]));
      }
      delete out.avatarUrl;
      delete out.iconUrl;
      return out;
    });
  }
  if (r.commenterFollowDataset && Array.isArray(r.commenterFollowDataset.rows)) {
    r.commenterFollowDataset = {
      ...r.commenterFollowDataset,
      rows: r.commenterFollowDataset.rows.map((row) => ({
        ...row,
        userId: maskLabelForShare(String(row.userId || '')),
        nickname: maskLabelForShare(String(row.nickname || ''))
      }))
    };
  }
  // フォロー情報の控え(人の ID ごとの表・その人がフォローしている人の ID)は、画面を組み立てる材料。
  //   伏せ字の ID にすると別の人が同じ鍵になるので、チャンネル ID の対応表(idAliases)と同じく JSON に入れない(数の集計は残す)。
  const rf = /** @type {{ commenterFollowPriorEntries?: unknown, commenterFollowingListCache?: unknown }} */ (r);
  delete rf.commenterFollowPriorEntries;
  delete rf.commenterFollowingListCache;
  return r;
}

/** heavy DL 時に JSON 埋め込みへ載せる allNumericCommenters の上限 */
export const MARKETING_EMBED_NUMERIC_COMMENTERS_CAP = 200;

/**
 * @param {MarketingReport} report
 * @param {{ maxNumericCommenters?: number }} [opts]
 * @returns {MarketingReport}
 */
export function slimMarketingReportForHeavyEmbed(report, opts = {}) {
  const cap =
    typeof opts.maxNumericCommenters === 'number' && opts.maxNumericCommenters > 0
      ? Math.floor(opts.maxNumericCommenters)
      : MARKETING_EMBED_NUMERIC_COMMENTERS_CAP;
  const numeric = Array.isArray(report.allNumericCommenters) ? report.allNumericCommenters : [];
  if (numeric.length <= cap) return report;
  return {
    ...report,
    allNumericCommenters: numeric.slice(0, cap),
    commenterFollowDataset:
      report.commenterFollowDataset &&
      Array.isArray(report.commenterFollowDataset.rows) &&
      report.commenterFollowDataset.rows.length > cap
        ? {
            ...report.commenterFollowDataset,
            rows: report.commenterFollowDataset.rows.slice(0, cap)
          }
        : report.commenterFollowDataset
  };
}

/** 応援者 CSV の列(lib の buildCommenterFollowCsvText と同じ並び) */
export const COMMENTER_FOLLOW_CSV_EMBED_COLUMNS = Object.freeze([
  'userId',
  'nickname',
  'commentCount',
  'followerCount',
  'followeeCount',
  'userLevel',
  'isPremium',
  'accountStatus',
  'firstAt',
  'lastAt',
  'followFetchedAt',
  'avatarUrl'
]);

/**
 * heavy で allNumericCommenters を縮めたときも「CSV をダウンロード」が全員分を出せるよう、
 * CSV の行だけを全員分、列名を繰り返さない配列で持たせる。
 * 行は lib の buildCommenterFollowCsvRows のまま(並び・空欄の決まりも同じ)。配信者本人はボタン側で外す。
 * @param {MarketingReport} report 縮める前のレポート
 * @returns {{ columns: string[], rows: Array<Array<string|number|boolean>> }}
 */
export function buildCommenterFollowCsvEmbed(report) {
  const columns = [...COMMENTER_FOLLOW_CSV_EMBED_COLUMNS];
  const rows = buildCommenterFollowCsvRows(report.allNumericCommenters, {
    commenterFollowDataset: report.commenterFollowDataset
  }).map((row) => columns.map((key) => row[key] ?? ''));
  return { columns, rows };
}

/**
 * `<script type="application/json">` 内にそのまま置ける文字列（`</script>` 破壊を防ぐ）。
 * @param {MarketingReport} report
 * @param {{ maskShareLabels?: boolean, exportedAt?: string, slimForHeavyExport?: boolean, maxNumericCommenters?: number, platform?: string, idAliases?: Array<{ userId: string, serviceId: string }> }} [opts]
 * @returns {string}
 */
export function buildMarketingEmbedScriptInnerText(report, opts = {}) {
  const maskShareLabels = opts.maskShareLabels === true;
  const exportedAt = opts.exportedAt || new Date().toISOString();
  let baseReport = report;
  if (opts.slimForHeavyExport === true) {
    baseReport = slimMarketingReportForHeavyEmbed(report, {
      maxNumericCommenters: opts.maxNumericCommenters
    });
  }
  const safeReport = cloneReportForJsonEmbed(baseReport, maskShareLabels);
  /** @type {{ schemaVersion: number, exportedAt: string, maskShareLabels: boolean, slimForHeavyExport: boolean, liveId: string, report: MarketingReport, platform?: string, idAliases?: Array<{ userId: string, serviceId: string }>, commenterFollowCsv?: { columns: string[], rows: Array<Array<string|number|boolean>> } }} */
  const payload = {
    schemaVersion: 1,
    exportedAt,
    maskShareLabels,
    slimForHeavyExport: opts.slimForHeavyExport === true,
    liveId: report.liveId,
    report: safeReport
  };
  // ニコ生の JSON には足さない（キーが増えるとスナップショットが変わる）。
  if (opts.platform && opts.platform !== 'niconico') payload.platform = opts.platform;
  if (Array.isArray(opts.idAliases) && opts.idAliases.length) payload.idAliases = opts.idAliases;
  // 縮めて人が減ったときだけ、CSV 用の全員分を足す(共有向けは CSV ボタンが無いので足さない)。
  if (baseReport !== report && !maskShareLabels) payload.commenterFollowCsv = buildCommenterFollowCsvEmbed(report);
  return JSON.stringify(payload).replace(/</g, '\\u003c');
}
